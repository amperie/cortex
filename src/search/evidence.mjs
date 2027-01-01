import {knowledgeGraph} from './knowledge-graph.mjs';
import {timeline} from './timeline.mjs';
import {applyWindow,inWindow} from './time-window.mjs';
import {randomUUID} from 'node:crypto';
import {log} from '../logging.mjs';
import {searchPassages,embedQuery,savedOriginSql} from './passage-search.mjs';
import {checkReplication} from '../ingestion/scientific-checks.mjs';

const bad=(message,code=400)=>{throw Object.assign(Error(message),{code});};
const text=(v,max)=>typeof v==='string' && v.length>0 && v.length<=max && !v.includes('\0');
const uuid=v=>typeof v==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const identity=v=>typeof v==='string' && /^[1-9][0-9]{0,17}$/.test(v);
const currentJoin=`FROM source_records r JOIN dated_source_versions v ON v.version=r.current_version`;
const historicalJoin=`FROM source_records r JOIN LATERAL (
  SELECT c.version,c.withdrawn FROM source_versions sv JOIN source_changes c USING(version)
  WHERE (sv.account,sv.project,sv.source,sv.native_id)=(r.account,r.project,r.source,r.native_id)
  AND c.change_id<=coalesce(nullif(current_setting('cortex.cutoff',true),''),'9223372036854775807')::bigint AND c.observed<=coalesce(nullif(current_setting('cortex.as_of',true),''),'infinity')::timestamptz ORDER BY c.observed DESC,c.change_id DESC LIMIT 1
) h ON NOT h.withdrawn JOIN dated_source_versions v ON v.version=h.version`;
const scoped=`r.account=$1 AND r.project=$2 AND r.visible`;
function searchArgs(b){
  const {query='',kind='',status=''}=b;
  if(typeof query!=='string'||query.length>512||!['','state','run','metric'].includes(kind)||typeof status!=='string'||status.length>64) bad('Invalid filters');
  return [b.account,b.project,query,kind,status];
}
const filtered=`${scoped} AND ${inWindow('v')} AND ($3='' OR v.native_id=$3 OR v.payload->>'run_reference'=$3 OR v.payload->>'run'=$3
  OR to_tsvector('simple',coalesce(v.payload->>'title','')||' '||v.native_id) @@ plainto_tsquery('simple',$3))
  AND ($4='' OR v.payload->>'kind'=$4) AND ($5='' OR v.payload->>'status'=$5)`;
const summary=`v.event_time,v.time_basis,v.time_precision,v.first_observed_at,v.version::text AS version,v.source,v.native_id,v.payload->>'title' AS title,v.payload->>'kind' AS kind`;

