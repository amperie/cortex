
import {graphHierarchy,knowledgeHierarchy,graphSlice} from './graph-hierarchy.mjs';
import {topicsView} from './topics-ui.js';
const el=id=>document.getElementById("inspector-"+id);
const make=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
const modeKey='inspector-mode:'+databaseSelection;
let data={records:[],links:[]}, mode=sessionStorage.getItem(modeKey)||'records',selected;
function button(label,click){const b=make('button',label);b.className='item';b.onclick=click;return b}
function inspect(r){
 selected=r.id;const d=el('details');d.replaceChildren(make('h2',r.label),make('p',r.location),make('pre',JSON.stringify({id:r.id,...r.metadata,citations:undefined},null,2)));
 for(const c of r.metadata.citations||[]){const a=make('a','Open source turn · characters '+c.start+'–'+c.end);a.href='#'+new URLSearchParams({account:el('account').value,chat:c.chat,turn:c.turn,start:c.start,end:c.end});d.append(a,make('blockquote',c.excerpt))}
 if(r.id.startsWith('chat:'))d.append(button(r.metadata.archive?'Open original conversation':'Open conversation',()=>readChat({account:el('account').value,id:r.metadata.id,title:r.label},null,Boolean(r.metadata.archive))));
 const original=originalFileRef(r);
 if(original)d.append(button('Open original file',()=>openOriginal(r.label,{account:el('account').value,...original})));
 const semantic=mode==='graph'&&hierarchy?.links?hierarchy:null;
 for(const e of (semantic?.links||data.links).filter(e=>[e.subject,e.object].includes(r.id))){
  const out=e.subject===r.id,id=out?e.object:e.subject,target=semantic?semantic.nodes.get(id):data.records.find(n=>n.id===id);
  if(target){d.append(button((out?'→ ':'← ')+e.predicate+' · '+target.label,()=>inspect(target)));if(e.status)d.append(make('small',e.status));
   for(const proof of e.evidence||[])d.append(make('pre',JSON.stringify(proof,null,2)))}
 }
}
let focus='';
let hierarchy,branch=[],hierarchyPage=0;
const level=el('level');
function setupLevels(reset=false){
 const previous=reset?'':level.value,knowledge=el('hierarchy').value==='knowledge';
 hierarchy=knowledge?knowledgeHierarchy(data.records,data.links):graphHierarchy(data.records,data.links);
 const labels=['Projects','Knowledge categories','Knowledge groups','Cited passages'];
 level.replaceChildren(...hierarchy.levels.map((rows,i)=>new Option((knowledge?labels[i]:i?'Level '+(i+1):'Top level')+' ('+rows.length+')',String(i))));
 if(hierarchy.unplaced.length)level.add(new Option('Outside a rooted hierarchy ('+hierarchy.unplaced.length+')','unplaced'));
 if(!knowledge)level.add(new Option('All relationships','all'));
 else if(!hierarchy.levels.length)level.add(new Option('No saved groups','empty'));
 if([...level.options].some(o=>o.value===previous))level.value=previous;
 branch=[];hierarchyPage=0;
}
function drawHierarchy(root,term){
 const parent=branch.at(-1);
 const members=parent?Array.from(hierarchy.children.get(parent)||[],id=>hierarchy.nodes.get(id)):
   level.value==='unplaced'?hierarchy.unplaced:hierarchy.levels[Number(level.value)]||[];
 const rows=members.filter(r=>!term||JSON.stringify(r).toLowerCase().includes(term));
 function navigate(path){
   branch=path;hierarchyPage=0;el('filter').value='';el('details').replaceChildren();render();
 }
 if(branch.length){
   const nav=make('nav','');nav.setAttribute('aria-label','Graph hierarchy path');
   nav.append(button(level.selectedOptions[0].text,()=>navigate([])));
   branch.forEach((id,i)=>nav.append(' › ',i===branch.length-1?make('strong',hierarchy.nodes.get(id).label):
     button(hierarchy.nodes.get(id).label,()=>navigate(branch.slice(0,i+1)))));
   root.append(nav);
 }
 const size=24;
 hierarchyPage=Math.min(hierarchyPage,Math.max(0,Math.ceil(rows.length/size)-1));
 const start=size*hierarchyPage;
 el('status').textContent=rows.length+' of '+members.length+' records '+(parent?'under '+hierarchy.nodes.get(parent).label:'at this level');
 if(!rows.length){root.append(make('p',level.value==='empty'?'This workspace has no saved knowledge groups.':term?'No matching records at this level.':'No records at this level.'));return}
 const list=make('ul','');
 for(const r of rows.slice(start,start+size)){
   const li=make('li',''),count=hierarchy.children.get(r.id)?.size||0;
   li.append(button(r.id.startsWith('citation:')?r.label.slice(0,120):r.label,()=>inspect(r)));
   const unit=hierarchy.links?(r.id.startsWith('project:')?'categories':r.id.startsWith('category:')?'groups':'passages'):'children';
   if(count && !branch.includes(r.id))li.append(' ',button('Show '+unit+' ('+count+')',()=>navigate([...branch,r.id])));
   list.append(li);
 }
 drawGraph(rows.slice(start,start+size),root,true);
 root.append(list);
 if(rows.length>size){
   const prev=button('Previous',()=>{hierarchyPage--;render()}),next=button('Next',()=>{hierarchyPage++;render()});
   prev.disabled=!hierarchyPage;next.disabled=start+size>=rows.length;
   root.append(prev,make('small',(start+1)+'–'+Math.min(start+size,rows.length)+' of '+rows.length),next);
 }
}
level.onchange=()=>{branch=[];hierarchyPage=0;focus='';el('details').replaceChildren();render()};
el('hierarchy').onchange=()=>{setupLevels(true);el('filter').value='';el('details').replaceChildren();render()};
function drawGraph(rows,root,levelView=false){
 const edges=hierarchy.links||data.links;
 const graph=graphSlice(rows,edges,hierarchy.nodes,levelView || rows.length<hierarchy.nodes.size);
 let picker;
 if(!levelView){
   picker=document.createElement('select');picker.setAttribute('aria-label','Focus graph on a record');
   for(const r of rows)picker.add(new Option(r.label,r.id));
   picker.value=rows.some(r=>r.id===focus)?focus:rows[0].id;
   const label=make('label','Focus ');label.append(picker);root.append(label);
   picker.onchange=()=>{const r=hierarchy.nodes.get(picker.value);focus=r.id;inspect(r);elements.get(r.id)?.focus()};
 }
 const elements=new Map();
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const shape=(tag,attrs,parent=svg)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);parent.append(n);return n};
 const positions=new Map(),groups=new Map();
 for(const r of graph.rows){const key=hierarchy.depth.get(r.id)??Infinity; if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}
 const height=60+Math.max(1,...Array.from(groups.values(),g=>g.length))*46;
 svg.setAttribute('width',Math.max(1,groups.size)*210);svg.setAttribute('height',height);
 let col=0;for(const [group,members] of [...groups].sort(([a],[b])=>a-b)){const x=20+col++*210;shape('text',{x,y:22}).textContent=Number.isFinite(group)?'Level '+(group+1):'Outside hierarchy';members.forEach((r,i)=>positions.set(r.id,[x,54+i*46]))}
 for(const e of graph.links){const a=positions.get(e.subject),b=positions.get(e.object);const line=shape('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1]});shape('title',{},line).textContent=e.predicate}
 for(const r of graph.rows){
   const [x,y]=positions.get(r.id),g=shape('g',{tabindex:0,role:'button','aria-label':r.label});
   shape('circle',{cx:x,cy:y,r:7},g);shape('text',{x:x+10,y:y-8},g).textContent=r.label.slice(0,25);
   elements.set(r.id,g);shape('title',{},g).textContent=r.label;
   g.onclick=()=>{focus=r.id;if(picker)picker.value=r.id;inspect(r)};
   g.onkeydown=e=>{if(e.key==='Enter')g.onclick()};
 }
 const viewport=make('div','');viewport.style.cssText='overflow:auto;max-width:100%;max-height:65vh';viewport.append(svg);root.append(viewport)
}
function render(){
 const term=el('filter').value.toLowerCase();
 for(const id of ['records','graph'])el(id).setAttribute('aria-pressed',id===mode);
 const root=el('plot');root.replaceChildren();
 if(mode==='graph' && hierarchy && level.value!=='all')return drawHierarchy(root,term);
 const rows=data.records.filter(r=>!term||JSON.stringify(r).toLowerCase().includes(term));
 el('status').textContent=rows.length+' of '+data.records.length+' records · '+data.links.length+' total relationships';
 if(!rows.length){root.append(make('p',data.records.length?'No matching names or metadata. Clear the filter to see all records in this workspace.':'No records in this workspace.'));return}
 if(mode==='graph')return drawGraph(rows,root);
 for(const r of rows){const b=button(r.label,()=>inspect(r));b.append(make('small',r.location));root.append(b)}
}
let sequence=0,topicsController;
async function refresh(){const generation=++sequence,account=el('account').value;
 topicsController?.abort();
 el('filter').hidden=mode==='topics';el('details').hidden=mode==='topics';
 el('topics').setAttribute('aria-pressed',mode==='topics');
 hierarchy=null;el('level-control').hidden=true;
 data={records:[],links:[]};el('plot').replaceChildren();el('details').textContent='';el('status').textContent='Loading…';
 if(!account){el('status').textContent='Choose an account';return}
 try{const snapshot=await api('inspect',{account,view:mode==='topics'?'graph':mode});if(generation!==sequence)return;data=snapshot;
 if(mode==='topics'){
   topicsController=new AbortController();for(const id of ['records','graph'])el(id).setAttribute('aria-pressed','false');
   return topicsView(el('plot'),el('status'),account,data.records,topicsController.signal,id=>{
     selected=id;el('records').click();
   });
 }
 if(mode==='graph'){setupLevels();el('level-control').hidden=false}render();const current=data.records.find(r=>r.id===selected);if(current)inspect(current);else el('details').textContent='Select a record to inspect its storage and relationships.'}catch(e){if(generation!==sequence)return;el('status').textContent='Refresh failed · '+e.message}}
for(const id of ['records','graph','topics'])el(id).onclick=()=>{if(mode!==id){mode=id;sessionStorage.setItem(modeKey,id);focus='';refresh()}};
el('filter').oninput=render;el('refresh').onclick=refresh;el('account').onchange=refresh;el('panel').ontoggle=()=>{if(el('panel').open)refresh()};
if(el('panel').open && el('account').value)void refresh();

const status=document.querySelector('#replay-status');
async function checkReplay(){try{const r=await api('replay-status');status.textContent=[r.phase,r.release,r.detail].filter(Boolean).join(' · ')}catch(e){status.textContent=e.message}}
document.querySelector('#replay-refresh').onclick=checkReplay;
document.querySelector('#replay-controls').ontoggle=e=>{if(e.target.open)checkReplay()};
document.querySelector('#replay-form').onsubmit=async e=>{
 e.preventDefault();const form=e.target;
 try{const res=await fetch('/api/replay',{method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({account:'admin',confirm:form.confirm.value})});if(!res.ok)throw Error('Replay request failed · HTTP '+res.status);status.textContent='Queued';form.reset()}
 catch(err){status.textContent=err.message}
};

for(const action of ['reset','resume']){
 const button=document.querySelector('#'+action+'-live');
 button.onclick=async()=>{
   if(databaseSelection)return;
   const confirm=action==='reset'?window.prompt('Permanently delete live memories, Hindsight data and stored originals? Type RESET LIVE to confirm.'):undefined;
   if(action==='reset' && confirm!=='RESET LIVE')return;
   button.disabled=true;
   const message=document.querySelector('#live-reset-status');
   message.textContent=action==='reset'?'Resetting live data…':'Resuming live imports…';
   try{await api('live-ingest',{action,confirm});location.reload()}
   catch(error){message.textContent=error.message;button.disabled=false}
 };
}
document.querySelector('#delete-ingest').onsubmit=async e=>{
 e.preventDefault();const name=databaseSelection;
 if(!name)return;
 try{await api('delete-ingest',{account:'admin',name,confirm:name});location.assign('/')}catch(err){status.textContent=err.message}
};
