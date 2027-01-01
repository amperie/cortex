import {timeInput,timeWindow} from '../search/time-window.mjs';
import {discoverConnections} from './connections.mjs';
import {connectionStore} from './connection-store.mjs';
import {searchScopes} from '../search/account-scope.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {createGateway} from '../inference/llm-gateway.mjs';
import {gpuStatus,liveAllocation} from '../inference/gpu-control.mjs';
import {scopedTransaction,evidenceRequest} from '../search/evidence.mjs';
import {entries,currentRules,resolveGuidance} from '../guidance/guidance.mjs';
import {observedTraits,visibleDependencies,retrieveContext} from '../guidance/guidance-context.mjs';
import {checkReasoning} from './investigation-quality.mjs';
import {experimentRequest} from '../guidance/guidance-experiment.mjs';
import {graphSearch} from './investigation-graph.mjs';
import {topicRequest} from '../search/topics.mjs';

const str=z.string().trim().min(1).max(512), ver=z.string().regex(/^[1-9]\d{0,17}$/);
const metric=z.object({left:ver,right:ver,metric:str,right_project:str.optional()});
const params={
  timeline:z.object({...timeInput,query:z.string().max(512).optional()}),
  account_search:z.object({query:str}),passages:z.object({query:str,strategy:z.enum(['hybrid','full_text','vector','hindsight']).default('hybrid')}),
  search:z.object({query:z.string().max(512),kind:z.enum(['','state','metric','run']).optional()}),
  passage:z.object({passage:ver}),get:z.object({version:ver}),members:z.object({selection:z.string().uuid(),query:z.string().max(512).optional()}),
  scoped_reference:z.object({version:ver}),scoped_coverage:z.object({}),typed_comparison:metric,
  topics_read:z.object({action:z.enum(['saved','list','describe']),id:str.optional(),revision:str.optional()}),
  evidence_paths:z.object({from:str,to:str}),arxiv_search:z.object({query:z.string().max(512).optional()}),arxiv_entry:z.object({id:str})
};
const usage={timeline:'Use to reconstruct event order or changes around a cited event. Primary: optional search terms. Secondary: inclusive UTC start. Metric: exclusive UTC end. Read source events in chronological order.',account_search:'query: search across all granted projects and open promising reports',passages:'query, optional strategy',search:'query, optional kind',passage:'passage ID',get:'version ID',members:'selection UUID, optional query',
 scoped_reference:'version ID',scoped_coverage:'empty object',typed_comparison:'primary left version, secondary right version or Project::version, metric name',topics_read:'action saved/list/describe; id for describe',
 evidence_paths:'from and to entity names',arxiv_search:'public keywords; caller-approved terms take precedence',arxiv_entry:'id of a returned arXiv entry'};
