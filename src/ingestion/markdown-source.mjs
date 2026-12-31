import {createHash,randomUUID} from 'node:crypto';
import {readdir,open,realpath,stat as pathStat} from 'node:fs/promises';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {inboxPath,validFolder} from './watched-folders.mjs';
import {saveDocument} from './knowledge.mjs';

const extension=/\.(md|markdown)$/i;
const limit=1_500_000;
const digest=text=>createHash('sha256').update(text).digest('hex');
const reject=(message,code=400)=>{throw Object.assign(Error(message),{code})};

async function readNote(file){
  if(await realpath(file)!==file)throw Error('Aliased Markdown path');
  const handle=await open(file);
  try{
    const stat=await handle.stat({bigint:true});
    if(!stat.isFile()||stat.size>limit)throw Error('Invalid Markdown file size');
    const current=await pathStat(file,{bigint:true});
    if(current.dev!==stat.dev||current.ino!==stat.ino||await realpath(file)!==file)throw Error('Markdown path changed during scan');
    const bytes=await handle.readFile();
    const after=await handle.stat({bigint:true});
    if(stat.mtimeNs!==after.mtimeNs||stat.size!==after.size)throw Error('Markdown changed during scan');
    const body=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    if(bytes.length>limit||body.includes('\0'))throw Error('Invalid Markdown text');
    const header=/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(body);
    const explicit=header && /^cortex_id:[ \t]*([A-Za-z0-9_-]{1,128})[ \t]*\r?$/m.exec(header[1]);
    const created=stat.birthtimeMs>0n?stat.birthtime.toISOString():null;
    return {body,created,key:explicit?'note:'+explicit[1]:stat.ino?`${stat.dev}/${stat.ino}/${stat.birthtimeNs}`:null};
  }finally{await handle.close()}
}

export async function syncMarkdown(inbox,folders,call,report,keys=null){
  const only=keys&&new Set(keys),subtrees=keys?.filter(k=>k.endsWith('/'))||[];
  const {token}=await call('markdown-start',{});
  const files=[],paths=new Map(),metadata=[];
  const blocked=[],metadataKeys=new Set();
  let partial=false;
  function failed(path,error){
    if(!report)throw error;
    partial=true;report({state:'failed',item:path,reason:error.message});
  }
  async function visit(root,folderId,prefix=''){
    const dir=join(root,prefix);
    if(await realpath(dir)!==dir)throw Error('Aliased Markdown directory');
    for(const e of await readdir(dir,{withFileTypes:true})){
      const path=prefix?prefix+'/'+e.name:e.name;
      if(only&&!(only.has(path)||subtrees.some(k=>(path+'/').startsWith(k))||e.isDirectory()&&keys.some(k=>k.startsWith(path+'/'))||e.name.toLowerCase()==='metadata.md'))continue;
      if(e.isDirectory()){try{await visit(root,folderId,path)}catch(e){failed(path+'/',e)}continue}
      if(!e.isFile()||!extension.test(e.name))continue;
      const file=join(root,path);
      let note;
      const descriptor=e.name.toLowerCase()==='metadata.md';
      try{
        note=await readNote(file);
        if(report&&descriptor){
          folderDescriptions([{folderId,path,body:note.body}],new Map([[folderId,true]]));
          const key=JSON.stringify([folderId,prefix]);
          if(metadataKeys.has(key))throw Error('Duplicate folder metadata');
          metadataKeys.add(key);
        }
      }catch(e){
        failed(path,e);
        if(descriptor)blocked.push({folderId,prefix:prefix?prefix+'/':''});
        continue;
      }
      const {body,key,created}=note;
      if(e.name.toLowerCase()==='metadata.md'){metadata.push({folderId,path,body,...(created&&{created})});continue}
      const hash=digest(body);
      files.push({folderId,path,key,hash,created});paths.set(hash,file);
    }
  }
  for(const f of folders)await visit(await inboxPath(inbox,f.folder),f.id);
  if(report){
    for(let i=files.length-1;i>=0;i--)if(blocked.some(b=>b.folderId===files[i].folderId&&files[i].path.startsWith(b.prefix))){
      report({state:'deferred',item:files[i].path,reason:'Folder metadata needs repair'});files.splice(i,1);
    }
    const keys=new Set(),duplicates=new Set();
    for(const f of files)if(f.key?.startsWith('note:')){if(keys.has(f.key))duplicates.add(f.key);keys.add(f.key)}
    for(let i=files.length-1;i>=0;i--)if(duplicates.has(files[i].key)){failed(files[i].path,Error('Duplicate cortex_id'));files.splice(i,1)}
  }
  const finish=()=>call('markdown-sync',{token,files,metadata,...((partial||only)&&{partial:true})});
  const {needed}=await finish();
  for(const hash of needed||[]){
    try{
      const {body}=await readNote(paths.get(hash));
      await call('markdown-body',{token,hash,body});
    }catch(e){
      if(!report)throw e;
      for(let i=files.length-1;i>=0;i--)if(files[i].hash===hash){failed(files[i].path,e);files.splice(i,1)}
    }
  }
  if(needed?.length&&(await finish()).needed?.length)throw Error('Markdown scan requires retry');
  if(only)for(const m of metadata)if(only.has(m.path))report({state:'imported',item:m.path});
  if(report)for(const f of files)report({state:'imported',item:f.path});
}

