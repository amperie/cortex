import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import pg from 'pg';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

async function port(){
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const value=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return String(value);
}
const {TEST_DATABASE_URL:connectionString,RESEARCHER_TEST_PYTHON:python}=process.env;
test('Researcher SDK to publications HTTP to Cortex PostgreSQL, REST and MCP',{
  skip:!connectionString||!python,timeout:90000
},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'publication-e2e-'));
  const account=randomUUID(),project='trial',token=randomUUID(),admin=randomUUID();
  const children=[];
  const db=new pg.Pool({connectionString});
  const mcp=new Client({name:'publication-test',version:'1'});
  t.after(async()=>{
    await mcp.close();
    for(const child of children.reverse())if(child.exitCode===null&&child.signalCode===null){
      const done=once(child,'exit');child.kill();await done;
    }
    await db.end();
    await rm(dir,{recursive:true,force:true});
  });
  async function serve(cmd,args,env,ready){
    const child=spawn(cmd,args,{env,stdio:['ignore','ignore','pipe'],windowsHide:true});
    children.push(child);
    let log='';
    child.stderr.on('data',c=>{log=(log+c).slice(-1500);});
    for(let i=0;i<200&&child.exitCode===null;i++){
      try{if((await fetch(ready)).ok)return;}catch{}
      await delay(100);
    }
    throw Error('Service startup failed: '+log);
  }
  const path=join(dir,'index.db'),grants=join(dir,'grants.json');
  const publish=async code=>(await promisify(execFile)(python,['-c',`
import sys
from researcher.publications import Publisher,record
writer=Publisher(sys.argv[1],"lab","study")
def finding(value):
    return record("finding","f",{"statement":value},locator="obs",links=[{"kind":"paper","id":"p","relation":"cites"}])
${code}
print(writer.describe()["generation"])
`,path])).stdout.trim();
  const generation=await publish(`writer.publish([finding("Transfer improved"),record("paper","p",{"title":"Transfer study"},locator="article"),
    record("measurement","m",{"metric":"accuracy","value":0.9,"tracker":"primary","run_id":"r1"},locator="step")],replace=True)`);
  const grant={path,instance:'lab',dataset:'study',generation,sha256:createHash('sha256').update(token).digest('hex')};
  await writeFile(grants,JSON.stringify({grants:[grant]}));
  const upstream=await port(),origin='http://127.0.0.1:'+upstream;
  await serve(python,['-m','uvicorn','web.publications:factory','--factory','--host','127.0.0.1','--port',upstream],
    {...process.env,RESEARCHER_PUBLICATION_GRANTS:grants},origin+'/openapi.json');
  const config=join(dir,'config.json'),apiPort=await port(),url='http://127.0.0.1:'+apiPort;
  const source={account,project,enabled:true,origin,instance:'lab',dataset:'study',generation,tokenEnv:'CORTEX_RESEARCHER_TEST',
    trackers:{primary:{origin:'https://test.invalid',experiment:'7'}}};
  await writeFile(config,JSON.stringify({researcherSources:{lab:source},
    syncSources:{tracking:{account,project,tracking_uri:'https://test.invalid',experiment_id:'7'}}}));
  await serve(process.execPath,['src/server.mjs'],{...process.env,PORT:apiPort,HOST:'127.0.0.1',
    ADMIN_TOKEN:admin,WORKERS:'{}',CORTEX_NO_AUTH:'0',CORTEX_CONFIG:config,DATABASE_URL:connectionString,CORTEX_RESEARCHER_TEST:token},url);
  const post=(args,auth=admin)=>fetch(url+'/api/evidence/publications',{method:'POST',
    headers:{authorization:'Bearer '+auth,'content-type':'application/json'},body:JSON.stringify({account,project,source:'lab',...args})});
  async function read(args){
    const r=await post(args),data=await r.json();
    assert.equal(r.status,200,JSON.stringify(data));
    return data;
  }
  assert.equal((await post({},'invalid')).status,401);
  assert.equal((await post({project:'other'})).status,404);
  assert.deepEqual((await read({source:undefined})).sources,['lab']);
  assert.equal((await post({selection:randomUUID()})).status,400);
  const first=await read({limit:1});
  assert.equal(first.coverage.mode,'snapshot');
  assert.ok(first.next);
  const second=await read(first.next);
  assert.equal(second.coverage.mode,'changes');
  assert.equal(second.coverage.changed,0);
  assert.equal(second.more,false);
  const finding=(await read({query:'improved'})).hits[0];
  const loc={kind:finding.kind,id:finding.id,revision:finding.revision};
  assert.equal((await read({kind:'paper',id:'p'})).currentIncoming[0].relation,'cites');
  assert.equal((await read({kind:'measurement',id:'m'})).mlflow.status,'unresolved');
  const sql=await db.connect();
  try{
    await sql.query('BEGIN');
    await sql.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",[account,project]);
    await sql.query("INSERT INTO source_records(account,project,source,native_id) VALUES($1,$2,'mlflow-runs','r1')",[account,project]);
    await sql.query(`WITH v AS (INSERT INTO source_versions(account,project,source,native_id,content_hash,payload)
      VALUES($1,$2,'mlflow-runs','r1','test','{"kind":"run","experiment":"7"}') RETURNING version)
      UPDATE source_records SET current_version=v.version FROM v WHERE account=$1 AND project=$2 AND native_id='r1'`,[account,project]);
    await sql.query('COMMIT');
  }finally{sql.release();}
  assert.equal((await read({kind:'measurement',id:'m'})).mlflow.status,'linked');
  await publish('writer.publish([finding("Transfer declined")])');
  assert.equal((await post(first.next)).status,409);
  assert.equal((await read(loc)).current,false);
  assert.equal((await read({query:'improved'})).hits.length,0);
  await mcp.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],
    env:{CORTEX_ACCOUNT:account,CORTEX_PROJECT:project,CORTEX_TOKEN:admin,CORTEX_URL:url,CORTEX_CONFIG:config}}));
  const reply=await mcp.callTool({name:'memory_publications',arguments:{source:'lab',query:'declined'}});
  assert.equal(JSON.parse(reply.content[0].text).hits[0].record.fields.statement,'Transfer declined');
  await publish('writer.publish([],withdraw=[("finding","f")])');
  assert.equal((await post(loc)).status,404);
  const withdrawn=await read({query:'declined'});
  assert.equal(withdrawn.hits.length,0);
  assert.equal(withdrawn.coverage.changed,0);
  await publish('writer.publish([],revoke=True)');
  assert.equal((await read({})).coverage.mode,'snapshot');
  await writeFile(grants,'{"grants":[]}');
  assert.equal((await post({})).status,403);
  await writeFile(grants,JSON.stringify({grants:[grant]}));
  assert.equal((await read({})).coverage.mode,'snapshot');
});