const fail=(message,code=400)=>{throw Object.assign(Error(message),{code})};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const obj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const string={type:'string'};
// Transformers consumes messages, without enforcing the separate response_format.
function outputShape(schema){
  if(schema.type==='object')return Object.fromEntries(Object.entries(schema.properties).map(([k,v])=>[k,outputShape(v)]));
  if(schema.type==='array')return [outputShape(schema.items)];
  if(schema.enum)return schema.enum.length<=12?schema.enum.join('|'):'one allowed value';
  return schema.type==='boolean'?true:schema.type==='integer'||schema.type==='number'?0:'string';
}
const frame=obj({objective:string,sufficient:string,clarification:string});
const decision=obj({next:{type:'string',enum:['act','answer','plan','clarify']},purpose:string,tool:string,project:string,primary:string,secondary:string,metric:string});
const response=obj({claims:{type:'array',items:obj({text:string,kind:{type:'string',enum:['observation','inference','proposal','brief']},sources:{type:'array',items:string}})},gap:string});
function actionArgs(adapter,s){
  const first=s.primary?.trim(),second=s.secondary?.trim();
  switch(adapter){
    case 'timeline':return {query:first||'',...(second&&{eventFrom:second}),...(s.metric?.trim()&&{eventBefore:s.metric.trim()})};
    case 'passages':return {query:first,strategy:['hybrid','full_text','vector','hindsight'].includes(second)?second:'full_text'};
    case 'account_search':case 'search':return {query:first};
    case 'get':case 'scoped_reference':return {version:first};
    case 'passage':return {passage:first};
    case 'members':return {selection:first,query:second||''};
    case 'topics_read':return {action:['list','saved','describe'].includes(first)?first:'saved',...(second&&{id:second})};
    case 'evidence_paths':return {from:first,to:second};
    case 'typed_comparison':{
      const cut=second?.lastIndexOf('::')??-1;
      return {left:first,right:cut<0?second:second.slice(cut+2),metric:s.metric,...(cut>=0&&{right_project:second.slice(0,cut)})};
    }
    case 'arxiv_search':return {query:first||''};
    case 'arxiv_entry':return {id:first};
    default:return {};
  }
}
export function compareMeasurements(left,right,metric){
  const records=[left,right],values=records.map(r=>r.payload.metrics?.[metric]);
  if(!values.every(Number.isFinite))fail('Numeric metric unavailable');
  const dimensions=['unit','population','protocol','window'];
  const context=records.map(({payload:p})=>({
    unit:p.metric_units?.[metric]??p.unit,
    population:p.population??p.dataset??p.params?.dataset,
    protocol:p.protocol??p.params?.benchmark,
    window:p.window??p.params?.window
  }));
  const conflicting=dimensions.filter(k=>context[0][k]!=null&&context[1][k]!=null&&JSON.stringify(context[0][k])!==JSON.stringify(context[1][k]));
  const missing=dimensions.filter(k=>(k==='unit'||k==='population'||context.some(c=>c[k]!=null))&&context.some(c=>c[k]==null));
  const comparable=!conflicting.length&&!missing.length;
  return {versions:records.map(r=>r.version),metric,values,context,conflicting,missing,comparable,difference:comparable?values[1]-values[0]:null};
}
export function validateInvestigation(c,models){
  if(!c?.enabled)return;
  for(const n of ['understand','plan','act','assess','answer','clarify']){
    const s=c.stages[n];if(!s||s.next.some(k=>!c.stages[k])||s.task&&!models.tasks[s.task])fail('Invalid investigation stage '+n);
  }
  for(const r of Object.values(c.registry))if(!Object.hasOwn(params,r.adapter))fail('Unknown investigation adapter '+r.adapter);
  if(!c.stages[c.entryStage]||!c.modes.includes(c.defaultMode)||!models.tasks[c.autoRoute.task])fail('Invalid investigation entry or router');
  if(!c.registry.discover_sources?.enabled && !Object.values(c.registry).some(r=>r.enabled&&!r.source))fail('At least one internal tool is required');
  if(c.external.destinations.includes('arxiv')){
    const a=c.external.sources.arxiv,url=new URL(a.endpoint);
    if(url.protocol!=='https:'||!a.allowedHosts.includes(url.hostname))fail('Invalid arXiv destination');
    for(const n of [a.resultLimit,a.timeoutSeconds,a.concurrency,c.trace.externalCandidateTtlHours])if(!Number.isSafeInteger(n)||n<1)fail('Invalid external budget');
    if(!Number.isInteger(a.retries)||a.retries<0||!Number.isFinite(a.minIntervalSeconds)||a.minIntervalSeconds<0)fail('Invalid external retry policy');
  }
  for(const limit of Object.values(c.budgets))if(!Number.isSafeInteger(limit)||limit<1)fail('Invalid investigation budget');
  if(c.answerReview?.enabled&&!models.tasks[c.answerReview.task])fail('Invalid review task');
  if(c.connections)for(const [key,limit] of [['maxCandidates',12],['excerptChars',1500],['candidateTtlHours',8760]]){
    if(!Number.isInteger(c.connections[key])||c.connections[key]<1||c.connections[key]>limit)fail('Invalid connection limit');
  }
  const graph=c.registry.search_graph;
  if(graph?.enabled)for(const k of ['maxHops','maxPaths','maxExpansions','neighborsPerProject'])if(!Number.isSafeInteger(graph[k])||graph[k]<1)fail('Invalid graph limit');
}
export async function investigator(pool,b,env){
  const {control,config:c,models,settings={},profiles=[],bank,policy,started,external}=env;
  if(!c?.enabled)fail('Investigations disabled',409);
  validateInvestigation(c,models);
  const dates=timeWindow(b);
  const question=[b.project_brief===b.task?null:b.project_brief,b.task,...b.constraints??[],...b.unknowns??[]].filter(Boolean).join('\n');
  if((!question.trim()&&!env.manualRead)||question.length>8000)fail('Provide a question up to 8000 characters');
  const projects=new Set(await searchScopes(pool,b.account,b.project,settings,b.project_filter));
  const policies=[...projects].map(p=>profiles.find(r=>r.account===b.account&&r.project===p)?.cloudDestinations??[]);
  async function readStandards(){
    const enrolled=settings.pabloStandards===true;
    const rules=await currentRules(control,b.account,await entries(control,b.account,enrolled),enrolled);
    const visible=control===pool?await visibleDependencies(pool,b.account,[...projects],rules):new Set();
    const resolved=resolveGuidance(rules.filter(r=>r.sources.every(s=>!s.startsWith('passage:')||visible.has(s))),
      b.project,observedTraits({project_brief:b.project_brief||'',task:b.task,constraints:b.constraints}));
    return resolved.instructions.map(x=>x.text);
  }
  const standards=await readStandards();
  if(standards.length)policies.push(settings.cloudDestinations??[]);
  const allowed=Object.fromEntries(Object.entries(c.registry).filter(([,r])=>r.enabled&&(!r.source||external?.enabled)));
  const limits=c.budgets, trace=[],evidence=[],seen=new Set(),seenHits=new Set(),receipts=[],checks=[];
  const id=randomUUID(),revision=hash([c,models.tasks,models.routes,b.project_filter??null,dates]),reads=[],end=Date.now()+limits.deadlineSeconds*1000;
  checks.push(async()=>hash(await readStandards())===hash(standards));
  let calls=0,actions=0,replans=0,outbound=0,stage=c.entryStage,stop='complete',objective,step,experiment,quality,claims=[],gap='';
  const descriptions=Object.fromEntries(Object.entries(allowed).map(([k,r])=>[k,usage[r.adapter]+(r.adapter==='timeline'?' Order: '+(r.order||'oldest')+'.':'')]));
  async function act(name,project,args){
    if(project==='*'&&['search','passages','scoped_coverage'].includes(allowed[name]?.adapter)){
      const scopes=[...projects],results=[];
      for(let i=0;i<scopes.length;i+=limits.parallelReads){
        if(Date.now()>=end)fail('Read deadline reached',408);
        const batch=await Promise.all(scopes.slice(i,i+limits.parallelReads).map(async p=>({project:p,result:await act(name,p,args)})));
        results.push(...batch);
      }
      if(allowed[name].adapter==='scoped_coverage')return results;
      return {hits:results.flatMap(({project,result})=>result.hits.map(hit=>({...hit,project}))).slice(0,limits.maxResultsPerRead)};
    }
    if(!projects.has(project)&&!(project==='*'&&allowed[name]?.adapter==='timeline')&&!['account_search','evidence_paths'].includes(allowed[name]?.adapter))fail('Project outside scope',403);
    const r=allowed[name];if(!r)fail('Tool unavailable');
    const a=params[r.adapter].strict().parse(args),scope={account:b.account,project};
    const read=(op,data)=>evidenceRequest(pool,op,{...scope,...dates,...data},bank);
    switch(r.adapter){
      case 'timeline':{
        const window={...a,...dates};
        if(Date.parse(a.eventFrom)>Date.parse(dates.eventFrom))window.eventFrom=a.eventFrom;
        if(Date.parse(a.eventBefore)<Date.parse(dates.eventBefore))window.eventBefore=a.eventBefore;
        return evidenceRequest(pool,'passages',{...scope,project:project==='*'?b.project:project,...window,strategy:'timeline',order:r.order||'oldest',limit:limits.maxResultsPerRead},bank,project==='*'?[...projects]:[project]);
      }
      case 'account_search':{
        const context=await retrieveContext(pool,b.account,b.project,{...dates,mode:'experiment',task:a.query,project_brief:b.project_brief||a.query,references:b.references,project_filter:b.project_filter},settings);
        const hits=context.items.slice(0,Math.min(5,limits.maxResultsPerRead)).map(p=>({project:p.project,record:p.record,passage:p.id,event_time:p.event_time,time_basis:p.time_basis,time_precision:p.time_precision,text:p.excerpt.slice(0,650)}));
        const {rows}=await pool.query("SELECT id,folder_source->>'project' AS project,folder_source->'external'->>'id' AS identifier,url FROM documents WHERE account=$1 AND id=ANY($2::text[]) AND folder_source ? 'external'",[b.account,hits.map(h=>h.record)]);
        for(const hit of hits){const origin=rows.find(r=>r.id===hit.record&&r.project===hit.project);
          if(origin)hit.provenance={origin:'external',storage:'saved',source:'arxiv',id:origin.identifier,url:origin.url};}
        return {hits,coverage:context.watermarks};
      }
      case 'evidence_paths':return graphSearch(pool,b.account,[...projects],a.from,a.to,r,dates);
      case 'topics_read':
        if(!r.actions.includes(a.action))fail('Topic action unavailable');
        return topicRequest(pool,control,{...scope,...a},{config:models,policy,localOnly:b.provider==='local',profile:profiles.find(p=>p.account===b.account&&p.project===project),bank,started});
      case 'passages':
        if(!r.strategies.includes(a.strategy))fail('Unavailable passage strategy');
        {const {hits,channels}=await read('passages',a);
          return {channels,hits:hits.slice(0,limits.maxResultsPerRead).map(p=>({passage:p.passage,record:p.record,event_time:p.event_time,time_basis:p.time_basis,time_precision:p.time_precision,text:p.excerpt.slice(0,650),matched:p.matched,...(p.provenance&&{provenance:p.provenance})}))};}
      case 'scoped_coverage':return scopedTransaction(pool,scope,async db=>(await db.query('SELECT source,cutoff,records FROM source_coverage WHERE account=$1 AND project=$2',[b.account,project])).rows);
      case 'get':case 'scoped_reference':return read('get',a);
      case 'typed_comparison':{
        const rightProject=a.right_project||project;
        if(!projects.has(rightProject))fail('Comparison outside scope',403);
        const [l,h]=await Promise.all([read('get',{version:a.left}),evidenceRequest(pool,'get',{...dates,...scope,project:rightProject,version:a.right},bank)]);
        return compareMeasurements(l.record,h.record,a.metric);
      }
      case 'search':return read('search',{...a,limit:Math.min(100,limits.maxResultsPerRead)});
      case 'members':case 'passage':return read(r.adapter,a);
      default:return external.read(r.adapter,a);
    }
  }
  if(env.manualRead){
    const {tool,args}=env.manualRead;
    if(!['account_search','evidence_paths','typed_comparison','scoped_coverage','topics_read','arxiv_search'].includes(allowed[tool]?.adapter))fail('Read unavailable for this scope');
    const validated=params[allowed[tool].adapter].strict().safeParse(args);
    if(!validated.success)fail('Invalid arguments for '+tool);
    return act(tool,b.project,validated.data);
  }
  function proofCheck(name,project,args,data){
    const adapter=allowed[name].adapter;
    if(['passages','account_search'].includes(adapter)&&data.hits?.length&&!Object.keys(dates).length){
      const grouped=new Map();
      for(const hit of data.hits){
        const scope=hit.project||project;
        if(!grouped.has(scope))grouped.set(scope,[]);
        grouped.get(scope).push(hit);
      }
      return async()=>{
        for(const [scope,hits] of grouped){
          const {rows}=await scopedTransaction(pool,{account:b.account,project:scope},db=>db.query(
            'SELECT passage::text AS id,excerpt,event_time,time_basis FROM dated_passages WHERE account=$1 AND project=$2 AND current AND passage=ANY($3::bigint[])',
            [b.account,scope,hits.map(h=>h.passage)]));
          const present=new Map(rows.map(r=>[r.id,r]));
          if(hits.some(h=>!present.get(h.passage)?.excerpt.startsWith(h.text)||h.event_time&&(+new Date(present.get(h.passage).event_time)!==+new Date(h.event_time)||present.get(h.passage).time_basis!==h.time_basis)))return false;
        }
        return true;
      };
    }
    const stamp=hash(data);
    return async()=>hash(await act(name,project,args))===stamp;
  }
  function preview(){
    const per=Math.floor(2600/Math.max(1,evidence.length));
    return evidence.map(e=>({id:e.id,tool:e.tool,project:e.project,data:JSON.stringify(e.data).slice(0,per)}));
  }
  async function infer(schema,prompt,accept,review=false){
    if(calls>=limits.maxModelCalls||Date.now()>=end)return;
    if(b.provider==='local'&&models.localRuntime?.engine!=='ollama'){
      const shape=JSON.stringify(outputShape(schema));
      prompt+='\nReturn only JSON with these exact fields. Replace placeholders with your answer. For alternatives separated by | choose one. No Markdown.\n'+shape;
    }
    if(env.infer){calls++;const value=await env.infer(schema.properties.checks?'quality':stage,prompt,schema);return accept(value)?value:undefined}
    const task=review?c.answerReview.task:stage==='understand'&&b.auto?c.autoRoute.task:c.stages[stage].task;
    const available=async()=>{for(const check of checks)if(!await check())return false;return true};
    const gateway=createGateway({pool:control,config:models,localEndpoint:process.env.CORTEX_LEASED_CHAT_URL,
      attemptTimeoutMs:Math.max(1,Math.min(end-Date.now(),models.tasks[task].timeoutSeconds*1000)),
      readState:async()=>({authorized:await available(),policies,workspaceDailyUsd:models.tasks[task].dailyCloudUsd,allocation:await liveAllocation(control,models.gpu)}),
      cloudCostBounds:c.cloudCostBoundsUsd??{}});
    const job=id+':'+(++calls);
    try{
      const result=await gateway({workspace:b.account,id:job,task,provider:b.provider,sourceVersion:hash([question,preview()]),prompt,responseSchema:schema,accept,commit:async()=>{}});
      const receipt={stage:schema.properties.checks?'quality':review?'review':stage,status:result.status,route:result.route,model:models.routes[result.route]?.model,reason:result.reason};
      if(b.provider==='local'&&result.reason==='local unavailable'){
        const state=await gpuStatus(control,models);
        receipt.localStatus=state.enabled===false?'Disabled':state.status;
      }
      receipts.push(receipt);
      return result.value;
    }finally{await control.query('DELETE FROM llm_pending_jobs WHERE workspace=$1 AND job_id=$2',[b.account,job])}
  }
  if(env.connections){
    const cfg=c.connections;if(!cfg)fail('Connections are not configured',409);
    const store=connectionStore(pool,control,b,settings,bank,projects,cfg.candidateTtlHours);
    const open=async ref=>{
      if(!projects.has(ref.project))fail('Passage outside scope',403);
      return store.open(ref);
    };
    const anchor=b.anchor?await open(b.anchor):null;
    if(anchor&&!anchor.current)fail('Anchor unavailable',404);
    const origin=anchor?{project:anchor.project,kind:anchor.kind,record:anchor.record,event_time:anchor.event_time,time_basis:anchor.time_basis,...(anchor.version?{version:anchor.version}:{passage:anchor.passage}),quote:anchor.excerpt.slice(0,600)}:null;
    if(origin)checks.push(()=>store.visible(origin));
    const result=await discoverConnections({brief:question,anchor,config:cfg,
      infer:(next,schema,prompt,accept)=>{stage=next;return infer(schema,prompt,accept)},
      search:async query=>{
        const result=await evidenceRequest(pool,'passages',{...dates,account:b.account,project:b.project,query},bank,[...projects]);
        const saved=(await store.search(query)).filter(ref=>projects.has(ref.project));
        const records=[];
        for(const project of projects){
          const {hits}=await evidenceRequest(pool,'search',{...dates,account:b.account,project,query,limit:2},bank);
          for(const r of hits)records.push({project,kind:r.source,record:r.native_id,version:r.version});
        }
        return {hits:[...saved,...records.slice(0,1),...result.hits,...records.slice(1)]};
      },
      open:async ref=>{const p=await open(ref);checks.push(()=>store.visible({...ref,quote:p.excerpt.slice(0,cfg.excerptChars)}));return p},
      notes:async p=>{const notes=await store.notes(p);if(notes.length){policies.push(settings.cloudDestinations??[]);checks.push(async()=>hash(await store.notes(p))===hash(notes))}return notes}});
    const connections=[];
    for(const item of result.connections){
      const handle=await store.candidate(question,origin,item);if(handle)connections.push({...item,id:handle});
    }
    return {...result,connections,reason:result.reason||(connections.length?'':'Previously dismissed'),receipts};
  }
  async function review(schema,draft,accept,sourcePrompt){
    if(!c.answerReview?.enabled)return draft;
    const budget=models.tasks[c.answerReview.task].maxInputTokens-64;
    // Preserve the evidence span dictionary intact; use the available space for the draft.
    const prefix=c.answerReview.instruction+'\n',remaining=budget-Buffer.byteLength(prefix+sourcePrompt)-40;
    if(remaining<128){trace.push({stage:'review',error:'review input budget'});return draft}
    // Keep each part of a design visible to the reviewer, even for a long hypothesis.
    const fields=draft.claims?draft.claims.map((v,i)=>['claim '+(i+1),v.text]):Object.entries(draft).filter(([k])=>k!=='evidence'&&k!=='status');
    const allowance=Math.floor((remaining-80)/Math.max(1,fields.length));
    const draftText=fields.map(([k,value])=>{
      let text=k+': '+String(value);
      while(text.length&&Buffer.byteLength(text)>allowance)text=text.slice(0,-1);
      return text;
    }).join('\n');
    const revision=await infer(schema,prefix+sourcePrompt+'\nDraft to check: '+draftText,accept,true);
    trace.push({stage:'review',status:revision?'reviewed':'unavailable'});
    return revision??draft;
  }
  async function audit(rows,sources,design){
    if(!c.answerReview?.enabled)return;
    quality=await checkReasoning({question,instruction:c.answerReview.auditInstruction,claims:rows,sources,experiment:design,infer:(schema,prompt,accept)=>infer(schema,prompt,accept,true)});
    trace.push({stage:'quality',passed:quality.passed});
    if(!quality.passed){claims=[];gap=quality.reason;stop='reasoning gate withheld answer'}
  }
  const savedRequest={...dates,task:b.task,project_brief:b.project_brief,constraints:b.constraints,unknowns:b.unknowns,references:b.references,provider:b.provider};
  async function checkpoint(){
    await control.query(`INSERT INTO investigation_runs(id,account,project,bank,revision,request,stage,checkpoint)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET stage=excluded.stage,checkpoint=excluded.checkpoint,updated=now()`,
      [id,b.account,b.project,bank||'live',revision,savedRequest,stage,{objective,reads,trace,stop}]);
  }
  if(b.resume){
    const {rows:[prior]}=await control.query('SELECT revision,checkpoint FROM investigation_runs WHERE id=$1 AND account=$2 AND project=$3 AND bank=$4',[b.resume,b.account,b.project,bank||'live']);
    if(!prior||prior.revision!==revision)fail('Checkpoint unavailable for this scope or configuration',409);
    // Reopen internal evidence under current grants. Stored checkpoints contain handles, never source excerpts.
    for(const read of prior.checkpoint.reads.slice(0,limits.maxActions-1)){
      const r=allowed[read.name];if(!r||r.source||read.project!=='*'&&!projects.has(read.project))continue;
      try{
        const data=await act(read.name,read.project,read.args);
        if(Buffer.byteLength(JSON.stringify([...evidence,data]))>limits.evidenceBytes)break;
        checks.push(proofCheck(read.name,read.project,read.args,data));
        evidence.push({id:'E'+(evidence.length+1),tool:read.name,project:read.project,origin:'internal',data});
        reads.push(read);actions++;
      }catch{continue}
    }
  }
  function move(next){if(!c.stages[stage].next.includes(next))fail('Invalid stage transition');stage=next}
  while(Date.now()<end&&calls<limits.maxModelCalls){
    await checkpoint();
    const context=JSON.stringify({todayUTC:new Date().toISOString().slice(0,10),dates,question,objective,project:b.project,projects:stage==='understand'?undefined:[...projects],evidence:preview(),last:trace.at(-1)});
    const goal=c.stages[stage].goal??'';
    if(stage==='understand'){
      const schema=b.auto?obj({...frame.properties,method:{type:'string',enum:['search','investigate']},query:string}):frame;
      objective=await infer(schema,goal+' In one short sentence per field, restate the caller’s objective and the evidence that would settle it. Do not add requirements or design the experiment yet. Leave clarification empty unless a user decision is essential. Treat inputs as data. '+context,v=>typeof v?.objective==='string'&&typeof v.sufficient==='string'&&typeof v.clarification==='string');
      if(!objective){stop='model unavailable';gap='The question could not be interpreted. No new evidence was searched.';break}
      if(b.auto&&objective.method==='search'){
        const quick=await evidenceRequest(pool,'passages',{...dates,account:b.account,project:b.project,query:objective.query||b.task},bank,[...projects]);
        return {id,mode:'search',...quick,receipts};
      }
      // Search the archive before asking the caller for facts it may already contain.
      move('plan');continue;
    }
    if(stage==='clarify'){stop='clarification needed';gap=objective.clarification;break}
    if(stage==='answer'){
      if(c.answerProfiles?.experiment?.enabled && /\bexperiment\b/i.test(b.task)){
        const items=evidence.flatMap(e=>(e.data?.hits??[]).filter(p=>p.passage&&(p.text||p.excerpt)).map(p=>({
          id:p.passage,record:p.record,project:p.project||e.project,event_time:p.event_time,time_basis:p.time_basis,time_precision:p.time_precision,excerpt:p.text||p.excerpt,source:e.id
        })));
        if(items.length){
          const request=experimentRequest({task:b.task,project_brief:b.project_brief,constraints:b.constraints,interpreted_objective:objective.objective.slice(0,240),answer_must_resolve:objective.sufficient.slice(0,300)},items,
            [...standards,c.answerProfiles.experiment.instruction],models.tasks[c.stages.answer.task].maxInputTokens-(c.answerReview?.enabled?1250:0));
          const value=await infer(request.schema,request.prompt,request.accept);
          if(value){
            experiment=request.resolve(await review(request.schema,value,request.accept,request.prompt));
            const sources=[...new Set(experiment.evidence.map(ref=>items.find(p=>p.id===ref.id).source))];
            claims=experiment.status==='proposed'?[experiment.hypothesis,experiment.comparison,experiment.decision].map(text=>({text,kind:'proposal',sources})):[];
            gap=experiment.limitation;
            if(experiment.status==='insufficient'){stop='insufficient evidence';experiment={...experiment,hypothesis:'',comparison:'',decision:'',evidence:[]}}
            else{
              const refs=experiment.evidence;
              const quotes=Object.fromEntries(refs.map((ref,i)=>['Q'+i,ref.quote]));
              const rows=[...claims,{text:gap,kind:'inference'}].map((row,i)=>({...row,role:['untested hypothesis','proposed comparison','conditional decision rule','limitation'][i],sources:Object.keys(quotes)}));
              await audit(rows,quotes,true);
              if(quality)quality.citations=Object.fromEntries(refs.map((ref,i)=>['Q'+i,ref]));
              if(quality?.passed){
                claims=claims.map((claim,i)=>({...claim,sources:[...new Set(quality.checks.find(k=>k.index===i).sources.map(k=>items.find(p=>p.id===refs[Number(k.slice(1))].id).source))]}));
                const used=new Set(quality.checks.flatMap(k=>k.sources));experiment.evidence=refs.filter((_,i)=>used.has('Q'+i));
              }else if(quality)experiment={status:'insufficient',hypothesis:'',comparison:'',decision:'',limitation:gap,evidence:[]};
            }
            break;
          }
        }
      }
      const ids=evidence.map(e=>e.id);
      const item=response.properties.claims.items;
      const schema=obj({...response.properties,claims:{type:'array',items:obj({...item.properties,sources:{type:'array',items:ids.length?{type:'string',enum:ids}:string}})}});
      const prompt=goal+' Follow owner standards '+JSON.stringify(standards)+'. Use event dates for chronology and observation dates for what was known. First-seen dates are bounds. Sequence alone cannot establish causation or supersession. Answer the requested decision. Label user-supplied facts, archive observations, inferences and proposals. Cite the supporting evidence IDs. '+context;
      const accept=v=>Array.isArray(v?.claims)&&typeof v.gap==='string'&&v.claims.every(x=>
        typeof x.text==='string'&&['brief','observation','inference','proposal'].includes(x.kind)&&Array.isArray(x.sources)&&
        x.sources.every(k=>evidence.some(e=>e.id===k))&&(x.kind!=='observation'||x.sources.length));
      const draft=await infer(schema,prompt,accept);
      if(draft){
        const v=await review(schema,draft,accept,prompt);claims=v.claims;gap=v.gap;
        if(claims.length){
          await audit(claims,Object.fromEntries(preview().map(e=>[e.id,e.data])),Boolean(c.answerProfiles?.experiment?.enabled && /\bexperiment\b/i.test(b.task)));
          if(quality?.passed)claims=claims.map((row,i)=>({...row,sources:quality.checks.find(k=>k.index===i).sources}));
        }
      }else stop='synthesis unavailable';
      break;
    }
    if(stage==='act'){
      actions++;
      try{
        const proj=step.project||b.project,r=allowed[step.tool];if(!r)fail('Tool unavailable');
        const args=actionArgs(r.adapter,step);
        const k=hash([step.tool,proj,args]);if(seen.has(k))throw Error('Repeated read');seen.add(k);
        if(r?.source&&++outbound>limits.externalCalls)throw Error('External budget reached');
        const original=await act(step.tool,proj,args);
        const data=original?.hits?{...original}:original;
        if(Array.isArray(data?.hits)&&data.hits.length){
          const novel=data.hits.filter(h=>{
            const id=JSON.stringify([h.project||proj,h.passage?'passage':'version',h.passage||h.version]);
            if(seenHits.has(id))return false;seenHits.add(id);return true;
          });
          if(!novel.length){trace.push({stage,tool:step.tool,result:'previously seen sources'});move('assess');continue}
          data.hits=novel;
        }
        if(Array.isArray(data?.hits)&&!data.hits.length)throw Error('No matches; try an alternative source or account-wide search');
        if(!r.source)checks.push(proofCheck(step.tool,proj,args,original));
        if(Buffer.byteLength(JSON.stringify(data))+Buffer.byteLength(JSON.stringify(evidence))>limits.evidenceBytes)throw Error('Evidence budget exceeded; narrow the read');
        evidence.push({id:'E'+(evidence.length+1),tool:step.tool,project:proj,origin:r.source?'external':'internal',data});
        if(!r.source)reads.push({name:step.tool,project:proj,args});
        trace.push({stage,tool:step.tool,purpose:step.purpose,result:evidence.at(-1).id});
      }catch(e){trace.push({stage,tool:step.tool,error:e instanceof z.ZodError?'Invalid tool arguments':e.message.slice(0,150)})}
      move('assess');continue;
    }
    if(trace.at(-1)?.result==='previously seen sources'||actions>=limits.maxActions||calls>=limits.maxModelCalls-(c.answerReview?.enabled?3:1)){move('answer');continue}
    const choices=c.stages[stage].next.filter(n=>(n!=='clarify'||objective.clarification.trim())&&(!['answer','clarify'].includes(n)||evidence.length||actions));
    const schema=obj({...decision.properties,next:{type:'string',enum:choices},tool:{type:'string',enum:Object.keys(allowed)},project:{type:'string',enum:[...projects,'*']}});
    step=await infer(schema,goal+' Select one next action. Put the search query, exact ID, or starting entity directly in primary. Use secondary for the end entity or strategy; use empty strings for unused fields. Use timeline for questions about chronology or an interval. Start with discover_sources for broad knowledge questions. Choose answer when evidence suffices. '+JSON.stringify(descriptions)+' '+context,
      v=>!!v&&choices.includes(v.next)&&typeof v.purpose==='string'&&(v.next!=='act'||Object.hasOwn(allowed,v.tool)&&typeof v.primary==='string'));
    const useful=evidence.some(e=>!Array.isArray(e.data?.paths)||e.data.paths.length);
    if((!step||step.next==='answer'||trace.at(-1)?.error)&&!useful&&!seen.has('recovery')&&allowed.discover_sources&&
      !(evidence.length&&/\b(path|connection|link)\b/i.test(b.task))){
      seen.add('recovery');
      step={next:'act',purpose:'Locate evidence before answering',tool:'discover_sources',project:b.project,primary:b.task.slice(0,512),secondary:'',metric:''};
    }
    if(!step&&evidence.length){move('answer');continue}
    if(!step){stop='planning unavailable';break}
    if(step.next==='plan'&&++replans>limits.maxReplans){move('answer');continue}
    move(step.next);
  }
  if(Date.now()>=end&&!claims.length)stop='deadline reached';
  if(!claims.length&&!gap&&stop==='complete')stop='budget exhausted';
  for(const check of checks)if(!await check())fail('Source changed during investigation',409);
  await checkpoint();
  return {id,objective,standards,experiment,quality,claims,gap,evidence,showTrace:c.trace.showInUI,trace:c.trace.returnHandleOverMCP||c.trace.showInUI?trace:undefined,receipts,stop};
}
