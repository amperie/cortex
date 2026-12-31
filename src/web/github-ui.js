(()=>{
  const panel=document.querySelector('#github-connection'),form=panel.querySelector('form'),fields=form.elements;
  const status=form.querySelector('[role=status]');
  let accounts=[],connections=[],generation=0;
  function display(){
    const row=connections.find(c=>c.account===fields.account.value);
    fields.refresh.disabled=fields.disconnect.disabled=!row;
    status.textContent=row?'Connected as '+row.login+' · '+row.count+' repositories':'Choose a workspace to connect.';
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
      await api('github',{account,action:'connect'});
      if(current===generation)await updated();
    }catch(e){if(current===generation)status.textContent=e.message}
  };
})();
