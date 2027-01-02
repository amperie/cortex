import {storeNoteDeclaration} from './note-declaration.mjs';
import { createHash } from "node:crypto";

const bad = (message, code = 400) => { throw Object.assign(Error(message), { code }); };
const validText = (value, max) => typeof value === "string" && value.trim() && value.length <= max && !value.includes("\0");
export const predicates = ["contains", "builds on", "responds to", "revises", "mentions"];

export async function prepareDocument(b,lookupPdf) {
  if (!validText(b.title, 512)) bad("A title is required");
  let url = null;
  if (b.url) {
    try { url = new URL(b.url); } catch { bad("Invalid URL"); }
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) bad("Invalid source URL");
    url.hash = "";
  }
  let pages;
  let identity,contentDate;
  let links = [];
  if (b.kind === "website") {
    if (!url || !validText(b.text, 1_500_000)) bad("A URL and readable page text are required");
    pages = [b.text]; identity = url.href;
    if (b.links !== undefined) {
      if (!Array.isArray(b.links) || b.links.length > 200) bad("Page link limit is 200");
      links = b.links.flatMap(value => {
        if (!validText(value,2048)) return [];
        try {
          const ref=new URL(value,url);
          ref.hash="";
          return ["http:","https:"].includes(ref.protocol) && !ref.username && !ref.password && ref.href!==url.href ? [ref.href] : [];
        } catch { return []; }
      });
    }
  } else if (b.kind === "pdf") {
    if (!validText(b.base64, 14_000_000)) bad("PDF limit is 10 MB");
    const bytes = Buffer.from(b.base64, "base64");
    if (!bytes.subarray(0, 1024).includes(Buffer.from("%PDF-")) || bytes.length > 10_000_000) bad("Invalid or oversized PDF");
    identity = bytes;
    const id=createHash("sha256").update("pdf").update(bytes).digest("hex");
    const cached=await lookupPdf?.(id);
    if(cached)return {id,bytes,cached,url:url?.href||null};
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false});
    try {
      const pdf = await task.promise;
      const {info}=await pdf.getMetadata().catch(()=>({}));
      const stamp=/^D:(\d{4})(\d{2})?(\d{2})?(?:(\d{2})(\d{2})(\d{2})(Z|[+-]\d{2}'?\d{2}'?))?$/.exec(info?.CreationDate??'');
      if(stamp?.[2]){
        contentDate=stamp[1]+'-'+stamp[2]+(stamp[3]?'-'+stamp[3]:'');
        if(stamp[4])contentDate+='T'+stamp.slice(4,7).join(':')+(stamp[7]==='Z'?'Z':stamp[7].replaceAll("'",'').replace(/(\d{2})(\d{2})$/,'$1:$2'));
        if(!Number.isFinite(Date.parse(contentDate)))contentDate=undefined;
      }
      if (pdf.numPages > 500) bad("PDF limit is 500 pages");
      pages = []; let total = 0;
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const text = content.items.map(item => item.str || "").join(" ").replaceAll("\0", "");
        total += text.length;
        if (total > 1_500_000) bad("PDF text exceeds import limit");
        pages.push(text); page.cleanup();
      }
      if (!pages.some(s => s.trim())) bad("No extractable text; OCR is required");
    } catch (e) { if (e.code === 400) throw e; bad("Unreadable or encrypted PDF"); }
    finally { await task.destroy(); }
    return {id,bytes,pages,links,contentDate,dateBasis:'pdf_creation',url:url?.href||null};
  } else bad("Unknown document type");
  return {id:createHash("sha256").update(b.kind).update(identity).digest("hex"), pages, links:[...new Set(links)], url:url?.href || null};
}

export async function saveDocument(db,b,doc,force=false) {
  const key = [b.account,doc.id];
  const {rowCount}=await db.query(`INSERT INTO documents(account,id,title,url,kind,pages,links) VALUES($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(account,id) DO UPDATE SET title=excluded.title,url=coalesce(excluded.url,documents.url),pages=excluded.pages,links=excluded.links,updated=now()
    WHERE $8 OR (documents.title,documents.url,documents.pages,documents.links) IS DISTINCT FROM
    (excluded.title,coalesce(excluded.url,documents.url),excluded.pages,excluded.links)`,
    [...key,b.title,doc.url,b.kind,JSON.stringify(doc.pages),JSON.stringify(doc.links),force]);
  if(!rowCount)return;
  if(b.kind==='markdown' || ['github','file'].includes(b.kind) && /\.(md|markdown)$/i.test(b.title))await storeNoteDeclaration(db,b.account,doc.id,doc.pages[0]);
  await db.query("DELETE FROM document_links WHERE account=$1 AND id=$2",key);
  await db.query(`INSERT INTO document_links SELECT account,id,ordinality,f.* FROM documents
    CROSS JOIN LATERAL jsonb_array_elements_text(pages) WITH ORDINALITY p(body,ordinality)
    CROSS JOIN LATERAL cortex_link_facts(body) f WHERE account=$1 AND id=$2`,key);
}

