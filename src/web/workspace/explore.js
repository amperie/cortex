import {topicsView} from '/topics-ui.js'
import {knowledgeGraph} from './knowledge-graph.js'
import {projectLabels} from './project-labels.js'
import {discussionList} from './discussions.js'
import {block,btn,date,dialog,el,field,form,h,label,note,panel,row,select,stack} from './ui.js'
import {blocked} from './model-feedback.js'
import {result,source} from './search.js'
import {openEvidence,provenance} from './classified.js'
const views=['Relevant','Topics','Library','Timeline','Connections','Knowledge graph','Hierarchy']
const empty='No material found in this scope.'
function details(v,x){
 if(x.passage)return v.openSource(x)
 const box=stack(note('Reading record…'))
 dialog(x.excerpt||x.record,box)
 v.evidence('guidance-record',{source_project:x.project,version:x.version}).then(({record})=>{
  const data=record.payload||{}
  box.replaceChildren(h(data.title||record.native_id),note(x.project+' · '+record.source),
   ...['status','metric','value','unit','description','summary'].filter(k=>['string','number'].includes(typeof data[k])).map(k=>el('p',{},k+' · '+data[k])))
 }).catch(e=>box.replaceChildren(note(e.message)))
}
function entry(v,x){
 const title=x.version?x.excerpt||x.record:v.title(x)
 return block('line',row(btn(title,()=>details(v,x),'link open-source'),note(x.project+' · '+source(x))),
  note(date(x.event_time)+' · '+(x.time_basis||'date basis unknown').replaceAll('_',' ')),x.excerpt?el('p',{},x.excerpt):null,
  x.passage?v.pin(title,x.excerpt,x.passage):null)
}
function topics(v,body){
 const status=note('Reading saved topics…'),controls=block('panel stack topicDiscovery')
 status.setAttribute('role','status')
 body.append(status,controls)
 const openEvidence=(member,x)=>{
  if(x.passage||x.version)return details(v,{...x,project:member.project})
  const pointers=x.fileKey?{fileKey:x.fileKey}:x.chat?{chat:x.chat,turn:x.turn}:null
  const original=pointers?el('a',{href:'/original-viewer#'+new URLSearchParams({account:v.account,name:member.label,...pointers}),target:'_blank',rel:'noopener noreferrer'},'Open original source'):null
  dialog(member.label,note([member.project,member.sourceLabel,x.locator].filter(Boolean).join(' · ')),el('blockquote',{},x.excerpt),original,v.pin(member.label,x.excerpt))
 }
 const openMember=(_,member)=>{
  const list=stack(note(member.project+' · '+member.sourceLabel))
  for(const x of member.evidence)list.append(el('blockquote',{},x.excerpt),btn('Read source',()=>openEvidence(member,x),'link'))
  dialog(member.label,list)
 }
 const scope={account:v.account,project:v.project,allProjects:v.scope!=='Current project',excludeCurrent:v.scope==='Other projects'}
 topicsView(controls,status,v.account,[],v.signal,openMember,{scope,openEvidence,pin:t=>v.pin(t.name||t.members[0].label,t.members.flatMap(m=>m.evidence.map(e=>[m.project,m.label,e.locator||e.passage||e.version,e.excerpt].filter(Boolean).join(' · '))).join('\n'),JSON.stringify(['topic',v.account,t.id]))})
}
async function hierarchy(v,body,s){
 const scope={excludeCurrent:v.scope==='Other projects',project_filter:v.scope==='Current project'?v.project:undefined}
 const loading=note('Counting accessible records…')
 loading.setAttribute('role','status')
 body.append(loading)
 try{
  const {groups,kinds,counts}=await v.evidence('classified',{summary:true,...scope})
  if(v.signal.aborted)return
  const names=projectLabels([...new Set([...v.projects,...groups.map(g=>g.project)])].sort(),v.catalog,v.account),projects=new Map()
  for(const g of groups){
   if(!projects.has(g.project))projects.set(g.project,{id:g.project,label:names.get(g.project)||g.project,total:0,types:new Map()})
   const p=projects.get(g.project)
   p.total+=g.total
   p.types.set(g.kind,(p.types.get(g.kind)||0)+g.total)
  }
  const nodes=[{label:v.scope==='All memory'?'All projects':v.scope,total:counts.total}]
  let children=[...projects.values()].sort((a,b)=>a.label.localeCompare(b.label))
  const types=allowed=>kinds.filter(k=>allowed(k)).map(k=>({...k,total:(k.members||[k.id]).reduce((n,id)=>n+(nodes[1].types.get(id)||0),0)})).filter(k=>k.total)
  for(const id of s.path){
   const next=children.find(x=>x.id===id)
   if(!next)break
   nodes.push(next)
   children=nodes.length===2?types(k=>!kinds.some(g=>g.members?.includes(k.id))):
    next.members?types(k=>next.members.includes(k.id)):[]
  }
  const depth=nodes.length-1,current=nodes[depth]
  const move=(path,offset=0)=>{
   if(!offset)s.previous=[]
   Object.assign(s,{path,offset,focus:true})
   v.render()
  }
  if(depth!==s.path.length)return move(s.path.slice(0,depth))
  const up=i=>move(s.path.slice(0,i))
  const trail=row(...nodes.slice(0,-1).map((n,i)=>btn(n.label+' ›',()=>up(i),'link')),
   btn(s.list?'Show graph':'Show list',()=>{s.list=!s.list;s.focus=true;v.render()},'end'),
   btn('Refresh hierarchy',()=>move(s.path)))
  const focus=h(current.label+' · '+(depth?current.total:current.total.toLocaleString('en-US')+(current.total===1?' record':' records')))
  focus.tabIndex=-1
  const branch=block(s.list?'stack':'branches'),pager=row()
  pager.setAttribute('aria-live','polite')
  const filter=el('input',{type:'search',placeholder:'Filter projects',value:s.filter||'',oninput:()=>{s.filter=filter.value;draw(0)}})
  filter.setAttribute('aria-label','Filter projects by name or path')
  function draw(page){
   const query=depth?'':filter.value.trim().toLowerCase()
   const matches=query?children.filter(x=>(x.label+' '+x.id).toLowerCase().includes(query)):children
   const start=page<matches.length?page:0
   if(!depth)s.projectPage=start
   branch.replaceChildren(...matches.slice(start,start+12).map(x=>{
    const button=btn('',()=>move([...s.path,x.id]),'branchNode')
    button.title=depth?x.label:x.id
    button.setAttribute('aria-label',x.label+' · '+x.total)
    button.setAttribute('aria-description',x.total===1?'One record':x.total+' records')
    const [name,...details]=x.label.split(' · ')
    button.append(el('span',{},name,details.length?note(details.join(' · ')):null),el('span',{className:'recordCount'},x.total.toLocaleString('en-US')))
    return button
   }))
   pager.replaceChildren()
   if(start)pager.append(btn('Previous branches',()=>draw(start-12)))
   pager.append(note(matches.length?(start+1)+'–'+Math.min(start+12,matches.length)+' of '+matches.length+(depth?' categories':' projects'):'No matching projects'))
   if(matches.length>start+12)pager.append(btn('More branches',()=>draw(start+12)))
  }
  draw(depth?0:s.projectPage||0)
  if(!depth&&children.length)trail.prepend(filter)
  const graph=panel(trail,block(s.list?'stack':'tree',depth?btn('↑ '+nodes[depth-1].label,()=>up(depth-1)):null,focus,
   children.length?branch:null,children.length?pager:null),
   depth&&nodes[1].label!==nodes[1].id?el('details',{},el('summary',{},'Project path or ID'),el('code',{},nodes[1].id)):null,
   note('Counts include accessible exchanges, documents and structured records.'))
  body.replaceChildren(graph)
  if(s.focus){focus.focus();s.focus=false}
  if(!counts.total)return body.append(note(empty))
  const offset=s.offset||0
  const list=panel(h(depth?'Supporting material':'Supporting material across projects'),note('Loading records…'))
  body.append(list)
  const {items,more,next}=await v.evidence('classified',{...scope,project_filter:nodes[1]?.id||scope.project_filter,kind:nodes[2]?current.id:'',after:s.previous?.at(-1)?.after})
  if(v.signal.aborted)return
  list.lastChild.remove()
  if(!items.length)return list.append(note('This branch has changed.'),btn('Reload branch',()=>move(s.path)))
  list.append(note('Showing '+(offset+1)+'–'+(offset+items.length)+' of '+current.total),
   ...items.map(x=>block('line',provenance({...x,projectName:names.get(x.project)||x.projectName},kinds),h(btn(x.title||x.record,()=>openEvidence(v,x,kinds),'link open-source'),3),x.excerpt&&x.excerpt!==x.title?el('p',{},x.excerpt):null)),
   row(offset?btn('Previous records',()=>{s.previous.pop();move(s.path,s.previous.at(-1)?.offset||0)}):null,more?btn('Next records',()=>{(s.previous??=[]).push({offset:offset+items.length,after:next});move(s.path,offset+items.length)}):null))
 }catch(e){if(!v.signal.aborted)body.replaceChildren(note(e.message),btn('Retry hierarchy',v.render))}
}

