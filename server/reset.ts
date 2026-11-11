// Deletes all local data so the next start reseeds it. Stop the app first.
import fs from "node:fs";
import path from "node:path";
const dir = path.resolve(process.env.FIXKART_DATA_DIR || "data");
fs.rmSync(dir, { recursive: true, force: true });
console.log(`Data removed from ${dir}. The next start creates fresh sample data.`);
