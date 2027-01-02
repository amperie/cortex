import {randomUUID} from 'node:crypto';
import {log} from '../logging.mjs';

// Store only source references. Authorization, evidence and model policy are rebuilt on every lease.
export async function enqueue(db,scope,request,remaining){
  await db.query(`INSERT INTO topic_jobs(scope_key,generation,request,remaining) VALUES($1,$2,$3,$4)
    ON CONFLICT(scope_key) DO UPDATE SET generation=excluded.generation,request=excluded.request,
    remaining=excluded.remaining,attempts=0,failed=0,due=now(),lease=null`,[scope,randomUUID(),request,remaining]);
}

export async function work(db,run){
  const lease=randomUUID();
  const {rows:[job]}=await db.query(`UPDATE topic_jobs SET due=now()+interval '5 minutes',lease=$1 WHERE scope_key=(
    SELECT scope_key FROM topic_jobs WHERE cardinality(remaining)>0 AND due<=now()
    ORDER BY due FOR UPDATE SKIP LOCKED LIMIT 1)
    RETURNING scope_key,generation,lease,request,attempts,remaining[1:10] AS ids`,[lease]);
  if(!job)return;
  let done=0,failed=0;
  try{
    done=await run(job);
    if(!Number.isInteger(done)||done<1||done>job.ids.length)throw Error();
  }catch(e){
    done=0;
    if(e.code===409||job.attempts>=3)failed=1;
    log.warn('topics.deferred',{attempt:job.attempts+1,failed});
  }
  await db.query(`UPDATE topic_jobs SET remaining=remaining[($2::int+1):],failed=failed+$3,
    attempts=CASE WHEN $2>0 THEN 0 ELSE attempts+1 END,lease=null,
    due=now()+CASE WHEN $2>0 THEN interval '0 seconds' ELSE interval '15 seconds' END
    WHERE lease=$1`,[lease,done+failed,failed]);
}

export function startWorker(db,run){
  let busy=false;
  setInterval(async()=>{
    if(busy)return;
    busy=true;
    try{await work(db,run)}catch{log.warn('topics.worker_failed')}finally{busy=false}
  },1500).unref();
}
