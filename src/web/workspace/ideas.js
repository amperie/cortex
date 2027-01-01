import {block,btn,check,date,dialog,el,form,h,label,note,panel,row,select,stack} from './ui.js'

export async function ideas(v){
 const list=stack(),editor=stack()
 v.main.append(block('split',panel(h('Ideas',1),note('Saved in '+(new Map(v.projectOptions).get(v.project)||v.project)+' · Visible to people with workspace access.'),editor),panel(h('Your ideas'),list)))
 const {ideas}=await v.evidence('ideas',{action:'list'})
 const stages=['Draft','Developing','Pursued','Deferred','Abandoned']
 const draftKey='idea:'+v.project
 function edit(idea){
  const draft=v.cache[draftKey]=idea||{body:'',status:'Draft',passages:[]}
  const text=el('textarea',{required:true,id:'idea',rows:7,maxLength:16000,placeholder:'What would you like to explore?',value:draft.body,oninput:e=>draft.body=e.target.value})
  const status=select(stages,draft.status,s=>draft.status=s)
  const refs=new Map(draft.passages.map(x=>[x.passage,x]))
  const available=new Map([...refs,...v.selected])
  const links=stack()
  for(const [passage,x] of available){
   links.append(row(check(x.kind?v.title(x):'Saved passage · '+x.project,refs.has(passage),on=>{
    if(on)refs.set(passage,{passage,project:x.project})
    else refs.delete(passage)
    draft.passages=[...refs.values()]
   }),btn('Check source',()=>v.openSource(x),'link')))
  }
  const save=form(draft.id?'Save revision':'Save idea',async()=>{
   await v.evidence('ideas',{action:'save',id:draft.id,revision:draft.revision,body:text.value,status:draft.status,passages:draft.passages})
   delete v.cache[draftKey]
   v.render()
  },label('Your wording',text),label('Status',status),links)
  save.className='composer'
  editor.replaceChildren(h(draft.id?'Edit revision '+draft.revision:'Capture a thought',2),save,note(available.size?'Check the passages to link to this revision.':'Select passages in Search to link evidence, or save a thought on its own.'))
  if(draft.id)editor.append(btn('New idea',()=>{if(draft.body===text.defaultValue||confirm('Discard edits to this idea?'))edit()}))
 }
 edit(v.cache[draftKey])
 if(!ideas.length)list.append(note('No ideas saved for this project yet.'))
 for(const x of ideas)list.append(block('line',note(x.status+' · '+date(x.updated)),el('p',{},x.body),
  row(btn('Edit',()=>{edit(structuredClone(x));editor.querySelector('textarea').focus()}),btn('History',async()=>{
   const box=stack()
   dialog('Revision history',box)
   try{
    const {history}=await v.evidence('ideas',{action:'history',id:x.id})
    for(const r of history)box.append(block('line',h('Revision '+r.revision,3),note(date(r.updated)+' · '+r.status),el('p',{},r.body),
     ...r.passages.map(p=>btn('Read source · '+p.project,()=>v.openSource(p),'link'))))
   }catch(e){box.append(note(e.message))}
  }),v.pin('Idea · '+x.status,x.body,'idea:'+x.id+':'+x.revision))))
}
