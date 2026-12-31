import {open,readdir,realpath,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {filesPath} from './watched-folders.mjs';

export const fileLimit=24*1024*1024;
async function readStable(path,limit){
  if(await realpath(path)!==path)throw Error('Aliased file');
  const handle=await open(path);
  try{
    const before=await handle.stat();
    if(!before.isFile()||before.size>limit)throw Error('File exceeds upload limit');
    const bytes=await handle.readFile(),after=await handle.stat();
    if(bytes.length!==before.size||after.mtimeMs!==before.mtimeMs||await realpath(path)!==path)throw Error('File changed during scan');
    return bytes;
  }finally{await handle.close()}
}
export async function syncFiles(inbox,folder,cache,upload,onError=()=>{}){
  const root=await filesPath(inbox,folder.folder);
  let errors=0;
  async function visit(dir,relative,parents){
    if(await realpath(dir)!==dir)throw Error('Aliased folder');
    const entries=await readdir(dir,{withFileTypes:true});
    const descriptor=entries.find(e=>e.isFile()&&e.name.toLowerCase()==='metadata.md');
    if(descriptor){
      const path=relative+descriptor.name;
      try{
        const body=new TextDecoder('utf-8',{fatal:true}).decode(await readStable(join(dir,descriptor.name),1500000));
        parents=[...parents,{folderId:folder.id,path,body}];
      }catch(error){errors++;onError(path,error,'scan');return}
    }
    const context=createHash('sha256').update(JSON.stringify([root,folder.account,folder.origin,parents])).digest('hex');
    for(const entry of entries){
      const path=relative+entry.name,local=join(dir,entry.name);
      let stage="scan";
      try{
        if(entry.isDirectory()){await visit(local,path+'/',parents);continue}
        if(!entry.isFile()||entry===descriptor)continue;
        const info=await stat(local,{bigint:true});
        const signature=[info.ino,info.size,info.mtimeNs,info.ctimeNs,context].join(':');
        const key=JSON.stringify(['watched-file',folder.id,path]);
        if(cache[key]===signature)continue;
        const bytes=await readStable(local,fileLimit);
        stage="upload";
        await upload({folderId:folder.id,path,metadata:parents,base64:bytes.toString('base64')});
        cache[key]=signature;
      }catch(error){errors++;onError(path,error,stage)}
    }
  }
  await visit(root,'',[]);
  return errors;
}
