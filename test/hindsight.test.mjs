import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import pg from "pg";
import {migrate} from "../src/migrate.mjs";
import {recall,reconcile} from "../src/hindsight.mjs";

test("Hindsight ranks documents; Cortex resolves current enrolled messages and purges old revisions", {skip:!process.env.TEST_DATABASE_URL}, async()=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  const dated=[];
  const docs=new Map(), id="hindsight-fixture", account="codex-w11";
  const mock=createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c);
    const body=chunks.length?JSON.parse(Buffer.concat(chunks)):null;
    res.setHeader("Content-Type","application/json");
    if(req.method==="DELETE"){docs.delete(req.url.split("/").pop());return res.end("{}");}
    if(req.url.endsWith("/recall"))return res.end(JSON.stringify({results:[...docs.keys(),"unknown"].map(document_id=>({document_id,text:"untrusted excerpt"}))}));
    for(const item of body.items){docs.set(item.document_id,item.content);if(item.content==="original question")dated.push(item)}
    res.end(JSON.stringify({success:true,async:false,items_count:body.items.length}));
  });
  await new Promise(resolve=>mock.listen(0,"127.0.0.1",resolve));
  process.env.HINDSIGHT_URL="http://127.0.0.1:"+mock.address().port;
  try{
    await migrate(pool);
    await pool.query("INSERT INTO chats(account,id,project,project_name,title,choice) VALUES($1,$2,'fixture','Other','fixture','include')",[account,id]);
    await pool.query("INSERT INTO turns(account,id,turn,role,body,position) VALUES($1,$2,'original-turn','user','original question',0)",[account,id]);
    await reconcile(pool);await reconcile(pool);assert.equal(docs.size,1);
    assert.equal(dated.length,1);assert.equal(dated[0].metadata.time_basis,'first_seen');
    await pool.query("UPDATE turns SET source_time='2021-06-12T09:00:00Z' WHERE account=$1 AND id=$2",[account,id]);
    await reconcile(pool);await reconcile(pool);
    assert.equal(dated.length,2);assert.equal(dated[1].document_id,dated[0].document_id);
    assert.equal(dated[1].timestamp,'2021-06-12T09:00:00.000Z');assert.equal(dated[1].metadata.time_basis,'chat_message');
    const [hit]=await recall(pool,"question",undefined,account);assert.equal(hit.turn,"original-turn");assert.equal(hit.excerpt,"original question");
    await pool.query("UPDATE turns SET body='revised question' WHERE account=$1 AND id=$2",[account,id]);
    assert.deepEqual(await recall(pool,"question",undefined,account),[]);
    await reconcile(pool);assert.deepEqual([...docs.values()],["revised question"]);
    await pool.query("UPDATE chats SET erased=true WHERE account=$1 AND id=$2",[account,id]);
    assert.deepEqual(await recall(pool,"question",undefined,account),[]);await reconcile(pool);assert.equal(docs.size,0);
    const other="reading-library";
    for(const [id,kind,pages] of [["paper","google-drive",["page one","page two"]],["note","markdown",["note text"]]]){
      await pool.query("INSERT INTO documents(account,id,title,kind,pages,folder_source) VALUES($1,$2,$2,$3,$4,$5)",
        [other,id,kind,JSON.stringify(pages),{project:"Reading",metadata:kind==="markdown"?[{path:"metadata.md",body:"folder prose"}]:[]}]);
    }
    await pool.query("INSERT INTO projects VALUES($1,'Experiments','include')",[other]);
    await pool.query("INSERT INTO source_records(account,project,source,native_id) VALUES($1,'Experiments','runs','42')",[other]);
    await pool.query("WITH v AS (INSERT INTO source_versions(account,project,source,native_id,content_hash,payload) VALUES($1,'Experiments','runs','42','h','{\"result\":42}') RETURNING version) UPDATE source_records SET current_version=v.version FROM v WHERE account=$1",[other]);
    await reconcile(pool);
    assert.equal(docs.size,5);
    assert.deepEqual((await recall(pool,"question",undefined,other,"Reading")).map(r=>r.excerpt).sort(),["folder prose","note text","page one","page two"]);
    assert.equal((await recall(pool,"question",undefined,other,"Experiments"))[0].kind,"structured");
    assert.deepEqual(await recall(pool,"question",undefined,account),[]);
    await pool.query("UPDATE source_records SET visible=false WHERE account=$1",[other]);
    assert.deepEqual(await recall(pool,"question",undefined,other,"Experiments"),[]);
    await reconcile(pool);assert.equal(docs.size,4);
    await pool.query("UPDATE chats SET erased=false WHERE account=$1 AND id=$2",[account,id]);
    await pool.query("INSERT INTO chat_files(account,id,turn,ref,name,status) VALUES($1,$2,'original-turn','f','scan.bin','unavailable')",[account,id]);
    await reconcile(pool);
    assert.ok((await recall(pool,"question",undefined,account)).some(r=>r.kind==="attachment" && r.excerpt.includes("scan.bin")));
    await pool.query("UPDATE chats SET choice='skip' WHERE account=$1 AND id=$2",[account,id]);
    assert.deepEqual(await recall(pool,"question",undefined,account),[]);
  }finally{mock.close();await pool.end();}
});
