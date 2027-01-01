import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {graphSearch} from '../src/investigation/investigation-graph.mjs';
import {migrate} from '../src/migrate.mjs';
import {saveDocument} from '../src/ingestion/knowledge.mjs';
import {readConfig} from '../src/config.mjs';
import {investigator,validateInvestigation,compareMeasurements} from '../src/investigation/investigation.mjs';
const config=readConfig(),settings={...config.investigation,enabled:true};
test('director rejects invalid tool bindings and transitions',()=>{
 validateInvestigation(settings,config);
 assert.throws(()=>validateInvestigation({...settings,registry:{bad:{enabled:true,adapter:'bogus'}}},config));
 assert.throws(()=>validateInvestigation({...settings,stages:{...settings.stages,plan:{next:['unknown']}}},config));
});
test('director executes a scoped read, carries evidence into assessment and validates citations',{skip:!process.env.LOOP_TEST_DSN},async()=>{
 const db=new pg.Pool({connectionString:process.env.LOOP_TEST_DSN});
 try{
 await migrate(db);
 const account='paths-'+Date.now();
 await db.query("insert into chats(account,id,project,title,choice) values($1,'a','One','Alpha','include')",[account]);
 await db.query("insert into turns(account,id,turn,role,body) values($1,'a','1','user','Quorum builds on Plugin Host.')",[account]);
 await saveDocument(db,{account,title:'Beta',kind:'website'},{id:'b',url:null,links:[],pages:['Plugin Host contains Researcher.']});
 await db.query("INSERT INTO source_records(account,project,source,native_id) VALUES($1,'Measurements','mongo-states','Researcher')",[account]);
 const version=(await db.query("INSERT INTO source_versions(account,project,source,native_id,content_hash,payload) VALUES($1,'Measurements','mongo-states','Researcher','fixture',$2) RETURNING version",[account,{run:'run-A'}])).rows[0].version;
 await db.query("UPDATE source_records SET current_version=$2 WHERE account=$1 AND project='Measurements'",[account,version]);
 const linked=await graphSearch(db,account,['One','Unassigned','Measurements'],'Quorum','run-A',settings.registry.search_graph);
 assert.deepEqual(linked.paths[0].map(hop=>hop.evidence[0].dataset),['chat','document','mongo-states']);
 assert.equal(linked.paths[0][2].evidence[0].version,version);
 const env={control:db,config:settings,models:config,settings:{},infer:async stage=>{
 if(stage==='quality')return {answersQuestion:true,reason:'The path answers the question.',checks:[{index:0,unsupportedPremise:'',basis:'The path contains both relationships.',sources:['E1']}]};
 if(stage==='understand')return {objective:'Check dependencies',sufficient:'A cited path',clarification:''};
 if(stage==='answer')return {claims:[{kind:'observation',text:'The source asserts two connected relationships.',sources:['E1']}],gap:''};
 return {next:stage==='plan'?'act':'answer',purpose:'verify both hops',tool:'search_graph',project:'One',primary:'Quorum',secondary:'Researcher',metric:''};
 }};
 const task='Were we able to transfer skills from one model to another?';
 const unavailable=await investigator(db,{account,project:'One',task,provider:'local',project_brief:task},{...env,infer:async(stage,prompt)=>{
   assert.equal(stage,'understand');
   assert.equal(prompt.split(task).length,2);
   assert.deepEqual(JSON.parse(prompt.split('\n').at(-1)),{objective:'string',sufficient:'string',clarification:'string'});
   return 'free text';
 }});
 assert.equal(unavailable.stop,'model unavailable');
 assert.match(unavailable.gap,/No new evidence/);
 assert.equal(unavailable.evidence.length,0);
 const missing=await investigator(db,{account,project:'One',task,provider:'local',project_brief:task},{...env,connections:true,infer:async(stage,prompt)=>{
   assert.equal(stage,'plan');
   assert.equal(prompt.split(task).length,2);
   assert.deepEqual(JSON.parse(prompt.split('\n').at(-1)),{task:'string',mechanism:'string',alternative:'string'});
   return null;
 }});
 assert.equal(missing.reason,'Search planning unavailable');
 const result=await investigator(db,{account,project:'One',task:'Find the path',provider:'local'},env);
 assert.equal(result.evidence[0].data.paths[0].length,2);assert.equal(result.claims.length,1);
 const resumed=await investigator(db,{account,project:'One',task:'Continue the path check',resume:result.id},env);
 assert(resumed.evidence.some(e=>e.data.paths?.[0]?.length===2));
 await assert.rejects(investigator(db,{account,project:'Private',task:'Continue',resume:result.id},env),/Checkpoint unavailable/);
 const restricted=await investigator(db,{account,project:'One',task:'Find the path'},{...env,settings:{projectAccess:{One:[]}}});assert.deepEqual(restricted.evidence[0].data.paths,[]);
 await db.query("INSERT INTO link_edits VALUES($1,'name:quorum','builds on','name:plugin host',false)",[account]);
 const dismissed=await investigator(db,{account,project:'One',task:'Find path'},env);assert.deepEqual(dismissed.evidence[0].data.paths,[]);
 }finally{await db.end()}
});
test('typed comparisons require compatible numeric units and populations',()=>{
 const r=(version,score,unit,population)=>({version,payload:{metrics:{score},unit,population}});
 const baseline=r('1',10,'percent','held out');
 assert.equal(compareMeasurements(baseline,r('2',13,'percent','held out'),'score').difference,3);
 assert.equal(compareMeasurements(baseline,r('2',13,'fraction','held out'),'score').difference,null);
 assert.deepEqual(compareMeasurements(baseline,r('2',13,'percent',undefined),'score').missing,['population']);
});
