import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';

test('private deployment accepts anonymous Tailscale UI, Topics, MCP API and worker requests',{skip:!process.env.CORTEX_UI_TEST_DATABASE},async t=>{
  const port=process.env.CORTEX_UI_TEST_PORT??'55490';
  const env={...process.env,HOST:'127.0.0.1',PORT:port,DATABASE_URL:process.env.CORTEX_UI_TEST_DATABASE,
    CORTEX_NO_AUTH:'1',CORTEX_OPEN_UI_ORIGIN:'http://z440.lan:8840'};
  for(const key of ['ADMIN_TOKEN','WORKERS','CORTEX_DRIVE_SECRET_KEY'])delete env[key];
  const server=spawn(process.execPath,['src/server.mjs'],{env,windowsHide:true,stdio:'ignore'});
  t.after(()=>new Promise(resolve=>{server.once('exit',resolve);server.kill()}));
  const call=(path,body)=>fetch('http://127.0.0.1:'+port+path,{method:body?'POST':'GET',
    headers:{host:'100.119.58.15:8840',...(body&&{'content-type':'application/json',origin:'http://100.119.58.15:8840'})},
    body:body&&JSON.stringify(body)});
  for(let i=0;i<100;i++){if(await call('/').then(r=>r.ok,()=>false))break;await wait(100)}
  for(const [path,body] of [['/api/catalog'],['/api/databases'],['/api/topics',{account:'demo',allProjects:true,action:'settings'}],
    ['/api/policy',{account:'demo'}],['/api/guidance-standards',{action:'list',account:'demo',project:'test'}]]){
    assert.equal((await call(path,body)).status,200,path);
  }
});

test('Z440 browser pages and same-origin API calls require no login',{skip:!process.env.CORTEX_UI_TEST_DATABASE},async t=>{
  const port=process.env.CORTEX_UI_TEST_PORT??'55490',host='z440.lan:'+port,origin='http://'+host;
  const server=spawn(process.execPath,['src/server.mjs'],{windowsHide:true,stdio:'ignore',env:{
    ...process.env,HOST:'127.0.0.1',PORT:port,CORTEX_LAN_UI_ORIGIN:origin,
    DATABASE_URL:process.env.CORTEX_UI_TEST_DATABASE,ADMIN_TOKEN:randomUUID(),WORKERS:'{}'
  }});
  t.after(()=>server.kill());
  const request=(path,body)=>new Promise((resolve,reject)=>{
    const headers={host,...body&&{origin,'content-type':'application/json'}};
    const req=http.request({hostname:'127.0.0.1',port,path,method:body?'POST':'GET',headers},res=>{
      res.resume();resolve([res.statusCode,res.headers['www-authenticate']]);
    });
    req.on('error',reject);req.end(body&&JSON.stringify(body));
  });
  for(let i=0;i<100;i++){if(await request('/').catch(()=>null))break;await wait(100)}
  for(const path of ['/','/imports','/guidance','/original-viewer','/api/catalog','/api/databases','/api/drive','/api/watched-folders']){
    assert.deepEqual(await request(path),[200,undefined],path);
  }
  assert.deepEqual(await request('/api/guidance-standards',{action:'list',account:'codex-personal',project:'demo'}),[200,undefined]);
  assert.deepEqual(await request('/api/model-routing'),[200,undefined]);
  assert.deepEqual(await request('/api/model-routing',{task:'guidance',local:true,remote:true,fallback:'claude-sonnet',revision:0}),[200,undefined]);
});
