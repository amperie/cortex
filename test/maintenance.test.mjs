import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';
import {maintenanceStep,materialize,policyRevision,validDecision,transaction} from '../src/maintenance/maintenance.mjs';
import {applyReviews,reviewRequest} from '../src/maintenance/maintenance-review.mjs';

test('maintenance decisions allow only supported actions and supplied target indices',()=>{
  for(const action of ['erase','__proto__','constructor'])assert.equal(validDecision({action,reason:'why'},2),false);
  for(const target of [-1,0,2,'1'])assert.equal(validDecision({action:'merge',target,reason:'why'},2),false);
  assert.equal(validDecision({action:'merge',target:1,reason:'same claim'},2),true);
});

test('sweep freezes membership, resumes in order, and discards withdrawn evidence',{skip:!process.env.TEST_DATABASE_URL},async t=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  t.after(()=>pool.end());await migrate(pool);
  const scope={account:randomUUID(),project:'fixture'},config={tasks:{memory_reflect:{}},routes:{}};
  async function seed(chat){
    await pool.query("INSERT INTO chats(account,id,project,title,choice) VALUES($1,$2,'fixture',$2,'include')",[scope.account,chat]);
    await pool.query("INSERT INTO turns(account,id,turn,role,body) VALUES($1,$2,'t','user',$2)",[scope.account,chat]);
    await pool.query("INSERT INTO chat_research_digests(account,id,points,knowledge_groups) VALUES($1,$2,'[]',$3)",[scope.account,chat,JSON.stringify([{label:chat,citations:[{turn:'t',start:0,end:1}]}])]);
  }
  let calls=0;
  const gateway=()=>async job=>{
    calls++;const db=await pool.connect();
    try{await transaction(db,()=>job.commit(db,{action:'demote',reason:'routine'}));}finally{db.release();}
    return {status:'completed'};
  };
  const step=()=>maintenanceStep(pool,scope,config,pool,gateway);
  for(const id of ['z','b','x'])await seed(id);
  await Promise.all([step(),step()]);await seed('a');
  await pool.query("UPDATE chats SET erased=true WHERE account=$1 AND id='x'",[scope.account]);
  while(await step()){}
  const results=await pool.query('SELECT chat,outcome FROM maintenance_items JOIN maintenance_sweeps ON sweep=id WHERE account=$1 AND slot>0 ORDER BY chat',[scope.account]);
  assert.deepEqual(results.rows,[{chat:'b',outcome:'assessed'},{chat:'x',outcome:'changed'},{chat:'z',outcome:'assessed'}]);
  assert.equal(calls,4);
  await pool.query("UPDATE maintenance_sweeps SET finished=now()-interval '2 days' WHERE account=$1",[scope.account]);
  while(await step()){}
  assert.equal(calls,6,'only the new chat and its knowledge group require analysis on replay');
  const review=await pool.query('SELECT status FROM maintenance_reviews WHERE account=$1',[scope.account]);
  assert.equal(review.rows.length,6);assert.ok(review.rows.every(r=>r.status==='pending'));
  await pool.query("UPDATE maintenance_sweeps SET started=now()-interval '2 hours' WHERE account=$1",[scope.account]);
  await seed('d');
  while(await maintenanceStep(pool,scope,config,pool,gateway,'changes')){}
  assert.equal(calls,8,'hourly changes pass covers new records without repeating unchanged assessments');
});

test('document merge, conflict and supersession preserve source pages and enforce individual decisions',{skip:!process.env.TEST_DATABASE_URL},async t=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  t.after(()=>pool.end());await migrate(pool);
  const scope={account:randomUUID(),project:'Unassigned'},config={tasks:{memory_reflect:{}},routes:{}};
  for(const id of ['one','two'])await pool.query("INSERT INTO documents(account,id,title,kind,pages) VALUES($1,$2,$2,'website',$3)",[scope.account,id,JSON.stringify(['fixture claim'])]);
  const refs=(await pool.query("SELECT chat,slot,revision FROM maintenance_inventory($1,$2) WHERE item->>'category'='page' ORDER BY chat",[scope.account,scope.project])).rows;
  assert.equal(refs.length,2);
  assert.equal(await materialize(pool,{...scope,project:'another'},refs),null);
  const items=await materialize(pool,scope,refs);
  const render=async()=>{
    const records=new Map(items.map(item=>[item.recordId,{metadata:{}}]));
    const links=await applyReviews(pool,scope.account,records,[]);
    return {records,links};
  };
  for(const action of ['merge','conflict','supersede']){
    const fingerprint=randomUUID();
    await pool.query("INSERT INTO maintenance_reviews(fingerprint,account,project,refs,context,policy,action,reason,status) VALUES($1,$2,$3,$4,$4,$5,$6,'fixture','pending')",
      [fingerprint,scope.account,scope.project,JSON.stringify(refs),policyRevision(scope,config),action]);
    const decide=decision=>reviewRequest(pool,scope,{fingerprint,decision},config);
    assert.equal((await render()).records.size,2);
    await Promise.all([decide('approve'),decide('approve')]);
    await assert.rejects(decide('deny'),e=>e.code===409);
    const view=await render();
    assert.equal(view.records.size,action==='conflict'?2:1);
    if(action==='merge')assert.equal(view.records.get(items[1].recordId).metadata.maintenanceEvidence[0].record,items[0].recordId);
    if(action==='conflict')assert.equal(view.links[0].predicate,'conflicts with');
    await decide('reverse');assert.equal((await render()).records.size,2);
  }
});

