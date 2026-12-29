import {catalog,readConfig,defaultConfig} from '../src/config.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';

test('explicitly enrolled import: skip, retain cited span, review, retry, erase',{skip:!process.env.TEST_DATABASE_URL},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'cortex-import-')),account=randomUUID(),project='fixture',worker=randomUUID(),admin=randomUUID();
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  const cfg=catalog(readConfig(defaultConfig));
  cfg.gpu='GPU-'+randomUUID();const config=join(dir,'config'),profiles=join(dir,'profiles');
  await writeFile(config,JSON.stringify(cfg));await writeFile(profiles,JSON.stringify([{account,project,goals:'Preserve controls and conclusions'}]));
  let calls=0;
  const model=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const payload=JSON.parse(JSON.parse(Buffer.concat(chunks)).messages[0].content.split('\n').at(-1));
    if(Array.isArray(payload)){
      res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({groups:[{category:'Findings',label:'A retained observation',ids:[payload[0].id]}]})}}]}));return;
    }
    const text=payload.target.passages.map(p=>p[1]).join(" ");
    calls++;
    const decision=text==='Git retry'?{decision:'skip',reason:'operational',quote:''}:text==='unclear'?
      {decision:'review',reason:'ambiguous',quote:text}:{decision:'retain',reason:'negative_result',quote:'wrong evaluation split'};
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(decision)}}]}));
  });
  await new Promise(r=>model.listen(0,'127.0.0.1',r));
  const proc=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL,PORT:'19864',HOST:'127.0.0.1',
    ADMIN_TOKEN:admin,WORKERS:JSON.stringify({test:{token:worker,accounts:[account]}}),CORTEX_LLM_CONFIG:config,CORTEX_ANALYSIS_PROFILES:profiles,
    CORTEX_LEASED_CHAT_URL:'http://127.0.0.1:'+model.address().port},stdio:'ignore'});
  const closed=once(proc,'exit');t.after(async()=>{proc.kill();await closed;model.close();await pool.end();await rm(dir,{recursive:true,force:true});});
  const url='http://127.0.0.1:19864';
  for(let i=0;i<80;i++){try{if((await fetch(url)).ok)break;}catch{}await delay(100);}
  const post=(route,token,b)=>fetch(url+'/api/'+route,{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({account,...b})});
  await post('discover',worker,{id:'c',title:'fixture',project});
  await post('rule',admin,{id:'c',scope:'chat',action:'include'});
  const mode=await post('import-mode',admin,{project,mode:'research'});
  let {revision}=await mode.json();
  const entries=['Git retry','We found the wrong evaluation split during debugging.','unclear'].map((text,i)=>({id:String(i),role:'user',text}));
  const batch=()=>post('import',worker,{id:'c',revision,turns:entries,complete:true});
  assert.equal((await batch()).status,503);assert.equal(calls,0);
  await pool.query('UPDATE llm_gpu_control SET desired_enabled=true WHERE gpu_uuid=$1',[cfg.gpu]);
  await pool.query("INSERT INTO llm_gpu_leases(gpu_uuid,generation,holder,expires_at) VALUES($1,0,$2,now()+interval '1 minute')",[cfg.gpu,randomUUID()]);
  await pool.query("INSERT INTO llm_gpu_observation(gpu_uuid,generation,status,model,revision,owned_mib,other_mib,active) VALUES($1,0,'Ready',$2,'fixture',1,0,0)",[cfg.gpu,cfg.routes.local.model]);
  assert.equal((await batch()).status,503);
  const {review}=await (await post('analysis-review',admin,{project})).json();
  assert.equal(review.length,1);
  assert.equal((await post('analysis-review',admin,{project,...review[0],action:'keep'})).status,200);
  revision=(await (await post('policy',worker,{})).json()).revision;
  assert.deepEqual((await (await batch()).json()).skipped,['0']);
  const before=calls;assert.equal((await batch()).status,200);assert.equal(calls,before);
  const stored=(await pool.query('SELECT body FROM turns WHERE account=$1 ORDER BY turn',[account])).rows;
  assert.deepEqual(stored.map(r=>r.body),['wrong evaluation split','unclear']);
  assert.equal((await post('rule',admin,{id:'c',scope:'chat',action:'erase'})).status,200);
  assert.equal((await pool.query('SELECT 1 FROM import_decisions WHERE account=$1',[account])).rowCount,0);
});
