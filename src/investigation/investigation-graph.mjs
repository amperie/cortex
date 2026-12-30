import {applyWindow,inWindow} from '../search/time-window.mjs';
import {scopedTransaction} from '../search/evidence.mjs';

const key=s=>s.trim().toLowerCase();
export async function findPaths(from,to,limits,neighbors){
  if(!from.trim()||!to.trim())throw Error('Both graph endpoints are required');
  const queue=[{node:from,seen:[key(from)],steps:[]}],paths=[];
  let expanded=0,truncated=false;
  while(queue.length && paths.length<limits.maxPaths && expanded<limits.maxExpansions){
    const current=queue.shift();
    expanded++;
    const result=await neighbors(current.node);
    truncated ||= result.truncated;
    for(const edge of result.edges){
      if(!edge.evidence?.length)continue;
      const reverse=key(edge.object)===key(current.node);
      const next=reverse?edge.subject:edge.object;
      if(current.seen.includes(key(next)))continue;
      const steps=[...current.steps,{...edge,traversal:reverse?'reverse':'forward'}];
      if(key(next)===key(to)){paths.push(steps);if(paths.length===limits.maxPaths)break}
      else if(steps.length<limits.maxHops && queue.length<limits.maxExpansions)queue.push({node:next,steps,seen:[...current.seen,key(next)]});
      else truncated=true;
    }
  }
  return {from,to,paths,expanded,joinBasis:'Exact case-insensitive entity labels or native IDs. Source predicates retain their original direction.',truncated:truncated||queue.length>0};
}

export function graphSearch(pool,account,projects,from,to,limits,dates={}){
  const cache=new Map();
  return findPaths(from,to,limits,async node=>{
    if(cache.has(key(node)))return cache.get(key(node));
    const edges=[];let truncated=false;
    for(const project of projects){
      const rows=await scopedTransaction(pool,{account,project},async db=>{await applyWindow(db,dates);return (await db.query(`
        WITH facts AS (
          SELECT 'chat' AS kind,id,turn AS part,subject,predicate,object,excerpt FROM turn_links WHERE account=$1
          UNION ALL SELECT 'document',id,page::text,subject,predicate,object,excerpt FROM document_links WHERE account=$1
        )
        SELECT f.subject,f.predicate,f.object,p.project,p.kind AS dataset,p.passage::text AS passage,f.excerpt AS quote,NULL::text AS version,p.event_time,p.time_basis,p.time_precision
        FROM facts f JOIN dated_passages p ON p.account=$1 AND p.project=$2 AND p.current AND ${inWindow('p')}
          AND (p.kind,p.record,p.part)=(f.kind,f.id,f.part) AND strpos(p.excerpt,f.excerpt)>0
        WHERE (lower(f.subject)=lower($3) OR lower(f.object)=lower($3)) AND NOT EXISTS
          (SELECT FROM link_edits e WHERE e.account=$1 AND NOT e.visible AND e.predicate=f.predicate
           AND lower(CASE
             WHEN e.subject LIKE 'doc:%' THEN (SELECT title FROM documents WHERE account=$1 AND id=substr(e.subject,5))
             WHEN e.subject LIKE 'chat:%' THEN (SELECT title FROM chats WHERE account=$1 AND id=substr(e.subject,6))
             ELSE regexp_replace(e.subject,'^(name|project):','') END)=lower(f.subject)
           AND lower(CASE
             WHEN e.object LIKE 'doc:%' THEN (SELECT title FROM documents WHERE account=$1 AND id=substr(e.object,5))
             WHEN e.object LIKE 'chat:%' THEN (SELECT title FROM chats WHERE account=$1 AND id=substr(e.object,6))
             ELSE regexp_replace(e.object,'^(name|project):','') END)=lower(f.object))
        UNION ALL
        SELECT v.native_id,'references run',ref.target,$2,v.source,NULL::text,ref.target,v.version::text,v.event_time,v.time_basis,v.time_precision
        FROM source_records r JOIN dated_source_versions v ON v.version=r.current_version
          AND (v.account,v.project,v.source,v.native_id)=(r.account,r.project,r.source,r.native_id)
        CROSS JOIN LATERAL (VALUES (coalesce(v.payload->>'run_reference',v.payload->>'run'))) AS ref(target)
        WHERE r.account=$1 AND r.project=$2 AND r.visible AND ${inWindow('v')} AND ref.target IS NOT NULL AND ref.target<>v.native_id
          AND lower($3) IN (lower(v.native_id),lower(ref.target))
        ORDER BY 1,2,3,6 LIMIT $4`,[account,project,node,limits.neighborsPerProject+1])).rows});
      truncated ||= rows.length>limits.neighborsPerProject;
      for(const {subject,predicate,object,...source} of rows.slice(0,limits.neighborsPerProject))
        edges.push({subject,predicate,object,evidence:[{...source,...(!source.passage&&{native_id:subject})}]});
    }
    const grouped=new Map();
    for(const edge of edges){
      const identity=JSON.stringify([key(edge.subject),edge.predicate,key(edge.object)]);
      if(grouped.has(identity))grouped.get(identity).evidence.push(...edge.evidence);
      else grouped.set(identity,edge);
    }
    const result={edges:[...grouped.values()],truncated};cache.set(key(node),result);return result;
  });
}
