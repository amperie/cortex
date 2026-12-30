import {config as appConfig,catalog} from './config.mjs';
// Operator probe: fixed synthetic content only. No source grants are inferred.
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {createGateway} from './inference/llm-gateway.mjs';
import {migrate} from './migrate.mjs';
import {liveAllocation} from './inference/gpu-control.mjs';

const env=process.env;
if (!env.DATABASE_URL) throw Error('Set DATABASE_URL to the qualification database');
const config=catalog(appConfig);
const task=process.argv[2] || 'query_plan';
const pool=new pg.Pool({connectionString:env.DATABASE_URL});
try {
  await migrate(pool);
  const dispatch=createGateway({pool,config,localEndpoint:env.CORTEX_LEASED_CHAT_URL,
    cloudCostBounds:JSON.parse(env.CORTEX_PROBE_ROUTE_USD || '{}'),
    async readState() {
      // Stage 0B's controller publishes a short-lived, verified residency observation.
      // The live DB lease and matching runtime holder are both required.
      let allocation;
      if (env.CORTEX_PROBE_OBSERVATION) {
        const observed=JSON.parse(await readFile(env.CORTEX_PROBE_OBSERVATION,'utf8'));
        const {rows}=await pool.query('SELECT holder,expires_at FROM llm_gpu_leases WHERE gpu_uuid=$1 AND holder=$2 AND expires_at>now()',[config.gpu,observed.lease]);
        if (rows.length) allocation={...observed,expiresAt:Math.min(observed.expiresAt,rows[0].expires_at.getTime())};
      } else allocation=await liveAllocation(pool,config.gpu);
      return {authorized:true,allocation,workspaceDailyUsd:Number(env.CORTEX_PROBE_DAILY_USD || 0),
        policies:[(env.CORTEX_PROBE_DESTINATIONS || '').split(',').filter(Boolean)]};
    }});
  const result=await dispatch({workspace:'synthetic-gateway-probe',id:randomUUID(),task,sourceVersion:'probe-v1',
    prompt:'Return only this JSON object: {"probe":"ok"}',accept:value=>value?.probe==='ok',commit:async()=>{}});
  console.log(JSON.stringify({status:result.status,route:result.route,reason:result.reason,retryAt:result.retryAt}));
  if (result.status!=='completed') process.exitCode=2;
} finally {await pool.end();}
