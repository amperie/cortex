import {inWindow} from './search/time-window.mjs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import pg from 'pg';

export const liveBank=()=>process.env.CORTEX_HINDSIGHT_BANK || 'cortex-nuresa-w11';
const baseUrl=()=>process.env.HINDSIGHT_URL || 'http://127.0.0.1:8892';
const tag=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex');
async function request(path,body,method='POST',bank=liveBank()){
  const response=await fetch(new URL('/v1/default/banks/'+encodeURIComponent(bank+'-passages')+path,baseUrl()),{
    method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),
    signal:AbortSignal.timeout(path.endsWith('/recall')?4000:method==='DELETE'?30000:180000)
  });
  if(method==='DELETE'&&response.status===404)return;
  if(!response.ok)throw Error('Hindsight '+method+' '+path+' returned '+response.status);
  return method==='DELETE'?undefined:response.json();
}
export async function recallDocumentIds(query,bank,account,project){
  const tags=project==null?[tag(account)]:[tag(account,project)];
  const result=await request('/memories/recall',{query,tags,budget:'mid',max_tokens:3000},'POST',bank);
  return [...new Set(result.results.map(hit=>hit.document_id).filter(id=>typeof id==='string'&&id.length===64))].slice(0,100);
}
const scopes=`SELECT account,project FROM chats UNION SELECT account,project FROM projects
 UNION SELECT account,project FROM source_import_settings
 UNION SELECT DISTINCT account,coalesce(to_jsonb(d)->'folder_source'->>'project','Unassigned') FROM documents d`;
const setScope=(db,a,p)=>db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",[a,p]);

export async function resolveHits(db,ids,account,project){
  if(!ids.length)return [];
  return (await db.query(`SELECT h.document_id,p.passage::text,p.kind,p.record,p.part,p.first_char,p.char_count,p.excerpt,p.current,
    p.event_time,p.time_basis,p.time_precision,p.first_observed_at,p.account,p.project,p.record AS id,CASE WHEN p.kind='chat' THEN p.part END AS turn,t.role,t.position,
    coalesce(c.title,d.title,p.record) AS title FROM hindsight_passage_receipts h JOIN dated_passages p
    ON (p.passage,p.account,p.project)=(h.passage,h.account,h.project)
    LEFT JOIN chats c ON p.kind='chat' AND (c.account,c.id)=(p.account,p.record)
    LEFT JOIN turns t ON (t.account,t.id,t.turn)=(c.account,c.id,p.part)
    LEFT JOIN documents d ON p.kind IN ('document','document-info','folder-context') AND (d.account,d.id)=(p.account,p.record)
    WHERE p.current AND ${inWindow('p')} AND p.account=$1 AND p.project=ANY($2::text[]) AND h.document_id=ANY($3::text[])
    ORDER BY array_position($3::text[],h.document_id)`,[account,Array.isArray(project)?project:[project],ids])).rows;
}
export async function recall(pool,query,bank,account,project){
  const ids=await recallDocumentIds(query,bank,account,project);
  if(!ids.length)return [];
  const db=await pool.connect();
  try{
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const projects=project?[project]:(await db.query('SELECT DISTINCT project FROM hindsight_passage_receipts WHERE account=$1 AND document_id=ANY($2::text[])',[account,ids])).rows.map(r=>r.project);
    const hits=[];
    for(const p of projects){await setScope(db,account,p);hits.push(...await resolveHits(db,ids,account,p))}
    await db.query('COMMIT');
    return hits.sort((a,b)=>ids.indexOf(a.document_id)-ids.indexOf(b.document_id)).slice(0,20);
  }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
}

