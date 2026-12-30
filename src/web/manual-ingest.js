(()=>{
  const tab=document.querySelector('#ingest'),form=tab.querySelector('form'),list=form.querySelector('#ingest-sources');
  const status=form.querySelector('output'),run=form.querySelector('#ingest-run'),name=form.elements.databaseName;
  const preset=document.querySelector('#ingest-preset');
  const defaults=()=>'ingest_'+new Date().toISOString().replace(/[-:]/g,'').replace('T','_').slice(0,15)+'_'+Math.random().toString(36).slice(2,8);
  name.value=defaults();
  let signature, busy=false,poll,requesting=false,generation=0;
  const ordinary=()=>Array.from(list.querySelectorAll('input[type=checkbox]:checked'),c=>({id:c.value,...(c.dataset.optIn==='true'&&{enableOnce:true}),filter:c.closest('div').querySelector('input[type=search]')?.value||''}));
  const panel=document.querySelector('#ingest-drive'),picker=document.querySelector('#drive-picker'),summary=document.querySelector('#drive-selection');
  let drive, current='', folders=[], selected=new Set(), reading=[], browseVersion=0;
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
  async function browse(folder,init=false){
    const version=++browseVersion;
    try{
      const result=await api('manual-ingest',{action:'browse-drive',folder});
      if(version!==browseVersion)return;
      if(init){
        const libraries=result.folders.filter(p=>p===drive.readingRoot || /^(?:[0-9 ._-]+)?reading (?:list|lists|library)$/i.test(p));
        const children=await Promise.all(libraries.map(async p=>[p,(await api('manual-ingest',{action:'browse-drive',folder:p})).folders]));
        if(version!==browseVersion)return;
        reading=children.flatMap(([p,kids])=>kids.length?kids:[p]);
        if(preset.value!=='custom')selected=new Set(reading);
        const lib=children.find(([p])=>p===drive.readingRoot);
        if(lib){current=lib[0];folders=lib[1]}else{current='';folders=result.folders}
      }else{current=folder;folders=result.folders}
      draw();update();
    }catch(e){if(version===browseVersion){picker.textContent=e.message;summary.textContent='';update()}}
  }
  function update(){
    const live=form.elements.destination.value==='live';
    name.disabled=live;document.querySelector('#ingest-name-label').hidden=live;
    run.disabled=busy||requesting||!values().length;
    run.textContent=live?'Run ingest into live database':'Run ingest';
  }
  function render(sources){
    const key=JSON.stringify(sources);if(key===signature)return;
    const prior=new Map(Array.from(list.querySelectorAll('input[type=checkbox]'),c=>[c.value,{checked:c.checked,filter:c.closest('div').querySelector('input[type=search]')?.value}]));
    list.replaceChildren();signature=key;
    const next=sources.find(s=>s.kind==='w11-drive');
    if(!drive || next?.id!==drive.id || next?.unavailable!==drive.unavailable){
      ++browseVersion;selected.clear();reading=[];drive=next;panel.hidden=!drive;
      if(drive?.unavailable){picker.textContent=drive.unavailable;summary.textContent=''}
      else if(drive)void browse('',true);
    }
    for(const s of sources){
      if(s.kind==='w11-drive')continue;
      const row=document.createElement('div'),label=document.createElement('label'),c=document.createElement('input');
      c.dataset.reading=String(s.readingFolder===true);c.dataset.test=String(s.testPreset===true);c.dataset.optIn=String(s.optIn===true);c.type='checkbox';c.value=s.id;c.disabled=!!s.unavailable;c.checked=!c.disabled && (prior.get(s.id)?.checked??(!s.optIn && (preset.value==='all'||(preset.value==='test'&&s.testPreset)||(preset.value==='reading'&&s.readingFolder))));
      label.append(c,' '+s.label+' · '+s.kind+' · '+s.account+(s.count!=null?' · '+s.count+' items':''));row.append(label);
      if(s.filter&&!c.disabled){
        const f=document.createElement('input');f.type='search';f.placeholder=s.filter+' (all)';f.maxLength=512;
        f.setAttribute('aria-label',s.filter+' for '+s.label);f.value=prior.get(s.id)?.filter||'';row.append(' ',f);
      }
      if(s.detail){const detail=document.createElement('small');detail.textContent=s.detail;row.append(detail)}
      if(s.optIn)row.append(' · Enable for this run only');
      if(s.unavailable)row.append(' · '+s.unavailable);
      list.append(row);
    }
  }
  async function load(){
    if(tab.hidden)return;
    const version=++generation;
    try{
      const state=await api('manual-ingest');
      if(version!==generation)return;
      render(state.sources);busy=state.pending;
      status.textContent=[state.pending?'Queued or running':state.phase,state.database,state.detail].filter(Boolean).join(' · ') ||
        (state.sources.length?'Ready':'Waiting for source inventory');
    }catch(error){if(version===generation)status.textContent=error.message}
    update();
  }
  async function refresh(){
    try{await api('manual-ingest',{action:'refresh'});await load()}catch(error){status.textContent=error.message}
  }
  tab.addEventListener('ingest-open',()=>{
    clearInterval(poll);void refresh();
    poll=setInterval(()=>{if(tab.hidden)clearInterval(poll);else void load()},3000);
  });
  preset.onchange=()=>{
    selected=new Set(reading);if(drive&&!drive.unavailable)draw();
    for(const c of list.querySelectorAll('input[type=checkbox]'))c.checked=!c.disabled && c.dataset.optIn!=='true' && (preset.value==='all'||(preset.value==='test'&&c.dataset.test==='true')||(preset.value==='reading'&&c.dataset.reading==='true'));
    for(const f of list.querySelectorAll('input[type=search]'))f.value='';
    update();
  };
  list.addEventListener('input',()=>{preset.value='custom'});
  form.addEventListener('input',update);document.querySelector('#ingest-refresh').onclick=()=>{if(drive&&!drive.unavailable)void browse(current);void refresh()};
  form.onsubmit=async event=>{
    event.preventDefault();if(busy||requesting)return;
    requesting=true;update();
    try{
      const destination=form.elements.destination.value;
      const job=await api('manual-ingest',{destination,name:destination==='new'?name.value:'',sources:values()});
      ++generation;busy=true;status.textContent=job.phase;
      if(destination==='new')name.value=defaults();
    }catch(error){status.textContent=error.message}
    finally{requesting=false;update()}
  };
})();
