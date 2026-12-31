import {catalog,readConfig,defaultConfig} from '../src/config.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';
import {createGateway} from '../src/inference/llm-gateway.mjs';

test('private gateway: catalog → HTTP provider → durable PostgreSQL outcome', {skip:!process.env.TEST_DATABASE_URL}, async t=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  t.after(()=>pool.end());
  await migrate(pool);
  const config=catalog(readConfig(defaultConfig));
  const calls=[];
  let reply;
  const server=createServer(async(req,res)=>{
    const chunks=[];
    for await (const chunk of req) chunks.push(chunk);
    const call={provider:req.url.slice(1),body:JSON.parse(Buffer.concat(chunks)),headers:req.headers};
    calls.push(call);
    if (await reply?.(call,res)) return;
    const content=JSON.stringify({ok:true});
    res.end(JSON.stringify(call.provider==='anthropic' ? {content:[{type:'text',text:content}]} : {choices:[{message:{content}}]}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const make=(observe=state=>state,attemptTimeoutMs=15000)=>{
    calls.length=0; reply=null;
    const state={authorized:true,workspaceDailyUsd:1,policies:[['openai','anthropic','openrouter']],
      allocation:{enabled:true,gpu:config.gpu,model:config.routes.local.model,admitted:true,
        lease:randomUUID(),expiresAt:Date.now()+60000}};
    const workspace=randomUUID();
    const dispatch=createGateway({config,pool,readState:async()=>observe(state),localEndpoint:origin+'/local',attemptTimeoutMs,
      cloudCostBounds:Object.fromEntries(Object.keys(config.routes).map(route=>[route,0.1])),
      environment:{OPENAI_API_KEY:'fixture',ANTHROPIC_API_KEY:'fixture',OPENROUTER_API_KEY:'fixture'},
      fetchImpl:(url,options)=>fetch(url.startsWith(origin) ? url : origin+'/'+new URL(url).hostname.split('.').find(x=>x!=='api'),options)});
    const job=(task,extra={})=>({task,id:randomUUID(),workspace,prompt:'Synthetic fixture. Return {"ok":true}.',
      sourceVersion:'fixture-v1',accept:value=>value?.ok===true,commit:async()=>{},...extra});
    return {state,dispatch,job};
  };
  await t.test('local first, per-task fallbacks and downstream restriction',async()=>{
    for (const task of Object.keys(config.tasks)) {
      const {state,dispatch,job}=make();
      state.allocation.enabled=true;
      assert.equal((await dispatch(job(task))).route,'local');
      assert.equal(calls.at(-1).headers['x-cortex-lease'],state.allocation.lease);
      state.allocation.enabled=false;
      const count=calls.length, result=await dispatch(job(task));
      if (task==='memory_reflect') { assert.equal(result.status,'pending'); assert.equal(calls.length,count); }
      else {
        assert.equal(result.route,config.tasks[task].routes[1]);
        if (result.route==='router') assert.deepEqual(calls.at(-1).body.provider,{only:['openai'],allow_fallbacks:false});
      }
    }
  });
  await t.test('Astra and Opus accept their native structured response envelopes',async()=>{
    const schema={type:'object',properties:{ok:{type:'boolean'}},required:['ok'],additionalProperties:false};
    for(const [provider,alias] of [['openai','gpt-astra'],['anthropic','claude-opus']]){
      const {dispatch,job}=make();
      const profile=config.tasks.query_plan;
      const original=profile.routes;
      profile.routes=['local',alias,provider==='openai'?'claude':'openai'];
      try{
        assert.equal((await dispatch(job('query_plan',{provider,responseSchema:schema}))).route,alias);
        const {body}=calls.at(-1);
        if(provider==='openai'){
          assert.equal(body.max_completion_tokens,profile.maxOutputTokens);
          assert.equal(body.temperature,undefined);
        }else{
          assert.deepEqual(body.output_config.format.schema,schema);
          assert.equal(body.tool_choice,undefined);
        }
      }finally{profile.routes=original}
    }
  });
  await t.test('rate limit, malformed output, outage, circuit and idempotent replay',async()=>{
    const {dispatch,job}=make();
    reply=(call,res)=>{
      if (call.provider==='openrouter') return false;
      if (call.provider==='local') {res.writeHead(429,{'Retry-After':'30'});res.end();}
      else if (call.provider==='anthropic') res.end('{}');
      else {res.writeHead(503);res.end();}
      return true;
    };
    const input=job('answer_synthesis');
    assert.equal((await dispatch(input)).route,'router');
    assert.deepEqual(calls.map(c=>c.provider),['local','anthropic','openai','openrouter']);
    assert.equal((await dispatch(input)).replayed,true);
    assert.equal(calls.length,4);
    const {rows}=await pool.query('SELECT status FROM llm_job_attempts WHERE workspace=$1 ORDER BY attempt',[input.workspace]);
    assert.deepEqual(rows.map(r=>r.status),['failed','failed','failed','completed']);
    await dispatch(job('answer_synthesis'));
    assert.deepEqual(calls.slice(4).map(c=>c.provider),['anthropic','openrouter']);
  });
  await t.test('local batch admission admits neighbors without expanding cloud concurrency',async()=>{
    const {state,dispatch,job}=make();
    let active=0,peak=0;
    reply=async(call,res)=>{
      if(call.provider==='local')assert.equal(call.headers['x-cortex-task'],'import_relevance');
      active++;peak=Math.max(peak,active);
      await new Promise(r=>setTimeout(r,80));
      res.end(JSON.stringify({choices:[{message:{content:'{"ok":true}'}}]}));
      active--;return true;
    };
    const burst=()=>Promise.all(Array.from({length:3},()=>dispatch(job('import_relevance'))));
    assert.ok((await burst()).every(r=>r.route==='local'));
    assert.ok(peak>1);
    state.allocation.enabled=false;peak=0;
    assert.ok((await burst()).every(r=>r.route==='router'));
    assert.equal(peak,1);
  });
  await t.test('invalid local JSON retries locally before remote and respects remote disable',async()=>{
    const {dispatch,job}=make();
    reply=(call,res)=>{
      if(call.provider!=='local')return false;
      res.end(JSON.stringify({choices:[{message:{content:'invalid'}}]}));return true;
    };
    assert.equal((await dispatch(job('query_plan'))).route,'openai');
    assert.deepEqual(calls.map(c=>c.provider),['local','local','openai']);
    assert.match(calls[1].body.messages[0].content,/schema validation/);
    await pool.query('UPDATE llm_remote_setting SET enabled=false');
    try{
      calls.length=0;
      assert.equal((await dispatch(job('query_plan'))).status,'pending');
      assert.deepEqual(calls.map(c=>c.provider),['local','local']);
    }finally{await pool.query('UPDATE llm_remote_setting SET enabled=true');}
  });
  await t.test('mixed policies, quota race, retries, and source revisions',async()=>{
    const {dispatch,state,job}=make();
    state.allocation.enabled=false; state.policies.push([]);
    assert.equal((await dispatch(job('query_plan'))).status,'pending');
    assert.equal(calls.length,0);
    state.policies.pop(); state.workspaceDailyUsd=0.1;
    const results=await Promise.all([dispatch(job('query_plan')),dispatch(job('answer_synthesis'))]);
    assert.equal(results.filter(r=>r.status==='completed').length,1);
    assert.equal(calls.length,1);
    state.allocation.enabled=true;
    const input=job('import_relevance');
    const retries=await Promise.all([dispatch(input),dispatch(input)]);
    assert.ok(retries.some(r=>r.status==='completed'));
    assert.equal(calls.length,2);
    await assert.rejects(dispatch({...input,sourceVersion:'changed'}),/identity reused/);
  });
  await t.test('lost admission at dispatch, persisted pending receipt, and retry',async()=>{
    let reads=0;
    const {dispatch,job,state}=make(s=>{
      if (++reads===2) s.allocation.enabled=false;
      return s;
    });
    state.policies.push([]);
    const input=job('import_relevance');
    assert.equal((await dispatch(input)).status,'pending');
    assert.equal(calls.length,0);
    const pending=()=>pool.query('SELECT reason FROM llm_pending_jobs WHERE workspace=$1',[input.workspace]);
    assert.equal((await pending()).rowCount,1);
    state.allocation.enabled=true;
    assert.equal((await dispatch(input)).route,'local');
    assert.equal((await pending()).rowCount,0);
  });
  await t.test('workspace override and publication rollback',async()=>{
    const {dispatch,job,state}=make();
    state.allocation.enabled=false;
    const input=job('query_plan');
    await pool.query("INSERT INTO llm_route_overrides(workspace,task,revision,routes,actor) VALUES($1,$2,1,ARRAY['local','claude'],'fixture')",[input.workspace,input.task]);
    await assert.rejects(dispatch({...input,commit:async()=>{throw Error('source changed');}}),/source changed/);
    assert.equal((await dispatch(input)).route,'claude');
    const {rows}=await pool.query('SELECT status FROM llm_job_attempts WHERE workspace=$1 ORDER BY attempt',[input.workspace]);
    assert.deepEqual(rows.map(r=>r.status),['interrupted','completed']);
  });
  await t.test('timed-out local request releases task slot and falls back within deadline',async()=>{
    const {dispatch,job}=make(s=>s,300);
    let started;
    const active=new Promise(resolve=>{started=resolve;});
    reply=call=>{
      if (call.provider!=='local') return false;
      started();
      return true; // Hold the local response until the gateway aborts it.
    };
    const first=dispatch(job('chat_summary'));
    await active;
    const second=job('chat_summary');
    assert.equal((await dispatch(second)).reason,'task busy');
    assert.equal((await first).route,'claude');
    reply=null;
    assert.equal((await dispatch(second)).route,'local');
  });
  await t.test('operator CLI end to end with a synthetic resident runtime',async()=>{
    const holder=randomUUID(),dir=await mkdtemp(join(tmpdir(),'cortex-probe-'));
    const gpu='GPU-'+randomUUID(),catalog=join(dir,'catalog.yaml');
    await writeFile(catalog,JSON.stringify({...config,gpu}));
    await pool.query('INSERT INTO llm_gpu_control(gpu_uuid,desired_enabled) VALUES($1,true)',[gpu]);
    try {
      await pool.query("INSERT INTO llm_gpu_leases(gpu_uuid,generation,holder,expires_at) VALUES($1,0,$2,now()+interval '1 minute')",[gpu,holder]);
      const observation=join(dir,'observed.json');
      await writeFile(observation,JSON.stringify({admitted:true,enabled:true,lease:holder,gpu,model:config.routes.local.model,expiresAt:Date.now()+60000}));
      reply=(call,res)=>{
        assert.equal(call.headers['x-cortex-lease'],holder);
        assert.equal(call.body.model,config.routes.local.model);
        res.end(JSON.stringify({choices:[{message:{content:'{"probe":"ok"}'}}]}));
        return true;
      };
      const {stdout}=await promisify(execFile)(process.execPath,['src/llm-probe.mjs','query_plan'],{env:{
        ...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL,CORTEX_LEASED_CHAT_URL:origin+'/local',
        CORTEX_LLM_CONFIG:catalog,CORTEX_PROBE_OBSERVATION:observation,CORTEX_PROBE_DESTINATIONS:'',CORTEX_PROBE_ROUTE_USD:'{}'}});
      assert.deepEqual(JSON.parse(stdout),{status:'completed',route:'local'});
    } finally {
      await pool.query('DELETE FROM llm_gpu_leases WHERE holder=$1',[holder]);
      await pool.query('DELETE FROM llm_gpu_control WHERE gpu_uuid=$1',[gpu]);
      await rm(dir,{recursive:true,force:true});
    }
  });
});
