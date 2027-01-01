import {block,btn,dialog,el,field,form,h,label,link,note,panel,row,select,stack} from './ui.js'

import {fromExchange} from './discussions.js'
const human=s=>String(s||'').replaceAll('_',' ')
function caption(x){return x.sourceProject&&x.sourceProject!==x.project
 ? (x.basis==='inferred'?'Suggested project ':'Filed under ')+(x.projectName||x.project)+' · From '+x.sourceProject : x.projectName||x.project||'Unassigned'}
function displayKind(x,kinds){return kinds.find(k=>k.id===x.kind)?.label||human(x.kind)}
export function provenance(x,kinds){
 return note([displayKind(x,kinds),caption(x),x.knowledgeType&&human(x.knowledgeType)].filter(Boolean).join(' · '))
}
function status(text){const n=note(text);n.setAttribute('role','status');return n}
function safeUrl(value){
 try{const url=new URL(value);if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)return url.href}catch{}
}
function scope(v){return {project_filter:v.scope==='Current project'?v.project:undefined,excludeCurrent:v.scope==='Other projects'}}

export function openEvidence(v,item,kinds,back){
 const loading=status('Checking access to this source…'),d=dialog('Source evidence',loading)
 const close=d.querySelector('button')
 close.textContent=back?'Back to '+back.title:'Back to results'
 if(back)close.onclick=()=>openEvidence(v,back,kinds)
 const stillOpen=()=>d.open&&!v.signal.aborted&&d.contains(loading)
 v.evidence('classified',{id:item.id,revision:item.revision}).then(({items})=>{
  if(!stillOpen())return
  const x=items?.[0]
  if(!x){loading.textContent='This evidence is no longer available. Return to results and refresh.';return}
  d.querySelector('h2').textContent=x.title
  const body=stack(provenance(x,kinds))
  if(['pending','deferred'].includes(x.processingStatus))body.append(note('Using conversation project · exchange classification '+x.processingStatus))
  if(x.turns?.length){
   body.append(h('Conversation exchange',3))
   for(const turn of x.turns)body.append(stack(h(human(turn.role),4),el('blockquote',{},turn.text)))
  }else if(x.text||x.excerpt)body.append(el('blockquote',{},x.text||x.excerpt))
  if(x.coverage==='metadata')body.append(note('Only the file metadata was available.'))
  if(x.facts?.length){
   const facts=el('dl',{className:'facts'})
   for(const fact of x.facts)facts.append(el('dt',{},fact.label),el('dd',{},String(fact.value)))
   body.append(facts)
  }
  if(x.samples?.length){
   body.append(h('Recorded measurements',3))
   if(x.totalSamples>x.samples.length)body.append(note('Showing '+x.samples.length+' of '+x.totalSamples+' recorded samples.'))
   const cells=(tag,values)=>el('tr',{},...values.map(value=>el(tag,{},String(value??'—'))))
   const table=el('table',{className:'measurements'},el('caption',{},'Metric samples'),
    el('thead',{},cells('th',['Step','Value','Time'])),
    el('tbody',{},...x.samples.map(sample=>cells('td',[sample.step,sample.value,sample.time]))))
   body.append(table)
  }
  if(x.originalText)body.append(el('details',{},el('summary',{},'Show original Markdown'),el('pre',{className:'original-note'},x.originalText)))
  if(v.tab==='Search'||v.tab==='Explore'){
   const hits=x.passages||[],count=x.passageCount??0
   if(x.turns?.length&&count&&count===hits.length)body.append(btn('View discussion',()=>fromExchange(v,hits)))
   if(v.tab==='Explore'&&hits.length)body.append(v.pin(x.title,hits[0].excerpt,hits[0].passage))
   if(count&&hits.length===count)body.append(btn('Ask about this evidence',()=>{
    v.cache.ask={selection:hits,source:{id:x.id,revision:x.revision,account:v.account,callingProject:v.project,title:x.title}}
    d.close();location.hash='ask'
   },'primary'))
   else body.append(note(count?'Showing '+hits.length+' of '+count+' passages. Open individual passages in Search to ask about a smaller selection.':'No indexed passages are available to ask about yet.'))
  }
  const original=safeUrl(x.url)
  if(original)body.append(link('Open original source',original))
  if(x.references?.length){
   body.append(h('Supporting evidence',3))
   for(const ref of x.references){
    const text=ref.title||human(ref.type)||'Referenced source',url=safeUrl(ref.url)
    body.append(stack(note(ref.basisLabel||human(ref.basis)||'Cited reference'),
     ref.id&&ref.revision?btn(text,()=>openEvidence(v,ref,kinds,x),'link'):url?link(text,url):el('span',{},text)))
   }
  }
  if(x.diagnostic)body.append(el('details',{},el('summary',{},'Metadata needs attention'),note(String(x.diagnostic))))
  if(x.kindBasis)body.append(el('details',{},el('summary',{},'Why this content type'),note(human(x.kindBasis))))
  if(x.filingBasis||x.basis)body.append(el('details',{},el('summary',{},'Why it’s filed here'),note(x.basisLabel||human(x.filingBasis||x.basis)),x.inputCoverage==='sampled'?note('The model classified this exchange using excerpts.'):null,x.evidenceExcerpt?el('blockquote',{},x.evidenceExcerpt):null))
  loading.replaceWith(body)
 }).catch(e=>{
  if(!stillOpen())return
  loading.textContent=e.message
  close.textContent='Refresh results'
  close.onclick=()=>{d.close();if(v.cache.classified)delete v.cache.classified.page;v.render()}
 })
}

