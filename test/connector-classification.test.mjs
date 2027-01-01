import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {migrate} from '../src/migrate.mjs';
import {noteDeclaration,backfillNoteDeclarations} from '../src/ingestion/note-declaration.mjs';
import {saveDocument} from '../src/ingestion/knowledge.mjs';
import {saveFolder} from '../src/ingestion/watched-folders.mjs';
import {saveRepository} from '../src/ingestion/github.mjs';
import {createContentCatalog,filterKinds,defaultContentTypes} from '../src/ingestion/content-catalog.mjs';
import {experimentPresentation} from '../src/ingestion/experiment-presentation.mjs';

test('an external owner adds a type, filter and structured detail through the public catalog contract',()=>{
  const owner={types:[{id:'trial',label:'Trial reports',groups:['results'],defaultLabel:'Trial'}],
    presenters:{'trials':(_source,p)=>({facts:[{label:'Observed',value:String(p.n)}],samples:[],totalSamples:0})}};
  const ext=createContentCatalog([owner],[{id:'results',label:'Results'}]);
  assert.deepEqual(ext.kinds.map(t=>t.id),['results','trial']);
  assert.deepEqual(ext.filterKinds('results'),['trial']);assert.deepEqual(ext.filterKinds('trial'),['trial']);
  assert.deepEqual(ext.presentStructured('trials',{n:0}).facts,[{label:'Observed',value:'0'}]);
  assert.deepEqual(ext.defaultContentTypes,[{id:'trial',label:'Trial'}]);
  assert.throws(()=>createContentCatalog([owner,owner],[{id:'results',label:'Results'}]),/Duplicate/);
  assert.deepEqual(new Set(filterKinds('results')),new Set(['result','measurement','run']));
  assert.deepEqual(defaultContentTypes.map(t=>t.id),['result','description','summary','note']);
});