function library(v,body,s){
 let items=[...s.items]
 if(s.reverse)items.reverse()
 const controls=row(btn(s.reverse?'Oldest loaded first':'Newest first',()=>{s.reverse=!s.reverse;v.render()}))
 if(s.more)controls.append(btn('Load more',async e=>{
  e.target.disabled=true
  try{
   const page=await v.retrieve({strategy:'timeline',order:'newest',cursor:s.more})
   s.items.push(...page.hits);s.more=page.next;v.render()
  }catch(error){e.target.disabled=false;if(!v.signal.aborted)body.append(note(error.message))}
 }))
 controls.append(note(items.length+' loaded events'+(s.more?' · More available':'')))
 body.append(controls)
 if(!items.length)return body.append(note(empty))
 if(s.view==='Timeline')return body.append(block('chronology',discussionList(v,items,x=>entry(v,x))))
 const list=panel()
 const choose=select([['','All projects'],...[...new Set(items.map(x=>x.project))].map(p=>[p,p])],s.folder||'',val=>{s.folder=val;v.render()})
 controls.prepend(label('Project',choose))
 const seen=new Set()
 const records=items.filter(x=>{
  if(s.folder&&s.folder!==x.project)return false
  if(x.kind==='chat')return true
  const key=JSON.stringify([x.project,x.kind,x.record])
  if(seen.has(key))return false
  seen.add(key)
  return true
 })
 list.append(discussionList(v,records,x=>block('fileRow',btn(x.version?x.excerpt||x.record:v.title(x),()=>details(v,x),'link open-source'),note(x.project),note(source(x)),note(date(x.event_time)))))
 body.append(list)
}
function relevant(v,body,s){
 const input=field({value:s.query??v.task,required:true,placeholder:'Describe your current problem',maxLength:1000})
 input.setAttribute('aria-label','Task or source terms')
 const results=stack()
 const run=form('Find relevant work',async()=>{
  s.query=input.value.trim()
  const data=await v.retrieve({query:s.query})
  s.related=data.hits
  v.render()
 },input)
 if(s.related)results.append(discussionList(v,s.related,x=>result(v,x)))
 if(!s.related?.length)results.append(note(s.related?empty:'Describe your task to look for related material.'))
 body.append(block('split',panel(h('Related passages'),run,results),panel(h('Working context'),note(v.task||'No task set'),note('Matches reflect retrieval relevance. Verify whether the approach applies here.'))))
}
function connections(v,body,s){
 const input=field({value:s.connectionQuery??v.task,placeholder:'What would you like to connect?',required:true,maxLength:1000})
 input.setAttribute('aria-label','Connection question')
 const run=form('Find connections',async()=>{
  s.connectionQuery=input.value.trim()
  if(!s.connectionQuery)return
  const r=await v.evidence('connections',{task:s.connectionQuery,provider:'local',project_filter:v.scope==='Current project'?v.project:undefined})
  s.pairs=r.connections
  s.reason=r.reason
  s.failure=r.receipts?.at(-1)
  v.render()
 },input)
 const picks=[...v.selected.values()]
 if(picks.length>=2)body.append(note('Comparing the first two of '+picks.length+' selected passages'),block('pair',...picks.slice(0,2).map(x=>panel(h(v.title(x)),el('blockquote',{},x.excerpt),btn('Open source',()=>v.openSource(x)),v.pin(v.title(x),x.excerpt,x.passage)))))
 else body.append(note('Select two passages in Search for a side-by-side comparison, or ask a question below to find related work.'))
 if(v.scope==='Other projects')return body.append(note('Automated comparison requires Current project or All memory.'))
 body.append(run)
 if(!s.pairs?.length&&s.failure?.reason){
  body.append(h(s.reason==='Search planning unavailable'?'Could not plan a search':s.reason,2),blocked(v,s.connectionQuery,s.failure))
  return
 }
 if(!s.pairs?.length)body.append(note(s.reason||'Use your task to look for suggested analogies.'))
 for(const pair of s.pairs||[]){
  const ref=pair.citation
  body.append(panel(h(pair.transfer),block('pair',stack(h('Observation',3),pair.observation,el('blockquote',{},ref.quote),btn('Open source',()=>details(v,{...ref,excerpt:ref.quote}))),stack(h('Limit',3),pair.limit,h('Next action',3),pair.action)),v.pin('Suggested connection',pair.transfer)))
 }
}
export async function explore(v){
 const s=v.cache.explore??={view:'Relevant',path:[],list:innerWidth<700}
 const tabs=block('tabs',...views.map(t=>btn(t,()=>{s.view=t;v.render()},s.view===t?'active':'')))
 const body=stack()
 v.main.append(tabs)
 if(s.view!=='Knowledge graph')v.main.append(h(s.view==='Relevant'?'Relevant to my work':s.view,1))
 v.main.append(body)
 if(s.view==='Topics')return topics(v,body)
 if(s.view==='Relevant')return relevant(v,body,s)
 if(s.view==='Connections')return connections(v,body,s)
 if(s.view==='Knowledge graph')return knowledgeGraph(v,body,s.graph??={},x=>details(v,x))
 if(s.view==='Hierarchy')return hierarchy(v,body,s)
 if(!s.items){
  const page=await v.retrieve({strategy:'timeline',order:'newest'})
  s.items=page.hits;s.more=page.next
 }
 library(v,body,s)
}
