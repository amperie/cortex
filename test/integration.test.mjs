import { spawn } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
test(
  "database receipts, stale policy, skip, erase and reconnect",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const admin = "a".repeat(32),
      worker = "w".repeat(32),
      account = "fixture-" + Date.now();
    const p = spawn(process.execPath, ["src/server.mjs"], {
      env: {
        ...process.env,
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        PORT: "19821",
        ADMIN_TOKEN: admin,
        WORKERS: JSON.stringify({
          fixture: { token: worker, accounts: [account] },
        }),
      },
      stdio: "inherit",
    });
    try {
      const base = "http://127.0.0.1:19821";
      for (let i = 0; i < 80; i++) {
        try {
          await fetch(base);
          break;
        } catch {
          await delay(100);
        }
      }
      const post = (route, token, body) =>
        fetch(base + "/api/" + route, {
          method: "POST",
          headers: { Authorization: "Bearer " + token },
          body: JSON.stringify({ account, ...body }),
        });
      const discover = () =>
        post("discover", worker, {
          id: "c",
          title: "private title",
          project: "P",
        }).then((r) => r.json());
      assert.equal((await discover()).effective, "review");
      assert.equal(
        (await post("discover", worker, { account: "other", id: "x" })).status,
        403,
      );
      const rule = (action, scope = "chat") =>
        post("rule", admin, {
          action,
          scope,
          id: scope === "chat" ? "c" : "P",
        });
      const batch = {
        id: "c",
        turns: [{ id: "1", role: "user", text: "private" }],
        complete: true,
      };
      const rev = (await (await rule("include", "project")).json()).revision;
      assert.equal(
        (await post("import", worker, { ...batch, revision: rev })).status,
        200,
      );
      assert.equal(
        (await post("import", worker, { ...batch, revision: rev })).status,
        200,
      );
      await rule("skip");
      assert.equal(
        (await post("import", worker, { ...batch, revision: rev })).status,
        409,
      );
      const pg = (await import("pg")).default;
      const db = new pg.Client({
        connectionString: process.env.TEST_DATABASE_URL,
      });
      await db.connect();
      try {
        const count = async () =>
          Number(
            (
              await db.query("SELECT count(*) FROM turns WHERE account=$1", [
                account,
              ])
            ).rows[0].count,
          );
        assert.equal(await count(), 1);
        await rule("erase", "project");
        assert.equal(await count(), 0);
        assert.equal((await discover()).effective, "skip");
        assert.equal(
          (
            await db.query("SELECT title FROM chats WHERE account=$1", [
              account,
            ])
          ).rows[0].title,
          "",
        );
      } finally {
        await db.end();
      }
    } finally {
      const stopped = once(p, "exit");
      p.kill();
      await stopped;
    }
  },
);
