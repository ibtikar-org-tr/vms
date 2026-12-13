// End-to-end API checks against a fresh, isolated local Worker. No production/local working data is imported.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, openSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  generateKeyPairSync,
  randomBytes,
  pbkdf2Sync,
  createHmac,
} from "node:crypto";
const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  backend = resolve(root, "backend"),
  runDir = resolve(backend, ".wrangler", `ops-test-${Date.now()}`);
const port = Number(process.env.OPS_TEST_PORT || 5941);
assert(
  [5941, 5943].includes(port),
  "Only reserved loopback test ports are allowed",
);
mkdirSync(runDir, { recursive: true });
const configPath = resolve(runDir, "wrangler.json"),
  state = resolve(runDir, "state"),
  wrangler = resolve(backend, "node_modules/wrangler/bin/wrangler.js");
const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
const config = JSON.parse(
  readFileSync(resolve(backend, "wrangler.operations.example.json"), "utf8"),
);
config.name = "ibtikar-operations-test";
config.main = resolve(backend, "src/index.ts");
config.dev.port = port;
config.vars = {
  ...config.vars,
  JWT_PRIVATE_KEY: privateKey,
  INTERNAL_SECRET: randomBytes(32).toString("hex"),
};
for (const db of config.d1_databases)
  db.migrations_dir = resolve(backend, db.migrations_dir);
writeFileSync(configPath, JSON.stringify(config, null, 2));
const env = {
  ...process.env,
  WRANGLER_LOG_PATH: resolve(runDir, "wrangler.log"),
  WRANGLER_SEND_METRICS: "false",
  CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
};
function cli(args) {
  const r = spawnSync(
    process.execPath,
    [wrangler, ...args, "--config", configPath],
    { cwd: backend, encoding: "utf8", windowsHide: true, env },
  );
  if (r.status !== 0) throw new Error((r.stderr || r.stdout).slice(-2500));
  return r.stdout;
}
function sql(binding, command) {
  return cli([
    "d1",
    "execute",
    binding,
    "--local",
    "--persist-to",
    state,
    "--command",
    command,
  ]);
}
const password = "FixtureOnly!2026",
  salt = randomBytes(16),
  hash = `pbkdf2_sha256$10000$${salt.toString("base64")}$${pbkdf2Sync(password, salt, 10000, 32, "sha256").toString("base64")}`;
for (const [binding, folder] of [
  ["MEMBERS_DB", "members"],
  ["VMS_DB", "vms"],
  ["VMS_LOGS_DB", "logs"],
]) {
  let source = readFileSync(
    resolve(root, `database/${folder}/main.sql`),
    "utf8",
  );
  if (folder === "members") {
    source = source.replace(
      "password_hash TEXT NOT NULL,",
      "password_hash TEXT NOT NULL, email_verified INTEGER NOT NULL DEFAULT 1,",
    );
    for (let i = 1; i <= 4; i++)
      source += `\nINSERT INTO users(membership_number,email,password_hash,role,email_verified) VALUES('test${i}','test${i}@example.invalid','${hash}','${i === 1 ? "admin" : "member"}',1); INSERT INTO user_info(membership_number,en_name,ar_name,telegram_id) VALUES('test${i}','Fixture ${i}','عضو اختبار ${i}','-fixture-${i}');`;
  }
  if(folder==='members')source+='\n'+readFileSync(resolve(root,'database/members/migrations/2026_11_27_1_profile_interests.sql'),'utf8');
  if (folder === "vms")
    source +=
      "\n" +
      readFileSync(
        resolve(root, "database/vms/migrations/2026_11_24_1_operations.sql"),
        "utf8",
      );
  if (folder === "vms")
    source +=
      "\n" +
      readFileSync(
        resolve(
          root,
          "database/vms/migrations/2026_11_24_2_task_completion.sql",
        ),
        "utf8",
      );
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_11_24_3_member_privacy.sql'),'utf8');
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_11_24_4_attendance.sql'),'utf8');
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_11_24_5_feedback.sql'),'utf8');
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_11_26_1_public_forms.sql'),'utf8');
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_11_26_2_position_attendance.sql'),'utf8');
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_11_26_3_assembly_in_app.sql'),'utf8');
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_11_26_4_notification_retention.sql'),'utf8');
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_11_26_5_retire_shift_booking.sql'),'utf8');
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_11_27_1_attendance_hours.sql'),'utf8');
  if (folder === 'logs') source += '\n' + readFileSync(resolve(root, 'database/logs/migrations/2026_11_29_1_auth_protection.sql'), 'utf8');
  const file = resolve(runDir, `${folder}.sql`);
  writeFileSync(file, source);
  cli([
    "d1",
    "execute",
    binding,
    "--local",
    "--persist-to",
    state,
    "--file",
    file,
  ]);
}
let child;
const log = openSync(resolve(runDir, "worker.log"), "a");
const base = `http://127.0.0.1:${port}/ms/membership-app/api`,
  tokens = {},
  checks = [];
