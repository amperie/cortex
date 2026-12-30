import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';
const dbTest=(name,run)=>test(name,{skip:!process.env.TEST_DATABASE_URL},async()=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  try{await migrate(pool);await run(pool)}finally{await pool.end()}
});
dbTest('source dates retain UTC boundaries and reject impossible or timezone-ambiguous dates',async db=>{
  const values=['2025-03','2025-03-09','2025-03-09T03:15:00-07:00','2025-02-30','2025-03-09T03:15:00',''];
  const {rows}=await db.query('SELECT cortex_source_time(x) AS t FROM unnest($1::text[]) x',[values]);
  assert.deepEqual(rows.map(r=>r.t?.toISOString()??null),['2025-03-01T00:00:00.000Z','2025-03-09T00:00:00.000Z','2025-03-09T10:15:00.000Z',null,null,null]);
});
dbTest('migrations replay without changing timestamps or duplicating history',async db=>{
  await migrate(db);
  assert.equal((await db.query("SELECT count(*) FROM cortex_schema_migrations WHERE name='0050_source_time.sql'")).rows[0].count,'1');
});
import {randomUUID} from 'node:crypto';
import {evidenceRequest} from '../src/search/evidence.mjs';
import {importDocument} from '../src/ingestion/document-import.mjs';
import {codex} from '../src/ingestion/sources.mjs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('Codex reads native log timestamps on both legacy and completed messages',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'cortex-time-log-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'rollout-fixture.jsonl'),timestamp='2025-02-18T12:00:00Z';
  const meta={type:'session_meta',payload:{id:'fixture'}},events=[
    {type:'event_msg',payload:{type:'user_message',message:'legacy'},timestamp},
    {type:'event_msg',payload:{type:'item_completed',item:{id:'message',type:'UserMessage',content:[{type:'text',text:'completed'}]}},timestamp}];
  for(const event of events){
    await writeFile(path,[meta,event].map(x=>JSON.stringify(x)).join('\n'));
    assert.equal((await codex(path)).turns[0].at,'2025-02-18T12:00:00.000Z');
  }
});
dbTest('reverse-order ingestion, partial dates, pagination, historical fixes and frozen selections',async db=>{
  const account=randomUUID(),project='Unassigned';
  const call=(op,body)=>evidenceRequest(db,op,{account,project,...body});
  const timeline=body=>call('passages',{strategy:'timeline',...body});
  const later=await importDocument(db,{account,kind:'website',title:'Discussion',url:'https://example.org/discussion',text:'Transfer decision after the experiment.',content_date:'2025-04-10',date_basis:'publication'});
  await db.query("INSERT INTO source_records(account,project,source,native_id) VALUES($1,$2,'mlflow-runs','transfer')",[account,project]);
  const {rows:[v]}=await db.query("INSERT INTO source_versions(account,project,source,native_id,content_hash,payload) VALUES($1,$2,'mlflow-runs','transfer','v1',$3) RETURNING version",[account,project,{kind:'run',start:Date.parse('2025-03-21T12:00Z'),title:'transfer run'}]);
  await db.query("UPDATE source_records SET current_version=$3 WHERE account=$1 AND project=$2",[account,project,v.version]);
  await db.query("INSERT INTO source_changes(account,project,version) VALUES($1,$2,$3)",[account,project,v.version]);
  await importDocument(db,{account,kind:'website',title:'Paper',url:'https://example.org/paper',text:'Transfer design paper.',content_date:'2025-02',date_basis:'publication'});
  const list=await timeline({});
  assert.deepEqual(list.hits.map(r=>r.time_basis),['publication','run_start','publication']);
  assert.equal(list.hits[0].time_precision,'month');
  assert.equal((await timeline({eventFrom:'2025-02-15T00:00:00Z',eventBefore:'2025-03-01T00:00:00Z'})).hits.length,1);
  assert.deepEqual((await timeline({knownBy:'2025-05-01T00:00:00Z'})).hits,[]);
  const first=await timeline({order:'newest',limit:1});assert.equal(first.hits[0].record,later.id);
  assert.equal((await timeline({order:'newest',limit:1,cursor:first.next})).hits[0].version,v.version);
  const {selection}=await call('select',{versions:[v.version]});assert.equal((await timeline({selection})).hits[0].version,v.version);
  const scope={query:'transfer',strategy:'full_text',eventBefore:'2025-03-01T00:00:00Z'};
  assert.equal((await call('passages',scope)).hits.length,1);
  const before=(await db.query('SELECT clock_timestamp() AS t')).rows[0].t.toISOString();
  await new Promise(r=>setTimeout(r,12));
  await importDocument(db,{account,kind:'website',title:'Discussion',url:'https://example.org/discussion',text:'Revised and corrected later.',content_date:'2025-06-03',date_basis:'paper_revision'});
  const old=(await timeline({knownBy:before})).hits.find(r=>r.record===later.id);
  assert.match(old.excerpt,/Transfer decision/);
  assert.equal(old.event_time.toISOString().slice(0,10),'2025-04-10');
  await assert.rejects(timeline({eventFrom:'2025-03-01T00:00:00Z',eventBefore:'2025-02-01T00:00:00Z'}),{code:400});
});
import {syncMarkdown,markdownRequest} from '../src/ingestion/markdown-source.mjs';
import {mkdir,rename,stat,utimes} from 'node:fs/promises';
dbTest('watcher uses file creation rather than mtime and preserves it across rename, edit, and rescan',async db=>{
  const account=randomUUID(),root=await mkdtemp(join(tmpdir(),'cortex-time-folder-')),folder='inbox',device='clock-worker-'+account;
  try{
    await mkdir(join(root,folder));const path=join(root,folder,'old.md'),moved=join(root,folder,'new.md');
    const outside=join(root,'older.md');await writeFile(outside,'Arrived after monitoring began.');
    await writeFile(path,'First note');await utimes(path,new Date('2010-01-01'),new Date('2010-01-01'));
    const birth=(await stat(path,{bigint:true})).birthtime;
    const {rows:[f]}=await db.query("INSERT INTO watched_folders(device,account,kind,folder,enabled) VALUES($1,$2,'markdown',$3,true) RETURNING id::text,folder",[device,account,folder]);
    const scan=()=>syncMarkdown(root,[f],(op,args)=>markdownRequest(db,device,{...args,account},op.slice(9),f.id));
    const clock=async()=>(await db.query("SELECT event_time,time_basis FROM dated_passages WHERE account=$1 AND current AND kind='document'",[account])).rows[0];
    await scan();const first=await clock();
    if(birth.getTime()>0){assert.equal(first.time_basis,'folder_creation');assert.equal(+first.event_time,+birth)}
    assert.ok(+first.event_time>Date.parse('2010-01-02'));
    await rename(path,moved);await writeFile(moved,'Edited note');await scan();await scan();
    assert.deepEqual(await clock(),first);
    await rename(outside,join(root,folder,'arrived.md'));await scan();
    const {rows:[arrival]}=await db.query("SELECT event_time,time_basis FROM dated_passages WHERE account=$1 AND current AND excerpt='Arrived after monitoring began.'",[account]);
    assert.equal(arrival.time_basis,'first_seen');assert.ok(+arrival.event_time>=+first.event_time);
  }finally{await rm(root,{recursive:true,force:true})}
});
import {investigator} from '../src/investigation/investigation.mjs';
import {readConfig} from '../src/config.mjs';
dbTest('director can choose chronology and cite a source inside the requested interval',async db=>{
  const account=randomUUID(),project='Unassigned',models=readConfig();
  await importDocument(db,{account,kind:'website',title:'Observation',url:'https://example.org/observed',text:'Transfer was measured in April.',content_date:'2025-04-12',date_basis:'publication'});
  await importDocument(db,{account,kind:'website',title:'Outside interval',url:'https://example.org/other',text:'Transfer was measured later.',content_date:'2025-09-10',date_basis:'publication'});
  const config={...models.investigation,answerReview:{...models.investigation.answerReview,enabled:false}};
  const result=await investigator(db,{account,project,task:'When was transfer measured?',eventBefore:'2025-05-01T00:00:00Z'},{
    control:db,models,config,infer:async stage=>{
      if(stage==='understand')return {objective:'Order the observations',sufficient:'Dated source',clarification:''};
      if(stage==='answer')return {claims:[{text:'Transfer was measured in April.',kind:'observation',sources:['E1']}],gap:''};
      return {next:stage==='plan'?'act':'answer',purpose:'Check source dates',tool:'timeline',project,primary:'Transfer',secondary:'',metric:''};
    }});
  assert.equal(result.evidence[0].tool,'timeline');assert.equal(result.evidence[0].data.hits.length,1);
  assert.equal(result.evidence[0].data.hits[0].time_basis,'publication');assert.deepEqual(result.claims[0].sources,['E1']);
});
dbTest('archived Markdown front matter supplies an authored date; dates in ordinary text do not',async db=>{
  const d=async body=>(await db.query('SELECT value,basis FROM cortex_note_date($1)',[body])).rows;
  assert.deepEqual(await d('---\npublished: "2024-08"\n---\nBody'),[{value:'2024-08',basis:'publication'}]);
  assert.deepEqual(await d('---\nupdated: 2025-02-30\ndate: 2024\n---\nBody'),[{value:'2024',basis:'source_date'}]);
  assert.deepEqual(await d('---\ntitle: note\n---\npublished: 2024-01-20'),[]);
});
dbTest('metadata-only corrections keep the old event date visible at its original knowledge cutoff',async db=>{
  const account=randomUUID(),project='Unassigned';
  const doc={account,kind:'website',title:'Note',text:'Content did not change.',url:'https://example.org/fixed-date'};
  await importDocument(db,{...doc,content_date:'2024-01',date_basis:'publication'});
  await new Promise(r=>setTimeout(r,12));
  const before=(await db.query('SELECT now() AS t')).rows[0].t.toISOString();
  await new Promise(r=>setTimeout(r,12));
  await importDocument(db,{...doc,content_date:'2024-02-19',date_basis:'publication'});
  const read=async extra=>(await evidenceRequest(db,'passages',{account,project,strategy:'timeline',...extra})).hits[0];
  const current=await read({}),historical=await read({knownBy:before});
  assert.equal(current.passage,historical.passage);
  assert.equal(current.event_time.toISOString().slice(0,10),'2024-02-19');
  assert.equal(historical.event_time.toISOString().slice(0,10),'2024-01-01');
  assert.equal(historical.time_precision,'month');
});
