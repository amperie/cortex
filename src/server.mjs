import {saveSchedule,scheduleInventory} from './ingestion/schedules.mjs';
import {discussions} from './search/discussions.mjs';
import {classifiedEvidence,parseRecordId} from './search/classified-evidence.mjs';
import {suggestDocumentProject,reviewDocumentProject} from './ingestion/document-projects.mjs';
import {reviewExchange} from './ingestion/chat-exchanges.mjs';
import {classifyNextExchange} from './ingestion/chat-exchanges.mjs';
import {defaultContentTypes} from './ingestion/content-catalog.mjs';
import {ideas} from './workspace-ideas.mjs';
import {containerStatus} from './container-status.mjs';
import {browseDrive,manualState,queueManual,savedChatProgress,stopManual} from './ingestion/manual-ingest.mjs';
import {uploadFolderFile} from './ingestion/folder-upload.mjs';
import {agentDownload} from './agent/download.mjs';
import {githubConnector,saveRepository} from './ingestion/github.mjs';
import {agentDefaults,packageConfig,validateSettings} from './agent/settings.mjs';
import {connectionStore} from './investigation/connection-store.mjs';
import {permitsProject,searchScopes,unassigned} from './search/account-scope.mjs';
import {routingList,saveTaskRouting} from './inference/task-routing.mjs';
import {config,catalog} from './config.mjs';
import { digest,refreshDigest,skipReason } from "./ingestion/research.mjs";
import {markdownRequest} from './ingestion/markdown-source.mjs';
import {folderFields,saveFolder} from "./ingestion/watched-folders.mjs";
import http from "node:http";
import {open} from "node:fs/promises";
import {log} from './logging.mjs';
import {gpuStatus,setGpu} from "./inference/gpu-control.mjs";
import {evidenceRequest,investigateNext} from "./search/evidence.mjs";
import {publications} from './search/publications.mjs';
import {schedulePublications} from './ingestion/publication-index.mjs';
import {explainSelection} from "./search/evidence-model.mjs";
import {groupImportedChat} from './ingestion/durable-groups.mjs';
import {changeLiveIngest} from './maintenance/live-ingest.mjs';
import {deleteIngest} from './maintenance/delete-ingest.mjs';
import {classifyBatch} from "./ingestion/selective-import.mjs";
import {validate as validateLlmConfig} from "./llm-config.mjs";
import { readFile,writeFile } from "node:fs/promises";
import { createHash,timingSafeEqual } from "node:crypto";
import {importDocument} from "./ingestion/document-import.mjs";
import {inventory,importControl} from "./ingestion/import-inventory.mjs";
import {driveConnector} from './ingestion/drive-oauth.mjs';
import pg from "pg";
import {databaseUrl,ingestName,canBrowse} from "./maintenance/ingest-databases.mjs";
import {syncCatalog} from "./hindsight-sync.mjs";
import { recall } from "./hindsight.mjs";
import { zipSync } from "fflate";
import { reserve,storeOriginal,readOriginal,collectOrphans } from "./ingestion/file-store.mjs";
import { migrate } from "./migrate.mjs";
import { graph, editLink } from "./ingestion/knowledge.mjs";
import {artifactFormat,extractArtifact} from './ingestion/artifact-knowledge.mjs';
import {acceptanceSnapshot} from './acceptance.mjs';
import {startWorker} from './search/topic-worker.mjs';
import {topicRequest,linkSavedTopics} from './search/topics.mjs';
import {actions,maintenanceStep} from './maintenance/maintenance.mjs';
import {reviewRequest} from './maintenance/maintenance-review.mjs';
import {guidance} from './guidance/guidance-service.mjs';
import {investigator,validateInvestigation} from './investigation/investigation.mjs';
import {saveCandidate,arxivTools} from './investigation/investigation-external.mjs';
import {entries,revise,parseBrief} from './guidance/guidance.mjs';

const { DATABASE_URL, ADMIN_TOKEN, WORKERS } = process.env;
const noAuth=process.env.CORTEX_NO_AUTH==='1';
if (!DATABASE_URL || (!noAuth && (!ADMIN_TOKEN || (!WORKERS && !config.workerGrants))))
  throw Error("Configure DATABASE_URL, ADMIN_TOKEN and worker grants");
const legacyDevices=WORKERS?JSON.parse(WORKERS):{};
const devices = config.workerGrants ? Object.fromEntries(Object.entries(config.workerGrants).map(([device,{tokenEnv,...grant}])=>
  [device,{...grant,token:tokenEnv?process.env[tokenEnv]:legacyDevices[device]?.token}])) : legacyDevices;
const tokens = [ADMIN_TOKEN, ...Object.values(devices).map((d) => d.token)];
if (!noAuth && (
  tokens.some((t) => typeof t !== "string" || t.length < 24) ||
  new Set(tokens).size !== tokens.length
))
  throw Error("Use distinct secrets of at least 24 characters");
const llmConfig=config.routes && validateLlmConfig(catalog(config));
validateInvestigation(config.investigation,llmConfig);
const pool = new pg.Pool({ connectionString: DATABASE_URL });
const controlPool=pool;
async function workspaceNames(){
  const {rows}=await controlPool.query('SELECT account,display_name FROM workspace_names');
  return Object.fromEntries(rows.map(r=>[r.account,r.display_name]));
}
async function sourceProfiles(section,legacyFile){
  return !process.env.CORTEX_CONFIG && legacyFile ? JSON.parse(await readFile(legacyFile,'utf8')) : config[section]??[];
}
const runProfiles=await sourceProfiles('runProfiles',process.env.CORTEX_RUN_PROFILES);
const analysisProfiles=await sourceProfiles('analysisProfiles',process.env.CORTEX_ANALYSIS_PROFILES);
await migrate(pool);
// Each committed turn enqueues its chat. The migration also seeds all retained history.
if(llmConfig && process.env.CORTEX_LEASED_CHAT_URL){
  async function classifyExchanges(){
    try{
      for(let i=0;i<8 && await classifyNextExchange(pool,llmConfig,config.accounts);i++);
      await suggestDocumentProject(pool,llmConfig,config.accounts);
    }
    catch{log.warn('exchange.classification_pending')}
    finally{setTimeout(classifyExchanges,30000).unref()}
  }
  setTimeout(classifyExchanges,1000).unref();
}
schedulePublications(pool,config.researcherSources,log);
if(noAuth){
  for(const {device,account} of (await pool.query('SELECT device,account FROM agent_enrollments')).rows)
    if(!Object.hasOwn(devices,device))devices[device]={accounts:[account]};
}
const drive=driveConnector(pool,process.env.CORTEX_DRIVE_SECRET_KEY||ADMIN_TOKEN);
const github=githubConnector(pool,process.env.CORTEX_GITHUB_SECRET_KEY||process.env.CORTEX_DRIVE_SECRET_KEY||ADMIN_TOKEN);
setInterval(drive.tick,15000).unref();
const maintenanceScopes=(!process.env.CORTEX_CONFIG && process.env.CORTEX_MAINTENANCE_SCOPES)
  ? JSON.parse(process.env.CORTEX_MAINTENANCE_SCOPES) : config.maintenanceScopes??[];
if(!Array.isArray(maintenanceScopes)||maintenanceScopes.some(s=>!s || typeof s.account!=='string'||!s.account ||
  typeof s.project!=='string'||!s.project || (s.database&&!ingestName.test(s.database))))throw Error('Invalid maintenance scopes');
