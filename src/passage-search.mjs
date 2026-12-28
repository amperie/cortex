import {recallDocumentIds} from './hindsight.mjs';
import {documentVotes} from './document-rank.mjs';
import {log} from './logging.mjs';

const fields='p.passage::text AS passage,p.kind,p.record,p.part,p.first_char,p.char_count,p.excerpt,p.current';
export async function searchPassages(db,{account,project,query},embedding,bank){
  const scope=[account,project],channels={},ranking=new Map(),sourceRanks=new Map();
  const add=(name,rows)=>{
    channels[name]=rows.length;sourceRanks.set(name,rows);
    for(const [i,row] of rows.entries()){
      const hit=ranking.get(row.passage)||{...row,score:0,matched:[]};
      hit.score+=1/(61+i);hit.matched.push(name);ranking.set(row.passage,hit);
    }
  };
  add('fullText',(await db.query(`SELECT ${fields} FROM hydrated_passages p WHERE account=$1 AND project=$2 AND current
    AND words @@ plainto_tsquery('simple',$3) ORDER BY ts_rank(words,plainto_tsquery('simple',$3)) DESC,passage LIMIT 40`,[...scope,query])).rows);
  channels.semantic='not configured';
  if(embedding && (await db.query("SELECT to_regclass('passage_embeddings') IS NOT NULL AS ready")).rows[0].ready){
    const vector=await embedding(query);
    if(vector && Array.isArray(vector.values)&&vector.values.length===384&&vector.values.every(Number.isFinite)){
      add('semantic',(await db.query(`SELECT ${fields} FROM hydrated_passages p JOIN passage_embeddings e USING(passage)
        WHERE p.account=$1 AND p.project=$2 AND p.current AND e.model=$3 ORDER BY e.embedding <=> $4::vector,p.passage LIMIT 40`,
        [...scope,vector.model,JSON.stringify(vector.values)])).rows);
    } else channels.semantic='unavailable';
  }
  channels.hindsight='outside enrolled bank';
  if(account==='codex-w11' && project===process.env.CORTEX_HINDSIGHT_PROJECT && process.env.HINDSIGHT_URL){
    let ids;
    try{ids=await recallDocumentIds(query,bank);}catch{channels.hindsight='unavailable';}
    if(ids?.length===0) channels.hindsight=0;
    if(ids?.length){
      // A message-level projection can locate a precise passage only for a single-passage turn.
      const matches=(await db.query(`WITH candidates AS (SELECT s.id,s.turn,r.ord FROM unnest($3::text[]) WITH ORDINALITY r(doc,ord)
        JOIN hindsight_message_sources s ON s.document_id=r.doc WHERE s.account=$1)
        SELECT ${fields},count(*) OVER(PARTITION BY p.record,p.part)::int AS spans FROM hydrated_passages p JOIN candidates c ON (p.record,p.part)=(c.id,c.turn)
        WHERE p.account=$1 AND p.project=$2 AND p.current AND p.kind='chat' ORDER BY c.ord,p.first_char`,[...scope,ids])).rows;
      add('hindsight',matches.filter(r=>r.spans===1));
    }
  }
  const hits=[...ranking.values()].sort((a,b)=>b.score-a.score).slice(0,20);
  const write=Object.values(channels).includes('unavailable')?log.warn:log.info;
  write('passages.search',{...channels,returned:hits.length});
  return {hits,channels,documents:documentVotes(sourceRanks)};
}

export async function embedQuery(query){
  try{
    const url=new URL(process.env.CORTEX_EMBED_URL);
    if(!['127.0.0.1','[::1]'].includes(url.hostname) || url.protocol!=='http:')return null;
    const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(2000),headers:{'content-type':'application/json'},body:JSON.stringify({text:query})});
    return r.ok?await r.json():null;
  }catch{return null;}
}
