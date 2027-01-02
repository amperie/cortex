import {renderTopicGraph} from './topic-graph.js';
const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
export function topicsView(root,status,account,records,signal,openMember,workspace){
  const database=workspace?'live':databaseSelection;
  const form=el('form'),label=el('label','Scope '),projects=document.createElement('select'),go=el('button','Discover topics');
  if(workspace)go.className='primary';
  const cards=el('div');cards.id='topic-cards';
  const choices=new Set(records.filter(r=>r.id.startsWith('project:')).map(r=>r.metadata.project||r.id.slice(8)));
  if(records.some(r=>r.id.startsWith('doc:')))choices.add('Unassigned');
  projects.add(new Option('All sources',''));
  const selectedScope=()=>workspace?workspace.scope:projects.value?{account,project:projects.value}:{account,allProjects:true};
  for(const p of [...choices].sort())projects.add(new Option(p,p));
  const scopeKey=JSON.stringify(['topic-scope',database,account]);
  const previous=sessionStorage.getItem(scopeKey);
  if(choices.has(previous))projects.value=previous;
  const threshold=document.createElement('input'),value=el('output'),setting=el('label','Similarity threshold ');
  Object.assign(threshold,{type:'range',min:'0',max:'1',step:'0.01',disabled:true});
  threshold.setAttribute('aria-label','Similarity threshold');
  threshold.setAttribute('aria-describedby','topic-threshold-help');
  const help=el('small','Lower values group more loosely. Higher values require closer matches. Curated topics stay together.');
  help.id='topic-threshold-help';
  const display=n=>{threshold.value=n;value.textContent=Number(n).toFixed(2)};
  threshold.oninput=()=>{value.textContent=Number(threshold.value).toFixed(2)};
  label.append(projects);setting.append(threshold,' ',value);form.append(...(workspace?[]:[label]),setting,go,help);root.replaceChildren(form,cards);
  status.textContent='Reading saved topics…';
  go.disabled=!projects.length;
  let generation=0,tree;
  const panel=el('fieldset'),discover=el('button','Discover all three levels'),level=el('select');
  panel.append(el('legend','Topic hierarchy'));
  const defaults={broad:.40,middle:.55,narrow:.70},sliders={};
  const levels=Object.keys(defaults),capital=s=>s[0].toUpperCase()+s.slice(1);
  const storageKey=()=>JSON.stringify(['topic-hierarchy',database,account,workspace?workspace.scope:projects.value]);
  for(const k of levels){
    const label=el('label',capital(k)+' similarity '),input=el('input'),out=el('output');
    Object.assign(input,{type:'range',min:0,max:1,step:.01});
    input.oninput=()=>{out.value=Number(input.value).toFixed(2);if(tree)status.textContent='Thresholds changed. Discover all three levels to update results.'};
    sliders[k]={input,out};label.append(input,out);panel.append(label);
    level.add(new Option(capital(k),k));
  }
  const filter=el('label','Show level ');filter.append(level);panel.append(discover,filter);
  const cross=el('input'),crossLabel=el('label');cross.type='checkbox';
  crossLabel.append(cross,' At least two assigned projects');panel.append(crossLabel);
  const view=el('select'),edges=el('select'),viewLabel=el('label','View '),edgeLabel=el('label','Edges '),graphState={};
  view.setAttribute('aria-label','Topic view');edges.setAttribute('aria-label','Topic edges');
  view.add(new Option('Tree','tree'));view.add(new Option('Graph','graph'));
  edges.add(new Option('Shared-source connectivity','connectivity'));edges.add(new Option('Semantic similarity','semantic'));
  viewLabel.append(view);edgeLabel.append(edges);panel.append(viewLabel,edgeLabel);edgeLabel.hidden=true;
  panel.append(el('small','Higher similarity makes groups tighter. Middle and broad compare the evidence centers of child topics.'));
  if(workspace){const advanced=el('details'),heading=el('summary','Discover a topic hierarchy');advanced.append(heading,panel);cards.before(advanced)}else cards.before(panel);
  function resetTree(){
    tree=null;level.disabled=true;discover.disabled=false;
    let saved={};try{saved=JSON.parse(sessionStorage.getItem(storageKey()))||{}}catch{}
    for(const k of levels){const {input,out}=sliders[k];input.value=saved[k]??defaults[k];out.value=Number(input.value).toFixed(2)}
  }
  function aggregate(members){
    const byChat=new Map(),out=[];
    for(const m of members){
      if(!m.source?.startsWith('chat:')){out.push(m);continue}
      let row=byChat.get(m.source);
      if(!row){
        row={...m,label:m.sourceLabel||m.label,sourceLabel:'',evidence:[],groups:[]};
        byChat.set(m.source,row);out.push(row);
      }
      row.groups.push(m);
      row.evidence.push(...m.evidence);
    }
    return out;
  }
  function citations(row,section){
    if(!row.groups)return section;
    if(row.original){
      const link=el('a',row.original.label);
      Object.assign(link,{href:row.original.url,target:'_blank',rel:'noopener noreferrer'});
      section.append(link);
    }
    const more=el('details');
    more.append(el('summary','Source passages ('+row.evidence.length+')'));
    for(const m of row.groups.slice(1)){
      const button=el('button',m.label);
      button.onclick=()=>openMember(m.id,m.groups?.[0]||m);more.append(button);
    }
    section.append(more);
    return more;
  }
  function renderTree(){
    cards.replaceChildren();
    const maps=Object.fromEntries(levels.map(k=>[k,new Map(tree.levels[k].map(n=>[n.id,n]))]));
    function branch(k,n){
      while(n.children?.length===1){k=levels[levels.indexOf(k)+1];n=maps[k].get(n.children[0])}
      const box=el('details'),heading=el('summary'),title=el('span',n.label);
      title.dataset.topic=n.id;
      const projects=n.projects.map(p=>p.split(/[\\/]/).filter(Boolean).at(-1));
      heading.append(title,' · '+(projects.join(' + ')||'No assigned projects')+' · '+n.count+' items');
      box.append(heading);
      if(n.summary)box.firstChild.title=n.summary;
      box.ontoggle=()=>{
        if(!box.open||box.children.length>1)return;
        if(n.children){const next=levels[levels.indexOf(k)+1];for(const id of n.children){const child=maps[next].get(id);if(!cross.checked||child.projects.length>=2)box.append(branch(next,child))}
          if(box.children.length===1)box.append(el('small','Projects are in separate child clusters. Clear the filter to view them.'))}
        else for(const m of aggregate(tree.members[n.id])){
          const section=el('section'),button=el('button',m.label);button.onclick=()=>openMember(m.id,m);
          section.append(button,el('small',m.project||'Unassigned'));
          const target=citations(m,section);
          for(const e of m.evidence)target.append(el('blockquote',e.excerpt));
          box.append(section);
        }
      };return box;
    }
    for(const n of tree.levels[level.value])if(!cross.checked||n.projects.length>=2)cards.append(branch(level.value,n));
    if(!cards.childElementCount)cards.append(el('p',cross.checked?'No clusters at this level cover two assigned projects.':'No clusters at this level.'));
    if(view.value==='graph')renderTopicGraph(cards,tree,level.value,cross.checked,edges.value,graphState,openMember,aggregate,citations);
    namingStatus();
  }
  function namingStatus(){
    status.textContent=levels.map(k=>tree.levels[k].length+' '+k).join(' · ')+' · '+tree.unclustered+' of '+tree.items+' items outside topics.';
    if(tree.namingError)status.textContent+=' '+tree.namingError+' Run discovery again to retry.';
    else if(tree.loading)status.textContent+=' Naming topics · '+tree.processed+' of '+tree.total+' processed · '+Math.floor((Date.now()-tree.updated)/1000)+'s since last update.';
  }
  cross.onchange=level.onchange=()=>{if(tree)renderTree()};
  view.onchange=edges.onchange=()=>{edgeLabel.hidden=view.value!=='graph';if(tree)renderTree()};
  discover.onclick=async()=>{
    const epoch=++generation,thresholds=Object.fromEntries(levels.map(k=>[k,Number(sliders[k].input.value)]));
    sessionStorage.setItem(storageKey(),JSON.stringify(thresholds));tree=null;cards.replaceChildren();
    level.disabled=discover.disabled=true;panel.disabled=true;go.disabled=true;threshold.disabled=true;
    status.textContent='Discovering three levels…';
    let timer;
    try{
      const res=await fetch('/api/topics',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},body:JSON.stringify({...selectedScope(),action:'hierarchy',thresholds}),signal});
      if(!res.ok)throw Error((await res.json()).error||'Discovery failed');
      const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer='',done=false;
      try{while(!done){
        const part=await reader.read();if(part.done)throw Error('Discovery stream ended early.');
        if(signal.aborted||epoch!==generation)return;
        const lines=(buffer+part.value).split('\n');buffer=lines.pop();
        for(const line of lines){
          const event=JSON.parse(line);
          if(event.error)throw Error(event.error);
          if(event.tree){tree=event.tree;tree.loading=true;tree.processed=0;tree.total=levels.reduce((s,k)=>s+tree.levels[k].length,0);tree.updated=Date.now();
            timer=setInterval(()=>{if(epoch===generation&&!signal.aborted&&tree?.loading)namingStatus()},5000);
            panel.disabled=level.disabled=false;renderTree()}
          else if(event.done){done=true;tree.loading=false;tree.namingError=event.namingError;namingStatus()}
          else{tree.processed++;tree.updated=Date.now();namingStatus();const n=tree.levels[event.level].find(n=>n.id===event.id);Object.assign(n,{label:event.label,summary:event.summary});
            for(const title of cards.querySelectorAll('[data-topic="'+event.id+'"]')){title.textContent=n.label;title.title=n.summary||''}}
        }
      }}finally{await reader.cancel()}
    }catch(e){if(!signal.aborted&&epoch===generation){if(tree){tree.loading=false;tree.namingError=e.message;namingStatus()}else status.textContent=e.message}}
    finally{clearInterval(timer);if(!signal.aborted&&epoch===generation)panel.disabled=discover.disabled=go.disabled=threshold.disabled=false}
  };
  async function loadSetting(){
    const epoch=++generation;resetTree();panel.disabled=false;cards.replaceChildren();go.disabled=threshold.disabled=true;value.textContent='';
    if(!projects.length)return;
    try{
      const data=await request('topics',{...selectedScope(),action:'saved'});
      if(signal.aborted||epoch!==generation)return;
      savedThreshold=data.threshold;display(data.threshold);go.disabled=threshold.disabled=false;status.textContent='Choose Discover topics or adjust the threshold.';
      if(data.saved)await show(data);else if(workspace)status.textContent='No saved topics for this scope. Choose Discover topics to find related evidence.';
    }catch(e){if(!signal.aborted&&epoch===generation){go.disabled=false;status.textContent=e.message+' Choose Discover topics to retry.'}}
  }
  projects.onchange=()=>{sessionStorage.setItem(scopeKey,projects.value);loadSetting()};
  async function request(op,body){
    const res=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
    const data=await res.json();if(!res.ok)throw Error(data.error||'Request failed ('+res.status+')');return data;
  }
  let savedThreshold
  threshold.onchange=async()=>{
    if(workspace){status.textContent='Choose Discover topics to apply this similarity threshold.';return}
    const epoch=++generation;cards.replaceChildren();projects.disabled=threshold.disabled=go.disabled=true;
    status.textContent='Saving threshold…';
    try{
      await request('topics',{...selectedScope(),action:'set_threshold',threshold:Number(threshold.value)});
      if(!signal.aborted&&epoch===generation){projects.disabled=threshold.disabled=false;form.requestSubmit()}
    }catch(e){
      if(!signal.aborted&&epoch===generation){projects.disabled=false;await loadSetting();if(!signal.aborted)status.textContent=e.message}
    }
  };
  form.onsubmit=event=>{event.preventDefault();void show()};
  async function show(saved){
    const epoch=++generation,scope=selectedScope();
    tree=null;level.disabled=true;
    const active=()=>!signal.aborted && epoch===generation;
    const changed=workspace&&!saved&&!threshold.disabled&&Number(threshold.value)!==savedThreshold;
    go.disabled=true;panel.disabled=true;threshold.disabled=true;cards.replaceChildren();status.textContent='Comparing source evidence…';
    try{
      if(changed){
        const setting=await request('topics',{...scope,action:'set_threshold',threshold:Number(threshold.value)});
        if(!active())return;savedThreshold=setting.threshold;
      }
      const result=saved||await request('topics',scope);if(!active())return;
      savedThreshold=result.threshold;display(result.threshold);threshold.disabled=false;
      const missing=[],mounted=new Map(),pending=new Map(result.topics.filter(t=>!t.summary).map(t=>[t.id,t]));
      let finished=false;
      const list=el('div');
      list.className='topic-results';list.tabIndex=0;
      list.setAttribute('role','region');list.setAttribute('aria-label','Discovered topics');
      const pageSize=30;
      function render(t){
        const card=el('article'),title=el('h3',t.name||'Topic awaiting name'),summary=el('p',t.summary||'Waiting for the LLM description.');
        const count=new Set(t.members.map(m=>m.source)).size;
        const details=el('details');details.append(el('summary',count+(count===1?' independent source · ':' independent sources · ')+t.members.length+(t.members.length===1?' member':' members')));
        details.ontoggle=()=>{
          if(!details.open||details.children.length>1)return;
          for(const m of aggregate(t.members)){
            const section=el('section'),member=el('button',m.label);
            member.onclick=()=>openMember(m.id,m.groups?.[0]||m);
            section.append(member,el('small',[m.project,m.sourceLabel].filter(Boolean).join(' · ')));
            const target=citations(m,section);
            for(const original of m.groups||[m])for(const c of original.evidence){
              const q=el('blockquote',c.excerpt);target.append(q);
              if(workspace){
                const button=el('button','Read source');button.onclick=()=>workspace.openEvidence(original,c);target.append(button);
              }else if(c.chat){
                const a=el('a','Open source passage');a.href='#'+new URLSearchParams({account,chat:c.chat,turn:c.turn,start:c.start,end:c.end});target.append(a);
              }else if(c.fileKey){
                const btn=el('button','Open original file');btn.onclick=()=>openOriginal(m.label,{account,fileKey:c.fileKey});target.append(btn);
              }else{
                const btn=el('button',c.version?'Open source version':'Open source passage');
                btn.onclick=async()=>{
                  try{
                    const x=await request(c.version?'evidence/get':'evidence/passage',{account,project:m.project,...(c.version?{version:c.version}:{passage:c.passage})});
                    q.replaceChildren(el('pre',c.version?JSON.stringify(x.record.payload,null,2):x.excerpt));
                    if(!c.version)q.append(el('small','Part '+x.part+' · characters '+x.first_char+'–'+(x.first_char+x.char_count)));
                  }catch(e){if(active())q.textContent=e.message}
                };target.append(btn);
              }
            }
            details.append(section);
          }
        };
        const edit=el('details');edit.append(el('summary','Edit topic'));
        edit.ontoggle=()=>{
          if(!edit.open||edit.children.length>1)return;
          const editForm=el('form'),action=document.createElement('select'),name=document.createElement('input'),other=document.createElement('select'),members=el('fieldset');
          action.setAttribute('aria-label','Topic action');name.setAttribute('aria-label','Topic name');name.maxLength=42;
          other.setAttribute('aria-label','Merge with');members.append(el('legend','Move selected members into a separate topic'));
          for(const m of t.members){const l=el('label'),box=document.createElement('input');box.type='checkbox';box.value=m.id;l.append(box,m.label);members.append(l)}
          for(const a of ['rename','dismiss','merge','split'])action.add(new Option(a[0].toUpperCase()+a.slice(1),a));
          name.value=t.name||'';
          action.onchange=()=>{
            name.hidden=action.value!=='rename';other.hidden=action.value!=='merge';members.hidden=action.value!=='split';
            if(!other.hidden&&!other.length)for(const o of result.topics)if(o!==t)other.add(new Option(o.name||o.members[0].label,o.id));
          };
          action.onchange();editForm.append(action,name,other,members,el('button','Save topic edit'));edit.append(editForm);
          editForm.onsubmit=async e=>{
            e.preventDefault();
            try{
              await request('topics',{...scope,action:'curate',edit:action.value,id:t.id,name:name.value,other:other.value,
                revision:result.revision,members:[...members.querySelectorAll(':checked')].map(x=>x.value)});
              if(active())form.requestSubmit();
            }catch(err){if(active())status.textContent=err.message}
          };
        };
        card.append(title,summary,...(workspace?[workspace.pin(t)]:[]),details,edit);list.append(card);
        if(!t.summary){
          const retry=el('button','Retry naming');retry.hidden=true;
          summary.setAttribute('aria-live','polite');summary.after(retry);
          async function describe(){
            if(!active()||retry.disabled)return;
            retry.disabled=true;retry.hidden=true;summary.textContent='Naming this topic…';
            try{
              const description=await request('topics',{...scope,action:'describe',id:t.id});
              if(active()){Object.assign(t,description);pending.delete(t.id);title.textContent=description.name;summary.textContent=description.summary}
            }catch(e){
              if(active()){
                title.textContent=t.name||'Unnamed topic';
                summary.textContent=e.message.includes('destination restricted')
                  ? 'Naming failed. Cloud fallback is not approved for this scope. Retry to try the local model again.'
                  : 'Naming failed. '+e.message;
                retry.hidden=false;
              }
            }finally{retry.disabled=false}
          }
          retry.onclick=describe;
          if(result.background){
            summary.textContent=finished?'Description unavailable.':'Description pending.';
            retry.hidden=!finished;
            mounted.set(t.id,{title,summary,retry});
          }else if(workspace&&saved){summary.textContent='Description pending.';retry.textContent='Name topic';retry.hidden=false}else missing.push(describe);
        }
      }
      const range=el('output'),prev=el('button','Previous topics'),next=el('button','Next topics');
      function page(start){
        mounted.clear();list.replaceChildren();
        const end=Math.min(start+pageSize,result.topics.length);
        for(const t of result.topics.slice(start,end))render(t);
        list.scrollTo({top:0,behavior:'instant'});
        range.textContent=(start+1)+'–'+end+' of '+result.topics.length;
        prev.disabled=!start;next.disabled=end===result.topics.length;
        prev.onclick=()=>{page(start-pageSize);list.focus()};
        next.onclick=()=>{page(start+pageSize);list.focus()};
      }
      if(result.topics.length>pageSize){
        const controls=el('div');controls.className='topic-pages';
        controls.append(prev,range,next);cards.append(controls);
      }
      cards.append(list);page(0);
      const coverage=result.topics.length+' topics · '+result.items+(result.items===1?' evidence item · ':' evidence items · ')+result.unclustered+' outside cross-source topics.';
      status.textContent=coverage;
      if(result.background&&pending.size){
        go.disabled=panel.disabled=false;
        let last;
        for(;;){
          const data=await request('topics',{...scope,action:'progress',pending:last?.pending,generation:last?.generation});
          last=data;
          if(!active())return;
          for(const [id,value] of Object.entries(data.names)){
            const t=pending.get(id);
            if(!t)continue;
            t.name=t.custom||value.name;t.summary=value.summary;
            const row=mounted.get(id);
            if(row){row.title.textContent=t.name;row.summary.textContent=t.summary}
            pending.delete(id);mounted.delete(id);
          }
          status.textContent=coverage+' '+(result.topics.length-pending.size)+' named · '+data.pending+' queued · '+data.failed+' failed';
          if(!data.pending||!pending.size){
            finished=true;
            for(const {retry,summary} of mounted.values()){
              summary.textContent='Description unavailable.';retry.hidden=false;
            }
            return;
          }
          await new Promise(resolve=>setTimeout(resolve,last.pending<10?2000:8000));
          if(!active())return;
        }
      }
      for(const [i,describe] of missing.entries()){
        if(!active())return;
        status.textContent=coverage+' Describing '+(i+1)+' of '+missing.length+'…';
        await describe();
      }
      if(active())status.textContent=coverage;
    }catch(e){if(active())status.textContent=e.message+' Use Discover topics to retry.'}
    finally{if(active()){go.disabled=panel.disabled=false;threshold.disabled=savedThreshold==null}}
  };
  void loadSetting();
}
