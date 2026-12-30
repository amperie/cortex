(()=>{
  const tab=document.querySelector('#ingest'),form=tab.querySelector('form'),list=form.querySelector('#ingest-sources');
  const status=form.querySelector('output'),run=form.querySelector('#ingest-run'),name=form.elements.databaseName;
  const preset=document.querySelector('#ingest-preset');
  const defaults=()=>'ingest_'+new Date().toISOString().replace(/[-:]/g,'').replace('T','_').slice(0,15)+'_'+Math.random().toString(36).slice(2,8);
  name.value=defaults();
  let signature, busy=false,poll,requesting=false,generation=0;
  const values=()=>Array.from(list.querySelectorAll('input[type=checkbox]:checked'),c=>({id:c.value,...(c.dataset.optIn==='true'&&{enableOnce:true}),filter:c.closest('div').querySelector('input[type=search]')?.value||''}));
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
    for(const s of sources){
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
    for(const c of list.querySelectorAll('input[type=checkbox]'))c.checked=!c.disabled && c.dataset.optIn!=='true' && (preset.value==='all'||(preset.value==='test'&&c.dataset.test==='true')||(preset.value==='reading'&&c.dataset.reading==='true'));
    for(const f of list.querySelectorAll('input[type=search]'))f.value='';
    update();
  };
  list.addEventListener('input',()=>{preset.value='custom'});
  form.addEventListener('input',update);document.querySelector('#ingest-refresh').onclick=refresh;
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
