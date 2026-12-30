import {readFileSync} from 'node:fs';

const {method,params:{config:c,state}}=JSON.parse(readFileSync(0,'utf8'));
const {CORTEX_URL,CORTEX_TOKEN,CORTEX_ACCOUNT:account}=process.env;
const base=new URL(CORTEX_URL);
if(!account || !CORTEX_TOKEN || !(base.protocol==='https:' || (base.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(base.hostname))))throw Error('Configure authenticated HTTPS or loopback Cortex access');
const project='Unassigned'; // Cortex imports standalone documents into this scope.
async function post(path,body,database){
  const headers={'content-type':'application/json',authorization:'Bearer '+CORTEX_TOKEN};
  if(database)headers['x-cortex-database']=database;
  const response=await fetch(new URL('/api/'+path,base),{method:'POST',redirect:'error',headers,
    body:JSON.stringify({...body,account,project}),signal:AbortSignal.timeout(240000)});
  if(!response.ok)throw Error(path+' returned '+response.status);
  return response.json();
}
let result;
if(method==='recall'){
  const hit=await post('evidence/passage',{source_project:project,passage:c.passage},c.database);
  if(!hit.current || !hit.excerpt)throw Error('Prior passage unavailable');
  result={prior:{database:c.database,passage:c.passage,excerpt:hit.excerpt}};
}else if(method==='save'){
  const {id,kind,summary,source,related}=c;
  if(!['hypothesis','idea','next_step','outcome','trial_result'].includes(kind) || !/^[a-z0-9-]+$/.test(id) || !summary || !source)throw Error('Invalid research record');
  const measured=['outcome','trial_result'].includes(kind);
  if(measured && !c.outcome)throw Error('An outcome record requires an observed result');
  const prior=state.prior;
  if(!prior?.passage || (related && !state.receipts?.[related]))throw Error('Missing prior evidence or related record');
  const root='https://researcher.invalid/campaigns/packet-transfer-qwen/';
  const record={campaign:'packet-transfer-qwen',id,kind,summary,source,outcome_status:measured?'reported':'no_result',
    outcome:measured?c.outcome:null,related:related||null,prior_evidence:{database:prior.database,passage:prior.passage}};
  const receipt=await post('document',{kind:'website',url:root+id,title:'Packet-transfer pilot · '+kind+' · '+id,
    text:JSON.stringify(record,null,2),links:related?[root+related]:[]});
  if(!receipt.id || receipt.skipped)throw Error('Record was not ingested');
  result={receipts:{...state.receipts,[id]:receipt.id}};
}else if(method==='ask'){
  const {hits}=await post('evidence/passages',{query:'packet-transfer-qwen',strategy:'full_text',project_filter:project});
  const records=hits.filter(p=>p.excerpt.includes('"campaign": "packet-transfer-qwen"'));
  if(new Set(records.map(p=>p.record)).size!==4)throw Error('Expected all four pilot documents in live search');
  const {selection}=await post('evidence/select',{passages:records.map(p=>p.passage)});
  const {id}=await post('evidence/ask',{selection,question:c.question});
  let answer;
  for(let attempt=0;attempt<45;attempt++){
    answer=await post('evidence/result',{selection,id});
    if(!['queued','running','synthesizing'].includes(answer.state))break;
    await new Promise(resolve=>setTimeout(resolve,3000));
  }
  if(!answer.result?.claims?.length){
    console.log(JSON.stringify({api:'researcher/1',error:{selection,id,state:answer.state,model:answer.result?.model}}));
    process.exit(0);
  }
  result={selection,id,fresh_answer:answer.result};
}else throw Error('Unknown provider method');
console.log(JSON.stringify({api:'researcher/1',result}));
