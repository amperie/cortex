import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,writeFile,rm,readFile,realpath} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile,spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {unzipSync} from 'fflate';
import {agentDownload} from '../src/agent/download.mjs';
import {agentDefaults,packageConfig} from '../src/agent/settings.mjs';

test('idle agent polls without resending inventory and wakes for new files and archived chats',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'cortex-idle-')),calls=[];
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const op=req.url.split('/').at(-1),body=JSON.parse(Buffer.concat(chunks));
    calls.push({op,body});
    const result=op==='agent-config'?{pollSeconds:0.15}:op==='policy'?{revision:'1',folders:[{kind:'files',id:'1',folder:'notes'}]}:{};
    res.end(JSON.stringify(result));
  });
  let child;
  async function until(check){for(let i=0;i<200;i++){if(check())return;await delay(30)}assert.fail('Timed out waiting for agent')}
  try{
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    for(const folder of ['sessions','archived_sessions','notes'])await mkdir(join(dir,folder));
    const config={...packageConfig(agentDefaults('fixture','demo','http://127.0.0.1:'+server.address().port)),codexHome:dir,inboxRoot:dir,checkpoint:join(dir,'checkpoint')};
    const file=join(dir,'worker.json');await writeFile(file,JSON.stringify(config));
    child=spawn(process.execPath,['src/worker.mjs',file],{stdio:'ignore',env:{...process.env,CORTEX_LOG_FILE:join(dir,'test.log')}});
    await until(()=>calls.filter(c=>c.body.poll).length>=3);
    assert.equal(calls.filter(c=>c.body.chats).length,1);
    assert.equal(calls.filter(c=>c.op==='health').length,1);
    await writeFile(join(dir,'notes','new.txt'),'fresh contents');
    await writeFile(join(dir,'archived_sessions','rollout-new.jsonl'),JSON.stringify({type:'session_meta',payload:{id:'new',cwd:'demo'}}));
    await until(()=>calls.some(c=>c.body.chats?.some(chat=>chat.id==='new'))&&calls.some(c=>c.op==='folder-file'));
    assert.equal(calls.filter(c=>c.op==='folder-file').length,1);
  }finally{
    if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited}
    server.close();await rm(dir,{recursive:true,force:true});
  }
});

