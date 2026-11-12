// Builds server/empty-db.tar.gz: a freshly initialised, empty PostgreSQL data folder.
// Creating a database from scratch needs ~700 MB of memory for a few seconds, more than a
// 512 MB host allows, so the app unpacks this snapshot instead on first start.
// Re-run (npm run db:snapshot) only after upgrading @electric-sql/pglite.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fixkart-snapshot-"));
const db = new PGlite(path.join(tmp, "pg"));
await db.waitReady;
const dump = await db.dumpDataDir("gzip");
await db.close();
const out = path.resolve("server", "empty-db.tar.gz");
fs.writeFileSync(out, Buffer.from(await dump.arrayBuffer()));
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`Wrote ${out} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
