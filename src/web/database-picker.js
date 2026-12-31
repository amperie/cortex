const databaseSelection=new URL(location.href).searchParams.get('database')||'';
if(databaseSelection){
  const nativeFetch=window.fetch.bind(window);
  window.fetch=(input,init={})=>{
    const target=new URL(typeof input==='string'?input:input.url,location.href);
    if(target.origin===location.origin && target.pathname.startsWith('/api/') && !['/api/watched-folders','/api/agent-settings','/api/agent-package','/api/github'].includes(target.pathname)){
      const headers=new Headers(init.headers??input.headers);if(!headers.has('x-cortex-database'))headers.set('x-cortex-database',databaseSelection);
      return nativeFetch(input,{...init,headers});
    }
    return nativeFetch(input,init);
  };
  document.addEventListener('DOMContentLoaded',()=>{
    for(const a of document.querySelectorAll('a[href="/"],a[href="/imports"]')){
      const url=new URL(a.href);url.searchParams.set('database',databaseSelection);a.href=url;
    }
  });
}
function updateDatabasePicker(runs,phase){
  const reset=document.querySelector('#live-reset-panel');
  if(reset){
    reset.hidden=Boolean(databaseSelection);
    document.querySelector('#resume-live').hidden=phase!=='paused';
    document.querySelector('#reset-live').hidden=phase==='paused';
    document.querySelector('#live-reset-status').textContent=phase==='paused'?'Live database reset complete. Live imports are paused.':phase==='resetting'?'Reset unfinished. Retry to finish cleanup.':'';
  }
  const saved=document.querySelector('#resume-chat-db'),previous=saved.value;
  const names=runs.filter(r=>['ready','loading'].includes(r.status)).map(r=>r.name);
  if(names.length!==saved.length||names.some((n,i)=>saved.options[i].value!==n)){
    saved.replaceChildren(...names.map(n=>new Option(n,n)));
    if(names.includes(previous||databaseSelection))saved.value=previous||databaseSelection;
    if(saved.value!==previous)saved.dispatchEvent(new Event('change'));
  }
  const picker=document.querySelector('#database-picker');
  const deletion=document.querySelector('#delete-ingest-panel');
  if(deletion)deletion.hidden=!runs.some(r=>r.name===databaseSelection && /^ingest_[a-z0-9_]{1,56}$/.test(r.name) && ['ready','failed','deleting'].includes(r.status));
  const options=[new Option('cortex · live',''),...runs.map(r=>new Option(r.name+' · '+r.release+' · '+r.status,r.name))];
  if(!options.some(o=>o.value===databaseSelection))options.push(new Option(databaseSelection+' · unavailable',databaseSelection));
  picker.replaceChildren(...options);picker.value=databaseSelection;
  picker.onchange=()=>{const u=new URL(location.href);if(picker.value)u.searchParams.set('database',picker.value);
    else u.searchParams.delete('database');u.hash='';location.assign(u)};
}
