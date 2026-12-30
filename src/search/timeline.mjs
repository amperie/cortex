import {inWindow,visibleAt} from './time-window.mjs';
const bad=(message,code=400)=>{throw Object.assign(Error(message),{code})};
export async function timeline(db,b,projects){
  const {query='',limit=50,order='oldest'}=b;
  if(typeof query!=='string'||query.length>1000||!Number.isInteger(limit)||limit<1||limit>100||!['oldest','newest'].includes(order))bad('Invalid timeline options');
  let after=null;
  if(b.cursor){
    try{if(typeof b.cursor!=='string'||b.cursor.length>512)throw Error();after=JSON.parse(Buffer.from(b.cursor,'base64url'));}catch{bad('Invalid timeline cursor')}
    if(!Array.isArray(after)||after.length!==3||!Number.isFinite(Date.parse(after[0]))||!['passage','version'].includes(after[1])||!/^\d{1,18}$/.test(after[2]))bad('Invalid timeline cursor');
  }
  let selection=null;
  if(b.selection){
    if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(b.selection))bad('Invalid selection');
    selection=(await db.query('SELECT filters FROM evidence_sets WHERE account=$1 AND project=$2 AND id=$3',[b.account,b.project,b.selection])).rows[0];
    if(!selection)bad('Selection unavailable',404);
  }
  const dir=order==='oldest'?'ASC':'DESC',cmp=order==='oldest'?'>':'<';
  const hits=[],coverage=[];
  for(const project of projects??[b.project]){
    await db.query("SELECT set_config('cortex.project',$1,true)",[project]);
    if(b.includeCoverage===true){
      const {rows}=await db.query(`SELECT source,time_basis,count(*)::int AS events FROM (
        SELECT DISTINCT coalesce(d.kind,p.kind) AS source,p.record,p.part,p.time_basis
        FROM dated_passages p LEFT JOIN documents d ON p.kind IN ('document','document-info','folder-context') AND (d.account,d.id)=(p.account,p.record)
        WHERE p.account=$1 AND p.project=$2 AND p.current AND p.kind<>'structured'
        UNION ALL SELECT r.source,r.native_id,'' AS part,v.time_basis FROM source_records r JOIN dated_source_versions v ON v.version=r.current_version
        WHERE r.account=$1 AND r.project=$2 AND r.visible
      ) sources GROUP BY source,time_basis ORDER BY source,time_basis`,[b.account,project]);
      coverage.push({project,sources:rows});
    }
    const result=await db.query(`WITH events AS (
      SELECT DISTINCT ON(p.record,p.kind,p.part,p.event_time) p.event_time,p.time_basis,p.time_precision,p.first_observed_at,p.project,p.kind,p.record,p.part,'passage' AS ref,p.passage AS id,left(p.excerpt,600) AS excerpt
      FROM dated_passages p WHERE p.account=$1 AND p.project=$2 AND (${visibleAt('p')} OR $4::text[] IS NOT NULL)
        AND (p.kind<>'structured' OR $4::text[] IS NOT NULL) AND ${inWindow('p')} AND ($3='' OR words @@ plainto_tsquery('simple',$3))
        AND ($5::uuid IS NULL OR p.passage::text=ANY($4)) AND ($10::jsonb IS NULL OR
          EXISTS(SELECT FROM jsonb_to_recordset($10) x(passage text,chat text,turn text,"fileKey" text) WHERE x.passage=p.passage::text OR
          (p.kind='chat' AND (p.record,p.part)=(x.chat,x.turn)) OR (p.kind='attachment' AND p.record=x."fileKey")))
      ORDER BY p.record,p.kind,p.part,p.event_time,p.first_char,p.passage
    ), versions AS (
      SELECT v.event_time,v.time_basis,v.time_precision,v.first_observed_at,v.project,v.payload->>'kind' AS kind,v.native_id AS record,'' AS part,'version' AS ref,v.version AS id,v.payload->>'title' AS excerpt
      FROM dated_source_versions v JOIN source_records r USING(account,project,source,native_id)
      WHERE v.account=$1 AND v.project=$2 AND r.visible AND ${inWindow('v')}
        AND (($5::uuid IS NULL AND v.version=CASE WHEN $11::timestamptz IS NULL THEN r.current_version ELSE (
          SELECT CASE WHEN NOT c.withdrawn THEN c.version END FROM source_changes c JOIN source_versions sv ON sv.version=c.version
          WHERE (sv.account,sv.project,sv.source,sv.native_id)=(r.account,r.project,r.source,r.native_id) AND c.observed<=$11 ORDER BY c.observed DESC,c.change_id DESC LIMIT 1) END) OR EXISTS(SELECT FROM evidence_set_members m WHERE m.id=$5 AND m.version=v.version))
        AND ($3='' OR to_tsvector('simple',v.native_id||' '||coalesce(v.payload->>'title','')) @@ plainto_tsquery('simple',$3))
        AND ($10::jsonb IS NULL OR EXISTS(SELECT FROM jsonb_to_recordset($10) x(version text) WHERE v.version::text=x.version))
    ) SELECT *,to_char(event_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS stamp FROM (SELECT * FROM events UNION ALL SELECT * FROM versions) e
      WHERE ($6::timestamptz IS NULL OR (event_time,ref,id)${cmp}($6::timestamptz,$7::text,$8::bigint))
      ORDER BY event_time ${dir},ref ${dir},id ${dir} LIMIT $9`,[b.account,project,query,selection?.filters.passages??null,b.selection??null,...(after??[null,null,null]),limit+1,b.topicRefs?JSON.stringify(b.topicRefs):null,b.knownBy??null]);
    hits.push(...result.rows);
  }
  hits.sort((a,b)=>(a.stamp.localeCompare(b.stamp)||a.ref.localeCompare(b.ref)||(BigInt(a.id)<BigInt(b.id)?-1:1))*(order==='oldest'?1:-1));
  const page=hits.slice(0,limit),last=page.at(-1);
  return {...(b.includeCoverage===true&&{projectCoverage:coverage}),hits:page.map(({ref,id,stamp,...rest})=>({...rest,[ref]:id})),next:hits.length>limit?Buffer.from(JSON.stringify([last.stamp,last.ref,last.id])).toString('base64url'):null};
}
