import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';

test('live reset confirms, retries, preserves configuration and pauses writes until resume',
  {skip:!process.env.TEST_DATABASE_URL},async t=>{
    const control=new pg.Client({connectionString:process.env.TEST_DATABASE_URL});
    await control.connect();
    const name='reset_test_'+randomUUID().replaceAll('-','');
    await control.query('CREATE DATABASE '+name);
    const url=new URL(process.env.TEST_DATABASE_URL);url.pathname='/'+name;
    const pool=new pg.Pool({connectionString:url.href});
    t.after(async()=>{await pool.end();await control.query('DROP DATABASE '+name);await control.end()});
    let unavailable=true;
    const deleted=[];
    const server=createServer((req,res)=>{
      if(req.method==='DELETE')deleted.push(req.url);
      res.writeHead(unavailable?503:204);res.end();
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(()=>new Promise(resolve=>server.close(resolve)));
    const origin='http://127.0.0.1:'+server.address().port;
    Object.assign(process.env,{HINDSIGHT_URL:origin,CORTEX_HINDSIGHT_BANK:'test-live',CORTEX_MINIO_ENDPOINT:origin,
      CORTEX_MINIO_ACCESS_KEY:'fixture',CORTEX_MINIO_SECRET_KEY:'fixture'});
    const {changeLiveIngest}=await import('../src/maintenance/live-ingest.mjs');
    await migrate(pool);
    await pool.query('CREATE TABLE passage_embeddings(passage bigint REFERENCES archive_passages ON DELETE CASCADE)');
    const chat="INSERT INTO chats(account,id,project,title) VALUES('a','chat','p','title')";
    await pool.query(chat);
    await pool.query("INSERT INTO workers(device) VALUES('worker')");
    await pool.query("INSERT INTO watched_folders(device,account,kind,folder,origin,enabled) VALUES('worker','a','files','notes','test',true)");
    await pool.query("INSERT INTO ingest_runs(name,release,status,corpus_hash,account) VALUES('ingest_saved','r','ready','h','a')");
    const id=randomUUID();
    await pool.query("INSERT INTO file_objects(id,bucket,version) VALUES($1,'cortex-files','v1')",[id]);
    const reset=()=>changeLiveIngest(pool,{action:'reset',confirm:'RESET LIVE'});
    await assert.rejects(changeLiveIngest(pool,{action:'reset'}),{code:400});
    assert.equal(deleted.length,0);
    await assert.rejects(reset());
    await assert.rejects(changeLiveIngest(pool,{action:'resume'}),{code:409});
    unavailable=false;
    assert.deepEqual(await reset(),{phase:'paused'});
    assert.ok(deleted.includes('/v1/default/banks/test-live-passages'));
    assert.ok(deleted.includes('/v1/default/banks/test-live'));
    assert.ok(deleted.some(path=>path.includes(id)&&path.includes('versionId=v1')));
    for(const table of ['chats','file_objects'])assert.equal((await pool.query('SELECT 1 FROM '+table)).rowCount,0);
    for(const table of ['workers','watched_folders','ingest_runs'])assert.equal((await pool.query('SELECT 1 FROM '+table)).rowCount,1);
    await assert.rejects(pool.query(chat),/paused/);
    await changeLiveIngest(pool,{action:'resume'});
    await pool.query(chat);
  });
