import pg from 'pg';
import {pathToFileURL} from 'node:url';
import {reconcile} from './hindsight.mjs';
import {databaseUrl} from './maintenance/ingest-databases.mjs';
import {migrate} from './migrate.mjs';
import {log} from './logging.mjs';

export async function syncCatalog(pool,base){
  const runs=(await pool.query("SELECT name FROM ingest_runs WHERE status<>'deleting' ORDER BY started DESC")).rows;
  for(const name of [null,...runs.map(r=>r.name)]){
    const guard=await pool.connect();
    let target;
    try{
      if(name){
        if(!(await guard.query("SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS ok",['delete:'+name])).rows[0].ok)continue;
        if(!(await guard.query("SELECT 1 FROM ingest_runs WHERE name=$1 AND status<>'deleting'",[name])).rowCount)continue;
        target=new pg.Pool({connectionString:databaseUrl(base,name),max:2});
        if(!(await target.query("SELECT to_regclass('ingest_runs') IS NOT NULL AS initialized")).rows[0].initialized)continue;
        await migrate(target);
      }
      await reconcile(target||pool,name||undefined,8);
    }catch(err){log.warn('hindsight.reconciliation_pending',{database:name||'live',reason:err.message})}
    finally{
      if(target)await target.end();
      if(name)await guard.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['delete:'+name]);
      guard.release();
    }
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
 try{
   await migrate(pool);
   do{
     await syncCatalog(pool,process.env.DATABASE_URL);
     if(!process.argv.includes('--watch'))break;
     await new Promise(r=>setTimeout(r,15000));
   }while(true);
 }finally{await pool.end()}
}
