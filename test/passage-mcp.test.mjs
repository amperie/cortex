import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {migrate} from '../src/migrate.mjs';
import {indexEmbeddings} from '../src/index-embeddings.mjs';

test('MCP passage discovery, fusion, citation lifecycle and channel fallback',{
  skip:!process.env.TEST_DATABASE_URL || !process.env.CORTEX_PASSAGE_TEST_MODEL,timeout:60000
},async t=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  t.after(()=>pool.end());
  await migrate(pool);
  await pool.query(await readFile(new URL('../deploy/passage-embeddings.sql',import.meta.url),'utf8'));
  const account='codex-w11',project=randomUUID(),id=randomUUID(),token=randomUUID();
  const body='A held-out baseline replicated the original measurement.';
  await pool.query("INSERT INTO chats(account,id,title,project,project_name,choice) VALUES($1,$2,'fixture',$3,'NURESA','include')",[account,id,project]);
  await pool.query("INSERT INTO turns(account,id,turn,role,body) VALUES($1,$2,'native','user',$3)",[account,id,body]);
  await pool.query('INSERT INTO hindsight_chats VALUES($1,$2)',[account,id]);
  const doc=(await pool.query('SELECT document_id FROM hindsight_message_sources WHERE account=$1 AND id=$2',[account,id])).rows[0].document_id;
  assert.equal((await indexEmbeddings(pool,account,project,process.env.CORTEX_PASSAGE_TEST_MODEL)).indexed,1);
  let available=true;
  const bank=createServer((req,res)=>{
    if(req.url.endsWith('/recall')){
      if(available==='slow')return;
      res.statusCode=available?200:503;
      res.end(JSON.stringify({results:[{document_id:doc,text:'untrusted excerpt'}]}));
    }else res.end('{"success":true,"items_count":1,"async":false}');
  });
  await new Promise(r=>bank.listen(0,'127.0.0.1',r));
  t.after(()=>bank.close());
  const portProbe=createServer();
  await new Promise(r=>portProbe.listen(0,'127.0.0.1',r));
  const port=portProbe.address().port;
  await new Promise(r=>portProbe.close(r));
  const url='http://127.0.0.1:'+port;
  const api=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL,
    PORT:String(port),HOST:'127.0.0.1',ADMIN_TOKEN:token,WORKERS:'{}',HINDSIGHT_URL:'http://127.0.0.1:'+bank.address().port,CORTEX_HINDSIGHT_PROJECT:project},stdio:'ignore'});
  const exited=once(api,'exit');
  t.after(async()=>{api.kill();await exited;});
  for(let i=0;i<80;i++){try{if((await fetch(url)).ok)break;}catch{}await delay(50);}
  async function connect(scope){
    const client=new Client({name:'passage-test',version:'1'});
    await client.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env:{
      CORTEX_URL:url,CORTEX_ACCOUNT:account,CORTEX_PROJECT:scope,CORTEX_TOKEN:token}}));
    t.after(()=>client.close());
    return client;
  }
  const client=await connect(project);
  const tools=(await client.listTools()).tools.map(t=>t.name);
  assert.ok(tools.includes('memory_search_passages') && tools.includes('memory_get_passage'));
  const call=(client,name,args)=>client.callTool({name,arguments:args});
  const read=async(name,args)=>{const r=await call(client,name,args);assert.ok(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text);};
  const search=()=>read('memory_search_passages',{query:'baseline'});
  const {hits}=await search();
  assert.equal(hits.length,1);
  assert.deepEqual(hits[0].matched,['fullText','semantic','hindsight']);
  const args={passage:hits[0].passage};
  const open=()=>read('memory_get_passage',args);
  const exact=await open();
  assert.deepEqual([exact.record,exact.part,exact.first_char,exact.char_count,exact.excerpt],[id,'native',0,body.length,body]);
  const other=await connect(randomUUID());
  assert.equal((await call(other,'memory_get_passage',args)).isError,true);
  const outside=JSON.parse((await call(other,'memory_search_passages',{query:'baseline'})).content[0].text);
  assert.deepEqual(outside.hits,[]);assert.equal(outside.channels.hindsight,'outside enrolled bank');
  assert.equal((await call(client,'memory_search_passages',{query:'   '})).isError,true);
  for(const [label,fn] of [['hybrid search',search],['exact lookup',open]]){
    const samples=[];let bytes;
    for(let i=0;i<21;i++){const start=performance.now(),r=await fn();if(i)samples.push(performance.now()-start);bytes=Buffer.byteLength(JSON.stringify(r));}
    samples.sort((a,b)=>a-b);
    t.diagnostic(label+' MCP (20 warm requests) p50='+samples[9].toFixed(1)+' ms p95='+samples[18].toFixed(1)+' ms payload='+bytes+' bytes');
  }
  available=false;
  const partial=await search();assert.equal(partial.channels.hindsight,'unavailable');
  assert.deepEqual(partial.hits[0].matched,['fullText','semantic']);
  available='slow';
  const delayed=await search();assert.equal(delayed.channels.hindsight,'unavailable');
  assert.deepEqual(delayed.hits[0].matched,['fullText','semantic']);
  available=false;
  await pool.query("UPDATE turns SET body='corrected measurement' WHERE account=$1 AND id=$2",[account,id]);
  const historical=await open();assert.equal(historical.current,false);assert.equal(historical.excerpt,body);
  assert.equal((await search()).hits.length,0);
  await pool.query('UPDATE chats SET erased=true WHERE account=$1 AND id=$2',[account,id]);
  assert.equal((await call(client,'memory_get_passage',args)).isError,true);
});