function sourcePath(s) {
  if(s?.present!==true)return;
  const text=v=>typeof v==='string'&&v.trim().length>0;
  if(text(s.folderId)){
    const hierarchy=s.filingHierarchy??s.hierarchy;
    const label=s.folderId.startsWith('drive:')?s.folder:s.origin||s.folder;
    if(text(label)&&Array.isArray(hierarchy)&&hierarchy.every(text))
      return {root:'folder:'+s.folderId,label,hierarchy};
  }else if(text(s.repo)&&text(s.project)&&text(s.path)){
    const parts=s.path.split('/');
    if(!parts.every(p=>text(p)&&p!=='.'&&p!=='..'))return;
    if(s.pinned&&!text(s.commit))return;
    const revision=s.pinned?'@'+s.commit:'';
    return {root:'folder:github:'+encodeURIComponent(s.repo+revision),
      label:s.project+revision,hierarchy:parts.slice(0,-1)};
  }
}

export async function graph(db,account) {
  const nodes = new Map(), links = new Map(), aliases = new Map();
  function node(id,label) {
    nodes.set(id,label);
    const key = label.toLowerCase();
    if (!aliases.has(key)) aliases.set(key,new Set());
    aliases.get(key).add(id);
    return id;
  }
  function named(label) {
    const ids = aliases.get(label.toLowerCase());
    return ids?.size === 1 ? [...ids][0] : node("name:"+label.toLowerCase(),label);
  }
  function link(subject,predicate,object,status,evidence) {
    if (subject === object) return;
    const key = JSON.stringify([subject,predicate,object]);
    const edge = links.get(key) || {subject,predicate,object,status,evidence:[]};
    if (status !== "Suggested") edge.status = status;
    if (evidence) edge.evidence.push(evidence);
    links.set(key,edge);
  }
  const eligible = `FROM chats c LEFT JOIN projects p USING(account,project)
    WHERE c.account=$1 AND NOT c.erased AND coalesce(c.choice,'') <> 'skip'
    AND coalesce(p.choice,'') <> 'skip' AND (c.selected_import OR c.choice='include' OR p.choice='include')`;
  for (const c of (await db.query("SELECT c.id,c.project,c.project_name,c.title "+eligible,[account])).rows) {
    node("chat:"+c.id,c.title || c.id);
    if (c.project !== "Unassigned") link(node("project:"+c.project,c.project_name || c.project),"contains","chat:"+c.id,"Source metadata",{source:c.id,text:"Assigned project: "+c.project});
  }
  // A nested workspace directory can establish hierarchy only between observed projects.
  const paths=new Map();
  for(const id of nodes.keys()) if(id.startsWith("project:")) {
    const raw=id.slice(8).replaceAll("\\","/").replace(/\/+$/,"");
    if(raw.startsWith("/") || /^[a-z]:\//i.test(raw)) paths.set(/^[a-z]:/i.test(raw)?raw.toLowerCase():raw,id);
  }
  for(const [path,id] of paths) {
    let parent=path;
    while(parent.lastIndexOf("/")>0) {
      parent=parent.slice(0,parent.lastIndexOf("/"));
      if(paths.has(parent)) {
        link(paths.get(parent),"contains",id,"Source path",{source:"Project directory",text:path});
        break;
      }
    }
  }
  const docs=(await db.query("SELECT id,title,url,links,to_jsonb(documents)->'folder_source' AS source,original_sha256,original_size FROM documents WHERE account=$1",[account])).rows;
  const urls=new Map();
  for (const d of docs) {
    node("doc:"+d.id,d.title);
    const path=sourcePath(d.source);
    if(path){
      const {root,label,hierarchy}=path;
      let parent=node(root,label);
      for(const [i,name] of hierarchy.entries()){
        const child=node(root+'/'+hierarchy.slice(0,i+1).map(encodeURIComponent).join('/'),name);
        link(parent,'contains',child,'Source path');parent=child;
      }
      link(parent,'contains','doc:'+d.id,'Source path');
    }
    if(d.url) {
      if(!urls.has(d.url)) urls.set(d.url,[]);
      urls.get(d.url).push(d.id);
    }
  }
  for(const d of docs) for(const url of d.links) for(const target of urls.get(url) || [])
    link("doc:"+d.id,"mentions","doc:"+target,"Source hyperlink",{source:d.title,url:d.url,text:url});
  const facts = await db.query(`SELECT f.*,c.title,f.turn AS locator,NULL::text AS url FROM turn_links f
    JOIN (SELECT c.id,c.title ${eligible}) c USING(id) WHERE f.account=$1
    UNION ALL SELECT f.account,f.id,NULL,f.subject,f.predicate,f.object,f.excerpt,d.title,
    'page '||f.page,d.url FROM document_links f JOIN documents d USING(account,id) WHERE f.account=$1`,[account]);
  for (const f of facts.rows) {
    const source = (f.turn === null ? "doc:" : "chat:")+f.id;
    const evidence = {source:f.title,locator:f.locator,text:f.excerpt,url:f.url};
    const subject = named(f.subject), object = named(f.object);
    link(subject,f.predicate,object,"Suggested",evidence);
    link(source,"mentions",subject,"Text match",evidence);
    link(source,"mentions",object,"Text match",evidence);
  }
  const files={};
  for(const d of docs) if(d.original_sha256) files["doc:"+d.id]={documentId:d.id,status:"stored",size:d.original_size,sha256:d.original_sha256};
  const attachments=await db.query(`SELECT f.file_key,f.id,f.turn,f.name,f.status,f.sha256,f.size_bytes,t.role,t.body,c.title
    FROM chat_files f JOIN turns t USING(account,id,turn)
    JOIN (SELECT c.id,c.title ${eligible}) c USING(id) WHERE f.account=$1`,[account]);
  for(const f of attachments.rows) {
    const file=node("file:"+f.file_key,f.name);
    const turn=node("turn:"+JSON.stringify([f.id,f.turn]),f.role+" turn · "+f.title);
    const evidence={source:f.title,locator:f.turn,text:f.body.slice(0,500)};
    link("chat:"+f.id,"contains",turn,"Source metadata",evidence);
    link(turn,f.role==="user"?"uploaded":"generated",file,"Source metadata",evidence);
    files[file]={key:f.file_key,status:f.status,size:f.size_bytes,sha256:f.sha256};
  }
  const artifacts=await db.query(`SELECT f.file_key,f.name,f.sha256,k.format,k.points FROM chat_files f
    JOIN (SELECT c.id ${eligible}) c USING(id)
    JOIN artifact_knowledge k ON (k.account,k.sha256)=(f.account,f.sha256)
    WHERE f.account=$1`,[account]);
  for(const f of artifacts.rows){
    const file='file:'+f.file_key;
    if(!files[file])continue;
    files[file].knowledge=f.points;
    for(const p of f.points){
      const locator=p.locator??('line '+p.line);
      const id=node('artifact:'+f.sha256+':'+f.format+':'+locator,p.group+' · '+p.text.trim().slice(0,70));
      link(file,'contains',id,'Original file',{source:f.name,locator,text:p.text});
    }
  }
  const edits = await db.query("SELECT * FROM link_edits WHERE account=$1",[account]);
  for (const e of edits.rows) {
    const key = JSON.stringify([e.subject,e.predicate,e.object]);
    if (!e.visible) { links.delete(key); continue; }
    for (const id of [e.subject,e.object]) if (id.startsWith("name:") && !nodes.has(id)) node(id,id.slice(5));
    if (nodes.has(e.subject) && nodes.has(e.object)) link(e.subject,e.predicate,e.object,"User-confirmed");
  }
  return {nodes:Object.fromEntries(nodes),links:[...links.values()],predicates,files};
}

export async function editLink(db,b) {
  const g = await graph(db,b.account);
  const key = e => [e.subject,e.predicate,e.object];
  const same = (a,c) => key(a).every((x,i)=>x===key(c)[i]);
  const save = (e,visible) => db.query(`INSERT INTO link_edits VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(account,subject,predicate,object) DO UPDATE SET visible=excluded.visible`,[b.account,...key(e),visible]);
  if (b.previous && !g.links.some(e=>same(e,b.previous))) bad("Link changed; refresh first",409);
  if (b.previous) await save(b.previous,false);
  if (b.dismiss && b.previous) return;
  if (!predicates.includes(b.predicate) || b.subject===b.object) bad("Invalid relationship");
  for (const id of [b.subject,b.object])
    if (!validText(id,1024) || !(Object.hasOwn(g.nodes,id) || (id.startsWith("name:") && validText(id.slice(5),160)))) bad("Invalid endpoint");
  if (b.predicate === "contains") {
    const seen=new Set(), queue=[b.object];
    while(queue.length) {
      const id=queue.pop();
      if(id===b.subject) bad("Containment would form a cycle");
      if(seen.has(id)) continue;
      seen.add(id);
      for(const e of g.links) if(e.subject===id && e.predicate==="contains" && e.status!=="Suggested" && !(b.previous && same(e,b.previous))) queue.push(e.object);
    }
  }
  await save(b,true);
}
