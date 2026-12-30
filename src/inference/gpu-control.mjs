import {log} from '../logging.mjs';

export async function gpuStatus(pool, config) {
  const {rows:[row]}=await pool.query(`SELECT c.desired_enabled AS enabled,c.generation,
    CASE WHEN o.seen > now()-interval '10 seconds' AND c.generation=o.generation THEN o.status
      ELSE 'Awaiting controller' END AS status,o.model,o.revision,o.owned_mib,o.other_mib,o.active,o.seen
    FROM llm_gpu_control c LEFT JOIN llm_gpu_observation o USING(gpu_uuid) WHERE gpu_uuid=$1`,[config.gpu]);
  return {gpu:config.gpu,gpus:config.localRuntime?.gpus??[config.gpu],engine:config.localRuntime?.engine??'transformers',
    quantization:config.localRuntime?.quantization,maxBatchRequests:config.localRuntime?.engine==='ollama'?1:config.localRuntime?.maxBatchRequests??1,
    vramReserveMiB:config.localRuntime?.vramReserveMiB??512,...row, fallback:Object.fromEntries(Object.entries(config.tasks).map(([task,p])=>
    [task,p.routes.filter(name=>config.routes[name].provider!=='local')]))};
}

export async function setGpu(pool,config,{generation,enabled}) {
  if (!/^\d{1,18}$/.test(String(generation)) || typeof enabled!=='boolean')
    throw Object.assign(Error('Invalid GPU command'),{code:400});
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    const {rows:[current]}=await db.query('SELECT * FROM llm_gpu_control WHERE gpu_uuid=$1 FOR UPDATE',[config.gpu]);
    if (current.generation!==String(generation))
      throw Object.assign(Error('GPU setting changed. Refresh and retry.'),{code:409});
    if (current.desired_enabled!==enabled) {
      await db.query('DELETE FROM llm_gpu_leases WHERE gpu_uuid=$1',[config.gpu]);
      await db.query('UPDATE llm_gpu_control SET desired_enabled=$2,generation=generation+1 WHERE gpu_uuid=$1',[config.gpu,enabled]);
    }
    await db.query('COMMIT');
    if(current.desired_enabled!==enabled)log.info('gpu.setting_changed',{enabled});
  } catch (error) {await db.query('ROLLBACK');throw error;} finally {db.release();}
  return gpuStatus(pool,config);
}

export async function liveAllocation(pool,gpu) {
  const {rows:[r]}=await pool.query(`SELECT o.model,l.holder AS lease,l.expires_at FROM llm_gpu_leases l
    JOIN llm_gpu_observation o USING(gpu_uuid,generation) WHERE gpu_uuid=$1 AND o.status='Ready'
    AND l.expires_at>now() AND o.seen>now()-interval '10 seconds'`,[gpu]);
  return r && {...r,gpu,enabled:true,admitted:true,expiresAt:r.expires_at.getTime()};
}
