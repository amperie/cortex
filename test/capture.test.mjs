import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,link} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,basename} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {zipSync,strToU8} from 'fflate';

const exec=promisify(execFile);
const kinds=['codex-local','claude-export','chatgpt-export'];
async function setup(t,kinds,port,external=false) {
  const dir=await mkdtemp(join(tmpdir(),'cortex-capture-'));
  const database=new URL(process.env.TEST_DATABASE_URL);
  const schema='capture_'+randomUUID().replaceAll('-','');
  if(!external) {
    const adminDb=new pg.Client({connectionString:database.href});
    await adminDb.connect();
    await adminDb.query('CREATE SCHEMA '+schema);
    database.searchParams.set('options','-c search_path='+schema);
    t.after(async()=>{try {await adminDb.query('DROP SCHEMA '+schema+' CASCADE');} finally {await adminDb.end();}});
  }
  const pool=new pg.Pool({connectionString:database.href});
  const admin=external?process.env.CORTEX_LIVE_ADMIN:randomUUID(), tokens=external?[process.env.CORTEX_LIVE_WORKER]:[randomUUID(),randomUUID()];
  const feeds=kinds.map(kind=>({kind,account:external?process.env.CORTEX_LIVE_ACCOUNT:randomUUID(),root:join(dir,kind),codexHome:dir}));
  for(const f of feeds) await mkdir(f.root);
  const devices=Object.fromEntries(tokens.map(token=>[randomUUID(),{token,accounts:feeds.map(f=>f.account)}]));
  const server=!external && spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',
    DATABASE_URL:database.href,ADMIN_TOKEN:admin,WORKERS:JSON.stringify(devices),
    HINDSIGHT_URL:'',CORTEX_OPEN_UI_ORIGIN:''},stdio:'ignore'});
  const closed=server && once(server,'exit');
  t.after(async()=>{if(server){server.kill();await closed;}await pool.end();await rm(dir,{recursive:true,force:true});});
  const url=external?process.env.CORTEX_LIVE_API_URL:'http://127.0.0.1:'+port;
  for(let i=0;i<80;i++){try{if((await fetch(url)).ok)break;}catch{}await delay(100);}
  async function post(path,body,token=admin) {
    return fetch(url+'/api/'+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
  }
  async function rule(account,id,scope,action) {
    const r=await post('rule',{account,id,scope,action});
    assert.equal(r.status,200);
    return (await r.json()).revision;
  }
  async function run(device=0,offline=false) {
    const path=join(dir,'config'+device);
    await writeFile(path,JSON.stringify({url:offline?'http://127.0.0.1:1':url,checkpoint:join(dir,'state'+device),feeds}));
    return exec(process.execPath,['src/worker.mjs',path,'--once'],{env:{...process.env,WORKER_TOKEN:tokens[device]}});
  }
  const turns=(f,id)=>pool.query('SELECT turn,role,body FROM turns WHERE account=$1 AND id=$2 ORDER BY position',[f.account,id]).then(r=>r.rows);
  return {dir,pool,feeds,post,rule,run,turns,tokens,deviceNames:Object.keys(devices)};
}

async function fixture(f,n,name='') {
  const chats=['selected','excluded'].map(id=>({id,turns:Array.from({length:n},(_,i)=>({
    id:'turn-'+i,role:i%2?'assistant':'user',text:id+' visible '+i}))}));
  if(f.kind==='codex-local') {
    for(const c of chats) await writeFile(join(f.root,'rollout-'+c.id+name+'.jsonl'),[
      {type:'session_meta',payload:{id:c.id,cwd:'P'}},...c.turns.map(m=>({type:'event_msg',payload:{type:'item_completed',
        item:{type:m.role==='user'?'UserMessage':'AgentMessage',id:m.id,content:[{type:'text',text:m.text}]}}}))].map(v=>JSON.stringify(v)).join('\n'));
  } else {
    const records=chats.map(c=>f.kind==='claude-export'?{uuid:c.id,project_uuid:'P',chat_messages:c.turns.map(m=>({
      uuid:m.id,sender:m.role==='user'?'human':'assistant',text:m.text}))}:{conversation_id:c.id,project_uuid:'P',
      mapping:Object.fromEntries(c.turns.map(m=>[m.id,{message:{id:m.id,author:{role:m.role},content:{parts:[m.text]}}}]))});
    await writeFile(join(f.root,'export'+name+'.zip'),zipSync({'conversations.json':strToU8(JSON.stringify(records))}));
  }
}