test('private deployment enrolls a second workstation and provides its configured package',{skip:!process.env.TEST_DATABASE_URL},async()=>{
  const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  const origin='http://127.0.0.1:'+port,account='test-'+randomUUID(),device='mac-'+randomUUID();
  const child=spawn(process.execPath,['src/server.mjs'],{stdio:'ignore',env:{...process.env,
    PORT:String(port),DATABASE_URL:process.env.TEST_DATABASE_URL,CORTEX_NO_AUTH:'1',WORKERS:JSON.stringify({fixture:{accounts:[account]}})}});
  const exit=once(child,'exit');
  try{
    for(let n=0;n<100;n++){try{await fetch(origin);break}catch{await delay(100)}}
    const post=body=>fetch(origin+'/api/agent-settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await post({action:'enroll',account,device})).status,201);
    const registry=await (await fetch(origin+'/api/agent-settings')).json();
    const profile=registry.agents.find(p=>p.settings.device===device);
    assert.deepEqual(profile.accounts,[account]);
    assert.equal((await post({...profile.settings,revision:0,url:origin,inboxRoot:'/Users/demo/Research'})).status,200);
    const configPoll=async body=>(await fetch(origin+'/api/agent-config',{method:'POST',
      headers:{'Content-Type':'application/json','x-cortex-device':device},
      body:JSON.stringify({account,acceptUploads:true,...body})})).json();
    const waiting=configPoll({waitSeconds:10});
    await delay(100);
    assert.equal((await post({action:'upload-now',device})).status,202);
    const {uploadRequest}=await waiting;
    assert.ok(uploadRequest);
    assert.equal((await configPoll({})).uploadRequest,uploadRequest);
    assert.equal((await configPoll({finishedUpload:uploadRequest})).uploadRequest,undefined);
    const zip=await (await fetch(origin+'/api/agent-package?device='+device)).arrayBuffer();
    const files=unzipSync(new Uint8Array(zip)),config=JSON.parse(Buffer.from(files['worker.json']));
    assert.equal(config.device,device);assert.equal(config.inboxRoot,'/Users/demo/Research');assert.ok(files['mac-agent.sh']);
    assert.equal((await (await fetch(origin+'/api/watched-folders')).json()).workers.some(w=>w.device===device),true);
  }finally{child.kill();await exit}
});

test('downloaded agent reports both libraries, imports selected IDs and watches nested files',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'cortex-agent-')),calls=[];
  let assigned=false;
  const server=createServer(async(req,res)=>{
    const parts=[];for await(const part of req)parts.push(part);
    const body=JSON.parse(Buffer.concat(parts)),op=req.url.split('/').pop();
    calls.push({op,body,headers:req.headers});
    let result={};
    if(op==='worker-picker'&&body.chats&&!assigned){
      assigned=true;result={id:'job',heartbeatSupported:true,progressSupported:true,database:'ingest_test',chatIds:['active','gone','archived'],writerKey:'fixture'};
    }
    if(op==='policy')result={revision:'1',chats:[],projects:[],folders:[{id:'1',kind:'files',folder:'notes',origin:'test'}]};
    if(op==='discover'&&body.id==='active'){res.writeHead(422);res.end('{}');return}
    if(op==='discover')result={revision:'1',effective:'include',import_mode:'full'};
    if(op==='import')result={skipped:[]};
    res.end(JSON.stringify(result));
  });
  try{
    const defaults=agentDefaults('w11','demo','http://localhost');
    for(const [name,bytes] of Object.entries(unzipSync(await agentDownload(packageConfig(defaults))))){
      const file=join(dir,name);await mkdir(dirname(file),{recursive:true});await writeFile(file,bytes);
    }
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    for(const [folder,id] of [['sessions','active'],['archived_sessions','archived']]){
      await mkdir(join(dir,folder));
      await writeFile(join(dir,folder,'rollout-'+id+'.jsonl'),[
        {type:'session_meta',payload:{id,cwd:'demo',thread_name:id}},
        {type:'event_msg',payload:{type:'user_message',message:id}}
      ].map(x=>JSON.stringify(x)).join('\n'));
    }
    const notes=join(dir,'notes');await mkdir(join(notes,'sub'),{recursive:true});
    await writeFile(join(dir,'.codex-global-state.json'),JSON.stringify({'projectless-thread-ids':['archived']}));
    await writeFile(join(notes,'metadata.md'),'Root description');
    await writeFile(join(notes,'sub','metadata.md'),'project: Demo');
    await writeFile(join(notes,'sub','sample.bin'),Buffer.from([0,255]));
    const conf={...packageConfig(defaults),url:'http://127.0.0.1:'+server.address().port,inboxRoot:dir,codexHome:dir,checkpoint:join(dir,'state')};
    await writeFile(join(dir,'worker.json'),JSON.stringify(conf));
    const run=()=>promisify(execFile)(process.execPath,['upload-now.mjs'],{cwd:dir,env:{...process.env,CORTEX_LOG_FILE:join(dir,'test.log')}});
    await run();await run();
    const report=(await readFile(join(dir,'test.log'),'utf8')).trim().split(/\r?\n/).map(line=>JSON.parse(line)).find(row=>row.event==='capture.picker_report');
    assert.deepEqual(report.counts,{failed:1,skipped:1,imported:1});
    assert.ok(report.reasons.some(r=>r.reason==='HTTP 422 on /api/discover' && r.exampleChat==='active'));
    assert.ok(calls.some(c=>c.op==='worker-picker' && c.body.heartbeat===true && c.body.id==='job'));
    assert.deepEqual(calls.find(c=>c.body.chats).body.chats.map(c=>[c.id,c.archived]),[['active',false],['archived',true]]);
    assert.equal(calls.find(c=>c.body.chats).body.chats.find(c=>c.id==='archived').projectless,true);
    assert.deepEqual(calls.filter(c=>c.op==='import').map(c=>[c.body.id,c.headers['x-cortex-device'],c.headers['x-cortex-database']]),[['archived','w11','ingest_test']]);
    assert.ok(calls.some(c=>c.body.progress?.item==='archived' && c.body.progress.state==='imported'));
    assert.deepEqual(Object.fromEntries(calls.find(c=>c.body.outcome).body.results.map(r=>[r.item,r.state])),{active:'failed',gone:'skipped',archived:'imported'});
    const files=calls.filter(c=>c.op==='folder-file');
    assert.equal(files.length,1);assert.equal(files[0].body.base64,'AP8=');
    assert.deepEqual(files[0].body.metadata.map(m=>m.body),['Root description','project: Demo']);
    await writeFile(join(notes,'metadata.md'),'Updated description');
    await run();
    assert.equal(calls.filter(c=>c.op==='folder-file').at(-1).body.metadata[0].body,'Updated description');
  }finally{server.close();await rm(dir,{recursive:true,force:true})}
});

