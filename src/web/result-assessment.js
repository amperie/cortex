function resultAssessment(panel,toggle){
  let generation=0,results;
  function clear(){
    generation++;results=null;panel.hidden=true;panel.replaceChildren();
  }
  async function render(){
    const run=++generation;
    panel.replaceChildren();panel.hidden=!toggle.checked||!results?.hits.length;
    if(panel.hidden)return;
    const {account,project,query,hits,cutoff,open}=results;
    panel.append(el('h3','Assessment'));
    const groups=new Map();
    for(const hit of hits){
      const source=hit.project||project;
      if(!groups.has(source))groups.set(source,new Set());
      groups.get(source).add(hit.passage||hit.version);
    }
    const passages=!!hits[0].passage;
    for(const [source,ids] of groups){
      if(run!==generation)return;
      const section=el('div'),message=el('p','Assessing '+ids.size+' results…');
      if(groups.size>1)section.append(el('h4',source));
      section.append(message);panel.append(section);
      const request=(op,body)=>api('evidence/'+op,{account,project:source,...body});
      try{
        const set=await request('select',passages?{passages:[...ids]}:{versions:[...ids],cutoff});
        if(run!==generation)return;
        if(set.count!==ids.size)throw Error('The displayed evidence changed. Run the search again.');
        const {id}=await request('ask',{selection:set.selection,question:query?.trim()||'What do these results establish?',assess:true});
        while(run===generation){
          const receipt=await request('result',{selection:set.selection,id});
          if(run!==generation)return;
          if(receipt.state==='completed'){
            const r=receipt.result;
            if(!r?.claims?.length)throw Error(r?.model?.reason||'No model answer is available.');
            message.textContent='Evidence support: '+r.assessment;
            for(const claim of r.claims){
              const p=el('p',claim.text);
              for(const ref of claim.citations){
                const link=el('button','['+ref+']');link.onclick=()=>open(ref,passages,source);p.append(' ',link);
              }
              section.append(p);
            }
            break;
          }
          if(!['queued','synthesizing'].includes(receipt.state))throw Error(receipt.reason||receipt.state);
          await new Promise(resolve=>setTimeout(resolve,1200));
        }
      }catch(e){if(run===generation)message.textContent='Assessment unavailable. '+e.message;}
    }
  }
  toggle.onchange=render;
  return {clear,show(account,project,query,hits,cutoff,open){
    results={account,project,query,hits,cutoff,open};return render();
  }};
}
