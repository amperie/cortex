import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {catalog,readConfig} from '../src/config.mjs';
import {routingList,saveTaskRouting,taskRoutes} from '../src/inference/task-routing.mjs';
import {createGateway} from '../src/inference/llm-gateway.mjs';
import {migrate} from '../src/migrate.mjs';

test('admin selections govern provider requests, admissions and stale saves',{skip:!process.env.MODEL_ROUTING_TEST_DB},async t=>{
  const pool=new pg.Pool({connectionString:process.env.MODEL_ROUTING_TEST_DB});
  t.after(()=>pool.end());await migrate(pool);
  const config=catalog(readConfig()),task='query_plan',calls=[];
  let policies=[['anthropic','openai']];
  const gateway=createGateway({pool,config,environment:{ANTHROPIC_API_KEY:'fixture',OPENAI_API_KEY:'fixture'},
    readState:async()=>({authorized:true,policies,workspaceDailyUsd:3}),
    fetchImpl:async(url,options)=>{
      calls.push(JSON.parse(options.body).model);
      const content=JSON.stringify({ok:true});
      return Response.json(url.includes('anthropic')?{content:[{type:'text',text:content}]}:{choices:[{message:{content}}]});
    }});
  const run=()=>gateway({workspace:'routing-test',task,id:randomUUID(),sourceVersion:'1',prompt:'test',accept:r=>r.ok,commit:async()=>{}});
  const rows=await routingList(pool,config,readConfig().investigation);
  assert.equal(rows.length,Object.keys(config.tasks).length);
  const nameTopic=()=>gateway({workspace:'routing-test',id:randomUUID(),sourceVersion:'1',prompt:'Name this group',accept:r=>r.ok,commit:async()=>{}});
  await pool.query('UPDATE llm_remote_setting SET enabled=true WHERE singleton');
  assert.equal((await nameTopic()).status,'completed');
  assert.deepEqual(calls.splice(0),[config.routes['gpt-astra'].model]);
  await saveTaskRouting(pool,config,{task:'default',local:true,remote:false,fallback:'',revision:0});
  assert.equal((await nameTopic()).status,'pending');
  assert.deepEqual(calls,[]);
  const settings={task,local:false,remote:true,fallback:'claude-sonnet',revision:0};
  await saveTaskRouting(pool,config,settings);
  await assert.rejects(saveTaskRouting(pool,config,settings),{code:409});
  await pool.query('UPDATE llm_remote_setting SET enabled=true WHERE singleton');
  assert.equal((await run()).status,'completed');
  assert.deepEqual(calls,['claude-sonnet-4-6']);
  await saveTaskRouting(pool,config,{...settings,revision:1,fallback:'gpt-4.1-mini'});
  assert.equal((await run()).status,'completed');
  policies=[[]];assert.equal((await run()).reason,'destination restricted');
  await saveTaskRouting(pool,config,{...settings,revision:2,remote:false});
  assert.equal((await run()).status,'pending');assert.equal(calls.length,2);
  assert.deepEqual(taskRoutes(config,task,{local_enabled:true,remote_enabled:true,fallback:'claude-sonnet'},['local']),['local']);
  await assert.rejects(saveTaskRouting(pool,config,{...settings,fallback:'invented'}),{code:400});
});

test('default chain is editable in model routing and remote can be disabled',async()=>{
  const config=catalog(readConfig());
  const saved={task:'default',local_enabled:true,remote_enabled:false,fallback:null,revision:1};
  const rows=await routingList({query:async()=>({rows:[saved]})},config);
  const row=rows.find(r=>r.task==='default');
  assert.deepEqual(row.uses,['topic naming at every level']);
  assert.equal(row.remote,false);
  assert.deepEqual(taskRoutes(config,'default',saved),['local']);
  assert.deepEqual(taskRoutes(config,'default'),['local','gpt-astra']);
});
