import { spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
for (const port of [5940, 5941])
  await new Promise((res, rej) => {
    const s = createServer();
    s.once("error", () =>
      rej(
        new Error(`Port ${port} is busy; existing processes left untouched.`),
      ),
    );
    s.listen(port, "127.0.0.1", () => s.close(res));
  });
const logs = resolve(root, "backend/.wrangler/staging");
mkdirSync(logs, { recursive: true });
const fd = openSync(resolve(logs, "startup.log"), "a");
const child = spawn(
  process.execPath,
  [resolve(root, "scripts/verify-operations.mjs"), "--serve"],
  { cwd: root, detached: true, windowsHide: true, stdio: ["ignore", fd, fd] },
);
child.unref();
console.log(
  `Preparing isolated staging, runner PID ${child.pid}. URL http://127.0.0.1:5940. Log: ${resolve(logs, "startup.log")}`,
);
