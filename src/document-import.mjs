import {prepareDocument,saveDocument} from './knowledge.mjs';
import {reserve,storeOriginal,readOriginal} from './file-store.mjs';

export async function importDocument(pool,input,replayId){
  const db=await pool.connect();
  let lock;
  async function acquire(id){
    if(lock)return;
    const key=JSON.stringify(['document',input.account,id]);
    await db.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[key]);
    lock=key;
  }
  async function lookup(id){
    await acquire(id);
    return (await db.query(`SELECT import_enabled,original_sha256,jsonb_array_length(pages) AS count
      FROM documents WHERE account=$1 AND id=$2`,[input.account,id])).rows[0];
  }
  try{
    if(replayId){
      await acquire(replayId);
      const {rows:[d]}=await db.query(`SELECT kind,title,url,import_enabled,links,
        CASE WHEN kind='website' THEN pages->>0 END AS text,original_sha256 FROM documents WHERE account=$1 AND id=$2`,[input.account,replayId]);
      if(!d)throw Object.assign(Error('Document unavailable'),{code:404});
      if(!d.import_enabled)return {id:replayId,skipped:'paused'};
      input={account:input.account,...d};
      if(d.kind==='pdf'){
        const {rows:[blob]}=await db.query(`SELECT b.bytes,b.object_id,b.sha256,k.bucket,k.version FROM attachment_blobs b LEFT JOIN file_objects k ON k.id=b.object_id
          WHERE b.account=$1 AND b.sha256=$2`,[input.account,d.original_sha256]);
        if(!blob)throw Object.assign(Error('Resubmit this PDF to restore its original'),{code:409});
        input.base64=(await readOriginal(blob)).toString('base64');
      }
    }
    const doc=await prepareDocument(input,replayId?undefined:lookup);
    const existing=doc.cached??await lookup(doc.id);
    if(existing && !existing.import_enabled)return {id:doc.id,skipped:'paused'};
    const objectId=doc.bytes && !existing?.original_sha256?await reserve(db):null;
    await db.query('BEGIN');
    const key=[input.account,doc.id];
    if(doc.cached){
      await db.query(`UPDATE documents SET title=$3,url=coalesce($4,url),updated=now()
        WHERE account=$1 AND id=$2 AND (title,url) IS DISTINCT FROM ($3,coalesce($4,url))`,[...key,input.title,doc.url]);
    }else await saveDocument(db,input,doc,Boolean(replayId));
    if(objectId){
      const hash=await storeOriginal(db,input.account,doc.bytes,objectId);
      await db.query('UPDATE documents SET original_sha256=$3,original_size=$4 WHERE account=$1 AND id=$2',[...key,hash,doc.bytes.length]);
    }
    await db.query('COMMIT');
    return {id:doc.id,pages:doc.cached?.count??doc.pages.length,...(doc.bytes?{extracted:!doc.cached}:{})};
  }catch(e){await db.query('ROLLBACK');throw e;}
  finally{
    try{if(lock)await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[lock]);}
    finally{db.release();}
  }
}
