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
import { original } from "./attachments.mjs";
import {log} from './logging.mjs';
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
  if (!r.ok) {
    const detail=r.status===503 && path==='import' ? (await r.json().catch(()=>({}))).error : null;
    throw Object.assign(Error("Server returned "+r.status),{analysisPending:['Awaiting import analysis','Import needs review'].includes(detail)});
  }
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
    await spoolChat(feed,chat);
  }
}
async function spoolChat(feed,chat){
    await mkdir(spool,{recursive:true,mode:0o700});
    for(const turn of chat.turns) for(const ref of turn.attachments || []) {
      const data=await original(ref,chat.attachmentSource,feed);
      if(data.bytes) ref.spoolBase64=data.bytes.toString("base64");
    }
    const data = JSON.stringify({ account: feed.account, chat });
    const name = join(
      spool,
      createHash("sha256").update(data).digest("hex") + ".json",
    );
    await writeFile(name + ".tmp", data, { mode: 0o600 });
    await rename(name + ".tmp", name);
}
async function drain(account, policy, feed) {
  let entries;
  try {
    entries = await readdir(spool);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
  const permitted=[];
  for (const name of entries.filter((n) => n.endsWith(".json"))) {
    const path = join(spool, name);
    const item = JSON.parse(await readFile(path, "utf8"));
    if (item.account !== account) continue;
    if (selected(item.chat, policy)) permitted.push(path);
    else await unlink(path);
  }
  // Purge newly excluded content even when replay of a permitted batch fails.
  for (const path of permitted) {
    const item=JSON.parse(await readFile(path,"utf8"));
    const { turns, attachmentSource, ...metadata } = item.chat;
    const check = await api("discover", { account, ...metadata });
    if (check.revision !== policy.revision)
      throw Error("Policy changed during spool replay");
    if (check.effective === "include")
      await upload(item.chat, account, policy.revision,feed);
    await unlink(path);
  }
}
async function upload(chat, account, revision,feed) {
  let batch = [],
    size = 0;
  const skipped=new Set();
  const flush = async (complete) => {
    const receipt=await api("import", {
      account,
      id: chat.id,
      revision,
      turns: batch,
      complete,
    });
    for(const id of receipt?.skipped || []) skipped.add(id);
    batch = [];
    size = 0;
  };
  for (const [position, message] of chat.turns.entries()) {
    const {attachments,...fields}=message;
    const t = { ...fields, position };
    const n = Buffer.byteLength(JSON.stringify(t));
    if (n > 1900000) throw Error("Turn exceeds upload limit");
    if (batch.length >= 400 || size + n > 1900000) await flush(false);
    batch.push(t);
    size += n;
  }
  if(!chat.turns.some(m=>m.attachments?.length)) {await flush(true);return true;}
  await flush(false);
  let pending=false;
  for(const message of chat.turns) for(const ref of message.attachments || []) {
    if(skipped.has(message.id)) continue;
    const {spoolBase64,...identity}=ref;
    const data=spoolBase64!==undefined?{bytes:Buffer.from(spoolBase64,"base64")}:await original(identity,chat.attachmentSource,feed);
    const key=createHash("sha256").update(JSON.stringify(identity)).digest("hex");
    const receipt=await api("attachment",{account,id:chat.id,turn:message.id,revision,ref:key,name:ref.name,
      status:data.bytes?"stored":data.status,base64:data.bytes?.toString("base64")});
    if(receipt.status==="unavailable") pending=true;
  }
  await api("import",{account,id:chat.id,revision,turns:[],complete:true});
  return !pending;
}
async function cycle() {
  let revision;
  const applied=new Map();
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
        await drain(feed.account, p,feed);
        applied.set(feed.account,revision);
      }
      const fileKey = (path) =>
        JSON.stringify(["attachments-v1", feed.account, feed.kind, path]);
      const pendingPaths=new Set();
      const checkpoint = probe
        ? null
        : {
            unchanged: (path, version) => {
              const saved=cache[fileKey(path)], expected=version+":"+revision;
              return saved===expected || (saved?.version===expected && Date.now()<saved.retryAt);
            },
            complete: (path, version) => {
              const value=version+":"+revision;
              cache[fileKey(path)]=pendingPaths.has(path)?{version:value,retryAt:Date.now()+3600000}:value;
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
        const { turns: messages, attachmentSource, ...metadata } = chat;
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
          try {
            if(await upload(chat, feed.account, policy.revision,feed)) cache[key] = signature;
            else { delete cache[key];pendingPaths.add(attachmentSource.source); }
          }catch(error){
            if(error.analysisPending)await spoolChat(feed,chat);
            throw error;
          }
        }
      }
    } catch (e) {
      errors++;
      log.warn('capture.feed_failed',{feed:feed.kind});
    }
    if (!probe)
      try {
        await api("health", { account: feed.account, kind: feed.kind, errors });
      } catch {
        errors++;
      }
    log.info('capture.scan',{feed:feed.kind,chats,visibleMessages:turns,errors});
    if(probe || process.argv.includes('--once')) console.log(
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
  if (!probe) {
    await save();
    // A worker acknowledges a workspace-wide revision only after every enrolled
    // account has applied it and the cached policies survive a restart.
    if (revision && conf.feeds.every(feed=>applied.get(feed.account)===revision)) {
      try {await api("policy",{account:conf.feeds[0].account,ack:revision});}
      catch(e) {
        log.warn('capture.policy_ack_failed');
        if(process.argv.includes("--once")) process.exitCode=1;
      }
    }
  }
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
