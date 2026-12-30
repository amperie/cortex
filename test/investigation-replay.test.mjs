import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

// Point this opt-in test at a running backend and a ready saved ingest.
test('progressive guidance through a real MCP server and inference provider',{skip:!process.env.CORTEX_PROGRESSIVE_REPLAY,timeout:1800000},async()=>{
 const inputs=JSON.parse(await readFile(new URL('../research-guidance-calls.json',import.meta.url)));
 const env=Object.fromEntries(Object.entries(process.env).filter(([,v])=>typeof v==='string'));
 assert(env.CORTEX_DATABASE&&env.CORTEX_URL&&env.CORTEX_TOKEN&&env.CORTEX_PROJECT&&env.CORTEX_ACCOUNT);
 const client=new Client({name:'progressive-investigation-replay',version:'1'}),runs=[];
 try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env,stderr:'ignore'}));
  for(const {input} of inputs){
    const reply=await client.callTool({name:'get_guidance',arguments:{...input,mode:'investigate',provider:env.CORTEX_REPLAY_PROVIDER||'local',internal_only:true}},undefined,{timeout:300000});
    assert(!reply.isError,reply.content[0].text);
    const row=JSON.parse(reply.content[0].text);runs.push({input,snapshot:env.CORTEX_DATABASE,...row});
    if(env.CORTEX_REPLAY_OUTPUT)await writeFile(env.CORTEX_REPLAY_OUTPUT,JSON.stringify(runs,null,2)+'\n');
    for(const ref of row.experiment?.evidence??[]){
      const hit=row.evidence.flatMap(e=>(e.data?.hits??[]).map(p=>({...p,project:p.project||e.project}))).find(p=>p.passage===ref.id);
      assert(hit,'Missing experiment citation');
      const opened=await client.callTool({name:'get_guidance_passage',arguments:{source_project:hit.project,passage:ref.id}});
      assert(!opened.isError);assert(JSON.parse(opened.content[0].text).excerpt.includes(ref.quote));
    }
    for(const ev of row.evidence){
      for(const p of ev.data?.hits??[]){
        if(!p.passage||!p.text)continue;
        const opened=await client.callTool({name:'get_guidance_passage',arguments:{source_project:p.project||ev.project,passage:p.passage}});
        assert(!opened.isError);assert(JSON.parse(opened.content[0].text).excerpt.includes(p.text));
      }
    }
  }
  for(const r of runs){
    assert(r.receipts.some(x=>x.status==='completed'&&x.route));
    assert(r.evidence.length,'Expected a scoped evidence search');
    const abstained=r.experiment?.status==='insufficient'||(r.stop==='reasoning gate withheld answer'&&r.quality?.passed===false);
    assert(r.claims.length||abstained&&r.gap?.trim(),'Expected a recommendation or an explicit evidence gap');
    if(r.claims.length){
      assert.equal(r.quality?.passed,true,'A published answer must pass the semantic audit');
      assert(r.receipts.some(x=>x.stage==='quality'&&x.status==='completed'));
      for(const check of r.quality.checks)assert(check.supported&&check.basis.trim());
    }
    if(r.quality?.passed===false)assert.equal(r.claims.length,0);
    for(const c of r.claims)assert(c.sources.every(id=>r.evidence.some(e=>e.id===id)));
  }
 }finally{await client.close()}
});
