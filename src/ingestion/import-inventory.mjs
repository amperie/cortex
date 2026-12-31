const reject=(message,code=400)=>{throw Object.assign(Error(message),{code});};

export async function inventory(pool,params,chatQuery){
  const offset=Number(params.get('offset')??0),kind=params.get('kind')??'',q=params.get('q')??'';
  if(!Number.isSafeInteger(offset)||offset<0||q.length>256||!['','chat','attachment','pdf','website','markdown','google-drive','dataset'].includes(kind))reject('Invalid inventory filter');
  const {rows}=await pool.query(`WITH inventory AS (
    SELECT account,project,'chat' AS kind,id,title,coalesce(feed_kind,'Chat') AS source,effective='include' AS enabled,
      imported AS checked,replay_pending AS pending FROM (${chatQuery}) c WHERE NOT erased
    UNION ALL SELECT f.account,c.project,'attachment',f.file_key::text,f.name,concat(c.title,' · ',f.status),c.effective='include',c.imported,false
      FROM chat_files f JOIN (${chatQuery}) c USING(account,id) WHERE NOT c.erased
    UNION ALL SELECT account,coalesce(to_jsonb(documents)->'folder_source'->>'project','Unassigned'),kind,id,title,
      CASE WHEN kind='markdown' THEN concat_ws(' · ',to_jsonb(documents)->'folder_source'->>'origin',to_jsonb(documents)->'folder_source'->>'folder',to_jsonb(documents)->'folder_source'->>'path',CASE WHEN to_jsonb(documents)->'folder_source'->>'present'='false' THEN 'Last known location' END) WHEN kind='google-drive' AND drive->>'source'='drive-api' THEN 'Google Drive API' ELSE kind END,
      import_enabled,updated,false FROM documents
    UNION ALL SELECT account,project,'dataset',source,coalesce(label,project),source,enabled,NULL,replay_requested IS NOT NULL FROM source_import_settings)
    SELECT * FROM inventory WHERE ($1='' OR kind=$1) AND ($2='' OR strpos(lower(concat_ws(' ',title,account,project,source,id)),lower($2))>0)
    ORDER BY account,kind,project,id LIMIT 51 OFFSET $3`,[kind,q,offset]);
  const feeds=(await pool.query('SELECT device,account,kind,seen,errors,upload_errors FROM feeds ORDER BY account,kind,device')).rows;
  const datasets=(await pool.query('SELECT account,project,source FROM source_import_settings ORDER BY account,project,source')).rows;
  const items=rows.slice(0,50);
  const scopes=Map.groupBy(items.filter(i=>i.kind==='dataset'),i=>JSON.stringify([i.account,i.project]));
  if(!scopes.size)return {items,next:rows.length>50?offset+50:null,feeds,datasets};
  const db=await pool.connect();
  try{
    await db.query('BEGIN');
    for(const group of scopes.values()){
      const scope=[group[0].account,group[0].project];
      await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",scope);
      const coverage=(await db.query('SELECT source,cutoff,records FROM source_coverage WHERE account=$1 AND project=$2',scope)).rows;
      for(const item of group){
        const receipt=coverage.find(r=>r.source===item.id);
        item.checked=receipt?.cutoff;item.records=receipt?.records;
      }
    }
    await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  return {items,next:rows.length>50?offset+50:null,feeds,datasets};
}

export async function importControl(pool,b,chatQuery){
  const {account,project,kind,id,action}=b;
  if(typeof id!=='string'||!id||id.length>1024||!['pause','enable','replay'].includes(action))reject('Invalid import control');
  const db=await pool.connect();
  try{
    await db.query('BEGIN');
    let changed;
    if(kind==='chat' && action==='replay'){
      await db.query('SELECT revision FROM state WHERE id=1 FOR UPDATE');
      changed=await db.query(`UPDATE chats c SET replay_generation=replay_generation+1,replay_pending=true
        WHERE (account,id)=($1,$2) AND EXISTS(SELECT FROM (${chatQuery}) q WHERE (q.account,q.id)=(c.account,c.id) AND q.effective='include')`,[account,id]);
      if(changed.rowCount)await db.query('UPDATE state SET revision=revision+1 WHERE id=1');
    }else if(kind==='dataset'){
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended(jsonb_build_array($1::text,$2::text)::text,0))',[account,project]);
      changed=await db.query(`UPDATE source_import_settings SET enabled=($4<>'pause'),
        replay_requested=CASE WHEN $4='replay' THEN now() ELSE NULL END
        WHERE account=$1 AND project=$2 AND source=$3 AND ($4<>'replay' OR enabled)`,[account,project,id,action]);
    }else if(['pdf','website'].includes(kind) && action!=='replay'){
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['document',account,id])]);
      changed=await db.query('UPDATE documents SET import_enabled=$4 WHERE account=$1 AND id=$2 AND kind=$3',[account,id,kind,action==='enable']);
    }else reject('Unsupported import action');
    if(!changed.rowCount)reject('Source unavailable or paused',409);
    await db.query('COMMIT');
    return {queued:action==='replay'};
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