test('authored evidence accepts standard headers and keeps unresolved references unresolved',()=>{
  const note=noteDeclaration('\uFEFF---\r\ncontent_type: result\r\nproject: B\r\nreferences:\r\n  - {run_id: "00017", role: baseline, repository: org/repo, commit: abcdef1}\r\n---\r\nBody');
  assert.deepEqual(note.references,[{type:'mlflow_run',run_id:'00017',role:'baseline'},{type:'git_revision',repository:'org/repo',commit:'abcdef1'}]);
  assert.equal(note.project,'B');
  const link='https://mlflow.test/team/#/experiments/7/runs/abc';
  assert.deepEqual(noteDeclaration('---\nreferences: [{type: mlflow_run, url: "'+link+'"}]\n---').references,[{type:'mlflow_run',run_id:'abc',tracking_instance:'https://mlflow.test/team',experiment_id:'7',url:link}]);
  assert.ok(noteDeclaration('---\nreferences: [{run_id: wrong, url: "'+link+'"}]\n---').diagnostic);
  for(const body of ['content_type: result\ncontent_type: note','x: &result summary\ncontent_type: *result','references: [{url: "https://user:pass@example.org/r"}]','project: 12','content_type: [code]']){
    assert.ok(noteDeclaration('---\n'+body+'\n---\nsource').diagnostic);
  }
  assert.deepEqual(noteDeclaration('Text\n---\ncontent_type: result\n---'),{});
});
test('MLflow exposes zero, failed run and native precision; sample counts include truncated observations',()=>{
  const run=experimentPresentation('mlflow-runs',{status:'FAILED',metrics:{error:0},params:{bias:false}});
  assert.deepEqual(run.facts,[{label:'Status',value:'FAILED'},{label:'Metric · error',value:'0'},{label:'Parameter · bias',value:'false'}]);
  const r=experimentPresentation('mlflow-metrics',{samples:Array.from({length:102},(_,i)=>[0,i,i/10]),unit:'ms'});
  assert.equal(r.totalSamples,102);assert.equal(r.samples.length,100);
  assert.deepEqual(r.samples[0],{step:'2',value:'0.2',time:'1970-01-01T00:00:00.000Z'});
  assert.deepEqual(r.facts,[{label:'Unit',value:'ms'}]);
});
test('GitHub, watched notes and historical MLflow versions retain distinct evidence types and scope',
  {skip:!process.env.TEST_DATABASE_URL},async t=>{
    const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
    await migrate(pool);
    const db=await pool.connect();t.after(async()=>{db.release();await pool.end()});
    const account=randomUUID(),device=randomUUID(),devices={[device]:{accounts:[account]}};
    const documents=async()=>new Map((await pool.query('SELECT * FROM classified_documents WHERE account=$1',[account])).rows.map(r=>[r.title,r]));
    const folder=(await saveFolder(pool,devices,{device,account,folder:'notes',enabled:true,kind:'markdown',default_content_type:'result'})).id;
    const file=async(id,body,metadata=[],project='A')=>{
      await saveDocument(db,{account,title:id+'.md',kind:'markdown'},{id,url:null,pages:[body],links:[]});
      await db.query('UPDATE documents SET folder_source=$3 WHERE account=$1 AND id=$2',[account,id,{folderId:folder,device,path:id+'.md',project,metadata,present:true}]);
    };
    await file('plain','raw');
    await file('legacy','---\ncontent_type: description\n---\nlegacy');
    await db.query('DELETE FROM document_note_declarations WHERE account=$1 AND id=$2',[account,'legacy']);
    await backfillNoteDeclarations(db);await backfillNoteDeclarations(db);
    await file('explicit','---\ncontent_type: summary\nproject: B\n---\ntext');
    await file('nested','finding',[{path:'metadata.md',body:'content_type: result'},{path:'sub/metadata.md',body:'---\ncontent_type: description\n---\nDetails'}]);
    let docs=await documents();
    assert.deepEqual(['plain','legacy','explicit','nested'].map(id=>docs.get(id+'.md').content_type),['result','description','summary','description']);
    assert.equal(docs.get('explicit.md').source_project,'A');assert.equal(docs.get('explicit.md').project,'B');
    const request={account,id:folder,default_content_type:'note'};
    assert.deepEqual(await saveFolder(pool,devices,{...request,action:'preview-default'}),{affected:1,previous_content_type:'result'});
    await saveFolder(pool,devices,{...request,action:'set-default'});
    await assert.rejects(saveFolder(pool,devices,{...request,default_content_type:'summary',action:'set-default',previous_content_type:'result'}),{code:409});
    docs=await documents();assert.equal(docs.get('plain.md').content_type,'note');
    await file('explicit','without a header');docs=await documents();assert.equal(docs.get('explicit.md').content_type,'note');
    await saveRepository(pool,account,'repo-1',{name:'org/code',commit:'b'.repeat(40),files:[
      {path:'docs/demo.py',text:'print(1)'},{path:'src/README.MD',text:'help'},{path:'config.JSON',text:'{}'},
      {path:'raw.py'},{path:'run.md',text:'---\ncontent_type: result\n---\nobserved'}
    ]});
    docs=await documents();
    assert.deepEqual(['docs/demo.py','src/README.MD','config.JSON','raw.py','run.md'].map(path=>docs.get(path).content_type),
      ['code','documentation','configuration','unclassified','result']);
    assert.equal(docs.get('raw.py').coverage,'metadata');
    assert.equal(docs.get('raw.py').content_type,'unclassified');
    const refs=docs.get('docs/demo.py').references_json;assert.equal(refs[0].repository,'org/code');assert.equal(refs[0].commit,'b'.repeat(40));
    await assert.rejects(saveFolder(pool,{},{account,id:folder,default_content_type:'summary',action:'set-default'}),{code:404});
    await file('malformed','---\ncontent_type: result\ncontent_type: description\n---\noriginal preserved');
    const broken=(await documents()).get('malformed.md');
    assert.ok(broken.diagnostic);assert.equal(broken.content_type,'note');
    await saveRepository(pool,account,'repo-1',{name:'org/code',commit:'c'.repeat(40),files:[{path:'docs/demo.py',text:''}]});
    docs=await documents();assert.equal(docs.has('raw.py'),false);
    assert.equal((await db.query("SELECT pages->>0 AS body FROM documents WHERE account=$1 AND title='docs/demo.py'",[account])).rows[0].body,'');
    await db.query('BEGIN');
    try{
      await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project','A',true)",[account]);
      for(const [source,id,payload] of [['mlflow-runs','run-1',{status:'FAILED',kind:'run'}],['mlflow-metrics','history',{kind:'metric',run:'run-1'}]]){
        await db.query("INSERT INTO source_records(account,project,source,native_id) VALUES($1,'A',$2,$3)",[account,source,id]);
        await db.query("WITH v AS (INSERT INTO source_versions(account,project,source,native_id,content_hash,payload) VALUES($1,'A',$2,$3,'v',$4) RETURNING version) UPDATE source_records SET current_version=v.version FROM v WHERE account=$1 AND project='A' AND source=$2 AND native_id=$3",[account,source,id,{...payload,tracking_instance:'fixture',experiment:'7'}]);
      }
      const rows=(await db.query('SELECT * FROM classified_source_records WHERE account=$1 ORDER BY source',[account])).rows;
      assert.deepEqual(rows.map(r=>r.content_type),['measurement','run']);
      for(const row of rows)assert.deepEqual(row.references_json,[{type:'mlflow_run',run_id:'run-1',tracking_instance:'fixture',experiment_id:'7'}]);
      await db.query("UPDATE source_records SET visible=false WHERE account=$1 AND project='A' AND source='mlflow-runs'",[account]);
      assert.equal((await db.query('SELECT * FROM classified_source_records WHERE account=$1',[account])).rowCount,1);
    }finally{await db.query('ROLLBACK')}
  });
