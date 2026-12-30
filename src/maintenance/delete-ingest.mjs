import pg from 'pg';
import {ingestName,databaseUrl} from './ingest-databases.mjs';
import {removeRunObject} from '../ingestion/file-store.mjs';
import {removeRunBank} from '../hindsight.mjs';
const fail=(code,message)=>{throw Object.assign(Error(message),{code})};
export async function deleteIngest(pool,base,{name,confirm}){
  if(typeof name!=='string'||!ingestName.test(name)||confirm!==name)fail(400,'Enter the exact saved ingest name');
  const db=await pool.connect();
  try{
    await db.query('SELECT pg_advisory_lock(hashtextextended($1,0))',['delete:'+name]);
    const run=(await db.query('SELECT status, current_database() AS live FROM ingest_runs WHERE name=$1',[name])).rows[0];
    if(!run)fail(404,'Unknown ingest');
    if(run.live===name)fail(403,'The live database is protected');
    if(!['ready','failed','deleting'].includes(run.status))fail(409,'Ingest is not eligible for deletion');
    await db.query("UPDATE ingest_runs SET status='deleting' WHERE name=$1",[name]);
    if((await db.query('SELECT 1 FROM pg_database WHERE datname=$1',[name])).rowCount){
      const target=new pg.Client({connectionString:databaseUrl(base,name)});await target.connect();
      try{if((await target.query("SELECT to_regclass('file_objects') IS NOT NULL AS ready")).rows[0].ready)
        for(const row of (await target.query('SELECT id,bucket,version FROM file_objects')).rows)await removeRunObject(row);
      }finally{await target.end()}
      await removeRunBank(name);
      await db.query('DROP DATABASE "'+name+'" WITH (FORCE)');
    }
    await db.query('DELETE FROM ingest_runs WHERE name=$1',[name]);return {deleted:name};
  }finally{try{await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['delete:'+name])}finally{db.release()}}
}
