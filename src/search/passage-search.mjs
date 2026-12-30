import {clockFields,inWindow,visibleAt} from './time-window.mjs';
import {recallDocumentIds,resolveHits} from '../hindsight.mjs';
import {documentVotes} from '../web/document-rank.mjs';
import {log} from '../logging.mjs';

export const savedOriginSql=`CASE WHEN p.kind='document' THEN (SELECT jsonb_build_object('origin','external','storage','saved',
  'source',d.folder_source->'external'->>'source','id',d.folder_source->'external'->>'id','url',d.url)
  FROM documents d WHERE d.account=p.account AND d.id=p.record AND d.folder_source ? 'external') END`;
const fields=clockFields+',p.project,p.passage::text AS passage,p.kind,p.record,p.part,p.first_char,p.char_count,p.excerpt,p.current,'+savedOriginSql+' AS provenance';
export async function searchPassages(db,{account,project,query,strategy="hybrid"},embedding,bank,projects){
  const scope=[account,projects??[project]],channels={},ranking=new Map(),sourceRanks=new Map();
  const add=(name,rows)=>{
    channels[name]=rows.length;sourceRanks.set(name,rows);
    for(const [i,row] of rows.entries()){
      const hit=ranking.get(row.passage)||{...row,score:0,matched:[]};
      hit.score+=1/(61+i);hit.matched.push(name);ranking.set(row.passage,hit);
    }
  };
  const tokens=[...new Set(query.toLowerCase().match(/[\p{L}\p{N}_]+/gu)??[])].filter(t=>t.length>1&&!['what','when','where','why','how','should','does','would','can','the','and','for','in','of','to','on','is','be','by','as','at','or','an','with','from','this','that','our','into','find','about','are'].includes(t)).slice(0,64);
  const terms=projects?"to_tsquery('simple',$3)":"plainto_tsquery('simple',$3)";
  const overlap=projects&&tokens.length>=3;
  const enoughTerms=overlap?`AND (SELECT count(*) FROM unnest($4::text[]) term WHERE words @@ plainto_tsquery('simple',term)) >= $5`:'';
  const lexicalArgs=[...scope,projects?tokens.join(' | '):query];
  if(overlap)lexicalArgs.push(tokens,Math.min(3,Math.ceil(tokens.length/2)));
  if(['hybrid','full_text'].includes(strategy))add('fullText',(await db.query(`SELECT ${fields} FROM dated_passages p WHERE account=$1 AND project=ANY($2::text[]) AND ${visibleAt('p')}
    AND ${inWindow('p')} AND words @@ ${terms} ${enoughTerms} ORDER BY ts_rank(words,${terms}) DESC,passage LIMIT 40`,lexicalArgs)).rows);
  channels.semantic='not configured';
  if(["hybrid","vector"].includes(strategy) && embedding && (await db.query("SELECT to_regclass('passage_embeddings') IS NOT NULL AS ready")).rows[0].ready){
    const vector=await embedding(query);
    if(vector && Array.isArray(vector.values)&&vector.values.length===384&&vector.values.every(Number.isFinite)){
      add('semantic',(await db.query(`SELECT ${fields} FROM dated_passages p JOIN passage_embeddings e USING(passage)
        WHERE p.account=$1 AND p.project=ANY($2::text[]) AND ${visibleAt('p')} AND ${inWindow('p')} AND e.model=$3 ORDER BY e.embedding <=> $4::vector,p.passage LIMIT 40`,
        [...scope,vector.model,JSON.stringify(vector.values)])).rows);
    } else channels.semantic='unavailable';
  }
  if(["hybrid","hindsight"].includes(strategy))try{
    const ids=await recallDocumentIds(query,bank,account,projects?.length===1?projects[0]:projects?null:project);
    add('hindsight',await resolveHits(db,ids,account,projects??project));
  }catch{channels.hindsight='unavailable'}
  const hits=[...ranking.values()].sort((a,b)=>b.score-a.score||Number(b.project===project)-Number(a.project===project)).slice(0,20);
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
