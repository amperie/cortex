async function loadModelRouting(){
  const panel=document.querySelector('#model-routing');
  const retry=()=>{const button=el('button','Reload settings');button.onclick=loadModelRouting;return button};
  try{
    const rows=await api('model-routing');
    const table=el('table'),head=table.createTHead().insertRow();
    for(const text of ['Process','Local','Remote','Remote model',''])head.append(el('th',text));
    const body=table.createTBody();
    for(const r of rows){
      const row=body.insertRow(),label=row.insertCell();
      label.append(el('strong',r.label),el('br'),el('small',[r.task,...r.uses].join(' · ')));
      const toggle=(text,checked)=>{
        const input=el('input');input.type='checkbox';input.checked=checked;
        input.setAttribute('aria-label',text+' for '+r.label);row.insertCell().append(input);return input;
      };
      const local=toggle('Local '+r.localModel,r.local),remote=toggle('Remote',r.remote);
      local.parentNode.append(el('small',r.localModel));
      remote.disabled=!r.remoteAllowed;
      if(!r.remoteAllowed)remote.parentNode.append(el('small','No cloud budget'));
      const model=el('select');model.setAttribute('aria-label','Fallback model for '+r.label);
      model.add(new Option(r.defaults.length?'Configured: '+r.defaults.join(' → '):'No default fallback',''));
      for(const provider of ['openai','anthropic']){
        const group=el('optgroup');group.label=provider==='openai'?'OpenAI':'Anthropic';
        for(const choice of r.choices.filter(c=>c.provider===provider))group.append(new Option(choice.model,choice.id));
        if(group.children.length)model.append(group);
      }
      model.value=r.fallback;model.disabled=!remote.checked;
      row.insertCell().append(model);
      const save=el('button','Save'),status=el('span');status.setAttribute('role','status');row.insertCell().append(save,status);
      save.disabled=true;
      local.onchange=remote.onchange=model.onchange=()=>{
        model.disabled=!remote.checked;save.disabled=false;status.replaceChildren();
      };
      save.onclick=async()=>{
        save.disabled=local.disabled=remote.disabled=model.disabled=true;
        try{
          const result=await api('model-routing',{task:r.task,local:local.checked,remote:remote.checked,fallback:model.value,revision:r.revision});
          r.revision=result.revision;status.textContent='Saved';
        }catch(e){save.disabled=false;status.replaceChildren(e.message+' ',retry())}
        finally{local.disabled=false;remote.disabled=!r.remoteAllowed;model.disabled=!remote.checked}
      };
    }
    panel.replaceChildren(table);
  }catch(e){panel.replaceChildren(e.message+' ',retry())}
}
