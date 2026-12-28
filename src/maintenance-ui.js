(()=>{
  const panel=document.querySelector('#maintenance'),login=panel.querySelector('#maintenance-login');
  const filters=panel.querySelector('#maintenance-filters'),list=panel.querySelector('.proposals');
  const message=panel.querySelector('[role=status]'),next=panel.querySelector('.next');
  if(!databaseSelection){
    login.hidden=true;message.textContent='Select a saved ingest database to run or review maintenance.';return;
  }
  filters.elements.run.title='Run maintenance on '+databaseSelection;
  let credential='',cursor='',generation=0;
  async function request(body){
    const r=await fetch('/api/maintenance',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+credential},body:JSON.stringify(body)});
    if(!r.ok)throw Error(r.status===409?'Proposal changed. Refresh the queue.':'Maintenance request failed ('+r.status+').');
    return r.json();
  }
  const scope=()=>JSON.parse(filters.elements.scope.value);
  const runButton=filters.elements.run;
  async function watchRun(selected,seq,after){
    try{
      let manual='running';
      while(manual==='running' && seq===generation){
        await new Promise(resolve=>setTimeout(resolve,1000));
        if(seq!==generation)return;
        ({manual}=await request({...selected,runStatus:true}));
      }
      if(seq===generation)await load(after);
    }catch(e){if(seq===generation){runButton.disabled=false;message.textContent=e.message;}}
  }
  runButton.onclick=async()=>{
    const selected=scope(),seq=++generation;
    runButton.disabled=true;message.textContent='Starting maintenance…';
    try{
      await request({...selected,run:true});
      if(seq!==generation)return;
      message.textContent='Maintenance is running…';
      await watchRun(selected,seq,'');
    }catch(e){if(seq===generation){runButton.disabled=false;message.textContent=e.message;}}
  };
  async function load(after=''){
    const seq=++generation;
    list.replaceChildren();next.hidden=true;
    try{
      const data=await request({...scope(),action:filters.elements.action.value,status:filters.elements.status.value,after});
      if(generation!==seq)return;
      cursor=data.next;next.hidden=!cursor;
      const s=data.sweep;
      message.textContent=(s?'Sweep '+s.id+' · started '+new Date(s.started).toLocaleString()+' · '+s.processed+'/'+s.total+' examined · '+s.skipped+' skipped · '+s.deferred+' deferred. ':'Awaiting first sweep. ')+(data.page.length?'':'No matching proposals.');
      runButton.disabled=data.manual==='running';
      if(runButton.disabled){message.textContent+=' Maintenance is running…';void watchRun(scope(),seq,after);}
      if(data.manual==='failed')message.textContent+=' The manual run failed. Run again to resume.';
      for(const row of data.page){
        const card=el('article');list.append(card);
        card.append(el('h3',row.action+' · '+(row.items[0]?.label||'Evidence unavailable')),el('p',row.effect),el('p',row.reason));
        for(const [i,item] of row.items.entries()){
          const details=el('details');details.append(el('summary',(i?'Related group: ':'Subject: ')+item.label));
          details.append(el('small',row.refs[i].chat+' · revision '+row.refs[i].revision));
          for(const c of item.citations){
            details.append(el('blockquote',c.excerpt),el('small',c.chat+' · '+c.turn+' · '+c.start+'–'+c.end));
            if(item.recordId.startsWith('knowledge:')){
              const link=el('a','Open source turn');link.href='#'+new URLSearchParams({account:scope().account,chat:c.chat,turn:c.turn,start:c.start,end:c.end});
              details.append(link);
            }
          }
          card.append(details);
        }
        const result=el('p',row.status);result.setAttribute('role','status');card.append(result);
        if(row.decided)card.append(el('small',row.reviewer+' · '+new Date(row.decided).toLocaleString()));
        for(const decision of row.status==='pending'?['approve','deny']:row.status==='approved'?['reverse']:[]){
          const button=el('button',decision[0].toUpperCase()+decision.slice(1));card.append(button);
          button.onclick=async()=>{
            const buttons=card.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
            try{const receipt=await request({...scope(),decision,fingerprint:row.fingerprint});result.textContent=receipt.status;buttons.forEach(b=>b.remove());}
            catch(e){result.textContent=e.message;buttons.forEach(b=>b.disabled=false);}
          };
        }
      }
    }catch(e){if(seq===generation)message.textContent=e.message;}
  }
  login.onsubmit=async e=>{
    e.preventDefault();credential=login.querySelector('input').value;
    try{
      const {scopes,actions}=await request({scopes:true});
      filters.elements.action.replaceChildren(new Option('All actions',''),...actions.map(a=>new Option(a,a)));
      token=credential;login.reset();login.hidden=true;
      if(!scopes.length){message.textContent='No maintenance scopes enrolled in this database.';return;}
      filters.elements.scope.replaceChildren(...scopes.map(s=>new Option(s.account+' / '+s.project,JSON.stringify(s))));
      filters.hidden=false;await load();
    }catch(e){credential='';message.textContent=e.message;}
  };
  filters.onchange=()=>load();filters.onsubmit=e=>{e.preventDefault();load();};next.onclick=()=>load(cursor);
})();

