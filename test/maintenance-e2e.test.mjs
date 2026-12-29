import {catalog,readConfig,defaultConfig} from '../src/config.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';

// TEST_DATABASE_URL must permit creation of an isolated temporary database.
for(const named of [false,true])test((named?'saved ingest':'live')+' manual maintenance → browser decisions → Explore → reversal',{skip:!process.env.MAINTENANCE_BROWSER_MODULE||!process.env.TEST_DATABASE_URL,timeout:90000},async t=>{
  const {chromium}=await import(process.env.MAINTENANCE_BROWSER_MODULE);
  const root=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL}),name='maintenance_'+randomUUID().replaceAll('-','');
  await root.query('CREATE DATABASE '+name);
  const url=new URL(process.env.TEST_DATABASE_URL);url.pathname='/'+name;
  const control=new pg.Pool({connectionString:url.href});
  const database=named?'ingest_'+randomUUID().replaceAll('-',''):undefined;
  const sourceUrl=new URL(url);if(named){await root.query('CREATE DATABASE '+database);sourceUrl.pathname='/'+database;}
  const pool=named?new pg.Pool({connectionString:sourceUrl.href}):control;
  let proc,browser,model;
  t.after(async()=>{
    if(browser)await browser.close();
    if(proc&&proc.exitCode===null){const done=once(proc,'exit');proc.kill();await done;}
    if(model)await new Promise(resolve=>model.close(resolve));
    if(named){await pool.end();await root.query('DROP DATABASE '+database);}
    await control.end();await root.query('DROP DATABASE '+name);await root.end();
  });
  await migrate(control);
  if(named){await migrate(pool);await control.query("INSERT INTO ingest_runs(name,release,status,corpus_hash,account) VALUES($1,'fixture','ready','fixture','demo')",[database]);}
  const config=catalog(readConfig(defaultConfig));
  await control.query('INSERT INTO llm_gpu_control(gpu_uuid,desired_enabled) VALUES($1,true)',[config.gpu]);
  await control.query("INSERT INTO llm_gpu_leases VALUES($1,0,$2,now()+interval '3 minutes',true)",[config.gpu,randomUUID()]);
  await control.query("INSERT INTO llm_gpu_observation(gpu_uuid,generation,status,model,revision,owned_mib,other_mib,active) VALUES($1,0,'Ready',$2,'fixture',1,0,0)",[config.gpu,config.routes.local.model]);
  for(const id of ['A','B','C']){
    await pool.query("INSERT INTO chats(account,id,project,title,choice) VALUES('demo',$1,'project',$1,'include')",[id]);
    await pool.query("INSERT INTO turns VALUES('demo',$1,'t','user',$1)",[id]);
    await pool.query("INSERT INTO chat_research_digests(account,id,points,knowledge_groups) VALUES('demo',$1,'[]',$2)",[id,JSON.stringify([{label:id,citations:[{turn:'t',start:0,end:1}]}])]);
  }
  let calls=0;
  model=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const prompt=JSON.parse(Buffer.concat(chunks)).messages[0].content;
    const [subject]=JSON.parse(prompt.split('\n').at(-1));
    calls++;res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({action:subject.type==='chat'?'keep':'demote',reason:'Routine fixture content.'})}}]}));
  });
  model.listen(0,'127.0.0.1');await once(model,'listening');
  const portServer=createServer();portServer.listen(0,'127.0.0.1');await once(portServer,'listening');
  const port=portServer.address().port;await new Promise(resolve=>portServer.close(resolve));
  const origin='http://127.0.0.1:'+port,secret=randomUUID();
  proc=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PORT:String(port),DATABASE_URL:url.href,ADMIN_TOKEN:secret,WORKERS:'{}',
    CORTEX_OPEN_UI_ORIGIN:origin,CORTEX_LLM_CONFIG:'config.yaml',CORTEX_LEASED_CHAT_URL:'http://127.0.0.1:'+model.address().port,
    CORTEX_MAINTENANCE_SCOPES:JSON.stringify(named?[]:[{account:'demo',project:'project',database}])},stdio:'ignore'});
  for(let i=0;i<100;i++){
    if(await fetch(origin).then(r=>r.ok).catch(()=>false))break;
    await delay(100);
  }
  const api=async(path,body)=>fetch(origin+'/api/'+path,{method:'POST',headers:{Authorization:'Bearer '+secret,'content-type':'application/json',...(named&&{'x-cortex-database':database})},body:JSON.stringify(body)});
  const groups=async()=>(await (await api('inspect',{account:'demo'})).json()).records.filter(r=>r.location==='Grouped chat knowledge');
  assert.equal((await groups()).length,3);
  assert.equal((await api('maintenance',{account:'other',project:'project'})).status,403);
  browser=await chromium.launch({executablePath:process.env.MAINTENANCE_BROWSER,headless:true});
  const page=await browser.newPage();await page.goto(origin);
  await page.getByRole('button',{name:'Maintenance',exact:true}).click();
  await page.getByText('Select a saved ingest database to run or review maintenance.').waitFor();
  if(!named){
    assert.equal((await api('maintenance',{account:'demo',project:'project',run:true})).status,403);
    assert.equal((await control.query('SELECT * FROM maintenance_sweeps')).rowCount,0);
    return;
  }
  await page.locator('#database-picker').selectOption(database);
  await page.waitForURL(u=>u.searchParams.get('database')===database);
  await page.getByRole('button',{name:'Maintenance',exact:true}).click();
  assert.equal(await page.getByLabel('Administrator token').count(),0);
  await page.getByRole('button',{name:'Open review queue'}).click();
  const run=page.getByRole('button',{name:'Run maintenance now'});
  await run.waitFor();
  assert.equal((await pool.query('SELECT * FROM maintenance_sweeps')).rowCount,0);
  await run.click();
  const cards=page.locator('#maintenance article');
  await cards.first().waitFor();
  assert.equal(calls,6);
  await run.click();
  await page.waitForFunction(()=>!document.querySelector('#maintenance-filters [name=run]').disabled);
  assert.equal((await pool.query('SELECT * FROM maintenance_sweeps WHERE finished IS NOT NULL')).rowCount,2);
  assert.equal(calls,6);
  await cards.first().locator('summary').click();
  assert.ok(await cards.first().locator('blockquote').isVisible());
  await cards.nth(0).getByRole('button',{name:'Approve',exact:true}).click();
  await cards.nth(0).getByText('approved',{exact:true}).waitFor();
  await cards.nth(1).getByRole('button',{name:'Deny',exact:true}).click();
  await cards.nth(1).getByText('denied',{exact:true}).waitFor();
  assert.equal((await groups()).length,2);
  const pending=(await pool.query("SELECT refs FROM maintenance_reviews WHERE status='pending'")).rows[0];
  await pool.query("UPDATE turns SET body='changed' WHERE account='demo' AND id=$1",[pending.refs[0].chat]);
  await cards.nth(2).getByRole('button',{name:'Approve',exact:true}).click();
  await cards.nth(2).getByText('stale',{exact:true}).waitFor();
  await page.locator('#maintenance [name=status]').selectOption('approved');
  await page.getByRole('button',{name:'Reverse',exact:true}).click();
  await page.locator('#maintenance article').getByText('reversed',{exact:true}).waitFor();
  assert.equal((await groups()).length,3);
  assert.equal((await control.query('SELECT * FROM maintenance_sweeps')).rowCount,0);
  assert.equal((await control.query('SELECT * FROM maintenance_reviews')).rowCount,0);
});

