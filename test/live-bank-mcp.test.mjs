import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {setTimeout as delay} from 'node:timers/promises';

test('live bank MCP search, exact upstream passages and selected-set dialogue',{
  skip:process.env.CORTEX_LIVE_BANK_TEST!=='1',timeout:90000
},async t=>{
  const {CORTEX_URL,CORTEX_TOKEN,CORTEX_PROJECT,CORTEX_ACCOUNT}=process.env;
  const db=new pg.Client({connectionString:process.env.LIVE_ARCHIVE_URL,options:'-c default_transaction_read_only=on'});
  await db.connect();t.after(()=>db.end());
  const client=new Client({name:'live-bank-check',version:'1'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env:{CORTEX_URL,CORTEX_TOKEN,CORTEX_PROJECT,CORTEX_ACCOUNT}}));
  t.after(()=>client.close());
  const call=async(name,args)=>{const r=await client.callTool({name,arguments:args});assert.ok(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text);};
  const r=await call('memory_search_passages',{query:process.env.CORTEX_LIVE_QUERY||'baseline'});
  const contributions={fullText:0,semantic:0,hindsight:0};
  for(const hit of r.hits){
    const p=await call('memory_get_passage',{passage:hit.passage});
    const {rows:[source]}=await db.query(`SELECT substr(t.body,$5+1,$6) AS excerpt FROM turns t JOIN chats c USING(account,id)
      JOIN hindsight_chats h USING(account,id) LEFT JOIN projects pr ON (pr.account,pr.project)=(c.account,c.project)
      WHERE t.account=$1 AND c.project=$2 AND t.id=$3 AND t.turn=$4 AND NOT c.erased AND c.project_name='NURESA'
      AND coalesce(pr.choice,'')<>'skip' AND coalesce(c.choice,'')<>'skip' AND (c.choice='include' OR pr.choice='include')`,
      [CORTEX_ACCOUNT,CORTEX_PROJECT,p.record,p.part,p.first_char,p.char_count]);
    assert.equal(p.current,true);assert.equal(p.excerpt,hit.excerpt);assert.equal(source?.excerpt,p.excerpt);
    for(const ch of hit.matched)contributions[ch]++;
  }
  t.diagnostic(JSON.stringify({candidates:r.channels,returned:contributions,verified:r.hits.length}));
  assert.ok(r.hits.length && contributions.hindsight);
  const selection=(await call('memory_select',{passages:r.hits.map(h=>h.passage)})).selection;
  assert.equal((await call('memory_query_selection',{selection})).hits.length,r.hits.length);
  const narrowed=await call('memory_query_selection',{selection,query:'baseline',limit:2});
  assert.ok(narrowed.hits.length && narrowed.hits.every(h=>r.hits.some(hit=>hit.passage===h.passage)));
  for(const [tool,args] of [['memory_summarize_selection',{selection}],['memory_investigate',{selection,question:'What evidence is available about these baselines?'}]]){
    const {id}=await call(tool,args);
    let receipt;
    for(let i=0;i<60;i++){receipt=await call('memory_investigation_result',{selection,id});if(receipt.state==='completed')break;await delay(250);}
    assert.equal(receipt.state,'completed');assert.equal(receipt.result.groups[0].count,r.hits.length);
    assert.ok(receipt.result.citations.every(c=>r.hits.some(h=>h.passage===c.passage)));
  }
});
