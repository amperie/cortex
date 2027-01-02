import http from 'node:http';
import pg from 'pg';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {stringify} from 'yaml';
import assert from 'node:assert/strict';
import test from 'node:test';
import {migrate} from '../src/migrate.mjs';
import {saveDocument} from '../src/ingestion/knowledge.mjs';
import {readConfig} from '../src/config.mjs';

test('browser graph traversal and arXiv discovery with explicit save',{skip:!process.env.LOOP_BROWSER_E2E,timeout:120000},async()=>{

const db=new pg.Pool({connectionString:process.env.LOOP_TEST_DSN}),dir=await mkdtemp(join(tmpdir(),'cortex-loop-browser-')),cfg=readConfig();
const account='browser-'+randomUUID(),project='One',url='http://127.0.0.1:55788';
let app,browser,pulse,ws;
const model=http.createServer(async(req,res)=>{
 let body='';for await(const part of req)body+=part;
 const input=JSON.parse(body);
 if(req.url==='/embed'){
   const encode=text=>{const angle=Number(text.match(/angle(\d+)/)?.[1]||0)/100,values=Array(384).fill(0);
   values[0]=Math.cos(angle);values[1]=Math.sin(angle);return values};
   const values=input.texts?input.texts.map(encode):encode(input.text);res.end(JSON.stringify({model:'hierarchy-fixture',values}));return;
 }
 const schema=input.response_format?.json_schema?.schema.properties||{},prompt=input.messages[0].content;
 const external=prompt.includes('external literature');
 let value;
 if(prompt.startsWith('Name this provisional topic'))value={name:prompt.includes('umbrella phrase')?'Related signal topics':'Signal observations',summary:'The cited sources contain related observations.'};
 else if(schema.task)value={task:'Plugin Host',mechanism:'Researcher',alternative:'Quorum'};
 else if(schema.connections)value={connections:[{source:'S1',observation:'The source describes a relationship to Plugin Host.',transfer:'Inspect the host as a reusable component.',limit:'No rendering contract is established.',action:'Inspect one extension contract.'}]};
 else if(schema.checks?.items?.properties?.useful)value={checks:[{source:'S1',supported:true,useful:true,reason:'Names a specific follow-up and limit.'}]};
 else if(schema.objective)value={objective:'Find cited evidence.',sufficient:'One verified source.',clarification:''};
 else if(schema.checks)value={answersQuestion:true,reason:'The answer identifies the requested source.',checks:[{index:0,unsupportedPremise:'',basis:'The relationship appears in the source.',sources:['E1']}]};
 else if(schema.next){
  const done=prompt.includes('"result":"E1"');
  value={next:done?'answer':'act',purpose:'Find evidence.',tool:external?'search_arxiv':'search_graph',project,primary:'Quorum',secondary:'run-A',metric:''};
 }else value={claims:[{text:external?'An external paper was found.':'Quorum builds on Plugin Host, which contains Researcher.',kind:'observation',sources:['E1']}],gap:''};
 res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(value)}}]}));
});
try{
 assert(process.env.LOOP_TEST_DSN,'Provide a disposable PostgreSQL database.');
 await migrate(db);
 await db.query("INSERT INTO projects(account,project,choice) VALUES($1,'Hierarchy','include')",[account]);
 for(const angle of [0,30,90,120])for(const suffix of ['a','b']){
   const id='angle'+angle+suffix,text='Topic evidence '+id;
   await db.query("INSERT INTO chats(account,id,project,title,choice) VALUES($1,$2,'Hierarchy',$2,'include')",[account,id]);
   await db.query("INSERT INTO turns(account,id,turn,role,body) VALUES($1,$2,'1','user',$3)",[account,id,text]);
   await db.query("INSERT INTO chat_research_digests(account,id,points,knowledge_groups) VALUES($1,$2,'[]',$3)",[account,id,JSON.stringify([{label:id,citations:[{turn:'1',start:0,end:text.length}]}])]);
 }
 await db.query("INSERT INTO chats(account,id,project,title,choice) VALUES($1,'alpha',$2,'Alpha','include')",[account,project]);
 await db.query("INSERT INTO turns(account,id,turn,role,body) VALUES($1,'alpha','1','user','Quorum builds on Plugin Host.')",[account]);
 await saveDocument(db,{account,title:'Beta',kind:'website'},{id:'beta',url:null,links:[],pages:['Plugin Host contains Researcher.']});
 await db.query("INSERT INTO source_records(account,project,source,native_id) VALUES($1,'Measurements','mongo-states','Researcher')",[account]);
 const v=(await db.query("INSERT INTO source_versions(account,project,source,native_id,content_hash,payload) VALUES($1,'Measurements','mongo-states','Researcher','browser',$2) RETURNING version",[account,{run_reference:'run-A'}])).rows[0].version;
 await db.query("UPDATE source_records SET current_version=$2 WHERE account=$1 AND project='Measurements'",[account,v]);
 await new Promise(ok=>model.listen(0,'127.0.0.1',ok));cfg.settings={};delete cfg.workerGrants;
 cfg.settings.CORTEX_EMBED_URL='http://127.0.0.1:'+model.address().port+'/embed';cfg.settings.CORTEX_EMBED_REVISION='hierarchy-fixture';
 cfg.gpu='GPU-'+randomUUID();cfg.accounts={[account]:{}};
 const config=join(dir,'config.yaml');await writeFile(config,stringify(cfg));
 await db.query('INSERT INTO llm_gpu_control(gpu_uuid,desired_enabled) VALUES($1,true)',[cfg.gpu]);
 await db.query("INSERT INTO llm_gpu_leases(gpu_uuid,generation,holder,expires_at) VALUES($1,0,$2,now()+interval '10 minutes')",[cfg.gpu,randomUUID()]);
 await db.query("INSERT INTO llm_gpu_observation(gpu_uuid,generation,status,model,revision,owned_mib,other_mib,active) VALUES($1,0,'Ready',$2,'browser',1,0,0)",[cfg.gpu,cfg.routes.local.model]);
 pulse=setInterval(()=>db.query('UPDATE llm_gpu_observation SET seen=now() WHERE gpu_uuid=$1',[cfg.gpu]).catch(()=>{}),1000);
 app=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,CORTEX_CONFIG:config,DATABASE_URL:process.env.LOOP_TEST_DSN,HOST:'127.0.0.1',PORT:'55788',ADMIN_TOKEN:randomUUID(),CORTEX_OPEN_UI_ORIGIN:url,WORKERS:'{}',CORTEX_LEASED_CHAT_URL:'http://127.0.0.1:'+model.address().port+'/v1/chat/completions'},windowsHide:true,stdio:'ignore'});
 for(let i=0;i<50;i++){if(await fetch(url+'/guidance').then(r=>r.ok,()=>false))break;await delay(150)}
 browser=spawn(process.env.LOOP_BROWSER_EXECUTABLE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+join(dir,'edge'),url+'/guidance'],{windowsHide:true,stdio:'ignore'});
 let page;
 for(let i=0;i<50&&!page;i++){const port=await readFile(join(dir,'edge','DevToolsActivePort'),'utf8').then(s=>s.split(/\s/)[0],()=>0);page=await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json()).then(p=>p.find(t=>t.url.includes('/guidance'))).catch(()=>null);await delay(150)}
 assert(page);ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise(ok=>ws.addEventListener('open',ok,{once:true}));
 let seq=0;const requests=new Map();ws.addEventListener('message',e=>{const m=JSON.parse(e.data);requests.get(m.id)?.(m)});
 async function js(expression){
  const id=++seq,reply=new Promise(ok=>requests.set(id,ok));ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
  const m=await reply;requests.delete(id);if(m.result.exceptionDetails)throw Error(m.result.exceptionDetails.exception?.description||m.result.exceptionDetails.text);return m.result.result.value;
 }
 for(const mode of process.env.TOPIC_BROWSER_ONLY?[]:['graph','connections','external']){
 const set={account,project,brief:'Cross-dataset records for review',mode:mode==='connections'?'connections':'investigate',task:mode==='graph'?'Connect Quorum and run-A':'Find external literature','public-query':mode==='graph'?'':'document retrieval'};
 await js('Object.entries('+JSON.stringify(set)+').forEach(([k,v])=>document.getElementById(k).value=v);document.getElementById("preview").requestSubmit()');
 let content='';
 for(let i=0;i<120;i++){content=await js('document.querySelector("#result").textContent');if(await js('document.querySelector("#result").dataset.complete==="true"'))break;await delay(250)}
 if(mode==='graph'){
 assert(content.includes('Plugin Host')&&content.includes('Open passage'),content.slice(0,300));
 assert.equal(await js('document.querySelectorAll("#result ol li").length'),3);
 await js('document.querySelector("#result li button").click()');
 for(let i=0;i<40;i++){if(await js('document.querySelector("#result blockquote").textContent.endsWith(".")'))break;await delay(80)}
 assert.equal(await js('document.querySelector("#result blockquote").textContent'),'Quorum builds on Plugin Host.');
 await js('document.querySelector("#result li:last-child button").click()');
 for(let i=0;i<40;i++){if(await js('document.querySelector("#result li:last-child blockquote").textContent.includes("run_reference")'))break;await delay(80)}
 assert((await js('document.querySelector("#result li:last-child blockquote").textContent')).includes('run_reference'));
 }
 else if(mode==='connections'){
 assert(content.includes('Transferable idea')&&content.includes('Open passage'),content);
 await js('document.querySelector("#result input").value="Inspect the extension boundary";[...document.querySelectorAll("#result button")].find(b=>b.textContent==="Save connection").click()');
 for(let i=0;i<40&&!await js('document.querySelector("#result").textContent.includes("Saved")');i++)await delay(80);
 await js('document.querySelector("#saved-connections").click()');
 for(let i=0;i<40&&!await js('document.querySelector("#result").textContent.includes("Inspect the extension boundary")');i++)await delay(80);
 assert(await js('document.querySelector("#result").textContent.includes("Inspect the extension boundary")'));
 }
 else{
 assert(content.includes('External · arXiv')&&content.includes('Save to Cortex'),content.slice(0,300));
 await js('document.querySelector("#result button").closest("details").open=true;document.querySelector("#result button").click()');
 for(let i=0;i<40;i++){if(await js('document.querySelector("#result button").textContent==="Saved"'))break;await delay(100)}
 assert(await js('document.querySelector("#result button").disabled'));
 }
 console.log(mode+' browser workflow passed');
 }
 ws.send(JSON.stringify({id:++seq,method:'Page.navigate',params:{url:url+'/#explore'}}));
 async function until(expression){
   for(let i=0;i<100;i++){if(await js(expression).catch(()=>false))return;await delay(100)}
   throw Error('Browser timed out: '+expression+' '+await js('document.querySelector("#inspector-status")?.textContent'));
 }
 await until('Array.from(document.querySelector("#inspector-account")?.options||[]).some(o=>o.value==='+JSON.stringify(account)+')');
 await js('document.querySelector("#inspector-account").value='+JSON.stringify(account)+';document.querySelector("#inspector-topics").click()');
 await until('document.querySelector("#topic-cards")');
 await js(`const plot=document.querySelector('#inspector-plot'),scope=plot.querySelector('form select');scope.value='Hierarchy';scope.dispatchEvent(new Event('change'))`);
 await until('!document.querySelector("#inspector-plot form button").disabled');
 await js(`const sliders=plot.querySelectorAll('fieldset input[type=range]'),run=plot.querySelector('fieldset button'),cards=document.querySelector('#topic-cards'),selector=plot.querySelector('fieldset select');
   [.5,.94,.99].forEach((v,i)=>{sliders[i].value=v;sliders[i].dispatchEvent(new Event('input'))});run.click()`);
 await until('cards.children.length===1 && !selector.disabled');
 await js('cards.querySelector("summary").click()');await until('cards.querySelectorAll(":scope > details > details").length===2');
 await js('cards.querySelector(":scope > details > details > summary").click()');await until('cards.querySelectorAll(":scope > details > details > details").length===2');
 await js('cards.querySelector(":scope > details > details > details > summary").click()');await until('cards.querySelectorAll("blockquote").length===2');
 await js('selector.value="narrow";selector.dispatchEvent(new Event("change"))');assert.equal(await js('cards.children.length'),4);
 assert.match(await js('cards.firstChild.firstChild.textContent'),/Hierarchy/);
 await js('const twoProjects=plot.querySelector("fieldset input[type=checkbox]");twoProjects.click()');
 assert.match(await js('cards.textContent'),/No clusters at this level cover two assigned projects/);
 await js('twoProjects.click()');await until('!run.disabled');
 await js('sliders[2].value=.94;sliders[2].dispatchEvent(new Event("input"));run.click()');await until('cards.children.length===2 && !run.disabled');
 assert.match(await js('cards.firstChild.firstChild.textContent'),/Signal observations/);
 await js('selector.value="middle";selector.dispatchEvent(new Event("change"));cards.firstChild.firstChild.click()');
 await until('cards.firstChild.querySelector(":scope > section")');
 assert.equal(await js('cards.firstChild.querySelectorAll(":scope > details").length'),0);
 await js(`const graphView=[...plot.querySelectorAll('select')].find(s=>s.querySelector('option[value=graph]')),edgeMode=[...plot.querySelectorAll('select')].find(s=>s.querySelector('option[value=semantic]'));
   selector.value='narrow';selector.dispatchEvent(new Event('change'));graphView.value='graph';graphView.dispatchEvent(new Event('change'))`);
 assert.match(await js('cards.textContent'),/No shared sources/);
 await js("edgeMode.value='semantic';edgeMode.dispatchEvent(new Event('change'));cards.querySelector('.topic-edge').click()");
 assert.match(await js("cards.querySelector('[data-edge=semantic]').textContent"),/Cosine similarity/);
 assert(await js("cards.querySelectorAll('[data-edge=semantic] blockquote').length>=2"));
 await js("edgeMode.value='connectivity';edgeMode.dispatchEvent(new Event('change'))");
 assert.equal(await js("cards.querySelectorAll('[data-edge]').length"),0);
 console.log('Three-level topic discovery, drill-down, filtering and reclustering passed');
}finally{if(ws?.readyState===1){ws.send(JSON.stringify({id:9999,method:'Browser.close'}));await delay(250);ws.close()}browser?.kill();app?.kill();clearInterval(pulse);model.closeAllConnections();model.close();await db.end()}
});