test('three capture feeds: discovery, overlapping snapshots, offline exclusion, stale rejection, erase', {skip:!process.env.TEST_DATABASE_URL},async t=>{
  const {dir,feeds,run,rule,turns,post,tokens,pool,deviceNames}=await setup(t,kinds,19841);
  for(const f of feeds) await fixture(f,2);
  await run();
  for(const f of feeds) {
    assert.equal((await turns(f,'selected')).length,0);
    await rule(f.account,'P','project','include');
    await rule(f.account,'excluded','chat','skip');
  }
  await run();await run(1);
  for(const f of feeds) {
    assert.deepEqual((await turns(f,'selected')).map(t=>t.body),['selected visible 0','selected visible 1']);
    assert.equal((await turns(f,'excluded')).length,0);
    await fixture(f,3,'-overlap');
  }
  await run(1);await run();
  for(const f of feeds) {
    assert.equal((await turns(f,'selected')).length,3);
    await fixture(f,4,'-offline');
  }
  await assert.rejects(run(0,true));
  assert.ok((await readdir(join(dir,'state0.spool'))).length>0);
  const old=(await (await post('policy',{account:feeds[0].account},tokens[0])).json()).revision;
  for(const f of feeds) await rule(f.account,'selected','chat','skip');
  await run();await run(1);
  assert.equal((await readdir(join(dir,'state0.spool'))).length,0);
  for(const f of feeds) {
    assert.equal((await turns(f,'selected')).length,3);
    assert.equal((await post('import',{account:f.account,id:'selected',revision:old,turns:[]},tokens[0])).status,409);
    await rule(f.account,'P','project','erase');
  }
  await run(1);await run();
  for(const f of feeds) {
    assert.equal((await turns(f,'selected')).length,0);
    const {rows}=await pool.query('SELECT erased,title FROM chats WHERE account=$1',[f.account]);
    assert.equal(rows.length,2);assert.ok(rows.every(r=>r.erased && r.title===''));
  }
  const {rows}=await pool.query("SELECT revision FROM workers WHERE device=ANY($1::text[])",[deviceNames]);
  assert.equal(rows.length,2);
  assert.ok(rows.every(r=>r.revision===rows[0].revision && r.revision!==old));
});

test('opt-in: capture one installed Codex thread and verify the next visible turn', {
  skip:!process.env.TEST_DATABASE_URL || !process.env.CORTEX_LIVE_THREAD_FILE,timeout:180000
},async t=>{
  const {dir,feeds:[f],run,rule,turns,pool,tokens}=await setup(t,['codex-local'],19842,Boolean(process.env.CORTEX_LIVE_API_URL));
  if(process.env.CORTEX_LIVE_API_URL){
    assert.match(f.account,/^stage1a-[0-9a-f-]{36}$/);
    assert.equal((await pool.query('SELECT 1 FROM chats WHERE account=$1 LIMIT 1',[f.account])).rowCount,0);
  }
  const path=process.env.CORTEX_LIVE_THREAD_FILE;
  await link(path,join(f.root,basename(path))); // One existing file, never write through this link.
  const records=async()=>(await readFile(path,'utf8')).split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s));
  const initial=await records(),id=initial.find(r=>r.type==='session_meta').payload.id;
  const visible=rs=>rs.filter(r=>r.type==='event_msg' && r.payload.type==='item_completed').map(r=>r.payload.item)
    .filter(i=>i.type==='UserMessage'||(i.type==='AgentMessage' && ['commentary','final_answer'].includes(i.phase)))
    .map(i=>({turn:i.id,role:i.type==='UserMessage'?'user':'assistant',body:i.content.filter(c=>['Text','text'].includes(c.type)).map(c=>c.text).join('\n')}))
    .filter(v=>v.body);
  const fingerprint=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
  const expected=visible(initial);
  assert.ok(expected.some(v=>v.role==='user') && expected.some(v=>v.role==='assistant'));
  try {
    await run();assert.equal((await turns(f,id)).length,0);
    await rule(f.account,id,'chat','include');await run();
    const backfill=await turns(f,id);
    assert.equal(fingerprint(backfill.slice(0,expected.length)),fingerprint(expected));
    const seen=new Set(backfill.map(v=>v.turn));
    const worker=spawn(process.execPath,['src/worker.mjs',join(dir,'config0')],{env:{...process.env,WORKER_TOKEN:tokens[0]},stdio:'ignore'});
    const ended=once(worker,'exit');
    let next;
    try {
      console.log('Live backfill verified:',expected.length,'visible turns. Continuous worker awaiting new turn.');
      for(let i=0;i<120 && !next;i++){
        await delay(1000);
        next=(await turns(f,id)).find(v=>!seen.has(v.turn));
      }
      assert.ok(next,'continuous collector received no new visible turn');
    } finally {worker.kill();await ended;}
    await run();
    const archived=await turns(f,id);
    const native=visible(await records());
    assert.equal(fingerprint(archived),fingerprint(native.slice(0,archived.length)));
    assert.equal(archived.filter(v=>v.turn===next.turn).length,1);
    const {rows:[r]}=await pool.query('SELECT imported FROM chats WHERE account=$1 AND id=$2',[f.account,id]);
    console.log('Live follow-up verified; native turn',next.turn,'archive receipt',r.imported.toISOString());
  } finally {await rule(f.account,id,'chat','erase');assert.equal((await turns(f,id)).length,0);}
});
