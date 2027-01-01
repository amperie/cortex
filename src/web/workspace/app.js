import {projectLabels} from './project-labels.js'
import {$,api,block,btn,dialog,el,field,h,label,link,note,notice,row,select,stack} from './ui.js'
import {search} from './search.js'

import {ask} from './ask.js'
import {explore} from './explore.js'
import {projects} from './projects.js'
import {ideas} from './ideas.js'
import {ingest} from './ingest.js'
import {admin} from './admin.js'
const views={Search:search,Ask:ask,Explore:explore,Projects:projects,Ideas:ideas,Ingest:ingest,Admin:admin}
let catalog,controller
const main=$('main'),theme=$('#theme')
$('.skip').onclick=e=>{e.preventDefault();main.focus()}
theme.onclick=()=>{
 const light=document.documentElement.classList.toggle('light')
 theme.textContent=light?'Dark mode':'Light mode'
 localStorage.setItem('cortex-theme',light?'light':'dark')
}
if(localStorage.getItem('cortex-theme')==='light')theme.click()
const state={account:'',project:'',scope:'All memory',task:'',pins:new Map(),selected:new Map(),cache:{}}
function accounts(){
 return [...new Set([...catalog.projects,...catalog.chats,...catalog.documentScopes,...(catalog.filedProjects||[]),...catalog.feeds,...catalog.configured].map(x=>x.account).filter(Boolean))].sort()
}
function projectNames(){
 return [...new Set([...catalog.projects,...catalog.chats,...catalog.documentScopes,...(catalog.filedProjects||[])].filter(x=>x.account===state.account).map(x=>x.project||'Unassigned'))].sort()
}
function reset(account){
 state.account=account
 state.project=projectNames()[0]||'Unassigned'
 state.scope='All memory'
 state.task=''
 state.pins.clear()
 state.selected.clear()
 state.cache={}
}
function edit(){
 const task=el('textarea',{value:state.task,maxLength:1000}),items=stack()
 const draft=new Map(state.pins)
 for(const [key,x] of draft){
  const n=block('line',note(x.title),el('blockquote',{},x.text),btn('Remove',()=>{draft.delete(key);n.remove()},'link'))
  items.append(n)
 }
 const d=dialog('Working context',label('Current task',task),note('Changes apply to future questions. Search scope is separate.'),items,btn('Apply context',()=>{
  state.task=task.value.trim()
  state.pins=draft
  d.close()
  render()
 },'primary'))
}
function projectOptions(ids){
 return [...projectLabels(ids,catalog,state.account)]
}
function bar(){
 const context=btn('Context · '+state.pins.size+(state.pins.size===1?' item':' items'),edit,'link')
 context.id='context'
 const control=[label('Workspace',select(accounts().map(a=>[a,catalog.workspaceNames?.[a]||a]),state.account,a=>{reset(a);render()}))]
 if(!['Admin','Ingest'].includes(state.tab)){
  control.push(label(state.tab==='Explore'&&state.cache.explore?.view==='Knowledge graph'?'Active project':'Working on',select(projectOptions(state.projects),state.project,p=>{state.project=p;clearScope()})),context,label('Search in',select(['All memory','Current project','Other projects'],state.scope,s=>{state.scope=s;clearScope()})))
 }else control.push(note('Live database'))
 if(state.tab==='Explore'&&state.cache.explore?.view==='Knowledge graph'){
  control.pop()
  const graph=state.cache.explore.graph
  control.push(graph?.picker?.()||note(graph?.scopeError?'Graph projects unavailable':'Loading graph projects…'))
 }
 $('#scope').replaceChildren(...control)
}
function clearScope(){
 state.selected.clear()
 if(state.cache.classified)Object.assign(state.cache.classified,{offset:0,previous:[],page:null})
 state.cache.search=state.cache.search?.mode==='browse'?{mode:'browse',query:'',source:'All',knowledge:'All',strategy:'hybrid'}:null
 state.cache.ask=null
 const explore=state.cache.explore
 state.cache.explore=explore?.view==='Knowledge graph'?{view:explore.view,path:[],list:explore.list,graph:{query:explore.graph?.query}}:
  ['Hierarchy','Topics'].includes(explore?.view)?{view:explore.view,path:[],list:explore.list}:null
 state.cache.projectView=null
 render()
}
function pin(title,text,key=text){
 const entries=Array.isArray(key)?key.map(x=>[x.passage,x.excerpt]):[[key,text]]
 const pinned=()=>entries.every(([id])=>state.pins.has(id))
 const b=btn(pinned()?'✓ In context':entries.length>1?'+ Add matches to context':'+ Add to context',()=>{
  if(pinned())return edit()
  for(const [id,excerpt] of entries)state.pins.set(id,{title,text:excerpt})
  b.textContent='✓ In context'
  bar()
 },'link pin')
 return b
}
function openSource(x){
 const signal=controller.signal
 const d=dialog('Source excerpt',note('Checking source access…'))
 const pending=d.firstChild
 api('evidence/passage',{account:state.account,project:state.project,source_project:x.project,passage:x.passage},signal).then(p=>{
  if(!signal.aborted&&d.firstChild===pending&&d.open)dialog(p.title||title(x),note(x.project+' · '+p.kind),el('blockquote',{},p.excerpt),p.current?pin(title(x),p.excerpt,x.passage):note('Historical version'))
 }).catch(e=>{if(!signal.aborted&&d.firstChild===pending&&d.open)dialog('Source unavailable',note(e.message))})
}
function title(x){
 return x.title||state.titles.get(x.record)||x.kind+' · '+x.project
}
function render(){
 controller?.abort()
 controller=new AbortController()
 $('dialog').close()
 notice('')
 const signal=controller.signal
 state.tab=Object.keys(views).find(k=>location.hash==='#'+k.toLowerCase())||'Search'
 state.projects=projectNames()
 if(!state.projects.length)state.projects=['Unassigned']
 state.titles=new Map(catalog.chats.filter(c=>c.account===state.account).map(c=>[c.id,c.title]))
 $('nav').replaceChildren(...Object.keys(views).map(k=>{
  const a=link(k,'#'+k.toLowerCase())
  if(k===state.tab){a.className='active';a.setAttribute('aria-current','page')}
  return a
 }))
 bar()
 document.title=state.tab+' · Cortex'
 const container=el('div')
 main.replaceChildren(container)
 const request=(path,body)=>api(path,body,signal)
 const evidence=(op,opts)=>request('evidence/'+op,{account:state.account,project:state.project,...opts})
 const retrieve=async opts=>{
  const data=await evidence('passages',{...opts,excludeCurrent:state.scope==='Other projects',project_filter:state.scope==='Current project'?state.project:undefined})
  return {...data,hits:data.hits.filter(x=>state.scope!=='Other projects'||x.project!==state.project)}
 }
 const view={...state,signal,request,evidence,retrieve,render,refreshBar:bar,browseProject:p=>{state.project=p;state.scope='Current project';clearScope()},browseAll:()=>{state.scope='All memory';clearScope()},projectOptions:projectOptions(state.projects),pin,openSource,title,main:container,catalog}
 Promise.resolve(views[state.tab](view)).catch(e=>{if(!signal.aborted)notice(e.message)})
}
async function boot(){
 try{
  const [records,inventory]=await Promise.all([api('catalog'),api('manual-ingest').catch(()=>null)])
  catalog={...records,configured:inventory?[...inventory.accounts.map(account=>({account})),...inventory.sources,...inventory.scheduleFolders]:[]}
  if(!accounts().length)throw Error('No workspaces found. Check the classic UI to configure a source.')
  reset(accounts()[0])
  window.onhashchange=render
  render()
 }catch(e){main.replaceChildren(h('Could not open workspace',1),note(e.message),btn('Retry',boot))}
}
boot()
