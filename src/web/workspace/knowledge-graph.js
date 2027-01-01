import {block,btn,el,field,form,h,label,note,row,select,stack} from './ui.js'
import {graphLevel} from './graph-layout.js'
import {graphCanvas} from './graph-canvas.js'

const colors=['#70caff','#ed94ff','#ff907c','#63dcea','#b3a0ff','#f6bd67','#f398be']
const levels=['Overview','Topics','Evidence']
export async function knowledgeGraph(v,body,s,open){
 const input=field({type:'search',placeholder:'Search titles and passages',maxLength:500,value:s.query||''})
 input.setAttribute('aria-label','Search knowledge graph')
 const stats=note(''),view=stack(),projects=new Map(v.projectOptions)
 let data,canvas
 s.level??='Overview'
 s.color??='Topic'
 function draw(){
  canvas?.dispose()
  const {nodes,links}=graphLevel(data,s.level)
  if(!nodes.length||s.query&&!data.matches){
   view.replaceChildren(note(s.query?'No matching passages in this scope. Try fewer words.':'No current passages in this scope.'))
   return
  }
  const captions=new Map(graphLevel(data,'Topics').nodes.map(n=>[n.id,n.title]))
  const palette=new Map(),map=new Map(nodes.map(n=>[n.id,n]))
  const legend=row(),box=block('kgCanvas'),sidebar=block('kgSide stack'),list=block('kgList stack')
  const rail=block('kgRail kgSide',row(h(s.query?'Matches first':s.level==='Overview'?'Groups':s.level==='Evidence'?'Passages':'Topics'),note(nodes.length+(nodes.length===1?' node':' nodes'))),list)
  const grid=block('kgGrid',rail,box,sidebar)
  for(const n of [...nodes].sort((a,b)=>a.id.localeCompare(b.id))){
   n.caption=s.level==='Evidence'?captions.get(n.topic)||n.title:n.title
   const key=s.color==='Topic'?n.topic:n.project
   if(!palette.has(key))palette.set(key,colors[palette.size%colors.length])
   n.color=palette.get(key)
  }
  const swatch=n=>el('span',{className:'kgDot kg'+colors.indexOf(n.color)})
  const project=n=>projects.get(n.project)||n.project||'Unassigned'
  const buttons=new Map()
  function choose(n,center=false){
   s.passage=n?.members.find(m=>m.passage===s.passage)?.passage||n?.members[0].passage
   canvas.select(n,center)
   for(const [item,b] of buttons)b.setAttribute('aria-pressed',String(item===n))
   sidebar.replaceChildren()
   grid.classList.toggle('inspecting',!!n)
   if(!n){
    sidebar.append(h(s.level==='Evidence'?'Selected passage':'Selected group'),note('Select a node or list entry to inspect its evidence.'))
    if(center)list.querySelector('button')?.focus({preventScroll:true})
    return
   }
   sidebar.append(row(h(n.members.length>1?'Selected group':'Selected passage'),btn('← All nodes',()=>choose(null,true),'link end')),h(n.title.slice(0,100)))
   const evidence=m=>block('line',note(project(m)+' · '+m.kind),el('p',{},m.excerpt),
    row(v.pin(m.title||n.title,m.excerpt,m.passage),btn('Read source',()=>open(m),'link')))
   if(n.members.length===1)sidebar.append(evidence(n.members[0]))
   if(s.level!=='Evidence')sidebar.append(btn('Show '+levels[levels.indexOf(s.level)+1].toLowerCase(),()=>{s.level=levels[levels.indexOf(s.level)+1];level.value=s.level;draw()}))
   const neighbors=links.filter(e=>e.a===n.id||e.b===n.id).sort((a,b)=>b.score-a.score)
   if(neighbors.length){
    const related=block('kgRelated stack')
    for(const e of neighbors){
     const other=map.get(e.a===n.id?e.b:e.a)
     related.append(stack(btn(other.title.slice(0,70),()=>choose(other,true),'link'),note(e.reason)))
    }
    sidebar.append(h('Connected nodes · '+neighbors.length,3),related)
   }
   if(n.members.length>1)sidebar.append(el('details',{},el('summary',{},'Supporting passages · '+n.members.length),...n.members.map(evidence)))
   sidebar.append(block('line',block('eyebrow','Working context'),el('p',{},v.task||'No task set'),btn('Edit context',()=>document.querySelector('#context').click(),'link')))
   sidebar.scrollTop=0
   if(center)sidebar.querySelector('button')?.focus({preventScroll:true})
   if(innerWidth<=750)sidebar.scrollIntoView({block:'nearest'})
  }
  for(const n of nodes){
   const b=btn('',()=>choose(n,true),'kgEntry')
   b.append(swatch(n),el('span',{},n.title.slice(0,68),note((n.hit?'Match · ':'')+project(n)+(n.members.length>1?' · '+n.members.length+' passages':''))))
   buttons.set(n,b);list.append(b)
  }
  for(const [key] of [...palette].slice(0,6)){
   const n=nodes.find(n=>(s.color==='Topic'?n.topic:n.project)===key)
   legend.append(row(swatch(n),note((s.color==='Topic'?n.caption:project(n)).slice(0,30))))
  }
  if(palette.size>6)legend.append(note('+'+(palette.size-6)+' more groups'))
  stats.textContent=(s.query?data.nodes.filter(n=>n.hit).length+' of '+data.matches+(data.matches===1?' match':' matches')+' · gold rings · ':'')+data.nodes.length+' of '+data.total+' current passages'
  legend.classList.add('kgLegend')
  legend.tabIndex=0
  legend.setAttribute('role','region')
  legend.setAttribute('aria-label',s.color+' color key')
  box.append(legend)
  view.replaceChildren(grid,note('Wheel to zoom · Drag to pan · Larger nodes have more links or passages. Lines show shared sources or suggested similarities within this sample.'))
  canvas=graphCanvas(v,box,nodes,links,choose)
  choose(nodes.find(n=>n.members.some(m=>m.passage===s.passage)))
 }
 async function load(){
  const request=++s.serial
  canvas?.dispose();data=null;stats.textContent=''
  view.replaceChildren(note('Finding connected passages…'))
  try{
   const result=await v.evidence('passages',{excludeCurrent:v.scope==='Other projects',project_filter:v.scope==='Current project'?v.project:undefined,strategy:'graph',query:s.query||''})
   if(v.signal.aborted||s.serial!==request)return
   data=result;draw()
  }catch(e){if(!v.signal.aborted&&s.serial===request)view.replaceChildren(note(e.message),btn('Retry graph',load))}
 }
 s.serial??=0
 function search(){s.query=input.value.trim();s.passage=null;return load()}
 const change=key=>value=>{s[key]=value;if(data)draw()}
 const level=select(levels,s.level,change('level'))
 const controls=form('Search graph',search,input,btn('Clear',()=>{input.value='';search()}),
  label('Level',level),label('Color by',select(['Topic','Project'],s.color,change('color'))))
 controls.insertBefore(controls.lastChild,controls.children[2])
 body.append(block('toolbar graphTools',h('Knowledge graph',1),controls,stats),view)
 await load()
}
