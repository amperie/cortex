import {discussionList} from './discussions.js'
import {block,btn,check,el,field,form,h,label,note,panel,row,select,stack} from './ui.js'
import {classified} from './classified.js'
const kinds={chat:'Conversation',document:'Document',attachment:'Attachment',structured:'Experiment record'}
export const source=x=>kinds[x.kind]||x.kind
export function result(v,x){
 return block('line',row(note(x.project+' · '+source(x)),...(x.labels||[]).map(k=>note(k+' · inferred'))),
  btn(v.title(x),()=>v.openSource(x),'link open-source'),el('p',{},x.excerpt),
  row(check('Select',v.selected.has(x.passage),on=>{if(on)v.selected.set(x.passage,x);else v.selected.delete(x.passage);v.render()}),v.pin(v.title(x),x.excerpt,x.passage)))
}
export function search(v){
 const s=v.cache.search??={query:'',source:'All',knowledge:'All',strategy:'hybrid'}
 const modes=block('tabs',...[['passages','Search passages'],['browse','Browse by content']].map(([id,text])=>{
  const b=btn(text,()=>{s.mode=id;v.render()})
  b.setAttribute('aria-pressed',String((s.mode||'passages')===id))
  return b
 }))
 const content=stack()
 v.main.append(stack(block('toolbar',h('Find previous work',1),modes),content))
 if(s.mode==='browse')return classified(v,content)
 const input=field({id:'query',type:'search',required:true,maxLength:1000,value:s.query,placeholder:'Find a conversation, decision or passage…'})
 input.setAttribute('aria-label','Search memory')
 const go=form('Search memory',async()=>{
  s.query=input.value.trim()
  if(!s.query)return
  s.data=null
  s.pending=true
  list.replaceChildren(note('Searching…'))
  try{s.data=await v.retrieve({query:s.query,strategy:s.strategy,workspaceLabels:true})}
  finally{s.pending=false;if(!v.signal.aborted)v.render()}
 },input)
 const list=stack()
 const hits=s.data?.hits||[]
 const filters=el('aside',{className:'panel stack'},h('Filter results'),
  label('Search method',select([['hybrid','Words and meaning'],['full_text','Indexed words']],s.strategy,x=>{s.strategy=x;s.data=null;s.query=input.value;v.render()})))
 for(const [key,text,values] of [['source','Source type',hits.map(source)],['knowledge','Knowledge type',hits.flatMap(x=>x.labels||[]).concat('Unclassified')]]){
  filters.append(label(text,select([...new Set(['All',...values,s[key]])],s[key],val=>{s[key]=val;v.render()})))
 }
 filters.append(note('Filters apply to retrieved passages. Inferred labels can miss relevant evidence.'))
 if(!s.data)list.append(note('Search across the selected workspace or browse Explore.'))
 else{
  const visible=hits.filter(x=>(s.source==='All'||s.source===source(x))&&(s.knowledge==='All'||(s.knowledge==='Unclassified'?!x.labels?.length:x.labels?.includes(s.knowledge))))
  list.append(note(visible.length?visible.length+' of '+hits.length+' retrieved passages':'No matching passages. Try different terms or clear the filters.'))
  if(Object.values(s.data.channels||{}).includes('unavailable'))list.append(note('Some retrieval services were unavailable. Results may be incomplete.'))
  list.append(discussionList(v,visible,x=>result(v,x)))
  if(visible.length)filters.append(btn('Select all shown',()=>{visible.forEach(x=>v.selected.set(x.passage,x));v.render()}))
 }
 if(v.selected.size)filters.append(h(v.selected.size+' selected',3),btn('Ask about selection',()=>{v.cache.ask={selection:[...v.selected.values()]};location.hash='ask'},'primary'),btn('Clear selection',()=>{v.selected.clear();v.render()}))
 const filterMenu=el('details',{open:innerWidth>750},el('summary',{},'Search options'),filters)
 content.append(go,block('layout',filterMenu,panel(list)))
 if(s.run){delete s.run;go.requestSubmit()}
}
