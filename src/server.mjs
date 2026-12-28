import { digest,refreshDigest,skipReason } from "./research.mjs";
import http from "node:http";
import {log} from './logging.mjs';
import {gpuStatus,setGpu} from "./gpu-control.mjs";
import {evidenceRequest,investigateNext} from "./evidence.mjs";
import {explainSelection} from "./evidence-model.mjs";
import {classifyBatch} from "./selective-import.mjs";
import {validate as validateLlmConfig} from "./llm-config.mjs";
import { readFile } from "node:fs/promises";
import { createHash,timingSafeEqual } from "node:crypto";
import {importDocument} from "./document-import.mjs";
import {inventory,importControl} from "./import-inventory.mjs";
import pg from "pg";
import { recall, reconcile } from "./hindsight.mjs";
import { zipSync } from "fflate";
import { reserve,storeOriginal,readOriginal,collectOrphans } from "./file-store.mjs";
import { migrate } from "./migrate.mjs";
import { graph, editLink } from "./knowledge.mjs";

const { DATABASE_URL, ADMIN_TOKEN, WORKERS } = process.env;
if (!DATABASE_URL || !ADMIN_TOKEN || !WORKERS)
  throw Error("Configure DATABASE_URL, ADMIN_TOKEN and WORKERS");
const devices = JSON.parse(WORKERS);
const tokens = [ADMIN_TOKEN, ...Object.values(devices).map((d) => d.token)];
if (
  tokens.some((t) => typeof t !== "string" || t.length < 24) ||
  new Set(tokens).size !== tokens.length
)
  throw Error("Use distinct secrets of at least 24 characters");
const llmConfig=process.env.CORTEX_LLM_CONFIG && validateLlmConfig(JSON.parse(await readFile(process.env.CORTEX_LLM_CONFIG,"utf8")));
const pool = new pg.Pool({ connectionString: DATABASE_URL });
const analysisProfiles=process.env.CORTEX_ANALYSIS_PROFILES?JSON.parse(await readFile(process.env.CORTEX_ANALYSIS_PROFILES,'utf8')):[];
await migrate(pool);
let investigationRunning=false;
async function runInvestigations(){
  if(investigationRunning)return;
  investigationRunning=true;
  const explain=llmConfig && process.env.CORTEX_EVIDENCE_SYNTHESIS==='1'
    ? (job,result)=>explainSelection(pool,llmConfig,job,result,process.env.CORTEX_LEASED_CHAT_URL) : undefined;
  try {while(await investigateNext(pool,explain)) {}}
  catch {log.warn('investigation.retry_pending');}
  finally {investigationRunning=false;}
}
setInterval(runInvestigations,15000).unref();
if(llmConfig) await pool.query("INSERT INTO llm_gpu_control(gpu_uuid) VALUES($1) ON CONFLICT DO NOTHING",[llmConfig.gpu]);
async function sweepObjects() {
  try {await collectOrphans(pool);} catch {log.warn('objects.cleanup_pending');}
  finally {setTimeout(sweepObjects,60000).unref();}
}
void sweepObjects();
if (process.env.HINDSIGHT_URL && process.env.CORTEX_HINDSIGHT_READ_ONLY!=='1') {
  async function syncMemory() {
    try { await reconcile(pool); }
    catch { log.warn('hindsight.reconciliation_pending'); }
    finally { setTimeout(syncMemory,60000).unref(); }
  }
  void syncMemory();
}
const openUi = process.env.CORTEX_OPEN_UI_ORIGIN ? new URL(process.env.CORTEX_OPEN_UI_ORIGIN) : null;
const ui = (await readFile(new URL("./ui.html", import.meta.url),"utf8")).replace('data-open-ui="false"', 'data-open-ui="' + Boolean(openUi) + '"');
const icon = await readFile(new URL("./cortex-icon.png", import.meta.url));
const navigatorScript = await readFile(new URL("./navigator.js", import.meta.url));
const evidenceScript = await readFile(new URL("./evidence-ui.js",import.meta.url));
const inventoryPage=await readFile(new URL("./imports.html",import.meta.url));
const extensionZip = zipSync(Object.fromEntries(await Promise.all(
  ["manifest.json","popup.html","popup.js","icon16.png","icon48.png","icon128.png"].map(async name=>[name,await readFile(new URL("../extension/"+name,import.meta.url))])
)));
const waiters = new Set();
const eq = (a, b) =>
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const fail = (code) => {
  throw Object.assign(Error(), { code });
};
const str = (s, max = 512) =>
  typeof s === "string" && s.length > 0 && s.length <= max && !s.includes("\0");
