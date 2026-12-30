// Run from the Cortex server root with node --input-type=module on stdin.
import {existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import pg from 'pg';
import {catalog,config} from './src/config.mjs';
const modulePath='./src/search/evidence-model.mjs';
const {explainSelection}=await import(existsSync(modulePath)?modulePath:'./src/evidence-model.mjs');
const db=new pg.Pool({connectionString:process.env.DATABASE_URL});
const model=catalog(config);
const route=model.routes['guidance-openai'];
if(route?.provider!=='openai'||route.model!=='chat-latest')throw Error('ChatGPT route unavailable');
// Keep the production task settings and budgets. The route alias is local to this retry.
model.routes={...model.routes,openai:route};
const docs=['real-vs-shuffle','arithmetic-report','cross-family','check-mapping'].map(id=>
  createHash('sha256').update('websitehttps://researcher.invalid/campaigns/packet-transfer-qwen/'+id).digest('hex'));
try{
  const {rows:[job]}=await db.query(`SELECT q.id,q.selection,q.question,q.result,s.account,s.project,s.filters
    FROM evidence_questions q JOIN evidence_sets s ON s.id=q.selection
    WHERE s.account='codex-w11' AND s.project='Unassigned'
    AND q.question=$1 AND q.state='completed'
    AND NOT EXISTS (SELECT FROM evidence_questions other WHERE other.selection=q.selection AND other.id<>q.id)
    AND ARRAY(SELECT p.record FROM hydrated_passages p WHERE p.account=s.account AND p.project=s.project
      AND p.current AND p.passage::text IN (SELECT jsonb_array_elements_text(s.filters->'passages')) ORDER BY p.record)
      = $2::text[] AND jsonb_array_length(s.filters->'passages')=4
    ORDER BY q.created DESC LIMIT 1`,[process.env.PILOT_QUESTION,docs.sort()]);
  if(!job)throw Error('Fresh pilot selection unavailable');
  if(!job.result.claims?.length){
    const lock=await db.query("UPDATE evidence_questions SET state='synthesizing',finished=now() WHERE id=$1 AND state='completed' RETURNING id",[job.id]);
    if(!lock.rowCount)throw Error('Question already in progress');
    let receipt={status:'unavailable'};
    try{
      receipt=await explainSelection(db,model,{...job,inference:'remote'},job.result,undefined,db,{cloudDestinations:['openai']});
    }finally{
      await db.query("UPDATE evidence_questions SET state='completed',result=result || $2::jsonb WHERE id=$1 AND state='synthesizing'",[job.id,{model:receipt,inference:'remote'}]);
    }
  }
  const {rows:[{result}]}=await db.query('SELECT result FROM evidence_questions WHERE id=$1',[job.id]);
  console.log(JSON.stringify({question:job.id,selection:job.selection,model:result.model,claims:result.claims,context:result.context}));
  if(!result.claims?.length)process.exitCode=1;
}finally{await db.end();}
