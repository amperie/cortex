import {pathToFileURL} from "node:url";
import pg from "pg";

const defaultBank=process.env.CORTEX_HINDSIGHT_BANK || "cortex-nuresa-w11";
async function request(path, body, method="POST",bank=defaultBank) {
  const base = process.env.HINDSIGHT_URL;
  if (!base) throw Error("Hindsight is not configured");
  const response = await fetch(new URL("/v1/default/banks/"+bank+path,base), {
    method, headers:{"Content-Type":"application/json"},
    body: body === undefined ? undefined : JSON.stringify(body),
    signal:AbortSignal.timeout(path==="/memories/recall"?4000:method==="DELETE"?30000:180000)
  });
  if (method==="DELETE" && response.status===404) return;
  if (!response.ok) throw Error("Hindsight "+method+" "+path+" returned "+response.status);
  return method==="DELETE" ? undefined : response.json();
}
export async function recallDocumentIds(query,bank) {
  const result=await request("/memories/recall",{query,budget:"mid",max_tokens:3000},"POST",bank);
  return [...new Set(result.results.map(hit=>hit?.document_id).filter(id=>typeof id==='string' && id.length===64))].slice(0,100);
}
export async function recall(pool,query,bank) {
  const ids=await recallDocumentIds(query,bank);
  // Resolve against current authorized source content. Never return stale Hindsight text.
  return (await pool.query(`SELECT account,id,turn,role,title,position,left(body,320) AS excerpt
    FROM hindsight_message_sources WHERE document_id=ANY($1::text[])
    ORDER BY array_position($1::text[],document_id) LIMIT 20`,[ids])).rows;
}
export async function reconcile(pool) {
  const db=await pool.connect();
  try {
    if(!(await db.query("SELECT pg_try_advisory_lock(119734,2) locked")).rows[0].locked)return;
    await db.query("INSERT INTO hindsight_documents(document_id) SELECT document_id FROM hindsight_message_sources ON CONFLICT DO NOTHING");
    const stale=await db.query("SELECT d.document_id FROM hindsight_documents d WHERE NOT EXISTS (SELECT FROM hindsight_message_sources s WHERE s.document_id=d.document_id)");
    for(const {document_id} of stale.rows){
      await request("/documents/"+document_id,undefined,"DELETE");
      await db.query("DELETE FROM hindsight_documents WHERE document_id=$1",[document_id]);
    }
    for(;;){
      const batch=(await db.query(`SELECT s.document_id,s.body FROM hindsight_message_sources s JOIN hindsight_documents d USING(document_id)
        WHERE NOT d.ready ORDER BY s.id,s.position,s.turn LIMIT 24`)).rows;
      if(!batch.length)break;
      const receipt=await request("/memories",{items:batch.map(x=>({document_id:x.document_id,content:x.body})),async:false});
      if(!receipt.success || receipt.async || receipt.items_count!==batch.length)throw Error("Incomplete Hindsight receipt");
      await db.query("UPDATE hindsight_documents SET ready=true WHERE document_id=ANY($1::text[])",[batch.map(x=>x.document_id)]);
    }
  } finally {try{await db.query("SELECT pg_advisory_unlock(119734,2)");}finally{db.release();}}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
 try{await reconcile(pool);}finally{await pool.end();}
}
export async function removeRunBank(name){await request('',undefined,'DELETE',name)}
