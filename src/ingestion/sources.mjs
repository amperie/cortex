import {createZstdDecompress} from "node:zlib";
import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { unzipSync } from "fflate";
import { createInterface } from "node:readline";
import { join, basename, isAbsolute, resolve } from "node:path";
import { homedir } from "node:os";
import { fileRefs } from "./attachments.mjs";

export async function* files(root, accept) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) yield* files(path, accept);
    else if (entry.isFile() && accept(entry.name)) yield path;
  }
}
export async function codex(path) {
  let meta;
  const patches=new Map(), outputs=[];
  const turns = [],
    completed = [];
  let line = 0;
  for await (const raw of createInterface({
    input: path.endsWith(".zst")?createReadStream(path).pipe(createZstdDecompress()):createReadStream(path),
    crlfDelay: Infinity,
  })) {
    line++;
    if (!raw.trim()) continue;
    const {type,payload:p,timestamp}=JSON.parse(raw);
    const clock=typeof timestamp==='string'&&Number.isFinite(Date.parse(timestamp))?{at:new Date(timestamp).toISOString()}:{};
    if(type==='response_item' && p?.type==='custom_tool_call' && p.name==='apply_patch' && typeof p.input==='string'){
      const paths=[...p.input.matchAll(/^\*\*\* (?:Add File|Update File|Move to): (.+\.(?:md|markdown|mdown|mkd|json|ya?ml|toml))\r?$/gim)].map(m=>m[1].trim());
      if(paths.length && p.call_id)patches.set(p.call_id,paths);
    }
    if(type==='response_item' && p?.type==='custom_tool_call_output' && patches.has(p.call_id)){
      const paths=patches.get(p.call_id);
      patches.delete(p.call_id);
      const result=typeof p.output==='string'?p.output:JSON.stringify(p.output);
      if(/Success\. Updated the following files|["']exit_code["']\s*:\s*0/.test(result||'')){
        outputs.push({...clock,id:'artifact-'+p.call_id,role:'assistant',text:'Generated project files.',
          attachments:paths.map(path=>({name:basename(path),path:!isAbsolute(path)&&meta?.cwd?resolve(meta.cwd,path):path,id:''}))});
      }
    }
    if (type === "session_meta" && !meta) {
      meta = p;
      if (meta.source?.subagent?.other === "guardian" || meta.source?.subagent === "guardian") return null;
    }
    const item = type === "event_msg" && p?.type === "item_completed" && p.item;
    if (
      item &&
      (item.type === "UserMessage" ||
        (item.type === "AgentMessage" && item.phase !== "analysis"))
    ) {
      const text = item.content
        ?.filter((x) => ["text", "Text"].includes(x.type))
        .map((x) => x.text)
        .join("\n");
      const attachments=fileRefs(item,text);
      if (text || attachments.length)
        completed.push({...clock,
          id: item.id || String(line),
          role: item.type === "UserMessage" ? "user" : "assistant",
          text:text || "[File attachment]",
          ...(attachments.length && {attachments}),
        });
    }
    if (
      type !== "event_msg" ||
      !["user_message", "agent_message"].includes(p?.type) ||
      (p.type === "agent_message" && p.phase === "analysis") ||
      typeof p.message !== "string" ||
      (!p.message && !fileRefs(p).length)
    )
      continue;
    turns.push({...clock,
      id: String(line),
      role: p.type === "user_message" ? "user" : "assistant",
      text: p.message || "[File attachment]",
      attachments:fileRefs(p,p.message),
    });
  }
  if (!meta?.id) throw Error("Missing session metadata");
  // Some Codex versions emit file paths on the legacy event and the stable turn ID on completion.
  if(completed.length) for(const turn of completed) {
    const matches=turns.filter(t=>t.role===turn.role && t.text===turn.text && t.attachments?.length);
    if(matches.length===1 && !turn.attachments?.length) turn.attachments=matches[0].attachments;
  }
  return {
    id: meta.id,
    project: meta.cwd || "Unassigned",
    title: (meta.thread_name || meta.title || "Codex session "+meta.id).slice(0,1024),
    turns: [...(completed.length ? completed : turns),...outputs],
  };
}
export function exported(records, kind) {
  if (!Array.isArray(records)) throw Error("Expected conversations array");
  return records.map((c) => {
    const claude = kind === "claude-export";
    const id = claude ? c.uuid : c.conversation_id || c.id;
    if (!id || (claude ? !Array.isArray(c.chat_messages) : !c.mapping))
      throw Error("Unrecognized conversation format");
    const messages = claude
      ? c.chat_messages
      : Object.values(c.mapping)
          .map((n) => n.message && { ...n.message, parent_id: n.parent })
          .filter(Boolean);
    const turns = [];
    for (const m of messages) {
      const role = claude
        ? m.sender === "human"
          ? "user"
          : m.sender
        : m.author?.role;
      if (
        !["user", "assistant"].includes(role) ||
        m.metadata?.is_visually_hidden_from_conversation ||
        (m.recipient && m.recipient !== "all") ||
        ["analysis", "commentary"].includes(m.channel) ||
        ["thoughts","reasoning_recap"].includes(m.content?.content_type)
      )
        continue;
      const text = claude
        ? m.text ||
          m.content
            ?.filter((x) => x.type === "text")
            .map((x) => x.text)
            .join("\n")
        : m.content?.parts?.filter((x) => typeof x === "string").join("\n");
      const attachments=fileRefs(m,text);
      if (!text && !attachments.length) continue;
      const mid = claude ? m.uuid : m.id;
      if (!mid) throw Error("Missing message identity");
      const at =
        m.updated_at || m.created_at || (m.update_time || m.create_time) * 1000;
      const time = at ? new Date(at) : null;
      const created=m.created_at||(m.create_time?m.create_time*1000:null);
      turns.push({
        id: mid,
        ...(created&&Number.isFinite(new Date(created).getTime())&&{createdAt:new Date(created).toISOString()}),
        role,
        text:text || "[File attachment]",
        ...(attachments.length && {attachments}),
        ...(time &&
          !Number.isNaN(time.valueOf()) && { at: time.toISOString() }),
        ...(m.parent_id && { parent: m.parent_id }),
      });
    }
    return {
      id,
      project: c.project_uuid || "Unassigned",
      title: c.name || c.title || "Conversation "+id,
      turns,
    };
  });
}
async function* libraryFiles(root, accept) {
  const entries=await readdir(root,{withFileTypes:true});
  for(const name of ["sessions","archived_sessions"])
    if(entries.some(entry=>entry.name===name && entry.isDirectory()))
      for await(const path of files(join(root,name),accept)) yield {path,archived:name==="archived_sessions"};
}
async function sessionHeader(path){
  const raw=createReadStream(path);
  const stream=path.endsWith(".zst")?raw.pipe(createZstdDecompress()):raw;
  try {
    for await(const line of createInterface({input:stream,crlfDelay:Infinity})){
      if(!line.trim())continue;
      const {type,payload}=JSON.parse(line);
      if(type!=="session_meta")continue;
      if(!payload?.id||payload.source?.subagent==="guardian"||payload.source?.subagent?.other==="guardian")return null;
      return {id:payload.id,cwd:payload.cwd,title:payload.thread_name||payload.title};
    }
    return null;
  } finally {stream.destroy();raw.destroy()}
}
export async function* localLibrary(feed,headers) {
  const visited=headers&&new Set();
  let projectless=new Set();
  try {
    const state=JSON.parse(await readFile(join(feed.root,'.codex-global-state.json'),'utf8'));
    if(Array.isArray(state['projectless-thread-ids']))projectless=new Set(state['projectless-thread-ids']);
  } catch(e){if(e.code!=='ENOENT' && !(e instanceof SyntaxError))throw e}
  const titles=new Map();
  try {
    for(const line of (await readFile(join(feed.root,"session_index.jsonl"),"utf8")).split(/\r?\n/)){
      if(!line.trim())continue;
      try { const row=JSON.parse(line);titles.set(row.id,row.thread_name); } catch {}
    }
  } catch(e){if(e.code!=="ENOENT")throw e}
  const seen=new Set();
  for await(const entry of libraryFiles(feed.root,n=>/^rollout-.*\.jsonl(?:\.zst)?$/.test(n))){
    let header;
    if(headers){
      visited.add(entry.path);
      const info=await stat(entry.path,{bigint:true});
      const version=[info.dev,info.ino,info.size,info.mtimeNs].join(':');
      const cached=headers.get(entry.path);
      if(cached?.version===version)header=cached.header;
      else{
        header=await sessionHeader(entry.path);
        headers.set(entry.path,{version,header});
      }
    }else header=await sessionHeader(entry.path);
    if(!header||seen.has(header.id))continue;
    seen.add(header.id);
    yield {...entry,id:header.id,project:header.cwd||"Unassigned",projectless:!header.cwd||projectless.has(header.id),title:(titles.get(header.id)||header.title||"Codex session "+header.id).slice(0,1024)};
  }
  if(headers)for(const path of headers.keys())if(!visited.has(path))headers.delete(path);
}
export async function* scan(feed, checkpoint) {
  const local = feed.kind === "codex-local";
  if (!local && !["claude-export", "chatgpt-export"].includes(feed.kind))
    throw Error("Unknown feed kind");
  const isExport = (n) => /^conversations(?:[-_]\d+)?\.json$/.test(n);
  const titles = new Map();
  if (local && !feed.sessionLibrary) {
    const index = join(feed.codexHome || process.env.CODEX_HOME || join(homedir(), ".codex"), "session_index.jsonl");
    try {
      for (const line of (await readFile(index,"utf8")).split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const entry = JSON.parse(line);
          if (entry.id && entry.thread_name) titles.set(entry.id, entry.thread_name);
        } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
      }
    } catch (e) { if (e.code !== "ENOENT") throw e; }
  }
  const accept=n=>local ? (/^rollout-.*\.jsonl$/.test(n)||(feed.includeCompressed && /^rollout-.*\.jsonl\.zst$/.test(n))) : isExport(n) || n.endsWith(".zip");
  const library=local && feed.sessionLibrary;
  const selected=feed.sessionLibrary && feed.chatIds && new Set(feed.chatIds);
  for await (const entry of library ? localLibrary(feed) : files(feed.root,accept)) {
    if(selected && !selected.has(entry.id))continue;
    const path=library?entry.path:entry;
    try {
      const info = await stat(path);
      const indexedTitle = local && titles.get(basename(path).match(/([a-f0-9-]{36})\.jsonl(?:\.zst)?$/i)?.[1]);
      const version = JSON.stringify(['source-time-v1',info.size, info.mtimeMs, indexedTitle, feed.projectNames]);
      if (checkpoint?.unchanged(path, version)) continue;
      const folderCreated=info.birthtimeMs>0&&info.birthtimeMs<=Date.now()&&(!feed.lastScan||info.birthtimeMs>=Date.parse(feed.lastScan))?info.birthtime.toISOString():null;
      function fileDates(chat){
        if(folderCreated)for(const turn of chat.turns)if(!turn.at)turn.folderCreated=folderCreated;
        return chat;
      }
      if (local) {
        const chat = await codex(path);
        if (!chat) {
          checkpoint?.complete(path, version);
          continue;
        }
        if(library){
          chat.archived=entry.archived;
          chat.title=entry.title;
        }
        chat.title = (titles.get(chat.id) || chat.title).slice(0,1024);
        chat.projectName = feed.projectNames?.[chat.project] || null;
        yield {...fileDates(chat),attachmentSource:{source:path}};
      }
      else if (path.endsWith(".zip")) {
        const limit = 256 * 1024 * 1024;
        let bytes = 0;
        if ((await stat(path)).size > limit)
          throw Error("Extract large exports into the enrolled folder");
        const entries = unzipSync(await readFile(path), {
          filter: (e) => {
            if (!isExport(e.name.split("/").pop())) return false;
            bytes += e.originalSize;
            if (bytes > limit) throw Error("Archive exceeds size limit");
            return true;
          },
        });
        if (!Object.keys(entries).length) throw Error("No conversation export");
        for (const [entry,content] of Object.entries(entries))
          for(const chat of exported(JSON.parse(new TextDecoder().decode(content)),feed.kind))
            yield {...fileDates(chat),attachmentSource:{source:path,zip:true,entry}};
      } else for(const chat of exported(JSON.parse(await readFile(path,"utf8")),feed.kind))
        yield {...fileDates(chat),attachmentSource:{source:path}};
      checkpoint?.complete(path, version);
    } catch {
      yield {
        failure:
          "Unreadable or incompatible " +
          basename(path).split(".")[1] +
          " source",
      };
    }
  }
}
