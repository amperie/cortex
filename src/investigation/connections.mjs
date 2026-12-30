const string={type:'string'};
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const array=items=>({type:'array',items});
const angles=['task','mechanism','alternative'];
const plan=object(Object.fromEntries(angles.map(k=>[k,string])));
const idea=object({source:string,observation:string,transfer:string,limit:string,action:string});
const proposals=object({connections:array(idea)});
const verdict=object({checks:array(object({source:string,supported:{type:'boolean'},useful:{type:'boolean'},reason:string}))});
const recordKey=p=>JSON.stringify([p.project,p.kind,p.record]);
const nonempty=s=>typeof s==='string'&&s.trim().length>0;

export async function discoverConnections({brief,anchor,config,infer,search,open,notes}){
  const context=JSON.stringify({brief,anchor:anchor?.excerpt.slice(0,600),anchorTime:anchor?.event_time,anchorTimeBasis:anchor?.time_basis});
  const queries=await infer('plan',plan,config.planInstruction+' Input: '+context,v=>angles.every(k=>nonempty(v?.[k])&&v[k].length<=300));
  if(!queries)return {connections:[],reason:'Search planning unavailable',queries:[]};
  const searches=[];
  for(const query of new Set([...angles.map(k=>queries[k].trim()),brief.slice(0,1000)]))searches.push({query,hits:(await search(query)).hits});
  // Interleave the three angles so literal matches cannot crowd out mechanism matches.
  const candidates=[],seen=new Set(anchor?[recordKey(anchor)]:[]);
  for(let rank=0;rank<20&&candidates.length<config.maxCandidates;rank++){
    for(const result of searches){
      const hit=result.hits[rank];
      if(!hit||seen.has(recordKey(hit))||candidates.length>=config.maxCandidates)continue;
      seen.add(recordKey(hit));
      const p=await open(hit);if(!p?.current)continue;
      const excerpt=p.excerpt.slice(0,config.excerptChars).trim();
      if(excerpt.length<24)continue;
      candidates.push({...hit,event_time:p.event_time,time_basis:p.time_basis,time_precision:p.time_precision,excerpt,key:'S'+(candidates.length+1)});
    }
  }
  const byId=new Map(candidates.map(p=>[p.key,p]));
  const diagnostics={queries,considered:candidates.map(({project,kind,record,passage,version})=>({project,kind,record,passage,version}))};
  const empty=reason=>({...diagnostics,connections:[],reason});
  if(!candidates.length)return empty('No eligible source passages found');
  const sources=[];
  for(const p of candidates)sources.push({source:p.key,project:p.project,record:p.record.slice(0,150),kind:p.kind,event_time:p.event_time,time_basis:p.time_basis,time_precision:p.time_precision,excerpt:p.excerpt,priorRationale:await notes(p)});
  const draft=await infer('answer',proposals,config.answerInstruction+' Input: '+context+' Sources: '+JSON.stringify(sources),
    v=>Array.isArray(v?.connections)&&v.connections.length<=3&&v.connections.every(c=>byId.has(c.source)&&Object.values(c).every(nonempty))&&new Set(v.connections.map(c=>c.source)).size===v.connections.length);
  if(!draft?.connections.length)return empty(draft?'No useful connection found':'Synthesis unavailable');
  const reviewInput=draft.connections.map(c=>({...c,excerpt:byId.get(c.source).excerpt}));
  const review=await infer('answer',verdict,config.reviewInstruction+' Input: '+context+' Candidates: '+JSON.stringify(reviewInput),
    v=>Array.isArray(v?.checks)&&v.checks.length===reviewInput.length&&reviewInput.every(c=>v.checks.filter(k=>k.source===c.source&&typeof k.supported==='boolean'&&typeof k.useful==='boolean'&&nonempty(k.reason)).length===1));
  if(!review)return empty('Evidence review unavailable');
  const connections=[];
  for(const c of draft.connections){
    const check=review.checks.find(k=>k.source===c.source);
    if(!check.supported||!check.useful)continue;
    const p=byId.get(c.source),fresh=await open(p);
    if(!fresh?.current||!fresh.excerpt.includes(p.excerpt))continue;
    const {source,...details}=c;
    connections.push({...details,review:check.reason,citation:{event_time:fresh.event_time,time_basis:fresh.time_basis,time_precision:fresh.time_precision,project:p.project,kind:p.kind,record:p.record,title:fresh.title||p.title||p.record,...(p.version?{version:p.version}:{passage:p.passage}),quote:p.excerpt}});
  }
  return {...diagnostics,connections,reason:connections.length?'':'No candidate passed evidence and usefulness review'};
}
