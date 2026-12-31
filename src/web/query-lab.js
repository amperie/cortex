import {methods,requestBody} from './query-methods.mjs';
const root=document.querySelector('#queries'),tabs=root.querySelector('[role=tablist]'),panels=root.querySelector('.method-panels');
const account=root.querySelector('[name=account]'),project=root.querySelector('[name=project]');
const views=new Map();
function node(tag,text){
  const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;
}
function scope(){return [databaseSelection,account.value.trim(),project.value.trim()].join('\n')}
const explanations={
  connections:'Look for transferable ideas in earlier work. Start from a decision or a cited passage or record.',
  guidance:'Describe the project and decision. Choose standards for applicable guidance, experiment for a suggested next experiment, or investigate to examine a question against the available evidence.',
  search:'Use a question to retrieve relevant stored evidence directly.',
  investigate:'Ask Cortex to investigate a question across sources. Include constraints or unknowns to focus the investigation.',
  auto:'Let Cortex interpret the question and choose how to handle it.',
  configured:'Run the question using the query mode configured for this installation.',
  passages:'Combine keyword and meaning-based retrieval when both terminology and context matter.',
  'full-text':'Match indexed words in passages. Use this for distinctive names, phrases, or technical terms.',
  vectors:'Find passages with similar meaning, even when the source uses different words.',
  'recall-passages':'Use Hindsight recall to find matching source passages.',
  discover_sources:'Find related sources across all visible work, including unassigned material.',
  search_graph:'Enter two entities to look for evidence linking them.',
  compare_records:'Compare the same metric across two source versions. Specify the second project for a cross-project comparison.',
  inspect_coverage:'Inspect what evidence is available in the project before interpreting a missing result.',
  search_arxiv:'Send the search terms to arXiv to find public papers.',
  timeline:'Browse source events in time order. Dates marked first seen indicate when Cortex observed the source. Use the page cursor to continue.',
  records:'Find versioned runs, metrics, or states. Filter by kind, status, or time.',
  recall:'Query the Hindsight memory store directly for relevant memories.',
  topics:'List topics, inspect saved topics, describe a topic by ID, or view topic settings.',
  graph:'Browse entities and relationships across the selected account.',
  inspect:'Inspect the account’s stored records and the links between them.',
  select:'Freeze a set of evidence using filters or explicit IDs. Its selection ID fills the steps below.',
  members:'List or search the evidence inside the frozen selection.',
  ask:'Queue a question about this selection. Use Check result to open its answer when ready.',
  summary:'Queue a summary of this selection. Use Check result to follow the summary job.',
  result:'Read the status and answer for a queued question or summary using its selection and job IDs.',
  passage:'Read the source text identified by a passage ID.',
  record:'Inspect a particular structured source version, optionally at a cutoff or point in time.',
  'cited-passage':'Follow a guidance citation to the passage in its source project.',
  'cited-record':'Follow a guidance citation to the structured record in its source project.',
  conversation:'Read a stored chat by ID. Select the original option to request the original conversation.',
  document:'Read a specific page of an ingested document by document ID and page number.',
  original:'Download the original file using a document ID or an attachment key.'
};
const groups=[
  ['Get guidance','guidance'],
  ['Ask a question','search connections investigate auto configured'],
  ['Find passages','passages full-text vectors recall-passages'],
  ['Investigation actions','discover_sources search_graph compare_records inspect_coverage search_arxiv'],
  ['Browse knowledge','timeline records recall topics graph inspect'],
  ['Evidence selection','select members ask summary result'],
  ['Open a source','passage record cited-passage cited-record conversation document original']
].map(([label,list])=>{
  const ids=list.split(' '),tab=node('a',label),panel=node('section'),picker=node('select');
  const group={ids,tab,panel,picker,current:ids[0],workflow:ids[0]==='select'};
  tab.href='#queries/'+ids[0];tab.id='query-tab-'+ids[0];tab.setAttribute('role','tab');
  panel.id='query-group-'+ids[0];panel.setAttribute('role','tabpanel');
  tab.setAttribute('aria-controls',panel.id);panel.setAttribute('aria-labelledby',tab.id);
  tab.onclick=e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    e.preventDefault();open(group.current,true);
  };
  if(ids.length>1&&!group.workflow){
    const label=node('label',ids[0]==='passages'?'Search strategy':'Operation');
    label.append(picker);panel.append(label);picker.onchange=()=>open(picker.value);
  }
  tabs.append(tab);panels.append(panel);return group;
});
function open(id,focus=false){
  if(!views.has(id))id='guidance';
  const active=views.get(id).group;
  active.current=id;active.picker.value=id;active.tab.href='#queries/'+id;
  for(const group of groups){
    const selected=group===active;
    group.panel.hidden=!selected;group.tab.tabIndex=selected?0:-1;
    group.tab.setAttribute('aria-selected',String(selected));
  }
  for(const key of active.ids)views.get(key).panel.hidden=!active.workflow&&key!==id;
  project.disabled=views.get(id).method.accountOnly===true;
  if(focus)active.tab.focus();
  if(!root.hidden)history.replaceState(null,'','#queries/'+id);
}
function control(f){
  let input;
  if(f.choices){
    input=node('select');
    for(const value of f.choices)input.add(new Option(value||'Default',value));
  }else if(['long','lines','json'].includes(f.type)){
    input=node('textarea');input.rows=f.type==='long'?3:2;
  }else{
    input=node('input');input.type=f.type==='check'?'checkbox':f.type==='number'?'number':'text';
    if(f.min!=null)input.min=f.min;if(f.max!=null)input.max=f.max;
  }
  if(f.value)input.value=f.value;
  input.name=f.key;input.required=!!f.required;
  return input;
}
function shortcut(container,label,id,values,sentScope){
  const button=node('button',label);button.type='button';
  button.onclick=()=>{
    if(scope()!==sentScope){container.textContent='The scope changed. Run the query again in the current scope.';return}
    const dest=views.get(id);
    for(const [k,v] of Object.entries(values))dest.form.elements.namedItem(k).value=v;
    open(id);dest.form.querySelector('input,textarea,select,button')?.focus();
  };
  container.append(button);
}
for(const m of methods){
  const group=groups.find(g=>g.ids.includes(m.id));
  const panel=node('section'),form=node('form'),status=node('p'),links=node('div');
  panel.id='method-'+m.id;group.picker.add(new Option(m.label,m.id));
  panel.append(node('h3',m.label),node('p',explanations[m.id]),node('code',m.tool+' · POST /api/'+m.path));
  for(const f of m.fields){
    const label=node('label',f.label);label.append(control(f));form.append(label);
  }
  let assessment,assessmentPanel;
  if(['search','passages','full-text','vectors','recall-passages','records'].includes(m.id)){
    const label=node('label','Assess results'),toggle=node('input'),output=node('section');
    toggle.type='checkbox';output.hidden=true;output.setAttribute('aria-live','polite');
    label.prepend(toggle);form.append(label);
    assessment=resultAssessment(output,toggle);
    assessmentPanel=output;
    account.addEventListener('change',assessment.clear);project.addEventListener('change',assessment.clear);
  }
  const submit=node('button',m.id==='select'?'Freeze selection':'Run query');submit.type='submit';form.append(submit);
  status.setAttribute('role','status');
  const details=node('details'),request=node('pre'),response=node('pre');
  details.append(node('summary','Request body'),request);
  panel.append(form,status);if(assessmentPanel)panel.append(assessmentPanel);panel.append(links,details,response);group.panel.append(panel);
  views.set(m.id,{group,panel,form,method:m});
  form.oninput=e=>{
    const key=e.target.name;
    if(group.ids[0]==='passages'||(group.ids[0]==='search'&&key==='task')||(group.workflow&&key==='selection')){
      for(const id of group.ids){
        const peer=views.get(id).form.elements.namedItem(key);
        if(!peer||peer===e.target)continue;
        if(peer.type==='checkbox')peer.checked=e.target.checked;
        else peer.value=e.target.value;
      }
    }
  };
  let blobUrl;
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!account.reportValidity()||(!m.accountOnly&&!project.reportValidity()))return;
    assessment?.clear();submit.disabled=true;links.replaceChildren();response.textContent='';request.textContent='';status.textContent='Running…';
    if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null}
    try{
      const values=Object.fromEntries(new FormData(form)),body=requestBody(m,account.value.trim(),project.value.trim(),values);
      const sentScope=scope(),database=databaseSelection||'live';
      request.textContent=JSON.stringify(body,null,2);
      const res=await fetch('/api/'+m.path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      status.textContent='HTTP '+res.status+' · '+database;
      if(res.ok&&m.id==='original'){
        const blob=await res.blob(),a=node('a','Download original ('+blob.size+' bytes)');blobUrl=URL.createObjectURL(blob);
        a.href=blobUrl;a.download=body.documentId||'attachment-'+body.fileKey;links.append(a);return;
      }
      const raw=await res.text();let data;
      try{data=JSON.parse(raw)}catch{response.textContent=raw;return}
      response.textContent=JSON.stringify(data,null,2);
      if(!res.ok||!data)return;
      if(assessment&&sentScope===scope())assessment.show(body.account,body.project,body.task||body.query,data.hits||[],data.cutoff,
        (id,isPassage,source)=>{
          if(scope()!==sentScope)return;
          const dest=views.get(isPassage?'cited-passage':'cited-record');
          dest.form.elements.source_project.value=source;
          dest.form.elements.namedItem(isPassage?'passage':'version').value=id;
          open(dest.method.id);dest.form.requestSubmit();
        });
      if(m.id==='timeline'){
        if(data.projectCoverage){
          for(const {project,sources} of data.projectCoverage)if(sources.length)links.append(node('p',project+' date coverage · '+sources.map(s=>s.source+' / '+s.time_basis.replaceAll('_',' ')+': '+s.events).join(' · ')));
        }
        if(!data.hits?.length)links.append(node('p','No events in this scope and date range.'));
        else{
          const list=node('ol');
          for(const hit of data.hits){
            const item=node('li'),date=node('time');
            date.dateTime=hit.event_time;
            date.textContent=hit.event_time.slice(0,hit.time_precision==='year'?4:hit.time_precision==='month'?7:hit.time_precision==='day'?10:19)+(hit.time_precision==='instant'?' UTC':'');
            item.append(date,' · '+hit.time_basis.replaceAll('_',' ')+' · '+hit.project+' · '+hit.record,node('p',hit.excerpt));
            shortcut(item,'Open source',hit.version?'cited-record':'passage',{source_project:hit.project,...(hit.version?{version:hit.version}:{passage:hit.passage})},sentScope);
            list.append(item);
          }
          links.append(list);
        }
      }
      const refs=data.hits||data.coverage?.passages||(data.record?.version?[data.record]:[]);
      if(m.id!=='timeline'&&refs.some(r=>r.event_time)){
        const list=node('ul');
        for(const r of refs.slice(0,10))if(r.event_time)list.append(node('li',(r.title||r.record||r.native_id||r.id)+' · '+r.event_time.slice(0,r.time_precision==='year'?4:r.time_precision==='month'?7:r.time_precision==='day'?10:19)+' · '+r.time_basis.replaceAll('_',' ')));
        links.append(list);
      }
      for(const ref of refs.slice(0,5)){
        const sourceId=ref.version||ref.passage||(data.coverage?.passages?ref.id:null);
        if(sourceId)shortcut(links,'Find connections for '+(ref.record||ref.native_id||sourceId),'connections',{source_id:sourceId,source_type:ref.version?'version':'passage',source_project:ref.project||body.project||'Unassigned'},sentScope);
      }
      if(m.id==='select'&&data.selection&&scope()===sentScope){
        for(const id of ['members','ask','summary','result'])views.get(id).form.elements.namedItem('selection').value=data.selection;
        views.get('result').form.elements.namedItem('id').value='';
      }
      if(m.id==='select'&&data.selection)for(const id of ['members','ask','summary','timeline'])shortcut(links,views.get(id).method.label,id,{selection:data.selection},sentScope);
      if(['ask','summary'].includes(m.id)&&data.id)shortcut(links,'Check result','result',{selection:body.selection,id:data.id},sentScope);
      if(data.next&&form.elements.namedItem('cursor'))shortcut(links,'Use next page cursor',m.id,{cursor:data.next,...(m.id==='records'&&data.cutoff?{cutoff:data.cutoff}:{})},sentScope);
    }catch(err){status.textContent=err.message}finally{submit.disabled=false}
  };
}
tabs.onkeydown=e=>{
  const keys=['ArrowDown','ArrowRight','ArrowUp','ArrowLeft','Home','End'];
  if(!keys.includes(e.key))return;
  const items=groups,i=items.findIndex(v=>v.tab===e.target);if(i<0)return;e.preventDefault();
  const next=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(keys.indexOf(e.key)<2?1:-1)+items.length)%items.length;
  open(items[next].current,true);
};
function sync(){open(location.hash.startsWith('#queries/')?location.hash.slice(9):'guidance')}
root.addEventListener('query-view',sync);sync();
document.querySelector('[data-view=queries]').addEventListener('click',sync);
