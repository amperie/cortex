import {btn,el,row} from './ui.js'
import {position} from './graph-layout.js'

export function graphCanvas(v,box,nodes,links,choose){
 const canvas=el('canvas',{tabIndex:0})
 canvas.setAttribute('aria-label','Knowledge graph. Arrow keys pan, plus and minus zoom, Home fits. Use the list to select nodes.')
 const ctx=canvas.getContext('2d'),map=new Map(nodes.map(n=>[n.id,n]))
 let width,height,x,y,k,base,selected,hover,drag
 const px=n=>x+n.x*k,py=n=>y+n.y*k
 const size=n=>n.radius*Math.min(1.45,Math.max(.46,k*.78))
 const ordered=[...nodes].sort((a,b)=>Number(b.hit)-Number(a.hit)||b.radius-a.radius)
 function paint(){
  if(!width)return
  percent.textContent=Math.round(100*k/base)+'%'
  const css=getComputedStyle(canvas),color=name=>css.getPropertyValue('--'+name).trim()
  ctx.clearRect(0,0,width,height)
  const active=hover||selected,near=new Set([active])
  const edges=links.map(e=>[map.get(e.a),map.get(e.b),e.score])
  for(const [a,b] of edges)if(a===active||b===active){near.add(a);near.add(b)}
  for(const [a,b,score] of edges){
   const lit=a===active||b===active
   ctx.strokeStyle=color(lit?'accent':'muted');ctx.globalAlpha=lit?.95:active?.2:.48
   ctx.lineWidth=.7+score*1.8
   ctx.beginPath();ctx.moveTo(px(a),py(a));ctx.lineTo(px(b),py(b));ctx.stroke()
  }
  for(const n of nodes){
   const r=size(n)
   ctx.globalAlpha=active&&!near.has(n)&&!n.hit?.42:1
   ctx.fillStyle=n.color
   ctx.beginPath();ctx.arc(px(n),py(n),r,0,Math.PI*2);ctx.fill()
   if(n.hit||n===active||n===selected){
    ctx.strokeStyle=n.hit?color('warning'):color('text');ctx.lineWidth=3
    ctx.beginPath();ctx.arc(px(n),py(n),r+4,0,Math.PI*2);ctx.stroke()
   }
   if(n.members.length>1&&r>=10){
    ctx.font='bold 12px Segoe UI, sans-serif';ctx.textAlign='center';ctx.fillStyle='#090f20'
    ctx.fillText(n.members.length,px(n),py(n)+4)
   }
  }
  ctx.globalAlpha=1;ctx.font='600 13px Segoe UI, sans-serif';ctx.textAlign='center'
  const labeled=new Set()
  const occupied=nodes.map(n=>[px(n),py(n),size(n)+2,size(n)+2])
  for(const n of new Set([active,...ordered])){
   if(!n||n!==active&&nodes.length>24&&k<1.6&&labeled.has(n.topic))continue
   const title=n===active||k>1.6?n.title:n.caption
   const text=title.length>26?title.slice(0,24)+'…':title
   const w=ctx.measureText(text).width/2+5,cx=Math.max(w,Math.min(width-w,px(n))),cy=py(n)+size(n)+17
   if(px(n)<0||px(n)>width||cy<0||cy>height)continue
   if(n!==active&&occupied.some(([a,b,u,v])=>Math.abs(cx-a)<w+u&&Math.abs(cy-b)<10+v))continue
   labeled.add(n.topic);occupied.push([cx,cy,w,10])
   ctx.fillStyle=color('side');ctx.fillRect(cx-w,cy-10,2*w,20)
   ctx.fillStyle=color(n.hit?'warning':'text');ctx.fillText(text,cx,cy+4)
  }
 }
 function fit(){
  const xs=nodes.map(n=>n.x),ys=nodes.map(n=>n.y)
  const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys)
  k=Math.max(.1,Math.min(1.7,(width-70)/(r-l||1),(height-100)/(b-t||1)))
  base=k;x=(width-(r+l)*k)/2;y=(height-(b+t)*k)/2-6;paint()
 }
 function zoom(f,a=width/2,b=height/2){
  const next=Math.max(.1,Math.min(10,k*f))
  x=a+(x-a)*next/k;y=b+(y-b)*next/k;k=next;paint()
 }
 function at(e){return nodes.find(n=>Math.hypot(px(n)-e.offsetX,py(n)-e.offsetY)<size(n)+5)}
 canvas.onwheel=e=>{
  e.preventDefault()
  const delta=e.deltaY*(e.deltaMode?16:1)
  zoom(Math.exp(Math.max(-.35,Math.min(.35,-delta*.002))),e.offsetX,e.offsetY)
 }
 canvas.onpointerdown=e=>{
  if(e.button!==0)return
  canvas.setPointerCapture(e.pointerId)
  drag={x,y,a:e.clientX,b:e.clientY}
 }
 canvas.onpointermove=e=>{
  if(drag){
   const dx=e.clientX-drag.a,dy=e.clientY-drag.b
   if(Math.hypot(dx,dy)>4)drag.moved=true
   if(drag.moved){x=drag.x+dx;y=drag.y+dy;hover=null;paint()}
  }else{
   const n=at(e)
   if(n!==hover){hover=n;canvas.title=n?.title||'';canvas.classList.toggle('over',!!n);paint()}
  }
 }
 canvas.onpointerleave=()=>{hover=null;paint()}
 canvas.onpointercancel=()=>{drag=null}
 canvas.onpointerup=e=>{
  const n=at(e)
  if(drag&&!drag.moved&&n)choose(n)
  drag=null
 }
 canvas.onkeydown=e=>{
  const delta={ArrowUp:[0,40],ArrowDown:[0,-40],ArrowLeft:[40,0],ArrowRight:[-40,0]}[e.key]
  if(delta){x+=delta[0];y+=delta[1];paint()}
  else if(e.key==='Home')fit()
  else if(['+','=','-'].includes(e.key))zoom(e.key==='-'?.8:1.25)
  else return
  e.preventDefault()
 }
 const controls=row(btn('−',()=>zoom(.8)),btn('+',()=>zoom(1.25)),btn('Fit graph',fit))
 controls.children[0].setAttribute('aria-label','Zoom out')
 controls.children[1].setAttribute('aria-label','Zoom in')
 const percent=el('span',{className:'muted'})
 controls.insertBefore(percent,controls.children[1])
 box.append(canvas,controls)
 const resize=new ResizeObserver(()=>{
  width=canvas.clientWidth;height=canvas.clientHeight
  canvas.width=width*devicePixelRatio;canvas.height=height*devicePixelRatio
  ctx.scale(devicePixelRatio,devicePixelRatio)
  position(nodes,links,width/height);fit()
 })
 resize.observe(canvas)
 const theme=new MutationObserver(paint)
 theme.observe(document.documentElement,{attributes:true,attributeFilter:['class']})
 function dispose(){resize.disconnect();theme.disconnect();v.signal.removeEventListener('abort',dispose)}
 v.signal.addEventListener('abort',dispose,{once:true})
 return {select(n,center){selected=n;hover=null;if(center&&n&&(px(n)<25||px(n)>width-25||py(n)<25||py(n)>height-35)){x=width/2-n.x*k;y=height/2-n.y*k}paint()},dispose}
}
