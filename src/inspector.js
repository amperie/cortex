
const el=id=>document.getElementById("inspector-"+id);
const make=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
let data={records:[],links:[]}, mode='records',selected;
function button(label,click){const b=make('button',label);b.className='item';b.onclick=click;return b}
function inspect(r){
 selected=r.id;const d=el('details');d.replaceChildren(make('h2',r.label),make('p',r.location),make('pre',JSON.stringify({id:r.id,...r.metadata,citations:undefined},null,2)));
 for(const c of r.metadata.citations||[]){const a=make('a','Open source turn · characters '+c.start+'–'+c.end);a.href='#'+new URLSearchParams({account:el('account').value,chat:c.chat,turn:c.turn,start:c.start,end:c.end});d.append(a,make('blockquote',c.excerpt))}
 if(r.id.startsWith('chat:'))d.append(button(r.metadata.archive?'Open original conversation':'Open conversation',()=>readChat({account:el('account').value,id:r.metadata.id,title:r.label},null,Boolean(r.metadata.archive))));
 const original=r.id.startsWith('file:')?{fileKey:r.metadata.key}:(r.metadata.original_sha256||r.metadata.drive?.sha256)?{documentId:r.metadata.id}:null;
 if(original)d.append(button('Open original file',async()=>{
   const res=await fetch('/api/original',{method:'POST',headers:{'Content-Type':'application/json',...(token && {Authorization:'Bearer '+token})},body:JSON.stringify({account:el('account').value,...original})});
   if(!res.ok){d.append(make('p','Original unavailable · '+res.status));return}
   const a=document.createElement('a'),url=URL.createObjectURL(await res.blob());a.href=url;a.download=r.label+(r.metadata.kind==='pdf'&&!r.label.toLowerCase().endsWith('.pdf')?'.pdf':'');a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }));
 for(const e of data.links.filter(e=>[e.subject,e.object].includes(r.id))){
  const out=e.subject===r.id,target=data.records.find(n=>n.id===(out?e.object:e.subject));
  if(target){d.append(button((out?'→ ':'← ')+e.predicate+' · '+target.label,()=>inspect(target)),make('small',e.status));
   for(const proof of e.evidence||[])d.append(make('pre',JSON.stringify(proof,null,2)))}
 }
}
function drawGraph(rows,root){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const shape=(tag,attrs,parent=svg)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);parent.append(n);return n};
 const positions=new Map(),groups=new Map();
 for(const r of rows){const key=r.location; if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}
 const height=60+Math.max(1,...Array.from(groups.values(),g=>g.length))*46;
 svg.setAttribute('width',Math.max(1,groups.size)*210);svg.setAttribute('height',height);
 let col=0;for(const [group,members] of groups){const x=20+col++*210;shape('text',{x,y:22}).textContent=group.split(' / ')[0];members.forEach((r,i)=>positions.set(r.id,[x,54+i*46]))}
 for(const e of data.links){const a=positions.get(e.subject),b=positions.get(e.object);if(a&&b)shape('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1]})}
 for(const r of rows){const [x,y]=positions.get(r.id),g=shape('g',{tabindex:0,role:'button','aria-label':r.label});shape('circle',{cx:x,cy:y,r:7},g);shape('text',{x:x+10,y:y-8},g).textContent=r.label.slice(0,25);g.onclick=()=>inspect(r);g.onkeydown=e=>{if(e.key==='Enter')inspect(r)}}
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
 try{const snapshot=await api('inspect',{account});if(generation!==sequence)return;data=snapshot;render();const current=data.records.find(r=>r.id===selected);if(current)inspect(current);else el('details').textContent='Select a record to inspect its storage and relationships.'}catch(e){if(generation!==sequence)return;el('status').textContent='Refresh failed · '+e.message}}
for(const id of ['records','graph'])el(id).onclick=()=>{mode=id;render()};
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
 if(!name||e.target.elements.confirm.value!==name){status.textContent='Select a saved run and enter its exact name.';return}
 try{await api('delete-ingest',{account:'admin',name,confirm:name});location.assign('/')}catch(err){status.textContent=err.message}
};
