import {createHash} from 'node:crypto';
export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function unit(values){
  if(!Array.isArray(values)||!values.length||values.some(n=>!Number.isFinite(n)))return null;
  const length=Math.hypot(...values);return Number.isFinite(length)&&length>0?values.map(n=>n/length):null;
}
export function independent(members){
  const key=m=>m.evidence?.[0]?.excerpt?.trim().replace(/\s+/g,' ').toLowerCase()||m.id;
  return members.some(a=>members.some(b=>a.source!==b.source&&key(a)!==key(b)));
}

// Exact cosine pilot. Merge only when every pair meets the threshold, preventing similarity chains.
export const defaultThreshold=0.62;
export function discover(items,threshold=defaultThreshold,keep=independent){
  const sorted=items.filter(x=>x.vector).toSorted((a,b)=>a.id.localeCompare(b.id));
  // Avoid a quadratic distance matrix for large workspaces. Compare across the entire
  // scope and retain the same minimum pairwise similarity guarantee in each bucket.
  if(sorted.length>512){
    const buckets=[];
    for(const m of sorted){
      let best=null,score=-Infinity;
      for(const bucket of buckets){
        let minimum=Infinity;
        for(const other of bucket){
          let dot=0;for(let k=0;k<m.vector.length;k++)dot+=m.vector[k]*other.vector[k];
          minimum=Math.min(minimum,dot);if(minimum<threshold||minimum<=score)break;
        }
        if(minimum>=threshold&&minimum>score){best=bucket;score=minimum}
      }
      if(best)best.push(m);else buckets.push([m]);
    }
    return buckets.filter(keep).sort((a,b)=>b.length-a.length);
  }
  const sets=sorted.map((_,i)=>[i]),owner=sorted.map((_,i)=>i),pairs=[],similarities=sorted.map(()=>new Float64Array(sorted.length));
  for(let i=0;i<sorted.length;i++)for(let j=0;j<i;j++){
    const a=sorted[i].vector,b=sorted[j].vector;
    if(a.length!==b.length)throw Error('Vector dimensions differ');
    let score=0;for(let k=0;k<a.length;k++)score+=a[k]*b[k];
    similarities[i][j]=similarities[j][i]=score;
    if(score>=threshold)pairs.push({i,j,score});
  }
  pairs.sort((a,b)=>b.score-a.score);
  for(const {i,j} of pairs){
    const a=owner[i],b=owner[j];if(a===b)continue;
    if(!sets[a].every(x=>sets[b].every(y=>similarities[x][y]>=threshold)))continue;
    for(const x of sets[b])owner[x]=a;
    sets[a].push(...sets[b]);sets[b]=[];
  }
  return sets.map(s=>s.map(i=>sorted[i])).filter(keep)
    .map(members=>members.sort((a,b)=>a.id.localeCompare(b.id)))
    .sort((a,b)=>b.length-a.length||a[0].id.localeCompare(b[0].id));
}

// Parent similarity compares normalized centroids of the underlying evidence,
// so a small child cluster does not outweigh a much larger sibling.
function provisionalLabel(members){
  const counts=new Map();
  const common=/^(?:the|and|for|this|that|with|from|into|then|will|current|using|about|have|what|work|chat|check|look|use|how|are|can|you|your|all|changes|need|these|those|repo|going|first|make|it's)$/i;
  for(const m of members){
    const title=m.sourceLabel||m.label||'';
    const words=new Map();
    for(const word of title.match(/[\p{L}][\p{L}\p{N}_-]{2,30}/gu)||[]){
      if(!common.test(word))words.set(word.toLowerCase(),word);
    }
    for(const [key,word] of words){
      const entry=counts.get(key)||{word,count:0};
      entry.count++;counts.set(key,entry);
    }
  }
  return [...counts.values()].sort((a,b)=>b.count-a.count).slice(0,3).map(e=>e.word).join(' · ')||'Related sources';
}
export function hierarchy(leaves,thresholds,graph){
  const tiers={narrow:[],middle:[],broad:[]};
  let current=leaves.map(({id,members,custom,name})=>{
    const total=Array(members[0].vector.length).fill(0);
    for(const m of members)for(let i=0;i<total.length;i++)total[i]+=m.vector[i];
    const node={id,label:custom||name||provisionalLabel(members),count:members.length};
    tiers.narrow.push(node);
    return {...node,total,vector:unit(total),sources:new Set(members.map(m=>m.source))};
  });
  if(graph)graph.narrow=topicEdges(current);
  for(const level of ['middle','broad']){
    const groups=discover(current,thresholds[level],g=>g.length>0);
    for(const item of current)if(!item.vector)groups.push([item]);
    current=groups.map(group=>{
      const children=group.map(x=>x.id).sort(),id=hash([level,children]);
      const total=group[0].total.map((_,i)=>group.reduce((n,x)=>n+x.total[i],0));
      const label=group.length===1?group[0].label:provisionalLabel(group);
      const node={id,label,count:group.reduce((n,x)=>n+x.count,0),children};
      tiers[level].push(node);return {...node,total,vector:unit(total),sources:new Set(group.flatMap(x=>[...x.sources]))};
    });
    if(graph)graph[level]=topicEdges(current);
  }
  return tiers;
}

export function topicEdges(nodes){
  const connected=[],nearest=nodes.map(()=>[]);
  const owners=new Map(),overlaps=nodes.map(()=>new Map());
  for(const [i,n] of nodes.entries())for(const source of n.sources){
    if(!owners.has(source))owners.set(source,[]);
    const previous=owners.get(source);
    for(const j of previous){
      if(!overlaps[j].has(i))overlaps[j].set(i,[]);
      overlaps[j].get(i).push(source);
    }
    previous.push(i);
  }
  function offer(list,edge){
    list.push(edge);list.sort((a,b)=>b.cosine-a.cosine||a.a.localeCompare(b.a)||a.b.localeCompare(b.b));
    if(list.length>5)list.pop();
  }
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
    const x=nodes[i],y=nodes[j],shared=overlaps[i].get(j)||[];
    const edge={a:x.id,b:y.id,count:shared.length,overlap:shared.length/(x.sources.size+y.sources.size-shared.length),shared};
    if(shared.length)connected.push(edge);
    if(!x.vector||!y.vector)continue;
    const cosine=x.vector.reduce((sum,v,k)=>sum+v*y.vector[k],0);
    if(cosine>0){edge.cosine=Math.min(1,cosine);offer(nearest[i],edge);offer(nearest[j],edge)}
  }
  return {connectivity:connected,semantic:[...new Set(nearest.flat())]};
}

