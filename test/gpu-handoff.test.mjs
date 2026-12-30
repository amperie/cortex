import {readConfig} from '../src/config.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {createGateway} from '../src/inference/llm-gateway.mjs';
import {liveAllocation} from '../src/inference/gpu-control.mjs';

// Explicit opt-in: this test changes the desired state of the enrolled allocation.
test('native GPU: browser switch, experiment handoff, fallback, local resumption',
  {skip:process.env.CORTEX_HANDOFF_DRILL!=='1',timeout:240000},async t=>{
  const env=process.env, config=readConfig(env.CORTEX_CONFIG||env.CORTEX_LLM_CONFIG);
  const {chromium}=await import(env.CORTEX_PLAYWRIGHT_MODULE || 'playwright');
  const browser=await chromium.launch();
  const pool=new pg.Pool({connectionString:env.DATABASE_URL});
  const url='http://127.0.0.1:'+env.PORT, headers={authorization:'Bearer '+env.ADMIN_TOKEN,'content-type':'application/json'};
  const state=()=>fetch(url+'/api/local-inference',{headers}).then(r=>r.json());
  const set=(body,h=headers)=>fetch(url+'/api/local-inference',{method:'POST',headers:h,body:JSON.stringify(body)});
  const initial=await state();
  t.after(async()=>{
    try {const s=await state(); if(s.enabled!==initial.enabled) await set({enabled:initial.enabled,generation:s.generation});}
    finally {await browser.close();await pool.end();}
  });
  const page=await browser.newPage();
  await page.goto(url);
  await page.locator('form').first().locator('input').fill(env.ADMIN_TOKEN);
  await page.getByRole('button',{name:'Connect',exact:true}).click();
  const toggle=page.getByRole('switch',{name:'Local inference'});
  const observe=async status=>{
    await page.waitForFunction(s=>document.querySelector('#gpu-state').textContent.startsWith(s),status,{timeout:100000});
    const s=await state();assert.equal(s.status,status);
    t.diagnostic(status+'; Cortex '+s.owned_mib+' MiB; other compute '+s.other_mib+' MiB');
    return s;
  };
  await toggle.waitFor();
  const anonymous=await set({enabled:true,generation:initial.generation},{'content-type':'application/json'});
  assert.equal(anonymous.status,401);
  assert.equal((await set({enabled:true,generation:'999999999'})).status,409);

  let cloudCalls=0;
  const provider=createServer(async(req,res)=>{
    for await(const chunk of req) void chunk;
    cloudCalls++;
    res.end(JSON.stringify({choices:[{message:{content:'{"probe":"ok"}'}}]}));
  });
  await new Promise(resolve=>provider.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>provider.close(resolve)));
  const dispatch=createGateway({pool,config,localEndpoint:env.CORTEX_LEASED_CHAT_URL,
    readState:async()=>({authorized:true,allocation:await liveAllocation(pool,config.gpu),workspaceDailyUsd:1,policies:[['openai']]}),
    environment:{OPENAI_API_KEY:'synthetic'},cloudCostBounds:{openai:0.01},
    fetchImpl:(endpoint,opt)=>fetch(endpoint==='https://api.openai.com/v1/chat/completions'
      ? 'http://127.0.0.1:'+provider.address().port : endpoint,opt)});
  const workspace=randomUUID();
  const probe=task=>dispatch({workspace,id:randomUUID(),sourceVersion:'fixture',task,
    prompt:'Return only this JSON object: {"probe":"ok"}',accept:v=>v?.probe==='ok',commit:async()=>{}});
  await toggle.check();
  assert.ok((await observe('Ready')).owned_mib>0);
  assert.equal((await probe('query_plan')).route,'local');
  assert.equal(cloudCalls,0);
  const lease=(await liveAllocation(pool,config.gpu)).lease;
  const activeRequest=fetch(env.CORTEX_LEASED_CHAT_URL,{method:'POST',headers:{'x-cortex-lease':lease},body:JSON.stringify({
    model:config.routes.local.model,messages:[{role:'user',content:'List 500 different examples of household objects, with a sentence about each.'}],max_tokens:1024
  })}).then(async r=>{await r.text();return r.status;});
  let active=false;
  for(let i=0;i<100 && !active;i++){active=(await state()).active>0;if(!active) await delay(100);}
  assert.ok(active,'fixture inference entered the GPU');
  await toggle.uncheck();
  assert.equal((await observe('Released by Cortex')).owned_mib,0);
  assert.ok([200,503].includes(await activeRequest));
  const stale=await fetch(env.CORTEX_LEASED_CHAT_URL,{method:'POST',headers:{'x-cortex-lease':lease},body:'{}'});
  assert.equal(stale.status,403);
  assert.equal((await probe('query_plan')).route,'openai');
  assert.equal((await probe('memory_reflect')).status,'pending');
  assert.equal(cloudCalls,1);

  const experiment=spawn(env.CORTEX_MODEL_PYTHON,['-u','-c',`
import fcntl, os, pathlib, sys
locks=[]
for folder in sorted(set(os.environ['CORTEX_GPU_LOCK_DIRS'].split(os.pathsep))):
    f=open(pathlib.Path(folder)/(os.environ['CUDA_VISIBLE_DEVICES']+'.lock'),'ab')
    fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
    locks.append(f)
import torch
a=torch.ones((1024,1024),device='cuda')
assert (a@a)[0,0].item()==1024
print('acquired',flush=True)
sys.stdin.readline()`],{env:{...env,CUDA_VISIBLE_DEVICES:config.gpu},stdio:['pipe','pipe','inherit']});
  const exited=once(experiment,'exit');
  try {
    const acquired=await Promise.race([once(experiment.stdout,'data').then(([b])=>b.toString().trim()),exited.then(()=> 'exited'),delay(20000,'timeout',{ref:false})]);
    assert.equal(acquired,'acquired');
    await toggle.check();
    const waiting=await observe('Waiting for experiment');
    assert.ok(waiting.other_mib>0);assert.equal(waiting.owned_mib,0);
    assert.equal((await probe('query_plan')).route,'openai');
  } finally {experiment.stdin.end('\n');await exited;}
  await observe('Ready');
  assert.equal((await probe('query_plan')).route,'local');
  assert.equal(cloudCalls,2);
  await toggle.uncheck();
  await observe('Released by Cortex');
});
