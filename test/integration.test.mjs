import {mkdtemp,mkdir,writeFile,readFile,rm,truncate} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {promisify} from "node:util";
import {execFile, spawn } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import {createServer} from "node:http";
import {buffer} from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";
test(
  "database receipts, stale policy, skip, erase and reconnect",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const admin = "a".repeat(32),
      worker = "w".repeat(32),
      account = "fixture-" + Date.now();
    const objects=new Map(),dir=await mkdtemp(join(tmpdir(),"cortex-upload-"));
    let deny=false,puts=0;
    const storage=createServer(async(req,res)=>{
      const key=req.url.split("?")[0];
      if(req.method==="PUT"){const bytes=await buffer(req);puts++;if(deny && bytes.toString()==="denied"){res.writeHead(403,{"Content-Type":"application/xml"});return res.end("<Error><Code>AccessDenied</Code><Message>Write denied by fixture</Message></Error>")}objects.set(key,bytes);res.setHeader("ETag",'"test"');}
      else if(req.method==="GET" && objects.has(key)) return res.end(objects.get(key));
      else res.statusCode=404;
      res.end();
    });
    await new Promise(resolve=>storage.listen(0,"127.0.0.1",resolve));
    const settings=join(dir,"config.json");
    await writeFile(settings,JSON.stringify({settings:{CORTEX_MINIO_ENDPOINT:"http://127.0.0.1:"+storage.address().port}}));
    const p = spawn(process.execPath, ["src/server.mjs"], {
      env: {
        ...process.env,
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        PORT: "19821",
        CORTEX_CONFIG:settings,CORTEX_MINIO_ENDPOINT:"",CORTEX_LOG_FILE:join(dir,"server.log"),
        CORTEX_MINIO_ACCESS_KEY:"fixture-access",CORTEX_MINIO_SECRET_KEY:"fixture-secret",
        ADMIN_TOKEN: admin,
        WORKERS: JSON.stringify({
          fixture: { token: worker, accounts: [account] },
        }),
      },
      stdio: "inherit",
    });
    try {
      const base = "http://127.0.0.1:19821";
      for (let i = 0; i < 80; i++) {
        try {
          await fetch(base);
          break;
        } catch {
          await delay(100);
        }
      }
      const post = (route, token, body) =>
        fetch(base + "/api/" + route, {
          method: "POST",
          headers: { Authorization: "Bearer " + token },
          body: JSON.stringify({ account, ...body }),
        });
      const discover = () =>
        post("discover", worker, {
          id: "c",
          title: "private title",
          project: "P",
        }).then((r) => r.json());
      assert.equal((await discover()).effective, "review");
      assert.equal(
        (await post("discover", worker, { account: "other", id: "x" })).status,
        403,
      );
      const rule = (action, scope = "chat") =>
        post("rule", admin, {
          action,
          scope,
          id: scope === "chat" ? "c" : "P",
        });
      const batch = {
        id: "c",
        turns: [{ id: "1", role: "user", text: "private" }],
        complete: true,
      };
      const rev = (await (await rule("include", "project")).json()).revision;
      const source = {kind:"website", url:"https://example.org/plan",title:"Plan",text:"Quorum is the foundation for DARPA."};
      assert.equal((await post("document",worker,source)).status,403);
      const imported = await (await post("document",admin,source)).json();
      assert.ok(imported.id);
      const graph = async()=> (await post("graph",admin,{})).json();
      const inferred=(await graph()).links.find(e=>e.subject==="name:darpa" && e.predicate==="builds on");
      assert.equal(inferred.object,"name:quorum");
      assert.equal(inferred.evidence[0].url,source.url);
      const correction={subject:inferred.subject,predicate:"mentions",object:inferred.object,previous:inferred};
      assert.equal((await post("link",admin,correction)).status,200);
      await post("document",admin,source);
      assert.ok(!(await graph()).links.some(e=>e.predicate==="builds on"));
      assert.ok((await graph()).links.some(e=>e.status==="User-confirmed"));
      await post("document",admin,{...source,text:"Plan revises Brief."});
      assert.ok(!(await graph()).links.some(e=>e.evidence.some(v=>v.text.includes("foundation"))));
      assert.equal((await (await post("passage",admin,{id:imported.id,page:1})).json()).body,"Plan revises Brief.");
      assert.equal(
        (await post("import", worker, { ...batch, revision: rev })).status,
        200,
      );
      assert.equal(
        (await post("import", worker, { ...batch, revision: rev })).status,
        200,
      );
      const bytes=Buffer.from([0,255,65,0]);
      const attachment={id:"c",turn:"1",revision:rev,name:"data.bin",ref:"fixture",status:"stored",base64:bytes.toString("base64")};
      for(let i=0;i<2;i++) assert.equal((await post("attachment",worker,attachment)).status,200);
      const files=(await graph()).files;
      assert.equal(Object.keys(files).length,1);
      const fileKey=Object.values(files)[0].key;
      assert.deepEqual(Buffer.from(await (await post("original",admin,{fileKey})).arrayBuffer()),bytes);
      assert.equal(objects.size,1);
      assert.equal((await post("original",worker,{fileKey})).status,403);
      await rule("skip");
      assert.equal((await post("original",admin,{fileKey})).status,404);
      assert.equal(
        (await post("import", worker, { ...batch, revision: rev })).status,
        409,
      );
      const pg = (await import("pg")).default;
      const db = new pg.Client({
        connectionString: process.env.TEST_DATABASE_URL,
      });
      await db.connect();
      try {
        const count = async () =>
          Number(
            (
              await db.query("SELECT count(*) FROM turns WHERE account=$1", [
                account,
              ])
            ).rows[0].count,
          );
        assert.equal(await count(), 1);
        await rule("include");
        const setMode=async mode=>(await (await post("import-mode",admin,{project:"P",mode})).json()).revision;
        const sample={id:"c",complete:true,turns:[
          {id:"debug",role:"user",text:"Fix the git merge conflict."},
          {id:"result",role:"assistant",text:"The held-out baseline failed to generalize."}
        ]};
        const revision=await setMode("research");
        for(let retry=0;retry<2;retry++) assert.deepEqual((await (await post("import",worker,{...sample,revision})).json()).skipped,["debug"]);
        assert.equal(await count(),2);
        const read=await (await post("conversation",admin,{id:"c"})).json();
        assert.ok(read.summary.some(point=>point.turn==="result"));
        assert.ok(!read.messages.some(m=>m.turn==="debug"));
        const reasons=await db.query("SELECT turn,reason FROM research_import_skips WHERE account=$1",[account]);
        assert.deepEqual(reasons.rows,[{turn:"debug",reason:"Git troubleshooting"}]);
        await post("import",worker,{...sample,revision:await setMode("full")});
        assert.equal(await count(),3);
        await rule("erase", "project");
        for(const table of ["research_import_skips","chat_research_digests"]) assert.equal((await db.query("SELECT 1 FROM "+table+" WHERE account=$1",[account])).rowCount,0);
        assert.equal(await count(), 0);
        assert.equal((await db.query("SELECT 1 FROM attachment_blobs WHERE account=$1",[account])).rowCount,0);
        assert.equal((await discover()).effective, "skip");
        assert.equal(
          (
            await db.query("SELECT title FROM chats WHERE account=$1", [
              account,
            ])
          ).rows[0].title,
          "",
        );
        const folder=await (await post("watched-folders",admin,{device:"fixture",kind:"files",folder:account,enabled:true})).json();
        const policy=await (await post("policy",worker,{inbox:true})).json();
        const file={folderId:folder.id,path:"sub/example.bin",revision:policy.revision,base64:"AP8=",metadata:[{folderId:folder.id,path:"metadata.md",body:"project: Fixtures"}]};
        const saved=await post("folder-file",worker,file);
        assert.equal(saved.status,200);
        const {id:documentId}=await saved.json();
        assert.deepEqual(Buffer.from(await (await post("original",admin,{documentId})).arrayBuffer()),Buffer.from([0,255]));
        const source=(await db.query("SELECT folder_source FROM documents WHERE account=$1 AND id=$2",[account,documentId])).rows[0].folder_source;
        assert.equal(source.project,"Fixtures");
        assert.equal((await post("folder-file",worker,{...file,account:"another-account"})).status,403);
        const watched=join(dir,account),agent=join(dir,"worker.json");
        await mkdir(watched);
        await writeFile(join(watched,"good.md"),"healthy");
        await writeFile(join(watched,"denied.md"),"denied");
        await writeFile(join(watched,"large.bin"),"");
        await truncate(join(watched,"large.bin"),25*1024*1024);
        await writeFile(agent,JSON.stringify({url:base,inboxRoot:dir,inboxAccounts:[account],feeds:[],checkpoint:join(dir,"checkpoint")}));
        const sync=()=>promisify(execFile)(process.execPath,["src/worker.mjs",agent,"--once"],{env:{...process.env,WORKER_TOKEN:worker,CORTEX_LOG_FILE:join(dir,"worker.log")}});
        const health=async()=>(await (await fetch(base+"/api/watched-folders",{headers:{Authorization:"Bearer "+admin}})).json()).folders.find(f=>f.id===folder.id);
        deny=true;
        await assert.rejects(sync(),{code:1});
        const bad=await health();
        assert.deepEqual([bad.errors,bad.upload_errors],[1,1]);
        const log=await readFile(join(dir,"worker.log"),"utf8");
        assert.match(log,/denied.md.*upload.*AccessDenied.*Write denied/);
        assert.match(log,/large.bin.*scan.*exceeds upload limit/);
        assert.match(await readFile(join(dir,"server.log"),"utf8"),/denied.md.*AccessDenied/);
        if(process.env.CORTEX_BROWSER){
          const {stdout}=await promisify(execFile)(process.env.CORTEX_BROWSER,["--headless=new","--disable-gpu","--no-first-run","--disable-background-networking","--user-data-dir="+join(dir,"browser"),"--virtual-time-budget=4000","--dump-dom",base+"/#admin"],{windowsHide:true,timeout:30000});
          assert.match(stdout,/<small>Enabled[^<]*scan errors: 1[^<]*upload failures: 1<\/small>/);
        }
        const previous=puts;
        deny=false;
        await rm(join(watched,"large.bin"));
        await sync();
        const good=await health();
        assert.deepEqual([good.errors,good.upload_errors],[0,0]);
        assert.equal(puts,previous+1);
        const entry={id:"picker",title:"Saved conversation",project:"P",archived:true};
        assert.equal((await post("worker-picker",worker,{chats:[entry]})).status,200);
        assert.deepEqual((await db.query("SELECT chats FROM worker_chat_libraries WHERE device='fixture' AND account=$1",[account])).rows[0].chats,[entry]);
        const registry=await (await fetch(base+'/api/agent-settings',{headers:{Authorization:'Bearer '+admin}})).json();
        const profile=registry.agents.find(a=>a.settings.device==='fixture');
        const settings={...profile.settings,revision:0,pickerEnabled:false,pollSeconds:10};
        assert.equal((await post('agent-settings',admin,settings)).status,200);
        assert.equal((await post('agent-settings',admin,settings)).status,409);
        const applied=await (await post('agent-config',worker,{})).json();
        assert.equal(applied.pickerEnabled,false);assert.equal(applied.pollSeconds,10);
        assert.equal((await fetch(base+'/api/agent-package?device=fixture',{headers:{Authorization:'Bearer '+admin}})).status,200);
      } finally {
        await db.end();
      }
    } finally {
      const stopped = once(p, "exit");
      p.kill();
      await stopped;
      storage.close();
      await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});
    }
  },
);
