import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {importGateway} from './selective-import.mjs';
import {analysisPrompt,decisionFor} from './shadow.mjs';
const workspace=process.argv[2];
if(!workspace)throw Error('A corpus account is required');
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
try{
  const config=JSON.parse(await readFile(process.env.CORTEX_LLM_CONFIG,'utf8'));
  const target={turn:'preflight',text:'The held-out evaluation showed no improvement over baseline.'};
  const mode=process.argv[3]||'local';
  if(!['local','openai'].includes(mode))throw Error('Unknown probe route');
  const profile=mode==='openai'?{cloudDestinations:['openai']}:{};
  const result=await importGateway(pool,config,()=>true,profile,pool,mode==='local')({workspace,id:'preflight:'+randomUUID(),
    task:'import_relevance',sourceVersion:'preflight-v1',
    prompt:analysisPrompt('Preserve durable experiment results.',null,target),
    accept:v=>decisionFor(v,target.text)?.decision==='retain',commit:async()=>{}});
  console.log(JSON.stringify({status:result.status,route:result.route,reason:result.reason}));
  if(result.status!=='completed'||result.route!==mode)process.exitCode=2;
}finally{await pool.end();}
