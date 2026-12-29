// Depth is the shortest structural path from a root. Semantic links do not establish parentage.
export function graphHierarchy(records,links){
  const nodes=new Map(records.map(r=>[r.id,r])),children=new Map(),parents=new Map();
  for(const {subject,object,predicate,status} of links){
    if(subject===object || !nodes.has(subject) || !nodes.has(object) || status==='Suggested' ||
       !['contains','uploaded','generated'].includes(predicate))continue;
    if(!children.has(subject))children.set(subject,new Set());
    if(!parents.has(object))parents.set(object,new Set());
    children.get(subject).add(object);parents.get(object).add(subject);
  }
  const levels=[],depth=new Map();
  let frontier=records.filter(r=>!parents.has(r.id) && children.has(r.id));
  while(frontier.length){
    levels.push(frontier);
    for(const r of frontier)depth.set(r.id,levels.length-1);
    const next=new Set();
    for(const r of frontier)for(const id of children.get(r.id)||[])if(!depth.has(id))next.add(id);
    frontier=Array.from(next,id=>nodes.get(id));
  }
  return {nodes,children,levels,depth,unplaced:records.filter(r=>!depth.has(r.id))};
}

export function graphSlice(records,links,nodes,includeNeighbors){
  const selected=new Set(records.map(r=>r.id)),visible=new Set(selected);
  if(includeNeighbors){
    for(const {subject,object} of links){
      if(selected.has(subject) && nodes.has(object))visible.add(object);
      if(selected.has(object) && nodes.has(subject))visible.add(subject);
    }
  }
  return {rows:Array.from(visible,id=>nodes.get(id)),links:links.filter(e=>visible.has(e.subject)&&visible.has(e.object))};
}

// This is a browsing projection over saved groups, not a second copy of their evidence.
export function knowledgeHierarchy(records,links){
  const originals=new Map(records.map(r=>[r.id,r])),owners=new Map();
  for(const e of links){
    if(e.predicate==='contains' && e.subject.startsWith('chat:') && e.object.startsWith('knowledge:')){
      if(!owners.has(e.object))owners.set(e.object,new Set());
      owners.get(e.object).add(e.subject);
    }
  }
  const nodes=new Map(),edges=[];
  const connect=(subject,object)=>edges.push({subject,object,predicate:'contains'});
  const add=(id,label,location,metadata={})=>{if(!nodes.has(id))nodes.set(id,{id,label,location,metadata})};
  for(const g of records.filter(r=>r.id.startsWith('knowledge:'))){
    const projects=new Set(Array.from(owners.get(g.id)||[],id=>originals.get(id)?.metadata?.project||'Unassigned'));
    if(!projects.size)projects.add('Unassigned');
    for(const project of projects){
      const p='project:'+project, category=g.metadata.category||'Uncategorized',c='category:'+JSON.stringify([project,category]);
      add(p,originals.get(p)?.label||project,'Knowledge by project',{project});
      if(!nodes.has(c)){add(c,category,'Knowledge category',{project,category});connect(p,c)}
      connect(c,g.id);
    }
    nodes.set(g.id,g);
    for(const citation of g.metadata.citations||[]){
      const {chat,turn,start,end,excerpt}=citation;
      const id='citation:'+JSON.stringify([chat,turn,start,end]);
      add(id,excerpt||turn,'Cited passage',{citations:[citation]});connect(g.id,id);
    }
  }
  const h=graphHierarchy([...nodes.values()],edges);
  return {...h,links:edges};
}
