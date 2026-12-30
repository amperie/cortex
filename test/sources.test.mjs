import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codex, exported, scan } from "../src/ingestion/sources.mjs";
test("Guardian source is skipped even when renamed; a human chat with the same title survives", async () => {
  const dir=await mkdtemp(join(tmpdir(),"cortex-guardian-"));
  try {
    for(const [id,source,title] of [["bot",{subagent:{other:"guardian"}},"Review deployment"],["human","vscode","Guardian review"]]){
      await writeFile(join(dir,"rollout-"+id+".jsonl"),JSON.stringify({type:"session_meta",payload:{id,source,thread_name:title}}));
    }
    const ids=[];
    for await(const chat of scan({kind:"codex-local",root:dir,codexHome:dir})) ids.push(chat.id);
    assert.deepEqual(ids,["human"]);
  } finally { await rm(dir,{recursive:true}); }
});
test("local transcript excludes tools, reasoning and internal messages", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cortex-"));
  try {
    const path = join(dir, "session");
    await writeFile(
      path,
      [
        { type: "session_meta", payload: { id: "local", cwd: "project" } },
        {
          type: "response_item",
          payload: { type: "reasoning", text: "private" },
        },
        {type:"event_msg",payload:{type:"agent_message",phase:"analysis",message:"private legacy event"}},
        {
          type: "event_msg",
          payload: { type: "user_message", message: "question" },
        },
        {
          type: "event_msg",
          payload: { type: "agent_message", message: "answer" },
        },
      ]
        .map((x) => JSON.stringify(x))
        .join("\n"),
    );
    const chat = await codex(path);
    assert.deepEqual(
      chat.turns.map((x) => x.text),
      ["question", "answer"],
    );
  } finally {
    await rm(dir, { recursive: true });
  }
});
test("Claude exports retain provider IDs across snapshots", () => {
  const rows = [
    {
      uuid: "c",
      name: "Example",
      chat_messages: [{ uuid: "m", sender: "human", text: "Question" }],
    },
  ];
  assert.deepEqual(exported(rows, "claude-export")[0].turns, [
    { id: "m", role: "user", text: "Question" },
  ]);
});
test("ChatGPT keeps branches and excludes hidden messages", () => {
  const msg = (id, hidden) => ({
    message: {
      id,
      author: { role: "assistant" },
      content: { parts: [id] },
      metadata: { is_visually_hidden_from_conversation: hidden },
    },
  });
  const rows = [
    {
      id: "c",
      mapping: { a: msg("a", false), b: msg("b", false), c: msg("c", true),
        recap:{message:{id:"internal",author:{role:"assistant"},content:{content_type:"reasoning_recap",parts:["internal"]}}} },
    },
  ];
  assert.deepEqual(
    exported(rows, "chatgpt-export")[0].turns.map((x) => x.id),
    ["a", "b"],
  );
});
