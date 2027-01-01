import {block,btn,el,h,label,note,panel,row,select,stack} from './ui.js'
import {openEvidence} from './classified.js'

function announce(text){const n=note(text);n.setAttribute('role','status');return n}

export function classificationSettings(v){
 const host=stack(),status=announce(''),details=el('details',{},el('summary',{},'Content filing and project review'),host)
 const project=v.cache.reviewScope||v.project
 const summary=stack(),records=stack(),review=reviewQueue(v,project,refresh)
 const reviewView={...v,evidence:(op,p)=>v.evidence(op,{...p,project})}
 host.append(h('Review project assignments',3),review.box,status)
 const chooser=select(v.projectOptions,project,val=>{v.cache.reviewScope=val;v.render()})
 const read=params=>reviewView.evidence('classified',params)
 let generation=0,inspection=0
 async function refresh(){
  const version=++generation
  summary.replaceChildren(announce('Counting accessible records…'))
  records.replaceChildren()
  try{
   const {counts:c}=await read({summary:true})
   if(v.signal.aborted||version!==generation)return
   if(!c.total)return summary.replaceChildren(announce('No accessible records in this scope.'))
   const meter=el('progress',{max:c.total,value:c.classified,ariaLabel:'Records with a content type'})
   const actions=row()
   if(c.unclassified)actions.append(btn('Inspect unclassified',()=>inspect()))
   if(c.review)actions.append(btn('Review assignments',()=>{
    details.open=true
    review.show()
   },'primary'))
   summary.replaceChildren(row(el('strong',{},c.classified+' of '+c.total+' records have a content type'),meter,
    note(c.unclassified+' unclassified')),
    row(el('span',{},'Awaiting inference · '+c.pending),el('span',{},'Awaiting human review · '+c.review)),
    note('Counts cover accessible exchanges, documents and structured records. A typed record can still need inference or project review.'))
   if(actions.childElementCount)summary.append(actions)
  }catch(e){if(!v.signal.aborted&&version===generation)summary.replaceChildren(announce('Coverage unavailable. '+e.message))}
 }
 async function inspect(after){
  const version=generation,request=++inspection
  records.replaceChildren(announce('Loading unclassified records…'))
  try{
   const {items,kinds,next}=await read({kind:'unclassified',after})
   if(v.signal.aborted||generation!==version||request!==inspection)return
   const heading=h('Unclassified records',3)
   heading.tabIndex=-1
   records.replaceChildren(heading,...items.map(x=>row(btn(x.title||x.record,()=>openEvidence(reviewView,x,kinds),'link'),note(x.project+' · '+x.source))),
    row(after?btn('First records',()=>inspect()):null,next?btn('Next records',()=>inspect(next)):null,btn('Close records',()=>records.replaceChildren())))
   heading.focus()
  }catch(e){if(!v.signal.aborted&&generation===version&&request===inspection)records.replaceChildren(announce(e.message))}
 }
 refresh()
 let initialized=false
 details.ontoggle=async()=>{
  if(!details.open||initialized)return
  initialized=true
  try{
   const {folders,defaultContentTypes}=await v.request('watched-folders')
   if(v.signal.aborted)return
   const eligible=folders.filter(f=>f.account===v.account&&['files','markdown'].includes(f.kind))
   status.remove()
   host.append(h('Folder defaults',3),note('A note’s own content type takes precedence. Preview the change for existing files before saving.'))
   host.append(...eligible.map(f=>defaultEditor(v,f,defaultContentTypes,refresh)))
   if(!eligible.length)host.append(note('No file or Markdown folders in this workspace.'))
  }catch(e){if(!v.signal.aborted)host.append(note('Folder defaults unavailable. '+e.message))}

 }
 return panel(row(h('Classification coverage'),label('Review scope',chooser),btn('Refresh coverage',refresh,'link end')),
  note('Includes all projects accessible from the selected review scope.'),summary,records,details)
}
function defaultEditor(v,folder,catalog,refresh){
 const types=[['','Use connector rule'],...catalog.map(({id,label})=>[id,label])]
 const msg=announce(''),box=stack(),input=select(types,folder.default_content_type||'',()=>{serial++;receipt=null;save.hidden=true;msg.textContent=''})
 let receipt=null,serial=0
 const payload=()=>({account:v.account,id:String(folder.id),default_content_type:input.value||null})
 const preview=btn('Preview change',async()=>{
  const request=payload(),requestId=++serial
  save.hidden=true;receipt=null;msg.textContent='Checking affected files…'
  try{
   const r=await v.request('watched-folders',{action:'preview-default',...request})
   if(v.signal.aborted||requestId!==serial||input.value!==(request.default_content_type||''))return
   receipt={...request,previous_content_type:r.previous_content_type};msg.textContent=r.affected+' existing file'+(r.affected===1?'':'s')+' would change. This default also applies to future imports.'
   save.hidden=false
  }catch(e){if(!v.signal.aborted)msg.textContent=e.message}
 })
 const save=btn('Apply default',async()=>{
  if(!receipt)return
  input.disabled=save.disabled=preview.disabled=true
  try{
   await v.request('watched-folders',{action:'set-default',...receipt})
   if(!v.signal.aborted){msg.textContent='Folder default saved.';save.hidden=true;receipt=null;v.cache.classified=null;refresh()}
  }catch(e){if(!v.signal.aborted){msg.textContent=e.message+' Preview the change again.';receipt=null;save.hidden=true}}
  finally{input.disabled=save.disabled=preview.disabled=false}
 },'primary')
 save.hidden=true
 box.append(h(folder.folder,4),note('Worker · '+folder.device),label('Default content type for '+folder.folder,input),row(preview,save),msg)
 return block('line',box)
}
function reviewQueue(v,project,refresh){
 let requestId=0
 const list=stack(),msg=announce(''),open=btn('Show assignments to review',()=>load(0))
 const evidence=(op,data)=>v.request('evidence/'+op,{account:v.account,project,...data})
 const reviewView={...v,evidence}
 async function load(offset,restoreFocus=false){
  const version=++requestId
  msg.textContent='Checking assignments…';open.disabled=true
  try{
   const {items,kinds,more}=await evidence('classified',{reviewOnly:true,offset})
   if(v.signal.aborted||version!==requestId)return
   open.hidden=true;list.replaceChildren()
   msg.textContent=items.length?'Review the suggested projects against the source evidence.':'No suggested project assignments to review in this scope.'
   for(const x of items){
    const proposed=x.suggestedProject||x.project
    const target=select([...new Set([proposed,...v.projects])].filter(Boolean),proposed,()=>{})
    const feedback=announce('')
    async function apply(action){
     buttons.querySelectorAll('button').forEach(b=>b.disabled=true)
     try{
      await v.request('classification-review',{account:v.account,project,id:x.id,revision:x.revision,action,...action==='assign'&&{targetProject:target.value}})
      if(v.signal.aborted)return
      v.cache.classified=null
      refresh()
      await load(0,true)
     }catch(e){if(!v.signal.aborted)feedback.textContent=e.message+' Reload before reviewing again.'}
     finally{buttons.querySelectorAll('button').forEach(b=>b.disabled=false)}
    }
    const buttons=row(btn('Confirm project',()=>apply('assign'),'primary'),btn('Keep source project',()=>apply('inherit')))
    list.append(block('line',h(btn(x.title||'Open exchange',()=>openEvidence(reviewView,x,kinds||[]),'link'),4),note((kinds.find(k=>k.id===x.kind)?.label||x.kind)+' · Source project '+x.sourceProject),el('p',{},x.excerpt),label('File under project',target),buttons,feedback))
   }
   if(offset||more)list.append(row(offset?btn('First assignments',()=>load(0)):null,more?btn('Next assignments',()=>load(offset+items.length)):null))
   list.append(btn('Refresh assignments',()=>load(0),'link'))
   if(restoreFocus){msg.tabIndex=-1;msg.focus()}
  }catch(e){if(!v.signal.aborted&&version===requestId){msg.textContent=e.message;open.hidden=false}}
  finally{open.disabled=false}
 }
 return {box:stack(open,msg,list),show:()=>load(0,true)}
}
