(()=>{
  const reviewPanel=document.querySelector('#analysis-review');
  async function review(command={}){
    const scope=Object.fromEntries(new FormData(reviewPanel.querySelector('form')));
    const data=await api('analysis-review',{...scope,...command});
    reviewPanel.querySelector('div').textContent=data.counts.map(r=>r.decision+': '+r.count).join(' · ')||'No decisions';
    const list=reviewPanel.querySelector('ul');list.replaceChildren();
    for(const row of data.review){
      const li=el('li',row.id+' / '+row.turn+' · '+row.reason+' ');
      for(const choice of ['keep','skip']){
        const control=el('button',choice==='keep'?'Keep whole turn':'Skip turn');
        control.onclick=()=>review({...row,action:choice}).catch(e=>{reviewPanel.querySelector('div').textContent=e.message;});li.append(control);
      }
      list.append(li);
    }
  }
  reviewPanel.querySelector('form').onsubmit=e=>{e.preventDefault();review().catch(err=>{reviewPanel.querySelector('div').textContent=err.message;});};
  const by=id=>document.getElementById('evidence-'+id);
  const status=message=>{by('status').textContent=message;};
  const form=by('search'), picks=new Set(), omitted=new Set();
  let scope, cursor, selection, all=false, generation=0;
  const call=(op,body)=>api('evidence/'+op,{...scope,...body});
  const action=fn=>async event=>{event?.preventDefault();try{await fn();}catch(e){status(e.message);}};
  function button(label,fn){const b=el('button',label);b.onclick=action(fn);return b;}
  form.addEventListener('change',e=>{
    if(!['account','project'].includes(e.target.name))return;
    generation++;scope=cursor=selection=null;all=false;picks.clear();omitted.clear();
    for(const id of ['list','detail','answer'])by(id).replaceChildren();
    by('more').hidden=true;status('Choose Search evidence or Find source passages.');
  });
  function locate(key,id){
    const hash=new URLSearchParams({account:scope.account,project:scope.project,[key]:id}).toString();
    if(location.hash!=='#'+hash)history.pushState(null,'','#'+hash);
  }
  async function detail(id,navigate=true){
    const epoch=generation,data=await call('get',{version:id});
    if(epoch!==generation)return;
    if(navigate)locate('source',id);
    const panel=by('detail');
    panel.replaceChildren(el('h3',data.record.title),el('small',data.record.source+' · '+data.record.native_id+
      (data.record.current?'':' · earlier version')),el('pre',JSON.stringify(data.record.payload,null,2)));
    for(const n of data.neighbors) panel.append(button(n.relationship+' · '+n.title,()=>detail(n.version)));
  }
  async function passage(id,navigate=true){
    const epoch=generation,p=await call('passage',{passage:id});
    if(epoch!==generation)return;
    if(navigate)locate('passage',id);
    by('detail').replaceChildren(el('h3',p.kind+' · '+p.record),el('small',p.part+' · characters '+p.first_char+'–'+(p.first_char+p.char_count)+(p.current?'':' · earlier version')),el('mark',p.excerpt));
  }
  async function restore(){
    const hash=new URLSearchParams(location.hash.slice(1));
    if(!hash.has('passage')&&!hash.has('source')){by('detail').replaceChildren();return;}
    if(!openUi && !token)return;
    const account=hash.get('account'),project=hash.get('project');
    if(scope?.account!==account||scope?.project!==project){generation++;selection=null;by('list').replaceChildren();by('answer').replaceChildren();}
    scope={...scope,account,project};form.elements.account.value=account;form.elements.project.value=project;
    if(hash.has('passage'))await passage(hash.get('passage'),false);else await detail(hash.get('source'),false);
  }
  window.addEventListener('popstate',action(restore));document.addEventListener('cortex-connected',action(restore));
  if(openUi)action(restore)();
  by('passages').onclick=action(async()=>{
    generation++;scope=Object.fromEntries(new FormData(form));selection=null;cursor=null;picks.clear();omitted.clear();all=false;
    const epoch=generation,data=await call('passages',{query:scope.query});
    if(epoch!==generation)return;
    by('all').disabled=by('pick').disabled=true;
    by('list').replaceChildren();by('answer').replaceChildren();by('detail').replaceChildren();by('more').hidden=true;
    for(const hit of data.hits)by('list').append(button(hit.excerpt,()=>passage(hit.passage)));
    status(Object.entries(data.channels).map(([k,v])=>k+': '+v).join(' · '));
  });
  async function page(){
    const epoch=generation,data=await call('search',{cursor:cursor||'0',freeze:true});
    if(epoch!==generation)return;
    scope.cutoff=data.cutoff;cursor=data.next;by('more').hidden=!cursor;
    status(data.count+' matching records · '+data.coverage.map(c=>c.source+' through '+c.cutoff).join(', '));
    for(const hit of data.hits){
      const row=el('div'),check=el('input');check.type='checkbox';check.setAttribute('aria-label','Select '+hit.title);
      check.checked=all?!omitted.has(hit.version):picks.has(hit.version);
      check.onchange=()=>{
        if(all){if(check.checked)omitted.delete(hit.version);else omitted.add(hit.version);}
        else if(check.checked)picks.add(hit.version);else picks.delete(hit.version);
        selection=null;by('answer').replaceChildren();status('Selection changed. Apply selection to ask a question.');
      };
      row.append(check,button(hit.kind+' · '+hit.title,()=>detail(hit.version)));by('list').append(row);
    }
  }
  form.onsubmit=action(async()=>{
    by('all').disabled=by('pick').disabled=false;
    generation++;scope=Object.fromEntries(new FormData(form));cursor=selection=null;all=false;picks.clear();omitted.clear();
    for(const id of ['detail','list','answer'])by(id).replaceChildren();
    await page();
  });
  by('more').onclick=action(page);
  async function select(entire){
    if(!scope)throw Error('Search first.');
    if(entire&&!all){all=true;omitted.clear();for(const box of by('list').querySelectorAll('input'))box.checked=true;}
    const epoch=generation,data=await call('select',all?{exclude:[...omitted]}:{versions:[...picks]});
    if(epoch!==generation)return;
    selection=data.selection;by('answer').replaceChildren();status(data.count+' records selected');
  }
  by('all').onclick=action(()=>select(true));by('pick').onclick=action(()=>select(false));
  by('summarize').onclick=()=>{by('question').elements.question.value='Summarize this selection';by('question').requestSubmit();};
  by('question').onsubmit=action(async()=>{
    if(!selection)throw Error('Apply a selection first.');
    const original=selection,question=new FormData(by('question')).get('question');
    const {id}=await call('ask',{selection,question});
    status('Checking selected records…');
    for(let i=0;i<100 && selection===original;i++){
      const receipt=await call('result',{selection:original,id});
      if(selection!==original)return;
      if(receipt.state==='completed'){
        const r=receipt.result,panel=by('answer');panel.append(el('h3',question),el('p',r.answer||r.gap),
          el('small',r.claims?.length?'Includes model-generated claims':'Computed by Cortex · no LLM'));
        for(const id of new Set((r.highlights||[]).map(h=>h.version)))panel.append(button('Open supporting run',()=>detail(id)));
        for(const claim of r.claims||[]){panel.append(el('p',claim.text));for(const id of claim.citations)panel.append(button('Evidence '+id,()=>detail(id)));}
        if(r.citations.length){
          const sources=el('details');sources.append(el('summary','Source records ('+r.citations.length+')'));
          for(const hit of r.citations)sources.append(button(hit.title||hit.record,()=>hit.passage?passage(hit.passage):detail(hit.version)));
          panel.append(sources);
        }
        status(r.coverage);return;
      }
      if(!['queued','synthesizing'].includes(receipt.state)){status(receipt.reason||receipt.state);return;}
      await new Promise(resolve=>setTimeout(resolve,300));
    }
    if(selection===original)status('Investigation still pending · '+id);
  });
})();
