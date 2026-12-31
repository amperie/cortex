import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {createGateway} from '../src/inference/llm-gateway.mjs';
import {readConfig,catalog} from '../src/config.mjs';
import {migrate} from '../src/migrate.mjs';

test('guidance routing and restrictions with synthetic transport',{skip:!process.env.GUIDANCE_ROUTING_DATABASE_URL},async t=>{
  const pool=new pg.Pool({connectionString:process.env.GUIDANCE_ROUTING_DATABASE_URL});t.after(()=>pool.end());await migrate(pool);
  const c=catalog(readConfig()),calls=[];
  const state={authorized:true,policies:[['openai']],workspaceDailyUsd:1,allocation:null};
  const start=()=>createGateway({pool,config:c,readState:async()=>state,environment:{OPENAI_API_KEY:'fixture'},
    localEndpoint:'http://127.0.0.1:1',cloudCostBounds:{'guidance-openai':.05},fetchImpl:async(url,opts)=>{
      calls.push([url,JSON.parse(opts.body).model]);return Response.json({choices:[{message:{content:'{}'}}]});
    }});
  let run=start();
  const invoke=()=>run({workspace:'synthetic',id:randomUUID(),task:'guidance',sourceVersion:'v1',prompt:'Synthetic data',
    accept:()=>true,commit:async()=>{}});
  assert.equal((await invoke()).route,'guidance-openai');
  assert.equal(calls[0][0],'https://api.openai.com/v1/chat/completions');
  state.policies.push([]);assert.equal((await invoke()).status,'pending');state.policies.pop();
  state.workspaceDailyUsd=.01;assert.equal((await invoke()).status,'pending');state.workspaceDailyUsd=1;
  await pool.query("UPDATE llm_remote_setting SET enabled=false");
  try{
    assert.equal((await invoke()).status,'pending');
    assert.equal(calls.length,1);
    c.routes.local.model='alternate/local';run=start();
    state.allocation={gpu:c.gpu,enabled:true,admitted:true,model:c.routes.local.model,expiresAt:Date.now()+60000,lease:randomUUID()};
    assert.equal((await invoke()).route,'local');assert.equal(calls[1][1],'alternate/local');
  }finally{await pool.query("UPDATE llm_remote_setting SET enabled=true")}
});
