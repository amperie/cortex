(()=>{
  const tab=document.querySelector('#ingest'),form=tab.querySelector('#manual-ingest'),list=form.querySelector('#ingest-sources');
  const status=form.querySelector('output'),run=form.querySelector('#ingest-run'),name=form.elements.databaseName;
  const preset=document.querySelector('#ingest-preset');
  const agent=document.querySelector('#agent-settings'),fields=agent.elements,download=document.querySelector('#agent-download');
  const enrollment=document.querySelector('#agent-enrollment'),enrollForm=enrollment.querySelector('form');
  let profiles=[],statusRead=0;
  const live=document.querySelector('#agent-live-status');
  async function updateStatus(){
    const epoch=++statusRead,device=fields.device.value;
    if(!device)return;
    try{
      const s=await api('agent-settings?status='+encodeURIComponent(device));
      if(epoch!==statusRead||device!==fields.device.value)return;
      const phase={queued:'Queued',scanning:'Scanning',finished:'Finished',failed:'Failed',idle:'Idle'}[s?.phase]||'Idle';
      live.textContent=phase+' · Last successful sync: '+(s?.last_success?new Date(s.last_success).toLocaleString():'none reported');
    }catch{if(epoch===statusRead)live.textContent='Agent status unavailable'}
  }
  const naming=document.querySelector('#workspace-name'),accountPicker=naming.elements.account,display=naming.elements.displayName;
  let aliases={},accountOptions='';
  const labelFor=id=>Object.hasOwn(aliases,id)?aliases[id]:id;
  accountPicker.onchange=()=>{display.value=labelFor(accountPicker.value);naming.querySelector('output').textContent=''};
  naming.onsubmit=async event=>{
    event.preventDefault();
    try{
      const result=await api('manual-ingest',{action:'rename-workspace',account:accountPicker.value,displayName:display.value});
      aliases=result.workspaceNames;accountOptions='';await load();await window.refresh();
      naming.querySelector('output').textContent='Workspace name saved';
    }catch(error){naming.querySelector('output').textContent=error.message}
  };
  function selectAgent(){
    const profile=profiles.find(p=>p.settings.device===fields.device.value);
    if(!profile){download.removeAttribute('href');return}
    fields.account.replaceChildren(...profile.accounts.map(a=>new Option(labelFor(a),a)));
    for(const [key,value] of Object.entries(profile.settings)){
      if(fields[key].type==='checkbox')fields[key].checked=value;
      else fields[key].value=value;
    }
    live.textContent='Checking agent status…';void updateStatus();
    download.href='/api/agent-package?device='+encodeURIComponent(fields.device.value);
  }
  async function loadAgents(){
    try{
      const state=await api('agent-settings');
      profiles=state.agents;enrollment.hidden=!state.canEnroll;
      enrollForm.elements.account.replaceChildren(...[...new Set(profiles.flatMap(p=>p.accounts))].map(a=>new Option(a,a)));
      const preferred=fields.device.value||'w11';
      fields.device.replaceChildren(...profiles.map(p=>new Option(p.settings.device,p.settings.device)));
      if(profiles.some(p=>p.settings.device===preferred))fields.device.value=preferred;
      selectAgent();
    }catch(e){agent.querySelector('output').textContent=e.message}
  }
  fields.device.onchange=selectAgent;
  document.querySelector('#agent-upload-now').onclick=async()=>{
    const device=fields.device.value;
    if(!device)return;
    const status=agent.querySelector('output');
    try{
      await api('agent-settings',{action:'upload-now',device});
      void updateStatus();
      status.textContent='Scan requested for '+device+'. An online agent scans now. An offline agent scans when it reconnects.';
    }catch(e){status.textContent=e.message}
  };
  enrollForm.onsubmit=async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(enrollForm));
    try{
      await api('agent-settings',{action:'enroll',...data});await loadAgents();
      fields.device.value=data.device;selectAgent();enrollment.open=false;
    }catch(error){enrollForm.querySelector('output').textContent=error.message}
  };
  agent.oninput=event=>{
    if(event.target===fields.device)return;
    download.removeAttribute('href');
    agent.querySelector('output').textContent='Save settings to update the download.';
  };
  agent.onsubmit=async event=>{
    event.preventDefault();
    const profile=profiles.find(p=>p.settings.device===fields.device.value);
    if(!profile)return;
    const data={...Object.fromEntries(new FormData(agent)),revision:profile.revision,pollSeconds:Number(fields.pollSeconds.value)};
    for(const box of agent.querySelectorAll('[type=checkbox]'))data[box.name]=box.checked;
    try{
      const {revision}=await api('agent-settings',data);
      const {revision:previous,...settings}=data;
      Object.assign(profile,{revision,settings});
      selectAgent();
      agent.querySelector('output').textContent='Saved settings for '+data.device;
    }catch(e){agent.querySelector('output').textContent=e.message}
  };
  const defaults=()=>'ingest_'+new Date().toISOString().replace(/[-:]/g,'').replace('T','_').slice(0,15)+'_'+Math.random().toString(36).slice(2,8);
  name.value=defaults();
  let signature, busy=false,poll,requesting=false,generation=0;
  const checkedSources=()=>list.querySelectorAll('input.source:checked');
  const ordinary=()=>Array.from(checkedSources(),c=>{
    const row=c.closest('.source-row'), chats=row.querySelector('details');
    return {id:c.value,...(c.dataset.optIn==='true'&&{enableOnce:true}),filter:row.querySelector('input[data-filter]')?.value||'',
      ...(chats&&{chatIds:Array.from(chats.querySelectorAll('input:checked'),b=>b.value)})};
  });
  const panel=document.querySelector('#ingest-drive'),picker=document.querySelector('#drive-picker'),summary=document.querySelector('#drive-selection');
  let drive, current='', folders=[], selected=new Set(), browseVersion=0;
  const values=()=>[...ordinary(),...(drive && !drive.unavailable && selected.size?[{id:drive.id,folders:[...selected]}]:[])];
  const under=(path,parent)=>path===parent || path.startsWith(parent+'/');
  function draw(){
    picker.replaceChildren();
    const button=(label,click)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=click;return b};
    if(current)picker.append(button('Up one folder',()=>browse(current.split('/').slice(0,-1).join('/'))));
    picker.append(document.createTextNode(' My Drive'+(current?' / '+current:'')));
    for(const path of folders){
      const row=document.createElement('div'),box=document.createElement('input'),label=document.createElement('label');
      box.type='checkbox';box.checked=[...selected].some(p=>under(path,p));box.disabled=box.checked&&!selected.has(path);
      box.onchange=()=>{
        if(box.checked){for(const p of selected)if(under(p,path))selected.delete(p);selected.add(path)}
        else selected.delete(path);
        preset.value='custom';draw();update();
      };
      label.append(box,' '+path.split('/').pop());row.append(label,' ',button('Open folder',()=>browse(path)));picker.append(row);
    }
    summary.textContent=selected.size?'Selected: '+[...selected].join(' · '):'No Drive folders selected';
  }
  async function browse(folder){
    const version=++browseVersion;
    try{
      const result=await api('manual-ingest',{action:'browse-drive',folder});
      if(version!==browseVersion)return;
      current=folder;folders=result.folders;
      draw();update();
    }catch(e){if(version===browseVersion){picker.textContent=e.message;summary.textContent='';update()}}
  }
  function update(){
    const live=form.elements.destination.value==='live';
    name.disabled=live;document.querySelector('#ingest-name-label').hidden=live;
    const choices=values(),preview=document.querySelector('#ingest-preview');
    const labels=Array.from(checkedSources(),(c,i)=>c.dataset.label+(choices[i].chatIds?' · '+choices[i].chatIds.length+' chats':choices[i].filter?' · matching “'+choices[i].filter+'”':c.dataset.count?' · '+c.dataset.count+' items':' · all records'));
    if(live)for(const [i,source] of Array.from(checkedSources()).entries()){
      const boxes=Array.from(source.closest('.source-row').querySelectorAll('details input[type=checkbox]:checked'));
      if(!boxes.length)continue;
      const skips=boxes.filter(box=>box.dataset.skip);
      labels[i]=source.dataset.label+' · '+(boxes.length-skips.length)+' to import · '+skips.length+' to skip';
      for(const box of skips)labels[i]+='\n  '+box.dataset.title+' ('+box.value+') · '+box.dataset.skip;
    }
    if(selected.size&&!drive?.unavailable)labels.push('My Drive · '+[...selected].join(', '));
    preview.textContent=labels.length?labels.join('\n'):'Choose a source to see what will be imported.';
    run.disabled=busy||requesting||!choices.length||choices.some(c=>c.chatIds&&!c.chatIds.length);
    document.querySelector('#ingest-check').disabled=run.disabled;
    run.textContent=live?'Run ingest into live database':'Run ingest';
  }
  function render(sources){
    const key=JSON.stringify([sources,aliases]);if(key===signature)return;
    const prior=new Map(Array.from(list.querySelectorAll('.source'),c=>[c.value,{checked:c.checked,filter:c.closest('.source-row').querySelector('[data-filter]')?.value,
      chats:new Set(Array.from(c.closest('.source-row').querySelectorAll('details input:checked'),b=>b.value))}]));
    const groups=new Map(Array.from(list.querySelectorAll('details[data-group]'),d=>[d.dataset.group,{open:d.open,query:d.querySelector('input').value}]));
    list.replaceChildren();signature=key;
    const offline=document.createElement('details'),caption=document.createElement('summary');
    const inlineStatus=s=>s.label==='Local Codex chats'||s.kind==='mlflow-experiment';
    caption.textContent='Unavailable sources ('+sources.filter(s=>s.unavailable&&s.kind!=='w11-drive'&&!inlineStatus(s)).length+')';offline.append(caption);
    const next=sources.find(s=>s.kind==='w11-drive');
    if(next)panel.querySelector('legend').textContent=next.label;
    if(!drive || next?.id!==drive.id || next?.unavailable!==drive.unavailable){
      ++browseVersion;selected.clear();drive=next;panel.hidden=!drive;
      if(drive?.unavailable){picker.textContent=drive.unavailable;summary.textContent=''}
      else if(drive)void browse('');
    }
    const sections=new Map();
    const group=s=>s.kind==='github-repo'?'GitHub repositories':s.kind.startsWith('mlflow-')?'MLflow experiments':s.kind==='mongo-states'?'MongoDB collections':
      s.chats||/codex|export/.test(s.kind)?'Conversations':s.kind.startsWith('saved-')?'Cortex archive':
      s.kind.includes('drive')?'Google Drive':'Worker folders';
    for(const s of sources){
      if(s.kind==='w11-drive')continue;
      const row=document.createElement('div'),label=document.createElement('label'),c=document.createElement('input');
      row.className='source-row';c.className='source';c.dataset.label=s.label;c.dataset.count=s.count??'';
      c.dataset.optIn=String(s.optIn===true);c.type='checkbox';c.value=s.id;c.disabled=!!s.unavailable;c.checked=!c.disabled && (prior.get(s.id)?.checked??(!s.optIn && preset.value==='all'));
      const meaning={'codex-local':'Codex conversations','chatgpt-export':'ChatGPT export','claude-export':'Claude export','mounted-drive':'Frozen Drive snapshot','folder-markdown':'Markdown folder','mlflow-runs':'Experiment runs','mlflow-metrics':'Metric history','mongo-states':'Published research states','saved-website':'Saved web pages','saved-pdf':'Saved PDFs','drive-api':'Connected Drive folder'};
      const type=s.kind==='worker-codex'?'Windows agent conversations':meaning[s.kind]||s.kind;
      label.append(c,' '+s.label+(['github-repo','mlflow-experiment','mongo-states'].includes(s.kind)?'':' · '+type)+(s.count!=null?' · '+s.count+(s.chats?' chats':' items'):''));row.append(label);
      if(s.chats?.length){
        const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Choose conversations';details.append(summary);
        const search=document.createElement('input');search.type='search';search.placeholder='Find a conversation';
        search.setAttribute('aria-label','Find a conversation in '+s.label);details.append(search);
        const boxes=[],projects=new Map();
        const library=s.chats.some(chat=>chat.archived!==undefined);
        const groupKey=chat=>chat.projectless||chat.project==='Unassigned'?'':chat.project;
        for(const chat of library?[...s.chats].sort((a,b)=>groupKey(a).localeCompare(groupKey(b))||a.title.localeCompare(b.title)):s.chats){
          let parent=details;
          if(library){
            const key=groupKey(chat);
            if(!projects.has(key)){
              const project=document.createElement('details'),heading=document.createElement('summary');
              heading.textContent=key||'Untitled';project.append(heading);details.append(project);projects.set(key,project);
              for(const [label,value] of [['Select all',true],['Clear selection',false]]){
                const button=document.createElement('button');button.type='button';button.textContent=label;
                button.onclick=()=>{
                  for(const box of project.querySelectorAll('input[type=checkbox]'))box.checked=value;
                  c.checked=boxes.some(b=>b.checked);preset.value='custom';update();
                };
                project.append(button);
              }
            }
            parent=projects.get(key);
          }
          const item=document.createElement('label'),box=document.createElement('input');
          box.dataset.title=chat.title||chat.id;box.dataset.skip=Object.hasOwn(s.liveSkips||{},chat.id)?s.liveSkips[chat.id]:'';
          box.type='checkbox';box.value=chat.id;box.checked=prior.has(s.id)?prior.get(s.id).chats.has(chat.id):c.checked;
          box.oninput=()=>{c.checked=boxes.some(b=>b.checked)};
          item.append(box,' '+chat.title+(chat.turns!=null?' · '+chat.turns+' messages':'')+(chat.archived?' · Archived':''));parent.append(item);boxes.push(box);
        }
        search.oninput=()=>{
          const q=search.value.trim().toLowerCase();
          for(const box of boxes){
            const item=box.parentElement,project=library?item.parentElement.firstChild.textContent:'';
            item.hidden=!(project+' '+item.textContent).toLowerCase().includes(q);
          }
          for(const project of projects.values()){
            project.hidden=!project.querySelector('label:not([hidden])');
            if(q&&!project.hidden)project.open=true;
          }
        };
        c.oninput=()=>boxes.forEach(b=>{b.checked=c.checked});row.append(details);
      }else if(s.filter&&!c.disabled){
        const f=document.createElement('input');f.type='search';f.placeholder=s.filter+' (all)';f.maxLength=512;
        f.dataset.filter='';f.setAttribute('aria-label',s.filter+' for '+s.label);f.value=prior.get(s.id)?.filter||'';row.append(' ',f);
      }
      if(s.detail||s.account){const detail=document.createElement('small');detail.textContent=(s.detail||'Account '+s.account).replace('Account '+s.account,'Workspace '+labelFor(s.account));row.append(detail)}
      if(s.unavailable)row.append(' · '+s.unavailable);
      if(s.unavailable&&!inlineStatus(s)){offline.append(row);continue}
      const name=group(s);
      if(!sections.has(name)){
        const collapsible=name==='MLflow experiments'||name==='GitHub repositories';
        const section=document.createElement(collapsible?'details':'section'),heading=document.createElement(collapsible?'summary':'h3');
        heading.textContent=name;section.append(heading);list.append(section);sections.set(name,section);
        if(collapsible){
          section.dataset.group=name;section.open=groups.get(name)?.open??false;
          const search=document.createElement('input');search.type='search';search.placeholder=name==='GitHub repositories'?'Find a GitHub repository':'Find an MLflow experiment';
          search.setAttribute('aria-label',search.placeholder);
          search.value=groups.get(name)?.query??'';
          search.oninput=()=>{for(const item of section.querySelectorAll('.source-row'))item.hidden=!item.textContent.toLowerCase().includes(search.value.trim().toLowerCase())};
          section.append(search);
        }
      }
      sections.get(name).append(row);
    }
    for(const section of sections.values()){
      const search=section.querySelector(':scope > input[type=search]');
      if(search?.value)search.oninput();
    }
    if(offline.children.length>1)list.append(offline);
  }
  const report=document.querySelector('#ingest-outcomes'),retry=document.querySelector('#retry-ingest-index');
  let receipt='',rendered='';
  const retryItems=document.querySelector('#retry-ingest-items');
  for(const [button,action] of [[retry,'retry-index'],[retryItems,'retry-items']])button.onclick=async()=>{
    button.disabled=true;
    try{await api('manual-ingest',{action,id:receipt});await load()}
    catch(e){status.textContent=e.message}
    finally{button.disabled=false}
  };
  const savedDb=document.querySelector('#resume-chat-db'),resumeChats=document.querySelector('#resume-chats'),savedStatus=document.querySelector('#saved-chat-progress');
  let watching=false,checking=0,nextProgress=0;
  async function checkProgress(){
    const name=savedDb.value,version=++checking;
    resumeChats.disabled=true;
    if(!name){savedStatus.textContent='';return}
    try{
      const p=await api('manual-ingest',{action:'chat-progress',name});
      if(version!==checking||name!==savedDb.value)return;
      watching=p.status==='loading'||busy;
      const lines=[p.completed+' of '+p.total+' chats finished · '+p.remaining+' unfinished'];
      if(p.status==='loading'){
        lines.push(p.attemptCompleted+' completed during this attempt');
        if(p.waitingForAgent)lines.push(!p.lastActivity?'Waiting for workstation activity':Date.now()-Date.parse(p.lastActivity)<120000?'Receiving workstation updates':'Waiting for the next workstation update');
        if(p.lastActivity)lines.push('Last confirmed activity: '+new Date(p.lastActivity).toLocaleTimeString());
        if(p.waitingForAgent){
          if(p.etaSeconds==null)lines.push('Upload ETA pending a recent, sustained completion rate');
          else{
            const minutes=Math.max(1,Math.ceil(p.etaSeconds/60));
            lines.push('Estimated upload time: '+(minutes>=60?Math.floor(minutes/60)+' h ':'')+(minutes%60)+' min');
          }
        }
      }
      savedStatus.textContent=lines.join('\n');
      resumeChats.disabled=busy||p.status!=='ready'||!p.remaining;
    }catch(e){if(version===checking)savedStatus.textContent=e.message}
  }
  savedDb.onchange=()=>{++checking;watching=false;nextProgress=0;resumeChats.disabled=true;savedStatus.textContent='';if(!tab.hidden && savedDb.value)void checkProgress()};
  document.querySelector('#check-chat-progress').onclick=()=>{watching=true;nextProgress=Date.now()+5000;void checkProgress()};
  resumeChats.onclick=async()=>{
    resumeChats.disabled=true;
    try{await api('manual-ingest',{action:'resume-chats',name:savedDb.value});busy=true;watching=true;nextProgress=0;await load()}
    catch(e){savedStatus.textContent=e.message}
  };
  function showOutcomes(state){
    retryItems.hidden=state.pending||!state.canRetryItems;
    receipt=state.id;retry.hidden=state.pending||state.phase!=='Indexing incomplete';
    const rows=state.queued?[]:(state.outcomes||[]),key=JSON.stringify(rows);
    if(key===rendered)return;
    rendered=key;report.replaceChildren();
    for(const group of ['imported','unchanged','skipped','deferred','failed']){
      const items=rows.filter(r=>r.state===group);
      if(!items.length && !(group==='imported' && rows.some(r=>r.state==='unchanged')))continue;
      const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ul');
      summary.textContent=group[0].toUpperCase()+group.slice(1)+' ('+items.length+')';
      const shared=items.length>1 && items[0].reason && items.every(r=>r.source===items[0].source && r.reason===items[0].reason);
      if(shared)summary.append(' · '+items[0].source+' · '+items[0].reason);
      for(const r of items){const li=document.createElement('li');li.textContent=shared?r.item:[r.source,r.item,r.reason].filter(Boolean).join(' · ');list.append(li)}
      details.append(summary,list);report.append(details);
    }
  }
  async function load(){
    if(tab.hidden)return;
    const version=++generation;
    try{
      const state=await api('manual-ingest');
      if(version!==generation)return;
      aliases=state.workspaceNames||{};
      const ids=[...new Set([...(state.accounts||[]),...state.sources.map(s=>s.account).filter(Boolean)])].sort();
      const key=JSON.stringify([ids,aliases]);
      if(key!==accountOptions){
        const previous=accountPicker.value;accountOptions=key;
        accountPicker.replaceChildren(...ids.map(id=>new Option(labelFor(id)===id?id:labelFor(id)+' ('+id+')',id)));
        accountPicker.value=ids.includes(previous)?previous:ids.includes('codex-w11')?'codex-w11':ids[0]||'';
        accountPicker.onchange();
      }
      window.updateAutomatedIngest?.(state,ids,aliases);
      render(state.sources);busy=state.pending;showOutcomes(state);
      if(busy)resumeChats.disabled=true;
      if(watching && Date.now()>=nextProgress){nextProgress=Date.now()+5000;void checkProgress()}
      status.textContent=(state.queued?['Queued']:[...new Set([state.phase,state.database,state.detail])]).filter(Boolean).join(' · ') ||
        (state.sources.length?'Ready':'Waiting for source inventory');
    }catch(error){if(version===generation)status.textContent=error.message}
    update();
  }
  document.querySelector('#auto-ingest')?.addEventListener('schedule-saved',()=>void load());
  async function refresh(){
    try{await api('manual-ingest',{action:'refresh'});await load()}catch(error){status.textContent=error.message}
  }
  tab.addEventListener('ingest-open',()=>{
    if(savedDb.value)void checkProgress();
    void loadAgents();
    clearInterval(poll);void refresh();
    poll=setInterval(()=>{if(tab.hidden)clearInterval(poll);else {void load();void updateStatus()}},3000);
  });
  preset.onchange=()=>{
    selected.clear();if(drive&&!drive.unavailable)draw();
    for(const c of list.querySelectorAll('.source')){
      c.checked=!c.disabled && c.dataset.optIn!=='true' && preset.value==='all';
      c.oninput?.();
    }
    for(const f of list.querySelectorAll('input[type=search]')){f.value='';f.oninput?.()}
    update();
  };
  list.addEventListener('input',e=>{if(!e.target.closest('details')||e.target.type==='checkbox')preset.value='custom'});
  form.addEventListener('input',update);document.querySelector('#ingest-refresh').onclick=()=>{if(drive&&!drive.unavailable)void browse(current);void refresh()};
  form.onsubmit=async event=>{
    event.preventDefault();if(busy||requesting)return;
    requesting=true;update();
    try{
      const destination=form.elements.destination.value;
      const verifyOnly=event.submitter?.id==='ingest-check';
      const job=await api('manual-ingest',{destination,name:destination==='new'?name.value:'',sources:values(),verifyOnly});
      ++generation;busy=true;status.textContent=job.phase;
      if(destination==='new'&&!verifyOnly)name.value=defaults();
    }catch(error){status.textContent=error.message}
    finally{requesting=false;update()}
  };
})();
