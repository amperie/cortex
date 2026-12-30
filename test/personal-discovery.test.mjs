import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

test('NURESA discovers the unassigned cache-transfer paper in the saved ingest',{skip:!process.env.CORTEX_PERSONAL_DISCOVERY,timeout:120000},async()=>{
  const client=new Client({name:'personal-discovery',version:'1'});
  const env=Object.fromEntries(Object.entries(process.env).filter(([,v])=>typeof v==='string'));
  assert.equal(env.CORTEX_DATABASE,'ingest_20261228_195102_b230fb10');
  assert.equal(env.CORTEX_PROJECT,'E:\\Programming\\NURESA');
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env,stderr:'ignore'}));
    const call=async(name,args)=>{
      const r=await client.callTool({name,arguments:args});
      assert(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text);
    };
    const task='Can a recipient reuse cached attention keys and values computed by a different language model to reduce prefill cost?';
    const search=args=>call('memory_query',{mode:'search',...args});
    const {hits}=await search({task});
    const paper=hits[0];assert.equal(paper.project,'Unassigned');assert.equal(paper.passage,'12413');
    const source=await call('memory_get_passage',{passage:paper.passage});
    assert.match(source.excerpt,/Cross-Model KV Cache Transfer in LLM Families/);
    for(const control of [{task,project_filter:env.CORTEX_PROJECT},{task:'thermocouple calibration drift in a furnace'}]){
      assert(!(await search(control)).hits.some(h=>h.record===paper.record));
    }
  }finally{await client.close()}
});
