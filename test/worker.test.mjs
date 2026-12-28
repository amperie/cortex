import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, writeFile, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { zipSync, strToU8 } from "fflate";
const exec = promisify(execFile);
test("reconnect purges exclusions before retrying a failed batch or acknowledging policy",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"cortex-policy-")), checkpoint=join(dir,"checkpoint");
  let acks=0;
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const c of req) chunks.push(c);
    const b=JSON.parse(Buffer.concat(chunks));
    if(req.url==="/api/policy" && b.ack) acks++;
    if(req.url==="/api/import") res.statusCode=503;
    res.end(JSON.stringify({revision:"2",effective:"include",projects:[],chats:[{id:"keep",choice:"include"},{id:"drop",choice:"skip"}]}));
  });
  try {
    await new Promise(r=>server.listen(0,"127.0.0.1",r));
    await mkdir(checkpoint+".spool");
    for(const [file,id] of [["00","keep"],["99","drop"]]) await writeFile(join(checkpoint+".spool",file+".json"),
      JSON.stringify({account:"fixture",chat:{id,title:id,project:"P",turns:[{id:"m",role:"user",text:"fixture"}]}}));
    const config=join(dir,"config");
    await writeFile(config,JSON.stringify({url:"http://127.0.0.1:"+server.address().port,checkpoint,feeds:[{kind:"claude-export",account:"fixture",root:dir}]}));
    await assert.rejects(exec(process.execPath,["src/worker.mjs",config,"--once"],{env:{...process.env,WORKER_TOKEN:"fixture"}}));
    assert.deepEqual(await readdir(checkpoint+".spool"),["00.json"]);
    assert.equal(acks,0);
  } finally {server.close();await rm(dir,{recursive:true,force:true});}
});
test("native worker discovers ZIP metadata, uploads selected bodies, applies new policy and replays safely", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cortex-worker-"));
  let rev = "1",
    selection = "skip",
    uploads = 0,
    offline = false;
  const server = createServer(async (req, res) => {
    if (offline) {
      req.socket.destroy();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const b = JSON.parse(Buffer.concat(chunks));
    if (req.url === "/api/discover")
      assert.equal(JSON.stringify(b).includes("sensitive body"), false);
    if (req.url === "/api/import") {
      assert.equal(selection, "include");
      assert.equal(b.turns[0].text, "sensitive body");
      uploads++;
    }
    res.end(
      JSON.stringify({
        revision: rev,
        effective: selection,
        chats: [{ id: "c", choice: selection }],
        projects: [],
      }),
    );
  });
  try {
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const zip = zipSync({
      "conversations.json": strToU8(
        JSON.stringify([
          {
            uuid: "c",
            chat_messages: [
              { uuid: "m", sender: "human", text: "sensitive body" },
            ],
          },
        ]),
      ),
    });
    await writeFile(join(dir, "export.zip"), zip);
    const config = join(dir, "config.json");
    await writeFile(
      config,
      JSON.stringify({
        url: "http://127.0.0.1:" + server.address().port,
        checkpoint: join(dir, "checkpoint"),
        feeds: [{ kind: "claude-export", account: "test", root: dir }],
      }),
    );
    const run = () =>
      exec(process.execPath, ["src/worker.mjs", config, "--once"], {
        env: { ...process.env, WORKER_TOKEN: "test" },
      });
    await run();
    assert.equal(uploads, 0);
    selection = "include";
    rev = "2";
    await run();
    await run();
    assert.equal(uploads, 1);
    offline = true;
    await assert.rejects(run);
    assert.equal((await readdir(join(dir, "checkpoint.spool"))).length, 1);
    offline = false;
    selection = "skip";
    rev = "3";
    await run();
    assert.equal(uploads, 1);
    assert.equal((await readdir(join(dir, "checkpoint.spool"))).length, 0);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test("managed drop folder imports once, pauses, and resumes after a missing mount",async()=>{
  const root=await mkdtemp(join(tmpdir(),"cortex-inbox-"));
  const folder=join(root,"claude");
  let enabled=true,rev="1";
  const uploads=[],health=[];
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const b=JSON.parse(Buffer.concat(chunks));
    if(req.url==="/api/import")uploads.push(...b.turns.map(t=>t.id));
    if(req.url==="/api/health")health.push(b.errors);
    res.end(JSON.stringify({revision:rev,folders:b.inbox&&enabled?[{id:"1",folder:"claude",kind:"claude-export"}]:[],
      chats:[{id:"thread",choice:"include"}],projects:[],effective:"include",replay_generation:0}));
  });
  try{
    await new Promise(r=>server.listen(0,"127.0.0.1",r));
    const config=join(root,"config.json");
    await writeFile(config,JSON.stringify({inboxRoot:root,inboxAccounts:["workspace"],checkpoint:join(root,"state"),
      url:"http://127.0.0.1:"+server.address().port}));
    const run=()=>exec(process.execPath,["src/worker.mjs",config,"--once"],{env:{...process.env,WORKER_TOKEN:"test"}});
    const snapshot=ids=>zipSync({"conversations.json":strToU8(JSON.stringify([{uuid:"thread",
      chat_messages:ids.map(id=>({uuid:id,sender:"human",text:id}))}]))});
    await assert.rejects(run);assert.equal(health.at(-1),1);
    await mkdir(folder);await writeFile(join(folder,"a.zip.partial"),snapshot(["one"]));await run();
    assert.deepEqual(uploads,[]);
    await writeFile(join(folder,"a.zip"),snapshot(["one"]));await run();await run();
    assert.deepEqual(uploads,["one"]);
    enabled=false;rev="2";await writeFile(join(folder,"b.zip"),snapshot(["one","two"]));await run();
    assert.deepEqual(uploads,["one"]);
    enabled=true;rev="3";await run();
    assert.deepEqual(uploads,["one","two"]);assert.equal(health.at(-1),0);
  }finally{server.close();await rm(root,{recursive:true,force:true})}
});
