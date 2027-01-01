import {backfillNoteDeclarations} from './ingestion/note-declaration.mjs';
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import pg from "pg";
import {log} from './logging.mjs';

export async function migrate(pool) {
  const dir = new URL("./migrations/", import.meta.url);
  const files = (await readdir(dir)).filter(name => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(119734, 1)");
    await db.query("CREATE TABLE IF NOT EXISTS cortex_schema_migrations (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
    const applied = (await db.query("SELECT name, sha256 FROM cortex_schema_migrations ORDER BY name")).rows;
    if (applied.some((row,i) => row.name !== files[i])) throw Error("Migration history diverges from this release");
    for (const [i,name] of files.entries()) {
      const sql = (await readFile(new URL(name,dir),"utf8")).replace(/\r\n/g,"\n");
      const hash = createHash("sha256").update(sql).digest("hex");
      if (applied[i]) {
        // 0056 replaces the original 0055 function on installations that already have it.
        const originalClock = name === '0055_maintenance_source_time.sql' &&
          hash === '8f930ba216f0fa984ec23b2a8907bdd29b215e09cbc40d36123ad6409437b7af' &&
          applied[i].sha256 === '67a83a62efb792871cf45746455832435eaaf352a01c6d5e71cacc55d7893b0b';
        if (applied[i].sha256 !== hash && !originalClock) throw Error("Applied migration changed: "+name);
        continue;
      }
      try {
        await db.query(sql);
        if(name==='0071_connector_content_classification.sql')await backfillNoteDeclarations(db);
      }
      catch (error) { error.message = name + ': ' + error.message; throw error; }
      await db.query("INSERT INTO cortex_schema_migrations(name,sha256) VALUES($1,$2)",[name,hash]);
    }
    await db.query("COMMIT");
    if(files.length>applied.length)log.info('archive.migrated',{applied:files.length-applied.length});
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally { db.release(); }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
  const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
  try { await migrate(pool); } finally { await pool.end(); }
}