// Keep decisions and measured outcomes even when they discuss a repository operation.
export function useful(text){
  const t=text?.trim();
  if(!t)return false;
  if(/\b(?:because|root cause|regression|vulnerability|decided|failed due to|fixes|trade-?off|benchmark|latency|throughput)\b/i.test(t))return true;
  if(/^(?:ok(?:ay)?|yes|no|thanks|continue|go ahead|keep going|done)[.! ]*$/i.test(t))return false;
  return !(/\b(?:merg(?:e[ds]?|ing)|push(?:ed|ing)?|commit(?:ted|ting)?|rebas(?:e[ds]?|ing)|fast-forward|git (?:status|pull|fetch|checkout)|branch (?:state|position)|switching to .?main)\b/i.test(t)
    && (/\b(?:branch|repo|git|main|origin|remote|fast-forward|commits?|pull request|PR)\b/i.test(t)||/^(?:please )?(?:push|commit|merge|rebase)(?: and (?:push|commit|merge|rebase))?[.! ]*$/i.test(t))
    && (t.length<240||/^(?:I[’'](?:ll|m)|Now |The (?:branch|merge)|git )/i.test(t)));
}

export function originalChat({feed_kind,archive,id}){
  if(typeof id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))return;
  switch(feed_kind||archive?.source){
    case 'chatgpt-export':return {label:'Open in ChatGPT',url:'https://chatgpt.com/c/'+id};
    case 'claude-export':return {label:'Open in Claude',url:'https://claude.ai/chat/'+id};
  }
}

export function groupItems(snapshot,project){
  const chats=new Map(snapshot.records.filter(r=>r.id.startsWith('chat:')&&(project===null||r.metadata.project===project)).map(r=>[r.id,r]));
  const owners=new Map(snapshot.links.filter(l=>l.predicate==='contains'&&chats.has(l.subject)&&l.object.startsWith('knowledge:')).map(l=>[l.object,chats.get(l.subject)]));
  return snapshot.records.filter(r=>owners.has(r.id)).flatMap(r=>{
    const chat=owners.get(r.id),citations=r.metadata.citations.filter(c=>c.chat===chat.metadata.id && useful(c.excerpt));
    if(!citations.length)return [];
    const label=useful(r.label)?r.label:chat.label;
    const text=[label,...citations.slice(0,3).map(c=>c.excerpt.slice(0,320))].join('\n').slice(0,1500);
    return [{id:r.id,project:chat.metadata.project,source:'chat:'+(chat.metadata.archive?.sha256||chat.metadata.id),original:originalChat(chat.metadata),sourceLabel:chat.label,label,text,
      evidence:citations.map(c=>({chat:c.chat,turn:c.turn,start:c.start,end:c.end,excerpt:c.excerpt}))}];
  });
}

export async function documentItems(pool,account,project,model,ids=null){
  const exists=await pool.query("SELECT to_regclass('passage_embeddings') IS NOT NULL AS ok");
  const indexed=exists.rows[0].ok;
  // Pick a real indexed passage per document. Never infer project membership from the title.
  const result=await pool.query(`SELECT DISTINCT ON (p.record) p.record,p.project,p.passage::text,p.excerpt,d.title,
    coalesce(d.original_sha256,d.drive->>'sha256',d.drive->>'fileId',d.id) AS identity,${indexed?'CASE WHEN $4::text[] IS NULL THEN e.embedding::text END':'NULL::text'} AS vector
    FROM hydrated_passages p ${indexed?'LEFT JOIN passage_embeddings e ON e.passage=p.passage AND e.model=$3':''}
    JOIN documents d ON (d.account,d.id)=(p.account,p.record)
    WHERE p.account=$1 AND ($2::text IS NULL OR p.project=$2) AND p.kind='document' AND p.current AND d.import_enabled AND $3::text IS NOT NULL
      AND ($4::text[] IS NULL OR p.record=ANY($4)) AND length(trim(p.excerpt))>=60 ORDER BY p.record,p.passage::bigint`,[account,project,model,ids]);
  return result.rows.map(r=>({id:'doc:'+r.record,project:r.project,source:'document:'+r.identity,sourceLabel:r.title,label:r.title,text:r.excerpt,
    vector:unit(JSON.parse(r.vector)),evidence:[{passage:r.passage,excerpt:r.excerpt}]}));
}
