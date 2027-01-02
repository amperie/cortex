const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const sourceCount=n=>n+' shared source'+(n===1?'':'s');
const coverage=n=>n.projects.map(p=>p.split(/[\\/]/).filter(Boolean).at(-1)).join(' + ')||'No assigned projects';
function topicLabel(n){
  const title=el('span',n.label);title.dataset.topic=n.id;return title;
}

export function renderTopicGraph(root,tree,level,mixed,mode,state,openMember,aggregate=x=>x,citations=(_,section)=>section){
  const nodes=tree.levels[level].filter(n=>!mixed||n.projects.length>=2),byId=new Map(nodes.map(n=>[n.id,n]));
  const edges=tree.graph[level][mode].filter(e=>byId.has(e.a)&&byId.has(e.b));
  const degree=new Map();
  for(const e of edges)for(const id of [e.a,e.b])degree.set(id,(degree.get(id)||0)+1);
  const focus=byId.get(state.focus)||nodes.slice().sort((a,b)=>(degree.get(b.id)||0)-(degree.get(a.id)||0))[0];
  root.replaceChildren();
  if(!focus){root.append(el('p','No topics match this level and filter.'));return}
  state.focus=focus.id;
  const picker=el('select'),label=el('label','Explore topic ');
  for(const n of nodes){const option=new Option(n.label,n.id);option.dataset.topic=n.id;picker.add(option)}
  picker.value=focus.id;label.append(picker);root.append(label);
  const move=(id,control='select')=>{state.focus=id;renderTopicGraph(root,tree,level,mixed,mode,state,openMember);root.querySelector(control)?.focus()};
  picker.onchange=()=>move(picker.value);
  if(mode==='connectivity'){
    const setting=el('label','Minimum shared sources '),minimum=el('input');
    Object.assign(minimum,{type:'number',min:1,step:1,value:state.minimum||1});
    minimum.onchange=()=>{state.minimum=Math.max(1,Math.trunc(Number(minimum.value))||1);move(focus.id,'input')};
    setting.append(minimum);root.append(setting);
  }
  const neighbors=edges.filter(e=>(e.a===focus.id||e.b===focus.id)&&(mode==='semantic'||e.count>=(state.minimum||1))).sort((a,b)=>mode==='semantic'?b.cosine-a.cosine:b.count-a.count||b.overlap-a.overlap);
  if(!neighbors.length){root.append(el('p',mode==='semantic'?'No positive semantic neighbors in this view.':'No shared sources meet this threshold with another visible topic.'));return}
  const diagram=el('div'),inspector=el('section');
  diagram.className='topic-network';diagram.setAttribute('aria-label','Topic neighborhood');root.append(diagram,inspector);
  const center=el('div');center.className='topic-origin';center.append(topicLabel(focus),el('small',coverage(focus)));diagram.append(center);
  const all=new Map(Object.values(tree.levels).flat().map(n=>[n.id,n]));
  const members=n=>tree.members[n.id]||n.children.flatMap(id=>members(all.get(id)));
  function evidence(n,items){
    const section=el('section');section.append(topicLabel(n));
    for(const m of aggregate(items)){
      const button=el('button',m.label);button.onclick=()=>openMember(m.id,m);
      section.append(button,el('small',m.project||'Unassigned'));
      const target=citations(m,section);
      for(const e of m.evidence)target.append(el('blockquote',e.excerpt));
    }
    return section;
  }
  for(const edge of neighbors){
    const other=byId.get(edge.a===focus.id?edge.b:edge.a),row=el('div'),link=el('button'),target=el('button');
    row.className='topic-connection';link.className='topic-edge';
    link.textContent=mode==='connectivity'?sourceCount(edge.count):edge.cosine.toFixed(3)+' cosine · '+sourceCount(edge.count);
    target.append(topicLabel(other),el('small',coverage(other)));target.onclick=()=>move(other.id);
    link.onclick=()=>{
      inspector.replaceChildren(el('h3',mode==='connectivity'?'Shared-source evidence':'Semantic similarity'));
      inspector.dataset.edge=mode;
      const left=members(focus),right=members(other);
      if(mode==='connectivity'){
        inspector.append(el('p',sourceCount(edge.count)+' · '+new Set(left.map(m=>m.source)).size+' sources in the selected topic, '+new Set(right.map(m=>m.source)).size+' in its neighbor · '+Math.round(100*edge.overlap)+'% overlap.'));
        for(const id of edge.shared){
          const a=left.filter(m=>m.source===id),b=right.filter(m=>m.source===id);
          inspector.append(el('h4',a[0].sourceLabel||id),evidence(focus,a),evidence(other,b));
        }
      }else{
        inspector.append(el('p','Cosine similarity of the evidence centroids: '+edge.cosine.toFixed(3)+'. '+sourceCount(edge.count)+'. Sample evidence from each topic follows.'));
        inspector.append(evidence(focus,left.slice(0,2)),evidence(other,right.slice(0,2)));
      }
    };
    row.append(link,target);diagram.append(row);
  }
}
