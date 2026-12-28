export const documentKey=hit=>(hit.kind==='chat'?'chat:':'doc:')+hit.record;

// Each channel votes once per source using its best passage rank.
export function documentVotes(channels){
  const documents=new Map();
  for(const [channel,hits] of channels){
    const seen=new Set();
    for(const [index,hit] of hits.entries()){
      const id=documentKey(hit);
      if(seen.has(id))continue;
      seen.add(id);
      const doc=documents.get(id)||{id,votes:[]};
      doc.votes.push({channel,rank:index+1,passage:hit.passage});
      documents.set(id,doc);
    }
  }
  return [...documents.values()];
}
export function scoreDocument(votes,citers){
  return votes.reduce((n,v)=>n+61/(60+v.rank),0)+Math.log2(1+citers.length);
}
export function rankBatch(records,links,matched,searches){
  const catalog=new Map(records.map(r=>[r.id,r])),batch=new Map(matched.map(r=>[r.id,r]));
  const docs=new Map();
  const ensure=id=>{
    if(!catalog.has(id))return;
    if(!docs.has(id))docs.set(id,{record:catalog.get(id),votes:new Map(),citers:new Set(),support:new Set()});
    return docs.get(id);
  };
  const isDoc=id=>id.startsWith('chat:')||id.startsWith('doc:');
  for(const {project,documents} of searches)for(const {id,votes} of documents){
    const d=ensure(id);if(!d)continue;
    for(const v of votes)if(!d.votes.has(v.channel)||d.votes.get(v.channel).rank>v.rank)d.votes.set(v.channel,{...v,project});
  }
  for(const r of matched){
    if(isDoc(r.id))ensure(r.id);
    for(const c of r.metadata.citations||[])ensure('chat:'+c.chat)?.support.add(r.id);
    if(r.location==='turns')ensure('chat:'+r.metadata.id)?.support.add(r.id);
    if(r.id.startsWith('page:'))ensure(r.id.slice(0,r.id.lastIndexOf(':')).replace(/^page:/,'doc:'))?.support.add(r.id);
  }
  const sourceIds=new Set([...batch.keys(),...docs.keys()]);
  for(const e of links){
    if(sourceIds.has(e.subject)&&e.subject!==e.object&&isDoc(e.object)&&
      ['Source hyperlink','User-confirmed','Stored reference'].includes(e.status)&&
      ['mentions','references','builds on','revises','responds to','cites'].includes(e.predicate))ensure(e.object)?.citers.add(e.subject);
  }
  return [...docs.values()].map(d=>{
    const votes=[...d.votes.values()],citers=[...d.citers].sort();
    return {...d.record,votes,citers,support:[...d.support],score:scoreDocument(votes,citers)};
  }).sort((a,b)=>b.score-a.score||b.citers.length-a.citers.length||a.id.localeCompare(b.id));
}