// Reserve all strong matches before trying paths, so a rename into an old name
// cannot steal the other document's identity. Match ambiguous copies separately.
export function matchNotes(files,rows){
  const remaining=new Set(rows),matches=new Map();
  for(const get of [x=>x.key,x=>JSON.stringify([x.folderId,x.path]),x=>x.hash]){
    const index=items=>{
      const map=new Map();
      for(const item of items){const k=get(item);if(k)map.set(k,map.has(k)?null:item)}
      return map;
    };
    const old=index([...remaining].map(r=>r.folder_source)),bySource=new Map([...remaining].map(r=>[r.folder_source,r]));
    for(const [k,file] of index(files.filter(f=>!matches.has(f)))){
      const row=bySource.get(old.get(k));
      if(file&&row){matches.set(file,row);remaining.delete(row)}
    }
  }
  return {matches,remaining};
}

export function folderDescriptions(entries,folders){
  const descriptions=new Map();
  if(!Array.isArray(entries))reject('Invalid folder metadata');
  for(const entry of entries){
    if(!entry || !folders.has(entry.folderId)||!validFolder(entry.path)||entry.path.split('/').at(-1).toLowerCase()!=='metadata.md'||
       typeof entry.body!=='string'||Buffer.byteLength(entry.body)>limit||entry.body.includes('\0'))reject('Invalid folder metadata');
    const {path,body,folderId}=entry;
    const key=JSON.stringify([folderId,...path.split('/').slice(0,-1)]);
    if(descriptions.has(key))reject('Multiple metadata.md files in one folder');
    const fields={},lines=body.replace(/^\uFEFF/,'').split(/\r?\n/);
    const frontMatter=lines[0]==='---';
    const end=frontMatter?lines.indexOf('---',1):lines.length;
    if(end<0)reject('Unclosed metadata header in '+path);
    for(const line of lines.slice(frontMatter?1:0,end)){
      const match=/^(project|idea):[ \t]*(.*)$/i.exec(line);
      if(!match)continue;
      const field=match[1].toLowerCase(),value=match[2].trim();
      if(!value||value.length>512||fields[field])reject('Invalid or repeated '+field+' in '+path);
      fields[field]=value;
    }
    descriptions.set(key,{path,body,...fields,...(entry.created&&{created:entry.created})});
  }
  return descriptions;
}

export function filingFor(path,folderId,descriptions){
  const hierarchy=path.split('/').slice(0,-1),metadata=[];
  let project=hierarchy[0]??null,idea=hierarchy[1]??null;
  for(let i=0;i<=hierarchy.length;i++){
    const entry=descriptions.get(JSON.stringify([folderId,...hierarchy.slice(0,i)]));
    if(!entry)continue;
    metadata.push(entry);
    project=entry.project??project;idea=entry.idea??idea;
  }
  return {hierarchy,project,idea,metadata,filingHierarchy:[project,idea,...hierarchy.slice(2)].filter(Boolean)};
}

