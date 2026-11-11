// Deletes all local data so the next start reseeds it. Stop the app first.
import fs from "node:fs";
fs.rmSync("data", { recursive: true, force: true });
console.log("Local data removed. The next start creates fresh sample data.");
