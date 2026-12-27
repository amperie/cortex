import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { unzipSync } from "fflate";
import { createInterface } from "node:readline";
import { join, basename } from "node:path";

export async function* files(root, accept) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) yield* files(path, accept);
    else if (entry.isFile() && accept(entry.name)) yield path;
  }
}
export async function codex(path) {
  let meta;
  const turns = [],
    completed = [];
  let line = 0;
  for await (const raw of createInterface({
    input: createReadStream(path),
    crlfDelay: Infinity,
  })) {
    line++;
    if (!raw.trim()) continue;
    const { type, payload: p } = JSON.parse(raw);
    if (type === "session_meta" && !meta) meta = p;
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
      if (text)
        completed.push({
          id: item.id || String(line),
          role: item.type === "UserMessage" ? "user" : "assistant",
          text,
        });
    }
    if (
      type !== "event_msg" ||
      !["user_message", "agent_message"].includes(p?.type) ||
      typeof p.message !== "string" ||
      !p.message
    )
      continue;
    turns.push({
      id: String(line),
      role: p.type === "user_message" ? "user" : "assistant",
      text: p.message,
    });
  }
  if (!meta?.id) throw Error("Missing session metadata");
  return {
    id: meta.id,
    project: meta.cwd || "Unassigned",
    title: meta.thread_name || "Codex " + meta.id,
    turns: completed.length ? completed : turns,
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
        ["analysis", "commentary"].includes(m.channel)
      )
        continue;
      const text = claude
        ? m.text ||
          m.content
            ?.filter((x) => x.type === "text")
            .map((x) => x.text)
            .join("\n")
        : m.content?.parts?.filter((x) => typeof x === "string").join("\n");
      if (!text) continue;
      const mid = claude ? m.uuid : m.id;
      if (!mid) throw Error("Missing message identity");
      const at =
        m.updated_at || m.created_at || (m.update_time || m.create_time) * 1000;
      const time = at ? new Date(at) : null;
      turns.push({
        id: mid,
        role,
        text,
        ...(time &&
          !Number.isNaN(time.valueOf()) && { at: time.toISOString() }),
        ...(m.parent_id && { parent: m.parent_id }),
      });
    }
    return {
      id,
      project: c.project_uuid || "Unassigned",
      title: c.name || c.title || "Untitled chat",
      turns,
    };
  });
}
export async function* scan(feed, checkpoint) {
  const local = feed.kind === "codex-local";
  if (!local && !["claude-export", "chatgpt-export"].includes(feed.kind))
    throw Error("Unknown feed kind");
  const isExport = (n) => /^conversations(?:[-_]\d+)?\.json$/.test(n);
  for await (const path of files(feed.root, (n) =>
    local ? /^rollout-.*\.jsonl$/.test(n) : isExport(n) || n.endsWith(".zip"),
  )) {
    try {
      const info = await stat(path);
      const version = info.size + ":" + info.mtimeMs;
      if (checkpoint?.unchanged(path, version)) continue;
      if (local) yield await codex(path);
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
        for (const content of Object.values(entries))
          yield* exported(
            JSON.parse(new TextDecoder().decode(content)),
            feed.kind,
          );
      } else
        yield* exported(JSON.parse(await readFile(path, "utf8")), feed.kind);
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
