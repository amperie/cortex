import {btn,check,date,dialog,el,field,form,h,label,note,panel,row,select,stack,block} from './ui.js'
import {agent} from './agent.js'

export const rates=[[15,'15 minutes'],[60,'1 hour'],[720,'12 hours'],[1440,'24 hours'],[10080,'7 days']]
export const cadence=m=>rates.find(([n])=>n===m)?.[1]
export const group=s=>s.kind.startsWith('folder-')||s.kind.startsWith('watched-')?'Watched folders':
 s.kind.includes('drive')?'Google Drive':s.kind.includes('github')?'GitHub':s.kind.startsWith('mlflow')?'MLflow':
 s.chats||/codex|export/.test(s.kind)?'Conversations':'Other sources'

function schedule(v,prior,sources,choices){
 const selection=prior?.selection||{},groups=new Set(selection.groups)
 let future=!!selection.allChats,enabled=prior?.enabled??false,minutes=prior?.minutes||60
 const out=note('')
 const settings=stack(label('Run every',select(rates.map(([n,t])=>[String(n),t]),String(minutes),val=>minutes=Number(val))),
  check('Enable schedule',enabled,on=>enabled=on),
  check('All current and future chats',future,on=>future=on))
 for(const kind of groups)settings.append(check('Keep existing rule for all future '+kind,true,on=>on?groups.add(kind):groups.delete(kind)))
 const preview=(selection.sources||[]).map(x=>sources.find(s=>s.id===x.id||s.scheduleId===x.id)?.label||'Unavailable source')
 const selected=Array.from(choices,([id,c])=>{
  const s=sources.find(x=>x.id===id)
  return {...c,id:s?.scheduleId||id}
 })
 const d=dialog('Replace scheduled default?',h(v.account+' · Live database',3),
  note('Currently saved: '+(preview.join(', ')||'No individual sources')),
  note('Replace with: '+sources.filter(s=>choices.has(s.id)).map(s=>s.label).join(', ')),
  settings,block('warn','Changing an enabled schedule makes it due immediately. Unlisted individual sources will be removed.'),out,
  btn('Save scheduled default',async e=>{
   e.target.disabled=true
   try{
    await v.request('manual-ingest',{action:'save-schedule',account:v.account,enabled,minutes,revision:Number(prior?.revision||0),allChats:future,groups:[...groups],sources:selected})
    d.close();v.cache.scheduleSaved=true;v.render()
   }catch(err){out.textContent=err.message;e.target.disabled=false}
  },'primary'))
}

