import {actions,materialize,policyRevision,transaction} from './maintenance.mjs';

const statuses=['pending','approved','denied','stale','reversed'];
const fail=code=>{throw Object.assign(Error('Invalid maintenance review'),{code});};
export async function reviewRequest(pool,scope,b,config){
  const db=await pool.connect(),args=[scope.account,scope.project];
  try{return await transaction(db,async()=>{
    if(b.decision){
      if(!['approve','deny','reverse'].includes(b.decision)||typeof b.fingerprint!=='string')fail(400);
      // Serialize decisions that touch the same record even if they came from separate proposals.
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(args)]);
      const {rows:[row]}=await db.query('SELECT * FROM maintenance_reviews WHERE account=$1 AND project=$2 AND fingerprint=$3 FOR UPDATE',[...args,b.fingerprint]);
      if(!row)fail(404);
      const next={approve:'approved',deny:'denied',reverse:'reversed'}[b.decision];
      if(row.status===next)return {status:next};
      if(row.status!==(next==='reversed'?'approved':'pending'))fail(409);
      let status=next;
      if((row.status==='pending' && row.policy!==policyRevision(scope,config)) || !await materialize(db,scope,row.context))status='stale';
      if(status==='approved'){
        const overlap=await db.query(`SELECT 1 FROM maintenance_reviews m,jsonb_array_elements(m.refs) r
          WHERE account=$1 AND project=$2 AND status='approved' AND $3::jsonb @> jsonb_build_array(r) LIMIT 1`,[...args,JSON.stringify(row.refs)]);
        if(overlap.rowCount)fail(409);
      }
      await db.query('UPDATE maintenance_reviews SET status=$2,decided=now(),reviewer=\'administrator\' WHERE fingerprint=$1',[row.fingerprint,status]);
      return {status};
    }
    const status=b.status||'pending',after=b.after||'',action=b.action||'';
    if(!statuses.includes(status)||typeof after!=='string'||(action&&!Object.hasOwn(actions,action)))fail(400);
    const rows=(await db.query(`SELECT fingerprint,refs,context,action,reason,created,decided,reviewer,status FROM maintenance_reviews
      WHERE account=$1 AND project=$2 AND status=$3 AND fingerprint>$4 AND ($5='' OR action=$5)
      ORDER BY fingerprint LIMIT 21`,[...args,status,after,action])).rows;
    const page=[];
    for(const row of rows.slice(0,20)){
      const context=await materialize(db,scope,row.context);
      const items=context && row.refs.map(ref=>context[row.context.findIndex(c=>c.chat===ref.chat&&c.slot===ref.slot)]);
      delete row.context;
      if(!items && ['approved','pending'].includes(row.status)){
        await db.query("UPDATE maintenance_reviews SET status='stale' WHERE fingerprint=$1",[row.fingerprint]);
        row.status='stale';
      }
      page.push({...row,reason:items?row.reason:'Evidence changed or was withdrawn.',items:items||[],effect:actions[row.action]?.description});
    }
    const {rows:[sweep]}=await db.query(`SELECT s.id,s.started,s.finished,count(i.chat)::int AS total,
      count(i.outcome)::int AS processed,count(*) FILTER(WHERE i.outcome IN ('changed','input_limit'))::int AS skipped,
      count(i.retry_at)::int AS deferred FROM maintenance_sweeps s LEFT JOIN maintenance_items i ON i.sweep=s.id
      WHERE s.account=$1 AND s.project=$2 AND s.lane='full' GROUP BY s.id ORDER BY s.id DESC LIMIT 1`,args);
    return {page,sweep,next:rows.length>20?page.at(-1).fingerprint:null};
  },'READ COMMITTED');}finally{db.release();}
}

export async function applyReviews(db,account,records,links){
  // Historical ingest databases may predate the maintenance migration.
  if(!(await db.query("SELECT to_regclass('maintenance_reviews') AS table")).rows[0].table)return links;
  const {rows}=await db.query("SELECT project,action,refs FROM maintenance_reviews WHERE account=$1 AND status='approved' ORDER BY fingerprint",[account]);
  const hidden=new Set();
  for(const row of rows){
    const items=await materialize(db,{account,project:row.project},row.refs);
    if(!items)continue;
    const ids=items.map(item=>item.recordId);
    if(ids.some(id=>!records.has(id)))continue;
    const effect=actions[row.action]?.effect;
    if(effect==='link'){
      links.push({subject:ids[0],predicate:'conflicts with',object:ids[1],status:'Approved maintenance'});
    }else if(effect==='merge' || effect==='hide'){
      if(effect==='merge'){
        const meta=records.get(ids[1]).metadata;
        (meta.maintenanceEvidence??=[]).push({record:ids[0],citations:items[0].citations});
        if(meta.citations && ids[0].startsWith('knowledge:'))meta.citations.push(...items[0].citations);
        for(const edge of links)if(edge.object===ids[0]&&!links.some(e=>e.subject===edge.subject&&e.object===ids[1]&&e.predicate===edge.predicate))
          links.push({...edge,object:ids[1]});
      }
      hidden.add(ids[0]);records.delete(ids[0]);
    }
  }
  return links.filter(e=>!hidden.has(e.subject)&&!hidden.has(e.object));
}

