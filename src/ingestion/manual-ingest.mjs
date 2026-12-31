import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,link,unlink,readdir,realpath,stat} from 'node:fs/promises';
import {ingestName} from '../maintenance/ingest-databases.mjs';

const reject=(code,message)=>{throw Object.assign(Error(message),{code})};
const validFolder = p => typeof p==='string' && p.length<=2048 && !/[\\:\x00]/.test(p) && p.split('/').every(v=>v && v!=='.' && v!=='..');
export async function browseDrive(mount,folder=''){
  if(!mount)reject(503,'W11 Drive is unavailable');
  if(folder!=='' && !validFolder(folder))reject(400,'Invalid Drive folder');
  try{
    const root=await realpath(mount),path=resolve(root,folder);
    if(await realpath(path)!==path)reject(400,'Aliased Drive folder');
    const entries=await readdir(path,{withFileTypes:true});
    return {folders:entries.filter(e=>e.isDirectory() && !e.isSymbolicLink()).map(e=>folder?folder+'/'+e.name:e.name).sort()};
  }catch(e){if(typeof e.code==='number')throw e;reject(503,'W11 Drive folder unavailable')}
}
export async function manualState(dir){
  if(!dir)return {sources:[],phase:'Manual ingest unavailable'};
  const read=async(name,fallback)=>{
    try{return JSON.parse(await readFile(dir+'/'+name,'utf8'))}
    catch(e){if(e.code!=='ENOENT')throw e;return fallback}
  };
  const [sources,status,pending]=await Promise.all([read('manual-sources.json',[]),read('manual-status.json',{}),read('manual-request',null)]);
  // Older host inventories can survive a release until the first refresh finishes.
  const current=sources.filter(s=>s.kind!=='mounted-drive'&&!(s.kind==='codex-local'&&s.label?.startsWith('Frozen chats · ')));
  const live=pending?.destination==='live'&&!pending.name&&!pending.scheduled;
  const progress=live&&pending.id===status.id?await read('job-progress.json',null):null;
  return {sources:current,...status,pending:!!pending,queued:!!pending && pending.id!==status.id,
    ...(live&&{liveRequest:pending.id,progress,stopping:!!await stat(dir+'/stop-'+pending.id).catch(e=>{if(e.code!=='ENOENT')throw e})})};
}
export async function stopManual(dir,id){
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||id!==(await manualState(dir)).liveRequest)reject(409,'This live run is no longer active.');
  await writeFile(dir+'/stop-'+id,'true');
  return {stopping:true};
}
export async function queueManual(dir,body){
  if(!dir)reject(503,'Manual ingest unavailable');
  const previous=await manualState(dir);
  const {sources}=previous;
  if(body.action==='retry-items'){
    if(previous.pending||!previous.canRetryItems||previous.id!==body.id)reject(409,'This item retry receipt is no longer current.');
    return enqueue(dir,{id:randomUUID(),previous:previous.id,name:previous.database==='live'?'':previous.database,itemsOnly:true});
  }
  if(body.action==='retry-index'){
    if(previous.pending||previous.phase!=='Indexing incomplete'||previous.id!==body.id)reject(409,'This indexing receipt is no longer current.');
    const name=previous.database==='live'?'':previous.database;
    if(name&&!ingestName.test(name))reject(400,'Invalid destination');
    return enqueue(dir,{id:randomUUID(),previous:previous.id,name,indexOnly:true});
  }
  if(!['live','new'].includes(body.destination) || (body.destination==='new' && !(typeof body.name==='string' && ingestName.test(body.name))) ||
    (body.destination==='live' && body.name))reject(400,'Invalid destination');
  if(!Array.isArray(body.sources)||!body.sources.length||body.sources.length>500)reject(400,'Choose sources');
  const ids=new Set(),initialOutcomes=[],retryChoices=[];
  const selections=body.sources.flatMap(choice=>{
    if(!choice || typeof choice!=='object')reject(400,'Invalid source selection');
    const {id,filter=''}=choice;
    if(typeof id!=='string'||!id||id.length>512||ids.has(id))reject(400,'Invalid source selection');
    ids.add(id);
    const source=sources.find(s=>s.id===id);
    if(!source){
      initialOutcomes.push({state:'skipped',item:id,reason:'Source no longer in inventory'});
      return [];
    }
    if(!source||(source.optIn && choice.enableOnce!==true)||typeof filter!=='string'||filter.length>512||filter.includes('\0')||(filter&&!source.filter))reject(400,'Invalid source selection');
    const folders=choice.folders;
    if(source.kind==='w11-drive'){
      if(!Array.isArray(folders)||!folders.length||folders.length>500||!folders.every(validFolder))reject(400,'Select valid Drive folders');
    }else if(folders!==undefined)reject(400,'Unexpected Drive folders');
    const eligible=source.chats?.filter(c=>!filter.trim()||c.project===filter.trim()).map(c=>c.id);
    let chatIds=choice.chatIds??eligible;
    if(chatIds!==undefined){
      const allowed=new Set(eligible);
      if(!eligible||!Array.isArray(chatIds)||!chatIds.length||new Set(chatIds).size!==chatIds.length||chatIds.some(k=>typeof k!=='string'||k.length>512))reject(400,'Choose available chats');
      for(const id of chatIds)if(!allowed.has(id))initialOutcomes.push({state:'skipped',item:id,reason:'Chat no longer in selected scope'});
      chatIds=chatIds.filter(id=>allowed.has(id));if(!chatIds.length)return [];
    }
    const selection={id,filter:filter.trim(),...(chatIds&&{chatIds}),...(folders&&{folders:[...new Set(folders)]}),...(source.optIn&&{enableOnce:true})};
    if(source.unavailable){
      initialOutcomes.push({state:'deferred',sourceId:id,item:source.label||id,reason:source.unavailable});
      retryChoices.push(selection);return [];
    }
    return selection;
  });
  if(!selections.length)reject(400,'No selected sources or chats remain available');
  const job={id:randomUUID(),destination:body.destination,name:body.name||'',sources:selections,initialOutcomes,retryChoices,verifyOnly:body.verifyOnly===true};
  return enqueue(dir,job);
}
export async function savedChatProgress(control,open,dir,name,resume=false){
  if(typeof name!=='string'||!ingestName.test(name))reject(400,'Choose a saved ingest database');
  const {rows:[run]}=await control.query('SELECT status,manual_request FROM ingest_runs WHERE name=$1',[name]);
  const recipe=run?.manual_request,source=recipe?.sources?.[0],account=recipe?.selected?.[0]?.account;
  if(!account||recipe.sources.length!==1||recipe.selected.length!==1||recipe.selected[0].kind!=='worker-codex'||!Array.isArray(source.chatIds))
    reject(400,'Choose a saved workstation chat ingest');
  if(!['ready','loading'].includes(run.status))reject(409,'Database is unavailable');
  const ids=[...new Set(source.chatIds)];
  const db=open(name);
  let rows;
  try{
    ({rows}=await db.query('SELECT id,imported FROM chats WHERE account=$1 AND id=ANY($2::text[]) AND imported IS NOT NULL AND NOT erased AND NOT replay_pending',[account,ids]));
  }finally{await db.end()}
  const finished=new Set(rows.map(r=>r.id)),chatIds=ids.filter(id=>!finished.has(id));
  if(resume){
    if(!dir)reject(503,'Manual ingest unavailable');
    if(run.status!=='ready'||!chatIds.length)reject(409,'Nothing to resume or the database is busy');
    return enqueue(dir,{id:randomUUID(),name,destination:'new',reuse:true,resumeChats:true,rootId:recipe.id,sources:[{...source,chatIds}]});
  }
  const since=Date.parse(recipe.resumeStarted),elapsed=(Date.now()-since)/1000;
  const recent=rows.filter(r=>Number(r.imported)>=since).length;
  const request=run.status==='loading'?(await control.query('SELECT progress_at FROM worker_chat_requests WHERE database_name=$1 AND account=$2 AND outcome IS NULL ORDER BY created DESC LIMIT 1',[name,account])).rows[0]:null;
  const latest=rows.reduce((last,r)=>Number(r.imported)>=since?Math.max(last,Number(r.imported)):last,Number(request?.progress_at)||0);
  const fresh=latest && Date.now()-latest<120000;
  const etaSeconds=request && fresh && recent>=5 && elapsed>=60?Math.ceil(chatIds.length*elapsed/recent):null;
  return {total:ids.length,completed:finished.size,remaining:chatIds.length,status:run.status,attemptCompleted:recent,lastActivity:latest?new Date(latest):null,waitingForAgent:!!request,etaSeconds};
}
async function enqueue(dir,job){
  const tmp=dir+'/'+job.id+'.tmp';
  try{
    await writeFile(tmp,JSON.stringify(job),{flag:'wx',mode:0o644});
    await link(tmp,dir+'/manual-request');
  }catch(e){if(e.code==='EEXIST')reject(409,'An ingest is already queued or running');throw e}
  finally{await unlink(tmp).catch(()=>{})}
  return {id:job.id,phase:'Queued'};
}
