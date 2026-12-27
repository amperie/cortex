import {
  readFile,
  writeFile,
  rename,
  mkdir,
  readdir,
  unlink,
} from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { scan } from "./sources.mjs";
const conf = JSON.parse(await readFile(process.argv[2], "utf8"));
const probe = process.argv.includes("--probe");
const url = conf.url && new URL(conf.url);
if (
  !probe &&
  (!process.env.WORKER_TOKEN ||
    !url ||
    (url.protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(url.hostname)))
)
  throw Error("Configure HTTPS (or localhost) and WORKER_TOKEN");
const state = resolve(conf.checkpoint || "worker-checkpoint.json");
let cache = {};
if (!probe) {
  try {
    cache = JSON.parse(await readFile(state));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
async function api(path, body) {
  const r = await fetch(new URL("/api/" + path, url), {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + process.env.WORKER_TOKEN,
      "Content-Type": "application/json",
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(35000),
  });
  if (!r.ok) throw Error("Server returned " + r.status);
  return r.json();
}
async function save() {
  await mkdir(dirname(state), { recursive: true });
  await writeFile(state + ".tmp", JSON.stringify(cache), { mode: 0o600 });
  await rename(state + ".tmp", state);
}
const spool = state + ".spool";
function selected(chat, policy) {
  const choices = [
    policy.chats.find((c) => c.id === chat.id)?.choice,
    policy.projects.find((p) => p.project === chat.project)?.choice,
  ];
  return !choices.includes("skip") && choices.includes("include");
}
async function spoolOffline(feed, policy) {
  if (!policy) return;
  await mkdir(spool, { recursive: true, mode: 0o700 });
  for await (const chat of scan(feed)) {
    if (chat.failure || !selected(chat, policy)) continue;
    const data = JSON.stringify({ account: feed.account, chat });
    const name = join(
      spool,
      createHash("sha256").update(data).digest("hex") + ".json",
    );
    await writeFile(name + ".tmp", data, { mode: 0o600 });
    await rename(name + ".tmp", name);
  }
}
async function drain(account, policy) {
  let entries;
  try {
    entries = await readdir(spool);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
  for (const name of entries.filter((n) => n.endsWith(".json"))) {
    const path = join(spool, name);
    const item = JSON.parse(await readFile(path, "utf8"));
    if (item.account !== account) continue;
    const { turns, ...metadata } = item.chat;
    if (selected(item.chat, policy)) {
      const check = await api("discover", { account, ...metadata });
      if (check.revision !== policy.revision)
        throw Error("Policy changed during spool replay");
      if (check.effective === "include")
        await upload(item.chat, account, policy.revision);
    }
    await unlink(path);
  }
}
async function upload(chat, account, revision) {
  let batch = [],
    size = 0;
  const flush = async (complete) => {
    await api("import", {
      account,
      id: chat.id,
      revision,
      turns: batch,
      complete,
    });
    batch = [];
    size = 0;
  };
  for (const [position, message] of chat.turns.entries()) {
    const t = { ...message, position };
    const n = Buffer.byteLength(JSON.stringify(t));
    if (n > 1900000) throw Error("Turn exceeds upload limit");
    if (batch.length >= 400 || size + n > 1900000) await flush(false);
    batch.push(t);
    size += n;
  }
  await flush(true);
}
async function cycle() {
  let revision;
  for (const feed of conf.feeds) {
    let chats = 0,
      turns = 0,
      errors = 0;
    try {
      let chatRules, projectRules;
      if (!probe) {
        let p;
        try {
          p = await api("policy", { account: feed.account });
        } catch (e) {
          if (e instanceof TypeError || e.name === "TimeoutError")
            await spoolOffline(feed, cache["policy:" + feed.account]);
          throw e;
        }
        cache["policy:" + feed.account] = p;
        revision = p.revision;
        chatRules = new Map(p.chats.map((c) => [c.id, c.choice]));
        projectRules = new Map(p.projects.map((p) => [p.project, p.choice]));
        await api("policy", { account: feed.account, ack: revision });
        await drain(feed.account, p);
      }
      const fileKey = (path) =>
        JSON.stringify(["file", feed.account, feed.kind, path]);
      const checkpoint = probe
        ? null
        : {
            unchanged: (path, version) =>
              cache[fileKey(path)] === version + ":" + revision,
            complete: (path, version) => {
              cache[fileKey(path)] = version + ":" + revision;
            },
          };
      for await (const chat of scan(feed, checkpoint)) {
        if (chat.failure) {
          errors++;
          continue;
        }
        chats++;
        turns += chat.turns.length;
        if (probe) continue;
        const { turns: messages, ...metadata } = chat;
        const policy = await api("discover", {
          account: feed.account,
          ...metadata,
        });
        const key = JSON.stringify([feed.account, chat.id]);
        const rules = [chatRules.get(chat.id), projectRules.get(chat.project)];
        if (
          policy.revision !== revision ||
          policy.effective !== "include" ||
          rules.includes("skip") ||
          !rules.includes("include")
        ) {
          delete cache[key];
          continue;
        }
        const signature =
          createHash("sha256").update(JSON.stringify(messages)).digest("hex") +
          ":" +
          policy.revision;
        if (cache[key] !== signature) {
          await upload(chat, feed.account, policy.revision);
          cache[key] = signature;
        }
      }
    } catch (e) {
      errors++;
      console.error(feed.kind, e.code || e.message);
    }
    if (!probe)
      try {
        await api("health", { account: feed.account, kind: feed.kind, errors });
      } catch {
        errors++;
      }
    console.log(
      JSON.stringify({
        feed: feed.kind,
        chats,
        visibleMessages: turns,
        errors,
      }),
    );
    if (errors && (probe || process.argv.includes("--once")))
      process.exitCode = 1;
  }
  if (!probe) await save();
  return revision;
}
do {
  const revision = await cycle();
  if (probe || process.argv.includes("--once")) break;
  try {
    await api("watch?revision=" + encodeURIComponent(revision));
  } catch {
    await new Promise((r) => setTimeout(r, 10000));
  }
} while (true);
