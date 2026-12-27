import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import pg from "pg";
import {migrate} from "../src/migrate.mjs";
import {recall,reconcile} from "../src/hindsight.mjs";

test("Hindsight ranks documents; Cortex resolves current enrolled messages and purges old revisions", {skip:!process.env.TEST_DATABASE_URL}, async()=>{
  const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  const docs=new Map(), id="hindsight-fixture", account="codex-w11";
  const mock=createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c);
    const body=chunks.length?JSON.parse(Buffer.concat(chunks)):null;
    res.setHeader("Content-Type","application/json");
    if(req.method==="DELETE"){docs.delete(req.url.split("/").pop());return res.end("{}");}
    if(req.url.endsWith("/recall"))return res.end(JSON.stringify({results:[...docs.keys(),"unknown"].map(document_id=>({document_id,text:"untrusted excerpt"}))}));
    for(const item of body.items)docs.set(item.document_id,item.content);
    res.end(JSON.stringify({success:true,async:false,items_count:body.items.length}));
  });
  await new Promise(resolve=>mock.listen(0,"127.0.0.1",resolve));
  process.env.HINDSIGHT_URL="http://127.0.0.1:"+mock.address().port;
  try{
    await migrate(pool);
    await pool.query("INSERT INTO chats(account,id,project,project_name,title) VALUES($1,$2,'fixture','NURESA','fixture')",[account,id]);
    await pool.query("INSERT INTO turns(account,id,turn,role,body,position) VALUES($1,$2,'original-turn','user','original question',0)",[account,id]);
    await pool.query("INSERT INTO hindsight_chats VALUES($1,$2)",[account,id]);
    await reconcile(pool);await reconcile(pool);assert.equal(docs.size,1);
    const [hit]=await recall(pool,"question");assert.equal(hit.turn,"original-turn");assert.equal(hit.excerpt,"original question");
    await pool.query("UPDATE turns SET body='revised question' WHERE account=$1 AND id=$2",[account,id]);
    assert.deepEqual(await recall(pool,"question"),[]);
    await reconcile(pool);assert.deepEqual([...docs.values()],["revised question"]);
    await pool.query("UPDATE chats SET erased=true WHERE account=$1 AND id=$2",[account,id]);
    assert.deepEqual(await recall(pool,"question"),[]);await reconcile(pool);assert.equal(docs.size,0);
  }finally{mock.close();await pool.end();}
});