if(maintenanceScopes.length&&!llmConfig)throw Error('Maintenance requires CORTEX_LLM_CONFIG');
const ingestMigrations=new Map();
function ensureIngestSchema(name,started){
  const cached=ingestMigrations.get(name);
  if(cached?.started===started)return cached.ready;
  // Browsing uses read-only transactions. Run DDL separately as the ingest owner.
  const owner=new pg.Pool({connectionString:databaseUrl(DATABASE_URL,name),max:1});
  const ready=migrate(owner).finally(()=>owner.end()).catch(error=>{
    if(ingestMigrations.get(name)?.ready===ready)ingestMigrations.delete(name);
    throw error;
  });
  ingestMigrations.set(name,{started,ready});
  return ready;
}
const manualRuns=new Map();
const maintenanceKey=s=>JSON.stringify([s.database,s.account,s.project]);
async function availableMaintenanceScopes(target,database){
  const {rows}=await target.query(`SELECT DISTINCT c.account,c.project FROM chats c LEFT JOIN projects p USING(account,project)
    WHERE NOT c.erased AND coalesce(c.choice,'')<>'skip' AND coalesce(p.choice,'')<>'skip'
      AND (c.imported IS NOT NULL OR c.choice='include' OR p.choice='include')
    UNION SELECT account,coalesce(folder_source->>'project','Unassigned') FROM documents
    UNION SELECT account,project FROM source_import_settings
    ORDER BY 1,2`);
  const scopes=new Map();
  for(const scope of [...rows.map(r=>({...r,database})),...maintenanceScopes.filter(s=>s.database===database)])
    scopes.set(maintenanceKey(scope),scope);
  return [...scopes.values()];
}
async function runMaintenance(scope,manual=false){
    const {rows:[bank]}=await pool.query("SELECT started::text FROM ingest_runs WHERE name=$1 AND status='ready'",[scope.database]);
    if(!bank)throw Error('Maintenance ingest unavailable');
    const target=new pg.Pool({connectionString:databaseUrl(DATABASE_URL,scope.database)});
    try{
      await ensureIngestSchema(scope.database,bank.started);
      for(const [lane,budget] of (manual?[['full',Infinity]]:[['full',12],['changes',4]])){
        for(let n=0;n<budget;n++){
          if(!await maintenanceStep(target,scope,llmConfig,controlPool,undefined,lane,manual && n===0))break;
        }
      }
    }finally{await target.end();}
}
async function scheduleMaintenance(){
  for(const scope of maintenanceScopes){
    try{if(scope.database && manualRuns.get(maintenanceKey(scope))!=='running')await runMaintenance(scope);}
    catch{log.warn('maintenance.retry_pending');}
  }
  setTimeout(scheduleMaintenance,60000).unref();
}
const investigations=new Set();
async function runInvestigations(database){
  const key=database||'live';
  if(investigations.has(key))return;
  investigations.add(key);
  const target=database?new pg.Pool({connectionString:databaseUrl(DATABASE_URL,database),max:4}):pool;
  const profiles=database?runProfiles:analysisProfiles;
  const explain=llmConfig && process.env.CORTEX_EVIDENCE_SYNTHESIS==='1'
    ? (job,result)=>explainSelection(target,llmConfig,job,result,process.env.CORTEX_LEASED_CHAT_URL,controlPool,
      profiles.find(p=>p.account===job.account && p.project===job.project)) : undefined;
  try {while(await investigateNext(target,explain)) {}}
  catch {log.warn('investigation.retry_pending');}
  finally {investigations.delete(key);if(database)await target.end();}
}
setInterval(runInvestigations,15000).unref();
if(llmConfig) await pool.query("INSERT INTO llm_gpu_control(gpu_uuid) VALUES($1) ON CONFLICT DO NOTHING",[llmConfig.gpu]);
async function sweepObjects() {
  try {await collectOrphans(pool);} catch {log.warn('objects.cleanup_pending');}
  finally {setTimeout(sweepObjects,60000).unref();}
}
void sweepObjects();
if (process.env.CORTEX_HINDSIGHT_READ_ONLY!=='1') {
  async function syncMemory() {
    try { await syncCatalog(pool,DATABASE_URL); }
    catch { log.warn('hindsight.reconciliation_pending'); }
    finally { setTimeout(syncMemory,60000).unref(); }
  }
  void syncMemory();
}
if(maintenanceScopes.length && process.env.CORTEX_MAINTENANCE_SCHEDULE==='1')void scheduleMaintenance();
const openUi = process.env.CORTEX_OPEN_UI_ORIGIN ? new URL(process.env.CORTEX_OPEN_UI_ORIGIN) : null;
const lanUi = process.env.CORTEX_LAN_UI_ORIGIN ? new URL(process.env.CORTEX_LAN_UI_ORIGIN) : null;
const ui = (await readFile(new URL("./web/ui.html", import.meta.url),"utf8")).replace('data-open-ui="false"', 'data-open-ui="' + Boolean(openUi) + '"');
const icon = await readFile(new URL("./web/cortex-icon.png", import.meta.url));
const navigatorScript = await readFile(new URL("./web/navigator.js", import.meta.url));
const evidenceScript = await readFile(new URL("./web/evidence-ui.js",import.meta.url));
const inventoryPage=await readFile(new URL("./web/imports.html",import.meta.url));
const extensionZip = zipSync(Object.fromEntries(await Promise.all(
  ["manifest.json","popup.html","popup.js","icon16.png","icon48.png","icon128.png"].map(async name=>[name,await readFile(new URL("../extension/"+name,import.meta.url))])
)));
const waiters = new Set();
const uploadWaiters = new Map();
const eq = (a, b) =>
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const fail = (code) => {
  throw Object.assign(Error(), { code });
};
const str = (s, max = 512) =>
  typeof s === "string" && s.length > 0 && s.length <= max && !s.includes("\0");
const chatQuery = (additional="false")=>`SELECT c.*,p.choice AS project_choice,coalesce(r.mode,'full') AS import_mode,
 CASE WHEN c.erased OR p.choice='skip' OR c.choice='skip' THEN 'skip'
 WHEN c.choice='include' OR p.choice='include' OR (${additional}) THEN 'include' ELSE 'review' END AS effective
 FROM chats c LEFT JOIN projects p USING(account,project) LEFT JOIN research_import_profiles r USING(account,project)`;