export async function reconcile(pool,bank,maxBatches=Infinity,wait=false){
  const db=await pool.connect();
  try{
    if(wait)await db.query('SELECT pg_advisory_lock(119734,2)');
    else if(!(await db.query('SELECT pg_try_advisory_lock(119734,2) locked')).rows[0].locked)return;
    if(!bank && (await db.query('SELECT phase FROM live_ingest_gate WHERE id')).rows[0].phase!=='active')return;
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await db.query('CREATE TEMP TABLE hs_batch(document_id text PRIMARY KEY,passage bigint,account text,project text,body text,event_time timestamptz,time_basis text,time_precision text)');
    await db.query('CREATE TEMP TABLE hs_extra(account text,kind text,record text,part text,PRIMARY KEY(account,kind,record,part)) ON COMMIT DROP');
    for(const {account,project} of (await db.query(scopes)).rows){
      await setScope(db,account,project);
      const args=[account,project];
      await db.query(`INSERT INTO hs_extra SELECT account,kind,record,part FROM hindsight_extra_sources
        WHERE account=$1 AND project=$2 ON CONFLICT DO NOTHING`,args);
      await db.query(`SELECT cortex_index_section(e.account,e.kind,e.record,e.part,e.body,NULL)
        FROM hindsight_extra_sources e WHERE account=$1 AND project=$2 AND NOT EXISTS
        (SELECT FROM passage_sections s WHERE (s.account,s.kind,s.record,s.part)=(e.account,e.kind,e.record,e.part) AND current)`,args);
      await db.query(`INSERT INTO hs_batch SELECT encode(sha256(convert_to(jsonb_build_array(account,project,passage)::text,'UTF8')),'hex'),
        passage,account,project,excerpt,event_time,time_basis,time_precision FROM dated_passages WHERE account=$1 AND project=$2 AND current AND excerpt ~ '[^[:space:]]'`,args);
    }
    await db.query(`DELETE FROM passage_sections s WHERE kind IN ('structured','attachment','document-info')
      AND NOT EXISTS(SELECT FROM hs_extra e WHERE (e.account,e.kind,e.record,e.part)=(s.account,s.kind,s.record,s.part))`);
    await db.query(`INSERT INTO hindsight_passage_receipts(document_id,passage,account,project)
      SELECT document_id,passage,account,project FROM hs_batch ON CONFLICT DO NOTHING`);
    await db.query('COMMIT');
    // Old pilot clients may still have retained messages in their original bank.
    for(const {document_id} of (await db.query('SELECT document_id FROM hindsight_documents d WHERE NOT EXISTS(SELECT FROM hindsight_message_sources s WHERE s.document_id=d.document_id)')).rows){
      const res=await fetch(new URL('/v1/default/banks/'+encodeURIComponent(bank??liveBank())+'/documents/'+document_id,baseUrl()),{method:'DELETE',signal:AbortSignal.timeout(30000)});
      if(!res.ok && res.status!==404)throw Error('Legacy document deletion failed');
      await db.query('DELETE FROM hindsight_documents WHERE document_id=$1',[document_id]);
    }
    for(const {document_id} of (await db.query('SELECT document_id FROM hindsight_passage_receipts d WHERE NOT EXISTS(SELECT FROM hs_batch b WHERE b.document_id=d.document_id)')).rows){
      await request('/documents/'+document_id,undefined,'DELETE',bank);
      await db.query('DELETE FROM hindsight_passage_receipts WHERE document_id=$1',[document_id]);
    }
    let after='';
    for(let n=0;n<maxBatches;n++){
      const batch=(await db.query('SELECT b.* FROM hs_batch b JOIN hindsight_passage_receipts d USING(document_id) WHERE (NOT d.ready OR (d.retained_time,d.retained_basis,d.retained_precision) IS DISTINCT FROM (b.event_time,b.time_basis,b.time_precision)) AND b.document_id>$1 ORDER BY b.document_id LIMIT 24',[after])).rows;
      if(!batch.length)break;
      after=batch.at(-1).document_id;
      const receipt=await request('/memories',{items:batch.map(x=>({document_id:x.document_id,content:x.body,timestamp:x.event_time.toISOString(),metadata:{time_basis:x.time_basis,time_precision:x.time_precision},tags:[tag(x.account),tag(x.account,x.project)]})),async:false},'POST',bank);
      if(!receipt.success||receipt.async||receipt.items_count!==batch.length)throw Error('Incomplete Hindsight receipt');
      await db.query('UPDATE hindsight_passage_receipts d SET ready=true,retained_time=b.event_time,retained_basis=b.time_basis,retained_precision=b.time_precision FROM hs_batch b WHERE b.document_id=d.document_id AND d.document_id=ANY($1::text[])',[batch.map(x=>x.document_id)]);
    }
  }finally{
    try{await db.query('ROLLBACK');await db.query('DROP TABLE IF EXISTS pg_temp.hs_batch');await db.query('SELECT pg_advisory_unlock(119734,2)')}finally{db.release()}
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
 try{await reconcile(pool,undefined,Infinity,process.argv.includes('--wait'));}finally{await pool.end()}
}
export async function removeRunBank(name){
  await request('',undefined,'DELETE',name);
  const response=await fetch(new URL('/v1/default/banks/'+encodeURIComponent(name),baseUrl()),{method:'DELETE',signal:AbortSignal.timeout(30000)});
  if(!response.ok && response.status!==404)throw Error('Legacy bank deletion failed');
}
