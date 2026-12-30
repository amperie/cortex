export const unassigned='Unassigned';

export function permitsProject(settings,calling,target){
  const restricted=settings?.projectAccess;
  if(!restricted)return true;
  const allowed=restricted[calling]??[];
  return target===calling||allowed.includes('*')||allowed.includes(target);
}

export async function searchScopes(db,account,calling,settings={},filter){
  if(filter!=null&&(typeof filter!=='string'||!filter.trim()||filter.length>512))throw Object.assign(Error('Invalid project filter'),{code:400});
  if(filter&&!permitsProject(settings,calling,filter))throw Object.assign(Error('Project outside scope'),{code:403});
  if(filter)return [filter];
  const {rows}=await db.query(`SELECT DISTINCT project FROM hydrated_passages WHERE account=$1 AND current
    UNION SELECT project FROM source_records WHERE account=$1 AND visible
    UNION SELECT project FROM source_import_settings WHERE account=$1 ORDER BY project`,[account]);
  return [...new Set([calling,...rows.map(r=>r.project)])].filter(p=>permitsProject(settings,calling,p));
}