export async function scopedTransaction(pool,b,fn){
  if(!text(b.account,512)||!text(b.project,512)) bad('Account and project required');
  const db=await pool.connect();
  try{
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",[b.account,b.project]);
    const result=await fn(db);
    await db.query('COMMIT');return result;
  } catch(e){await db.query('ROLLBACK');throw e;} finally {db.release();}
}
export async function evidenceRequest(pool,op,b,bank,projects,settings){
  return scopedTransaction(pool,b,async db=>{
    const scope=[b.account,b.project];
    await applyWindow(db,b);
    let cutoff=b.cutoff;
    if(b.freeze===true && op==='search' && cutoff==null){
      cutoff=(await db.query('SELECT coalesce(max(change_id),0)::text AS cutoff FROM source_changes WHERE account=$1 AND project=$2',scope)).rows[0].cutoff;
    }
    if(cutoff!=null){
      if(cutoff!=='0' && !identity(cutoff))bad('Invalid change cutoff');
      await db.query("SELECT set_config('cortex.cutoff',$1,true)",[cutoff]);
    }
    const asOf=b.asOf&&b.knownBy?(Date.parse(b.asOf)<Date.parse(b.knownBy)?b.asOf:b.knownBy):b.asOf||b.knownBy;
    const joined=asOf||cutoff!=null?historicalJoin:currentJoin;
    if(asOf){
      if(typeof asOf!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(asOf)||!Number.isFinite(Date.parse(asOf)))bad('Use an ISO timestamp with timezone');
      await db.query("SELECT set_config('cortex.as_of',$1,true)",[new Date(asOf).toISOString()]);
    }
    if(op==='passages'){
      if(b.strategy==='graph')return knowledgeGraph(db,b,projects??[b.project],settings);
      if(b.strategy!=='timeline'&&!text(b.query,1000))bad('Query required');
      const result=b.strategy==='timeline'?await timeline(db,b,projects):await searchPassages(db,b,process.env.CORTEX_EMBED_URL?embedQuery:null,bank,projects);
      if(b.workspaceLabels===true && !b.knownBy){
        const chats=result.hits.filter(h=>h.kind==='chat'&&(h.current||b.strategy==='timeline'&&!b.selection));
        if(chats.length){
          const {rows}=await db.query('SELECT id,knowledge_groups FROM chat_research_digests WHERE account=$1 AND id=ANY($2::text[])',[b.account,chats.map(h=>h.record)]);
          const groups=new Map(rows.map(r=>[r.id,r.knowledge_groups]));
          for(const hit of chats){
            const overlaps=c=>c.turn===hit.part && c.start<(hit.first_char??0)+(hit.char_count??hit.excerpt.length) && c.end>(hit.first_char??0);
            hit.labels=[...new Set((groups.get(hit.record)||[]).filter(g=>g.category!=='Discussion'&&g.citations.some(overlaps)).map(g=>g.category))];
          }
        }
      }
      if(b.strategy==='timeline')return result;
      if(b.groupChats===true&&!b.knownBy){
        const chats=[...new Set(result.hits.filter(h=>h.kind==='chat').map(h=>h.record))];
        const matched=result.hits.filter(h=>h.kind==='chat').map(h=>h.passage);
        const {rows}=chats.length?await db.query(`WITH ordered AS (
          SELECT t.id,t.turn,t.role,c.title,row_number() OVER w AS seq,
            count(*) FILTER (WHERE t.role='user') OVER w AS exchange
          FROM turns t JOIN chats c USING(account,id)
          WHERE t.account=$1 AND c.project=ANY($2::text[]) AND t.id=ANY($3::text[])
          WINDOW w AS (PARTITION BY t.id ORDER BY t.position NULLS LAST,t.source_time NULLS LAST,t.turn ROWS UNBOUNDED PRECEDING)
        ), parts AS (
          SELECT o.*,p.passage,p.first_char,p.excerpt FROM ordered o JOIN dated_passages p
          ON p.record=o.id AND p.part=o.turn WHERE p.account=$1 AND p.project=ANY($2::text[]) AND p.current AND ${inWindow('p')} AND p.kind='chat'
        ), wanted AS (
          SELECT DISTINCT id,exchange FROM parts WHERE passage=ANY($4::bigint[])
        )
        SELECT id,title,exchange,turn,role,string_agg(excerpt,'' ORDER BY first_char) AS body,
          array_agg(passage::text ORDER BY first_char) AS passages FROM parts JOIN wanted USING(id,exchange)
        GROUP BY id,title,exchange,turn,role,seq ORDER BY id,seq`,[b.account,projects??[b.project],chats,matched]):{rows:[]};
        const exchanges=new Map(),byPassage=new Map();
        for(const turn of rows){
          const key=JSON.stringify([turn.id,turn.exchange]);
          if(!exchanges.has(key))exchanges.set(key,{title:turn.title,turns:[],passages:[]});
          const group=exchanges.get(key);
          group.turns.push({role:turn.role,body:turn.body});
          group.passages.push(...turn.passages);
          for(const id of turn.passages)byPassage.set(id,group);
        }
        result.groups=[...new Set(result.hits.map(hit=>byPassage.get(hit.passage)??{passages:[hit.passage],hit}))];
      }
      return result;
    }
    if(op==='passage'){
      if(!identity(b.passage))bad('Invalid passage');
      const {rows:[r]}=await db.query(`SELECT event_time,time_basis,time_precision,first_observed_at,passage::text,kind,record,part,first_char,char_count,excerpt,current,CASE WHEN kind='chat' THEN (SELECT title FROM chats c WHERE (c.account,c.id)=(p.account,p.record)) ELSE (SELECT title FROM documents d WHERE (d.account,d.id)=(p.account,p.record)) END AS title,${savedOriginSql} AS provenance
        FROM dated_passages p WHERE account=$1 AND project=$2 AND passage=$3 AND ${inWindow('p')}`,[...scope,b.passage]);
      if(!r)bad('Passage unavailable',404);
      return r;
    }
    if(op==='search'){
      const cursor=b.cursor??'0', limit=b.limit??25;
      if(!(cursor==='0'||identity(cursor))||!Number.isInteger(limit)||limit<1||limit>100) bad('Invalid page');
      const args=searchArgs(b);
      const {rows}=await db.query(`SELECT ${summary} ${joined} WHERE ${filtered} AND v.version>$6 ORDER BY v.version LIMIT $7`,[...args,cursor,limit+1]);
      const count=cursor==='0' && rows.length<=limit ? rows.length : (await db.query(`SELECT count(*)::int AS n ${joined} WHERE ${filtered}`,args)).rows[0].n;
      const coverage=(await db.query('SELECT source,cutoff,records FROM source_coverage WHERE account=$1 AND project=$2 ORDER BY source',scope)).rows;
      return {cutoff,hits:rows.slice(0,limit),next:rows.length>limit?rows[limit-1].version:null,count,coverage};
    }
    if(op==='get'){
      if(!identity(b.version)) bad('Invalid version');
      const {rows:[record]}=await db.query(`SELECT ${summary},v.payload,v.observed,r.current_version=v.version AS current
        FROM dated_source_versions v JOIN source_records r USING(account,project,source,native_id) WHERE ${scoped} AND v.version=$3 AND ${inWindow('v')}
        AND ($4::bigint IS NULL OR EXISTS(SELECT FROM source_changes c WHERE c.version=v.version AND NOT c.withdrawn AND c.change_id<=$4))`,[...scope,b.version,cutoff??null]);
      if(!record || (b.asOf && Date.parse(record.observed)>Date.parse(b.asOf))) bad('Evidence unavailable',404);
      const run=record.payload.run_reference??record.payload.run??(record.kind==='run'?record.native_id:null);
      const neighbors=run?(await db.query(`SELECT ${summary},
        CASE WHEN v.source='mongo-states' THEN 'cited by publication' WHEN v.source='mlflow-metrics' THEN 'has metric history'
        WHEN $5='metric' THEN 'measured in run' ELSE 'cites run' END AS relationship
        ${joined} WHERE ${scoped} AND ${inWindow('v')} AND v.version<>$4 AND
        ((v.source='mlflow-runs' AND v.native_id=$3) OR ($5='run' AND v.source='mongo-states' AND v.payload->>'run_reference'=$3)
        OR ($5='run' AND v.source='mlflow-metrics' AND v.payload->>'run'=$3)) ORDER BY v.version LIMIT 100`,[...scope,run,b.version,record.kind])).rows:[];
      return {record,neighbors};
    }
    if(op==='select' && b.passages!==undefined){
      if(['versions','exclude','kind','query','status','asOf','cutoff','eventFrom','eventBefore','knownBy'].some(k=>b[k]!=null))bad('Choose passage IDs or a structured record selection');
      if(!Array.isArray(b.passages)||!b.passages.length||b.passages.length>10000||!b.passages.every(identity))bad('Invalid passage selection');
      const ids=[...new Set(b.passages)],id=randomUUID();
      const {rows:[r]}=await db.query('SELECT count(*)::int AS count FROM hydrated_passages WHERE account=$1 AND project=$2 AND passage=ANY($3::bigint[])',[...scope,ids]);
      if(r.count!==ids.length)bad('Passage unavailable',404);
      await db.query('INSERT INTO evidence_sets(id,account,project,filters) VALUES($1,$2,$3,$4)',[id,...scope,{passages:ids}]);
      return {selection:id,count:r.count};
    }
    if(op==='select'){
      const explicit=b.versions??null,excluded=b.exclude??[];
      for(const ids of [explicit,excluded]) if(ids!==null && (!Array.isArray(ids)||ids.length>10000||!ids.every(identity)))bad('Invalid selection');
      const args=searchArgs(b),id=randomUUID();
      await db.query('INSERT INTO evidence_sets(id,account,project,filters) VALUES($1,$2,$3,$4)',[id,...scope,{query:args[2],kind:args[3],status:args[4],eventFrom:b.eventFrom,eventBefore:b.eventBefore,knownBy:b.knownBy,asOf:b.asOf,cutoff}]);
      const {rowCount:count}=await db.query(`INSERT INTO evidence_set_members SELECT $6::uuid,v.version ${joined}
        WHERE ${filtered} AND ($7::bigint[] IS NULL OR v.version=ANY($7)) AND NOT(v.version=ANY($8::bigint[]))`,[...args,id,explicit,excluded]);
      return {selection:id,count};
    }
    if(!uuid(b.selection)) bad('Selection required');
    const selection=(await db.query('SELECT filters FROM evidence_sets WHERE account=$1 AND project=$2 AND id=$3',[...scope,b.selection])).rows[0];
    if(!selection) bad('Selection unavailable',404);
    if(op==='members'){
      const cursor=b.cursor??'0',limit=b.limit??25,query=b.query??'';
      if((cursor!=='0'&&!identity(cursor))||!Number.isInteger(limit)||limit<1||limit>100||typeof query!=='string'||query.length>512)bad('Invalid member search');
      const passageSet=selection.filters.passages;
      const sql=passageSet?`SELECT p.passage::text AS passage,p.kind,p.record,p.part,p.event_time,p.time_basis,p.time_precision,p.first_observed_at,p.excerpt FROM dated_passages p
        WHERE p.account=$1 AND p.project=$2 AND p.passage=ANY($3::bigint[]) AND p.passage>$4 AND ($5='' OR p.words @@ plainto_tsquery('simple',$5)) ORDER BY p.passage`:
        `SELECT ${summary} FROM evidence_set_members m JOIN dated_source_versions v USING(version) JOIN source_records r USING(account,project,source,native_id)
        WHERE ${scoped} AND m.id=$3 AND v.version>$4 AND ($5='' OR v.native_id=$5 OR to_tsvector('simple',coalesce(v.payload->>'title','')||' '||v.native_id) @@ plainto_tsquery('simple',$5)) ORDER BY v.version`;
      const {rows}=await db.query(sql+' LIMIT $6',[...scope,passageSet??b.selection,cursor,query,limit+1]);
      return {hits:rows.slice(0,limit),next:rows.length>limit?(rows[limit-1].passage??rows[limit-1].version):null};
    }
    if(op==='ask'){
      if(!text(b.question,2000)) bad('Question required');
      const inference=b.inference??'auto';
      if(!['auto','local','remote'].includes(inference))bad('Unknown inference preference');
      const id=randomUUID();
      await db.query('INSERT INTO evidence_questions(id,selection,question,result) VALUES($1,$2,$3,$4)',[id,b.selection,b.question,{inference,...b.assess===true&&{assess:true}}]);
      return {id,state:'queued'};
    }
    if(op==='result'){
      if(!uuid(b.id)) bad('Invalid investigation');
      const {rows:[r]}=await db.query('SELECT state,result FROM evidence_questions WHERE selection=$1 AND id=$2',[b.selection,b.id]);
      if(!r) bad('Investigation unavailable',404);
      if(selection.filters.passages){
        const n=await db.query('SELECT count(*)::int AS n FROM hydrated_passages WHERE account=$1 AND project=$2 AND passage=ANY($3::bigint[])',[...scope,selection.filters.passages]);
        return n.rows[0].n===selection.filters.passages.length?r:{state:'unavailable',reason:'Selection access changed'};
      }
      const {rows:[members]}=await db.query(`SELECT count(*) FILTER(WHERE r.visible)::int AS accessible,
        count(*) FILTER(WHERE NOT r.visible)::int AS withdrawn FROM evidence_set_members m JOIN dated_source_versions v USING(version)
        JOIN source_records r USING(account,project,source,native_id) WHERE m.id=$1`,[b.selection]);
      if(members.withdrawn || (r.result?.groups && members.accessible!==r.result.groups.reduce((n,g)=>n+g.count,0)))
        return {state:'unavailable',reason:'Selection access changed'};
      return r;
    }
    bad('Unknown evidence operation',404);
  });
}

