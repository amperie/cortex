const reviewForm=document.querySelector('#compare-form');
function reviewChoices(select,choices,initial){
  const previous=select.value;
  select.replaceChildren(...choices.map(([value,label])=>new Option(label,value)));
  if(choices.some(([v])=>v===previous))select.value=previous;
  else if(initial)select.value=initial;
}
function updateRunReview(data,runs){
  document.querySelector('#run-counts').textContent=data.chats.length+' discovered chats · '+data.projects.length+' projects · '+data.feeds.length+' feeds';
  const choices=runs.filter(r=>r.status==='ready').map(r=>[r.name,r.name]);
  reviewChoices(reviewForm.elements.before,choices,choices[1]?.[0]);
  reviewChoices(reviewForm.elements.after,choices,choices.some(([id])=>id===databaseSelection)?databaseSelection:choices[0]?.[0]);
  const accounts=[...new Set([...data.projects,...data.chats,...data.documentScopes,...data.feeds].map(x=>x.account))];
  const scope=document.querySelector('.query-scope'),account=scope.querySelector('[name=account]'),project=scope.querySelector('[name=project]');
  document.querySelector('#query-accounts').replaceChildren(...accounts.map(value=>new Option(data.workspaceNames?.[value]||value,value)));
  account.oninput=()=>{
    const projects=[...new Set([...data.projects,...data.chats,...data.documentScopes].filter(r=>r.account===account.value).map(r=>r.project).filter(Boolean))];
    document.querySelector('#query-projects').replaceChildren(...projects.map(value=>new Option(value,value)));
    if(projects.length===1&&!project.value)project.value=projects[0];
  };
  if(!account.value&&accounts.length===1)account.value=accounts[0];
  account.oninput();
  reviewChoices(reviewForm.elements.workspace,accounts.map(x=>[x,data.workspaceNames?.[x]||x]));
}
function advanced(parent,title,nodes){
  const details=el('details');details.append(el('summary',title),...nodes);parent.append(details);
}
const overview=document.querySelector('#overview'),explore=document.querySelector('#explore');
const adminPanel=document.querySelector('#admin');
overview.append(document.querySelector('#analysis-review'));
adminPanel.append(document.querySelector('#gpu-panel'),document.querySelector('#replay-controls'));
advanced(adminPanel,'Import operations',[document.querySelector('#workers').parentNode,document.querySelector('#list')]);
const inspector=document.querySelector('#inspector-panel');
explore.append(inspector);
advanced(explore,'Experiment search and result-set chat',[document.querySelector('#source-evidence')]);
advanced(explore,'Relationship editor and source tools',[document.querySelector('#knowledge')]);
advanced(explore,'Search original chat messages',[document.querySelector('[aria-label="NURESA memory search"]')]);
function showReview(view){
  for(const button of document.querySelectorAll('#review-tabs button')){
    const active=button.dataset.view===view;
    button.setAttribute('aria-pressed',active);document.getElementById(button.dataset.view).hidden=!active;
  }
  if(view==='ingest'){
    const settings=document.querySelector('#ingest-enrollments');
    settings.append(document.querySelector('#source-folder-controls'));
    settings.ontoggle=()=>{if(settings.open)void loadFolders()};
    if(settings.open)void loadFolders();
    document.querySelector('#ingest').dispatchEvent(new Event('ingest-open'));
  }
  if(view==='queries')document.querySelector('#queries').dispatchEvent(new Event('query-view'));
  if(view==='explore')inspector.open=true;
  if(view==='admin'){adminPanel.prepend(document.querySelector('#source-folder-controls'));loadFolders();loadModelRouting()}
}
for(const button of document.querySelectorAll('#review-tabs button'))button.onclick=()=>{
  history.replaceState(null,'','#'+button.dataset.view);showReview(button.dataset.view);
};
showReview(location.hash.startsWith('#queries/')?'queries':['#ingest','#queries','#admin','#maintenance','#explore','#compare'].includes(location.hash)?location.hash.slice(1):
  new URLSearchParams(location.hash.slice(1)).has('chat')?'explore':'overview');
reviewForm.onsubmit=async event=>{
  event.preventDefault();
  const {before,after,term,workspace}=Object.fromEntries(new FormData(reviewForm));
  const out=document.querySelector('#comparison');
  if(before===after){out.textContent='Select two different runs.';return}
  out.textContent='Comparing…';
  try{
    const [a,b]=await Promise.all([before,after].map(name=>reviewMatches(name,workspace,term)));
    out.replaceChildren(el('p',a.length+' earlier matches · '+b.length+' later matches'));
    const left=new Map(a.map(r=>[r.id,r])),right=new Map(b.map(r=>[r.id,r]));
    for(const id of new Set([...left.keys(),...right.keys()])){
      const x=left.get(id),y=right.get(id);
      const d=el('details');d.append(el('summary',(x&&y?(JSON.stringify(x)===JSON.stringify(y)?'Unchanged':'Changed'):x?'Earlier only':'Later only')+' · '+(y||x).label));
      for(const [label,r] of [['Earlier',x],['Later',y]])if(r)d.append(el('h3',label),el('pre',JSON.stringify(r.votes?{channels:r.votes,citingRecords:r.citingRecords,score:r.score,support:r.support.map(s=>({label:s.label,metadata:s.metadata}))}:r.metadata,null,2)));
      out.append(d);
    }
  }catch(e){out.textContent=e.message}
};