export async function ingest(v){
 const data=await v.request('manual-ingest')
 const sources=data.sources.filter(x=>x.account===v.account)
 const prior=data.schedules.find(x=>x.account===v.account)
 const choices=v.cache.choices??=new Map()
 const messages=note(''),activity=panel(),preview=stack(),picker=stack()
 messages.setAttribute('role','status')
 let busy=data.pending,sending=false
 const checked=note('')
 function restore(){
  choices.clear()
  for(const {id,kind,...opts} of prior.selection.sources){
   const s=sources.find(s=>s.id===id||s.scheduleId===id)
   choices.set(s?.id||id,opts)
  }
  v.render()
 }
 if(v.cache.loadSchedule){delete v.cache.loadSchedule;if(prior){restore();return}}
 const start=btn('Start ingest',()=>queue(false),'primary')
 const verify=btn('Check sources',()=>queue(true))
 const save=btn('Save as default scheduled ingest',()=>schedule(v,prior,[...sources,...data.scheduleFolders.filter(s=>s.account===v.account)],choices))
 function update(){
  let invalid=false,manual=false
  preview.replaceChildren()
  for(const [id,c] of choices){
   const s=sources.find(x=>x.id===id)
   const fallback=data.scheduleFolders.find(x=>x.id===id&&x.account===v.account)
   if(!s&&!fallback||s?.unavailable||c.chatIds?.length===0||s?.kind==='w11-drive'&&!c.folders?.length)invalid=true
   if(!s)manual=true
   preview.append(row(note((s||fallback)?.label||'Unavailable source'),note(c.chatIds?c.chatIds.length+' chats':c.folders?.join(', ')||c.filter||'Entire source'),btn('Remove',()=>{choices.delete(id);v.render()},'link')))
  }
  if(manual)preview.append(note('Scheduled-only folders must be removed before a manual run.'))
  if(!choices.size)preview.append(note('Choose at least one source.'))
  start.disabled=verify.disabled=!!(busy||invalid||manual||sending||!choices.size)
  save.disabled=!!(invalid||sending||!choices.size&&!prior)
 }
 async function queue(verifyOnly){
  if(sending||busy)return
  sending=true;update()
  try{
   const selected=Array.from(choices,([id,c])=>({id,...c,enableOnce:true}))
   await v.request('manual-ingest',{destination:'live',sources:selected,verifyOnly})
   busy=true;messages.textContent=''
   await refresh()
  }catch(e){messages.textContent=e.message}
  finally{sending=false;update()}
 }
 function showStatus(x){
  busy=x.pending
  const progress=x.progress
  checked.textContent='Last checked '+new Date().toLocaleTimeString()
  activity.replaceChildren(h('Ingest activity'),note('All workspaces'),checked,
   h(x.stopping?'Stop requested':x.queued?'Queued':x.phase||'Ready',3))
  if(!x.queued)activity.append(note([x.database,x.detail].filter(Boolean).join(' · ')))
  if(progress)activity.append(note(progress.processed+' processed · '+progress.completed+' imported'+(progress.total!=null?' of '+progress.total:'')))
  if(x.liveRequest&&!x.stopping&&(!x.queued?x.phase!=='Indexing':true))activity.append(btn('Stop ingest',async()=>{
   if(!confirm('Stop at the next safe point? Some sources must finish first. Completed imports remain and indexing may continue.'))return
   try{await v.request('manual-ingest',{action:'stop-live',id:x.liveRequest});await refresh()}catch(e){messages.textContent=e.message}
  }))
  if(!x.queued)for(const state of ['imported','unchanged','skipped','failed','deferred']){
   const items=(x.outcomes||[]).filter(o=>o.state===state)
   if(items.length)activity.append(el('details',{},el('summary',{},state+' · '+items.length),...items.map(o=>note([o.source,o.item,o.reason].filter(Boolean).join(' · ')))))
  }
  if(!x.pending&&x.database==='live')for(const [yes,action,title] of [[x.canRetryItems,'retry-items','Retry unfinished items'],[x.phase==='Indexing incomplete','retry-index','Retry indexing']]){
   if(yes)activity.append(btn(title,async()=>{
    try{await v.request('manual-ingest',{action,id:x.id});await refresh()}catch(e){messages.textContent=e.message}
   }))
  }
  update()
 }
 let generation=0
 async function refresh(){
  const id=++generation
  try{
   const x=await v.request('manual-ingest')
   if(id!==generation||v.signal.aborted)return
   checked.textContent='Last checked '+new Date().toLocaleTimeString()
   const signature=JSON.stringify([x.id,x.pending,x.queued,x.phase,x.detail,x.progress,x.stopping,x.outcomes?.length])
   if(activity.dataset.last!==signature){
    activity.dataset.last=signature
    showStatus(x)
   }
  }catch(e){if(!v.signal.aborted)messages.textContent='Status unavailable. '+e.message}
 }
 function sourceRow(s){
  const c=choices.get(s.id)||{}
  const title=check(s.label,choices.has(s.id),on=>{
   if(on)choices.set(s.id,s.chats?.length?{chatIds:s.chats.map(x=>x.id)}:{})
   else choices.delete(s.id)
   draw()
  })
  title.querySelector('input').disabled=!!s.unavailable
  const node=block('line',title,note(s.unavailable||s.detail||''))
  if(!choices.has(s.id))return node
  if(s.chats?.length){
   const chats=stack()
   const ids=new Set(c.chatIds??s.chats.map(x=>x.id))
   function sync(){c.chatIds=[...ids];update()}
   const search=field({type:'search',placeholder:'Find conversations'})
   search.setAttribute('aria-label','Find conversations')
   search.oninput=()=>{for(const n of chats.children)n.hidden=!n.textContent.toLowerCase().includes(search.value.toLowerCase())}
   for(const x of s.chats)chats.append(check((x.project||'Unassigned')+' · '+(x.title||x.id),ids.has(x.id),on=>{if(on)ids.add(x.id);else ids.delete(x.id);sync()}))
   node.append(el('details',{},el('summary',{},'Choose conversations'),search,btn('Clear chats',()=>{c.chatIds=[];draw()}),chats))
  }else if(s.kind==='w11-drive'){
   const folders=stack()
   const browse=async folder=>{
    try{
     const r=await v.request('manual-ingest',{action:'browse-drive',folder})
     folders.replaceChildren(btn('My Drive',()=>browse(''),'link'),...r.folders.map(path=>row(check(path,c.folders?.includes(path),on=>{
      const set=new Set(c.folders);if(on)set.add(path);else set.delete(path);c.folders=[...set];update()
     }),btn('Open folder',()=>browse(path)))))
    }catch(e){folders.replaceChildren(note(e.message))}
   }
   node.append(folders);browse('')
  }else if(s.filter)node.append(label(s.filter,field({value:c.filter||'',oninput:e=>{c.filter=e.target.value;update()}})))
  return node
 }
 const groups=[...new Set(sources.map(group))]
 function draw(){
  const active=groups.includes(v.cache.group)?v.cache.group:groups[0]
  picker.replaceChildren(block('tabs',...groups.map(g=>btn(g,()=>{v.cache.group=g;draw()},g===active?'active':''))),...sources.filter(s=>group(s)===active).map(sourceRow))
  if(!groups.length)picker.append(note('No manual sources available. Check agents and refresh the inventory.'))
  update()
 }
 const rescan=btn('Refresh sources',async()=>{
  try{await v.request('manual-ingest',{action:'refresh'});messages.textContent='Refresh requested. Reload inventory after the host scan finishes.'}catch(e){messages.textContent=e.message}
 })
 const schedulePanel=panel(h('Scheduled default'),note(prior?(prior.enabled?'Enabled':'Paused')+' · Every '+cadence(prior.minutes)+(prior.enabled&&prior.next_run?' · Next: '+date(prior.next_run):''):'No schedule saved'),save,prior?btn('Load saved selection',restore):null,
  v.cache.scheduleSaved?note('Saved. See Admin for the next run.'):null)
 v.main.append(block('split',stack(panel(block('toolbar',h('Ingest',1),note('Manual imports always write to the live database.'),rescan,btn('Reload inventory',v.render)),picker,h('Selected sources'),preview,row(verify,start),messages),schedulePanel),
 stack(activity,panel(h('Workstation agent'),btn('Configure & download agent',()=>agent(v))))))
 draw();showStatus(data)
 const timer=setInterval(refresh,3000)
 v.signal.addEventListener('abort',()=>clearInterval(timer),{once:true})
}
