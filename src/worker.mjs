import {config,readConfig} from './config.mjs';
import {
  readFile,
  writeFile,
  rename,
  mkdir,
  readdir,
  unlink,
} from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { createHash } from "node:crypto";
import {syncMarkdown} from './ingestion/markdown-source.mjs';
import {syncFiles} from './ingestion/folder-files.mjs';
import {scanChanges} from './ingestion/scan-changes.mjs';
import {filesPath,inboxPath} from "./ingestion/watched-folders.mjs";
import { scan,localLibrary } from "./ingestion/sources.mjs";
import {homedir,tmpdir} from 'node:os';
import {mkdtemp,rm} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import { original } from "./ingestion/attachments.mjs";
import {log} from './logging.mjs';
import {existsSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
const workerId=process.env.CORTEX_WORKER_ID;
const conf=workerId?config.workers?.[workerId]:process.argv[2]&&!process.argv[2].startsWith('--')?readConfig(process.argv[2]):undefined;
if(!conf)throw Error('Select a configured worker with CORTEX_WORKER_ID or supply a worker file');
const uploadTurns=config.ingestion?.uploadTurns??12;
if(!Number.isInteger(uploadTurns)||uploadTurns<1||uploadTurns>500)throw Error('ingestion.uploadTurns must be between 1 and 500');
const itemResults=new Map();
const result=(id,state,reason='')=>itemResults.set(id,{item:id,state,reason:reason.slice(0,500)});
const probe = process.argv.includes("--probe");
const trayDir=!probe&&!process.argv.includes('--once')&&process.env.CORTEX_AGENT_STATUS_DIR;
const trayFlag=name=>join(trayDir,name);
let traySync=false,passFailed=false,firstFailure='';
function failed(reason){
  passFailed=true;
  if(!firstFailure)firstFailure=reason;
}
function describe(error){
  return [error.message,error.cause?.code].filter(Boolean).join(' · ');
}
async function trayStatus(text,dir=trayDir,name='status'){
  await writeFile(join(dir,name+'.tmp'),text);
  await rename(join(dir,name+'.tmp'),join(dir,name));
}
const url = conf.url && new URL(conf.url);
if (
  !probe &&
  (!url || (url.protocol !== "https:" && !(url.protocol==="http:" &&
    (!process.env.WORKER_TOKEN || ["localhost", "127.0.0.1","[::1]"].includes(url.hostname)))))
)
  throw Error("Configure an HTTP or HTTPS worker URL; tokens require HTTPS or loopback");
const state = resolve(conf.checkpoint || (conf.pickerAccount?join(homedir(),'.cortex','worker-checkpoint.json'):"worker-checkpoint.json"));
let cache = {};
if (!probe) {
  try {
    cache = JSON.parse(await readFile(state));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
async function api(path, body) {
  const control=path==='worker-picker';
  const r = await fetch(new URL("/api/" + path, url), {
    method: body ? "POST" : "GET",
    headers: {
      ...(!control && conf.manual && process.env.CORTEX_RUN_KEY && {'x-cortex-run-key':process.env.CORTEX_RUN_KEY}),
      ...(!control && conf.selection && {'x-cortex-chat-selection':conf.selection}),
      ...(!control && conf.database && {"x-cortex-database":conf.database}),
      ...(process.env.WORKER_TOKEN && {Authorization:"Bearer "+process.env.WORKER_TOKEN}),
      ...((workerId||conf.device) && {'x-cortex-device':workerId||conf.device}),
      "Content-Type": "application/json",
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(path==='import'?180000:35000+(body?.waitSeconds||0)*1000),
  });
  if (!r.ok) {
    const detail=(path==='folder-file'||r.status===503 && path==='import') ? (await r.json().catch(()=>({}))).error : null;
    throw Object.assign(Error("HTTP "+r.status+" on /api/"+path+(path==="folder-file" && detail?": "+detail:"")+(path==="worker-picker" && r.status===409?": ingest request is no longer active":"")),{status:r.status,analysisPending:['Awaiting import analysis','Import needs review'].includes(detail)});
  }
  return r.json();
}
let savedCheckpoint,lastProgress=0,lastBatchLog=0;
async function save() {
  const data=JSON.stringify(cache),digest=hash(data);
  if(digest===savedCheckpoint)return;
  await mkdir(dirname(state), { recursive: true });
  await writeFile(state + ".tmp", data, { mode: 0o600 });
  await rename(state + ".tmp", state);
  savedCheckpoint=digest;
}
const spool = state + ".spool";
function selected(chat, policy) {
  const choices = [
    policy.chats.find((c) => c.id === chat.id)?.choice,
    policy.projects.find((p) => p.project === chat.project)?.choice,
  ];
  return !choices.includes("skip") && choices.includes("include");
}
async function spoolOffline(feed, policy) {
  if (!policy) return;
  await mkdir(spool, { recursive: true, mode: 0o700 });
  for await (const chat of scan(feed)) {
    if (chat.failure || !selected(chat, policy)) continue;
    await spoolChat(feed,chat);
  }
}
async function spoolChat(feed,chat){
    await mkdir(spool,{recursive:true,mode:0o700});
    for(const turn of chat.turns) for(const ref of turn.attachments || []) {
      const data=await original(ref,chat.attachmentSource,feed);
      if(data.bytes) ref.spoolBase64=data.bytes.toString("base64");
    }
    const data = JSON.stringify({ account: feed.account, chat });
    const name = join(
      spool,
      createHash("sha256").update(data).digest("hex") + ".json",
    );
    await writeFile(name + ".tmp", data, { mode: 0o600 });
    await rename(name + ".tmp", name);
}
async function drain(account, policy, feed) {
  let entries;
  try {
    entries = await readdir(spool);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
  const permitted=[];
  for (const name of entries.filter((n) => n.endsWith(".json"))) {
    const path = join(spool, name);
    const item = JSON.parse(await readFile(path, "utf8"));
    if (item.account !== account) continue;
    if (selected(item.chat, policy)) permitted.push(path);
    else await unlink(path);
  }
  // Purge newly excluded content even when replay of a permitted batch fails.
  for (const path of permitted) {
    const item=JSON.parse(await readFile(path,"utf8"));
    const { turns, attachmentSource, ...metadata } = item.chat;
    const check = await api("discover", { account, ...metadata });
    if (check.revision !== policy.revision)
      throw Error("Policy changed during spool replay");
    if (check.effective === "include")
      await upload(item.chat,account,policy.revision,feed,check);
    await unlink(path);
  }
}
const hash=value=>createHash("sha256").update(value).digest("hex");
async function upload(chat,account,revision,feed,policy){
  const key=JSON.stringify([account,chat.id]);
  const generation=JSON.stringify(['source-time-v1',chat.project,policy.import_mode,policy.replay_generation??revision]);
  const previous=cache[key]?.turns;
  if(cache[key]?.generation!==generation)cache[key]={generation,turns:{},dirty:true};
  const state=cache[key],pendingFiles=[];
  let batch=[],bytes=0,uploaded=0,skipped=0,unavailable=0;
  async function flush(complete){
    const receipt=await api("import",{account,id:chat.id,scanTicket:feed.scanTicket,revision,complete,turns:batch.map(x=>x.turn)});
    if(conf.pickerJob && !complete && Date.now()-lastProgress>15000){
      await api('worker-picker',{account,id:conf.pickerJob,progress:{item:chat.id}});
      lastProgress=Date.now();
    }
    if(conf.pickerJob && Date.now()-lastBatchLog>=30000){
      log.info('capture.picker_batch',{database:conf.database,chat:chat.id,batchTurns:batch.length});
      lastBatchLog=Date.now();
    }
    const omitted=new Set(receipt.skipped);
    for(const x of batch){
      state.turns[x.key]={signature:x.signature,body:x.body,omitted:omitted.has(x.turn.id)};
    }
    uploaded+=batch.length;batch=[];bytes=0;state.dirty=!complete;
  }
  const manifest=new Map((policy.manifest??[]).map(r=>[r.turn,r]));
  for(const [position,message] of chat.turns.entries()){
    const {attachments,...fields}=message,turn={...fields,position};
    if(message.role==='assistant' && attachments?.length)turn.hasOutputs=true;
    const id=JSON.stringify(message.id),saved=manifest.get(message.id);
    // Overlapping exports can carry the same message in differently dated files.
    const signature=hash(JSON.stringify({...turn,folderCreated:undefined}));
    if(saved && (!turn.folderCreated||saved.folder_created) && (!turn.createdAt||saved.message_created) && !policy.replay_pending && saved.hash===hash(turn.text) && saved.role===turn.role && saved.position===position &&
      (saved.parent_id??null)===(turn.parent??null) && (saved.source_time?Date.parse(saved.source_time):null)===(turn.at?Date.parse(turn.at):null))
      state.turns[id]={signature,body:saved.hash};
    const prior=state.turns[id];
    if(prior?.signature!==signature){
      const body=hash(turn.text);
      if(position>0)turn.previousTurn=chat.turns[position-1].id;
      const predecessor=prior?.body??saved?.hash??previous?.[id]?.body;
      if(predecessor)turn.previousHash=predecessor;
      const n=Buffer.byteLength(JSON.stringify(turn));
      if(n>1900000)throw Error("Turn exceeds upload limit");
      if(batch.length>=uploadTurns||bytes+n>1900000)await flush(false);
      batch.push({key:id,turn,signature,body});bytes+=n;
    }else skipped++;
    if(attachments?.length)pendingFiles.push({id,message,attachments});
  }
  if(batch.length||state.dirty)await flush(!pendingFiles.length);
  for(const {id,message,attachments} of pendingFiles){
    const entry=state.turns[id];
    if(entry.omitted)continue;
    for(const ref of attachments){
      const {spoolBase64,...identity}=ref,refKey=hash(JSON.stringify(identity));
      if(entry.files?.includes(refKey))continue;
      const data=spoolBase64!==undefined?{bytes:Buffer.from(spoolBase64,"base64")}:await original(identity,chat.attachmentSource,feed);
      const receipt=await api("attachment",{account,id:chat.id,scanTicket:feed.scanTicket,turn:message.id,revision,ref:refKey,name:ref.name,
        status:data.bytes?"stored":data.status,base64:data.bytes?.toString("base64")});
      if(receipt.status==="unavailable")unavailable++;
      (entry.files??=[]).push(refKey);
    }
  }
  if(state.dirty)await flush(true);
  return {unavailable,uploaded,skipped};
}
const changes=scanChanges();
const activeScans=new Set(),headers=new Map();
let lastCatalogHash,lastAck,ackTime=0;
let lastSuccess,uploadFailed;
let waitSeconds=0,uploadRequest,finishedUpload,supportsUploadWait=false;
function needsScan(key,roots){
  activeScans.add(key);
  return !conf.managed||process.argv.includes('--once')||changes.due(key,roots)||Boolean(uploadRequest)||traySync;
}
async function servePicker(){
  const account=conf.pickerAccount,root=conf.codexHome||process.env.CODEX_HOME||join(homedir(),'.codex');
  const feed={account,root,kind:'codex-local',sessionLibrary:true};
  const key=JSON.stringify(['library',account,root]);
  const roots=[{path:root,recursive:false,accept:(_,f)=>['session_index.jsonl','.codex-global-state.json','sessions','archived_sessions'].includes(f)},
    ...['sessions','archived_sessions'].map(dir=>({path:join(root,dir),recursive:true,
      accept:(event,file)=>event==='rename'||!headers.get(join(root,dir,file))?.header}))];
  let job;
  try{
    let chats,digest;
    if(needsScan(key,roots)||!lastCatalogHash){
      chats=[];
      for await(const {id,title,project,archived,projectless,path} of localLibrary(feed,headers))chats.push({id,title,project,archived,projectless,path:resolve(path)});
      digest=hash(JSON.stringify(chats));
    }
    job=await api('worker-picker',digest&&digest!==lastCatalogHash?{account,chats}:{account,poll:true});
    if(job.needCatalog){lastCatalogHash=null;changes.remove(key);return}
    if(digest)lastCatalogHash=digest;
  }catch(e){changes.remove(key);throw e}
  if(!job.id)return;
  const context={job:job.id,database:job.database||'live',device:workerId||conf.device,account,selected:job.chatIds.length};
  log.info('capture.picker_started',context);
  const dir=await mkdtemp(join(tmpdir(),'cortex-picker-'));
  try{
    const path=join(dir,'job.json');
    const options={manual:true,selection:job.database?undefined:job.id,pickerJob:job.progressSupported?job.id:undefined,device:workerId||conf.device,url:conf.url,database:job.database,checkpoint:join(dir,'state'),chatIds:job.chatIds,feeds:[{...feed,chatIds:job.chatIds}]};
    await writeFile(path,JSON.stringify(options),{mode:0o600});
    const env={...process.env,CORTEX_RUN_KEY:job.writerKey};
    delete env.CORTEX_WORKER_ID;
    let outcome='completed';
    const controller=new AbortController();
    let timer,stopped=false;
    const heartbeat=async()=>{
      try{await api('worker-picker',{account,id:job.id,heartbeat:true})}
      catch(error){
        if(error.status===409){controller.abort();return}
        log.warn('capture.picker_heartbeat_failed',{...context,reason:error.message});
      }
      if(!stopped)timer=setTimeout(heartbeat,30000);
    };
    if(job.heartbeatSupported)await heartbeat();
    try{await promisify(execFile)(process.execPath,[fileURLToPath(import.meta.url),path,'--once'],{env,windowsHide:true,signal:controller.signal})}
    catch{outcome='Selected conversations could not all be imported'}
    finally{stopped=true;clearTimeout(timer)}
    const results=await readFile(options.checkpoint+'.results','utf8').then(JSON.parse).catch(()=>undefined);
    const counts={},reasons=new Map();
    for(const row of results??[]){
      counts[row.state]=(counts[row.state]??0)+1;
      if(row.reason){
        const group=reasons.get(row.reason)??{reason:row.reason,count:0,exampleChat:row.item};
        group.count++;reasons.set(row.reason,group);
      }
    }
    log.info('capture.picker_report',{...context,counts,reported:results?.length??0,reasons:[...reasons.values()].sort((a,b)=>b.count-a.count).slice(0,8)});
    await api('worker-picker',{account,id:job.id,outcome,...(results&&{results})}).catch(error=>{
      throw Error('Final receipt for '+context.database+' (job '+job.id+'): '+error.message);
    });
    log.info('capture.picker_finished',{...context,outcome,reported:results?.length});
  }finally{await rm(dir,{recursive:true,force:true})}
}
async function cycle() {
  if(conf.managed&&!probe){
    try{
      supportsUploadWait=false;
      uploadRequest=undefined;
      const {uploadRequest:requested,supportsUploadWait:canWait,...settings}=await api('agent-config',{
        account:conf.pickerAccount,acceptUploads:!process.argv.includes('--once'),waitSeconds,finishedUpload,lastSuccess,uploadFailed
      });
      finishedUpload=undefined;lastSuccess=undefined;uploadFailed=false;
      Object.assign(conf,settings);
      if(conf.enabled===false)return;
      supportsUploadWait=canWait;
      uploadRequest=requested;
    }catch(error){failed('Loading agent settings: '+describe(error));log.warn('capture.settings_unavailable',{reason:firstFailure});if(process.argv.includes('--once'))process.exitCode=1;return}
  }
  const selected=conf.manual && conf.chatIds ? new Set(conf.chatIds) : null;
  let revision,checkpointTouched=false;
  const applied=new Map();
  const staticFeeds=conf.feeds||[];
  const inboxRoot=conf.foldersEnabled!==false&&(conf.inboxRoot||process.env.CORTEX_INBOX_ROOT||(conf.pickerAccount?join(homedir(),'Cortex Inbox'):process.platform==='win32'?null:'/mnt/cortex-inbox'));
  if(conf.pickerAccount&&conf.pickerEnabled!==false&&!probe){
    try{await servePicker()}catch(e){failed('Chat upload: '+describe(e));log.warn('capture.picker_failed',{reason:e.message});if(process.argv.includes('--once'))process.exitCode=1}
  }
  const accounts=new Set([...(conf.inboxAccounts||[]),...staticFeeds.map(f=>f.account)]);
  const feeds=[...staticFeeds],scheduled=new Set();
  if(!probe && !conf.database && inboxRoot)for(const account of accounts){
    if(!feeds.some(f=>f.account===account))feeds.push({account,settingsOnly:true});
  }
  for (const configured of feeds) {
    let feed=configured;
    let uploadedTurns=0, skippedTurns=0, chats = 0,
      turns = 0,
      errors = 0;
    try {
      if(feed.files){
        revision=feed.revision;
        const key=JSON.stringify(['files',inboxRoot,feed.account,feed.folderId,revision]);
        if(!feed.files.scheduled_scan&&!needsScan(key,[{path:await filesPath(inboxRoot,feed.files.folder),recursive:true}]))continue;
        checkpointTouched=true;
        let uploadErrors=0;
        errors=await syncFiles(inboxRoot,{...feed.files,account:feed.account},cache,body=>api('folder-file',{...body,account:feed.account,revision,scanTicket:feed.files.scheduled_scan}),(path,error,stage)=>{
          if(stage==='upload')uploadErrors++;
          failed(path+': '+describe(error));
          log.warn('capture.folder_file_failed',{folder:feed.files.folder,path,stage,reason:describe(error)});
        });
        if(errors){passFailed=true;changes.remove(key)}
        await api('health',{account:feed.account,kind:'files',scanTicket:feed.files.scheduled_scan,errors:errors-uploadErrors,uploadErrors,folderId:feed.files.id,revision});
        if(errors&&process.argv.includes('--once'))process.exitCode=1;
        continue;
      }
      if(feed.markdown){
        revision=feed.revision;
        const key=JSON.stringify(['markdown',inboxRoot,feed.account,revision]);
        const roots=await Promise.all(feed.markdown.map(async f=>({path:await inboxPath(inboxRoot,f.folder),recursive:true})));
        if(!feed.scanTicket&&!needsScan(key,roots))continue;
        try{
          await syncMarkdown(inboxRoot,feed.markdown,(path,data)=>api(path,{...data,account:feed.account,revision,...(feed.scanTicket&&{folderId:feed.folderId,scanTicket:feed.scanTicket})}));
        }catch(e){failed('Markdown scan: '+describe(e));changes.remove(key);errors++;log.warn('capture.markdown_failed',{reason:e.message})}
        for(const f of feed.markdown)await api('health',{account:feed.account,kind:'markdown',scanTicket:feed.scanTicket,errors,folderId:f.id,revision});
        if(errors&&process.argv.includes('--once'))process.exitCode=1;
        continue;
      }
      let chatRules, projectRules;
      if (!probe) {
        let p;
        try {
          p = await api("policy", { account: feed.account,inbox:Boolean(!conf.database && inboxRoot),foldersOnly:feed.settingsOnly===true });
        } catch (e) {
          if (!feed.settingsOnly && !feed.folderId && (e instanceof TypeError || e.name === "TimeoutError"))
            await spoolOffline(feed, cache["policy:" + feed.account]);
          throw e;
        }
        revision=p.revision;
        if(!conf.manual && !scheduled.has(feed.account)){
          scheduled.add(feed.account);
          const markdown=(p.folders||[]).filter(f=>f.kind==='markdown');
          if(p.scheduleManaged){for(const f of markdown)feeds.push({account:feed.account,markdown:[f],kind:'markdown',revision,folderId:f.id,scanTicket:f.scheduled_scan})}
          else if(markdown.length)feeds.push({account:feed.account,markdown,kind:'markdown',revision});
          for(const f of (p.folders||[]).filter(f=>f.kind!=='markdown'))feeds.push({account:feed.account,folderId:f.id,scanTicket:f.scheduled_scan,kind:f.kind,folder:f.folder,lastScan:f.checked,revision,...(f.kind==='files'&&{files:f})});
        }
        if(feed.settingsOnly||(p.scheduleManaged&&!conf.manual&&!feed.folderId)){applied.set(feed.account,revision);continue}
        checkpointTouched=true;
        cache["policy:" + feed.account]=p;
        chatRules=new Map(p.chats.map(c=>[c.id,c.choice]));
        projectRules=new Map(p.projects.map(p=>[p.project,p.choice]));
        if(feed.folderId){
          if(feed.revision!==revision || !p.folders?.some(f=>f.id===feed.folderId))continue;
          feed={...feed,root:await inboxPath(inboxRoot,feed.folder)};
        }else await drain(feed.account,p,feed);
        applied.set(feed.account,revision);
      }
      const fileKey = (path) =>
        JSON.stringify([feed.scanTicket?"scheduled-attachments-v1":"attachments-v1", feed.account, feed.kind, path]);
      const pendingPaths=new Set();
      const checkpoint = probe
        ? null
        : {
            unchanged: (path, version) => {
              const saved=cache[fileKey(path)], expected=version+":"+revision;
              return saved===expected || (saved?.version===expected && Date.now()<saved.retryAt);
            },
            complete: (path, version) => {
              const value=version+":"+revision;
              cache[fileKey(path)]=pendingPaths.has(path)?{version:value,retryAt:Date.now()+3600000}:value;
            },
          };
      let unreadable=false;
      for await (const chat of scan(feed, checkpoint)) {
        if (chat.failure) {
          unreadable=true;errors++;
          continue;
        }
        if(conf.manual && conf.project && chat.project!==conf.project)continue;
        if(selected && !selected.has(chat.id))continue;
        chats++;
        turns += chat.turns.length;
        if (probe) continue;
        const { turns: messages, attachmentSource, ...metadata } = chat;
        try{
          const policy = await api("discover", {
            account: feed.account,
            ...metadata,scanTicket:feed.scanTicket,sourcePath:attachmentSource?.source&&resolve(attachmentSource.source),sourceMember:attachmentSource?.entry,feedKind:feed.kind,needsManifest:!cache[JSON.stringify([feed.account,chat.id])]?.generation,
          });
          const key = JSON.stringify([feed.account, chat.id]);
          const rules = [chatRules.get(chat.id), projectRules.get(chat.project)];
          if (
            policy.revision !== revision ||
            policy.effective !== "include" ||
            rules.includes("skip") ||
            (!feed.scanTicket && !(conf.manual && (conf.database||conf.selection)) && !rules.includes("include"))
          ) {
            delete cache[key];
            if(selected)result(chat.id,'skipped','Policy excluded this chat or changed during capture');
            continue;
          }
          try{
            const receipt=await upload(chat,feed.account,policy.revision,feed,policy);
            uploadedTurns+=receipt.uploaded;skippedTurns+=receipt.skipped;
            if(receipt.unavailable)log.info('capture.attachments_unavailable',{chat:chat.id,count:receipt.unavailable});
            if(selected)result(chat.id,'imported',receipt.unavailable?`${receipt.unavailable} attachment(s) unavailable`:'');
          }catch(error){if(!error.analysisPending)throw error;if(selected)result(chat.id,'deferred','Awaiting import analysis');if(!feed.folderId&&!selected)await spoolChat(feed,chat);pendingPaths.add(attachmentSource.source);errors++;}
        }catch(error){
          if(!selected)throw error;
          result(chat.id,'failed',error.message);errors++;
        }finally{
          if(conf.pickerJob && itemResults.has(chat.id))await api('worker-picker',{account:feed.account,id:conf.pickerJob,progress:itemResults.get(chat.id)});
        }
      }
      if(selected)for(const id of selected)if(!itemResults.has(id))result(id,unreadable?'failed':'skipped',unreadable?'Could not read selected chat':'Chat is no longer available');
    } catch (e) {
      errors++;
      if(selected)for(const id of selected)if(!itemResults.has(id))result(id,'failed','Source scan failed');
      failed(feed.kind+': '+describe(e));
      log.warn('capture.feed_failed',{feed:feed.kind,account:feed.account,reason:e.message});
    }
    if (!probe && !feed.settingsOnly)
      try {
        await api("health", { account: feed.account, kind: feed.kind, scanTicket:feed.scanTicket, errors,...(feed.files && {uploadErrors:0}),folderId:feed.folderId,revision });
      } catch (error) {
        failed('Reporting scan health: '+describe(error));
        errors++;
      }
    if(errors)failed(feed.kind+' scan reported '+errors+' errors');
    log.info('capture.scan',{feed:feed.kind,account:feed.account,database:conf.database||'live',job:conf.pickerJob,chats,visibleMessages:turns,uploadedTurns,skippedTurns,errors});
    if(probe || process.argv.includes('--once')) console.log(
      JSON.stringify({
        feed: feed.kind,
        chats,
        visibleMessages: turns,uploadedTurns,skippedTurns,
        errors,
      }),
    );
    if (errors && (probe || process.argv.includes("--once")))
      process.exitCode = 1;
  }
  if (!probe) {
    if(checkpointTouched)await save();
    // A worker acknowledges a workspace-wide revision only after every enrolled
    // account has applied it and the cached policies survive a restart.
    if (!conf.manual && revision && (!conf.managed||lastAck!==revision||Date.now()-ackTime>=60000) && [...accounts].every(account=>applied.get(account)===revision)) {
      try {await api("policy",{account:accounts.values().next().value,ack:revision});lastAck=revision;ackTime=Date.now();}
      catch(e) {
        failed('Acknowledging policy: '+describe(e));
        log.warn('capture.policy_ack_failed',{reason:describe(e)});
        if(process.argv.includes("--once")) process.exitCode=1;
      }
    }
  }
  return revision;
}
if(trayDir && conf.pickerAccount){
  async function updateProgress(){
    try{
      const p=await api('agent-config',{account:conf.pickerAccount,ingestProgress:true});
      const checked=p.processed??p.completed;
      const label=p.phase==='Indexing'?`Indexing · ${checked} processed · ${p.completed} imported`:
        Number.isInteger(checked)?(Number.isInteger(p.total)?`Ingesting (${checked}/${p.total} items)`:`Ingesting (${checked} items processed, counting total)`):'';
      await writeFile(trayFlag('ingest.tmp'),label);
      await rename(trayFlag('ingest.tmp'),trayFlag('ingest'));
    }catch{}
    setTimeout(updateProgress,5000).unref();
  }
  void updateProgress();
}
do {
  if(trayDir){
    if(existsSync(trayFlag('paused'))){
      await trayStatus('Paused');
      while(existsSync(trayFlag('paused')))await sleep(500);
    }
    traySync=existsSync(trayFlag('sync'));
    if(traySync)await unlink(trayFlag('sync'));
    await trayStatus('Syncing');
  }
  passFailed=false;
  firstFailure='';
  const started=Date.now();
  if(traySync)log.info('capture.manual_sync_started',{device:workerId||conf.device,account:conf.pickerAccount});
  activeScans.clear();
  let revision;
  try{revision=await cycle()}catch(error){
    if(!conf.managed||probe||process.argv.includes('--once'))throw error;
    failed(describe(error));log.warn('capture.cycle_failed',{reason:firstFailure});
  }
  if(conf.managed&&!probe&&!process.argv.includes('--once')&&conf.enabled!==false){
    if(!passFailed)lastSuccess=new Date().toISOString();
    if(uploadRequest){
      finishedUpload=uploadRequest;uploadFailed=passFailed;
      try{
        await api('agent-config',{account:conf.pickerAccount,acceptUploads:true,reportOnly:true,finishedUpload,lastSuccess,uploadFailed});
        finishedUpload=undefined;lastSuccess=undefined;uploadFailed=false;
      }catch{log.warn('capture.status_pending')}
    }
  }
  changes.retain(activeScans);
  if(conf.manual&&conf.chatIds&&process.argv.includes('--once'))
    await writeFile(state+'.results',JSON.stringify([...itemResults.values()]),{mode:0o600});
  if (probe || process.argv.includes("--once")) break;
  if(trayDir){
    if(!passFailed&&conf.enabled!==false)await writeFile(trayFlag('success'),'');
    if(traySync){
      const reason=firstFailure||(conf.enabled===false?'Agent disabled in server settings':'');
      await trayStatus(reason?'Failed · '+reason:'Completed',trayDir,'last-manual');
      log[reason?'warn':'info'](reason?'capture.manual_sync_failed':'capture.manual_sync_finished',{device:workerId||conf.device,account:conf.pickerAccount,elapsedMs:Date.now()-started,...(reason&&{reason})});
    }
    await trayStatus(passFailed?'Sync failed · '+firstFailure:conf.enabled===false?'Disabled by server':'Running');
    const until=Date.now()+1000*(conf.pollSeconds||25);
    while(Date.now()<until&&!existsSync(trayFlag('sync'))&&!existsSync(trayFlag('paused')))await sleep(Math.min(500,until-Date.now()));
    continue;
  }
  if(conf.managed){
    waitSeconds=supportsUploadWait?(conf.pollSeconds||25):0;
    if(!waitSeconds)await new Promise(resolve=>setTimeout(resolve,1000*(conf.pollSeconds||25)));
    continue;
  }
  try {
    await api("watch?revision=" + encodeURIComponent(revision));
  } catch {
    await new Promise((r) => setTimeout(r, 10000));
  }
} while (true);
