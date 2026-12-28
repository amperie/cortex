import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';

test('import inventory, PDF preflight, and turn delta replay through HTTP',{
  skip:!process.env.TEST_DATABASE_URL,timeout:90000
},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'cortex-rerun-')),root=join(dir,'source');
  await mkdir(root);t.after(()=>rm(dir,{recursive:true,force:true}));
  const blobs=new Map();
  const storage=createServer(async(req,res)=>{
    const key=req.url.split('?')[0];
    if(req.method==='PUT'){const data=[];for await(const c of req)data.push(c);blobs.set(key,Buffer.concat(data));res.end();}
    else if(req.method==='GET' && blobs.has(key))res.end(blobs.get(key));
    else {res.statusCode=404;res.end();}
  });
  await new Promise(r=>storage.listen(0,'127.0.0.1',r));t.after(()=>storage.close());
  const account=randomUUID(),admin=randomUUID(),worker=randomUUID(),url='http://127.0.0.1:19867';
  const server=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL,
    HOST:'127.0.0.1',PORT:'19867',ADMIN_TOKEN:admin,WORKERS:JSON.stringify({test:{accounts:[account],token:worker}}),
    CORTEX_MINIO_ENDPOINT:'http://127.0.0.1:'+storage.address().port,CORTEX_MINIO_ACCESS_KEY:'test',CORTEX_MINIO_SECRET_KEY:'fixture'},stdio:'ignore'});
  const closed=once(server,'exit');t.after(async()=>{server.kill();await closed;});
  for(let i=0;i<80;i++){try{if((await fetch(url)).ok)break;}catch{}await delay(100);}
  const api=async(path,b,token=admin)=>{
    const r=await fetch(url+'/api/'+path,{method:b?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:b?JSON.stringify({account,...b}):undefined});assert.ok(r.ok,path+' '+r.status);return r.json();
  };
  const imported=[];
  const relay=createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);
    if(req.url==='/api/import')imported.push({ids:JSON.parse(body).turns.map(t=>t.id),bytes:body.length});
    const r=await fetch(url+req.url,{method:req.method,headers:{authorization:req.headers.authorization,'content-type':'application/json'},body:body.length?body:undefined});
    res.statusCode=r.status;res.end(await r.text());
  });
  await new Promise(r=>relay.listen(0,'127.0.0.1',r));t.after(()=>relay.close());
  const config=join(dir,'config.json');
  await writeFile(config,JSON.stringify({url:'http://127.0.0.1:'+relay.address().port,checkpoint:join(dir,'checkpoint'),
    feeds:[{kind:'claude-export',account,root}]}));
  const messages=Array.from({length:100},(_,i)=>({uuid:'m'+i,sender:'human',text:'experiment '+i+' '+'.'.repeat(2000)}));
  const snapshot=()=>writeFile(join(root,'conversations.json'),JSON.stringify([{uuid:'chat',name:'Rerun experiment',chat_messages:messages}]));
  async function run(){
    imported.length=0;const started=performance.now();
    await promisify(execFile)(process.execPath,['src/worker.mjs',config,'--once'],{env:{...process.env,WORKER_TOKEN:worker}});
    return {ids:imported.flatMap(r=>r.ids),bytes:imported.reduce((n,r)=>n+r.bytes,0),ms:Math.round(performance.now()-started)};
  }
  await snapshot();await run();
  await api('rule',{scope:'chat',id:'chat',action:'include'});
  const first=await run(),same=await run();assert.equal(first.ids.length,100);assert.equal(same.bytes,0);
  messages[45].text='edited result';messages.push({uuid:'new',sender:'human',text:'new observation'});
  await snapshot();const delta=await run();assert.deepEqual(delta.ids,['m45','new']);
  const conversation=await api('conversation',{id:'chat'});assert.equal(conversation.messages.find(m=>m.turn==='m45').body,'edited result');
  await rm(join(dir,'checkpoint'));
  const recovered=await run();assert.equal(recovered.ids.length,0,'Recovered checkpoint must not upload existing turns');
  await api('import-control',{kind:'chat',id:'chat',action:'replay'});
  assert.equal((await run()).ids.length,101);
  t.diagnostic('chat import HTTP bodies: '+JSON.stringify([first,same,delta].map(r=>({turns:r.ids.length,bytes:r.bytes,workerMs:r.ms}))));

  const stream='BT /F1 12 Tf 20 20 Td (Durable experiment.) Tj ET';
  let pdf='%PDF-1.4\n';const offsets=[0];
  for(const obj of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream']){
    offsets.push(pdf.length);pdf+=(offsets.length-1)+' 0 obj\n'+obj+'\nendobj\n';
  }
  const xref=pdf.length;pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  const input={kind:'pdf',title:'Rerun paper',base64:Buffer.from(pdf).toString('base64')};
  const start=performance.now(),pair=await Promise.all([api('document',input),api('document',input)]),cold=performance.now()-start;
  assert.deepEqual(pair.map(d=>d.extracted).sort(),[false,true]);assert.equal(blobs.size,1);
  const times=[];for(let i=0;i<10;i++){const tick=performance.now();assert.equal((await api('document',input)).extracted,false);times.push(performance.now()-tick);}
  t.diagnostic('PDF concurrent submissions: 1 extraction, 1 cache hit, '+Math.round(cold)+' ms; 10 repeated cache hits, median '+times.sort((a,b)=>a-b)[4].toFixed(1)+' ms');
  const control=(action)=>api('import-control',{id:pair[0].id,kind:'pdf',action});
  await control('pause');assert.equal((await api('document',input)).skipped,'paused');
  await control('enable');assert.equal((await control('replay')).extracted,true);assert.equal(blobs.size,1);
  await api('document',{kind:'website',title:'Rerun web',url:'https://example.org/rerun',text:'Experiment page.'});
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});t.after(()=>pool.end());
  await pool.query('INSERT INTO source_enrollment VALUES($1,$2,$3)',[account,'P','fixture']);
  await pool.query("INSERT INTO source_import_settings(account,project,source,label) VALUES($1,'P','mlflow-runs','Rerun MLflow'),($1,'P','mongo-states','Rerun Mongo')",[account]);
  const items=(await api('inventory?q='+account)).items;
  assert.deepEqual(items.map(i=>i.kind).sort(),['chat','dataset','dataset','pdf','website']);
  await api('import-control',{kind:'dataset',project:'P',id:'mlflow-runs',action:'pause'});
  assert.equal((await api('inventory?q='+account)).items.find(i=>i.id==='mlflow-runs').enabled,false);
  if(process.env.CORTEX_PLAYWRIGHT_MODULE){
    const {chromium}=await import(process.env.CORTEX_PLAYWRIGHT_MODULE);const browser=await chromium.launch();t.after(()=>browser.close());
    const page=await browser.newPage();await page.goto(url+'/imports');await page.locator('#login input').fill(admin);
    await page.getByRole('button',{name:'Connect'}).click();await page.locator('[name=q]').fill(account);await page.getByRole('button',{name:'Search',exact:true}).click();
    const box=page.getByRole('checkbox',{name:'Enable import for Rerun paper',exact:true});
    await box.uncheck();await page.getByText('Import selection saved.').waitFor();
    assert.equal((await api('document',input)).skipped,'paused');
    await box.check();await page.waitForFunction(()=>!document.querySelector('[aria-label="Enable import for Rerun paper"]').disabled);
    await page.locator('article').filter({hasText:'Rerun paper'}).getByRole('button',{name:'Re-import'}).click();
    await page.getByText('Re-imported from the archived source.').waitFor();
    const uiTimes=[];
    for(let i=0;i<10;i++){
      const start=performance.now(),loaded=page.waitForResponse(r=>r.url().includes('/api/inventory?'));
      await page.getByRole('button',{name:'Search',exact:true}).click();await loaded;
      await page.waitForFunction(()=>document.querySelectorAll('#items article').length===5);
      uiTimes.push(performance.now()-start);
    }
    t.diagnostic('Chromium: inventory search, pause, enable and explicit PDF re-import passed; ten filtered searches median '+uiTimes.sort((a,b)=>a-b)[4].toFixed(1)+' ms');
  }
});
