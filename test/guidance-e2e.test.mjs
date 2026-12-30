import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {stringify} from 'yaml';
import pg from 'pg';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {readConfig} from '../src/config.mjs';
import {saveDocument} from '../src/ingestion/knowledge.mjs';
import {migrate} from '../src/migrate.mjs';

// A dedicated empty database is required. All source and owner edits are test data.
test('progressive guidance through stdio MCP, HTTP and PostgreSQL',{skip:!process.env.GUIDANCE_TEST_DATABASE_URL,timeout:600000},async t=>{
  const db=new pg.Pool({connectionString:process.env.GUIDANCE_TEST_DATABASE_URL});
  t.after(()=>db.end());
  assert.equal((await db.query("SELECT to_regclass('guidance_revisions') name")).rows[0].name,null,'Use a fresh test database');
  await migrate(db);
  const fixtures=JSON.parse(await readFile(new URL('../src/guidance/guidance-sources.json',import.meta.url)));
  const config=readConfig(),account='guidance-test',project='Workbench',model=process.env.GUIDANCE_TEST_MODEL;
  config.accounts={[account]:{pabloStandards:true,projectAccess:{[project]:['Researcher','Quorum']}}};
  config.settings={};delete config.workerGrants;
  for(const [scope,key] of [['Researcher','researcher'],['Quorum','workflow'],['Private','legacy']]){
    const r=fixtures[key];
    await db.query('INSERT INTO chats(account,id,project,title,choice) VALUES($1,$2,$3,$3,\'include\')',[account,key,scope]);
    await db.query("INSERT INTO turns(account,id,turn,role,body) VALUES($1,$2,$3,'user',$4)",[account,key,String(r.line),r.quote]);
  }
  if(model){
    config.localRuntime.repository=config.routes.local.model;
    config.routes.local.model=model;
    await db.query('INSERT INTO llm_gpu_control(gpu_uuid,desired_enabled) VALUES($1,true)',[config.gpu]);
    await db.query("INSERT INTO llm_gpu_leases(gpu_uuid,generation,holder,expires_at) VALUES($1,0,$2,now()+interval '15 minutes')",[config.gpu,randomUUID()]);
    await db.query("INSERT INTO llm_gpu_observation(gpu_uuid,generation,status,model,revision,owned_mib,other_mib,active) VALUES($1,0,'Ready',$2,'test',1,0,0)",[config.gpu,model]);
    const pulse=setInterval(()=>db.query('UPDATE llm_gpu_observation SET seen=now()').catch(()=>{}),2000);
    t.after(()=>clearInterval(pulse));
  }
  const dir=await mkdtemp(join(tmpdir(),'cortex-guidance-')),path=join(dir,'config.yaml');
  t.after(()=>rm(dir,{recursive:true,force:true}));await writeFile(path,stringify(config));
  const port=process.env.GUIDANCE_TEST_PORT??'55741',url='http://127.0.0.1:'+port,token=randomUUID();
  const env={...process.env,CORTEX_CONFIG:path,CORTEX_URL:url,CORTEX_TOKEN:token,CORTEX_PROJECT:project,CORTEX_ACCOUNT:account,
    ADMIN_TOKEN:token,WORKERS:'{}',HOST:'127.0.0.1',PORT:port,DATABASE_URL:process.env.GUIDANCE_TEST_DATABASE_URL,
    CORTEX_LEASED_CHAT_URL:model?'http://127.0.0.1:11434/v1/chat/completions':'',CORTEX_OPEN_UI_ORIGIN:url};
  const server=spawn(process.execPath,['src/server.mjs'],{env,windowsHide:true,stdio:['ignore','ignore','pipe']});
  let errors='';server.stderr.on('data',b=>errors+=b);t.after(()=>server.kill());
  for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error(errors);if(await fetch(url+'/guidance').then(r=>r.ok,()=>false))break;await wait(100)}
  const connect=async (profile,override={})=>{
    const client=new Client({name:'guidance-'+profile,version:'1'});
    await client.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env:{...env,CORTEX_MCP_PROFILE:profile,...override},stderr:'ignore'}));
    t.after(()=>client.close());return client;
  };
  const user=await connect('project'),owner=await connect('admin');
  const call=async(client,name,args)=>{
    const r=await client.callTool({name,arguments:args},undefined,{timeout:100000});
    assert(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text);
  };
  await t.test('NURESA discovers an unassigned paper through MCP',async()=>{
    const account='personal-discovery';
    const paper={id:'paper-host',url:null,links:[],pages:['A stable host delegates panel rendering to independent extensions. Each extension declares its own display schema.']};
    await saveDocument(db,{account,title:'Extensible display systems',kind:'pdf'},paper);
    await saveDocument(db,{account:'other-owner',title:'Private study',kind:'pdf'},{...paper,id:'foreign-paper'});
    const nuresa=await connect('project',{CORTEX_PROJECT:'NURESA',CORTEX_ACCOUNT:account});
    const ask=(client,task,extra={})=>call(client,'memory_query',{task,...extra});
    const task='How should independent modules supply their own display panels?';
    const result=await ask(nuresa,task);
    assert.equal(result.hits[0]?.record,paper.id);
    assert.equal(result.hits[0].project,'Unassigned');
    assert(!result.hits.some(h=>h.record==='foreign-paper'));
    const hit=result.hits[0];
    const reopened=await call(nuresa,'get_guidance_passage',{source_project:hit.project,passage:hit.passage});
    assert(reopened.excerpt.includes('delegates panel rendering'));
    assert.equal((await call(nuresa,'memory_get_passage',{passage:hit.passage})).excerpt,reopened.excerpt);
    assert(!(await ask(nuresa,'Calibrate thermocouple drift')).hits.length);
    assert(!(await ask(nuresa,task,{project_filter:'NURESA'})).hits.length);
    const personal=await connect('project',{CORTEX_ACCOUNT:account,CORTEX_PROJECT:''});
    assert.equal((await ask(personal,task)).hits[0]?.record,paper.id);
    const guided=await call(nuresa,'get_guidance',{project_brief:'NURESA renders its experiments in one interface.',task});
    assert(guided.coverage.passages.some(p=>p.record===paper.id));
    t.diagnostic('NURESA retrieved '+hit.record+' from '+hit.project+' and reopened: '+reopened.excerpt);
  });
  const names=(await user.listTools()).tools;
  assert(names.find(t=>t.name==='get_guidance').inputSchema.required.includes('project_brief'));
  assert(!names.some(t=>t.name==='memory_guidance_standards'));
  const base='A lab tool records measurements.';
  const screen=base+' Operators review each result in a dashboard.';
  const modular=screen+' Each instrument adapter contributes its own measurements to the same workflow.';
  const detail=modular+' Operators inspect stage evidence in readable form and can copy raw JSON.';
  for(const [label,project_brief,task,unknowns,expected] of [
    ['storage',base,'Implement the recorder.',[],['concise']],
    ['tentative plans',base,'Implement the recorder.',['Will we deploy a web dashboard with plugins later?'],['concise']],
    ['operator screen',screen,'Design the review screen.',[],['concise','ui']],
    ['independent instruments',modular,'Design the review screen.',[],['concise','shell','ui']],
    ['evidence inspection',detail,'Design the review screen.',[],['concise','shell','ui','readable']],
    ['release tooling',base+' The recorder and scheduler are two systemd services.','Implement the deployment scripts.',[],['concise','deployment']],
    ['back to storage',base,'Implement the recorder.',[],['concise']]
  ]){
    await t.test(label,async()=>{
      const r=await call(user,'get_guidance',{project_brief,task,unknowns});
      const rules=[...r.instructions,...r.recommendations],ids=rules.map(x=>x.id).sort();
      t.diagnostic(JSON.stringify({label,ids,questions:r.open_questions,route:r.inference.route}));
      assert.deepEqual(ids,[...expected].sort());
      if(model)assert.equal(r.inference.route,'local');
      for(const a of r.advice)assert(r.coverage.passages.some(p=>p.id===a.passages[0]&&p.excerpt.includes(a.related_excerpt)));
      if(expected.includes('deployment')){
        const rule=r.instructions.find(x=>x.id==='deployment');
        for(const part of ['Never connect directly','pushing to Git','build the app','register its Docker images','up and down scripts','one top-level systemd unit'])assert(rule.text.includes(part));
      }
    });
  }
  const cases=[
    ['Backend service for processing measurements.','Implement storage.',[],['ui','shell']],
    ['A fixed-purpose dashboard for reviewing runs.','Build the main screen.',['ui'],['shell','readable']],
    ['A dashboard where independent adapters supply different measurements for the same workflow.','Design shared navigation and display run outcomes.',['ui','shell'],['readable']],
    ['Same dashboard and shared workflow, with plugins supplying stage evidence and raw JSON.','Show run outcomes and let the researcher inspect evidence.',['ui','shell','readable'],[]],
    ['A headless plugin runner for the same workflow; no UI.','Export run outcomes to disk.',[],['ui','shell','readable']],
    ['A web client to browse loops and inspect results at every step.','Design the interaction for a single-purpose review workflow.',['ui'],['shell','readable']]
  ];
  let extra;
  for(const [project_brief,task,included,excluded] of cases){
    const started=performance.now(),input={project_brief,task};
    if(included.includes('readable'))Object.assign(input,{constraints:['Keep the original JSON available.'],references:[{locator:'researcher'}],unknowns:['Do plugins need custom controls?']});
    const result=await call(user,'get_guidance',input),ids=result.recommendations.map(x=>x.id);
    assert(result.instructions.some(r=>r.id==='concise'));
    for(const id of included)assert(ids.includes(id),id+' missing: '+JSON.stringify(result));
    for(const id of excluded)assert(!ids.includes(id),'spurious '+id);
    for(const a of result.advice){
      assert(ids.includes(a.rule));assert(result.coverage.passages.find(p=>p.id===a.passages[0])?.excerpt.includes(a.related_excerpt));
    }
    assert(!result.coverage.passages.some(p=>p.project==='Private'));
    if(model)assert.equal(result.inference.route,'local',JSON.stringify(result.inference));
    if(included.includes('readable')){extra=result;assert(result.coverage.passages.some(p=>p.project==='Researcher'));assert(!result.coverage.unresolved.length)}
    t.diagnostic(JSON.stringify({brief:project_brief,rules:result.instructions.map(r=>r.id),recommendations:ids,related:result.advice.map(a=>a.passages),ms:Math.round(performance.now()-started),route:result.inference.route??result.inference.reason}));
  }
  assert(extra.recommendations.find(r=>r.id==='shell').sources.some(s=>s.thread===fixtures.workflow.thread));
  const seen=extra.coverage.passages.find(p=>p.project==='Researcher');
  assert.equal((await call(user,'get_guidance_passage',{source_project:seen.project,passage:seen.id})).excerpt,seen.excerpt);
  assert((await user.callTool({name:'get_guidance_passage',arguments:{source_project:'Private',passage:seen.id}})).isError);
  if(model && process.env.GUIDANCE_COMPARE_NOTES==='1'){
    const notes=(await readFile(new URL('../docs/ui-guidelines.md',import.meta.url),'utf8')).split('\n')
      .filter(s=>s.includes('One primary purpose')||s.includes('one primary purpose')||/^-( The UI shell owns| Connector\/domain)/.test(s)).join('\n');
    const heldout=[
      {project_brief:'A web workbench for instrument operators. Each instrument module reports its own measurements, but all follow one review sequence.',task:'Sketch component responsibilities and the first screen.'},
      {project_brief:'A command-line importer for one fixed CSV layout. It runs headless.',task:'Sketch the implementation and its operator output.'}
    ];
    for(const request of heldout){
      const result=await call(user,'get_guidance',request);
      assert.equal(result.recommendations.some(r=>r.id==='shell'),request===heldout[0]);
      for(const [source,context] of [['note','Keep code concise.\n'+notes],['Cortex',JSON.stringify([...result.instructions,...result.recommendations].map(r=>r.text))]]){
        const prompt='Act as the implementation agent. Give your concrete design for the task in at most three short sentences. Use relevant guidance.\n'+JSON.stringify({request,context});
        const response=await fetch('http://127.0.0.1:11434/api/generate',{method:'POST',body:JSON.stringify({model,prompt,stream:false,options:{temperature:0,num_predict:150}}),signal:AbortSignal.timeout(90000)});
        assert(response.ok);t.diagnostic(JSON.stringify({task:request.task,source,design:(await response.json()).response}));
      }
    }
  }
  const browser=async(path,body)=>fetch(url+'/api/'+path,{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify({account,project,...body})});
  const revised={action:'revise',id:'concise',revision:0,entry:{text:'Keep code concise and readable.',strength:'instruction',requires:[],project:null,status:'approved',sources:['concise']}};
  assert.equal((await browser('guidance-standards',revised)).status,200);
  assert.equal((await browser('guidance-standards',revised)).status,409);
  const brief={project_brief:'Headless backend service',task:'Implement storage.'};
  const a=await call(owner,'get_guidance',brief),b=await (await browser('evidence/guidance',brief)).json();
  assert.deepEqual(a.instructions,b.instructions);assert.equal(a.instructions[0].text,revised.entry.text);
  const dependency='passage:'+extra.coverage.passages.find(p=>p.project==='Researcher').id;
  const dependent={...revised,id:'local-review',entry:{...revised.entry,text:'Show each recorded outcome.',project,sources:[dependency]}};
  assert.equal((await browser('guidance-standards',dependent)).status,200);
  assert((await call(user,'get_guidance',brief)).instructions.some(r=>r.id==='local-review'));
  await db.query("UPDATE chats SET choice='skip' WHERE account=$1 AND id='researcher'",[account]);
  const after=await call(user,'get_guidance',{...brief,references:[{locator:'researcher'}]});
  assert.equal(after.coverage.unresolved[0].locator,'researcher');
  assert(!after.instructions.some(r=>r.id==='local-review'));
  assert((await user.callTool({name:'get_guidance_passage',arguments:{source_project:seen.project,passage:seen.id}})).isError);
  if(process.env.CORTEX_PLAYWRIGHT_MODULE){
    const {chromium}=await import(process.env.CORTEX_PLAYWRIGHT_MODULE),browser=await chromium.launch({headless:true});
    try{
      const page=await browser.newPage();await page.goto(url+'/guidance');
      await page.locator('#account').fill(account);await page.locator('#project').fill(project);
      await page.locator('#brief').fill(brief.project_brief);await page.locator('#task').fill(brief.task);
      await page.getByRole('button',{name:'Get guidance'}).click();
      await page.getByText(revised.entry.text,{exact:true}).waitFor({timeout:100000});
      await page.getByText('Review and edit standards',{exact:true}).click();
      await page.getByRole('button',{name:'Load standards'}).click();
      await page.locator('#choices').selectOption('concise');
      assert.equal(await page.locator('#wording').inputValue(),revised.entry.text);
      await page.locator('#wording').fill('Write concise, readable code.');
      await page.getByRole('button',{name:'Save revision'}).click();
      await page.getByText('Revision saved.',{exact:true}).waitFor();
    }finally{await browser.close()}
  }
  // Measure the reusable read path separately with inference unavailable.
  await db.query("DELETE FROM llm_gpu_leases WHERE gpu_uuid=$1",[config.gpu]);
  const timings=[];
  for(let n=0;n<12;n++){
    const started=performance.now(),r=await call(user,'get_guidance',brief);
    assert.equal(r.instructions[0].text,process.env.CORTEX_PLAYWRIGHT_MODULE?'Write concise, readable code.':revised.entry.text);assert(!r.inference.route);
    timings.push(Math.round(performance.now()-started));
  }
  timings.sort((a,b)=>a-b);
  t.diagnostic(JSON.stringify({degradedModeReads:timings.length,p50ms:timings[5],p95ms:timings[11]}));
});
