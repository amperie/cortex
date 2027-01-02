import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {enqueue,work} from '../src/search/topic-worker.mjs';
import {encodeItems} from '../src/search/topic-vectors.mjs';

test('restart, stale lease, replacement, retry isolation and persistent encoder cache',
  {skip:!process.env.TEST_DATABASE_URL},async()=>{
  const db=new pg.Client({connectionString:process.env.TEST_DATABASE_URL});
  await db.connect();
  try{
    await db.query('BEGIN');
    await db.query('CREATE TEMP TABLE topic_discoveries(scope_key text PRIMARY KEY)');
    await db.query('SET LOCAL search_path TO pg_temp');
    await db.query(await readFile(new URL('../src/migrations/0075_topic_jobs.sql',import.meta.url),'utf8'));
    await db.query("INSERT INTO topic_discoveries VALUES('scope')");
    const pending=async()=> (await db.query('SELECT remaining,failed FROM topic_jobs')).rows[0];
    await enqueue(db,'scope',{},Array.from({length:12},(_,i)=>String(i)));
    await work(db,async job=>{
      assert.equal(job.ids.length,10);
      await enqueue(db,'scope',{},['new','tail']);
      return 10;
    });
    assert.deepEqual((await pending()).remaining,['new','tail']);
    await db.query("UPDATE topic_jobs SET lease=gen_random_uuid(),due=now()-interval '1 min'");
    await work(db,async()=>{throw Object.assign(Error(),{code:409})});
    assert.deepEqual(await pending(),{remaining:['tail'],failed:1});
    await work(db,async job=>job.ids.length);
    assert.deepEqual((await pending()).remaining,[]);
    let calls=0;
    const run=async(model,workspace,text)=>encodeItems(db,workspace,model,[{text},{text}],async()=>{
      calls++;
      return {model,values:Array(384).fill(1)};
    });
    await run('one','a','first');await run('one','a','first');
    assert.equal(calls,1);
    await run('one','a','second');await run('two','a','first');await run('one','b','first');
    assert.equal(calls,4);
    await db.query('DELETE FROM topic_discoveries');
    assert.equal(await pending(),undefined);
  }finally{await db.query('ROLLBACK');await db.end()}
});
