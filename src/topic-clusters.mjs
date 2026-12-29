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
export function discover(items,threshold=defaultThreshold){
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
    return buckets.filter(independent).sort((a,b)=>b.length-a.length);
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
  return sets.map(s=>s.map(i=>sorted[i])).filter(independent)
    .map(members=>members.sort((a,b)=>a.id.localeCompare(b.id)))
    .sort((a,b)=>b.length-a.length||a[0].id.localeCompare(b[0].id));
}

export function groupItems(snapshot,project){
  const chats=new Map(snapshot.records.filter(r=>r.id.startsWith('chat:')&&(project===null||r.metadata.project===project)).map(r=>[r.id,r]));
  const owners=new Map(snapshot.links.filter(l=>l.predicate==='contains'&&chats.has(l.subject)&&l.object.startsWith('knowledge:')).map(l=>[l.object,chats.get(l.subject)]));
  return snapshot.records.filter(r=>owners.has(r.id)).flatMap(r=>{
    const chat=owners.get(r.id),citations=r.metadata.citations.filter(c=>c.chat===chat.metadata.id && c.excerpt?.trim());
    if(!citations.length)return [];
    const text=[r.label,...citations.slice(0,3).map(c=>c.excerpt.slice(0,320))].join('\n').slice(0,1500);
    return [{id:r.id,project:chat.metadata.project,source:'chat:'+(chat.metadata.archive?.sha256||chat.metadata.id),sourceLabel:chat.label,label:r.label,text,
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
