import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { zipSync, strToU8 } from "fflate";
const exec = promisify(execFile);
test("native worker discovers ZIP metadata, uploads selected bodies, applies new policy and replays safely", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cortex-worker-"));
  let rev = "1",
    selection = "skip",
    uploads = 0,
    offline = false;
  const server = createServer(async (req, res) => {
    if (offline) {
      req.socket.destroy();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const b = JSON.parse(Buffer.concat(chunks));
    if (req.url === "/api/discover")
      assert.equal(JSON.stringify(b).includes("sensitive body"), false);
    if (req.url === "/api/import") {
      assert.equal(selection, "include");
      assert.equal(b.turns[0].text, "sensitive body");
      uploads++;
    }
    res.end(
      JSON.stringify({
        revision: rev,
        effective: selection,
        chats: [{ id: "c", choice: selection }],
        projects: [],
      }),
    );
  });
  try {
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const zip = zipSync({
      "conversations.json": strToU8(
        JSON.stringify([
          {
            uuid: "c",
            chat_messages: [
              { uuid: "m", sender: "human", text: "sensitive body" },
            ],
          },
        ]),
      ),
    });
    await writeFile(join(dir, "export.zip"), zip);
    const config = join(dir, "config.json");
    await writeFile(
      config,
      JSON.stringify({
        url: "http://127.0.0.1:" + server.address().port,
        checkpoint: join(dir, "checkpoint"),
        feeds: [{ kind: "claude-export", account: "test", root: dir }],
      }),
    );
    const run = () =>
      exec(process.execPath, ["src/worker.mjs", config, "--once"], {
        env: { ...process.env, WORKER_TOKEN: "test" },
      });
    await run();
    assert.equal(uploads, 0);
    selection = "include";
    rev = "2";
    await run();
    await run();
    assert.equal(uploads, 1);
    offline = true;
    await assert.rejects(run);
    assert.equal((await readdir(join(dir, "checkpoint.spool"))).length, 1);
    offline = false;
    selection = "skip";
    rev = "3";
    await run();
    assert.equal(uploads, 1);
    assert.equal((await readdir(join(dir, "checkpoint.spool"))).length, 0);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