if(llmConfig)startWorker(controlPool,async job=>{
  const {bank,started,body}=job.request;
  let target=controlPool;
  if(bank){
    const valid=await controlPool.query("SELECT 1 FROM ingest_runs WHERE name=$1 AND started=$2 AND status='ready'",[bank,started]);
    if(!valid.rowCount)throw Object.assign(Error('Stale database'),{code:409});
    target=new pg.Pool({connectionString:databaseUrl(process.env.CORTEX_INGEST_READ_DSN||DATABASE_URL,bank),
      max:4,options:'-c default_transaction_read_only=on'});
  }
  try{
    return await topicRequest(target,controlPool,body,{job,bank,started,policy:chatQuery('c.selected_import'),
      config:llmConfig,settings:config.accounts?.[body.account],
      profile:(bank?runProfiles:analysisProfiles).find(p=>p.account===body.account&&p.project===body.project)});
  }finally{if(bank)await target.end()}
});
// Keep unknown URLs and query strings out of logs.
const apiRoutes=new Set(('classification-review evidence/discussions evidence/classified containers topics drive watch health policy local-inference remote-inference model-routing databases manual-ingest replay replay-status delete-ingest inspect catalog inventory import-control graph link document passage original recall conversation '+
  'github worker-picker folder-file agent-config agent-settings agent-package maintenance analysis-review import-mode rule discover import attachment evidence/search evidence/passages evidence/passage evidence/get evidence/publications '+
  'guidance-standards evidence/guidance evidence/guidance-passage evidence/guidance-record evidence/query-read evidence/save-candidate evidence/select evidence/members evidence/ask evidence/result').split(' ').map(name=>'/api/'+name));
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
    let query=chatQuery("c.selected_import");
    let db, scopedPool, manualWriter=false, bank, bankStarted, pool=controlPool, profiles=analysisProfiles;
    try {
      const url=new URL(req.url,"http://localhost");
      if(req.method==='GET' && /^\/workspace(?:\/(?:[a-z-]+\.js|ui\.css|topic-graph\.css)?)?$/.test(url.pathname)){
        const asset=url.pathname.split('/')[2]||'index.html';
        const mime=asset.endsWith('.js')?'text/javascript':asset.endsWith('.css')?'text/css':'text/html';
        const bytes=await readFile(new URL('./web/workspace/'+asset,import.meta.url)).catch(e=>{
          if(e.code==='ENOENT')fail(404);
          throw e;
        });
        res.writeHead(200,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store',
          'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"});
        return res.end(bytes);
      }
      const path=["/","/imports","/original-viewer"].includes(url.pathname)?url.pathname:req.url;
      const auth = req.headers.authorization || "";
      const lanBrowser = lanUi && req.headers.host === lanUi.host;
      const configuredOrigin = lanBrowser ? lanUi : openUi;
      const browserOrigin = configuredOrigin ?? (req.headers["sec-fetch-site"]==="same-origin" ? new URL(url.pathname,"http://"+req.headers.host) : null);
      if(req.method==='GET'&&path==='/github-ui.js'){
        res.writeHead(200,{'Content-Type':'application/javascript'});return res.end(await readFile(new URL('./web/github-ui.js',import.meta.url)));
      }
      if(req.method==='GET'&&path==='/guidance'){
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'});
        return res.end(await readFile(new URL('./web/guidance.html',import.meta.url)));
      }
      if(req.method==='GET' && ['/automated-ingest.js','/manual-ingest.js','/query-methods.mjs','/query-lab.js','/topics-ui.js','/topic-graph.js','/inspector.js','/graph-hierarchy.mjs','/database-picker.js','/model-routing.js','/result-assessment.js','/review-tabs.js','/maintenance-ui.js','/document-rank.mjs','/drive-ui.js','/original-preview.js'].includes(path)){
        res.writeHead(200,{'Content-Type':'text/javascript'});
        return res.end(await readFile(new URL('./web'+path,import.meta.url)));
      }
      if(req.method==='GET' && path==='/original-viewer'){
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});
        return res.end(await readFile(new URL('./web/original-viewer.html',import.meta.url)));
      }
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
      const driveCookie=/(?:^|;\s*)cortex_drive=([\w-]+)/.exec(req.headers.cookie||'')?.[1];
      if(req.method==='GET' && route==='/google-drive/callback'){
        res.setHeader('Referrer-Policy','no-referrer');
        try{await drive.callback(driveCookie,url.searchParams)}
        catch(error){
          res.writeHead(Number.isInteger(error.code)?error.code:502,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
          return res.end('<title>Google Drive sign-in</title><main><h1>Google sign-in did not finish</h1><p>Return to Imports and connect again.</p><a href="/imports">Return to Imports</a></main>');
        }
        res.writeHead(303,{Location:'/imports','Cache-Control':'no-store'});return res.end();
      }
      const openBrowser = browserOrigin && req.headers.host === browserOrigin.host && (
        (req.method === "GET" && ["/api/containers","/api/github","/api/agent-settings","/api/agent-package","/api/watched-folders","/api/drive","/api/catalog","/api/local-inference","/api/remote-inference","/api/model-routing","/api/manual-ingest","/api/replay-status","/api/databases","/api/inventory"].includes(route) &&
         (!req.headers.origin || req.headers.origin===browserOrigin.origin) && req.headers["sec-fetch-site"]!=="cross-site") ||
        (req.method === "POST" && (path==='/api/guidance-standards' || path==='/api/watched-folders' || path==='/api/drive' || path==='/api/maintenance' || path.startsWith("/api/evidence/") ||
         ["/api/github","/api/agent-settings","/api/classification-review","/api/manual-ingest","/api/live-ingest","/api/delete-ingest","/api/replay","/api/import-control","/api/import-mode","/api/rule","/api/conversation","/api/recall","/api/analysis-review","/api/local-inference","/api/remote-inference","/api/model-routing",
          "/api/topics","/api/inspect","/api/graph","/api/link","/api/document","/api/passage","/api/original"].includes(path)) && req.headers.origin === browserOrigin.origin &&
         req.headers["content-type"]?.split(";")[0] === "application/json")
      );
      const admin = noAuth || openBrowser || eq(auth, "Bearer " + ADMIN_TOKEN);
      let device = Object.entries(devices).find(([, d]) =>
        d.token && eq(auth, "Bearer " + d.token),
      );
      if(noAuth&&!device){
        const name=req.headers['x-cortex-device']||'local';
        device=[name,Object.hasOwn(devices,name)?devices[name]:{accounts:[]}];
      }
      const selected=req.headers['x-cortex-database'];
      if(route==='/api/containers'){
        if(!admin||selected||req.method!=='GET')fail(403);
        return send(200,await containerStatus(process.env.CORTEX_REPLAY_CONTROL));
      }
      if(selected && ['/api/drive','/api/watched-folders'].includes(route))fail(403);
      if(selected && !['/api/manual-ingest','/api/databases','/api/delete-ingest','/api/replay','/api/replay-status','/api/local-inference','/api/remote-inference','/api/model-routing'].includes(path)){
        if(!ingestName.test(selected) || (!admin && !auth.startsWith('Bearer ')))fail(403);
        const {rows:[run]}=await controlPool.query('SELECT account,status,manual_request IS NOT NULL AS manual,writer_hash,started::text FROM ingest_runs WHERE name=$1',[selected]);
        if(!run || run.status==='deleting')fail(404);
        if(route.startsWith('/api/evidence/guidance')&&run.status!=='ready')fail(409);
        const secret=req.headers['x-cortex-run-key']||auth.slice(7);
        const writer=run.status==='loading' && (noAuth || (run.writer_hash && eq(createHash('sha256').update(secret).digest('hex'),run.writer_hash)));
        if(!writer && !admin)fail(403);
        const conversation=req.method==='POST' && ['/api/evidence/select','/api/evidence/ask'].includes(route);
        const maintenance=route==='/api/maintenance' && admin && req.method==='POST' && run.status==='ready';
        if(!writer && !conversation && !maintenance && !canBrowse(req.method,route))fail(403);
        manualWriter=writer && run.manual && !!device;
        if(writer && run.manual && !manualWriter)fail(403);
        if(writer && !admin && !manualWriter)device=['ingest-worker',{accounts:[run.account]}];
        const readBase=(route.startsWith('/api/evidence/guidance')||['/api/catalog','/api/inspect','/api/topics','/api/evidence/discussions','/api/evidence/classified','/api/evidence/search','/api/evidence/get','/api/evidence/connections','/api/evidence/connection-feedback','/api/evidence/query-read','/api/evidence/passages','/api/evidence/passage'].includes(route))&&process.env.CORTEX_INGEST_READ_DSN;
        if(run.status==='ready'||manualWriter)await ensureIngestSchema(selected,run.started);
        const opts={connectionString:databaseUrl(readBase||DATABASE_URL,selected),max:4};
        if(!writer && !conversation && !maintenance)opts.options='-c default_transaction_read_only=on';
        pool=scopedPool=new pg.Pool(opts);
        bank=selected;bankStarted=run.started;profiles=runProfiles;
      }
      if (!admin && !device) fail(401);
      if(req.method==='GET'&&route==='/api/github'){
        if(!admin||selected)fail(403);
        const accounts=[...new Set(Object.values(devices).flatMap(d=>d.accounts))].sort();
        const connections=(await pool.query('SELECT account,client_id AS "clientId",login,checked,jsonb_array_length(repositories) AS count FROM github_connections ORDER BY account')).rows;
        return send(200,{accounts,connections});
      }
      if(req.method==='GET'&&['/api/agent-settings','/api/agent-package'].includes(route)){
        if(!admin||selected)fail(403);
        if(route==='/api/agent-settings'&&url.searchParams.has('status')){
          const id=url.searchParams.get('status');
          if(!Object.hasOwn(devices,id)||devices[id].documentImport)fail(404);
          const row=(await controlPool.query('SELECT phase,last_success FROM agent_upload_requests WHERE device=$1',[id])).rows[0];
          return send(200,row??{phase:'idle',last_success:null});
        }
        const saved=new Map((await controlPool.query('SELECT * FROM agent_settings')).rows.map(row=>[row.device,row]));
        const agents=Object.entries(devices).filter(([,d])=>!d.documentImport&&d.accounts.length).map(([id,d])=>({
          accounts:d.accounts,revision:saved.get(id)?.revision??0,
          settings:saved.get(id)?.settings??agentDefaults(id,d.accounts[0],openUi?.origin||lanUi?.origin||url.origin)}));
        if(route==='/api/agent-settings')return send(200,{agents,canEnroll:noAuth});
        const entry=agents.find(a=>a.settings.device===url.searchParams.get('device'));
        if(!entry)fail(404);
        const bytes=await agentDownload(packageConfig(entry.settings));
        res.writeHead(200,{'Content-Type':'application/zip','Cache-Control':'no-store','Content-Disposition':'attachment; filename=cortex-agent.zip'});
        return res.end(bytes);
      }
      if(req.method==='GET' && path==='/api/watched-folders' && admin){
        const workers=Object.entries(devices).filter(([,d])=>!d.documentImport).map(([device,d])=>({device,accounts:d.accounts}));
        return send(200,{workers,defaultContentTypes,folders:(await pool.query('SELECT '+folderFields+' FROM watched_folders ORDER BY device,folder')).rows});
      }
      if(req.method==='GET' && path==='/api/drive' && admin)return send(200,await drive.status(driveCookie));
      if(req.method==='GET' && path==='/api/databases' && admin){
        const {rows}=await controlPool.query('SELECT name,release,status,started,finished,corpus_hash FROM ingest_runs ORDER BY started DESC');
        return send(200,{runs:rows,livePhase:(await controlPool.query('SELECT phase FROM live_ingest_gate WHERE id')).rows[0].phase});
      }
      const replayDir=process.env.CORTEX_REPLAY_CONTROL;
      if(req.method==='GET' && path==='/api/manual-ingest' && admin){
        const state=await manualState(replayDir);
        for(const source of state.sources.filter(s=>s.chats?.length)){
          const {rows}=await pool.query('SELECT * FROM live_chat_skips($1,$2)',[source.account,JSON.stringify(source.chats.map(({id,project})=>({id,project})))]);
          source.liveSkips=Object.fromEntries(rows.map(r=>[r.id,r.reason]));
        }
        return send(200,{...state,scheduleFolders:await scheduleInventory(controlPool),schedules:(await controlPool.query('SELECT account,enabled,minutes,revision,selection,next_run,last_run,status FROM ingest_schedules ORDER BY account')).rows,workspaceNames:await workspaceNames(),accounts:[...new Set(Object.values(devices).flatMap(d=>d.accounts||[]))]});
      }
      if(req.method==='GET' && path==='/api/replay-status' && admin){
        if(!replayDir)return send(200,{phase:'Unavailable'});
        try{return send(200,JSON.parse(await readFile(replayDir+'/status.json','utf8')));}
        catch(e){if(e.code==='ENOENT')return send(200,{phase:'Ready'});throw e;}
      }
      if(req.method==='GET' && path.split('?')[0]==='/api/inventory'){
        if(!admin)fail(403);
        return send(200,await inventory(pool,new URL(path,'http://localhost').searchParams,chatQuery()));
      }
      if(path==="/api/remote-inference" && req.method==="GET" && admin)return send(200,(await controlPool.query("SELECT enabled FROM llm_remote_setting WHERE singleton")).rows[0]);
      if(path==='/api/model-routing'){
        if(!admin)fail(403);
        if(!llmConfig)fail(404);
        if(req.method==='GET')return send(200,await routingList(controlPool,llmConfig,config.investigation));
      }
      if(path==="/api/local-inference"){
        if(!admin) fail(403);
        if(!llmConfig) fail(404);
        if(req.method==="GET") return send(200,await gpuStatus(pool,llmConfig));
      }
      if (!noAuth && device?.[1].documentImport === true && path !== "/api/document") fail(403);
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
          chats: (await pool.query("SELECT q.*, (SELECT count(*)::int FROM turns t WHERE t.account=q.account AND t.id=q.id) AS message_count FROM ("+chatQuery()+") q ORDER BY account,project,id"))
            .rows,
          workers: (await pool.query("SELECT * FROM workers ORDER BY device"))
            .rows,
          feeds: (
            await pool.query("SELECT * FROM feeds ORDER BY device,account")
          ).rows,
          projects: (await pool.query("SELECT * FROM projects")).rows,
          workspaceNames: await workspaceNames(),
          filedProjects:(await pool.query(`SELECT DISTINCT account,filed_project AS project,source_project AS "sourceProject",
            CASE WHEN filed_project=project THEN project_name END AS "projectName" FROM filed_documents
            WHERE filed_project<>source_project OR project_name IS NOT NULL`)).rows
            .filter(p=>permitsProject(config.accounts?.[p.account],p.project,p.sourceProject)),
          documentScopes: (await pool.query("SELECT DISTINCT account,coalesce(to_jsonb(documents)->'folder_source'->>'project','Unassigned') AS project FROM documents")).rows,
        });
      }
      if (req.method !== "POST") fail(404);
      const knowledge = ["/api/inspect","/api/graph","/api/link","/api/document","/api/passage","/api/original"].includes(path);
      if (knowledge && !admin && !(path === "/api/document" && device?.[1].documentImport === true)) fail(403);
      let size = 0,
        parts = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (path === '/api/folder-file' && device ? 40_000_000 : path === "/api/attachment" && device ? 34_000_000 : (path === "/api/document" || path === "/api/markdown-body" || path === "/api/markdown-sync") ? 14_100_000 : 2_000_000)) fail(413);
        parts.push(chunk);
      }
      let b;
      try {
        b = JSON.parse(Buffer.concat(parts));
      } catch {
        fail(400);
      }
      if(path==='/api/evidence/encoder-check'){
        if(!admin||selected)fail(403);
        if(!process.env.CORTEX_EMBED_URL)return send(200,{status:'Not configured'});
        const {embedQuery}=await import('./search/passage-search.mjs');
        const vector=await embedQuery('Cortex health check');
        return send(200,{status:Array.isArray(vector?.values)&&vector.values.length===384&&vector.values.every(Number.isFinite)?'Responding':'Encoder check failed'});
      }
      if(path==='/api/evidence/ideas'){
        if(!admin||selected||req.headers['sec-fetch-site']==='cross-site'||req.headers['content-type']?.split(';')[0]!=='application/json'||req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail(403);
        return send(200,await ideas(pool,config.accounts?.[b?.account],b));
      }
      if(path==='/api/classification-review'){
        if(!admin||selected||!str(b.account)||!str(b.project)||req.headers.origin && new URL(req.headers.origin).host!==req.headers.host)fail(403);
        const [family,chat,anchor]=parseRecordId(b.id);
        if(family==='doc')return send(200,await reviewDocumentProject(controlPool,{...b,id:chat},config.accounts?.[b.account]));
        if(family!=='chat')fail(400);
        return send(200,await reviewExchange(controlPool,{account:b.account,callingProject:b.project,chat,anchor,revision:b.revision,action:b.action,project:b.targetProject},config.accounts?.[b.account]));
      }
      if(path==='/api/live-ingest'){
        if(!admin||selected||req.headers['sec-fetch-site']==='cross-site'||req.headers['content-type']?.split(';')[0]!=='application/json'||req.headers.origin && new URL(req.headers.origin).host!==req.headers.host)fail(403);
        return send(200,await changeLiveIngest(controlPool,b));
      }
      if(path==='/api/github'){
        if(!admin||selected||!Object.values(devices).some(d=>d.accounts.includes(b.account)))fail(403);
        if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail(403);
        if(b.action==='import-commit'){
          if(typeof b.commit!=='string'||!/^[a-f0-9]{40}$/.test(b.commit))fail(400,'Supply a full Git commit SHA');
          const snapshot=await github.snapshot(b.account,b.repo,false,b.commit);
          return send(200,await saveRepository(controlPool,b.account,b.repo,snapshot));
        }
        if(b.action==='connect')return send(200,await github.connect(b.account));
        if(b.action==='start')return send(200,await github.start(b.account,b.clientId));
        if(b.action==='poll')return send(200,await github.poll(b.account,b.id));
        if(b.action==='refresh')return send(200,await github.refresh(b.account));
        if(b.action==='disconnect')return send(200,await github.disconnect(b.account));
        fail(400);
      }
      if(path==='/api/agent-settings'){
        if(!admin||selected)fail(403);
        if(b.action==='upload-now'){
          if(!Object.hasOwn(devices,b.device)||devices[b.device].documentImport)fail(400);
          const settings=(await controlPool.query('SELECT settings FROM agent_settings WHERE device=$1',[b.device])).rows[0]?.settings;
          if(settings?.enabled===false)fail(409);
          await controlPool.query(`INSERT INTO agent_upload_requests(device,request_id) VALUES($1,gen_random_uuid()) ON CONFLICT(device) DO UPDATE SET request_id=excluded.request_id,phase='queued' WHERE agent_upload_requests.phase IN ('finished','failed','idle')`,[b.device]);
          for(const wake of uploadWaiters.get(b.device)||[])wake();
          return send(202,{queued:true});
        }
        if(b.action==='enroll'){
          if(!noAuth||!Object.values(devices).some(d=>!d.documentImport&&d.accounts.includes(b.account)))fail(403);
          if(typeof b.device!=='string'||!/^[a-z][a-z0-9-]{0,62}$/.test(b.device)||b.device in devices)fail(400);
          const added=await controlPool.query('INSERT INTO agent_enrollments VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING device',[b.device,b.account]);
          if(!added.rowCount)fail(409);
          devices[b.device]={accounts:[b.account]};return send(201,{device:b.device});
        }
        if(!Object.hasOwn(devices,b.device)||devices[b.device].documentImport||!Number.isInteger(b.revision)||b.revision<0)fail(400);
        const settings=validateSettings(b,devices[b.device].accounts);
        const args=[b.device,settings];
        const result=b.revision===0?await controlPool.query('INSERT INTO agent_settings VALUES($1,1,$2) ON CONFLICT DO NOTHING RETURNING revision',args):
          await controlPool.query('UPDATE agent_settings SET revision=revision+1,settings=$2 WHERE device=$1 AND revision=$3 RETURNING revision',[...args,b.revision]);
        if(!result.rowCount)fail(409);return send(200,result.rows[0]);
      }
      if(path==='/api/agent-config'){
        if(selected||!device||!device[1].accounts.includes(b.account)||device[1].documentImport)fail(403);
        if(b.ingestProgress===true){
          if(!replayDir)return send(200,{});
          try{
            const progress=JSON.parse(await readFile(replayDir+'/job-progress.json','utf8'));
            if(progress.accounts.includes(b.account))return send(200,{completed:progress.completed,total:progress.total,processed:progress.processed,phase:progress.phase});
          }catch(error){if(error.code!=='ENOENT')throw error}
          return send(200,{});
        }
        let uploadRequest;
        if(b.acceptUploads===true){
          if(b.lastSuccess){
            const stamp=new Date(b.lastSuccess);
            if(!Number.isFinite(stamp.getTime()))fail(400);
            await controlPool.query(`INSERT INTO agent_upload_requests(device,request_id,phase,last_success)
              VALUES($1,gen_random_uuid(),'idle',least($2::timestamptz,now())) ON CONFLICT(device) DO UPDATE
              SET last_success=excluded.last_success WHERE agent_upload_requests.last_success IS NULL OR agent_upload_requests.last_success<excluded.last_success`,[device[0],stamp]);
          }
          if(b.finishedUpload)await controlPool.query("UPDATE agent_upload_requests SET phase=$3 WHERE device=$1 AND request_id=$2 AND phase='scanning'",[device[0],b.finishedUpload,b.uploadFailed?'failed':'finished']);
          if(b.reportOnly)return send(200,{});
          const pending=async()=>(await controlPool.query("UPDATE agent_upload_requests SET phase='scanning' WHERE device=$1 AND phase IN ('queued','scanning') RETURNING request_id",[device[0]])).rows[0]?.request_id;
          if(Number.isInteger(b.waitSeconds)&&b.waitSeconds>0&&b.waitSeconds<=300){
            const group=uploadWaiters.get(device[0])||new Set();
            uploadWaiters.set(device[0],group);
            let wake;
            const signal=new Promise(resolve=>{wake=resolve});
            group.add(wake);
            const timer=setTimeout(wake,b.waitSeconds*1000);
            res.once('close',wake);
            try{
              uploadRequest=await pending();
              if(!uploadRequest&&!res.destroyed){await signal;uploadRequest=await pending()}
            }finally{
              clearTimeout(timer);res.off('close',wake);group.delete(wake);
              if(!group.size)uploadWaiters.delete(device[0]);
            }
          }else uploadRequest=await pending();
        }
        const row=(await controlPool.query('SELECT settings FROM agent_settings WHERE device=$1',[device[0]])).rows[0];
        const command=b.acceptUploads===true?{supportsUploadWait:true,uploadRequest}:{};
        if(!row)return send(200,command);
        const {enabled,pickerEnabled,foldersEnabled,pollSeconds,account,...paths}=row.settings;
        return send(200,{...command,enabled:enabled&&account===b.account,pickerEnabled,foldersEnabled,pollSeconds,codexHome:paths.codexHome,inboxRoot:paths.inboxRoot});
      }
      if(path==='/api/folder-file'){
        if(selected||!device||!device[1].accounts.includes(b.account)||device[1].documentImport)fail(403);
        try{return send(200,await uploadFolderFile(pool,device[0],b))}
        catch(error){log.warn('ingest.folder_upload_failed',{path:b.path,device:device[0],reason:error.message});throw error}
      }
      if(path==='/api/worker-picker'){
        if(selected||!device||!device[1].accounts.includes(b.account)||device[1].documentImport)fail(403);
        const scope=[device[0],b.account];
        if(b.id && b.heartbeat===true){
          const active=await pool.query('UPDATE worker_chat_requests SET progress_at=now() WHERE device=$1 AND account=$2 AND id=$3 AND outcome IS NULL',[...scope,b.id]);
          if(!active.rowCount)fail(409);
          return send(200,{});
        }
        if(b.id && b.progress){
          const r=b.progress;
          if(!str(r.item,512) || (r.state!==undefined && (!['imported','skipped','deferred','failed'].includes(r.state)||typeof r.reason!=='string'||r.reason.length>500)))fail(400);
          const receipt=r.state?{[r.item]:{item:r.item,state:r.state,reason:r.reason}}:{};
          const ack=await pool.query('UPDATE worker_chat_requests SET progress_at=now(), receipts=receipts || $5::jsonb WHERE device=$1 AND account=$2 AND id=$3 AND outcome IS NULL AND chat_ids ? $4',[...scope,b.id,r.item,JSON.stringify(receipt)]);
          if(!ack.rowCount)fail(409);
          return send(200,{});
        }
        if(b.id){
          if(!['completed','Selected conversations could not all be imported'].includes(b.outcome))fail(400);
          let outcome=b.outcome;
          if(b.results){
            const job=(await pool.query('SELECT chat_ids FROM worker_chat_requests WHERE device=$1 AND account=$2 AND id=$3',[...scope,b.id])).rows[0];
            if(!job)fail(409);
            const remaining=new Set(job.chat_ids);
            if(!Array.isArray(b.results)||b.results.some(r=>!r||!remaining.delete(r.item)||!['imported','skipped','deferred','failed'].includes(r.state)||typeof r.reason!=='string'||r.reason.length>500)||remaining.size)fail(400);
            outcome=JSON.stringify(b.results.map(({item,state,reason})=>({item,state,reason})));
          }
          await pool.query('UPDATE worker_chat_requests SET outcome=$4,writer_key=\'\' WHERE device=$1 AND account=$2 AND id=$3 AND outcome IS NULL',[...scope,b.id,outcome]);
          return send(200,{});
        }
        if(b.poll===true){
          const library=await pool.query('SELECT 1 FROM worker_chat_libraries WHERE device=$1 AND account=$2',scope);
          if(!library.rowCount)return send(200,{needCatalog:true});
          await pool.query("UPDATE worker_chat_libraries SET seen=now() WHERE device=$1 AND account=$2 AND seen<now()-interval '1 minute'",scope);
        }else{
          if(!Array.isArray(b.chats)||b.chats.some(c=>!c||!str(c.id,512)||!str(c.title,1024)||!str(c.project,2048)||typeof c.archived!=='boolean'))fail(400);
          const paths=b.chats.filter(c=>str(c.path,8192)).map(({id,path})=>({id,path}));
          if(paths.length)await pool.query(`INSERT INTO chat_source_locations(account,feed,chat,device,path)
            SELECT $2,'codex-local',id,$1,path FROM jsonb_to_recordset($3) AS x(id text,path text)
            ON CONFLICT(account,feed,chat,device) DO UPDATE SET path=excluded.path WHERE chat_source_locations.path<>excluded.path`,[...scope,JSON.stringify(paths)]);
          const chats=b.chats.map(({id,title,project,archived,projectless})=>({id,title,project,archived,...(projectless===true&&{projectless:true})}));
          await pool.query('INSERT INTO worker_chat_libraries(device,account,chats) VALUES($1,$2,$3) ON CONFLICT(device,account) DO UPDATE SET chats=excluded.chats,seen=now()',[...scope,JSON.stringify(chats)]);
        }
        const job=await pool.query('SELECT id,database_name AS database,chat_ids AS "chatIds",writer_key AS "writerKey" FROM worker_chat_requests WHERE device=$1 AND account=$2 AND outcome IS NULL AND NOT direct ORDER BY created LIMIT 1',scope);
        return send(200,job.rowCount?{...job.rows[0],progressSupported:true,heartbeatSupported:true}:{});
      }
      if(path==='/api/manual-ingest' && req.method==='POST'){
        if(!admin)fail(403);
        if(!b || typeof b!=='object')fail(400);
        if(b.action==='stop-live'){
          if(selected||req.headers['sec-fetch-site']==='cross-site'||req.headers['content-type']?.split(';')[0]!=='application/json'||req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail(403);
          return send(202,await stopManual(replayDir,b.id));
        }
        if(b.action==='chat-progress'||b.action==='resume-chats'){
          const open=name=>new pg.Pool({connectionString:databaseUrl(DATABASE_URL,name),max:1});
          return send(b.action==='resume-chats'?202:200,await savedChatProgress(controlPool,open,replayDir,b.name,b.action==='resume-chats'));
        }
        if(b.action==='save-schedule'){
          const {sources}=await manualState(replayDir);
          const inventory=[...sources.filter(s=>!s.kind.startsWith("folder-")),...await scheduleInventory(controlPool)];
          const accounts=[...Object.values(devices).flatMap(d=>d.accounts||[]),...inventory.map(s=>s.account)];
          return send(200,await saveSchedule(controlPool,b,inventory,accounts));
        }
        if(b.action==='rename-workspace'){
          if(typeof b.account!=='string'||!b.account||typeof b.displayName!=='string'||b.displayName.trim().length>100)fail(400);
          const known=Object.values(devices).some(d=>d.accounts?.includes(b.account)) ||
            (await manualState(replayDir)).sources.some(s=>s.account===b.account);
          if(!known)fail(400);
          const display=b.displayName.trim();
          if(display && display!==b.account)await controlPool.query('INSERT INTO workspace_names VALUES($1,$2) ON CONFLICT(account) DO UPDATE SET display_name=excluded.display_name',[b.account,display]);
          else await controlPool.query('DELETE FROM workspace_names WHERE account=$1',[b.account]);
          return send(200,{workspaceNames:await workspaceNames()});
        }
        if(b.action==='browse-drive')return send(200,await browseDrive(config.personalDrive?.mountPath,b.folder));
        if(b.action==='refresh'){
          if(!replayDir)fail(503);
          await writeFile(replayDir+'/manual-refresh','');
          return send(202,{phase:'Refreshing sources'});
        }
        if(b.destination==='new' && (await controlPool.query('SELECT 1 FROM pg_database WHERE datname=$1',[b.name])).rowCount)return send(409,{error:'A database with this name already exists. Choose another name.'});
        if(b.destination==='live' && (await controlPool.query('SELECT phase FROM live_ingest_gate WHERE id')).rows[0].phase!=='active')return send(409,{error:'Resume live imports before starting a live ingest.'});
        return send(202,await queueManual(replayDir,b));
      }
      if(path==='/api/watched-folders'){
        if(!admin)fail(403);
        const saved=await saveFolder(pool,devices,b);
        for(const wake of waiters)wake();
        return send(200,saved);
      }
      if(path==='/api/drive'){
        if(!admin || !b)fail(403);
        if(b.action==='pair')return send(200,drive.pairing(driveCookie));
        if(b.action==='claim'){
          if(!noAuth&&!eq(auth,'Bearer '+ADMIN_TOKEN))fail(403);
          res.setHeader('Set-Cookie','cortex_drive='+drive.claim(b.code)+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=600');
          return send(200,{choosing:true});
        }
        if(b.action==='setup'){
          const origin=req.headers.origin;
          if(!origin || new URL(origin).host!==req.headers.host || (!noAuth && browserOrigin && origin!==browserOrigin.origin))fail(403);
          return send(200,await drive.setup(b,origin));
        }
        if(b.action==='start'){
          const flow=await drive.start();
          res.setHeader('Set-Cookie','cortex_drive='+flow.cookie+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=900'+
            (req.headers.origin?.startsWith('https:')?'; Secure':''));
          return send(200,{url:flow.url});
        }
        if(b.action==='disconnect'){
          return send(200,await drive.disconnect(b.account));
        }
        if(['folders','connect'].includes(b.action)){
          const result=await drive.choose(driveCookie,b);
          if(result.queued)void drive.tick();
          return send(200,result);
        }
        fail(400);
      }
      if(path==='/api/model-routing')return send(200,await saveTaskRouting(controlPool,llmConfig,b));
      if(path==="/api/remote-inference"){
        if(!admin)fail(403);
        if(typeof b?.enabled!=='boolean')fail(400);
        return send(200,(await controlPool.query("UPDATE llm_remote_setting SET enabled=$1 WHERE singleton RETURNING enabled",[b.enabled])).rows[0]);
      }
      if(path==="/api/local-inference" && b) return send(200,await setGpu(pool,llmConfig,b));
      if(path==='/api/maintenance'){
        if(!admin)fail(403);
        if(!bank)fail(403);
        const scopes=await availableMaintenanceScopes(pool,bank);
        if(b?.scopes===true)return send(200,{scopes:scopes.map(({account,project})=>({account,project})),actions:Object.keys(actions)});
        const scope=scopes.find(s=>s.account===b?.account && s.project===b?.project);
        if(!scope)fail(403);
        if(b.run===true){
          if(!llmConfig)return send(503,{error:'Configure maintenance inference to run a sweep.'});
          if(manualRuns.get(maintenanceKey(scope))!=='running'){
            manualRuns.set(maintenanceKey(scope),'running');
            void runMaintenance(scope,true).then(()=>manualRuns.delete(maintenanceKey(scope))).catch(()=>{
              manualRuns.set(maintenanceKey(scope),'failed');log.warn('maintenance.manual_failed');
            });
          }
          return send(202,{manual:'running'});
        }
        if(b.runStatus===true)return send(200,{manual:manualRuns.get(maintenanceKey(scope))||'idle'});

        return send(200,{...await reviewRequest(pool,scope,b,llmConfig),manual:manualRuns.get(maintenanceKey(scope))||'idle'});
      }
      if (!b || !str(b.account)) fail(400);
      if(path==='/api/guidance-standards'){
        if(!admin||selected)fail(403);
        if(b.action==='list')return send(200,await entries(pool,b.account,config.accounts?.[b.account]?.pabloStandards));
        if(b.action!=='revise')fail(400);
        return send(200,await revise(pool,b.account,b));
      }
      if(path==='/api/delete-ingest' && req.method==='POST' && admin)return send(200,await deleteIngest(controlPool,DATABASE_URL,b));
      if(path==='/api/replay' && req.method==='POST'){
        if(!admin)fail(403);
        if(!replayDir || b.confirm!=='CREATE INGEST')fail(400);
        try{await writeFile(replayDir+'/request','replay\n',{flag:'wx',mode:0o600});}
        catch(e){if(e.code==='EEXIST')fail(409);throw e;}
        return send(202,{phase:'Queued'});
      }
      if(path==='/api/inspect' && admin)return send(200,await linkSavedTopics(controlPool,
        await acceptanceSnapshot(pool,b.account,query,b.view==='graph',controlPool),b.account,bank,bankStarted));
      if(path==='/api/topics'){
        if(!admin)fail(403);
        const stream=b.action==='hierarchy'&&req.headers.accept==='application/x-ndjson';
        const progress=event=>{
          if(res.destroyed)throw Error('Client disconnected');
          if(!res.headersSent)res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'});
          res.write(JSON.stringify(event)+'\n');
        };
        const result=await topicRequest(pool,controlPool,b,{policy:query,config:llmConfig,bank,started:bankStarted,
          settings:config.accounts?.[b.account],progress:stream?progress:undefined,profile:profiles.find(p=>p.account===b.account && p.project===b.project)});
        if(stream){progress({done:true,namingError:result.namingError});return res.end()}
        return send(200,result);
      }
      if(path==='/api/import-control'){
        if(!admin)fail(403);
        if(['pdf','website'].includes(b.kind) && b.action==='replay' && str(b.id))
          return send(200,await importDocument(pool,{account:b.account},b.id));
        const receipt=await importControl(pool,b,chatQuery());
        if(b.kind==='chat')for(const wake of waiters)wake();
        return send(200,receipt);
      }
      if(path==='/api/analysis-review'){
        if(!admin)fail(403);
        if(!str(b.project))fail(400);
        if(b.action){
          if(selected)fail(403);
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
        if(operation==='publications'){
          if(selected||req.headers['sec-fetch-site']==='cross-site'||req.headers['content-type']?.split(';')[0]!=='application/json'||
            req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail(403);
          return send(200,await publications(pool,config,b));
        }
        if(b.project==null||b.project==='')b.project=unassigned;
        const investigationEnv=()=> ({config:config.investigation,models:llmConfig,control:controlPool,
            settings:config.accounts?.[b.account],policy:query,profiles,bank,started:bankStarted,
            external:config.investigation?.enabled?arxivTools(controlPool,b,config.investigation,fetch,config.accounts?.[b.account]?.projects?.[b.project]?.externalDestinations):undefined});
        if(operation==='connection-feedback')return send(200,await connectionStore(pool,controlPool,b,config.accounts?.[b.account],bank,undefined,config.investigation?.connections?.candidateTtlHours).feedback());
        if(operation==='discussions')return send(200,await discussions(pool,b,config.accounts?.[b.account]));
        if(operation==='classified')return send(200,await classifiedEvidence(pool,b,config.accounts?.[b.account]));
        if(operation==='connections'){
          if(!str(b.task,2000)||!str(b.project)||b.provider&&!['local','openai','anthropic'].includes(b.provider))fail(400);
          if(b.anchor&&(!str(b.anchor.project)||!!b.anchor.passage===!!b.anchor.version||!/^\d{1,18}$/.test(b.anchor.passage||b.anchor.version)))fail(400);
          return send(200,await investigator(pool,{...parseBrief({...b,project_brief:b.project_brief||b.task}),project_brief:b.project_brief,account:b.account,project:b.project,anchor:b.anchor},{...investigationEnv(),connections:true}));
        }
        if(operation==='query-read'){
          if(!str(b.account)||!str(b.project)||!str(b.tool,80)||!b.args||typeof b.args!=='object'||Array.isArray(b.args))fail(400);
          if(b.public_query!==undefined&&!str(b.public_query,512))fail(400);
          if(config.investigation?.registry?.[b.tool]?.adapter==='arxiv_search'&&(!b.public_query||b.public_query!==b.args.query))fail(400);
          const context=investigationEnv();
          return send(200,await investigator(pool,{account:b.account,project:b.project}, {...context,manualRead:{tool:b.tool,args:b.args}}));
        }
        if(operation==='guidance-record'){
          if(!str(b.project)||!str(b.source_project))fail(400);
          if(!permitsProject(config.accounts?.[b.account],b.project,b.source_project))fail(403);
          return send(200,await evidenceRequest(pool,'get',{account:b.account,project:b.source_project,version:b.version},bank));
        }
        if(operation==='guidance-passage'){
          if(!str(b.project)||!str(b.source_project))fail(400);
          if(!permitsProject(config.accounts?.[b.account],b.project,b.source_project))fail(403);
          const p=await evidenceRequest(pool,'passage',{account:b.account,project:b.source_project,passage:b.passage});
          if(!p.current)fail(404);
          return send(200,p);
        }
        if(operation==='save-candidate'){
          if(!config.investigation?.enabled)fail(409);
          if(selected)fail(403);
          return send(200,await saveCandidate(controlPool,b,config.investigation,config.accounts?.[b.account]?.projects?.[b.project]?.writeProjects));
        }
        if(operation==='guidance'&&b.mode==='configured')b.mode=config.investigation?.defaultMode||'search';
        if(operation==='guidance'&&b.mode==='auto'){
          b.auto=!!(config.investigation?.enabled&&config.investigation.autoRoute.enabled);
          b.mode=b.auto?'investigate':'search';
        }
        if(operation==='guidance' && b.mode==='search'){
          const scopes=await searchScopes(pool,b.account,b.project,config.accounts?.[b.account],b.project_filter);
          return send(200,await evidenceRequest(pool,'passages',{account:b.account,project:b.project,query:b.task,eventFrom:b.eventFrom,eventBefore:b.eventBefore,knownBy:b.knownBy},bank,scopes));
        }
        if(operation==='guidance' && b.mode==='investigate'){
          if(!str(b.project)||!str(b.account)||!str(b.task,2000)||b.project_brief!=null&&!str(b.project_brief,6000)||b.provider && !['local','openai','anthropic'].includes(b.provider))fail(400);
          if(b.constraints && (!Array.isArray(b.constraints)||!b.constraints.every(x=>str(x,512))))fail(400);
          // The general-query MCP binding can omit the project brief. Validate REST callers identically.
          const validated=parseBrief({...b,project_brief:b.project_brief||b.task});
          const request={...validated,account:b.account,project:b.project,auto:b.auto===true};
          const result=await investigator(pool,request,investigationEnv());
          return send(200,result);
        }
        if(operation==='guidance'){
          if(!str(b.project))fail(400);
          return send(200,await guidance(pool,b,{config:llmConfig,control:controlPool,settings:config.accounts?.[b.account],profiles,snapshot:selected}));
        }
        if(operation==='passage'&&!b.source_project&&/^[1-9]\d{0,17}$/.test(b.passage)){
          const {rows}=await pool.query('SELECT project FROM hydrated_passages WHERE account=$1 AND passage=$2',[b.account,b.passage]);
          b.source_project=rows[0]?.project;
        }
        if(operation==='passage'&&b.source_project){
          if(!permitsProject(config.accounts?.[b.account],b.project,b.source_project))fail(403);
          b.project=b.source_project;
        }
        let scopes=operation==='passages'?await searchScopes(pool,b.account,b.project,config.accounts?.[b.account],b.project_filter):undefined;
        if(operation==='passages'&&b.strategy==='graph'){
          const choices=b.project_filter?await searchScopes(pool,b.account,b.project,config.accounts?.[b.account]):scopes;
          let selected=scopes;
          if(b.graphProjects!==undefined){
            if(!Array.isArray(b.graphProjects)||b.graphProjects.some(p=>typeof p!=='string'))fail(400,'Invalid graph projects');
            if(b.graphProjects.some(p=>!choices.includes(p)))fail(403,'Project outside graph scope');
            selected=[...new Set(b.graphProjects)];
          }else if(b.excludeCurrent===true)selected=scopes.filter(p=>p!==b.project);
          const result=await evidenceRequest(pool,operation,b,bank,selected,config.accounts?.[b.account]);
          return send(200,{...result,availableProjects:choices,selectedProjects:selected});
        }
        if(scopes&&b.excludeCurrent===true)scopes=scopes.filter(p=>p!==b.project);
        if(operation==='passages'&&b.strategy==='timeline'){
          delete b.topicRefs;
          if(b.topic){
            const topics=await topicRequest(pool,controlPool,{account:b.account,project:b.project_filter||b.project,action:'saved'},{config:llmConfig,policy:query,bank,started:bankStarted});
            const topic=topics.topics?.find(t=>t.id===b.topic);
            if(!topic)fail(404);
            b.topicRefs=topic.members.flatMap(m=>m.evidence);
          }
        }
        const result=await evidenceRequest(pool,operation,b,bank,scopes,config.accounts?.[b.account]);
        if(operation==='ask'||(operation==='result' && ['queued','synthesizing'].includes(result.state))) void runInvestigations(bank);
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
        if(!rows.length && b.documentId){
          const d=(await pool.query("SELECT to_jsonb(d)->'drive'->>'sha256' AS sha FROM documents d WHERE account=$1 AND id=$2",[b.account,b.documentId])).rows[0];
          if(/^[a-f0-9]{64}$/.test(d?.sha)){
            const file=await open('/var/lib/cortex-drive/blobs/'+d.sha);
            res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
            const stream=file.createReadStream();res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);return;
          }
        }
        if(!rows.length) fail(404);
        const original=await readOriginal(rows[0]);
        res.writeHead(200,{"Content-Type":"application/octet-stream","Content-Disposition":"attachment","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
        return res.end(original);
      }
      if (path === "/api/passage") {
        if (!str(b.id) || !Number.isInteger(b.page) || b.page < 1 || b.page > 500) fail(400);
        const {rows} = await pool.query("SELECT title,url,content_date,date_basis,first_seen,to_jsonb(documents)->'folder_source' AS source,pages->>($3::int-1) AS body,jsonb_array_length(pages) AS count FROM documents WHERE account=$1 AND id=$2",[b.account,b.id,b.page]);
        if (rows[0]?.body == null) fail(404);
        return send(200,rows[0]);
      }
      if (path === "/api/recall") {
        if (!admin) fail(403);
        if (!str(b.query,1000)) fail(400);
        try { return send(200,{hits:await recall(pool,b.query.trim(),bank,b.account,b.project)}); }
        catch {return send(503,{error:"Hindsight search unavailable"});}
      }
      if (path === "/api/conversation") {
        if (!admin) fail(403);
        if (!str(b.id)) fail(400);
        const {rows} = await pool.query(
          `SELECT c.title,to_jsonb(c)->'source_archive' AS archive,t.turn,t.role,t.body,coalesce(t.message_created,t.source_time,t.folder_created) AS source_time FROM chats c
           LEFT JOIN turns t USING(account,id)
           WHERE c.account=$1 AND c.id=$2 AND NOT c.erased
           ORDER BY t.position NULLS LAST,t.source_time NULLS LAST,t.turn`,
          [b.account,b.id]);
        if (!rows.length) fail(404);
        const messages=rows.filter(r=>r.turn!==null).map(({turn,role,body,source_time})=>({turn,role,body,...(source_time&&{source_time})}));
        const archive=rows[0].archive;
        if(b.original===true){
          if(!archive || !/^[0-9a-f]{64}$/.test(archive.sha256))fail(404);
          if(!(await pool.query("SELECT 1 FROM ("+query+") q WHERE account=$1 AND id=$2 AND effective='include'",[b.account,b.id])).rowCount)fail(403);
          const bytes=await readFile('/var/lib/cortex-chats/'+archive.sha256);
          if(createHash('sha256').update(bytes).digest('hex')!==archive.sha256)throw Error('Source archive changed');
          const retained=new Map(messages.map(t=>[t.turn,t.body])),offsets=new Map();
          const decisions=await pool.query("SELECT turn,decision FROM import_decisions WHERE account=$1 AND id=$2 AND decision->>'decision'='retain'",[b.account,b.id]);
          for(const {turn,decision} of decisions.rows)if(Number.isSafeInteger(decision.start)){
            const known=offsets.get(turn)||new Set();known.add(decision.start);offsets.set(turn,known);
          }
          const original=bytes.toString('utf8').trimEnd().split(/\r?\n/).slice(1).map(line=>{
            const item=JSON.parse(line).payload.item;
            const body=item.content.map(c=>c.text).join('\n'),excerpt=retained.get(item.id);
            let offset=null;
            if(excerpt){
              const known=[...(offsets.get(item.id)||[])].filter(i=>body.startsWith(excerpt,i));
              if(known.length===1)offset=known[0];
              else if(body.includes(excerpt)&&body.indexOf(excerpt)===body.lastIndexOf(excerpt))offset=body.indexOf(excerpt);
            }
            return {turn:item.id,role:item.type==='UserMessage'?'user':'assistant',body,offset};
          });
          return send(200,{title:rows[0].title,messages:original,count:original.length,original:true,archive});
        }
        const saved=await pool.query("SELECT points FROM chat_research_digests WHERE account=$1 AND id=$2",[b.account,b.id]);
        return send(200,{fixture:Boolean(selected && ["canopy-review","transit-review","estuary-review"].includes(b.id)),title:rows[0].title,archive,messages,count:messages.length,summary:saved.rows[0]?.points ?? digest(messages)});
      }
      if(path==="/api/document")return send(200,await importDocument(pool,b));
      const capture=device && ['/api/discover','/api/import','/api/attachment'].includes(path);
      const selection=capture && !selected && req.headers['x-cortex-chat-selection'];
      const ticket=capture&&!selected&&b.scanTicket;
      if(capture){
        query=chatQuery();
        if(ticket){
          if(!str(ticket,36)||!device[1].accounts.includes(b.account))fail(403);
          query=chatQuery("EXISTS(SELECT FROM watched_folders f JOIN scheduled_folder_chats m ON m.folder_id=f.id WHERE f.enabled AND f.account=c.account AND m.chat=c.id AND f.scheduled_scan="+pg.escapeLiteral(ticket)+" AND f.device="+pg.escapeLiteral(device[0])+")");
        }
        if(selection){
          if(typeof selection!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(selection)||!device[1].accounts.includes(b.account))fail(403);
          const grant="SELECT 1 FROM worker_chat_requests g WHERE g.id="+pg.escapeLiteral(selection)+" AND g.device="+pg.escapeLiteral(device[0])+" AND g.database_name='' AND g.outcome IS NULL";
          query=chatQuery("EXISTS ("+grant+" AND g.account=c.account AND g.chat_ids ? c.id)");
        }
      }
      const decisions=path==='/api/import' && device && Array.isArray(b.turns) && b.turns.length<=500 ?
        await classifyBatch(pool,llmConfig,profiles,b,query,controlPool,bank) : null;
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
      if(ticket){
        const folder=(await db.query("SELECT id,kind FROM watched_folders WHERE scheduled_scan=$1 AND account=$2 AND device=$3 AND enabled AND kind IN ('chatgpt-export','claude-export') FOR SHARE",[ticket,b.account,device[0]])).rows[0];
        if(!folder)fail(403);
        if(path==='/api/discover'){
          if(b.feedKind!==folder.kind||!str(b.id))fail(403);
          await db.query('INSERT INTO scheduled_folder_chats VALUES($1,$2) ON CONFLICT DO NOTHING',[folder.id,b.id]);
        }else if(!(await db.query('SELECT FROM scheduled_folder_chats WHERE folder_id=$1 AND chat=$2',[folder.id,b.id])).rowCount)fail(403);
      }
      if(selection && !(await db.query("SELECT 1 FROM worker_chat_requests WHERE id=$1 AND device=$2 AND account=$3 AND database_name='' AND outcome IS NULL AND chat_ids ? $4 FOR SHARE",[selection,device[0],b.account,b.id])).rowCount)fail(403);
      let groupProfile;
      let result = { revision: rev };
      if(['/api/markdown-start','/api/markdown-sync','/api/markdown-body'].includes(path) && device && !selected){
        if(b.revision!==rev)fail(409);
        if(!b.scanTicket&&(await db.query('SELECT FROM ingest_schedules WHERE account=$1',[b.account])).rowCount)fail(409);
        if(b.scanTicket&&!(await db.query("SELECT FROM watched_folders WHERE id=$1 AND device=$2 AND account=$3 AND scheduled_scan=$4 AND enabled AND kind='markdown' FOR SHARE",[b.folderId,device[0],b.account,b.scanTicket])).rowCount)fail(403);
        try{result=await markdownRequest(db,device[0],b,path.split('-').at(-1),b.scanTicket?b.folderId:null);}
        catch(error){log.warn('ingest.markdown_failed',{folder:b.folderId,device:device[0],reason:error.message});throw error}
      }else if(path==="/api/attachment" && device) {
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
        const format=artifactFormat(b.name);
        if(format && hash && stored.rows[0].sha256===hash &&
          !(await db.query('SELECT 1 FROM artifact_knowledge WHERE account=$1 AND sha256=$2 AND format=$3',[b.account,hash,format])).rowCount){
          const points=extractArtifact(Buffer.from(b.base64,'base64'),format);
          await db.query('INSERT INTO artifact_knowledge VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[b.account,hash,format,JSON.stringify(points)]);
        }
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
        if(b.project==null||b.project==='')b.project=unassigned;
        if (!str(b.id) || !str(b.project) || !str(b.title, 1024)) fail(400);
        if(str(b.sourcePath,8192)&&str(b.feedKind,64))await controlPool.query(`INSERT INTO chat_source_locations(account,feed,chat,device,path,member) VALUES($1,$2,$3,$4,$5,$6)
          ON CONFLICT(account,feed,chat,device) DO UPDATE SET path=excluded.path,member=excluded.member
          WHERE (chat_source_locations.path,chat_source_locations.member) IS DISTINCT FROM (excluded.path,excluded.member)`,
          [b.account,b.feedKind,b.id,device[0],b.sourcePath,str(b.sourceMember,2048)?b.sourceMember:null]);
        if(manualWriter){
          // Inherit the live policies only for records actually encountered by the selected collector.
          const [project,chat,profile]=await Promise.all([
            controlPool.query('SELECT choice FROM projects WHERE account=$1 AND project=$2',[b.account,b.project]),
            controlPool.query('SELECT choice,erased FROM chats WHERE account=$1 AND id=$2',[b.account,b.id]),
            controlPool.query('SELECT mode FROM research_import_profiles WHERE account=$1 AND project=$2',[b.account,b.project])
          ]);
          await db.query('INSERT INTO projects(account,project,choice) VALUES($1,$2,$3) ON CONFLICT(account,project) DO UPDATE SET choice=excluded.choice',[b.account,b.project,project.rowCount?project.rows[0].choice:'include']);
          await db.query('INSERT INTO research_import_profiles VALUES($1,$2,$3) ON CONFLICT(account,project) DO UPDATE SET mode=excluded.mode',[b.account,b.project,profile.rows[0]?.mode??'research']);
          if(chat.rowCount)await db.query("INSERT INTO chats(account,id,project,title,choice,erased) VALUES($1,$2,$3,'',$4,$5) ON CONFLICT(account,id) DO UPDATE SET choice=excluded.choice,erased=excluded.erased",[b.account,b.id,b.project,chat.rows[0].choice,chat.rows[0].erased]);
        }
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
          result.manifest=(await db.query("SELECT turn,role,encode(sha256(convert_to(body,'UTF8')),'hex') AS hash,source_time,folder_created,message_created,parent_id,position FROM turns WHERE account=$1 AND id=$2",[b.account,b.id])).rows;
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
        if(b.turns.length && row.import_mode==='research' && profiles.some(p=>p.account===b.account&&p.project===row.project)
          && decisions?.project!==row.project) fail(409);
        if(decisions && decisions.project!==row.project)fail(409);
        const skipped=[];
        for (const t of b.turns) {
          if (
            !str(t.id) ||
            !["user", "assistant"].includes(t.role) ||
            !str(t.text, 1500000) || [t.folderCreated,t.createdAt].some(v=>v!=null&&(typeof v!=='string'||!Number.isFinite(Date.parse(v))||!/(Z|[+-]\d\d:\d\d)$/.test(v)))
          )
            fail(400);
          const originalText=t.text;
          if(row.import_mode==="research"){
            const d=decisions?.items.get(t.id);
            if(d?.decision==='review'){skipped.push(t.id);continue;}
            const reason=d?(d.decision==='skip'?d.reason:null):skipReason(t.text);
            if(reason && t.role==='assistant' && t.hasOutputs===true){
              t.text='[Generated file]';
            }else if(reason){
              const receipt=await db.query("INSERT INTO research_import_skips SELECT $1,$2,$3,$4 WHERE NOT EXISTS(SELECT FROM turns WHERE account=$1 AND id=$2 AND turn=$3) ON CONFLICT(account,id,turn) DO UPDATE SET reason=excluded.reason RETURNING turn",[b.account,b.id,t.id,reason]);
              if(receipt.rowCount) skipped.push(t.id);
              continue;
            }
            if(d?.decision==='retain')t.text=t.text.slice(d.start,d.end);
          }
          await db.query("DELETE FROM research_import_skips WHERE account=$1 AND id=$2 AND turn=$3",[b.account,b.id,t.id]);
          await db.query(
            `INSERT INTO turns(account,id,turn,role,body,source_time,parent_id,position,source_hash,folder_created,message_created)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$11,$12) ON CONFLICT(account,id,turn)
             DO UPDATE SET role=excluded.role,body=excluded.body,source_time=excluded.source_time,folder_created=coalesce(turns.folder_created,excluded.folder_created),message_created=coalesce(turns.message_created,excluded.message_created),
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
              t.folderCreated??null,t.createdAt??null,
            ],
          );
        }
        result.skipped=skipped;
        if(b.complete===true){
          groupProfile=row.import_mode==='research' && profiles.find(p=>p.account===b.account&&p.project===row.project);
          await refreshDigest(db,b.account,b.id,Boolean(groupProfile));
        }
        if (b.complete === true)
          await db.query(
            "UPDATE chats SET imported=now(),replay_pending=false,selected_import=selected_import OR $3 WHERE account=$1 AND id=$2",
            [b.account, b.id,Boolean(selection||ticket)],
          );
      } else if (path === "/api/health" && device) {
        const uploadErrors=b.uploadErrors??null;
        if (!str(b.kind) || !Number.isSafeInteger(b.errors) || b.errors < 0 || (uploadErrors!==null && (!Number.isSafeInteger(uploadErrors)||uploadErrors<0)))
          fail(400);
        await db.query(
          "INSERT INTO feeds(device,account,kind,seen,errors,upload_errors) VALUES($1,$2,$3,now(),$4,$5) ON CONFLICT(device,account,kind) DO UPDATE SET seen=now(), errors=excluded.errors,upload_errors=excluded.upload_errors",
          [device[0], b.account, b.kind, b.errors,uploadErrors],
        );
        if(!selected && b.folderId && b.scanTicket && b.revision===rev)await db.query('UPDATE watched_folders SET scheduled_scan=NULL WHERE device=$1 AND account=$2 AND id=$3 AND scheduled_scan=$4',[device[0],b.account,b.folderId,b.scanTicket]);
        if(!selected && b.folderId && b.revision===rev)await db.query('UPDATE watched_folders SET checked=now(),errors=$4,upload_errors=$5 WHERE device=$1 AND account=$2 AND id=$3 AND enabled',[device[0],b.account,b.folderId,b.errors,uploadErrors]);
      } else if (path === "/api/policy" && device) {
        if (b.ack === undefined) {
          if(!selected)result.scheduleManaged=!!(await db.query('SELECT FROM ingest_schedules WHERE account=$1',[b.account])).rowCount;
          if(!selected && b.inbox===true)result.folders=(await db.query('SELECT id::text,kind,folder,origin,checked,scheduled_scan FROM watched_folders WHERE device=$1 AND account=$2 AND enabled AND (NOT $3 OR scheduled_scan IS NOT NULL) ORDER BY id',[device[0],b.account,result.scheduleManaged])).rows;
          if(!b.foldersOnly)result.chats = (
            await (manualWriter?controlPool:db).query(
              "SELECT id,choice FROM chats WHERE account=$1 AND choice IS NOT NULL",
              [b.account],
            )
          ).rows;
          if(!b.foldersOnly)result.projects = (
            await (manualWriter?controlPool:db).query(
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
      if(manualWriter && selected && path==='/api/import'){
        await controlPool.query("UPDATE worker_chat_requests SET progress_at=now() WHERE database_name=$1 AND device=$2 AND account=$3 AND outcome IS NULL AND chat_ids ? $4 AND (progress_at IS NULL OR progress_at<now()-interval '10 seconds')",[selected,device[0],b.account,b.id]).catch(()=>log.warn('capture.progress_pending'));
      }
      if(groupProfile){db.release();db=null;await groupImportedChat(pool,controlPool,llmConfig,groupProfile,b,query,bank)}
      if (["/api/rule","/api/import-mode"].includes(path)) for (const wake of waiters) wake();
      send(200, result);
    } catch (e) {
      if (db) await db.query("ROLLBACK").catch(() => {});
      if(res.destroyed)return;
      if(res.headersSent)return res.end(JSON.stringify({error:'Topic naming interrupted. Run discovery again to retry.'})+'\n');
      send(Number.isInteger(e.code) ? e.code : 500, {
        error: Number.isInteger(e.code) ? (e.message || e.code) : "server error",
      });
    } finally {
      db?.release();
      if(scopedPool)await scopedPool.end();
    }
  })
  .listen(Number(process.env.PORT || 8080), process.env.HOST || "127.0.0.1",()=>log.info('api.listening'));
