import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverConnections} from '../src/investigation/connections.mjs';
import {readConfig} from '../src/config.mjs';
const hits=['a','a','b'].map((record,i)=>({record,kind:'document',project:'Unassigned',passage:String(i+1)}));
const candidate={source:'S1',observation:'The host owns navigation.',transfer:'Use stable navigation.',limit:'Different extension interface.',action:'Test two providers.'};
function run({supported=true,stale=false}={}){
 let opens=0;
 return discoverConnections({brief:'Design navigation',config:readConfig().investigation.connections,notes:async()=>[],search:async()=>({hits}),
 open:async()=>({current:!(stale&&++opens>2),excerpt:'The host owns navigation across all views.'}),
 infer:async(stage,schema,_prompt,accept)=>{
 const v=schema.properties.task?{task:'host navigation',mechanism:'common controls',alternative:'extension views'}:
 schema.properties.connections?{connections:[candidate]}:{checks:[{source:'S1',supported,useful:true,reason:'Specific cited rule.'}]};
 return accept(v)?v:undefined;
 }});
}
test('merges distinct records and opens supporting evidence',async()=>{
 const r=await run();assert.equal(r.considered.length,2);assert.equal(r.connections[0].citation.passage,'1');
});
test('rejects unsupported analogies and evidence lost after review',async()=>{
 assert.equal((await run({supported:false})).connections.length,0);
 assert.equal((await run({stale:true})).connections.length,0);
});
import {connectionStore} from '../src/investigation/connection-store.mjs';
import {migrate} from '../src/migrate.mjs';
import {saveDocument} from '../src/ingestion/knowledge.mjs';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
test('owner feedback is isolated, resumable as a rationale, and withdrawn when the evidence disappears',{skip:!process.env.LOOP_TEST_DSN},async()=>{
 const db=new pg.Pool({connectionString:process.env.LOOP_TEST_DSN}),account=randomUUID();
 try{
  await migrate(db);await saveDocument(db,{account,title:'Precedent',kind:'pdf'},{id:'example',url:null,links:[],pages:['A shared host renders the stages.']});
  const {rows:[ref]}=await db.query("select project,kind,record,passage::text,excerpt as quote from hydrated_passages where account=$1 and kind='document'",[account]);
  const base={account,project:'Case'},store=b=>connectionStore(db,db,{...base,...b},{},'live');
  const item={citation:ref};const id=await store({}).candidate('Decision',null,item);
  await assert.rejects(store({account:'other',id,action:'save',rationale:'Private'}).feedback(),/unavailable/);
  await store({id,action:'save',rationale:'Reusable navigation'}).feedback();
  assert.equal((await store({action:'list'}).feedback()).saved.length,1);
  assert.deepEqual(await store({}).notes(ref),['Reusable navigation']);
  await store({id,action:'dismiss',rationale:''}).feedback();
  assert.equal(await store({}).candidate('Decision',null,item),undefined);
  await store({id,action:'save',rationale:'Reconsidered'}).feedback();
  await db.query('DELETE FROM documents WHERE account=$1',[account]);
  assert.deepEqual((await store({action:'list'}).feedback()).saved,[]);
 }finally{await db.end()}
});
