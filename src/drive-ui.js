(()=>{
  if(databaseSelection)return;
  const id=s=>document.getElementById('drive-'+s);
  const message=s=>{id('status').textContent=s};
  let page,term='',generation=0,timer,configured;
  const request=async body=>{
    const headers={'Content-Type':'application/json'};
    if(id('admin').value)headers.Authorization='Bearer '+id('admin').value;
    const res=await fetch('/api/drive',{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body)});
    if(res.status===401 || res.status===403){id('access').open=true;throw Error('Enter the Cortex administrator token to continue.')}
    const result=await res.json();if(!res.ok)throw Error(result.error||'Drive request failed.');
    return result;
  };
  const handle=fn=>async e=>{
    e?.preventDefault();const button=e?.submitter||(e?.target?.tagName==='BUTTON' && e.target);
    if(button)button.disabled=true;
    try{await fn()}catch(err){message(err.message)}finally{if(button)button.disabled=false}
  };
  function preview(){
    const selected=id('folders').value;
    id('preview').hidden=!selected;
    if(selected)id('preview').href='https://drive.google.com/open?id='+encodeURIComponent(selected);
  }
  async function folders(more=false){
    const current=++generation;
    if(!more){term=id('search').elements.search.value;page=null;id('folders').replaceChildren();preview()}
    const result=await request({action:'folders',search:term,page});
    if(current!==generation)return;
    for(const f of result.files)id('folders').add(new Option(f.name,f.id));
    page=result.nextPageToken;id('more').hidden=!page;preview();
    message(result.incompleteSearch?'Google returned a partial folder list. Narrow your search.':
      id('folders').length?'Choose a folder and confirm the destination.':'No accessible folders matched your search.');
  }
  async function load(){
    clearTimeout(timer);
    const state=await request();
    id('setup').hidden=false;
    if(configured!==state.configured)id('setup').open=!state.configured;
    configured=state.configured;
    id('setup').querySelector('summary').textContent=state.configured?'Update Google sign-in setup':'Set up Google sign-in';
    id('callback').textContent=location.origin+'/google-drive/callback';
    id('start').hidden=!state.configured;
    id('start').textContent=state.choosing?'Restart Google sign-in':'Connect Google Drive';
    const first=state.choosing && id('picker').hidden;
    id('picker').hidden=!state.choosing;
    id('accounts').replaceChildren(...state.accounts.map(a=>new Option(a,a)));
    id('connections').replaceChildren();
    for(const c of state.connections){
      const li=document.createElement('li'),s=c.summary;
      const status=!c.connected?'Disconnected':s?.error?s.error:s?
        s.updated+' updated, '+s.unchanged+' unchanged, '+s.withdrawn+' withdrawn · '+new Date(c.checked).toLocaleString():'First sync queued';
      li.textContent=c.title+' → '+c.account+' · '+status+' ';
      if(c.connected){
        const stop=document.createElement('button');stop.textContent='Disconnect';
        stop.onclick=handle(async()=>{if(!confirm('Stop syncing this folder? Imported records will remain in Cortex.'))return;
          await request({action:'disconnect',account:c.account});await load()});li.append(stop);
      }
      id('connections').append(li);
    }
    if(first)await folders();
    if(state.connections.some(c=>c.connected))timer=setTimeout(handle(load),15000);
  }
  id('panel').hidden=false;
  id('unlock').onclick=handle(async()=>{message('');await load()});
  id('config').onsubmit=handle(async()=>{
    await request({action:'setup',...Object.fromEntries(new FormData(id('config')))});
    id('config').reset();message('Google sign-in is ready.');await load();
  });
  id('start').onclick=handle(async()=>location.assign((await request({action:'start'})).url));
  id('search').onsubmit=handle(()=>folders());
  id('more').onclick=handle(()=>folders(true));
  id('folders').onchange=preview;
  id('confirm').onsubmit=handle(async()=>{
    await request({action:'connect',folder:id('folders').value,account:id('account').value.trim()});
    message('Folder connected. The first import is queued.');await load();
  });
  handle(load)();
})();
