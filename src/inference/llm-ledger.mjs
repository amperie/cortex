// Session locks span provider I/O without holding a database transaction open.
export async function withJob(pool, job, profile, run, localSlots=1) {
  const db = await pool.connect();
  const locks = [];
  const lock = async parts => {
    const key = JSON.stringify(parts);
    const {rows} = await db.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS ok',[key]);
    if (rows[0].ok) locks.push(key);
    return rows[0].ok;
  };
  try {
    if (!await lock(['llm-job',job.workspace,job.id])) return {status:'pending',reason:'job busy'};
    const args = [job.workspace,job.id];
    const pending = await db.query('SELECT input_key FROM llm_pending_jobs WHERE workspace=$1 AND job_id=$2',args);
    if (pending.rows.length && pending.rows[0].input_key!==job.inputKey) throw Error('Job identity reused for changed input');
    async function defer(reason) {
      const {rows}=await db.query(`INSERT INTO llm_pending_jobs(workspace,job_id,input_key,task,reason,retry_at)
        VALUES($1,$2,$3,$4,$5,now()+interval '30 seconds')
        ON CONFLICT(workspace,job_id) DO UPDATE SET reason=EXCLUDED.reason,retry_at=EXCLUDED.retry_at
        RETURNING retry_at`,[...args,job.inputKey,job.task,reason]);
      return {status:'pending',reason,retryAt:rows[0].retry_at};
    }
    const {rows} = await db.query('SELECT * FROM llm_job_attempts WHERE workspace=$1 AND job_id=$2 ORDER BY attempt DESC LIMIT 1',args);
    const prior = rows[0];
    if (prior && prior.input_key !== job.inputKey) throw Error('Job identity reused for changed input');
    if (prior?.status === 'completed') return {status:'completed',replayed:true,route:prior.route};
    await db.query("UPDATE llm_job_attempts SET status='interrupted',reason='lost worker',finished_at=now() WHERE workspace=$1 AND job_id=$2 AND status='started'",args);
    async function slot(limit){
      for(let i=0;i<limit;i++)if(await lock(['llm-slot',job.task,i]))return i;
      return -1;
    }
    const admitted=await slot(Math.max(profile.concurrency,localSlots));
    if (admitted<0) return await defer('task busy');
    let remoteSlot=admitted<profile.concurrency;
    let attempt = prior?.attempt ?? 0;
    return await run({
      defer,
      async admitRemote(){
        if(!remoteSlot)remoteSlot=(await slot(profile.concurrency))>=0;
        return remoteSlot;
      },
      async remoteEnabled(){return (await db.query("SELECT enabled FROM llm_remote_setting WHERE singleton")).rows[0]?.enabled===true;},
      async override() {
        const {rows:[row]}=await db.query(`SELECT
          (SELECT to_jsonb(s) FROM llm_task_routing s WHERE s.task=$2) AS settings,
          (SELECT to_jsonb(o) FROM llm_route_overrides o WHERE workspace=$1 AND task=$2 ORDER BY revision DESC LIMIT 1) AS scope`,[job.workspace,job.task]);
        return {settings:row.settings,routes:row.scope?.routes,revision:[row.settings?.revision??0,row.scope?.revision??0].join('.')};
      },
      async start(route, model, revision, cost, workspaceLimit) {
        await db.query('BEGIN');
        try {
          if (cost > 0) {
            // Lock the workspace total before its task row in every transaction.
            for (const [scope,limit] of [['*',workspaceLimit],[job.task,profile.dailyCloudUsd]]) {
              const {rowCount} = await db.query(`INSERT INTO llm_daily_reservations AS r(workspace,task,day,usd)
                SELECT $1,$2,(now() AT TIME ZONE 'UTC')::date,$3::numeric WHERE $3::numeric <= $4::numeric
                ON CONFLICT(workspace,task,day) DO UPDATE SET usd=r.usd+EXCLUDED.usd
                WHERE r.usd+EXCLUDED.usd <= $4::numeric`,[job.workspace,scope,cost,limit]);
              if (!rowCount) { await db.query('ROLLBACK'); return false; }
            }
          }
          await db.query(`INSERT INTO llm_job_attempts(workspace,job_id,attempt,task,route,model,config_revision,status,input_key,reserved_usd)
            VALUES($1,$2,$3,$4,$5,$6,$7,'started',$8,$9)`,[...args,++attempt,job.task,route,model,revision,job.inputKey,cost]);
          await db.query('COMMIT');
          return true;
        } catch (error) { await db.query('ROLLBACK'); throw error; }
      },
      async finish(status,reason,usage,commit) {
        await db.query('BEGIN');
        try {
          if (commit) await commit(db);
          if (status==='completed') await db.query('DELETE FROM llm_pending_jobs WHERE workspace=$1 AND job_id=$2',args);
          await db.query('UPDATE llm_job_attempts SET status=$4,reason=$5,usage_tokens=$6,finished_at=now() WHERE workspace=$1 AND job_id=$2 AND attempt=$3',[...args,attempt,status,reason,usage]);
          await db.query('COMMIT');
        } catch (error) { await db.query('ROLLBACK'); throw error; }
      }
    });
  } finally {
    try {
      for (const key of locks.reverse()) await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[key]);
    } catch (error) { db.release(error); throw error; }
    db.release();
  }
}
