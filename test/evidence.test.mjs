import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';
import {scopedTransaction,evidenceRequest,investigateNext} from '../src/search/evidence.mjs';
import {decisionFor} from '../src/shadow.mjs';
import {checkReplication} from '../src/ingestion/scientific-checks.mjs';

test('replication checks use exact control evidence and preserve missingness',()=>{
  const scope={metric:'accuracy',unit:'fraction',dataset:'protocol-A',split:'held-out'};
  const p={...scope,version:'1',minimum:0.8};
  const a={...scope,version:'2',execution:'a',donors:['D1'],questions:['Q1']};
  const b={...scope,version:'3',execution:'b',donors:['D2'],questions:['Q2'],value:0.9};
  assert.equal(checkReplication(p,a,b).status,'supported');
  assert.equal(checkReplication(p,a,{...b,donors:['D1']}).status,'contradicted');
  assert.equal(checkReplication(p,a,{...b,donors:null}).status,'unresolved');
  assert.equal(checkReplication(p,a,{...b,split:'training'}).status,'contradicted');
});

test('passage citations survive updates and disappear after erasure',{skip:!process.env.TEST_DATABASE_URL},async()=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL}),account=randomUUID(),project='fixture';
  try{
    await migrate(pool);
    await pool.query("INSERT INTO chats(account,id,title,project,choice) VALUES($1,'chat','test',$2,'include')",[account,project]);
    await pool.query("INSERT INTO turns(account,id,turn,role,body) VALUES($1,'chat','native','user',$2)",[account,'x'.repeat(1000)+'corrected split evidence']);
    const req=(op,b)=>evidenceRequest(pool,op,{account,project,...b});
    const {hits:[hit]}=await req('passages',{query:'split'});
    assert.equal(hit.first_char,1000);assert.equal(hit.excerpt,'corrected split evidence');
    await pool.query("UPDATE turns SET position=0 WHERE account=$1",[account]);
    await pool.query(`INSERT INTO turns(account,id,turn,role,body,position) VALUES
      ($1,'chat','reply','assistant','split result',1),
      ($1,'chat','followup','user','unrelated question',2)`,[account]);
    const {groups}=await req('passages',{query:'split',groupChats:true});
    assert.equal(groups.length,1);
    assert.deepEqual(groups[0].turns.map(t=>t.body),['x'.repeat(1000)+'corrected split evidence','split result']);
    assert.equal(groups[0].passages.length,3);
    assert.equal((await req('select',{passages:groups[0].passages})).count,3);
    await pool.query("UPDATE turns SET body='new revision' WHERE account=$1",[account]);
    const old=await req('passage',{passage:hit.passage});
    assert.equal(old.current,false);assert.equal(old.excerpt,hit.excerpt);
    assert.equal((await req('passages',{query:'split'})).hits.length,0);
    await pool.query("DELETE FROM turns WHERE account=$1",[account]);
    await assert.rejects(req('passage',{passage:hit.passage}),{code:404});
  }finally{await pool.end();}
});

test('shadow decisions require valid source spans and controlled skip reasons',()=>{
  const text='Git troubleshooting uncovered an invalid baseline.';
  assert.deepEqual(decisionFor({decision:'retain',reason:'negative_result',quote:'invalid baseline'},text),
    {decision:'retain',reason:'negative_result',start:33,end:49});
  assert.equal(decisionFor({decision:'retain',reason:'method',quote:'a missing citation'},text),null);
  assert.equal(decisionFor({decision:'skip',reason:'method',quote:''},text),null);
});

test('versioned result set spans pages, excludes two runs, computes scoped metrics and enforces withdrawal',{skip:!process.env.TEST_DATABASE_URL},async()=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,max:1,connectionTimeoutMillis:2000});
  const ctx={account:randomUUID(),project:'test'};
  const request=(op,b={})=>evidenceRequest(pool,op,{...ctx,...b});
  try {
    await migrate(pool);
    await scopedTransaction(pool,ctx,async db=>{
      await db.query(`INSERT INTO source_records(account,project,source,native_id)
        SELECT $1,$2,'mlflow-runs',n::text FROM generate_series(1,125)n`,Object.values(ctx));
      await db.query(`WITH records AS (INSERT INTO source_versions(account,project,source,native_id,content_hash,payload)
        SELECT account,project,source,native_id,'v1',jsonb_build_object('kind','run','title','Run '||native_id,'status','FINISHED',
          'metrics',jsonb_build_object('accuracy',native_id::int)) FROM source_records WHERE account=$1 AND project=$2 RETURNING *)
        UPDATE source_records r SET current_version=v.version FROM records v WHERE (v.account,v.project,v.source,v.native_id)=(r.account,r.project,r.source,r.native_id)`,Object.values(ctx));
    });
    const first=await request('search',{kind:'run'});
    assert.equal(first.count,125);assert.equal(first.hits.length,25);
    await scopedTransaction(pool,ctx,db=>db.query(
      'INSERT INTO source_changes(account,project,version) SELECT account,project,current_version FROM source_records WHERE account=$1 AND project=$2 AND current_version=$3',
      [...Object.values(ctx),first.hits[0].version]));
    const frozen=await request('search',{kind:'run',freeze:true});
    assert.equal(frozen.count,1);
    assert.equal((await request('get',{cutoff:frozen.cutoff,version:first.hits[0].version})).record.native_id,first.hits[0].native_id);
    await assert.rejects(request('get',{cutoff:frozen.cutoff,version:first.hits[1].version}),{code:404});
    assert.equal((await request('search',{kind:'run',cursor:first.next})).hits.length,25);
    const excluded=first.hits.slice(0,2);
    const {selection,count}=await request('select',{kind:'run',exclude:excluded.map(e=>e.version)});
    assert.equal(count,123);
    const {id}=await request('ask',{selection,question:'What is the mean accuracy?'});
    let synthesized=false;
    while(await investigateNext(pool,async()=>{await pool.query('SELECT 1');synthesized=true;})) {}
    assert.ok(synthesized);
    const {result}=await request('result',{selection,id});
    assert.equal(result.summaries[0].n,123);
    assert.equal(result.summaries[0].mean,(7875-excluded.reduce((n,e)=>n+Number(e.native_id),0))/123);
    assert.ok(!result.citations.some(c=>excluded.some(e=>c.version===e.version)));
    await assert.rejects(request('result',{selection,id,project:'other'}),{code:404});
    const v=result.citations[0].version;
    await scopedTransaction(pool,ctx,db=>db.query('UPDATE source_records SET visible=false WHERE account=$1 AND project=$2 AND current_version=$3',[ctx.account,ctx.project,v]));
    assert.equal((await request('result',{selection,id})).state,'unavailable');
    await assert.rejects(request('get',{version:v}),{code:404});
  } finally {await pool.end();}
});
