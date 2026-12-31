import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';
import {markdownRequest,matchNotes,syncMarkdown} from '../src/ingestion/markdown-source.mjs';

test('recursive manifests preserve identity across a folder rename and text edit',async t=>{
  const root=await mkdtemp(join(tmpdir(),'cortex-notes-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const dir=join(root,'Inbox','Project','Idea');
  await mkdir(dir,{recursive:true});
  await writeFile(join(dir,'proposal.MD'),'First draft');
  await writeFile(join(dir,'readmd'),'Ignored');
  await writeFile(join(dir,'metadata.md'),'idea: Reuse\nFolder context');
  const folders=[{id:'1',folder:'Inbox'}],scans=[],bodies=[];
  async function scan(){
    let pending=true;
    await syncMarkdown(root,folders,async(action,b)=>{
      if(action==='markdown-start')return {token:'test'};
      if(action==='markdown-body'){bodies.push(b.body);return {}}
      assert.equal(b.metadata.length,1);
      assert.equal(b.metadata[0].body,'idea: Reuse\nFolder context');
      assert.equal(b.files.length,1);
      if(pending){pending=false;return {needed:b.files.map(f=>f.hash)}}
      scans.push(b.files);return {};
    });
  }
  await scan();
  await rename(join(root,'Inbox','Project'),join(root,'Inbox','Renamed'));
  await writeFile(join(root,'Inbox','Renamed','Idea','proposal.MD'),'Second draft');
  await scan();
  assert.deepEqual(bodies,['First draft','Second draft']);
  const [[first],[moved]]=scans;
  const row={id:'original',folder_source:first};
  assert.equal(moved.path,'Renamed/Idea/proposal.MD');
  assert.equal(matchNotes([moved],[row]).matches.get(moved),row);
  await assert.rejects(syncMarkdown(root,[...folders,{id:'2',folder:'Unavailable'}],async action=>{
    assert.equal(action,'markdown-start');return {token:'test'};
  }),{code:'ENOENT'});
});

test('manual scan keeps readable siblings and protects prior records on an incomplete manifest',async t=>{
  const root=await mkdtemp(join(tmpdir(),'cortex-partial-notes-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const dir=join(root,'notes');await mkdir(dir);
  await writeFile(join(dir,'bad.md'),Buffer.from([255]));
  await writeFile(join(dir,'good.md'),'Valid research note');
  const outcomes=[];
  await syncMarkdown(root,[{id:'1',folder:'notes'}],async(action,b)=>{
    if(action==='markdown-start')return {token:'fixture'};
    assert.equal(b.partial,true);
    assert.deepEqual(b.files.map(f=>f.path),['good.md']);
    return {saved:1};
  },r=>outcomes.push(r));
  assert.deepEqual(outcomes.map(r=>[r.state,r.item]),[['failed','bad.md'],['imported','good.md']]);
  await writeFile(join(dir,'bad.md'),'Repaired');
  const retried=[];
  await syncMarkdown(root,[{id:'1',folder:'notes'}],async(action,b)=>{
    if(action==='markdown-start')return {token:'retry'};
    assert.equal(b.partial,true);
    assert.deepEqual(b.files.map(f=>f.path),['bad.md']);
    return {saved:1};
  },r=>retried.push(r.item),['bad.md']);
  assert.deepEqual(retried,['bad.md']);
});

test('file swaps, changed filesystem IDs, identical copies and missing files',()=>{
  const row=(id,path,key,hash)=>({id,folder_source:{folderId:'1',path,key,hash}});
  const a=row('a','a.md','one','a'),b=row('b','b.md','two','b');
  const swap=[{...a.folder_source,path:'b.md'},{...b.folder_source,path:'a.md'}];
  assert.deepEqual([...matchNotes(swap,[a,b]).matches.values()],[a,b]);
  const copied={...a.folder_source,folderId:'2',path:'new/a.md',key:'new'};
  assert.equal(matchNotes([copied],[a,b]).matches.get(copied),a);
  const duplicate={...copied,path:'another.md'};
  assert.equal(matchNotes([copied,duplicate],[a,b]).matches.size,0);
  assert.deepEqual([...matchNotes([],[a,b]).remaining],[a,b]);
});

test('moving a Markdown document changes its indexed project and preserves its passage', {skip:!process.env.TEST_DATABASE_URL}, async()=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  const db=await pool.connect();
  try{
    await migrate(pool);
    await db.query('BEGIN');
    const account=randomUUID(),device='test-worker';
    const {rows:[folder]}=await db.query("INSERT INTO watched_folders(device,account,kind,folder,enabled,origin) VALUES($1,$2,'markdown',$2,true,'Notebook') RETURNING id::text",[device,account]);
    const call=(action,b)=>markdownRequest(db,device,{account,...b},action);
    const {token}=await call('start',{});
    const body='A remembered idea',hash=createHash('sha256').update(body).digest('hex');
    const file={folderId:folder.id,key:'file-1',path:'Project/Idea/a.md',hash};
    const sync=files=>call('sync',{token,files});
    assert.deepEqual(await sync([file]),{needed:[hash]});
    await call('body',{token,hash,body});
    await sync([file]);
    const passages=async()=>(await db.query("SELECT record,passage,project,excerpt FROM hydrated_passages WHERE account=$1 AND kind='document'",[account])).rows;
    const [first]=await passages();
    assert.equal(first.project,'Project');
    const descriptor={folderId:folder.id,path:'metadata.md',body:'project: Override\nRoot context'};
    await call('sync',{token,files:[file],metadata:[descriptor,{...descriptor,path:'Project/metadata.md',body:'idea: Child'}]});
    assert.deepEqual(await passages(),[{...first,project:'Override'}]);
    const filed=(await db.query('SELECT folder_source FROM documents WHERE account=$1',[account])).rows[0].folder_source;
    assert.deepEqual(filed.filingHierarchy,['Override','Child']);
    assert.deepEqual(filed.metadata.map(d=>d.body),[descriptor.body,'idea: Child']);
    const findContext=async word=>(await db.query(`SELECT record,part,excerpt FROM hydrated_passages
      WHERE account=$1 AND current AND words @@ plainto_tsquery('simple',$2)`,[account,word])).rows;
    assert.deepEqual(await findContext('context'),[{record:first.record,part:'metadata.md',excerpt:descriptor.body}]);
    file.path='Next/Alternative/Notes/b.md';
    await sync([file]);await sync([file]);
    assert.deepEqual(await findContext('context'),[]);
    assert.deepEqual(await passages(),[{...first,project:'Next'}]);
    const source=async()=>(await db.query('SELECT folder_source FROM documents WHERE account=$1 AND id=$2',[account,first.record])).rows[0].folder_source;
    assert.deepEqual((await source()).hierarchy,['Next','Alternative','Notes']);
    await sync([]);
    assert.equal((await source()).present,false);
    assert.equal((await passages())[0].excerpt,body);
  }finally{await db.query('ROLLBACK');db.release();await pool.end()}
});
