import {blocked} from './model-feedback.js'
import {discussionList} from './discussions.js'
import {block,btn,el,form,h,label,note,panel,row,stack} from './ui.js'

async function assess(v,question,project,hits){
 const passages=hits.map(p=>p.passage)
 const set=await v.evidence('select',{project,passages})
 if(set.count!==passages.length)throw Error('The evidence changed. Search again.')
 const {id}=await v.evidence('ask',{project,question,selection:set.selection,assess:true,inference:'local'})
 for(let i=0;i<90;i++){
  const receipt=await v.evidence('result',{project,selection:set.selection,id})
  if(receipt.state==='completed')return receipt.result
  if(!['queued','synthesizing'].includes(receipt.state))throw Error(receipt.reason||receipt.state)
  await new Promise(done=>setTimeout(done,1000))
 }
 throw Error('This question is still processing. Check again later.')
}

function response(v,{question,groups,investigation}){
 const out=panel(h(question))
 if(investigation){
  const r=investigation
  if(r.stop==='model unavailable')out.append(blocked(v,question,r.receipts?.at(-1)))
  else out.append(note('Investigation · '+r.stop))
  for(const c of r.claims||[])out.append(el('p',{},c.text),note('Sources: '+c.sources.join(', ')),v.pin('Investigation',c.text))
  if(r.gap)out.append(note(r.gap))
  for(const e of r.evidence||[]){
   const section=el('details',{},el('summary',{},e.id+' · '+e.project))
   const items=(e.data?.hits||[]).filter(x=>x.passage).map(x=>({...x,project:x.project||e.project}))
   section.append(discussionList(v,items,x=>btn(x.excerpt||'Read passage',()=>v.openSource(x),'link'),false))
   out.append(section)
  }
  return out
 }
 if(!groups.length)out.append(note('No matching passages. Try different words or change the search scope.'))
 for(const {project,hits,result:r} of groups){
  const part=block('line',h(project,3))
  if(r.claims?.length){
   part.append(note('AI synthesis · '+(r.model?.route||'local')+' · '+(r.assessment||'support not assessed')))
   for(const c of r.claims){
    const p=el('p',{},c.text)
    for(const id of c.citations){
     const x=hits.find(x=>x.passage===String(id))
     if(x)p.append(btn(' ['+id+']',()=>v.openSource(x),'link'))
    }
    part.append(p,v.pin('AI synthesis · '+project,c.text))
   }
  }else part.append(note(r.error||r.model?.reason||r.gap||'No AI answer available. Review the source excerpts.'))
  const sources=el('details',{open:!r.claims?.length},el('summary',{},'Source excerpts · '+hits.length))
  sources.append(discussionList(v,hits,x=>stack(btn(v.title(x),()=>v.openSource(x),'link'),el('blockquote',{},x.excerpt)),false))
  part.append(sources)
  out.append(part)
 }
 return out
}
export function ask(v){
 const s=v.cache.ask??={}
 const prompt=el('textarea',{id:'question',placeholder:'What did we try, and what happened?',required:true,maxLength:2000,value:s.draft||'',oninput:e=>s.draft=e.target.value})
 const progress=note('')
 progress.setAttribute('role','status')
 const modes=block('tabs',...(s.source?['Answer']:['Answer','Investigate']).map((text,i)=>btn(text,()=>{s.deep=!!i;v.render()},!!s.deep===!!i?'active':'')))
 const history=s.history??=[]
 const submit=form('Ask Cortex',async()=>{
  const question=prompt.value.trim()
  if(!question)return
  const entry={question,groups:[]}
  progress.textContent=s.deep?'Investigating…':'Checking sources…'
  try{
  if(s.source){
   const {id,revision,callingProject,account}=s.source
   try{
    if(v.account!==account||v.project!==callingProject)throw Error('Scope changed')
    const {items}=await v.evidence('classified',{id,revision})
    const fresh=items[0],map=new Map((fresh?.passages||[]).map(p=>[p.passage,p]))
    if(!fresh||fresh.passageCount!==s.selection.length||map.size!==s.selection.length||
      s.selection.some(p=>{const item=map.get(p.passage);return !item||item.project!==p.project||item.excerpt!==p.excerpt}))
      throw Error('Selection changed')
   }catch(e){
    if(v.signal.aborted)return
    s.history=[];s.unavailable=true
    v.render()
    throw Error('The source changed or access expired. Return to Find and select current evidence.')
   }
  }
  const parts=[v.task]
  for(const [key,p] of v.pins){
   if(/^\d+$/.test(key)){
    const fresh=await v.evidence('passage',{passage:key})
    if(!fresh.current||fresh.excerpt!==p.text)throw Error('A pinned source changed. Remove it and add the latest excerpt.')
   }
   parts.push(p.title+': '+p.text)
  }
  const brief=parts.filter(Boolean).join('\n')
  if(s.deep){
   if(s.selection||v.scope==='Other projects')throw Error('Investigate needs All memory or Current project without a frozen selection. Use Answer to preserve the current restriction.')
   if(brief.length>6000)throw Error('Shorten the working context before investigating.')
   entry.investigation=await v.evidence('guidance',{mode:'investigate',task:question,project_brief:brief||question,internal_only:true,provider:'local',project_filter:v.scope==='Current project'?v.project:undefined})
  }else{
   const text=question+(brief?'\nWorking context (background only): '+brief:'')
   if(text.length>2000)throw Error('Shorten the question or context to 2,000 characters.')
   if(!s.selection&&question.length>1000)throw Error('Use up to 1,000 characters to search or select evidence first.')
   const hits=s.selection||(await v.retrieve({query:question})).hits
   for(const project of new Set(hits.map(x=>x.project))){
    const batch=hits.filter(x=>x.project===project)
    progress.textContent='Assessing '+project+'…'
    try{entry.groups.push({project,hits:batch,result:await assess(v,text,project,batch)})}
    catch(e){if(v.signal.aborted)return;entry.groups.push({project,hits:[],result:{error:e.message}})}
   }
  }
  if(v.signal.aborted)return
  s.selection??=entry.groups.flatMap(g=>g.hits)
  if(!s.selection.length)s.selection=null
  history.unshift(entry)
  s.draft=entry.investigation?.stop==='model unavailable'?question:''
  v.render()
  }finally{progress.textContent=''}
 },label(history.length&&history[0].investigation?.stop!=='model unavailable'?'Follow-up question':'Your question',prompt),modes)
 submit.className='composer'
 const aside=el('aside',{className:'panel stack'},h('Evidence scope'),note(s.selection?s.selection.length+' selected passages':v.scope),
  s.source?stack(note(s.source.title),btn('Return to Find results',()=>{location.hash='search'})):null,
  s.selection&&!s.source?btn('Use search scope',()=>{s.selection=null;v.render()}):null,
  note('Local model only. Each project is assessed separately. '+v.pins.size+' context items.'),
  btn('New question',()=>{v.cache.ask=null;v.render()}))
 if(s.unavailable){v.main.append(panel(h('Evidence changed',1),note('Check the current source before asking another question.'),btn('Return to Find results',()=>{if(v.cache.classified)delete v.cache.classified.page;location.hash='search'})));return}
 v.main.append(block('split',stack(panel(h('Ask Cortex',1),submit,progress),...history.map(r=>response(v,r))),aside))
}
