import {createHash} from 'node:crypto';
import {saveDocument} from './knowledge.mjs';
import {folderDescriptions,filingFor} from './markdown-source.mjs';
import {reserve,storeOriginal} from './file-store.mjs';
import {fileLimit} from './folder-files.mjs';
import {validFolder} from './watched-folders.mjs';

export async function uploadFolderFile(pool,device,b){
  if(!validFolder(b.path)||typeof b.base64!=='string'||b.base64.length>4*Math.ceil(fileLimit/3))throw Object.assign(Error('Invalid file'),{code:400});
  const folderQuery="SELECT folder,origin FROM watched_folders WHERE id=$1 AND device=$2 AND account=$3 AND kind='files' AND enabled AND (SELECT revision::text FROM state WHERE id=1)=$4 AND (scheduled_scan=$5 OR ($5::uuid IS NULL AND NOT EXISTS(SELECT FROM ingest_schedules WHERE account=$3)))";
  const params=[b.folderId,device,b.account,b.revision,b.scanTicket||null];
  const db=await pool.connect();
  try{
    if(!(await db.query(folderQuery,params)).rowCount)throw Object.assign(Error('Folder configuration changed'),{code:409});
    const objectId=await reserve(db);
    await db.query('BEGIN');
    const {rows:[folder]}=await db.query(folderQuery+' FOR SHARE',params);
    if(!folder)throw Object.assign(Error('Folder configuration changed'),{code:409});
    const descriptions=folderDescriptions(b.metadata,new Map([[b.folderId,folder]]));
    const filing=filingFor(b.path,b.folderId,descriptions);
    const id=createHash('sha256').update(JSON.stringify(['watched-file',device,b.folderId,b.path])).digest('hex');
    const bytes=Buffer.from(b.base64,'base64'),title=b.path.split('/').at(-1);
    let text=null;
    if(bytes.length<=1500000&&!bytes.includes(0)){
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{}
    }
    const source={...filing,...folder,device,folderId:b.folderId,path:b.path,present:true,content:text===null?'metadata':'text'};
    await saveDocument(db,{account:b.account,kind:'file',title},{id,url:null,pages:[text??title],links:[]});
    const hash=await storeOriginal(db,b.account,bytes,objectId);
    await db.query('UPDATE documents SET folder_source=$3,original_sha256=$4,original_size=$5,updated=now() WHERE account=$1 AND id=$2',[b.account,id,source,hash,bytes.length]);
    await db.query('COMMIT');return {id};
  }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
}
