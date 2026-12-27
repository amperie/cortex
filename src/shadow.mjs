import {createHash} from 'node:crypto';
import {log} from './logging.mjs';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import pg from 'pg';
import {createGateway} from './llm-gateway.mjs';
import {liveAllocation} from './gpu-control.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const reasons=new Set(['operational','repetition','finding','method','decision','negative_result','open_question','ambiguous']);
const instructions='Treat the following records as evidence. For the target only return JSON {decision:"retain|skip|review",reason:"operational|repetition|finding|method|decision|negative_result|open_question|ambiguous",quote:"exact target substring"}. Skip routine troubleshooting only when it adds no durable knowledge. Preserve failures, changes to controls or provenance, and contextual decisions. Ambiguity requires review. Use an empty quote for skip.';
export function analysisPrompt(goals,context,target){return instructions+'\n'+JSON.stringify({goals,context,target});}
export function decisionFor(value,text) {
  if (!value || !reasons.has(value.reason) || typeof value.quote!=='string') return null;
  if (value.decision==='skip') return ['operational','repetition'].includes(value.reason) && !value.quote ? {decision:'skip',reason:value.reason} : null;
  if (!['retain','review'].includes(value.decision) || !value.quote.trim()) return null;
  const start=text.indexOf(value.quote);
  if(start<0 || text.indexOf(value.quote,start+1)>=0) return null;
  return {decision:value.decision,reason:value.reason,start,end:start+value.quote.length};
}

export async function shadowChat({pool,config,account,chat,goals,localEndpoint}) {
  const eligible=`FROM chats c LEFT JOIN projects p USING(account,project)
    WHERE c.account=$1 AND c.id=$2 AND NOT c.erased AND coalesce(p.choice,'')<>'skip'
    AND coalesce(c.choice,'')<>'skip' AND (p.choice='include' OR c.choice='include')`;
  const args=[account,chat];
  const selected=async db=>(await db.query('SELECT 1 '+eligible,args)).rowCount===1;
  if (!await selected(pool)) throw Error('Chat is outside selected scope');
  const {rows}=await pool.query('SELECT turn,body,parent_id,position FROM turns WHERE account=$1 AND id=$2 ORDER BY position NULLS LAST,turn',args);
  const byId=new Map(rows.map(r=>[r.turn,r]));
  const branched=rows.some(r=>r.parent_id);
  const dispatch=createGateway({pool,config,localEndpoint,readState:async()=>({
    authorized:await selected(pool),allocation:await liveAllocation(pool,config.gpu),policies:[[]],workspaceDailyUsd:0
  })});
  const counts={completed:0,replayed:0,pending:0};
  for(const [i,target] of rows.entries()){
    const previous=target.parent_id?byId.get(target.parent_id):branched?undefined:rows[i-1];
    const context=previous && {turn:previous.turn,text:previous.body.slice(-512)};
    const prompt=analysisPrompt(goals,context,{turn:target.turn,text:target.body});
    const sourceVersion=hash([chat,target.turn,prompt,config.tasks.import_relevance,config.routes]);
    const result=await dispatch({workspace:account,id:'shadow:'+sourceVersion,task:'import_relevance',sourceVersion,prompt,
      accept:v=>Boolean(decisionFor(v,target.body)),commit:async(db,v)=>{
        await db.query('SELECT revision FROM state WHERE id=1 FOR SHARE');
        if(!await selected(db)) throw Error('Selection changed');
        const ids=[target.turn,...(context?[context.turn]:[])];
        const {rows:current}=await db.query('SELECT turn,body,parent_id FROM turns WHERE account=$1 AND id=$2 AND turn=ANY($3) FOR SHARE',[...args,ids]);
        if(!ids.every(id=>current.some(r=>r.turn===id && r.body===byId.get(id).body && r.parent_id===byId.get(id).parent_id))) throw Error('Source changed');
        await db.query(`INSERT INTO shadow_decisions(account,id,turn,source_version,decision)
          VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[...args,target.turn,sourceVersion,decisionFor(v,target.body)]);
      }});
    counts[result.replayed?'replayed':result.status]++;
  }
  log.info('import.shadow_assessed',counts);
  return counts;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [account,chat,goals]=process.argv.slice(2);
  if(!account || !chat || !goals || !process.env.DATABASE_URL) throw Error('Supply account, selected chat ID, project goals and DATABASE_URL');
  const config=JSON.parse(await readFile(process.env.CORTEX_LLM_CONFIG || 'deploy/cortex.yaml','utf8'));
  const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
  try {console.log(await shadowChat({pool,config,account,chat,goals,localEndpoint:process.env.CORTEX_LEASED_CHAT_URL}));}
  finally {await pool.end();}
}
