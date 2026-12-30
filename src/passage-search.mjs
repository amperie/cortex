import {recallDocumentIds,resolveHits} from './hindsight.mjs';
import {documentVotes} from './document-rank.mjs';
import {log} from './logging.mjs';

export const savedOriginSql=`CASE WHEN p.kind='document' THEN (SELECT jsonb_build_object('origin','external','storage','saved',
  'source',d.folder_source->'external'->>'source','id',d.folder_source->'external'->>'id','url',d.url)
  FROM documents d WHERE d.account=p.account AND d.id=p.record AND d.folder_source ? 'external') END`;
const fields='p.passage::text AS passage,p.kind,p.record,p.part,p.first_char,p.char_count,p.excerpt,p.current,'+savedOriginSql+' AS provenance';
export async function searchPassages(db,{account,project,query,strategy="hybrid"},embedding,bank){
  const scope=[account,project],channels={},ranking=new Map(),sourceRanks=new Map();
  const add=(name,rows)=>{
    channels[name]=rows.length;sourceRanks.set(name,rows);
    for(const [i,row] of rows.entries()){
      const hit=ranking.get(row.passage)||{...row,score:0,matched:[]};
      hit.score+=1/(61+i);hit.matched.push(name);ranking.set(row.passage,hit);
    }
  };
  if(['hybrid','full_text'].includes(strategy))add('fullText',(await db.query(`SELECT ${fields} FROM hydrated_passages p WHERE account=$1 AND project=$2 AND current
    AND words @@ plainto_tsquery('simple',$3) ORDER BY ts_rank(words,plainto_tsquery('simple',$3)) DESC,passage LIMIT 40`,[...scope,query])).rows);
  channels.semantic='not configured';
  if(["hybrid","vector"].includes(strategy) && embedding && (await db.query("SELECT to_regclass('passage_embeddings') IS NOT NULL AS ready")).rows[0].ready){
    const vector=await embedding(query);
    if(vector && Array.isArray(vector.values)&&vector.values.length===384&&vector.values.every(Number.isFinite)){
      add('semantic',(await db.query(`SELECT ${fields} FROM hydrated_passages p JOIN passage_embeddings e USING(passage)
        WHERE p.account=$1 AND p.project=$2 AND p.current AND e.model=$3 ORDER BY e.embedding <=> $4::vector,p.passage LIMIT 40`,
        [...scope,vector.model,JSON.stringify(vector.values)])).rows);
    } else channels.semantic='unavailable';
  }
  if(["hybrid","hindsight"].includes(strategy))try{
    const ids=await recallDocumentIds(query,bank,account,project);
    add('hindsight',await resolveHits(db,ids,account,project));
  }catch{channels.hindsight='unavailable'}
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
