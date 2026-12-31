import {readFile, readdir, realpath, stat} from "node:fs/promises";
import {basename, dirname, isAbsolute, relative, resolve, sep} from "node:path";
import {unzipSync} from "fflate";
import {tmpdir} from "node:os";

export const maxFileBytes=24*1024*1024;
const leaf=value=>basename(value.replaceAll("\\","/"));
export function fileRefs(message,text="") {
  const refs=new Map();
  const add=(name,path,id)=>{
    if(typeof path!=="string" && typeof id!=="string" && typeof name!=="string") return;
    const label=leaf(String(name || path || id)).slice(0,512);
    if(label && label!=="." && label!=="..") {
      const ref={name:label,path:typeof path==="string"?path:"",id:typeof id==="string"?id:""};
      refs.set(ref.id || ref.path || label,ref);
    }
  };
  const parts=[...(Array.isArray(message.content)?message.content:message.content?.parts || []),
    ...(message.attachments || []),...(message.metadata?.attachments || []),...(message.files || []),
    ...(message.local_images || [])];
  for(const item of parts) {
    if(typeof item==="string") { if(message.local_images?.includes(item)) add(null,item,null); continue; }
    if(!item || ["text","Text"].includes(item.type)) continue;
    add(item.file_name || item.filename || item.name,item.path || item.file_path || item.asset_pointer,
      item.file_id || item.file_uuid || item.id);
  }
  for(const match of text.matchAll(/\[[^\]\n]*\]\(<?((?:sandbox:\/|[a-z]:[\\/]|\/)[^)>\n]+)>?\)/gi)) {
    let path=match[1]; try {path=decodeURIComponent(path);} catch {}
    add(null,path,null);
  }
  for(const match of text.matchAll(/\[[^\]\n]*\]\(<?([^:)<>\n]+\.(?:md|markdown|mdown|mkd|json|ya?ml|toml))>?\)/gi)){
    let path=match[1];try{path=decodeURIComponent(path);}catch{}
    if(!path.startsWith('/') && !path.split(/[\\/]/).includes('..'))add(null,path,null);
  }
  return [...refs.values()];
}
const inside=(root,file)=>{const part=relative(root,file);return part!=="" && part!==".." && !part.startsWith(".."+sep) && !isAbsolute(part);};
async function localBytes(root,path) {
  try {
    const base=await realpath(root),file=await realpath(resolve(base,path));
    if(!inside(base,file)) return;
    const info=await stat(file);
    if(!info.isFile()) return;
    if(info.size>maxFileBytes) return {status:"too large"};
    const bytes=await readFile(file);
    return bytes.length<=maxFileBytes?{bytes}:{status:"too large"};
  } catch(e) { if(!["ENOENT","ENOTDIR"].includes(e.code)) throw e; }
}
export async function original(ref, context, feed) {
  if(!context || !feed) return {status:"unavailable"};
  const rel=ref.path.replace(/^sandbox:\/mnt\/data\//,"").replaceAll("\\","/");
  const paths=[rel,ref.name].filter(p=>p && !p.includes("..") && !isAbsolute(p) && !p.includes(":"));
  if(context.zip) {
    const entries=[];
    const result=unzipSync(await readFile(context.source),{filter:e=>{
      const name=e.name;
      if(name.startsWith("/") || name.split("/").some(p=>p==="..") || name.endsWith("/")) return false;
      const prefix=dirname(context.entry).replaceAll("\\","/");
      const exact=paths.some(p=>name===p || name===(prefix==="."?"":prefix+"/")+p);
      const id=ref.id || ref.path.replace(/^file-service:\/\//,"");
      const idMatch=id && !id.includes("/") && (leaf(name)===id || leaf(name).startsWith(id+"-"));
      if(!exact && !idMatch) return false;
      entries.push({name,size:e.originalSize});
      return entries.length===1 && e.originalSize<=maxFileBytes;
    }});
    if(entries.length>1) return {status:"unavailable"};
    if(entries.length===1) return entries[0].size>maxFileBytes?{status:"too large"}:{bytes:Buffer.from(result[entries[0].name])};
  } else if(feed.kind!=="codex-local") {
    for(const p of paths) {const data=await localBytes(dirname(context.source),p);if(data)return data;}
    const id=ref.id || ref.path.replace(/^file-service:\/\//,"");
    if(id && /^[\w-]+$/.test(id)) {
      const matches=(await readdir(dirname(context.source))).filter(n=>n===id || n.startsWith(id+"-"));
      if(matches.length===1) return await localBytes(dirname(context.source),matches[0]) || {status:"unavailable"};
    }
  }
  if(feed.kind==="codex-local" && feed.root && isAbsolute(rel)){
    const roots=["attachments","codex-remote-attachments","generated_images"].map(dir=>resolve(feed.root,dir));
    if(/^codex-clipboard-[\da-f-]{36}\.png$/i.test(basename(rel)) && dirname(resolve(rel))===resolve(tmpdir()))roots.push(tmpdir());
    for(const root of roots)if(inside(root,resolve(rel))){
      const data=await localBytes(root,rel);
      if(data)return data;
    }
  }
  // Other local files require explicitly enrolled artifact directories.
  for(const root of feed.attachmentRoots || []) {
    for(const p of [rel,...paths]) { const data=await localBytes(root,p); if(data)return data; }
  }
  return {status:"unavailable"};
}