export async function markdownRequest(db,device,b,action,onlyFolder=null){
  const scope=[b.account,device];
  if(action==='start'){
    if(!(await db.query("SELECT 1 FROM watched_folders WHERE account=$1 AND device=$2 AND enabled AND kind='markdown' LIMIT 1",scope)).rowCount)reject('No enrolled Markdown folder',403);
    const token=randomUUID();
    await db.query('INSERT INTO markdown_scans VALUES($1,$2,$3) ON CONFLICT(account,device) DO UPDATE SET token=excluded.token',[...scope,token]);
    await db.query('DELETE FROM markdown_staging WHERE account=$1 AND device=$2',scope);
    return {token};
  }
  if(!(await db.query('SELECT 1 FROM markdown_scans WHERE account=$1 AND device=$2 AND token=$3', [...scope,b.token])).rowCount)reject('Scan superseded',409);
  if(action==='body'){
    if(typeof b.body!=='string'||Buffer.byteLength(b.body)>limit||b.body.includes('\0')||digest(b.body)!==b.hash)reject('Markdown changed during scan',409);
    await db.query('INSERT INTO markdown_staging VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[...scope,b.hash,b.body]);
    return {};
  }
  const folders=new Map((await db.query("SELECT id::text,folder,origin,last_markdown_scan FROM watched_folders WHERE account=$1 AND device=$2 AND enabled AND kind='markdown' AND ($3::bigint IS NULL OR id=$3)",[...scope,onlyFolder])).rows.map(f=>[f.id,f]));
  if(!Array.isArray(b.files))reject('Invalid manifest');
  const descriptions=folderDescriptions(b.metadata??[],folders);
  const seen=new Set(),explicit=new Set();
  for(const f of b.files){
    if(!f||!folders.has(f.folderId)||!validFolder(f.path)||!extension.test(f.path)||!(/^[a-f0-9]{64}$/.test(f.hash))||(f.key!==null&&(typeof f.key!=='string'||f.key.length>128)))reject('Invalid Markdown entry');
    if(f.created!=null&&(typeof f.created!=='string'||!/^\d{4}-\d\d-\d\dT.*Z$/.test(f.created)||!Number.isFinite(Date.parse(f.created))))reject('Invalid file creation time');
    if(f.key?.startsWith('note:')){
      if(explicit.has(f.key))reject('Duplicate cortex_id in Markdown folders',409);
      explicit.add(f.key);
    }
    const loc=JSON.stringify([f.folderId,f.path]);if(seen.has(loc))reject('Repeated Markdown path');seen.add(loc);
  }
  const rows=(await db.query("SELECT id,folder_source,(SELECT min(observed) FROM passage_sections s WHERE s.account=documents.account AND s.kind='document' AND s.record=documents.id) AS first_seen FROM documents WHERE account=$1 AND folder_source->>'device'=$2 AND folder_source->>'folderId'=ANY($3::text[])",[...scope,[...folders.keys()]])).rows;
  const {matches,remaining}=matchNotes(b.files,rows);
  const changed=[...new Set(b.files.filter(f=>matches.get(f)?.folder_source.hash!==f.hash).map(f=>f.hash))];
  const staged=(await db.query('SELECT hash FROM markdown_staging WHERE account=$1 AND device=$2 AND hash=ANY($3::text[])',[...scope,changed])).rows;
  const available=new Set(staged.map(r=>r.hash)),needed=changed.filter(h=>!available.has(h));
  if(needed.length)return {needed};
  for(const f of b.files){
    const old=matches.get(f),id=old?.id??randomUUID(),folder=folders.get(f.folderId);
    const title=f.path.split('/').at(-1);
    const filing=filingFor(f.path,f.folderId,descriptions);
    const previous=old?.folder_source;
    const sameFolder=previous?.folderId===f.folderId&&previous.present;
    const created=Date.parse(f.created);
    const plausible=created>0&&created<=Date.now()&&(!folder.last_markdown_scan||created>=folder.last_markdown_scan.getTime());
    const preserved=sameFolder&&previous.folderTime;
    const legacy=sameFolder?old.first_seen:null;
    const folderTime=preserved||legacy?.toISOString()||(plausible?f.created:new Date().toISOString());
    const timeBasis=preserved?previous.timeBasis:legacy||!plausible?'first_seen':'folder_creation';
    const source={folderTime,timeBasis,device,folderId:f.folderId,folder:folder.folder,origin:folder.origin,path:f.path,...filing,key:f.key,hash:f.hash,present:true};
    if(old && isDeepStrictEqual(old.folder_source,source))continue;
    if(old?.folder_source.hash!==f.hash){
      const {rows:[{body}]}=await db.query('SELECT body FROM markdown_staging WHERE account=$1 AND device=$2 AND hash=$3',[...scope,f.hash]);
      await saveDocument(db,{account:b.account,title,kind:'markdown'},{id,pages:[body],links:[],url:null});
    }
    await db.query('UPDATE documents SET folder_source=$3,title=$4,updated=now() WHERE account=$1 AND id=$2 AND folder_source IS DISTINCT FROM $3::jsonb',[b.account,id,source,title]);
  }
  const missing=[...remaining].filter(r=>r.folder_source.present).map(r=>r.id);
  if(missing.length&&!(onlyFolder&&b.partial))await db.query(`UPDATE documents SET folder_source=folder_source||'{"present":false}'::jsonb,updated=now() WHERE account=$1 AND id=ANY($2::text[])`,[b.account,missing]);
  await db.query('DELETE FROM markdown_staging WHERE account=$1 AND device=$2',scope);
  await db.query('UPDATE watched_folders SET last_markdown_scan=now() WHERE account=$1 AND device=$2 AND id=ANY($3::bigint[])',[...scope,[...folders.keys()]]);
  return {saved:b.files.length};
}