test('browser selects and clears Untitled separately from named projects',{skip:!process.env.CORTEX_BROWSER},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'cortex-picker-ui-'));
  try{
    const ui=await readFile(new URL('../src/web/ui.html',import.meta.url),'utf8');
    const form=ui.match(/<section id="ingest"[\s\S]+?<\/section>/)[0].replace(' hidden','');
    const script=await readFile(new URL('../src/web/manual-ingest.js',import.meta.url),'utf8');
    const chats=[{id:'a',project:'Project',title:'Named',archived:false},{id:'b',project:'some directory',title:'Loose',projectless:true,archived:true}];
    const data={sources:[{kind:'worker-codex',label:'Windows',id:'source',count:2,chats},{kind:'github-repo',label:'demo/repo',id:'repo-id',optIn:true}]};
    const profiles={agents:[{settings:agentDefaults('w11','demo','http://localhost'),accounts:['demo'],revision:0}]};
    const html=form+'<pre id="result"></pre><script>async function api(path){return path==="agent-settings"?'+JSON.stringify(profiles)+':'+JSON.stringify(data)+'}</script><script>'+script+'</script>'+ `
      <script>
        document.querySelector('#ingest').dispatchEvent(new Event('ingest-open'));
        setTimeout(()=>{
          const out=document.querySelector('#result');
          try{
            const groups=[...document.querySelectorAll('.source-row details details')];
            const loose=groups.find(g=>g.querySelector('summary').textContent==='Untitled');
            const named=groups.find(g=>g.querySelector('summary').textContent==='Project');
            loose.querySelector('button').click();
            if(!loose.querySelector('input').checked||named.querySelector('input').checked)throw Error('Group selection');
            named.querySelector('input').click();loose.querySelectorAll('button')[1].click();
            if(loose.querySelector('input').checked||!named.querySelector('input').checked)throw Error('Independent selection');
            if(!document.querySelector('#agent-download').href.includes('device=w11'))throw Error('Device download');
            const repo=document.querySelector('.source[value="repo-id"]');
            if(repo.checked)throw Error('Unexpected repository selection');
            repo.click();
            if(!document.querySelector('#ingest-preview').textContent.includes('demo/repo'))throw Error('Repository selection');
            out.textContent='picker passed';
          }catch(e){out.textContent=e.message}
        },100);
      </script>`;
    const page=join(dir,'picker.html');await writeFile(page,html);
    const result=await promisify(execFile)(process.env.CORTEX_BROWSER,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--virtual-time-budget=1500','--dump-dom',pathToFileURL(page).href],{windowsHide:true,timeout:30000});
    assert.match(result.stdout,/<pre id="result">picker passed<\/pre>/);
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
});