async function reviewMatches(name,account,term){
  const headers={'Content-Type':'application/json',...(name&&{'x-cortex-database':name})};
  async function request(op,body){
    const res=await fetch('/api/'+op,{method:'POST',headers,body:JSON.stringify({account,...body})});
    if(!res.ok)throw Error('Could not load '+op+' ('+res.status+')');
    return res.json();
  }
  const query=term.trim().toLowerCase();
  const [{records,links},recall]=await Promise.all([request('inspect',{}),query&&account==='codex-w11'?request('recall',{query}):{hits:[]}]);
  const hits=new Set(recall.hits.map(h=>JSON.stringify([h.id,h.turn])));
  const matched=records.filter(r=>JSON.stringify(r).toLowerCase().includes(query) ||
    (r.location==='turns' && hits.has(JSON.stringify([r.metadata.id,r.metadata.turn]))) ||
    r.metadata.citations?.some(c=>hits.has(JSON.stringify([c.chat,c.turn]))));
  if(!query)return matched;
  const projects=new Set(records.filter(r=>r.id.startsWith('chat:')).map(r=>r.metadata.project).filter(Boolean));
  if(records.some(r=>r.id.startsWith('doc:')))projects.add('Unassigned');
  const searches=[];
  for(const project of projects)searches.push({project,...await request('evidence/passages',{project,query})});
  const {rankBatch}=await import('/document-rank.mjs');
  const ranked=rankBatch(records,links,matched,searches);
  const byId=new Map(records.map(r=>[r.id,r]));
  const represented=new Set();
  for(const r of ranked){
    represented.add(r.id);
    r.support=r.support.map(id=>{represented.add(id);return byId.get(id)});
    r.citingRecords=r.citers.map(id=>({id,label:byId.get(id)?.label||id}));
  }
  return [...ranked,...matched.filter(r=>!represented.has(r.id))];
}
const find=document.createElement('form');
const label=el('label','Search imported knowledge '),input=el('input'),matches=el('div');
input.type='search';input.required=true;label.append(input);find.append(label,el('button','Search'));
explore.insertBefore(find,inspector);explore.insertBefore(matches,inspector);