async function request(
  path,
  { user = "test1", method = "GET", body, status = 200 } = {},
) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(tokens[user] ? { Authorization: `Bearer ${tokens[user]}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  assert.equal(
    res.status,
    status,
    `${method} ${path}: ${JSON.stringify(data).slice(0, 600)}`,
  );
  return data;
}
async function login(user, otp) {
  const d = await request("/login", {
    user: null,
    method: "POST",
    body: { identifier: user, password, ...(otp ? { otp } : {}) },
  });
  tokens[user] = d.accessToken;
  return d;
}
function pass(label) {
  checks.push(label);
  console.log(`PASS ${label}`);
}
function code32(s) {
  let b = 0,
    n = 0,
    a = [];
  for (const c of s) {
    n = (n << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);
    b += 5;
    if (b >= 8) {
      a.push((n >>> (b - 8)) & 255);
      b -= 8;
    }
  }
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac("sha1", Buffer.from(a)).update(msg).digest(),
    o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, "0");
}
try {
  child = spawn(
    process.execPath,
    [
      wrangler,
      "dev",
      "--local",
      "--config",
      configPath,
      "--persist-to",
      state,
      "--port",
      String(port),
      "--ip",
      "127.0.0.1",
    ],
    { cwd: backend, windowsHide: true, stdio: ["ignore", log, log], env },
  );
  let ready = false;
  for (let i = 0; i < 160; i++) {
    try {
      const r = await fetch(
        `http://127.0.0.1:${port}/ms/membership-app/health`,
      );
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  assert(ready, "Test worker did not start");
  await request("/operations/overview", { user: null, status: 401 });
  for (const u of ["test1", "test2", "test3", "test4"]) await login(u);
  pass("Authentication and anonymous access rejection");

  const create = async (name, user, parentProjectId, status=201) => request('/projects', {user,method:'POST',status,body:{name,owner:user,status:'active',...(parentProjectId?{parentProjectId}:{})}});
  const rootProject=(await create('Delegated root','test1')).project;
  const otherProject=(await create('Unrelated root','test1')).project;
  const existingChild=(await create('Existing child','test1',rootProject.id)).project;
  await request('/operations/roles',{method:'POST',body:{projectId:rootProject.id,membershipNumber:'test2',role:'manager'}});
  const branch=(await create('Manager child','test2',rootProject.id)).project;
  const grandchild=(await create('Manager grandchild','test2',branch.id)).project;
  const inheritedChild=(await create('Inside existing child','test2',existingChild.id)).project;
  assert(branch.canManage && grandchild.canManage && inheritedChild.canManage);
  await create('Forbidden root','test2',null,403);
  await create('Forbidden sibling','test2',otherProject.id,403);
  await create('Forbidden ordinary member','test3',rootProject.id,403);
  const record=await request('/projects/'+existingChild.id,{user:'test2'});assert(record.project.canManage);
  const direct=await request('/projects/direct',{user:'test2'});
  for(const p of [rootProject,existingChild,branch,grandchild,inheritedChild])assert(direct.projects.some(i=>i.id===p.id&&i.canManage));
  assert(!direct.projects.some(i=>i.id===otherProject.id));
  await request('/projects/'+existingChild.id,{user:'test2',method:'PUT',body:{description:'Managed through parent'}});
  await request('/projects/'+existingChild.id,{user:'test2',method:'PUT',body:{parentProjectId:otherProject.id},status:403});
  await request('/projects/'+rootProject.id,{user:'test2',method:'PUT',body:{parentProjectId:grandchild.id},status:400});
  const position=(await request('/positions',{user:'test2',method:'POST',status:201,body:{projectId:existingChild.id,name:'Delegated opportunity',createdBy:'test2',seats:3,status:'open',dates:[]}})).position;
  const event=(await request('/events',{user:'test2',method:'POST',status:201,body:{projectId:existingChild.id,name:'Delegated event',createdBy:'test2',status:'draft'}})).event;
  assert(position && event);
  await request('/positions',{user:'test2',method:'POST',status:403,body:{projectId:otherProject.id,name:'Forbidden opportunity',createdBy:'test2',status:'open'}});
  await request('/events',{user:'test2',method:'POST',status:403,body:{projectId:otherProject.id,name:'Forbidden event',createdBy:'test2',status:'draft'}});
  const overview=await request('/operations/overview',{user:'test2'});
  assert(overview.projects.some(p=>p.id===existingChild.id&&p.can_manage===1));
  assert(!overview.projects.some(p=>p.id===otherProject.id));
  await request('/operations/roles',{method:'POST',body:{projectId:rootProject.id,membershipNumber:'test2',role:'member'}});
  await create('Revoked manager child','test2',existingChild.id,403);
  await request('/projects/'+existingChild.id,{user:'test2',status:404});
  const after=await request('/operations/overview',{user:'test2'});
  assert(!after.projects.some(p=>p.id===existingChild.id));
  assert(after.projects.some(p=>p.id===branch.id&&p.can_manage===1),'Separately owned child remains owned after delegation ends');
  pass('Delegated managers create nested projects, manage existing descendants and opportunities/events; unrelated scope, cycles and revoked delegations are denied');
  console.log(JSON.stringify({checks, isolatedState:runDir}));
} finally {
  if (child) {
    if (process.platform === "win32")
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    else child.kill();
  }
}