test('Windows tray can close while the same silent agent keeps capturing', {skip:process.platform!=='win32',timeout:60000}, async()=>{
  const dir=await mkdtemp(join(await realpath(tmpdir()),'cortex-tray-'));
  const app=join(dir,'CortexAgent.exe'),status=join(dir,'.agent-status');
  const run=promisify(execFile),uploads=[];
  let refuse=true,indexing=false;
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=JSON.parse(Buffer.concat(chunks));
    if(req.url==='/api/folder-file'){
      if(refuse){res.writeHead(503);res.end('{}');return}
      uploads.push(body);
    }
    const result=body.ingestProgress?(indexing?{completed:0,total:40,processed:40,phase:'Indexing'}:{completed:79,total:495}):req.url==='/api/agent-config'?{pollSeconds:1}:req.url==='/api/policy'?{revision:'1',folders:[{kind:'files',id:'1',folder:'notes'}]}:{};
    res.end(JSON.stringify(result));
  });
  let host,tray;
  async function until(check){
    for(let n=0;n<150;n++){if(await check())return;await delay(100)}
    throw Error('Timed out waiting for tray integration');
  }
  const read=name=>readFile(join(status,name),'utf8').catch(()=>'');
  try{
    const zip=unzipSync(await agentDownload({}));
    for(const [name,data] of Object.entries(zip)){
      const path=join(dir,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,data);
    }
    await run(join(process.env.WINDIR,'Microsoft.NET/Framework/v4.0.30319/csc.exe'),['/nologo','/target:winexe','/out:'+app,'/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',join(dir,'WindowsAgent.cs')]);
    const version=Buffer.from(zip['VERSION.txt']).toString().trim();
    assert.match(version,/^\d+\.\d+\.\d+\+[a-f0-9]{12}$/);
    assert.ok(Buffer.from(zip['WindowsAgent.cs']).toString().includes('const string Version = "'+version+'"'));
    // Exercise the installed script against a mocked scheduler, without touching the user's task.
    await run('powershell.exe',['-NoProfile','-Command',`
      $root=$env:CORTEX_TEST_AGENT
      function Get-ScheduledTask { @{Actions=@(@{WorkingDirectory=$root})} }
      function Unregister-ScheduledTask { param($TaskName,[switch]$Confirm) if($TaskName -ne 'Cortex Windows Agent'){throw 'Unexpected task'}; $global:removed=$true }
      & (Join-Path $root 'windows-agent.ps1') unregister-tray
      if(!$global:removed){throw 'Task not removed'}
    `],{env:{...process.env,CORTEX_TEST_AGENT:dir}});
    const image=await readFile(app);
    assert.equal(image.readUInt16LE(image.readUInt32LE(0x3c)+24+68),2,'GUI subsystem');
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    await mkdir(join(dir,'notes'));await mkdir(join(dir,'sessions'));
    const config={...packageConfig(agentDefaults('fixture','demo','http://127.0.0.1:'+server.address().port)),codexHome:dir,inboxRoot:dir,checkpoint:join(dir,'checkpoint')};
    await writeFile(join(dir,'worker.json'),JSON.stringify(config));
    host=spawn(app,[process.execPath],{cwd:dir,stdio:'ignore',env:{...process.env,CORTEX_LOG_FILE:join(dir,'test.log')}});
    await until(async()=>Boolean(tray=Number(await read('tray.pid'))));
    await until(async()=>await read('status')==='Running');
    await until(async()=>await read('ingest')==='Ingesting (79/495 items)');
    indexing=true;
    await until(async()=>await read('ingest')==='Indexing · 40 processed · 0 imported');
    await writeFile(join(status,'paused'),'');await until(async()=>await read('status')==='Paused');
    await writeFile(join(dir,'notes','after-pause.txt'),'first fixture');
    await delay(1200);assert.equal(uploads.length,0);
    await writeFile(join(status,'sync'),'');await rm(join(status,'paused'));
    await until(async()=>(await read('last-manual')).includes('HTTP 503 on /api/folder-file'));
    assert.match(await readFile(join(dir,'test.log'),'utf8'),/capture.manual_sync_failed/);
    refuse=false;await writeFile(join(status,'sync'),'');
    await until(async()=>await read('last-manual')==='Completed');
    assert.equal(uploads.length,1);
    // Ask the real WinForms message loop to exit normally.
    await run('powershell.exe',['-NoProfile','-Command',
      'Add-Type -Name Native -Namespace Test -MemberDefinition \'[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool PostThreadMessage(uint id,uint msg,System.UIntPtr w,System.IntPtr l);\'; (Get-Process -Id '+tray+').Threads | ForEach-Object { [Test.Native]::PostThreadMessage($_.Id,18,[UIntPtr]::Zero,[IntPtr]::Zero) | Out-Null }']);
    await until(()=>{try{process.kill(tray,0);return false}catch{return true}});
    await writeFile(join(dir,'notes','after-close.txt'),'second fixture');
    await until(()=>uploads.length===2);
    assert.equal(host.exitCode,null);
    await writeFile(join(status,'stop-'+host.pid),'');
    await until(()=>host.exitCode===0);
    const worker=Number(await read('worker.pid'));
    assert.throws(()=>process.kill(worker,0));
  }finally{
    if(host&&host.exitCode===null)await run('taskkill.exe',['/PID',String(host.pid),'/T','/F']).catch(()=>{});
    server.close();await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});
  }
});
