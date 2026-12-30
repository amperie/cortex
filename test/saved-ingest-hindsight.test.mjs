import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';
import {databaseUrl} from '../src/maintenance/ingest-databases.mjs';

// Build a real saved ingest from the release immediately before dated_passages.
async function installOldSchema(pool){
  const dir=new URL('../src/migrations/',import.meta.url);
  await pool.query('CREATE TABLE cortex_schema_migrations(name text PRIMARY KEY,sha256 text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  for(const file of (await readdir(dir)).filter(f=>f.endsWith('.sql') && f<'0050').sort()){
    const sql=(await readFile(new URL(file,dir),'utf8')).replace(/\r\n/g,'\n');
    await pool.query(sql);
    await pool.query('INSERT INTO cortex_schema_migrations(name,sha256) VALUES($1,$2)',[file,createHash('sha256').update(sql).digest('hex')]);
  }
}

test('memory transfer resolves Hindsight receipts on first browse of an older saved ingest',
  {skip:!process.env.TEST_DATABASE_URL,timeout:60000},async t=>{
    const url=process.env.TEST_DATABASE_URL, control=new pg.Pool({connectionString:url});
    const name='ingest_'+randomUUID().replaceAll('-',''), account='codex-w11', token=randomUUID();
    const doc='a'.repeat(64), excerpt='Memory transfer experiment';
    await control.query('CREATE DATABASE '+name);
    const saved=new pg.Pool({connectionString:databaseUrl(url,name)});
    let api,recall;
    t.after(async()=>{
      if(api && api.exitCode===null && api.signalCode===null){const exit=once(api,'exit');api.kill();await exit;}
      if(recall?.listening)await new Promise(resolve=>recall.close(resolve));
      await saved.end();
      await control.query('DROP DATABASE '+name);
      await control.query('DELETE FROM ingest_runs WHERE name=$1',[name]);
      await control.end();
    });
    await migrate(control);
    await installOldSchema(saved);
    assert.equal((await saved.query("SELECT to_regclass('dated_passages') AS view")).rows[0].view,null);
    await control.query("INSERT INTO ingest_runs(name,status,release,corpus_hash,account) VALUES($1,'ready','old','fixture',$2)",[name,account]);
    await saved.query("INSERT INTO chats(account,id,project,title,choice) VALUES($1,'chat','Research','Transfer','include')",[account]);
    await saved.query("INSERT INTO turns(account,id,turn,role,body,position) VALUES($1,'chat','turn','user',$2,0)",[account,excerpt]);
    await saved.query("INSERT INTO hindsight_passage_receipts SELECT $1,passage,account,project,true FROM hydrated_passages WHERE account=$2 AND record='chat' AND part='turn'",[doc,account]);

    recall=createServer(async(req,res)=>{
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      if(req.url!=='/v1/default/banks/'+name+'-passages/memories/recall' || JSON.parse(Buffer.concat(chunks)).query!=='memory transfer')res.writeHead(400);
      res.end(JSON.stringify({results:[{document_id:doc}]}));
    });
    recall.listen(0,'127.0.0.1');await once(recall,'listening');
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
    const origin='http://127.0.0.1:'+port, reader=new URL(url);
    reader.searchParams.set('options','-c default_transaction_read_only=on');
    api=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:String(port),
      ADMIN_TOKEN:token,WORKERS:'{}',DATABASE_URL:url,CORTEX_INGEST_READ_DSN:reader.href,
      HINDSIGHT_URL:'http://127.0.0.1:'+recall.address().port},stdio:'ignore'});
    for(let i=0;i<100;i++){
      if(await fetch(origin).then(r=>r.ok).catch(()=>false))break;
      await delay(100);
    }
    async function search(){
      const response=await fetch(origin+'/api/evidence/passages',{method:'POST',
        headers:{authorization:'Bearer '+token,'x-cortex-database':name,'content-type':'application/json'},
        body:JSON.stringify({account,project:'',strategy:'hindsight',query:'memory transfer'})});
      const result=await response.json();
      assert.equal(response.status,200,JSON.stringify(result));
      assert.equal(result.channels.hindsight,1);
      assert.deepEqual(result.hits.map(hit=>[hit.excerpt,hit.matched]),[[excerpt,['hindsight']]]);
    }
    async function inspect(view){
      const response=await fetch(origin+'/api/inspect',{method:'POST',
        headers:{authorization:'Bearer '+token,'x-cortex-database':name,'content-type':'application/json'},
        body:JSON.stringify({account,view})});
      const snapshot=await response.json();
      assert.equal(response.status,200,JSON.stringify(snapshot));
      assert.ok(snapshot.records.some(r=>r.id==='chat:chat'));
    }
    await Promise.all([inspect('records'),inspect('graph'),search(),search()]);
    assert.equal((await saved.query("SELECT to_regclass('dated_passages')::text AS view")).rows[0].view,'dated_passages');
  });
