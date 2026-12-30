import {createHash} from 'node:crypto';
import {log} from '../logging.mjs';
import {createGateway} from '../inference/llm-gateway.mjs';
import {ingestWindow} from '../llm-config.mjs';
import {liveAllocation} from '../inference/gpu-control.mjs';
import {analysisPrompt,decisionFor} from '../shadow.mjs';

export function importGateway(pool,config,authorized,profile={},control=pool,local=true,attemptTimeoutMs=15000){
  const destinations=(profile.cloudDestinations??[]).filter(p=>['openai','anthropic'].includes(p));
  return createGateway({pool:control,config,attemptTimeoutMs,cloudCostBounds:{openai:0.05},localEndpoint:process.env.CORTEX_LEASED_CHAT_URL,
    readState:async job=>({authorized:await authorized(pool),allocation:local?await liveAllocation(control,config.gpu):null,
      workspaceDailyUsd:destinations.length?config.tasks[job.task].dailyCloudUsd:0,policies:[destinations]})});
}

// Explicit enrollment follows canary review. Existing projects keep their configured import mode.
export async function classifyBatch(pool,config,profiles,body,effectiveQuery,control=pool,database) {
  if(!profiles?.length || !body.turns?.length)return null;
  const state=async db=>(await db.query(`SELECT effective,import_mode,project,(SELECT revision FROM state WHERE id=1) AS revision
    FROM (${effectiveQuery}) q WHERE account=$1 AND id=$2`,[body.account,body.id])).rows[0];
  const initial=await state(pool);
  const profile=profiles.find(p=>p.account===body.account && p.project===initial?.project);
  if(!profile || initial.import_mode!=='research')return null;
  const authorized=async db=>{
    const s=await state(db);
    return s?.effective==='include'&&s.project===profile.project&&s.revision===body.revision&&s.import_mode==='research';
  };
  if(!await authorized(pool)) throw Object.assign(Error('Selection changed'),{code:409});
  if(!config)throw Object.assign(Error('Awaiting import analysis'),{code:503});
  const gateway=importGateway(pool,config,authorized,profile,control);
  const decisions=new Map(),byId=new Map(body.turns.map(t=>[t.id,t]));
  const missing=[...new Set(body.turns.map(t=>t.parent||t.previousTurn).filter(id=>id&&!byId.has(id)))];
  if(missing.length){
    const {rows}=await pool.query('SELECT turn AS id,right(body,512) AS text FROM turns WHERE account=$1 AND id=$2 AND turn=ANY($3)',[body.account,body.id,missing]);
    for(const row of rows)byId.set(row.id,row);
  }
  async function classifyTurn(t,i){
    if(typeof t.text!=='string'||typeof t.id!=='string'||!['assistant','user'].includes(t.role)) throw Object.assign(Error('Invalid turn'),{code:400});
    const prev=t.parent||t.previousTurn?byId.get(t.parent||t.previousTurn):body.turns[i-1];
    const prompt=analysisPrompt(profile.goals,prev&&{turn:prev.id,text:prev.text.slice(-512)},{turn:t.id,text:t.text});
    const key=createHash('sha256').update(JSON.stringify([body.id,t.id,t.at,prompt,config.tasks.import_relevance,config.routes])).digest('hex');
    const args=[body.account,body.id,t.id,key];
    const lookup=async()=>(await pool.query('SELECT decision FROM import_decisions WHERE (account,id,turn,job_key)=($1,$2,$3,$4)',args)).rows[0]?.decision;
    let decision=await lookup();
    if(!decision && Buffer.byteLength(prompt)+64>config.tasks.import_relevance.maxInputTokens){
      await pool.query(`INSERT INTO import_decisions(account,id,turn,job_key,decision)
        SELECT $1,$2,$3,$4,$5 WHERE EXISTS(SELECT FROM (${effectiveQuery}) q WHERE q.account=$1 AND q.id=$2 AND effective='include'
        AND q.project=$6 AND (SELECT revision FROM state WHERE id=1)=$7)
        ON CONFLICT DO NOTHING`,[...args,{decision:'review',reason:'context limit'},profile.project,body.revision]);
      decision=await lookup();
    }
    if(!decision){
      const result=await gateway({workspace:body.account,id:(database?database+':':'')+'import:'+key+':'+body.revision,sourceVersion:key,task:'import_relevance',prompt,
        accept:v=>Boolean(decisionFor(v,t.text)),commit:async(ledgerDb,v)=>{
          const db=pool===control?ledgerDb:await pool.connect();
          try{
          if(db!==ledgerDb)await db.query("BEGIN");
          await db.query('SELECT revision FROM state WHERE id=1 FOR SHARE');
          if(!await authorized(db))throw Error('Source changed');
          await db.query('INSERT INTO import_decisions VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[...args,decisionFor(v,t.text)]);
          if(db!==ledgerDb)await db.query("COMMIT");
          }catch(e){if(db!==ledgerDb)await db.query("ROLLBACK");throw e;}
          finally{if(db!==ledgerDb)db.release();}
        }});
      if(result.retryable)throw Object.assign(Error('Awaiting import analysis'),{code:503});
      if(result.status==='completed')decision=await lookup();
    }
    if(!profile.queueUnresolved && (!decision || decision.decision==='review'))throw Object.assign(Error(decision?'Import needs review':'Awaiting import analysis'),{code:503});
    if(!decision){
      if(!await authorized(pool))throw Object.assign(Error('Selection changed'),{code:409});
      await pool.query('INSERT INTO import_decisions(account,id,turn,job_key,decision) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[...args,{decision:'review',reason:'No validated model response'}]);
      decision=await lookup();
    }
    decisions.set(t.id,decision);
  }
  const window=ingestWindow(config,control);
  for(let i=0;i<body.turns.length;i+=window){
    const settled=await Promise.allSettled(body.turns.slice(i,i+window).map((t,j)=>classifyTurn(t,i+j)));
    const failure=settled.find(r=>r.status==='rejected');
    if(failure)throw failure.reason;
  }
  log.info('import.classified',{turns:decisions.size});
  return {project:initial.project,items:decisions};
}