async function structuredAnswer(db,job){
  const members=`FROM evidence_set_members m JOIN dated_source_versions v USING(version)
    JOIN source_records r USING(account,project,source,native_id) WHERE m.id=$1 AND r.visible`;
  const args=[job.selection];
  const groups=(await db.query(`SELECT v.source,v.payload->>'status' AS status,count(*)::int AS count
    ${members} GROUP BY 1,2 ORDER BY 1,2`,args)).rows;
  const total=groups.reduce((n,g)=>n+g.count,0);
  const question=job.question.toLowerCase();
  const metricNames=(await db.query(`SELECT DISTINCT jsonb_object_keys(v.payload->'metrics') AS name ${members}`,args)).rows.map(r=>r.name);
  let metrics=metricNames.filter(k=>question.includes(k.toLowerCase()));
  const overview=/\b(interesting|summari[sz]e|summary|highlights?|standouts?|notable|insights?|overview)\b/.test(question);
  if(overview && !metrics.length)metrics=metricNames.sort().slice(0,8);
  if(!metrics.length && /\b(those|these|them|same)\b/.test(question)){
    const previous=(await db.query("SELECT result->'metrics' AS metrics FROM evidence_questions WHERE selection=$1 AND state='completed' AND created<(SELECT created FROM evidence_questions WHERE id=$2) ORDER BY created DESC LIMIT 1",[job.selection,job.id])).rows[0];
    metrics=(previous?.metrics||[]).filter(k=>metricNames.includes(k));
  }
  const summaries=[];
  for(const key of metrics.slice(0,8)){
    const rows=(await db.query(`SELECT v.source,count(*)::int AS n,min((v.payload->'metrics'->>$2)::double precision) AS minimum,
      max((v.payload->'metrics'->>$2)::double precision) AS maximum,avg((v.payload->'metrics'->>$2)::double precision) AS mean
      ${members} AND jsonb_typeof(v.payload->'metrics'->$2)='number' GROUP BY v.source ORDER BY v.source`,[...args,key])).rows;
    for(const r of rows)summaries.push({metric:key,...r});
  }
  const refs=(await db.query(`SELECT ${summary} ${members} ORDER BY v.version LIMIT 20`,args)).rows;
  const missing=(await db.query(`SELECT v.version::text AS version,v.payload->>'run_reference' AS run ${members}
    AND v.source='mongo-states' AND NOT EXISTS (SELECT FROM source_records target WHERE
    (target.account,target.project,target.source,target.native_id)=(r.account,r.project,'mlflow-runs',v.payload->>'run_reference') AND target.visible)
    ORDER BY v.version LIMIT 20`,args)).rows;
  const counts=groups.map(g=>g.count+' '+g.source+(g.status?' ('+g.status+')':'')).join(', ');
  let answer=`The selection contains ${total} accessible records${counts?': '+counts:''}.`;
  const highlights=[];
  if(overview && metrics.length){
    const pairs=(await db.query(`SELECT v.version::text AS version,v.payload->>'title' AS title,k AS metric,
      (v.payload->'metrics'->>k)::float8 AS actual,(v.payload->'metrics'->>(left(k,-5)||'-shuffle'))::float8 AS shuffled
      FROM (SELECT v.version,v.source,v.payload ${members}) v CROSS JOIN LATERAL jsonb_object_keys(v.payload->'metrics') k
      WHERE v.source='mlflow-runs' AND k=ANY($2) AND right(k,5)='-real'
        AND jsonb_typeof(v.payload->'metrics'->k)='number' AND jsonb_typeof(v.payload->'metrics'->(left(k,-5)||'-shuffle'))='number'
      ORDER BY abs((v.payload->'metrics'->>k)::float8-(v.payload->'metrics'->>(left(k,-5)||'-shuffle'))::float8) DESC,v.version,k LIMIT 4`,[...args,metrics])).rows;
    for(const p of pairs)highlights.push({text:`In ${p.title}, ${p.metric} was ${p.actual} versus ${p.shuffled} for ${p.metric.replace(/-real$/,'-shuffle')} (difference ${Number((p.actual-p.shuffled).toPrecision(6))}).`,version:p.version});
  }
  if(highlights.length){
    const runs=groups.filter(g=>g.source==='mlflow-runs').reduce((n,g)=>n+g.count,0);
    const coverage=summaries.filter(s=>s.source==='mlflow-runs').map(s=>s.n);
    answer=highlights.map(h=>h.text).join(' ');
    if(coverage.length && coverage.every(n=>n===1) && runs>1)
      answer+=` Each reported metric has a value in only one of the ${runs} selected runs. These are within-run comparisons; they do not establish replication.`;
  }else for(const r of summaries) answer+=` ${r.metric} in ${r.source}: ${r.n} numeric observations, range ${r.minimum} to ${r.maximum}, mean ${r.mean}.`;
  if(!summaries.length && !/\b(count|how many|summary|summarize|inventory)\b/.test(question)) answer+=' The available structured checks do not settle this question.';
  const replication=/\breplicat(?:e|ed|ion)\b/.test(question);
  let checks;
  if(replication){
    const evidence=(await db.query(`SELECT v.version::text,v.native_id,v.payload ${members} AND v.payload->>'kind' IN ('protocol','manifest') ORDER BY v.version LIMIT 26`,args)).rows;
    const protocols=evidence.filter(e=>e.payload.kind==='protocol');
    if(protocols.length===1 && evidence.length<=25){
      const protocol={...protocols[0].payload,native_id:protocols[0].native_id,version:protocols[0].version};
      const manifests=evidence.filter(e=>e.payload.kind==='manifest' && e.payload.protocol===protocol.native_id)
        .map(e=>({...e.payload,version:e.version}));
      const originals=manifests.filter(m=>m.execution===protocol.original_execution);
      if(originals.length===1) checks=manifests.filter(m=>m.execution!==protocol.original_execution).map(m=>checkReplication(protocol,originals[0],m));
    }
    if(checks?.some(c=>c.status==='supported'))answer+=' At least one selected candidate meets the cited protocol checks.';
    else answer+=' Independent replication is unverified in this selection. Required protocol, metric, and manifest checks are missing, ambiguous, or failed.';
  }
  const plan={intent:replication?'verify replication':metrics.length?'compare metric observations':'inspect selected records',
    required:replication?['original protocol','distinct native runs','donor and split manifests','comparable metric definition']:metrics.length?['metric key','scope','numeric observations']:['source inventory','run status'],
    operations:['resolve selection','group native records',...(metrics.length?['aggregate selected metrics']:[]),'check publication references'],
    stopReason:replication&&!checks?.length?'required manifest checks unavailable':'bounded structured checks completed'};
  return {answer,plan,checks,metrics,summaries,groups,highlights,citations:refs,unresolvedReferences:missing,coverage:total+' accessible selected records',status:'partial',
    gap:'Inventory counts and native references are verified. Scientific conclusions require cited protocol and control evidence.'};
}

