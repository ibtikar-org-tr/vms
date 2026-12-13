import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Generated local development key only. Never search other projects for service credentials.
const vars = readFileSync(resolve(root, "backend/.dev.vars"), "utf8"),
  line = vars.split(/\r?\n/).find((s) => s.startsWith("INTERNAL_SECRET="));
if (!line) throw new Error("Local INTERNAL_SECRET is missing.");
const raw = line.slice("INTERNAL_SECRET=".length),
  key = raw.startsWith('"') ? JSON.parse(raw) : raw;
async function tick() {
  try {
    const res = await fetch(
      "http://127.0.0.1:5931/ms/membership-app/api/internal/operations-jobs",
      {
        method: "POST",
        headers: { "X-API-Key": key },
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!res.ok)
      console.log(
        `Local jobs unavailable (${res.status}); retrying next minute.`,
      );
    else console.log(`${new Date().toISOString()} local jobs completed`);
  } catch {
    console.log("Waiting for local backend; retrying next minute.");
  }
}
await tick();
setInterval(tick, 60000);
