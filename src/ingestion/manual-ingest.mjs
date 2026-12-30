import {randomUUID} from 'node:crypto';
import {readFile,writeFile,link,unlink} from 'node:fs/promises';
import {ingestName} from '../maintenance/ingest-databases.mjs';

const reject=(code,message)=>{throw Object.assign(Error(message),{code})};
export async function manualState(dir){
  if(!dir)return {sources:[],phase:'Manual ingest unavailable'};
  const read=async(name,fallback)=>{
    try{return JSON.parse(await readFile(dir+'/'+name,'utf8'))}
    catch(e){if(e.code!=='ENOENT')throw e;return fallback}
  };
  const [sources,status,pending]=await Promise.all([read('manual-sources.json',[]),read('manual-status.json',{}),read('manual-request',null)]);
  return {sources,...status,pending:!!pending};
}
export async function queueManual(dir,body){
  if(!dir)reject(503,'Manual ingest unavailable');
  const {sources}=await manualState(dir);
  if(!['live','new'].includes(body.destination) || (body.destination==='new' && !(typeof body.name==='string' && ingestName.test(body.name))) ||
    (body.destination==='live' && body.name))reject(400,'Invalid destination');
  if(!Array.isArray(body.sources)||!body.sources.length||body.sources.length>500)reject(400,'Choose sources');
  const ids=new Set();
  const selections=body.sources.map(choice=>{
    if(!choice || typeof choice!=='object')reject(400,'Invalid source selection');
    const {id,filter=''}=choice;
    const source=sources.find(s=>s.id===id && !s.unavailable);
    if(!source||(source.optIn && choice.enableOnce!==true)||ids.has(id)||typeof filter!=='string'||filter.length>512||filter.includes('\0')||(filter&&!source.filter))reject(400,'Invalid source selection');
    ids.add(id);return {id,filter:filter.trim(),...(source.optIn&&{enableOnce:true})};
  });
  const job={id:randomUUID(),destination:body.destination,name:body.name||'',sources:selections};
  const tmp=dir+'/'+job.id+'.tmp';
  try{
    await writeFile(tmp,JSON.stringify(job),{flag:'wx',mode:0o644});
    await link(tmp,dir+'/manual-request');
  }catch(e){if(e.code==='EEXIST')reject(409,'An ingest is already queued or running');throw e}
  finally{await unlink(tmp).catch(()=>{})}
  return {id:job.id,phase:'Queued'};
}
