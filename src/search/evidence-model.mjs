import {createGateway} from '../inference/llm-gateway.mjs';
import {liveAllocation} from '../inference/gpu-control.mjs';

import {promptBuilder,summarizeBatches} from './selection-batches.mjs';

async function* selectionRows(pool,job){
  const scope=[job.account,job.project];
  let cursor='0';
  while(true){
    const db=await pool.connect();
    let rows;
    try{
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",scope);
      rows=job.filters?.passages
        ? (await db.query(`SELECT p.passage::text AS id,p.kind AS source,p.record AS native_id,p.part,p.excerpt
           FROM hydrated_passages p WHERE p.account=$1 AND p.project=$2 AND p.passage=ANY($3::bigint[])
           AND p.passage>$4 ORDER BY p.passage LIMIT 48`,[...scope,job.filters.passages,cursor])).rows
        : (await db.query(`SELECT v.version::text AS id,v.source,v.native_id,v.payload AS record
           FROM evidence_set_members m JOIN source_versions v USING(version) JOIN source_records r USING(account,project,source,native_id)
           WHERE m.id=$1 AND r.visible AND v.version>$2 ORDER BY v.version LIMIT 48`,[job.selection,cursor])).rows;
      await db.query('COMMIT');
    }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
    yield* rows;
    if(rows.length<48)return;
    cursor=rows.at(-1).id;
  }
}
export async function explainSelection(pool,config,job,result,localEndpoint,control=pool,profile={}) {
  const task=job.assess?'search_assessment':'answer_synthesis';
  const db=await pool.connect();
  let history,selectionRoute;
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",[job.account,job.project]);
    const rule=profile.selectionModel;
    if(!job.assess && job.inference!=='local' && job.filters?.passages?.length && rule?.documents?.length){
      const {rows:[{allowed}]}=await db.query(`SELECT count(*)=$5 AND bool_and(current AND kind='document' AND record=ANY($4::text[])) AS allowed
        FROM hydrated_passages WHERE account=$1 AND project=$2 AND passage=ANY($3::bigint[])`,
        [job.account,job.project,job.filters.passages,rule.documents,job.filters.passages.length]);
      if(allowed && config.routes[rule.route]?.provider==='openai')selectionRoute=rule.route;
    }
    history=(await db.query("SELECT left(question,900) AS question,left(coalesce((result->'claims')::text,result->>'answer'),1200) AS answer FROM evidence_questions WHERE selection=$1 AND state='completed' AND created<(SELECT created FROM evidence_questions WHERE id=$2) ORDER BY created DESC LIMIT 64",[job.selection,job.id])).rows.reverse();
    await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}

  const scope=[job.account,job.project];
  const available=async client=>{
    if(job.filters?.passages){
      const {rows:[r]}=await client.query('SELECT count(*)::int AS n FROM hydrated_passages WHERE account=$1 AND project=$2 AND passage=ANY($3::bigint[])',[...scope,job.filters.passages]);
      return r.n===job.filters.passages.length;
    }
    // Callers enter a scoped transaction before reading RLS-protected tables.
    const r=await client.query(`SELECT count(*)::int AS n,bool_and(r.visible) AS permitted FROM evidence_set_members m JOIN source_versions v USING(version)
      JOIN source_records r USING(account,project,source,native_id) WHERE m.id=$1`,[job.selection]);
    return r.rows[0].permitted && r.rows[0].n===result.groups.reduce((n,g)=>n+g.count,0);
  };
  const readState=async()=>{
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",scope);
      const authorized=await available(client);
      await client.query('COMMIT');
      const destinations=selectionRoute?['openai']:job.inference==='local'?[]:(profile.cloudDestinations??[]).filter(p=>['openai','anthropic'].includes(p));
      return {authorized,allocation:job.inference==='remote'?null:await liveAllocation(control,config.gpu),
        policies:[destinations],workspaceDailyUsd:destinations.length?config.tasks[task].dailyCloudUsd:0};
    }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  };
  const gateway=createGateway({config,pool:control,localEndpoint,readState,attemptTimeoutMs:30000,cloudCostBounds:{openai:0.05,...job.assess&&Object.fromEntries(config.tasks[task].routes.map(id=>[id,config.routes[id].adminReservationUsd])),...(selectionRoute&&{[selectionRoute]:config.routes[selectionRoute].adminReservationUsd})}});
  const builder=promptBuilder(job,result,history,config.tasks[task].maxInputTokens);
  let processed=0;
  async function* rows(){
    for await(const row of selectionRows(pool,job)){processed++;yield row;}
  }
  const expected=job.filters?.passages?.length??result.groups.reduce((n,g)=>n+g.count,0);
  if(!expected)return {status:'pending',reason:'Selection is empty'};
  let response;
  try{
    response=await summarizeBatches(rows(),builder,async(prompt,accept,sequence)=>{
      const pulse=await pool.query("UPDATE evidence_questions SET finished=now() WHERE id=$1 AND state='synthesizing'",[job.id]);
      if(!pulse.rowCount)throw Error('Investigation is no longer active');
      return gateway({workspace:job.account,task,id:'selection:'+job.id+':'+sequence,
        sourceVersion:job.selection,prompt,accept,selectionRoute,commit:async()=>{}});
    });
  }catch(e){if(e.receipt)return e.receipt;throw e;}
  if(processed!==expected)return {status:'pending',reason:'Selection membership changed'};
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",scope);
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended(jsonb_build_array($1::text,$2::text)::text,0))',scope);
    if(!await available(client))throw Error('Source access changed');
    const context={historyTurns:builder.historyTurns,evidenceRecords:processed,batches:response.leafBatches,reductionLevels:response.reductions};
    const lead={insufficient:'The selected evidence is insufficient to answer this question.',partial:'The selected evidence answers only part of this question.'}[response.assessment];
    const answer=[lead,...response.claims.map(c=>c.text)].filter(Boolean).join('\n\n');
    await client.query("UPDATE evidence_questions SET result=result || $2::jsonb,finished=now() WHERE id=$1 AND state='synthesizing'",
      [job.id,{answer,claims:response.claims,assessment:response.assessment,context}]);
    await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  return {status:response.status,route:response.route};
}
