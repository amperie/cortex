// Strong links form topics. Weaker links join them into broader neighborhoods.
export function graphLevel(data,level){
 const ids=data.nodes.map(n=>n.passage).sort()
 function groups(min){
  const map=new Map(ids.map(id=>[id,id]))
  for(const {a,b,score} of data.links){
   if(score<min||map.get(a)===map.get(b))continue
   const [keep,drop]=[map.get(a),map.get(b)].sort()
   for(const id of ids)if(map.get(id)===drop)map.set(id,keep)
  }
  return map
 }
 const topics=groups(.62),group=level==='Overview'?groups(.34):level==='Topics'?topics:groups(2)
 const nodes=new Map(),links=new Map()
 for(const n of data.nodes){
  const id=group.get(n.passage)
  if(!nodes.has(id))nodes.set(id,{id,members:[],topic:topics.get(id),degree:0})
  nodes.get(id).members.push(n)
 }
 for(const e of data.links){
  const [a,b]=[group.get(e.a),group.get(e.b)].sort()
  if(a===b)continue
  const key=a+'/'+b
  if(!links.has(key)||links.get(key).score<e.score)links.set(key,{...e,a,b})
 }
 for(const {a,b} of links.values()){nodes.get(a).degree++;nodes.get(b).degree++}
 for(const n of nodes.values()){
  const words=new Map(),projects=new Set()
  for(const m of n.members){
   projects.add(m.project)
   for(const t of m.keywords)words.set(t,(words.get(t)||0)+1)
  }
  const keywords=[...words].filter(([,count])=>count>1).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([t])=>t)
  const first=n.members[0]
  n.project=projects.size===1?first.project:'Multiple projects'
  n.hit=n.members.some(m=>m.hit)
  const prefix=(first.title||'').trim().split(/\s+/)
  while(prefix.length&&!n.members.every(m=>m.title?.startsWith(prefix.join(' '))))prefix.pop()
  const common=prefix.length>=2?prefix.join(' '):''
  n.title=(common||keywords.join(' · ')||first.title||first.excerpt).replace(/\s+/g,' ').trim()
  n.radius=6+Math.min(16,Math.sqrt(n.members.length-1)*4+Math.sqrt(n.degree)*1.5)
 }
 return {nodes:[...nodes.values()],links:[...links.values()]}
}

export function position(nodes,links,aspect=1.6){
 nodes=[...nodes].sort((a,b)=>a.id.localeCompare(b.id))
 const topics=[...new Set(nodes.map(n=>n.topic))].sort()
 const cols=Math.max(1,Math.round(Math.sqrt(topics.length*aspect)))
 const map=new Map(nodes.map((n,i)=>{
  const index=topics.indexOf(n.topic),r=32+4*Math.sqrt(i),angle=i*2.4
  const cx=(index%cols)*250,cy=Math.floor(index/cols)*250
  Object.assign(n,{cx,cy,x:cx+r*Math.cos(angle),y:cy+r*Math.sin(angle)})
  return [n.id,n]
 }))
 const pairs=links.map(e=>[map.get(e.a),map.get(e.b),e.score])
 function pull(a,b,k){
  const dx=b.x-a.x,dy=b.y-a.y
  a.dx+=dx*k;a.dy+=dy*k;b.dx-=dx*k;b.dy-=dy*k
 }
 for(let step=0;step<110;step++){
  for(const n of nodes){n.dx=(n.cx-n.x)*.048;n.dy=(n.cy-n.y)*.048}
  for(let i=0;i<nodes.length;i++)for(let j=0;j<i;j++){
   const a=nodes[i],b=nodes[j],d=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))
   pull(a,b,-Math.min(.6,480/d**3+Math.max(0,a.radius+b.radius+26-d)/d*.4))
  }
  for(const [a,b,score] of pairs){
   const d=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))
   pull(a,b,(a.topic===b.topic?.12:.022)*(1-(150-score*84)/d))
  }
  for(const n of nodes){
   const k=Math.min(1,12/(Math.hypot(n.dx,n.dy)||1))*(1-step/120)
   n.x+=n.dx*k;n.y+=n.dy*k
  }
 }
}
