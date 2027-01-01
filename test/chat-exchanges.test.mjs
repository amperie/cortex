import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';
import {classifyNextExchange,reviewExchange,validExchange,exchangeInput} from '../src/ingestion/chat-exchanges.mjs';

test('model labels require a real allowed project, recognized meaning and exact turn evidence',()=>{
  const good={project:'B',content_type:'plan',turn:'q',excerpt:'test B'};
  for(const overrides of [{},{project:'hidden'},{excerpt:'test C'},{content_type:'Fact'},{turn:'wrong'}]){
    assert.equal(validExchange({...good,...overrides},['A','B'],[{turn:'q',body:'We can test B tomorrow.'}]),!Object.keys(overrides).length);
  }
});

test('long exchanges stay inside the gateway byte limit and only visible exact excerpts can be cited',()=>{
  const turns=[{turn:'u',role:'user',body:'How did it go?'},{turn:'r',role:'assistant',body:'prior '.repeat(4000)+'Project Beta measured 0.84 '+ 'trailing '.repeat(5000)}];
  const input=exchangeInput('Atlas',['Atlas','Project Beta'],null,turns,2500);
  assert.equal(input.coverage,'sampled');assert.ok(Buffer.byteLength(input.prompt)+64<=2500);
  assert.ok(input.shown.every(t=>turns.find(s=>s.turn===t.turn).body.includes(t.body)));
  const sample=input.shown.find(t=>t.turn==='r');
  assert.ok(sample.body.includes('Project Beta measured 0.84'));
  assert.ok(validExchange({project:'Project Beta',turn:'r',excerpt:'measured 0.84',content_type:'reported_result'},input.candidates,input.shown));
});

test('old and new mixed-project chats: defaults, classification, corrections, withdrawal and edit invalidation',
  {skip:!process.env.TEST_DATABASE_URL},async t=>{
    const owner=new pg.Client({connectionString:process.env.TEST_DATABASE_URL});await owner.connect();
    const schema='exchange_'+randomUUID().replaceAll('-','');await owner.query('CREATE SCHEMA '+schema);
    const uri=new URL(process.env.TEST_DATABASE_URL);uri.searchParams.set('options','-c search_path='+schema);
    const pool=new pg.Pool({connectionString:uri.href});
    t.after(async()=>{await pool.end();await owner.query('DROP SCHEMA '+schema+' CASCADE');await owner.end()});
    await migrate(pool);
    await pool.query("INSERT INTO projects VALUES('demo','A','include'),('demo','B','include'),('demo','private','skip'),('other','hidden','include')");
    await pool.query("INSERT INTO chats(account,id,project,title) VALUES('demo','c','A','mixed')");
    await pool.query(`INSERT INTO turns(account,id,turn,role,body,position,parent_id) VALUES
      ('demo','c','a','user','Discuss project A',0,null),
      ('demo','c','b','user','Switch to project B',1,null),
      ('demo','c','b1','assistant','B scored 0.84',2,'b'),
      ('demo','c','a1','assistant','A plan from the earlier branch',3,'a'),
      ('demo','c','a2','user','Back to A',4,'b1')`);
    // Reinstall just the new migration over pre-existing rows to exercise the historical seed.
    await pool.query(`DROP TRIGGER enqueue_refiled_chat ON chats;DROP FUNCTION enqueue_refiled_chat();DROP TRIGGER enqueue_exchange_insert ON turns;DROP TRIGGER enqueue_exchange_update ON turns;
      DROP TRIGGER enqueue_exchange_delete ON turns;DROP FUNCTION enqueue_chat_exchanges();DROP VIEW classified_chat_exchanges;
      DROP VIEW classification_chats;DROP FUNCTION chat_exchange_members(text,text);
      DROP TABLE exchange_queue,exchange_predictions,exchange_corrections,exchange_deferrals;DROP SEQUENCE exchange_review_revision`);
    await pool.query(await readFile(new URL('../src/migrations/0072_chat_exchanges.sql',import.meta.url),'utf8'));
    const fetchRows=async()=>(await pool.query("SELECT * FROM classified_chat_exchanges ORDER BY anchor")).rows;
    const old=await fetchRows();assert.deepEqual(old.map(r=>r.turn_ids),[['a','a1'],['a2'],['b','b1']]);
    assert.ok(old.every(r=>r.project==='A'&&r.classification_basis==='inherited'));
    const config={tasks:{chat_summary:{maxInputTokens:8000}},routes:{}};
    const account={demo:{projectAccess:{A:['B'],B:['A']}}};
    assert.equal(old.find(x=>x.anchor==='a2').context_turn,'b1');
    const fake=(target,_config,authorized)=>async job=>{
      assert.equal(job.provider,'local');assert.equal(await authorized(target),true);
      const {projects,turns}=JSON.parse(job.prompt.split('\n').at(-1));
      assert.deepEqual(projects,['A','B']);const last=turns.at(-1);
      const shift=turns.some(t=>t.turn==='b1');
      const value={project:shift?'B':'A',content_type:shift?'reported_result':'plan',turn:last.turn,excerpt:last.body};
      assert.ok(job.accept(value));await job.commit(target,value);return {status:'completed'};
    };
    for(let i=0;i<4;i++)assert.equal(await classifyNextExchange(pool,config,account,fake),true);
    assert.equal(await classifyNextExchange(pool,config,account,fake),false);
    const rows=await fetchRows(),shift=rows.find(r=>r.anchor==='b');
    assert.deepEqual(rows.map(r=>r.project),['A','A','B']);
    assert.equal(shift.source_project,'A');assert.equal(shift.evidence_turn,'b1');
    const edit={action:'inherit',account:'demo',chat:'c',anchor:'b',revision:shift.revision,callingProject:'B'};
    await assert.rejects(reviewExchange(pool,edit,{projectAccess:{B:[]}}),{code:403});
    await reviewExchange(pool,edit,account.demo);
    await assert.rejects(reviewExchange(pool,edit,account.demo),{code:409});
    assert.equal((await fetchRows()).at(-1).classification_basis,'owner');
    await pool.query("UPDATE turns SET body='Updated source' WHERE turn='b1'");
    const changed=(await fetchRows()).at(-1);assert.equal(changed.classification_basis,'owner');assert.equal(changed.correction_source_changed,true);assert.equal(changed.evidence_turn,null);
    assert.ok(await classifyNextExchange(pool,config,account,fake));
    await pool.query("INSERT INTO turns(account,id,turn,role,body,position) VALUES('demo','c','z','user','new live exchange',20)");
    const defer=()=>async()=>({status:'pending',reason:'local unavailable'});
    await classifyNextExchange(pool,config,account,defer);
    const deferred=(await fetchRows()).find(x=>x.processing_status==='deferred');
    assert.ok(deferred);assert.equal(deferred.evidence_excerpt,null);
    for(let n=0;n<5;n++)if(!await classifyNextExchange(pool,config,account,fake))break;
    assert.ok((await fetchRows()).every(x=>x.anchor===deferred.anchor || x.processing_status==='classified'));
    await pool.query("UPDATE projects SET choice='skip' WHERE project='A'");
    assert.deepEqual(await fetchRows(),[]);
  });