const sort=el('select'),sortLabel=el('label','Order ');
for(const [id,label] of [['score','Relevance'],['citers','Most cited']])sort.add(new Option(label,id));
sortLabel.append(sort);const graphButton=el('button','Show result graph');graphButton.type='button';
find.append(sortLabel,graphButton);
let found=[],foundAccount='',graphMode=false,searchGeneration=0;
function resultGraph(rows){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const shape=(tag,attrs,text)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n);return n};
  svg.setAttribute('role','img');svg.setAttribute('aria-label','Search channel and incoming citation links to ranked documents');
  let y=20;
  for(const r of rows.filter(r=>r.votes)){
    const inputs=[...r.votes.map(v=>v.channel),...r.citingRecords.map(c=>'Cited by '+c.label)];
    const mid=y+Math.max(0,inputs.length-1)*11;
    for(const [i,label] of inputs.entries()){
      const pos=y+i*22;shape('text',{x:4,y:pos},label.slice(0,36));shape('line',{x1:250,y1:pos-4,x2:300,y2:mid-4,stroke:'#899b91'});
    }
    shape('circle',{cx:300,cy:mid-4,r:5+Math.min(8,r.citers.length),fill:'#287552'});
    shape('text',{x:320,y:mid},r.label.slice(0,48)+' · '+r.citers.length+' citing records');
    y+=Math.max(1,inputs.length)*22+15;
  }
  svg.setAttribute('width',850);svg.setAttribute('height',y);return svg;
}
function renderFound(){
  const rows=[...found];if(sort.value==='citers')rows.sort((a,b)=>(b.citers?.length||0)-(a.citers?.length||0)||(b.score||0)-(a.score||0));
  graphButton.textContent=graphMode?'Show result list':'Show result graph';
  matches.replaceChildren(el('p',rows.length+' results'));
  if(graphMode){matches.append(resultGraph(rows));return}
  for(const r of rows){
    const d=el('details');d.append(el('summary',r.label+' · '+r.location));
    const ref=originalFileRef(r);
    if(ref){
      const b=el('button','Open original file');b.onclick=()=>openOriginal(r.label,{account:foundAccount,...ref});d.append(b);
    }
    if(r.id.startsWith('chat:')){
      const b=el('button',r.metadata.archive?'Open original conversation':'Open conversation');b.onclick=()=>readChat({account:foundAccount,id:r.metadata.id,title:r.label},null,Boolean(r.metadata.archive));d.append(b);
    }
    if(r.votes){
      d.append(el('p',r.score.toFixed(2)+' relevance · '+r.citers.length+' citing records · '+(r.votes.map(v=>v.channel).join(', ')||'record match')));
      for(const v of r.votes){
        const b=el('button','Open '+v.channel+' passage');b.onclick=async()=>{try{const p=await api('evidence/passage',{account:foundAccount,project:v.project,passage:v.passage});b.replaceWith(el('blockquote',p.excerpt))}catch(e){b.textContent=e.message}};d.append(b);
      }
      for(const c of r.citingRecords)d.append(el('p','Cited by '+c.label));
    }
    for(const item of r.support||[r]){
      d.append(el('strong',item.label));
      for(const c of item.metadata.citations||[]){
        const a=el('a','Open source passage');a.href='#'+new URLSearchParams({account:foundAccount,chat:c.chat,turn:c.turn,start:c.start,end:c.end});
        d.append(el('blockquote',c.excerpt),a);
      }
      if(!item.metadata.citations)d.append(el('pre',JSON.stringify(item.metadata,null,2)));
    }
    matches.append(d);
  }
}
sort.onchange=renderFound;graphButton.onclick=()=>{graphMode=!graphMode;renderFound()};
find.onsubmit=async e=>{
  e.preventDefault();const generation=++searchGeneration,account=document.querySelector('#inspector-account').value;
  matches.textContent='Searching…';
  try{const rows=await reviewMatches(databaseSelection,account,input.value);if(generation!==searchGeneration)return;found=rows;foundAccount=account;renderFound()}
  catch(err){if(generation===searchGeneration)matches.textContent=err.message}
};

async function loadFolders(){
  const form=document.querySelector('#folder-settings'),controls=form.elements,status=document.querySelector('#folder-status'),list=document.querySelector('#folder-list');
  try{
    const {workers,folders}=await api('watched-folders');
    list.replaceChildren();form.hidden=!workers.length;
    status.textContent=workers.length?(folders.length?'':'No watched folders configured.'):'No capture workers are enrolled.';
    function fillAccounts(preferred){
      const accounts=workers.find(w=>w.device===controls.device.value)?.accounts||[];
      reviewChoices(controls.account,accounts.map(a=>[a,a]),preferred);
      if(preferred&&accounts.includes(preferred))controls.account.value=preferred;
    }
    reviewChoices(controls.device,workers.map(w=>[w.device,w.device]));fillAccounts();
    controls.device.onchange=()=>fillAccounts();
    const reset=()=>{form.reset();delete form.dataset.id;controls.cancel.hidden=true;fillAccounts()};
    controls.cancel.onclick=reset;
    for(const row of folders){
      const item=el('article'),toggle=el('button',row.enabled?'Turn off':'Turn on'),edit=el('button','Edit');
      const checked=row.checked?new Date(row.checked).toLocaleString():'Awaiting scan';
      item.append(el('span',[row.origin,row.folder].filter(Boolean).join(' · ')+' · '+row.kind+' · '+row.account+' on '+row.device),el('small',(row.enabled?'Enabled':'Off')+' · '+checked+(row.errors?' · '+(row.kind==='files' && row.upload_errors==null?'unclassified errors':'scan errors')+': '+row.errors:'')+(row.upload_errors?' · upload failures: '+row.upload_errors:'')),toggle,edit);
      toggle.onclick=async()=>{toggle.disabled=true;try{await api('watched-folders',{...row,enabled:!row.enabled});await loadFolders()}catch(e){status.textContent=e.message}finally{toggle.disabled=false}};
      edit.onclick=()=>{form.dataset.id=row.id;controls.device.value=row.device;fillAccounts(row.account);controls.kind.value=row.kind;controls.origin.value=row.origin;controls.folder.value=row.folder;controls.enabled.checked=row.enabled;controls.cancel.hidden=false;controls.folder.focus()};
      list.append(item);
    }
    form.onsubmit=async e=>{
      e.preventDefault();const save=form.querySelector('button');save.disabled=true;
      try{await api('watched-folders',{...Object.fromEntries(new FormData(form)),id:form.dataset.id,enabled:controls.enabled.checked});reset();await loadFolders()}
      catch(err){status.textContent=err.message}finally{save.disabled=false}
    };
  }catch(err){status.textContent=err.message}
}
