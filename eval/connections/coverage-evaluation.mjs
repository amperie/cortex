import {readFile,writeFile} from 'node:fs/promises';
import pg from 'pg';

// Compare the source records behind browsable mixed-project leaves with the same
// briefs' MCP results. Match chat IDs, not display names or passage IDs.
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const briefs=await read('eval/connections/cases.json');
const root='eval/connections/coverage';
const {branches}=await read(process.env.COVERAGE_BRANCHES||root+'/branches.json');
const ordinary=await read(root+'/ordinary.json'),local=await read(root+'/local.json');
const indexed=await read('eval/connections/results/indexed.json');
const previous=await Promise.all(['largest/local','largest/openai','largest/anthropic','flagship/openai','flagship/anthropic'].map(p=>read('eval/connections/'+p+'.json')));
const pool=new pg.Pool({connectionString:process.env.CONNECTION_ARCHIVE_DSN,options:'-c default_transaction_read_only=on'});
const cache=new Map();
async function vector(text){
  if(cache.has(text))return cache.get(text);
  const res=await fetch(process.env.CORTEX_EMBED_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
  if(!res.ok)throw Error('Embedding HTTP '+res.status);
  const {values}=await res.json(),length=Math.hypot(...values);
  if(!length)throw Error('Empty embedding');
  const result=values.map(v=>v/length);cache.set(text,result);return result;
}
const sources=[],results=[];
try{
  for(const b of branches)for(const s of b.sources){
    const {rows}=await pool.query(`SELECT DISTINCT t.id FROM turns t JOIN chats c USING(account,id)
      WHERE t.account=$1 AND c.project=$2 AND strpos(t.body,$3)>0`,['codex-w11',s.project,s.excerpt]);
    sources.push({...s,path:b.path,records:rows.map(r=>r.id),vector:await vector(b.path.at(-1)+' '+s.title+' '+s.excerpt)});
  }
  for(const [i,c] of briefs.entries()){
    const tag=(i+1)+'.3',brief=c.levels.join(' '),q=await vector(brief);
    if(!local.some(r=>r.tag===tag&&Array.isArray(r.response.connections)))throw Error('Missing Find Connections response for '+tag);
    const search=new Set(ordinary.find(r=>r.tag===tag).response.hits.map(h=>h.record));
    const ids=logs=>(logs.find(r=>r.tag===tag)?.response.connections||[]).map(h=>h.citation.record);
    const fc=new Set(ids(local)),prior=new Set(previous.flatMap(ids));
    const ranked=sources.map(({vector,...s})=>({...s,score:q.reduce((n,x,j)=>n+x*vector[j],0),
      inSearch:s.records.some(r=>search.has(r)),inLocal:s.records.some(r=>fc.has(r)),inPrevious:s.records.some(r=>prior.has(r)),
      previousSearchChannels:indexed.filter(r=>r.tag===tag&&r.response.hits?.some(h=>s.records.includes(h.record))).map(r=>r.args.strategy)})).sort((a,b)=>b.score-a.score);
    const opened=[...new Set(ranked.map(s=>s.path.at(-1)))].slice(0,2);
    results.push({tag,project:c.project,brief,opened,ranked:ranked.filter(s=>opened.includes(s.path.at(-1)))});
  }
  await writeFile(root+'/hierarchy.json',JSON.stringify({leaves:branches.length,sourceItems:sources.length,results},null,2));
}finally{await pool.end()}
