import fs from 'node:fs/promises';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
const cases=JSON.parse(await fs.readFile(new URL('./cases.json',import.meta.url)));
const env=Object.fromEntries(Object.entries(process.env).filter(([,v])=>typeof v==='string'));
const client=new Client({name:'indexed-search-comparison',version:'1'}),calls=[];
try{
 await client.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env,stderr:'ignore'}));
 for(const [i,c] of cases.entries())for(const [l] of c.levels.entries())for(const strategy of ['full_text','vector','hindsight','hybrid']){
   const args={query:c.levels.slice(0,l+1).join(' '),strategy},start=Date.now();
   const r=await client.callTool({name:'memory_search_passages',arguments:args});
   const response=r.isError?{error:r.content[0].text}:JSON.parse(r.content[0].text);
   calls.push({tag:(i+1)+'.'+(l+1),project:env.CORTEX_PROJECT,tool:'memory_search_passages',args,ms:Date.now()-start,response});
   await fs.writeFile(process.env.CONNECTION_OUTPUT||'indexed-replay.json',JSON.stringify(calls,null,2));
 }
}finally{await client.close()}