const query = `SELECT c.*,p.choice AS project_choice,coalesce(r.mode,'full') AS import_mode,
 CASE WHEN c.erased OR p.choice='skip' OR c.choice='skip' THEN 'skip'
 WHEN c.choice='include' OR p.choice='include' THEN 'include' ELSE 'review' END AS effective
 FROM chats c LEFT JOIN projects p USING(account,project) LEFT JOIN research_import_profiles r USING(account,project)`;
// Keep unknown URLs and query strings out of logs.
const apiRoutes=new Set(('watch health policy local-inference catalog inventory import-control graph link document passage original recall conversation '+
  'analysis-review import-mode rule discover import attachment evidence/search evidence/passages evidence/passage evidence/get '+
  'evidence/select evidence/members evidence/ask evidence/result').split(' ').map(name=>'/api/'+name));
http
  .createServer(async (req, res) => {
    const route=req.url.split('?')[0];
    if(route.startsWith('/api/')){
      const operation=apiRoutes.has(route)?route:'unknown';
      const started=performance.now();
      res.once('finish',()=>{
        const status=res.statusCode;
        const routine=['/api/watch','/api/health','/api/policy','/api/evidence/result'].includes(operation);
        const write=status>=500?log.error:status>=400?log.warn:routine?log.debug:log.info;
        write('api.request',{operation,status,ms:Math.round(performance.now()-started)});
      });
    }
    const send = (code, data) => {
      res.writeHead(code, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    let db;
    try {
      const path = req.url;
      if(req.method==='GET' && path==='/imports'){
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'});
        return res.end(inventoryPage);
      }
      if(req.method==='GET' && path==='/evidence-ui.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(evidenceScript);}
      if (req.method === "GET" && path === "/cortex-web-import.zip") {
        res.writeHead(200, {"Content-Type":"application/zip","Content-Disposition":"attachment; filename=cortex-web-import.zip"});
        return res.end(extensionZip);
      }
      if (req.method === "GET" && path === "/navigator.js") {
        res.writeHead(200, {"Content-Type":"text/javascript"});
        return res.end(navigatorScript);
      }
      if (req.method === "GET" && path === "/cortex-icon.png") {
        res.writeHead(200, { "Content-Type": "image/png" });
        return res.end(icon);
      }
      if (req.method === "GET" && path === "/") {
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Frame-Options": "DENY",
        });
        return res.end(ui);
      }
      const auth = req.headers.authorization || "";
      const openBrowser = openUi && !auth && req.headers.host === openUi.host && (
        (req.method === "GET" && ["/api/catalog","/api/local-inference"].includes(path) &&
         (!req.headers.origin || req.headers.origin===openUi.origin) && req.headers["sec-fetch-site"]!=="cross-site") ||
        (req.method === "POST" && (path.startsWith("/api/evidence/") ||
         ["/api/import-mode","/api/rule","/api/conversation","/api/recall","/api/analysis-review","/api/local-inference",
          "/api/graph","/api/link","/api/document","/api/passage","/api/original"].includes(path)) && req.headers.origin === openUi.origin &&
         req.headers["content-type"]?.split(";")[0] === "application/json")
      );
      const admin = openBrowser || eq(auth, "Bearer " + ADMIN_TOKEN);
      const device = Object.entries(devices).find(([, d]) =>
        eq(auth, "Bearer " + d.token),
      );
      if (!admin && !device) fail(401);
      if(req.method==='GET' && path.split('?')[0]==='/api/inventory'){
        if(!eq(auth,'Bearer '+ADMIN_TOKEN))fail(403);
        return send(200,await inventory(pool,new URL(path,'http://localhost').searchParams,query));
      }
      if(path==="/api/local-inference"){
        if(!admin) fail(403);
        if(!llmConfig) fail(404);
        if(req.method==="GET") return send(200,await gpuStatus(pool,llmConfig));
      }
      if (device?.[1].documentImport === true && path !== "/api/document") fail(403);
      if (req.method === "GET" && path.startsWith("/api/watch?") && device) {
        const wanted = new URL(path, "http://localhost").searchParams.get(
          "revision",
        );
        // Register before querying so a commit between the check and wait cannot be lost.
        let wake;
        const signal = new Promise((resolve) => {
          wake = resolve;
        });
        waiters.add(wake);
        const timer = setTimeout(wake, 25000);
        res.on("close", wake);
        try {
          const current = (
            await pool.query("SELECT revision FROM state WHERE id=1")
          ).rows[0].revision;
          if (current === wanted) await signal;
          if (!res.destroyed) send(200, {});
        } finally {
          clearTimeout(timer);
          waiters.delete(wake);
        }
        return;
      }
      if (req.method === "GET" && path === "/api/catalog" && admin) {
        return send(200, {
          chats: (await pool.query("SELECT q.*, (SELECT count(*)::int FROM turns t WHERE t.account=q.account AND t.id=q.id) AS message_count FROM ("+query+") q ORDER BY account,project,id"))
            .rows,
          workers: (await pool.query("SELECT * FROM workers ORDER BY device"))
            .rows,
          feeds: (
            await pool.query("SELECT * FROM feeds ORDER BY device,account")
          ).rows,
          projects: (await pool.query("SELECT * FROM projects")).rows,
          documentScopes: (await pool.query("SELECT DISTINCT account,'Unassigned' AS project FROM documents")).rows,
        });
      }
      if (req.method !== "POST") fail(404);
      const knowledge = ["/api/graph","/api/link","/api/document","/api/passage","/api/original"].includes(path);
      if (knowledge && !admin && !(path === "/api/document" && device?.[1].documentImport === true)) fail(403);
      let size = 0,
        parts = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (path === "/api/attachment" && device ? 34_000_000 : path === "/api/document" ? 14_100_000 : 2_000_000)) fail(413);
        parts.push(chunk);
      }
      let b;
      try {
        b = JSON.parse(Buffer.concat(parts));
      } catch {
        fail(400);
      }
      if(path==="/api/local-inference" && b) return send(200,await setGpu(pool,llmConfig,b));
      if (!b || !str(b.account)) fail(400);
      if(path==='/api/import-control'){
        if(!eq(auth,'Bearer '+ADMIN_TOKEN))fail(403);
        if(['pdf','website'].includes(b.kind) && b.action==='replay' && str(b.id))
          return send(200,await importDocument(pool,{account:b.account},b.id));
        const receipt=await importControl(pool,b,query);
        if(b.kind==='chat')for(const wake of waiters)wake();
        return send(200,receipt);
      }
      if(path==='/api/analysis-review'){
        if(!admin)fail(403);
        if(!str(b.project))fail(400);
        if(b.action){
          if(!['keep','skip'].includes(b.action)||!str(b.id)||!str(b.turn)||!str(b.jobKey,64))fail(400);
          const decision=b.action==='keep'?{decision:'retain',reason:'operator'}:{decision:'skip',reason:'operator'};
          const {rowCount}=await pool.query(`UPDATE import_decisions d SET decision=$6 FROM (${query}) q
            WHERE (q.account,q.id)=(d.account,d.id) AND q.effective='include' AND q.project=$2 AND
            (d.account,d.id,d.turn,d.job_key)=($1,$3,$4,$5) AND d.decision->>'decision'='review'`,
            [b.account,b.project,b.id,b.turn,b.jobKey,decision]);
          if(!rowCount)fail(409);
        }
        const args=[b.account,b.project];
        const eligible=`FROM import_decisions d JOIN (${query}) q USING(account,id)
          WHERE d.account=$1 AND q.project=$2 AND q.effective='include'`;
        const counts=(await pool.query(`SELECT d.decision->>'decision' AS decision,count(*)::int AS count ${eligible} GROUP BY 1`,args)).rows;
        const review=(await pool.query(`SELECT d.id,d.turn,d.job_key AS "jobKey",d.decision->>'reason' AS reason ${eligible}
          AND d.decision->>'decision'='review' ORDER BY d.id,d.turn LIMIT 100`,args)).rows;
        return send(200,{counts,review});
      }
      if(path.startsWith('/api/evidence/')){
        if(!admin) fail(403);
        const operation=path.slice('/api/evidence/'.length);
        const result=await evidenceRequest(pool,operation,b);
        if(operation==='ask') void runInvestigations();
        return send(operation==='ask'?202:200,result);
      }
      if (!admin && !device[1].accounts.includes(b.account)) fail(403);
      if(path==="/api/original") {
        if(b.documentId ? !str(b.documentId) : !/^\d{1,19}$/.test(b.fileKey)) fail(400);
        const select="SELECT o.bytes,o.sha256,o.object_id,k.bucket,k.version ";
        const {rows}=await pool.query(b.documentId ? select+`FROM documents d JOIN attachment_blobs o ON (o.account,o.sha256)=(d.account,d.original_sha256)
          LEFT JOIN file_objects k ON k.id=o.object_id WHERE d.account=$1 AND d.id=$2` :
          select+`FROM chat_files f JOIN attachment_blobs o USING(account,sha256) JOIN (${query}) c USING(account,id)
          LEFT JOIN file_objects k ON k.id=o.object_id WHERE f.account=$1 AND f.file_key=$2 AND c.effective='include'`,[b.account,b.documentId || b.fileKey]);
        if(!rows.length) fail(404);
        const original=await readOriginal(rows[0]);
        res.writeHead(200,{"Content-Type":"application/octet-stream","Content-Disposition":"attachment","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
        return res.end(original);
      }
      if (path === "/api/passage") {
        if (!str(b.id) || !Number.isInteger(b.page) || b.page < 1 || b.page > 500) fail(400);
        const {rows} = await pool.query("SELECT title,url,pages->>($3::int-1) AS body,jsonb_array_length(pages) AS count FROM documents WHERE account=$1 AND id=$2",[b.account,b.id,b.page]);
        if (rows[0]?.body == null) fail(404);
        return send(200,rows[0]);
      }
      if (path === "/api/recall") {
        if (!admin || b.account !== "codex-w11") fail(403);
        if (!str(b.query,1000)) fail(400);
        try { return send(200,{hits:await recall(pool,b.query.trim())}); }
        catch {return send(503,{error:"Hindsight search unavailable"});}
      }
      if (path === "/api/conversation") {
        if (!admin) fail(403);
        if (!str(b.id)) fail(400);
        const {rows} = await pool.query(
          `SELECT c.title,t.turn,t.role,t.body FROM chats c
           LEFT JOIN turns t USING(account,id)
           WHERE c.account=$1 AND c.id=$2 AND NOT c.erased
           ORDER BY t.position NULLS LAST,t.source_time NULLS LAST,t.turn`,
          [b.account,b.id]);
        if (!rows.length) fail(404);
        const messages=rows.filter(r=>r.turn!==null).map(({turn,role,body})=>({turn,role,body}));
        const saved=await pool.query("SELECT points FROM chat_research_digests WHERE account=$1 AND id=$2",[b.account,b.id]);
        return send(200,{title:rows[0].title,messages,count:messages.length,summary:saved.rows[0]?.points ?? digest(messages)});
      }
      if(path==="/api/document")return send(200,await importDocument(pool,b));
      const decisions=path==='/api/import' && device && Array.isArray(b.turns) && b.turns.length<=500 ?
        await classifyBatch(pool,llmConfig,analysisProfiles,b,query) : null;
      db = await pool.connect();
      const objectId=(path==="/api/attachment" && device && b.status==="stored") ? await reserve(db) : null;
      await db.query(path === "/api/graph" ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      if (path === "/api/graph") {
        const data = await graph(db,b.account);
        await db.query("COMMIT");
        return send(200,data);
      }
      // Serialize policy changes with archive commits, including stale-batch checks.
      const rev = (
        await db.query("SELECT revision FROM state WHERE id=1 FOR UPDATE")
      ).rows[0].revision;
      let result = { revision: rev };
      if(path==="/api/attachment" && device) {
        if(b.revision!==rev) fail(409);
        if(!str(b.id)||!str(b.turn)||!str(b.name)||!str(b.ref,64)||!["stored","too large","unavailable"].includes(b.status)) fail(400);
        const permitted=await db.query(`SELECT 1 FROM turns t JOIN (${query}) c USING(account,id)
          WHERE account=$1 AND id=$2 AND turn=$3 AND effective='include'`,[b.account,b.id,b.turn]);
        if(!permitted.rowCount) fail(403);
        let hash=null,length=null;
        if(b.status==="stored") {
          if(typeof b.base64!=="string" || b.base64.length>32*1024*1024) fail(413);
          const bytes=Buffer.from(b.base64,"base64");
          if(bytes.toString("base64")!==b.base64) fail(400);
          hash=await storeOriginal(db,b.account,bytes,objectId);length=bytes.length;

        }
        const stored=await db.query(`INSERT INTO chat_files(account,id,turn,ref,name,status,sha256,size_bytes)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(account,id,turn,ref)
          DO UPDATE SET status=CASE WHEN chat_files.sha256 IS NULL THEN excluded.status ELSE chat_files.status END,
          sha256=coalesce(chat_files.sha256,excluded.sha256),size_bytes=coalesce(chat_files.size_bytes,excluded.size_bytes)
          RETURNING status,sha256`,[b.account,b.id,b.turn,b.ref,b.name,b.status,hash,length]);
        if(hash && stored.rows[0].sha256!==hash) await db.query("DELETE FROM attachment_blobs o WHERE account=$1 AND sha256=$2 AND NOT EXISTS(SELECT 1 FROM chat_files f WHERE f.account=o.account AND f.sha256=o.sha256) AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.account=o.account AND d.original_sha256=o.sha256)",[b.account,hash]);
        result={status:stored.rows[0].status};
      } else if (path === "/api/link") {
        await editLink(db,b);
      } else if(path==="/api/import-mode" && admin){
        if(!str(b.project)||!["full","research"].includes(b.mode)) fail(400);
        await db.query("INSERT INTO research_import_profiles VALUES($1,$2,$3) ON CONFLICT(account,project) DO UPDATE SET mode=excluded.mode",[b.account,b.project,b.mode]);
        result=(await db.query("UPDATE state SET revision=revision+1 RETURNING revision")).rows[0];
      } else if (path === "/api/rule" && admin) {
        const { account, id, scope, action } = b;
        if (
          !str(id) ||
          !["project", "chat"].includes(scope) ||
          !["include", "skip", "erase"].includes(action)
        )
          fail(400);
        const choice = action === "erase" ? "skip" : action;
        if (scope === "project")
          await db.query(
            "INSERT INTO projects VALUES($1,$2,$3) ON CONFLICT(account,project) DO UPDATE SET choice=excluded.choice",
            [account, id, choice],
          );
        else if (
          !(
            await db.query(
              "UPDATE chats SET choice=$3, erased=CASE WHEN $3='include' THEN false ELSE erased END WHERE account=$1 AND id=$2",
              [account, id, choice],
            )
          ).rowCount
        )
          fail(404);
        if (action === "erase") {
          const col = scope === "chat" ? "id" : "project";
          for(const table of ["import_decisions","chat_research_digests","research_import_skips"]) await db.query(`DELETE FROM ${table} WHERE account=$1 AND id IN(SELECT id FROM chats WHERE account=$1 AND ${col}=$2)`,[account,id]);
          await db.query(
            `DELETE FROM turns WHERE account=$1 AND id IN(SELECT id FROM chats WHERE account=$1 AND ${col}=$2)`,
            [account, id],
          );
          await db.query(
            `UPDATE chats SET erased=true,replay_generation=replay_generation+1,title='',choice='skip',imported=NULL WHERE account=$1 AND ${col}=$2`,
            [account, id],
          );
          await db.query("DELETE FROM attachment_blobs o WHERE account=$1 AND NOT EXISTS(SELECT 1 FROM chat_files f WHERE f.account=o.account AND f.sha256=o.sha256) AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.account=o.account AND d.original_sha256=o.sha256)",[account]);
        }
        result = (
          await db.query(
            "UPDATE state SET revision=revision+1 RETURNING revision",
          )
        ).rows[0];
      } else if (path === "/api/discover" && device) {
        if (!str(b.id) || !str(b.project) || !str(b.title, 1024)) fail(400);
        await db.query(
          `INSERT INTO chats(account,id,project,title,project_name,feed_kind) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(account,id) DO UPDATE SET observed=now(),feed_kind=coalesce(excluded.feed_kind,chats.feed_kind), title=CASE WHEN chats.erased THEN '' ELSE excluded.title END,
 project=CASE WHEN excluded.project='Unassigned' THEN chats.project ELSE excluded.project END,
 project_name=CASE WHEN excluded.project='Unassigned' THEN chats.project_name WHEN chats.project=excluded.project THEN coalesce(excluded.project_name,chats.project_name) ELSE excluded.project_name END`,
          [b.account, b.id, b.project, b.title, str(b.projectName) ? b.projectName : null,str(b.feedKind,64)?b.feedKind:null],
        );
        result = (
          await db.query(
            "SELECT effective,import_mode,replay_generation,replay_pending,imported,$3::text AS revision FROM (" +
              query +
              ") q WHERE account=$1 AND id=$2",
            [b.account, b.id, rev],
          )
        ).rows[0];
        if(b.needsManifest && result.effective==='include' && result.import_mode==='full' && result.imported){
          result.manifest=(await db.query("SELECT turn,role,encode(sha256(convert_to(body,'UTF8')),'hex') AS hash,source_time,parent_id,position FROM turns WHERE account=$1 AND id=$2",[b.account,b.id])).rows;
        }
      } else if (path === "/api/import" && device) {
        if (b.revision !== rev) fail(409);
        const row = (
          await db.query(
            "SELECT effective,import_mode,project FROM (" +
              query +
              ") q WHERE account=$1 AND id=$2",
            [b.account, b.id],
          )
        ).rows[0];
        if (row?.effective !== "include") fail(403);
        if (!Array.isArray(b.turns) || b.turns.length > 500) fail(400);
        if(b.turns.length && row.import_mode==='research' && analysisProfiles.some(p=>p.account===b.account&&p.project===row.project)
          && decisions?.project!==row.project) fail(409);
        if(decisions && decisions.project!==row.project)fail(409);
        const skipped=[];
        for (const t of b.turns) {
          if (
            !str(t.id) ||
            !["user", "assistant"].includes(t.role) ||
            !str(t.text, 1500000)
          )
            fail(400);
          const originalText=t.text;
          if(row.import_mode==="research"){
            const d=decisions?.items.get(t.id);
            const reason=d?(d.decision==='skip'?d.reason:null):skipReason(t.text);
            if(reason){
              const receipt=await db.query("INSERT INTO research_import_skips SELECT $1,$2,$3,$4 WHERE NOT EXISTS(SELECT FROM turns WHERE account=$1 AND id=$2 AND turn=$3) ON CONFLICT(account,id,turn) DO UPDATE SET reason=excluded.reason RETURNING turn",[b.account,b.id,t.id,reason]);
              if(receipt.rowCount) skipped.push(t.id);
              continue;
            }
            if(d?.decision==='retain')t.text=t.text.slice(d.start,d.end);
          }
          await db.query("DELETE FROM research_import_skips WHERE account=$1 AND id=$2 AND turn=$3",[b.account,b.id,t.id]);
          await db.query(
            `INSERT INTO turns(account,id,turn,role,body,source_time,parent_id,position,source_hash)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(account,id,turn)
             DO UPDATE SET role=excluded.role,body=excluded.body,source_time=excluded.source_time,
             parent_id=excluded.parent_id,position=excluded.position,source_hash=excluded.source_hash
             WHERE excluded.source_time IS NOT NULL AND
             (turns.source_time IS NULL OR excluded.source_time>turns.source_time) OR
               (excluded.source_time IS NOT DISTINCT FROM turns.source_time AND $10::bytea=coalesce(turns.source_hash,sha256(convert_to(turns.body,'UTF8'))))`,
            [
              b.account,
              b.id,
              t.id,
              t.role,
              t.text,
              t.at || null,
              t.parent || null,
              t.position ?? null,t.text===originalText?null:createHash("sha256").update(originalText).digest(),
              /^[0-9a-f]{64}$/.test(t.previousHash)?Buffer.from(t.previousHash,"hex"):null,
            ],
          );
        }
        result.skipped=skipped;
        if(b.complete===true) await refreshDigest(db,b.account,b.id);
        if (b.complete === true)
          await db.query(
            "UPDATE chats SET imported=now(),replay_pending=false WHERE account=$1 AND id=$2",
            [b.account, b.id],
          );
      } else if (path === "/api/health" && device) {
        if (!str(b.kind) || !Number.isSafeInteger(b.errors) || b.errors < 0)
          fail(400);
        await db.query(
          "INSERT INTO feeds VALUES($1,$2,$3,now(),$4) ON CONFLICT(device,account,kind) DO UPDATE SET seen=now(), errors=excluded.errors",
          [device[0], b.account, b.kind, b.errors],
        );
      } else if (path === "/api/policy" && device) {
        if (b.ack === undefined) {
          result.chats = (
            await db.query(
              "SELECT id,choice FROM chats WHERE account=$1 AND choice IS NOT NULL",
              [b.account],
            )
          ).rows;
          result.projects = (
            await db.query(
              "SELECT project,choice FROM projects WHERE account=$1",
              [b.account],
            )
          ).rows;
        }
        if (b.ack === rev)
          await db.query(
            "INSERT INTO workers VALUES($1,now(),$2) ON CONFLICT(device) DO UPDATE SET seen=now(),revision=excluded.revision",
            [device[0], rev],
          );
      } else fail(404);
      await db.query("COMMIT");
      if (["/api/rule","/api/import-mode"].includes(path)) for (const wake of waiters) wake();
      send(200, result);
    } catch (e) {
      if (db) await db.query("ROLLBACK").catch(() => {});
      send(Number.isInteger(e.code) ? e.code : 500, {
        error: Number.isInteger(e.code) ? (e.message || e.code) : "server error",
      });
    } finally {
      db?.release();
    }
  })
  .listen(Number(process.env.PORT || 8080), process.env.HOST || "127.0.0.1",()=>log.info('api.listening'));
