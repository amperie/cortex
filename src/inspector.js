
const el=id=>document.getElementById("inspector-"+id);
const make=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
let data={records:[],links:[]}, mode='records',selected;
function button(label,click){const b=make('button',label);b.className='item';b.onclick=click;return b}
function inspect(r){
 selected=r.id;const d=el('details');d.replaceChildren(make('h2',r.label),make('p',r.location),make('pre',JSON.stringify({id:r.id,...r.metadata,citations:undefined},null,2)));
 for(const c of r.metadata.citations||[]){const a=make('a','Open source turn · characters '+c.start+'–'+c.end);a.href='#'+new URLSearchParams({account:el('account').value,chat:c.chat,turn:c.turn,start:c.start,end:c.end});d.append(a,make('blockquote',c.excerpt))}
 if(r.id.startsWith('chat:'))d.append(button(r.metadata.archive?'Open original conversation':'Open conversation',()=>readChat({account:el('account').value,id:r.metadata.id,title:r.label},null,Boolean(r.metadata.archive))));
 const original=originalFileRef(r);
 if(original)d.append(button('Open original file',()=>openOriginal(r.label,{account:el('account').value,...original})));
 for(const e of data.links.filter(e=>[e.subject,e.object].includes(r.id))){
  const out=e.subject===r.id,target=data.records.find(n=>n.id===(out?e.object:e.subject));
  if(target){d.append(button((out?'→ ':'← ')+e.predicate+' · '+target.label,()=>inspect(target)),make('small',e.status));
   for(const proof of e.evidence||[])d.append(make('pre',JSON.stringify(proof,null,2)))}
 }
}
let focus='',neighborPage=0;
function drawGraph(rows,root){
 const large=data.records.length>60;
 let edges=data.links;
 if(large){
   const center=rows.find(r=>r.id===focus)||rows.find(r=>r.id.startsWith('project:'))||rows[0];
   if(center.id!==focus){focus=center.id;neighborPage=0}
   const move=r=>{focus=r.id;neighborPage=0;el('filter').value='';render();inspect(r)};
   const picker=document.createElement('select');picker.setAttribute('aria-label','Focus graph on a record');
   for(const r of rows)picker.add(new Option(r.label,r.id));
   picker.value=focus;picker.onchange=()=>move(rows.find(r=>r.id===picker.value));
   const touching=edges.filter(e=>e.subject===focus||e.object===focus);
   const ids=new Set(touching.map(e=>e.subject===focus?e.object:e.subject));
   const neighbors=data.records.filter(r=>ids.has(r.id));
   const size=24;
   neighborPage=Math.min(neighborPage,Math.max(0,Math.ceil(neighbors.length/size)-1));
   const start=neighborPage*size;
   root.append(make('label','Focus '));root.lastChild.append(picker);
   if(neighbors.length>size){
     const prev=button('Previous neighbors',()=>{neighborPage--;render()}),next=button('Next neighbors',()=>{neighborPage++;render()});
     prev.disabled=!neighborPage;next.disabled=start+size>=neighbors.length;
     root.append(prev,next,make('small',(start+1)+'–'+Math.min(start+size,neighbors.length)+' of '+neighbors.length+' neighbors'));
   }
   rows=[center,...neighbors.slice(start,start+size)];edges=touching;
 }
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const shape=(tag,attrs,parent=svg)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);parent.append(n);return n};
 const positions=new Map(),groups=new Map();
 for(const r of rows){const key=r.location; if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}
 const height=60+Math.max(1,...Array.from(groups.values(),g=>g.length))*46;
 svg.setAttribute('width',Math.max(1,groups.size)*210);svg.setAttribute('height',height);
 let col=0;for(const [group,members] of groups){const x=20+col++*210;shape('text',{x,y:22}).textContent=group.split(' / ')[0];members.forEach((r,i)=>positions.set(r.id,[x,54+i*46]))}
 for(const e of edges){const a=positions.get(e.subject),b=positions.get(e.object);if(a&&b)shape('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1]})}
 for(const r of rows){const [x,y]=positions.get(r.id),g=shape('g',{tabindex:0,role:'button','aria-label':r.label});shape('circle',{cx:x,cy:y,r:7},g);shape('text',{x:x+10,y:y-8},g).textContent=r.label.slice(0,25);g.onclick=()=>{if(large && focus!==r.id){focus=r.id;neighborPage=0;el('filter').value='';render()}inspect(r)};g.onkeydown=e=>{if(e.key==='Enter')g.onclick()}}
 root.append(svg)
}
function render(){
 const term=el('filter').value.toLowerCase(),rows=data.records.filter(r=>JSON.stringify(r).toLowerCase().includes(term));
 el('status').textContent=rows.length+' of '+data.records.length+' records · '+data.links.length+' total relationships';
 for(const id of ['records','graph'])el(id).setAttribute('aria-pressed',id===mode);
 const root=el('plot');root.replaceChildren();
 if(!rows.length){root.append(make('p',data.records.length?'No matching names or metadata. Clear the filter to see all records in this workspace.':'No records in this workspace.'));return}
 if(mode==='graph')return drawGraph(rows,root);
 for(const r of rows){const b=button(r.label,()=>inspect(r));b.append(make('small',r.location));root.append(b)}
}
let sequence=0;
async function refresh(){const generation=++sequence,account=el('account').value;
 data={records:[],links:[]};el('plot').replaceChildren();el('details').textContent='';el('status').textContent='Loading…';
 if(!account){el('status').textContent='Choose an account';return}
 try{const snapshot=await api('inspect',{account,view:mode});if(generation!==sequence)return;data=snapshot;render();const current=data.records.find(r=>r.id===selected);if(current)inspect(current);else el('details').textContent='Select a record to inspect its storage and relationships.'}catch(e){if(generation!==sequence)return;el('status').textContent='Refresh failed · '+e.message}}
for(const id of ['records','graph'])el(id).onclick=()=>{if(mode!==id){mode=id;focus='';neighborPage=0;refresh()}};
el('filter').oninput=render;el('refresh').onclick=refresh;el('account').onchange=refresh;el('panel').ontoggle=()=>{if(el('panel').open)refresh()};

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

document.querySelector('#delete-ingest').onsubmit=async e=>{
 e.preventDefault();const name=databaseSelection;
 if(!name)return;
 try{await api('delete-ingest',{account:'admin',name,confirm:name});location.assign('/')}catch(err){status.textContent=err.message}
};
