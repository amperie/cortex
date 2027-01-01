import {reconstructSections} from './discussions.mjs';
import {unit} from './topic-clusters.mjs';

export async function knowledgeGraph(db,{account,project,query=''},projects,settings){
 if(typeof query!=='string'||query.length>500)throw Object.assign(Error('Use up to 500 characters'),{code:400});
 const indexed=(await db.query("SELECT to_regclass('passage_embeddings') IS NOT NULL AS ok")).rows[0].ok;
 const model=indexed?(process.env.CORTEX_EMBED_REVISION||(await db.query('SELECT min(model) AS model FROM passage_embeddings HAVING count(DISTINCT model)=1')).rows[0]?.model):null;
 const args=[account,projects,query.trim()];
 if(model)args.push(model);
 // Rank only authorized passages. Indexed neighbors can use different vocabulary.
 const semantic=model&&query.trim();
 const {rows}=await db.query(`WITH candidates AS (
   SELECT p.passage,p.project,p.kind,p.record,p.part,p.excerpt,coalesce(c.title,d.title,'') AS title,
    $3<>'' AND (p.words @@ plainto_tsquery('simple',$3) OR strpos(lower(coalesce(c.title,d.title,'')),lower($3))>0
      OR strpos(lower(p.excerpt),lower($3))>0) AS hit
   FROM hydrated_passages p
   LEFT JOIN chats c ON p.kind='chat' AND (c.account,c.id)=(p.account,p.record)
   LEFT JOIN documents d ON p.kind='document' AND (d.account,d.id)=(p.account,p.record)
   WHERE p.account=$1 AND p.project=ANY($2::text[]) AND p.current AND trim(p.excerpt)<>''
     AND (p.kind<>'attachment' OR EXISTS (SELECT FROM chat_files f WHERE f.account=p.account
       AND f.file_key::text=p.record AND f.status='stored' AND f.sha256 IS NOT NULL))
 ), ranked AS (
   SELECT *,
    bool_or(hit) OVER(PARTITION BY kind,record) AS related,
    row_number() OVER(PARTITION BY hit,project ORDER BY passage DESC) AS position FROM candidates
 ), sample AS (
   SELECT r.* FROM ranked r
   ${semantic?`LEFT JOIN passage_embeddings v ON v.passage=r.passage AND v.model=$4
    CROSS JOIN (SELECT avg(m.embedding) AS center FROM ranked h JOIN passage_embeddings m
      ON m.passage=h.passage AND m.model=$4 WHERE h.hit) focus`:''}
   ORDER BY hit DESC,related DESC,${semantic?'CASE WHEN NOT hit THEN v.embedding <=> focus.center END NULLS LAST,':''}position,r.passage DESC LIMIT 120
 )
 SELECT s.passage::text,s.kind,s.project,s.record,s.part,s.title,s.excerpt,s.hit,
 ${model?'e.embedding::text':'NULL'} AS vector FROM sample s
 ${model?'LEFT JOIN passage_embeddings e ON e.passage=s.passage AND e.model=$4':''}
 ORDER BY s.hit DESC,s.related DESC,s.position,s.passage DESC`,args);
 const chats=rows.filter(r=>r.kind==='chat');
 const {segments}=await reconstructSections(db,{account,project},settings,chats.map(r=>({...r,id:r.passage})));
 const byId=new Map(chats.map(r=>[r.passage,r]));
 const leaves=rows.filter(r=>r.kind!=='chat');
 for(const section of segments){
  const hits=section.ids.map(id=>byId.get(id));
  const first=hits[0];
  const vectors=hits.map(h=>unit(JSON.parse(h.vector??'null'))).filter(Boolean);
  const center=vectors.length?vectors[0].map((_,i)=>vectors.reduce((sum,v)=>sum+v[i],0)):null;
  leaves.push({...first,passage:'section:'+section.revision,kind:'discussion',vector:JSON.stringify(center),title:section.question||first.title,
   excerpt:[section.question,section.followUp,section.reply,section.later].filter(Boolean).join('\n'),hit:hits.some(h=>h.hit),
   section:{revision:section.revision,count:section.count,ids:section.ids,
    hits:hits.map(({passage,project,record,part,kind,title,excerpt,hit})=>({passage,project,record,part,kind,title,excerpt,hit}))}});
 }
 const visible=leaves.flatMap(n=>n.section?.hits??[n]);
 return {...graphData(leaves),total:visible.length,matches:visible.filter(n=>n.hit).length};
}

const ignore=new Set('the and for that this with from have was are you your not can how what will would should could there when then they about into been were our has all use using just now'.split(' '));
export function graphData(rows){
 const frequency=new Map();
 const nodes=[...rows].sort((a,b)=>a.passage.localeCompare(b.passage)).map(({vector,total,matches,...r})=>{
  const terms=new Set((r.excerpt.toLowerCase().match(/[\p{L}][\p{L}\d_-]{2,}/gu)||[]).filter(t=>!ignore.has(t)));
  for(const t of terms)frequency.set(t,(frequency.get(t)||0)+1);
  return {...r,terms,vector:unit(JSON.parse(vector??'null')),edges:[]};
 });
 const weight=t=>1+Math.log(nodes.length/frequency.get(t));
 for(const n of nodes)n.norm=Math.sqrt([...n.terms].reduce((a,t)=>a+weight(t)**2,0));
 for(const [i,a] of nodes.entries())for(const b of nodes.slice(i+1)){
  const same=a.kind===b.kind&&a.record===b.record;
  const semantic=a.vector&&b.vector&&a.vector.length===b.vector.length;
  const shared=[...a.terms].filter(t=>b.terms.has(t));
  const score=semantic?a.vector.reduce((s,x,k)=>s+x*b.vector[k],0):
   shared.reduce((s,t)=>s+weight(t)**2,0)/(a.norm*b.norm||1);
  if(!same&&(semantic?score<.48:score<.18||shared.length<2))continue;
  const edge={a:a.passage,b:b.passage,score:same?1:Math.min(1,score),reason:same?'Same source':semantic?'Similar meaning':'Shared words · '+shared.slice(0,3).join(', ')};
  a.edges.push(edge);b.edges.push(edge);
 }
 const links=[...new Set(nodes.flatMap(n=>{
  const ranked=n.edges.sort((a,b)=>b.score-a.score);
  const bridge=ranked.find(e=>e.score<.62);
  return bridge?[...ranked.slice(0,2),bridge]:ranked.slice(0,2);
 }))];
 return {total:rows[0]?.total||0,matches:rows[0]?.matches||0,links,
  nodes:nodes.sort((a,b)=>Number(b.hit)-Number(a.hit)).map(({terms,edges,vector,norm,...n})=>({...n,keywords:[...terms].filter(t=>frequency.get(t)>1).slice(0,12)}))};
}
