import test from 'node:test';
import assert from 'node:assert/strict';
import {researcherClient} from '../src/ingestion/researcher.mjs';

const source={origin:'http://127.0.0.1:8000',instance:'lab',dataset:'a',generation:'gen',tokenEnv:'CORTEX_RESEARCHER_TEST'};
process.env.CORTEX_RESEARCHER_TEST='x'.repeat(40);
const meta={instance:'lab',dataset:'a',policy:1,version:'1.0'};
const item={...meta,id:'a',kind:'finding',revision:1,event_id:'gen:1',operation:'upsert',observed:new Date().toISOString(),
  record:{kind:'finding',id:'a',status:'recorded',effective:null,locator:'r',fields:{statement:'test'},links:[]}};
const page={...meta,generation:'gen',items:[item],checked:item.observed,last_complete_inventory:null,
  watermark:1,next:null,complete:true,checkpoint:'mark'};
const read=async (...responses)=>{
  const client=researcherClient(source,async (url,options)=>{
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.authorization,'Bearer '+process.env.CORTEX_RESEARCHER_TEST);
    const reply=responses.shift();
    return reply instanceof Response?reply:Response.json(reply);
  });
  return Array.fromAsync(client.pages(1));
};
test('Researcher v1 checks origin, binding, event identity and payload',async()=>{
  assert.deepEqual(await read(page),[page]);
  assert.throws(()=>researcherClient({...source,tokenEnv:'ADMIN_TOKEN'}));
  for(const origin of ['http://example.com','https://user@example.com','https://example.com/foo'])
    assert.throws(()=>researcherClient({...source,origin}));
  for(const change of [{version:'2.0'},{dataset:'other'},{generation:'new'},{policy:2},{watermark:0},
    {next:'bad'},{items:[{...item,id:'other'}]},{items:[{...item,record:{...item.record,fields:{statement:'s',prompt:'secret'}}}]}])
    await assert.rejects(read({...page,...change}),{code:502});
});
test('Researcher rejects cycles, shifting snapshots, partial errors and missing grants',async()=>{
  const first={...page,next:'p',complete:false,checkpoint:null};
  await assert.rejects(read(first,page),{code:502});
  await assert.rejects(read(first,{...page,items:[],watermark:2}),{code:502});
  for(const code of [403,409,503])await assert.rejects(read(first,new Response(null,{status:code})),{code});
});

import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {migrate} from '../src/migrate.mjs';
import {syncPublications} from '../src/ingestion/publication-index.mjs';

test('atomic reference sync, binding isolation, withdrawals and cursor recovery',{skip:!process.env.TEST_DATABASE_URL},async t=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  t.after(()=>pool.end());
  await migrate(pool);
  const cfg={...source,account:randomUUID(),project:'one',enabled:true};
  const info={...meta,generation:'gen',schema:'publication-v1',operations:['snapshot','changes','resolve'],checked:item.observed};
  const sync=(config,...responses)=>syncPublications(pool,config,async ({db,key,coverage})=>({
    ...coverage,total:(await db.query('SELECT count(*)::int AS n FROM publication_refs WHERE account=$1 AND project=$2 AND binding=$3',key)).rows[0].n
  }),async url=>{
    if(url.pathname.endsWith('describe'))return Response.json(info);
    const value=responses.shift();
    return value instanceof Response?value:Response.json(value);
  });
  assert.equal((await sync(cfg,page)).total,1);
  const other={...cfg,project:'two'};
  assert.equal((await sync(other,page)).total,1);
  const delta={...page,watermark:2,checkpoint:'mark2',items:[{...item,revision:2,event_id:'gen:2',operation:'withdraw',record:null}]};
  await assert.rejects(sync(cfg,{...delta,complete:false,checkpoint:null,next:'more'},new Response(null,{status:503})),{code:503});
  assert.equal((await sync(cfg,{...page,items:[]})).total,1);
  assert.equal((await sync(cfg,delta)).total,0);
  assert.equal((await sync(other,{...page,items:[]})).total,1);
  const reset=await sync(other,new Response(null,{status:409}),{...delta,items:[]});
  assert.equal(reset.total,0);
  assert.equal(reset.mode,'snapshot');
});
