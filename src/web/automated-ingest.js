(()=>{
  const form=document.querySelector('#auto-ingest'),f=form.elements,out=form.querySelector('output'),list=form.querySelector('.auto-sources');
  const names={'worker-codex':'Workstation chat libraries','codex-local':'Local Codex chats','chatgpt-export':'ChatGPT exports','claude-export':'Claude exports','github-repo':'GitHub repositories','mlflow-experiment':'MLflow experiments','mongo-states':'MongoDB collections','drive-api':'Connected Google Drive folders','w11-drive':'Mounted Drive','watched-files':'Watched file folders','watched-markdown':'Watched Markdown folders','watched-chatgpt-export':'Watched ChatGPT folders','watched-claude-export':'Watched Claude folders','saved-pdf':'Saved PDFs','saved-website':'Saved websites','folder-markdown':'Watched Markdown folders'};
  const drafts=new Map();
  let workspace,state,inventory=[],dirty=false,signature='',saving=false,revision=0,groups,choices;
  const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
  const button=(text,click)=>Object.assign(el('button',text),{type:'button',onclick:click});
  function checkbox(parent,text,value,change){
    const box=Object.assign(el('input'),{type:'checkbox',checked:value}),label=el('label');
    label.append(box,' '+text);parent.append(label);
    box.onchange=()=>{change(box.checked);mark()};
    return box;
  }
  function mark(){dirty=true;out.textContent='Unsaved changes'}
  function active(){return state.schedules?.find(s=>s.account===f.workspace.value)}
  function status(){
    const s=active();
    form.querySelector('.auto-status').textContent=s?[(s.enabled?'Scheduled':'Paused'),s.next_run&&'Next run '+new Date(s.next_run).toLocaleString(),s.last_run&&'Last run '+new Date(s.last_run).toLocaleString(),s.status].filter(Boolean).join(' · '):'No schedule saved for this workspace.';
  }
  function load(){
    const s=active(),v=s?.selection||{};
    workspace=f.workspace.value;revision=Number(s?.revision||0);groups=new Set(v.groups||[]);choices=new Map((v.sources||[]).map(item=>[item.id,structuredClone(item)]));
    f.enabled.checked=s?.enabled??true;f.minutes.value=s?.minutes||60;f.allChats.checked=!!v.allChats;
    dirty=false;out.textContent='';
    const draft=drafts.get(workspace);
    if(draft){
      revision=draft.revision;groups=draft.groups;choices=draft.choices;
      f.enabled.checked=draft.enabled;f.allChats.checked=draft.allChats;f.minutes.value=draft.minutes;mark();
    }
    draw();status();
  }
  function draw(){
    const open=new Set([...list.querySelectorAll('details[open]')].map(d=>d.dataset.kind));
    list.replaceChildren();
    const sources=inventory.filter(s=>s.account===f.workspace.value),byKind=Map.groupBy(sources,s=>s.kind);
    for(const [kind,items] of byKind){
      const section=el('details'),caption=el('summary'),title=names[kind]||kind;
      section.dataset.kind=kind;section.open=open.has(kind);
      const covered=s=>f.allChats.checked&&(Array.isArray(s.chats)||['watched-claude-export','watched-chatgpt-export'].includes(s.kind));
      const count=items.filter(s=>covered(s)||groups.has(kind)||choices.has(s.id)).length;
      caption.textContent=title+' · '+count+' of '+items.length+' selected';section.append(caption);list.append(section);
      const all=checkbox(section,'All current and future '+title.toLowerCase(),groups.has(kind)||items.every(covered),value=>{
        if(value)groups.add(kind);else groups.delete(kind);
        for(const s of items)choices.delete(s.id);
        draw();
      });
      all.disabled=items.every(covered);
      for(const s of items){
        const row=el('div');row.style.margin='0.3em 1.5em';section.append(row);
        const item=choices.get(s.id),automatic=covered(s)||groups.has(kind);
        const box=checkbox(row,s.label,automatic||!!item,value=>{if(value)choices.set(s.id,{id:s.id});else choices.delete(s.id);draw()});
        box.disabled=automatic||(!item&&!!s.unavailable);
        if(s.unavailable)row.append(el('small',' · '+s.unavailable));
        if(s.pending)row.append(el('small',' · Waiting for workstation'));
        else if(s.checked)row.append(el('small',' · Last scan '+new Date(s.checked).toLocaleString()+(s.errors?' · Scan errors: '+s.errors:'')+(s.uploadErrors?' · Upload failures: '+s.uploadErrors:'')));
        if(!item||automatic)continue;
        if(s.chats?.length){
          const mode=el('select');mode.setAttribute('aria-label','Chats from '+s.label);
          mode.add(new Option('All current and future chats','all'));mode.add(new Option('Choose chats…','some'));mode.value=item.chatIds?'some':'all';row.append(' ',mode);
          mode.onchange=()=>{if(mode.value==='all')delete item.chatIds;else item.chatIds=[];mark();draw()};
          if(item.chatIds){
            const filter=el('input');filter.type='search';filter.placeholder='Find a chat';row.append(filter);
            const entries=el('div');entries.className='auto-chat-list';row.append(entries);
            for(const chat of s.chats){
              const line=el('div');entries.append(line);
              checkbox(line,(chat.title||chat.id)+' · '+(chat.project||'Unassigned'),item.chatIds.includes(chat.id),v=>{item.chatIds=v?[...item.chatIds,chat.id]:item.chatIds.filter(id=>id!==chat.id)});
            }
            filter.oninput=()=>{for(const line of entries.children)line.hidden=!line.textContent.toLowerCase().includes(filter.value.toLowerCase())};
          }
        }else if(s.kind==='w11-drive'){
          const selected=el('small',item.folders?.join(', ')||'All files and folders');row.append(' ',selected,' ');
          const picker=el('div');row.append(button('Choose folders…',()=>browse('')),picker);
          async function browse(path){
            try{
              const data=await api('manual-ingest',{action:'browse-drive',folder:path});
              picker.replaceChildren(button('Use entire Drive',()=>{delete item.folders;mark();draw()}));
              if(path)picker.append(button('Up one folder',()=>browse(path.split('/').slice(0,-1).join('/'))));
              for(const folder of data.folders){
                const line=el('div');picker.append(line);
                checkbox(line,folder,item.folders?.includes(folder)||false,v=>{item.folders=v?[...item.folders||[],folder]:(item.folders||[]).filter(p=>p!==folder);selected.textContent=item.folders.join(', ')||'Choose at least one folder'});
                line.append(button('Open',()=>browse(folder)));
              }
            }catch(e){out.textContent=e.message}
          }
        }else if(s.filter){
          const filter=el('input');filter.placeholder=s.filter+' (optional)';filter.setAttribute('aria-label',filter.placeholder);filter.value=item.filter||'';row.append(filter);
          filter.oninput=()=>{item.filter=filter.value;mark()};
        }
      }
    }
    for(const kind of groups)if(!byKind.has(kind)){
      const row=el('div',(names[kind]||kind)+' · All future sources selected ');row.append(button('Remove',()=>{groups.delete(kind);mark();draw()}));list.append(row);
    }
    for(const [id] of choices)if(!sources.some(s=>s.id===id)){
      const row=el('div','Unavailable saved source '+id+' ');row.append(button('Remove',()=>{choices.delete(id);mark();draw()}));list.append(row);
    }
    if(!byKind.size)list.append(el('p','No sources reported for this workspace yet.'));
  }
  window.updateAutomatedIngest=(data,ids,aliases)=>{
    state=data;
    inventory=[...data.sources.filter(s=>!s.kind.startsWith("folder-")),...data.scheduleFolders||[]];
    const accounts=[...new Set([...ids,...inventory.map(s=>s.account),...(data.schedules||[]).map(s=>s.account)])].filter(Boolean).sort();
    const current=f.workspace.value,options=JSON.stringify([accounts,aliases]);
    if(f.workspace.dataset.options!==options){f.workspace.replaceChildren(...accounts.map(id=>new Option(aliases[id]||id,id)));f.workspace.value=accounts.includes(current)?current:accounts.includes('codex-w11')?'codex-w11':accounts[0]||'';f.workspace.dataset.options=options}
    const key=JSON.stringify([f.workspace.value,active()?.revision,inventory.map(s=>[s.id,s.count,s.unavailable,s.checked,s.pending,s.chats?.map(c=>c.id)])]);
    if(!dirty&&key!==signature){signature=key;load()}else status();
    form.querySelector('button[type=submit],button:not([type])').disabled=saving||!f.workspace.value;
  };
  f.workspace.onchange=()=>{
    if(dirty)drafts.set(workspace,{revision,groups,choices,enabled:f.enabled.checked,allChats:f.allChats.checked,minutes:f.minutes.value});
    signature='';load();
  };
  f.allChats.onchange=()=>{mark();draw()};f.enabled.onchange=f.minutes.onchange=mark;
  form.onsubmit=async e=>{
    e.preventDefault();if(saving)return;
    const payload={action:'save-schedule',account:f.workspace.value,enabled:f.enabled.checked,minutes:Number(f.minutes.value),allChats:f.allChats.checked,groups:[...groups],sources:[...choices.values()],revision};
    saving=true;form.querySelector('fieldset').disabled=true;
    try{await api('manual-ingest',payload);drafts.delete(workspace);dirty=false;signature='';form.dispatchEvent(new Event('schedule-saved'));out.textContent='Schedule saved'}
    catch(error){out.textContent=error.message}finally{saving=false;form.querySelector('fieldset').disabled=false}
  };
})();
