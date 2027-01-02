import {randomUUID} from 'node:crypto';
import {discover,hash,independent} from './topic-clusters.mjs';

export async function readEdits(db,scope){
  const {rows}=await db.query(`SELECT member_key,bucket,name FROM topic_edits LEFT JOIN topic_names USING(scope_key,bucket)
    WHERE scope_key=$1 ORDER BY member_key`,[scope]);
  return {version:hash(rows),byMember:new Map(rows.map(r=>[r.member_key,r]))};
}
export function applyEdits(items,edits,threshold,cluster=discover){
  const untouched=[],buckets=new Map();
  for(const m of items){
    const edit=edits.byMember.get(m.stamp);
    if(!edit){untouched.push(m);continue}
    if(edit.bucket){
      if(!buckets.has(edit.bucket))buckets.set(edit.bucket,{members:[],custom:edit.name});
      buckets.get(edit.bucket).members.push(m);
    }
  }
  const merge=groups=>[...groups.map(members=>({members})),
    ...[...buckets.values()].filter(b=>independent(b.members)).map(b=>({...b,members:b.members.sort((a,c)=>a.id.localeCompare(c.id))}))];
  const groups=cluster(untouched,threshold);
  return groups.then?groups.then(merge):merge(groups);
}
export async function curate(control,scope,version,b,topic,clusters){
  const bad=message=>{throw Object.assign(Error(message),{code:400})};
  let groups=[topic.members],name=null;
  if(b.edit==='rename'){
    name=typeof b.name==='string'&&b.name.trim();
    if(!name||Array.from(name).length>42||name.split(/\s+/).length>6)bad('Use 1–6 words and at most 42 characters.');
  }else if(b.edit==='merge'){
    const other=clusters.find(c=>c.id===b.other&&c.id!==topic.id);
    if(!other)bad('Choose another current topic.');
    groups=[[...topic.members,...other.members]];
  }else if(b.edit==='split'){
    if(!Array.isArray(b.members))bad('Select the members to separate.');
    const chosen=new Set(b.members);
    groups=[topic.members.filter(m=>chosen.has(m.id)),topic.members.filter(m=>!chosen.has(m.id))];
    if(!groups.every(independent))bad('Each resulting topic needs evidence from two independent sources.');
  }else if(b.edit!=='dismiss')bad('Unknown topic edit.');
  const db=await control.connect();
  try{
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[scope]);
    if((await readEdits(db,scope)).version!==version || b.revision!==version)
      throw Object.assign(Error('Topics changed. Refresh before editing.'),{code:409});
    for(const group of groups){
      const bucket=b.edit==='dismiss'?null:randomUUID();
      await db.query(`INSERT INTO topic_edits SELECT $1,unnest($2::text[]),$3::uuid ON CONFLICT(scope_key,member_key)
        DO UPDATE SET bucket=excluded.bucket`,[scope,group.map(m=>m.stamp),bucket]);
      if(name)await db.query('INSERT INTO topic_names VALUES($1,$2,$3)',[scope,bucket,name]);
    }
    await db.query('DELETE FROM topic_names n WHERE scope_key=$1 AND NOT EXISTS(SELECT FROM topic_edits e WHERE e.scope_key=n.scope_key AND e.bucket=n.bucket)',[scope]);
    await db.query('COMMIT');return {saved:true};
  }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
}
