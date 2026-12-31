(()=>{
  const panel=document.querySelector('#github-connection'),form=panel.querySelector('form'),fields=form.elements;
  const status=form.querySelector('[role=status]');
  let accounts=[],connections=[],generation=0;
  function display(){
    const row=connections.find(c=>c.account===fields.account.value);
    fields.clientId.value=row?.clientId||'';
    fields.refresh.disabled=fields.disconnect.disabled=!row;
    status.textContent=row?'Connected as '+row.login+' · '+row.count+' repositories':'Choose a workspace and sign in.';
  }
  async function load(){
    const prior=fields.account.value;
    ({accounts,connections}=await api('github'));
    fields.account.replaceChildren(...accounts.map(a=>new Option(a,a)));
    if(accounts.includes(prior))fields.account.value=prior;
    display();
  }
  panel.ontoggle=()=>{if(panel.open)load().catch(e=>status.textContent=e.message)};
  fields.account.onchange=()=>{generation++;display()};
  async function updated(){await load();document.querySelector('#ingest-refresh').click()}
  for(const action of ['refresh','disconnect'])fields[action].onclick=async()=>{
    generation++;fields[action].disabled=true;
    try{await api('github',{action,account:fields.account.value});await updated()}
    catch(e){fields[action].disabled=false;status.textContent=e.message}
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const current=++generation,account=fields.account.value;
    try{
      const flow=await api('github',{account,action:'start',clientId:fields.clientId.value.trim()});
      if(current!==generation)return;
      const link=document.createElement('a');link.href=flow.verificationUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open GitHub';
      status.replaceChildren(link,' and enter code '+flow.userCode);
      let interval=flow.interval;
      while(current===generation){
        await new Promise(resolve=>setTimeout(resolve,interval*1000));
        if(current!==generation)return;
        const state=await api('github',{account,action:'poll',id:flow.id});
        if(!state.pending){await updated();return}
        interval=state.interval;
      }
    }catch(e){if(current===generation)status.textContent=e.message}
  };
})();