export async function investigateNext(pool,explain) {
  const db=await pool.connect();
  let pending;
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await db.query("UPDATE evidence_questions SET state='completed' WHERE state='synthesizing' AND finished<now()-interval '3 minutes'");
    const {rows:[job]}=await db.query(`SELECT q.id,q.selection,q.question,q.result->>'assess'='true' AS assess,coalesce(q.result->>'inference','auto') AS inference,s.account,s.project,s.filters FROM evidence_questions q
      JOIN evidence_sets s ON s.id=q.selection WHERE state='queued' ORDER BY q.created FOR UPDATE OF q SKIP LOCKED LIMIT 1`);
    if(!job){await db.query('COMMIT');return false;}
    await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",[job.account,job.project]);
    let result;
    if(job.filters.passages){
      const {rows}=await db.query(`SELECT passage::text AS passage,record,part,excerpt,count(*) OVER()::int AS total
        FROM hydrated_passages WHERE account=$1 AND project=$2 AND passage=ANY($3::bigint[]) ORDER BY passage::bigint LIMIT 20`,
        [job.account,job.project,job.filters.passages]);
      const count=rows[0]?.total??0;
      result={groups:[{source:'passages',count}],summaries:[],citations:rows.map(({passage,record,part})=>({passage,record,part})),
        coverage:count+' selected passages',excerpts:rows.slice(0,3).map(r=>({passage:r.passage,text:r.excerpt.slice(0,220)})),
        status:'extractive',gap:'Quoted source previews; model synthesis requires an enabled route.'};
    }else result=await structuredAnswer(db,job);
    const synthesize=explain && (!job.filters.passages || result.groups[0].count===job.filters.passages.length);
    await db.query("UPDATE evidence_questions SET state=$3,result=$2,finished=now() WHERE id=$1",[job.id,result,synthesize?'synthesizing':'completed']);
    if(synthesize)pending={job,result};
    await db.query('COMMIT');
    log.info('investigation.structured_result',{synthesisPending:Boolean(synthesize),groups:result.groups.length});
  } catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  if(pending){
    const {job,result}=pending;
    let model={status:'unavailable'};
    try {
      const receipt=await explain(job,result);
      if(receipt)model={status:receipt.status,route:receipt.route,reason:receipt.reason};
    }finally {await pool.query("UPDATE evidence_questions SET state='completed',result=result || $2::jsonb WHERE id=$1 AND state='synthesizing'",[job.id,{model,inference:job.inference}]);}
  }
  return true;
}
