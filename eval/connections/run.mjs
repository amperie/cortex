import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
const cases=JSON.parse(await readFile(new URL('./cases.json',import.meta.url)));
export async function evaluate(env,dir,db,lanes=['ordinary','local','openai','anthropic','tools']){
  await mkdir(dir,{recursive:true});
  async function lane(name){
    const calls=[],clients=new Map();
    async function call(project,tool,args,tag){
      if(!clients.has(project)){
        const c=new Client({name:'connections-evaluation',version:'1'});await c.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env:{...env,CORTEX_PROJECT:project},stderr:'ignore'}));clients.set(project,c);
      }
      const start=Date.now();let response;
      try{const r=await clients.get(project).callTool({name:tool,arguments:args},undefined,{timeout:250000});response=r.isError?{error:r.content[0].text}:JSON.parse(r.content[0].text)}
      catch(e){response={error:e.message}}
      calls.push({tag,project,tool,args,ms:Date.now()-start,response});await writeFile(join(dir,name+'.json'),JSON.stringify(calls,null,2));return response;
    }
    try{
      if(name==='tools'){
        const project='NURESA',query='arithmetic accuracy';
        for(const strategy of ['full_text','vector','hybrid','hindsight'])await call(project,'memory_search_passages',{query,strategy},strategy);
        for(const [tool,args] of [['discover_sources',{query}],['inspect_coverage',{}],['search_graph',{from:'Quorum',to:'Researcher'}]])await call(project,'memory_query_read',{tool,args},tool);
        for(const action of ['saved','list'])await call(project,'memory_topics',{action},'topics-'+action);
        await call(project,'memory_query_read',{tool:'search_arxiv',args:{query:'model merging'},public_query:'model merging'},'public-arxiv');
        const edge=(await db.query("SELECT subject,predicate,object FROM document_links WHERE length(excerpt)>0 AND subject<>object ORDER BY subject,object LIMIT 1")).rows[0];
        if(edge)await call(project,'memory_query_read',{tool:'search_graph',args:{from:edge.subject,to:edge.object}},'known-edge-positive-control');
        const versions=(await db.query("select version::text from source_versions order by version limit 2")).rows.map(x=>x.version);
        await call(project,'memory_search',{query:'GSM8K'},'structured-search');
        if(versions.length===2){
          await call(project,'memory_get_evidence',{version:versions[0]},'open-version');
          await call(project,'memory_query_read',{tool:'compare_records',args:{left:versions[0],right:versions[1],metric:'overlay_pct'}},'metric-comparison');
          const anchored=await call(project,'find_connections',{provider:'local',task:'What evidence would help interpret the change in GSM8K overlay accuracy as commitment varies?',anchor:{project,version:versions[0]}},'native-record-anchor');
          if(anchored.connections?.length){
            const id=anchored.connections[0].id;
            await call(project,'connection_feedback',{action:'save',id,rationale:'Keep the distinction between baseline and overlay conditions.'},'save-rationale');
            await call(project,'connection_feedback',{action:'list'},'list-saved');
            await call(project,'connection_feedback',{action:'dismiss',id},'dismiss');
          }
          const sel=await call(project,'memory_select',{versions},'freeze-selection');
          if(sel.id||sel.selection)await call(project,'memory_query_selection',{selection:sel.id||sel.selection},'browse-selection');
        }
        return;
      }
      for(const [i,c] of cases.entries())for(const [level] of c.levels.entries()){
        const task=c.levels.slice(0,level+1).join(' '),tag=(i+1)+'.'+(level+1);
        if(name==='ordinary')await call(c.project,'memory_query',{task,mode:'search'},tag);
        else{
          const r=await call(c.project,'find_connections',{task,provider:name},tag);
          for(const item of r.connections??[]){
            const ref=item.citation,opened=await call(c.project,ref.version?'get_guidance_record':'get_guidance_passage',{source_project:ref.project,...ref.version?{version:ref.version}:{passage:ref.passage}},tag+'-verify');
            const r=opened.record,original=ref.version&&r?JSON.stringify({id:r.native_id,title:r.title,metrics:r.payload.metrics,params:r.payload.params,unit:r.payload.unit,population:r.payload.population}):opened.excerpt;
            if(!original?.includes(ref.quote))throw Error('Citation did not reopen: '+name+' '+tag);
          }
        }
      }
    }finally{await Promise.all([...clients.values()].map(c=>c.close()))}
  }
  await Promise.all(lanes.map(lane));
}
