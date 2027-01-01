import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import pg from 'pg';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {migrate} from '../src/migrate.mjs';
import {parseRecordId,recordId} from '../src/search/classified-evidence.mjs';

test('evidence identities keep opaque project, chat and turn IDs distinct',()=>{
  assert.deepEqual(parseRecordId(recordId('chat','a:b','x/y')),['chat','a:b','x/y']);
  for(const value of [null,{},'{}','["chat","x"]','["doc",""]','["toString","bad"]'])
    assert.throws(()=>parseRecordId(value),{code:400});
});

test('mixed-project discussion is accessible from its filed project, subject to source grants and current revision',
  {skip:!process.env.TEST_DATABASE_URL,timeout:90000},async t=>{
    const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
    t.after(()=>pool.end());
    await migrate(pool);
    const account=randomUUID(),token=randomUUID();
    await pool.query("INSERT INTO projects(account,project,choice) SELECT $1,p,'include' FROM unnest(ARRAY['Atlas','Beacon','Restricted']) p",[account]);
    await pool.query("INSERT INTO chats(account,id,project,title,choice) VALUES($1,'mixed','Atlas','Weekly review','include')",[account]);
    for(const [n,text] of ['Release Atlas','Deploy Thursday','Beacon latency result','Measured 125 ms','Back to Atlas','Keep Thursday'].entries())
      await pool.query('INSERT INTO turns(account,id,turn,position,role,body) VALUES($1,\'mixed\',$2,$3,$4,$5)',[account,String(n),n,n%2?'assistant':'user',text]);
    const dir=await mkdtemp(join(tmpdir(),'cortex-classification-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const config=join(dir,'config.yaml');
    await writeFile(config,JSON.stringify({accounts:{[account]:{projectAccess:{Beacon:['Atlas'],Atlas:['Beacon'],Restricted:['Beacon'],Reader:['Atlas']}}}}));
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
    const url='http://127.0.0.1:'+port;
    const server=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,CORTEX_CONFIG:config,DATABASE_URL:process.env.TEST_DATABASE_URL,
      ADMIN_TOKEN:token,WORKERS:'{}',HOST:'127.0.0.1',PORT:String(port),CORTEX_HINDSIGHT_READ_ONLY:'1'},stdio:'ignore'});
    const closed=once(server,'exit');
    t.after(async()=>{server.kill();await closed});
    for(let i=0;i<120;i++){if(await fetch(url).then(r=>r.ok).catch(()=>false))break;await delay(100)}
    const post=(op,data)=>fetch(url+'/api/'+op,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({account,project:'Atlas',...data})});
    const read=async(data)=>{const response=await post('evidence/classified',data);assert.equal(response.status,200);return response.json()};
    const {items}=await read({kind:'conversation',project_filter:'Atlas'});
    assert.equal(items.length,3);
    const entry=items.find(item=>item.excerpt.includes('Beacon latency'));
    assert.equal((await post('evidence/classified',{asOf:'2000-01-01'})).status,400);
    const correction=await post('classification-review',{id:entry.id,revision:entry.revision,action:'assign',targetProject:'Beacon'});
    assert.equal(correction.status,200);
    const query={kind:'conversation',project_filter:'Beacon'};
    const result=await read(query);
    assert.equal(result.items.length,1);
    const hit=result.items[0];assert.equal(hit.sourceProject,'Atlas');assert.equal(hit.basis,'owner');
    const client=new Client({name:'classified-contract-test',version:'1'});
    await client.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env:{CORTEX_URL:url,CORTEX_TOKEN:token,CORTEX_PROJECT:'Atlas',CORTEX_ACCOUNT:account}}));
    t.after(()=>client.close());
    const reply=await client.callTool({name:'memory_find_classified',arguments:query});
    assert.ok(!reply.isError,reply.content[0].text);assert.deepEqual(JSON.parse(reply.content[0].text),result);
    const summary=await read({summary:true});
    assert.equal(summary.counts.total,3);
    assert.equal(summary.counts.pending,3);
    assert.equal((await read({summary:true,excludeCurrent:true})).counts.total,1);
    assert.equal((await read({summary:true,project:'Restricted'})).counts.total,0);
    assert.equal((await post('evidence/classified',{summary:true,query:'x'})).status,400);
    const totals=await client.callTool({name:'memory_find_classified',arguments:{summary:true}});
    assert.deepEqual(JSON.parse(totals.content[0].text),summary);
    const detail={id:hit.id,revision:hit.revision};
    assert.deepEqual((await read(detail)).items[0].turns.map(t=>t.text),['Beacon latency result','Measured 125 ms']);
    const passages=(await read(detail)).items[0].passages.map(x=>x.passage);
    const preview=await (await post('evidence/discussions',{passages})).json();
    assert.equal(preview.segments.length,1);
    const graph=async project=>{
      const res=await post('evidence/passages',{strategy:'graph',query:'125',project});
      assert.equal(res.status,200);return res.json();
    };
    const atlas=await graph('Atlas');
    assert.equal(atlas.matches,1);
    assert.ok(atlas.nodes.every(n=>n.kind!=='chat'));
    assert.deepEqual(atlas.nodes.find(n=>n.hit).section.revision,preview.segments[0].revision);
    const reader=await graph('Reader');
    assert.equal(reader.matches,0);
    assert.equal(reader.total,4);
    assert.ok(!JSON.stringify(reader).includes('125 ms'));
    assert.equal((await post('evidence/passages',{strategy:'graph',project:'Reader',graphProjects:['Atlas','Beacon']})).status,403);
    const empty=await (await post('evidence/passages',{strategy:'graph',graphProjects:[]})).json();
    assert.deepEqual(empty.nodes,[]);assert.deepEqual(empty.selectedProjects,[]);
    const segment={passages,mode:'segment',revision:preview.segments[0].revision};
    const transcript=await (await post('evidence/discussions',segment)).json();
    assert.deepEqual(transcript.segments[0].turns.map(t=>t.body),['Beacon latency result','Measured 125 ms']);
    assert.equal((await post('evidence/discussions',{...segment,project:'Restricted',mode:'chat'})).status,404);
    assert.equal((await post('evidence/discussions',{...segment,account:'other'})).status,404);
    assert.equal((await read({...query,project:'Restricted'})).items.length,0);
    assert.equal((await post('evidence/classified',{...detail,project:'Restricted'})).status,404);
    await pool.query("UPDATE turns SET body='Corrected 150 ms' WHERE account=$1 AND id='mixed' AND turn='3'",[account]);
    assert.equal((await post('evidence/classified',detail)).status,409);
    await pool.query("UPDATE chats SET choice='skip' WHERE account=$1 AND id='mixed'",[account]);
    assert.equal((await post('evidence/classified',detail)).status,404);
    assert.equal((await read({summary:true})).counts.total,0);
    assert.equal((await post('evidence/discussions',segment)).status,404);
  });
