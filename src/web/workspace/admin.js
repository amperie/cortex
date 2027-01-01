import {classificationSettings} from './classification-settings.js'
import {block,btn,check,date,form,h,label,link,note,panel,row,select,stack} from './ui.js'
import {cadence,group} from './ingest.js'
import {agent} from './agent.js'

function routing(v,r){
 const draft={task:r.task,local:r.local,remote:r.remote,fallback:r.fallback,revision:r.revision}
 const model=select([['','Default · '+(r.defaults.join(' → ')||'None')],...r.choices.map(c=>[c.id,c.provider+' · '+c.model])],r.fallback,x=>draft.fallback=x)
 model.disabled=!draft.remote
 return block('line',h(r.label,3),form('Save route',async()=>{
  if(confirm('Apply this model route across workspaces?')){
   await v.request('model-routing',draft)
   v.render()
  }
 },check('Local · '+r.localModel,r.local,x=>draft.local=x),
 r.remoteAllowed?check('Remote',r.remote,x=>{draft.remote=x;model.disabled=!x}):note('No remote budget'),
 label('Fallback model',model)))
}
export async function admin(v){
 const here=x=>x.account===v.account
 const [catalog,data,settings,github,drive,gpu,remote,routes]=await Promise.all(
  ['catalog','manual-ingest','agent-settings','github','drive','local-inference','remote-inference','model-routing'].map(path=>v.request(path).catch(()=>null)))
 if(v.signal.aborted)return
 const encoder=note('Not checked')
 encoder.setAttribute('role','status')
 const containers=stack(note('Checking containers…'))
 async function refresh(){
  const report=await v.request('containers').catch(()=>null)
  if(v.signal.aborted)return
  containers.replaceChildren(report?.status==='current'?stack(
   ...report.containers.map(c=>row((c.stack==='app'?'Cortex':'Hindsight')+' · '+c.service,
    block(['healthy','running'].includes(c.state)?'':'warn',c.state==='running'?'Running · Health unverified':c.state))),
   note('Last observed '+date(report.checked))):
   note(report?.status==='stale'?'Status expired · Last observed '+date(report.checked):'Status unavailable · Check the container monitor service'))
  timer=setTimeout(refresh,15000)
 }
 let timer
 v.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true})
 refresh()
 const services=panel(block('toolbar',h('System status'),note('All workspaces · '+date(Date.now()))),
  catalog?'API and database responding':'Could not read the catalog',
  h('Containers',3),containers,
  form('Check encoder',async()=>{
   encoder.textContent='Check unavailable'
   encoder.textContent=(await v.request('evidence/encoder-check',{})).status
  },'Search encoder',encoder))
 const models=panel(h('Models & GPUs'),gpu?stack(gpu.status||'Waiting for controller',
  note([gpu.model||'No model reported',gpu.engine,gpu.quantization].filter(Boolean).join(' · ')),
  note('GPU · '+gpu.gpus.join(', ')),gpu.seen?note(date(gpu.seen)+' · '+gpu.owned_mib+' MiB in use'):null,
  gpu.generation!=null?form(gpu.enabled?'Disable local inference':'Enable local inference',async()=>{
   if(confirm('Change local inference for all workspaces?')){
    await v.request('local-inference',{generation:gpu.generation,enabled:!gpu.enabled})
    v.render()
   }
  }):null):note('Local model status unavailable'),
  typeof remote?.enabled==='boolean'?form(remote.enabled?'Disable remote inference':'Enable remote inference',async()=>{
   if(confirm(remote.enabled?'Disable remote inference for all workspaces? Requests already sent may finish.':'Enable remote inference for all workspaces using the saved model routes?')){
    await v.request('remote-inference',{enabled:!remote.enabled})
    v.render()
   }
  },note(remote.enabled?'Remote inference enabled across workspaces.':'Remote inference disabled across workspaces. Saved remote routes are inactive.')):note('Remote inference status unavailable'),
  routes?.length?routes.map(r=>routing(v,r)):note('No model routes reported'))
 const profiles=settings?.agents.filter(a=>a.accounts.includes(v.account))||[]
 const workers=new Map(catalog?.workers.map(w=>[w.device,w.seen]))
 for(const {settings:s} of profiles)if(!workers.has(s.device))workers.set(s.device,null)
 const recent=[],older=[]
 for(const [device,seen] of workers){
  const profile=profiles.find(a=>a.settings.device===device)
  const age=Date.now()-new Date(seen)
  const target=seen&&age<86400000?recent:older
  target.push(row(device,note(seen?date(seen):'No contact recorded'),
   profile&&age>profile.settings.pollSeconds*3000?note('Overdue'):null,
   profile?btn('Configure',()=>agent(v,device),'link'):null))
 }
 const agents=panel(h('Workstation agents'),note('All devices · Last 24 hours'),
  recent.length?recent:note(catalog?'No recent contact':'Contact history unavailable'),
  older.length?stack(h('Older or unseen',3),...older):null,settings?null:note('Settings unavailable'))
 const s=data?.schedules.find(here)
 const schedule=panel(h('Scheduled ingest'),s?stack((s.enabled?'Enabled':'Paused')+' · Every '+cadence(s.minutes),
  note(s.enabled&&s.next_run?'Next · '+date(s.next_run):'No upcoming run'),
  s.last_run?note('Last · '+date(s.last_run)+' · '+s.status):null,
  btn('Edit in Ingest',()=>{
   if(v.cache.choices?.size&&!confirm('Replace your manual selection with the scheduled sources?'))return
   v.cache.loadSchedule=true
   location.hash='ingest'
  })):note(data?'No schedule saved':'Schedule unavailable'),link('Open Ingest','#ingest'))
 function list(title,items){
  return panel(h(title),items?.length?items:note(items?'None in this workspace':'Unavailable'))
 }
 const folders=list('Watched folders',data?.scheduleFolders.filter(here).map(f=>stack(f.label,
  note(f.unavailable||(f.pending?'Scan pending':f.checked?date(f.checked):'Awaiting first scan')),
  f.errors||f.uploadErrors?note('Scan or upload errors reported'):null)))
 const repos=list('GitHub',github?.connections.filter(here).map(c=>stack(c.login+' · '+c.count+' repositories',note(date(c.checked)))))
 repos.append(...(data?.sources||[]).filter(x=>here(x)&&group(x)==='GitHub').map(x=>note(x.label)))
 const files=list('Google Drive',drive?.connections.filter(here).map(c=>stack(c.title,note(!c.connected?'Disconnected':c.summary?.error||(!c.checked?'First sync queued':date(c.checked))))))
 v.main.append(stack(row(h('Workspace settings',1),btn('Refresh',v.render,'end')),classificationSettings(v),block('split',stack(services,models),stack(schedule,agents,folders,repos,files))))
}
