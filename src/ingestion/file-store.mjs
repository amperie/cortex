import {createHash,randomUUID} from "node:crypto";
import {buffer} from "node:stream/consumers";
import {S3Client,PutObjectCommand,GetObjectCommand,HeadObjectCommand,DeleteObjectCommand} from "@aws-sdk/client-s3";

import '../config.mjs';

const endpoint=process.env.CORTEX_MINIO_ENDPOINT;
const region=process.env.CORTEX_MINIO_REGION || "us-east-1";
const bucket=process.env.CORTEX_MINIO_BUCKET || "cortex-files";
const client=endpoint && new S3Client({endpoint,region,forcePathStyle:true,
  credentials:{accessKeyId:process.env.CORTEX_MINIO_ACCESS_KEY,secretAccessKey:process.env.CORTEX_MINIO_SECRET_KEY}});
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const key=id=>"cortex/originals/"+id;
const unavailable=(reason="File storage unavailable",cause)=>Object.assign(Error(reason,{cause}),{code:503});

export async function reserve(db) {
  if(!client) throw unavailable("MinIO endpoint is not configured");
  const id=randomUUID();
  await db.query("INSERT INTO file_objects(id,bucket) VALUES($1,$2)",[id,bucket]);
  return id;
}

export async function storeOriginal(db,account,bytes,id) {
  const hash=digest(bytes);
  if((await db.query("SELECT 1 FROM attachment_blobs WHERE account=$1 AND sha256=$2",[account,hash])).rowCount) {
    await db.query("DELETE FROM file_objects WHERE id=$1",[id]);
    return hash;
  }
  await db.query("SELECT id FROM file_objects WHERE id=$1 FOR UPDATE",[id]);
  let receipt;
  try {receipt=await client.send(new PutObjectCommand({Bucket:bucket,Key:key(id),Body:bytes,ContentType:"application/octet-stream"}));}
  catch(cause){throw unavailable("MinIO "+(cause.code||cause.name)+": "+cause.message,cause);}
  await db.query("UPDATE file_objects SET version=$2 WHERE id=$1",[id,receipt.VersionId || null]);
  await db.query("INSERT INTO attachment_blobs(account,sha256,object_id) VALUES($1,$2,$3)",[account,hash,id]);
  return hash;
}

export async function readOriginal(row) {
  if(row.bytes!==null) return row.bytes;
  if(!client) throw unavailable("MinIO endpoint is not configured");
  try {
    const object=await client.send(new GetObjectCommand({Bucket:row.bucket,Key:key(row.object_id),VersionId:row.version || undefined}));
    const bytes=await buffer(object.Body);
    if(digest(bytes)!==row.sha256) throw Error();
    return bytes;
  } catch {throw unavailable();}
}

export async function collectOrphans(pool) {
  if(!client) return;
  const db=await pool.connect();
  try {
    await db.query("BEGIN");
    const {rows}=await db.query(`SELECT f.* FROM file_objects f WHERE created<now()-interval '1 hour'
      AND NOT EXISTS(SELECT 1 FROM attachment_blobs b WHERE b.object_id=f.id)
      ORDER BY created LIMIT 32 FOR UPDATE OF f SKIP LOCKED`);
    for(const row of rows) {
      try {
        const target={Bucket:row.bucket,Key:key(row.id)};
        const version=row.version || (await client.send(new HeadObjectCommand(target))).VersionId;
        await client.send(new DeleteObjectCommand({...target,VersionId:version}));
      } catch(e) {if(e.$metadata?.httpStatusCode!==404) throw e;}
      await db.query("DELETE FROM file_objects WHERE id=$1",[row.id]);
    }
    await db.query("COMMIT");
  } catch(e) {await db.query("ROLLBACK");throw e;} finally {db.release();}
}
export async function removeRunObject(row){
  if(!client||row.bucket!==bucket)throw unavailable();
  const target={Bucket:bucket,Key:key(row.id)};
  try{
    const version=row.version||(await client.send(new HeadObjectCommand(target))).VersionId;
    await client.send(new DeleteObjectCommand({...target,VersionId:version}));
  }catch(e){if(e.$metadata?.httpStatusCode!==404)throw e}
}