test('saved-bank backfill uses live local authorization and leaves the live transcript untouched',
  {skip:!process.env.TEST_DATABASE_URL},async t=>{
    const {backfillSaved}=await import('../deploy/backfill-chat-exchanges.mjs');
    const {config,catalog}=await import('../src/config.mjs');
    const {createServer}=await import('node:http');
    const owner=new pg.Client({connectionString:process.env.TEST_DATABASE_URL});await owner.connect();
    const suffix=randomUUID().replaceAll('-',''),dbName='control_'+suffix,bank='ingest_'+suffix;
    await owner.query('CREATE DATABASE '+dbName);
    await owner.query('CREATE DATABASE '+bank);
    const poolFor=name=>{const u=new URL(process.env.TEST_DATABASE_URL);u.pathname='/'+name;return new pg.Pool({connectionString:u.href})};
    const control=poolFor(dbName),target=poolFor(bank),base=control.options.connectionString;
    t.after(async()=>{await Promise.all([control.end(),target.end()]);await owner.query('DROP DATABASE '+dbName);await owner.query('DROP DATABASE '+bank);await owner.end()});
    await Promise.all([migrate(control),migrate(target)]);
    await assert.rejects(backfillSaved(control,base,bank),/ready/);
    await assert.rejects(backfillSaved(control,base,dbName),/registered/);
    await control.query("INSERT INTO ingest_runs(name,status,release,corpus_hash,account) VALUES($1,'ready','fixture','hash','a')",[bank]);
    await target.query("INSERT INTO projects VALUES('a','A','include'),('a','B','include')");
    await target.query("INSERT INTO chats(account,id,title,project,choice) VALUES('a','c','chat','A','include')");
    await target.query("INSERT INTO turns(account,id,turn,role,body) VALUES('a','c','q','user','B scored 0.84')");
    const lease=randomUUID(),models=catalog(config);
    await control.query("INSERT INTO llm_gpu_control(gpu_uuid,desired_enabled) VALUES($1,true)",[models.gpu]);
    await control.query("INSERT INTO llm_gpu_leases(gpu_uuid,generation,holder,expires_at) VALUES($1,0,$2,now()+interval '10 minutes')",[models.gpu,lease]);
    await control.query("INSERT INTO llm_gpu_observation(gpu_uuid,generation,status,model,revision,owned_mib,other_mib,active) VALUES($1,0,'Ready',$2,'test',1,0,0)",[models.gpu,models.routes.local.model]);
    const received=[];
    const server=createServer(async(req,res)=>{
      received.push(req.headers['x-cortex-lease']);for await(const chunk of req){}
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({project:'B',content_type:'reported_result',turn:'q',excerpt:'B scored 0.84'})}}]}));
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const old=process.env.CORTEX_LEASED_CHAT_URL;process.env.CORTEX_LEASED_CHAT_URL='http://127.0.0.1:'+server.address().port+'/v1/chat/completions';
    t.after(async()=>{if(old==null)delete process.env.CORTEX_LEASED_CHAT_URL;else process.env.CORTEX_LEASED_CHAT_URL=old;await new Promise(resolve=>server.close(resolve))});
    assert.deepEqual((await backfillSaved(control,base,bank,5)).counts,[{processing_status:'classified',exchanges:1}]);
    assert.equal((await backfillSaved(control,base,bank,5)).steps,0);assert.deepEqual(received,[lease]);
    assert.equal((await control.query('SELECT * FROM exchange_predictions')).rowCount,0);
    assert.deepEqual((await target.query('SELECT project,source_project,evidence_turn FROM classified_chat_exchanges')).rows,[{project:'B',source_project:'A',evidence_turn:'q'}]);
  });
