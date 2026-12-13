import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  existsSync,
  cpSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  backend = resolve(root, "backend");
const mode = process.argv[2] || "backup";
const wrangler = resolve(backend, "node_modules/wrangler/bin/wrangler.js");
function run(args) {
  const p = spawnSync(
    process.execPath,
    [wrangler, ...args, "--config", "wrangler.offline.jsonc"],
    {
      cwd: backend,
      encoding: "utf8",
      windowsHide: true,
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: "false",
        CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
      },
    },
  );
  if (p.status !== 0) throw new Error(p.stderr || p.stdout);
  return p.stdout;
}
if (!["backup", "migrate", "rehearse"].includes(mode))
  throw new Error(
    "Use backup, migrate or rehearse. Only offline bindings are supported.",
  );
const folder = resolve(
  backend,
  ".wrangler/ops-backups",
  new Date().toISOString().replace(/[:.]/g, "-"),
);
mkdirSync(folder, { recursive: true });
for (const [binding, name] of [
  ["MEMBERS_DB", "members"],
  ["VMS_DB", "work"],
  ["VMS_LOGS_DB", "logs"],
]) {
  console.log(`Exporting local ${name}`);
  run([
    "d1",
    "export",
    binding,
    "--local",
    "--output",
    resolve(folder, `${name}.sql`),
  ]);
}
const r2 = resolve(backend, ".wrangler/state/v3/r2");
const localKeys = resolve(backend, ".dev.vars");
if (existsSync(localKeys))
  cpSync(localKeys, resolve(folder, "local-secrets.dev.vars"));
if (existsSync(r2)) cpSync(r2, resolve(folder, "r2"), { recursive: true });
writeFileSync(
  resolve(folder, "manifest.json"),
  JSON.stringify(
    {
      createdAt: new Date().toISOString(),
      source: "local-only",
      databases: ["members", "work", "logs"],
      r2: existsSync(r2),
      localGeneratedKeys: existsSync(localKeys),
    },
    null,
    2,
  ),
);
console.log(`Backup: ${folder}`);
if (mode === "migrate")
  console.log(
    run([
      "d1",
      "execute",
      "VMS_DB",
      "--local",
      "--persist-to",
      ".wrangler/state",
      "--file",
      resolve(root, "database/vms/migrations/2026_11_24_1_operations.sql"),
    ]),
  );
if (mode === "migrate")
  console.log(
    run([
      "d1",
      "execute",
      "VMS_DB",
      "--local",
      "--persist-to",
      ".wrangler/state",
      "--file",
      resolve(root, "database/vms/migrations/2026_11_24_2_task_completion.sql"),
    ]),
  );
if(mode==='migrate')console.log(run(['d1','execute','VMS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/vms/migrations/2026_11_24_3_member_privacy.sql')]));
if(mode==='migrate')console.log(run(['d1','execute','VMS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/vms/migrations/2026_11_24_4_attendance.sql')]));
if(mode==='migrate')console.log(run(['d1','execute','VMS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/vms/migrations/2026_11_24_5_feedback.sql')]));
if(mode==='migrate')console.log(run(['d1','execute','VMS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/vms/migrations/2026_11_26_1_public_forms.sql')]));
if(mode==='migrate')console.log(run(['d1','execute','VMS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/vms/migrations/2026_11_26_2_position_attendance.sql')]));
if(mode==='migrate')console.log(run(['d1','execute','VMS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/vms/migrations/2026_11_26_3_assembly_in_app.sql')]));
if(mode==='migrate')console.log(run(['d1','execute','VMS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/vms/migrations/2026_11_26_4_notification_retention.sql')]));
if(mode==='migrate')console.log(run(['d1','execute','VMS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/vms/migrations/2026_11_26_5_retire_shift_booking.sql')]));
if(mode==='migrate')console.log(run(['d1','execute','VMS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/vms/migrations/2026_11_27_1_attendance_hours.sql')]));
if (mode === 'migrate') console.log(run(['d1','execute','VMS_LOGS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/logs/migrations/2026_11_29_1_auth_protection.sql')]));
if (mode === "rehearse") {
  const state = resolve(folder, "restore-rehearsal");
  for (const [binding, name] of [
    ["MEMBERS_DB", "members"],
    ["VMS_DB", "work"],
    ["VMS_LOGS_DB", "logs"],
  ])
    run([
      "d1",
      "execute",
      binding,
      "--local",
      "--persist-to",
      state,
      "--file",
      resolve(folder, `${name}.sql`),
    ]);
  console.log(
    run([
      "d1",
      "execute",
      "MEMBERS_DB",
      "--local",
      "--persist-to",
      state,
      "--command",
      "SELECT COUNT(*) AS restored_members FROM users",
    ]),
  );
  console.log(
    run([
      "d1",
      "execute",
      "VMS_DB",
      "--local",
      "--persist-to",
      state,
      "--command",
      "SELECT COUNT(*) AS restored_projects FROM projects",
    ]),
  );
  const walk = (p) =>
    readdirSync(p, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(resolve(p, e.name)) : [resolve(p, e.name)],
    );
  let checked = 0;
  for (const file of walk(resolve(state, "v3/d1")).filter(
    (f) => f.endsWith(".sqlite") && !f.endsWith("metadata.sqlite"),
  )) {
    const db = new DatabaseSync(file, { readOnly: true });
    assert.equal(
      db.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
    db.close();
    checked++;
  }
  assert.equal(checked, 3);
  console.log(
    "Integrity and foreign-key checks passed for all three restored databases.",
  );
  console.log(
    "Restore rehearsal used a separate state directory. The working databases were not replaced.",
  );
}

if(mode==='migrate')console.log(run(['d1','execute','MEMBERS_DB','--local','--persist-to','.wrangler/state','--file',resolve(root,'database/members/migrations/2026_11_27_1_profile_interests.sql')]));
