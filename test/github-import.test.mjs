import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {zipSync} from 'fflate';
import pg from 'pg';
import {githubConnector,repoFiles,saveRepository} from '../src/ingestion/github.mjs';
import {migrate} from '../src/migrate.mjs';

const commit='a'.repeat(40),zip=zipSync({'root/README.md':Buffer.from('Project purpose'),'root/data.bin':Uint8Array.of(0,255)});
test('GitHub device authorization, repo discovery, pinned archive and disconnect',async t=>{
  t.mock.timers.enable({apis:['Date'],now:1000});
  let saved;
  const db={async query(sql,args){
    if(sql.startsWith('INSERT'))saved={account:args[0],credential:args[3],repositories:JSON.parse(args[4])};
    if(sql.startsWith('DELETE'))saved=null;
    return {rows:saved?[saved]:[],rowCount:saved?1:0};
  }};
  const json=data=>Response.json(data);
  const connector=githubConnector(db,'test-secret',async(url,options)=>{
    const u=new URL(url);
    if(u.pathname==='/login/device/code')return json({device_code:'private-code',user_code:'1234-5678',interval:5,expires_in:900});
    if(u.pathname==='/login/oauth/access_token')return json({access_token:'private-access-token'});
    if(u.hostname==='codeload.github.com'){
      assert.equal(options.headers,undefined);return new Response(zip);
    }
    assert.equal(options.headers.Authorization,'Bearer private-access-token');
    if(u.pathname==='/user')return json({login:'owner'});
    if(u.pathname==='/user/installations')return json({installations:[{id:5}]});
    if(u.pathname==='/user/installations/5/repositories')return json({repositories:[{id:7,full_name:'owner/repo',default_branch:'main',private:true}]});
    if(u.pathname==='/repositories/7')return json({id:7,full_name:'owner/repo',default_branch:'main'});
    if(u.pathname==='/repos/owner/repo/commits/main'||u.pathname==='/repos/owner/repo/commits/'+commit)return json({sha:commit});
    if(u.pathname.endsWith('/zipball/'+commit))return Response.redirect('https://codeload.github.com/owner/repo/zip/'+commit,302);
    throw Error('Unexpected URL '+u.pathname);
  });
  const flow=await connector.start('workspace','Iv12345678');
  assert.equal(flow.userCode,'1234-5678');
  assert.equal((await connector.poll('workspace',flow.id)).pending,true);
  t.mock.timers.tick(5100);
  assert.equal((await connector.poll('workspace',flow.id)).count,1);
  assert.notEqual(saved.credential,'private-access-token');
  await assert.rejects(connector.snapshot('workspace','9'),/Refresh GitHub/);
  const result=await connector.snapshot('workspace','7');
  assert.equal(result.commit,commit);assert.deepEqual(result.files,[{path:'README.md',text:'Project purpose'},{path:'data.bin'}]);
  const pinned=await connector.snapshot('workspace','7',false,commit);
  assert.equal(pinned.commit,commit);assert.equal(pinned.pinned,true);
  await assert.rejects(connector.snapshot('workspace','7',false,'main'),/full Git commit/);
  await connector.disconnect('workspace');await assert.rejects(connector.snapshot('workspace','7'),/Connect GitHub/);
});
test('server token connects, refreshes and imports without persisting the credential',async t=>{
  const original=process.env.CORTEX_GITHUB_TOKEN;
  process.env.CORTEX_GITHUB_TOKEN='fixture-pat';
  t.after(()=>{if(original===undefined)delete process.env.CORTEX_GITHUB_TOKEN;else process.env.CORTEX_GITHUB_TOKEN=original});
  let row;
  const db={async query(sql,args){
    assert.ok(!args.includes('fixture-pat'));
    if(sql.startsWith('INSERT'))row={client_id:'env-token',credential:'environment',repositories:JSON.parse(args[2]),login:args[1]};
    return {rows:row?[row]:[],rowCount:1};
  }};
  const github=githubConnector(db,null,async(url,{headers})=>{
    assert.equal(headers.Authorization,'Bearer fixture-pat');
    const path=new URL(url).pathname;
    if(path==='/user')return Response.json({login:'reader'});
    if(path==='/user/repos')return Response.json([{id:7,full_name:'owner/private',private:true,default_branch:'main'}]);
    if(path==='/repositories/7')return Response.json({id:7,full_name:'owner/private',default_branch:'main'});
    if(path==='/repos/owner/private/commits/main')return Response.json({sha:commit});
    assert.fail(path);
  });
  assert.equal((await github.connect('workspace')).count,1);
  assert.equal((await github.refresh('workspace')).count,1);
  assert.equal((await github.snapshot('workspace','7',true)).commit,commit);
});
test('unsafe archive path is rejected',()=>{
  assert.throws(()=>repoFiles(zipSync({'root/../wrong':Uint8Array.of(1)})),/Invalid path/);
});
test('repository replay retains one document per path and updates its citation',{skip:!process.env.TEST_DATABASE_URL},async()=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL}),account=randomUUID();
  try{
    await migrate(pool);
    const snapshot={name:'owner/repo',commit,files:repoFiles(zip)};
    assert.equal((await saveRepository(pool,account,'7',snapshot)).files,2);
    const replay=await saveRepository(pool,account,'7',snapshot);
    assert.equal(replay.files,0);
    assert.deepEqual(replay.outcomes.map(r=>r.state),['unchanged','unchanged']);
    let checks=0;
    const partial=await saveRepository(pool,account,'7',snapshot,null,()=>++checks===2);
    assert.equal(partial.outcomes.length,1);
    assert.equal((await pool.query("SELECT * FROM documents WHERE account=$1 AND folder_source->>'present'='true'",[account])).rowCount,2);
    const repair=await saveRepository(pool,account,'7',{...snapshot,commit:'c'.repeat(40)},['data.bin']);
    assert.deepEqual(repair.outcomes.map(r=>r.item),['data.bin']);
    assert.equal(repair.files,0);
    const kept=(await pool.query("SELECT folder_source FROM documents WHERE account=$1 AND title='README.md'",[account])).rows[0];
    assert.equal(kept.folder_source.commit,commit);assert.equal(kept.folder_source.present,true);
    assert.equal((await saveRepository(pool,account,'7',{...snapshot,commit:'b'.repeat(40),files:[{path:'README.md',text:'Updated'}]})).files,1);
    const rows=(await pool.query('SELECT title,url,pages,folder_source FROM documents WHERE account=$1 ORDER BY title',[account])).rows;
    const readme=rows.find(r=>r.title==='README.md');
    assert.equal(rows.length,2);assert.equal(readme.pages[0],'Updated');
    assert.ok(readme.url.endsWith('/'+'b'.repeat(40)+'/README.md'));
    assert.equal(rows.find(r=>r.title==='data.bin').folder_source.present,false);
    assert.equal((await saveRepository(pool,account,'7',snapshot,['data.bin'])).files,1);
    const historical={...snapshot,pinned:true};
    assert.equal((await saveRepository(pool,account,'7',historical)).files,2);
    assert.equal((await saveRepository(pool,account,'7',historical)).files,0);
    await saveRepository(pool,account,'7',{...snapshot,files:[]});
    const archived=await pool.query("SELECT title FROM documents WHERE account=$1 AND folder_source ? 'pinned' AND folder_source->>'present'='true'",[account]);
    assert.equal(archived.rowCount,2);
  }finally{await pool.end()}
});
