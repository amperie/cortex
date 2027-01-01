import {block,btn,check,date,dialog,el,h,note,row,stack} from './ui.js'

// Render common chat formatting as text nodes only. Never interpret source HTML.
function message(text){
 const box=block('transcript')
 for(const [i,part] of text.split('```').entries()){
  if(i%2){box.append(el('pre',{},el('code',{},part.replace(/^[\w+-]*\n/,''))));continue}
  for(const token of part.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)){
   if(token.length>4&&token.startsWith('**')&&token.endsWith('**'))box.append(el('strong',{},token.slice(2,-2)))
   else if(token.startsWith('`')&&token.endsWith('`'))box.append(el('code',{},token.slice(1,-1)))
   else box.append(token)
  }
 }
 return box
}

export async function fromExchange(v,hits){
 const box=note('Finding related exchanges…'),d=dialog('Discussion',box)
 try{
  const {segments}=await v.evidence('discussions',{passages:hits.map(x=>x.passage)})
  if(!d.contains(box)||!d.open||v.signal.aborted)return
  if(segments.length!==1||segments[0].ids.length!==hits.length)throw Error('This exchange changed. Refresh the results.')
  read(v,{...segments[0],hits})
 }catch(e){if(d.contains(box))box.textContent=e.message}
}

export async function read(v,group,mode='segment'){
 const box=stack(note('Checking discussion access…'))
 const d=dialog(v.title(group.hits[0]),box)
 const active=()=>d.open&&d.contains(box)&&!v.signal.aborted
 try{
  const {segments:[segment]}=await v.evidence('discussions',{passages:group.ids.slice(0,200),revision:group.revision,mode})
  if(group.ids.length>200)for(const turn of segment.turns){
   turn.matched=group.hits.filter(x=>x.part===turn.turn).map(x=>x.passage)
  }
  if(!active())return
  const full=mode==='chat'
  box.replaceChildren(row(note(full?'Conversation history':'Discussion · '+segment.count+(segment.count===1?' exchange':' exchanges')),
   btn(full?'Back to discussion':'Open full chat',()=>read(v,group,full?'segment':'chat'),'end')))
  if(segment.partial)box.append(note('Some exchanges are outside your access scope.'))
  let focus
  for(const t of segment.turns){
   const matched=t.matched.length>0
   const node=block('line'+(matched?' match':full&&t.inside?' nearby':''),row(h(t.role==='user'?'You':'Assistant',3),matched?note('Matched'):null),message(t.body))
   for(const file of t.attachments||[])node.append(note('Referenced file · '+file.name+' · '+file.status))
   for(const id of t.matched){
    const hit=group.hits.find(x=>x.passage===id)
    node.append(row(btn('Exact passage '+id,()=>v.openSource(hit),'link'),v.pin(v.title(hit),hit.excerpt,id)))
   }
   box.append(node)
   if(matched)focus??=node
  }
  d.scrollTop=0
  if(full&&focus)focus.scrollIntoView({block:'center'})
 }catch(e){if(active())box.replaceChildren(note(e.message))}
}

const clip=(s,n)=>s.length>n?s.slice(0,n)+'…':s
function card(v,group,selectable){
 const {hits,question,reply,count}=group,x=hits[0]
 const matches=el('details',{},el('summary',{},hits.length+' matching passage'+(hits.length===1?'':'s')))
 for(const hit of hits)matches.append(block('line',note(hit.labels?.join(' · ')||'Conversation'),message(hit.excerpt),
  row(selectable?check('Select passage',v.selected.has(hit.passage),on=>{
   if(on)v.selected.set(hit.passage,hit)
   else v.selected.delete(hit.passage)
   v.render()
  }):null,btn('Exact passage '+hit.passage,()=>v.openSource(hit),'link'))))
 const open=()=>read(v,group)
 const controls=row(btn('View discussion',open),btn('Open full chat',()=>read(v,group,'chat'),'link'),
  v.pin(v.title(x),null,hits))
 if(selectable)controls.append(check('Select matches',hits.every(p=>v.selected.has(p.passage)),on=>{
  for(const p of hits)if(on)v.selected.set(p.passage,p);else v.selected.delete(p.passage)
  v.render()
 }))
 return block('line discussion',note([x.project,v.title(x),count+' exchange'+(count===1?'':'s'),x.event_time&&date(x.event_time)].filter(Boolean).join(' · ')),
  h(btn(clip(question||v.title(x),170),open,'link open-source'),3),
  group.followUp?note('Follow-up · '+clip(group.followUp,160)):null,
  reply?message(clip(reply,420)):null,
  group.later?block('continuation',note('Later in this discussion'),message(clip(group.later,210))):null,
  controls,matches)
}

export function discussionList(v,hits,render,selectable=true){
 const host=stack(),ids=[...new Set(hits.filter(x=>x.kind==='chat'&&x.passage).map(x=>x.passage))]
 function draw(segments){
  const byId=new Map(),seen=new Set(),merged=new Map()
  for(const segment of segments){
   const group=merged.get(segment.revision)||{...segment,hits:[],ids:[]}
   merged.set(segment.revision,group)
   group.ids.push(...segment.ids)
   for(const id of segment.ids)byId.set(id,group)
  }
  for(const x of hits)if(x.kind==='chat')byId.get(x.passage)?.hits.push(x)
  host.replaceChildren()
  for(const x of hits){
   const group=x.kind==='chat'&&byId.get(x.passage)
   if(group){
    if(!seen.has(group))host.append(card(v,group,selectable))
    seen.add(group)
   }else if(x.kind==='chat'&&x.passage)host.append(note('Discussion unavailable. Refresh to check access.'))
   else host.append(render(x))
  }
 }
 if(!ids.length)draw([])
 else{
  host.append(note('Finding related exchanges…'))
  const load=async()=>{
   const segments=[]
   for(let i=0;i<ids.length;i+=200){
    const page=await v.evidence('discussions',{passages:ids.slice(i,i+200)})
    segments.push(...page.segments)
   }
   if(!v.signal.aborted)draw(segments)
  }
  load().catch(()=>{if(!v.signal.aborted){draw([]);host.prepend(btn('Retry discussions',v.render))}})
 }
 return host
}
