import {noteTypes} from './note-declaration.mjs';
import {realpath} from 'node:fs/promises';
import {isAbsolute,relative,resolve,sep} from 'node:path';

export function validFolder(folder){
  return typeof folder==='string' && folder.length<=512 &&
    folder.split('/').every(part=>part.trim()===part && part && part!=='.' && part!=='..' && !/[\\:\x00-\x1f]/.test(part));
}
// Absolute enrollment applies only to an administrator-selected Windows files root.
export function watchedPath(kind,input){
  if(typeof input!=='string')return null;
  const path=input.replaceAll('\\','/').replace(/\/$/,'');
  const drive=/^[a-z]:\//i.test(path);
  const tail=drive?path.slice(3):path;
  if(!validFolder(tail)||path.length>512)return null;
  if(!drive)return path;
  if(kind!=='files'||tail.split('/').some(p=>/[<>"|?*]|[. ]$/.test(p)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(p)))return null;
  return path[0].toUpperCase()+path.slice(1);
}
export async function filesPath(root,folder){
  if(!/^[a-z]:\//i.test(folder))return inboxPath(root,folder);
  if(process.platform!=='win32'||watchedPath('files',folder)!==folder)throw Error('Invalid Windows file folder');
  const path=resolve(folder),actual=await realpath(path);
  if(relative(path,actual))throw Error('Watched folder aliases are unsupported');
  return actual;
}
export async function inboxPath(root,folder){
  if(!isAbsolute(root)||!validFolder(folder))throw Error('Invalid inbox path');
  const base=await realpath(root),target=await realpath(resolve(base,folder)),rel=relative(base,target);
  if(!rel||rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel))throw Error('Folder outside worker inbox');
  if(relative(resolve(base,folder),target))throw Error('Watched folder aliases are unsupported');
  return target;
}
export const folderFields='id::text,device,account,kind,folder,enabled,checked,errors,upload_errors,origin,default_content_type';
export async function saveFolder(pool,devices,b){
  const reject=(code,message)=>{throw Object.assign(Error(message),{code})};
  const type=b?.default_content_type;
  if(type!=null&&!noteTypes.includes(type))reject(400,'Invalid default content type');
  if(b?.action){
    if(!['preview-default','set-default'].includes(b.action)||!Object.hasOwn(b,'default_content_type')||!/^\d+$/.test(b.id)||typeof b.account!=='string')reject(400,'Invalid folder action');
    const args=[b.account,b.id];
    const {rows:[folder]}=await pool.query("SELECT device,kind,default_content_type FROM watched_folders WHERE account=$1 AND id=$2",args);
    if(!folder||!['files','markdown'].includes(folder.kind)||!devices[folder.device]?.accounts?.includes(b.account))reject(404,'Unknown watched folder');
    if(b.action==='set-default'){
      const result=await pool.query('UPDATE watched_folders SET default_content_type=$3 WHERE account=$1 AND id=$2 AND device=$4 AND kind=$5 AND (NOT $6::boolean OR default_content_type IS NOT DISTINCT FROM $7) RETURNING id::text,default_content_type',[...args,type,folder.device,folder.kind,Object.hasOwn(b,'previous_content_type'),b.previous_content_type??null]);
      if(!result.rowCount)reject(409,'Folder changed; preview again');return result.rows[0];
    }
    const {rows:[preview]}=await pool.query(`SELECT count(*)::int AS affected FROM classified_documents c JOIN documents d USING(account,id)
      WHERE c.account=$1 AND d.folder_source->>'folderId'=$2::text AND d.folder_source->>'device'=$4 AND c.coverage='text'
      AND c.basis IN ('source_kind','folder_default') AND c.content_type IS DISTINCT FROM coalesce($3,CASE WHEN d.kind='markdown' OR d.title ~* '\\.(md|markdown)$' THEN 'note' ELSE 'unclassified' END)`,[...args,type,folder.device]);
    return {...preview,previous_content_type:folder.default_content_type};
  }
  const folder=watchedPath(b?.kind,b?.folder);
  if(!folder)reject(400,'Enter an inbox-relative folder, or a Windows drive folder for Files and folder metadata');
  if(!b || typeof b.enabled!=='boolean'||typeof (b.origin??'')!=='string'||(b.origin??'').length>1024||!['files','markdown','claude-export','chatgpt-export'].includes(b.kind)||
    (b.id!=null&&!/^[1-9]\d*$/.test(b.id)))reject(400,'Invalid watched folder');
  if(!Object.hasOwn(devices,b.device)||devices[b.device].documentImport||!devices[b.device].accounts.includes(b.account))reject(403,'Worker is not enrolled for this workspace');
  const db=await pool.connect();
  try{
    await db.query('BEGIN');
    await db.query('SELECT revision FROM state WHERE id=1 FOR UPDATE');
    const siblings=(await db.query('SELECT id::text,folder FROM watched_folders WHERE device=$1',[b.device])).rows;
    const requested=folder.toLowerCase();
    if(siblings.some(s=>{
      const existing=s.folder.toLowerCase();
      return s.id!==String(b.id) && (existing===requested || existing.startsWith(requested+'/') || requested.startsWith(existing+'/'));
    }))
      reject(409,'This folder overlaps another watched folder');
    const args=[b.device,b.account,b.kind,folder,b.enabled,b.origin??''];
    const result=b.id==null?await db.query('INSERT INTO watched_folders(device,account,kind,folder,enabled,origin) VALUES($1,$2,$3,$4,$5,$6) RETURNING id::text',args):
      await db.query('UPDATE watched_folders SET device=$1,account=$2,kind=$3,folder=$4,enabled=$5,origin=$6,checked=NULL,errors=NULL,upload_errors=NULL,scheduled_scan=NULL WHERE id=$7 RETURNING id::text',[...args,b.id]);
    if(!result.rowCount)reject(404,'Unknown watched folder');
    if(Object.hasOwn(b,'default_content_type')){
      if(type!=null&&!['files','markdown'].includes(b.kind))reject(400,'Only document folders can have a default content type');
      await db.query('UPDATE watched_folders SET default_content_type=$1 WHERE id=$2',[type,result.rows[0].id]);
    }
    await db.query('UPDATE state SET revision=revision+1 WHERE id=1');
    await db.query('COMMIT');return result.rows[0];
  }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
}