export async function classified(v,container){
 const s=v.cache.classified??={query:'',kind:'',offset:0,previous:[]}
 const params={...scope(v),query:s.query,kind:s.kind||undefined,offset:s.offset}
 const key=JSON.stringify([v.account,v.project,params])
 const list=panel(status('Finding evidence…'))
 list.classList.add('evidence-list')
 const q=field({type:'search',value:s.query,placeholder:'Search terms',maxLength:512})
 const reload=()=>{delete s.page;v.render()}
 const reset=()=>{s.query=q.value.trim();s.offset=0;s.previous=[];reload()}
 const picker=select([['','All content'],...(s.kinds||[]).map(k=>[k.id,k.label])],s.kind,value=>{s.focusTarget='picker';s.kind=value;reset()})
 const controls=form('Find evidence',reset,label('Contains words',q),label('Show',picker))
 const nav=el('nav',{ariaLabel:'Browse evidence hierarchy',className:'stack'})
 container.append(panel(nav,controls),list)
 if(!s.page||s.page.key!==key){
  let page
  try{page=await v.evidence('classified',params)}catch(error){
   if(!v.signal.aborted)list.replaceChildren(status('Could not load evidence. '+error.message),btn('Retry',reload));return
  }
  if(v.signal.aborted)return
  s.page={...page,key}
  if(page.kinds){s.kinds=page.kinds;picker.replaceChildren(new Option('All content',''),...page.kinds.map(k=>new Option(k.label,k.id,false,k.id===s.kind)))}
 }
 const kinds=s.page.kinds||[],current=kinds.find(k=>k.id===s.kind)
 const parent=kinds.find(k=>k.members?.includes(s.kind)),group=parent||current
 const choose=id=>{s.focusTarget='trail';s.kind=id;reset()}
 const active=el('strong',{tabIndex:-1},current?.label||'All content')
 active.setAttribute('aria-current','location')
 const trail=row(current?btn('All content',()=>choose(''),'link'):active)
 if(parent)trail.append('›',btn(parent.label,()=>choose(parent.id),'link'))
 if(current)trail.append('›',active)
 const project=select([['',v.scope==='Other projects'?'Other projects':'All accessible projects'],...v.projectOptions],v.scope==='Current project'?v.project:'',id=>{s.focusTarget='project';if(id)v.browseProject(id);else v.browseAll()})
 nav.append(label('Browse project',project),trail)
 const children=group?.members?kinds.filter(k=>group.members.includes(k.id)):current?[]:kinds.filter(k=>!kinds.some(g=>g.members?.includes(k.id)))
 const destinations=children.filter(k=>k.id!==s.kind)
 if(destinations.length)nav.append(row(...destinations.map(k=>btn(k.label,()=>choose(k.id),'link'))))
 if(s.focusTarget){
  const target={trail:active,picker,project,words:q}[s.focusTarget]
  delete s.focusTarget
  if(document.activeElement===document.body)target?.focus()
 }
 const {items,more}=s.page
 if(!items.length){
  list.replaceChildren(status('No matching evidence in this scope.'))
  if(s.offset)list.append(btn('Return to first results',reset))
  if(s.query&&s.kind)list.append(btn('Clear search words',()=>{s.focusTarget='words';q.value='';reset()}))
  if(s.query||s.kind)list.append(btn('Clear words and content filter',()=>{s.focusTarget='words';s.kind='';q.value='';reset()}))
  else if(!s.offset)list.append(btn('Refresh results',reload))
  return
 }
 list.replaceChildren(row(status('Showing '+(s.offset+1)+'–'+(s.offset+items.length)+(more?' · More available':'')),btn('Refresh results',reload,'link end')))
 for(const x of items)list.append(block('line',hButton(x),provenance(x,s.kinds||[]),x.excerpt&&x.excerpt!==x.title?el('p',{},x.excerpt):null))
 function hButton(x){return h(btn(x.title||x.record,()=>openEvidence(v,x,s.kinds||[]),'link open-source'),3)}
 const pager=row()
 if(s.previous.length)pager.append(btn('Previous results',()=>{s.offset=s.previous.pop();reload()}))
 if(more)pager.append(btn('Next results',()=>{s.previous.push(s.offset);s.offset+=items.length;reload()}))
 if(pager.childElementCount)list.append(pager)
}
