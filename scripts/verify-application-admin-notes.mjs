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


  const projectA=(await request('/projects',{method:'POST',status:201,body:{name:'Private notes project A',owner:'test1',status:'active'}})).project;
  const projectB=(await request('/projects',{method:'POST',status:201,body:{name:'Private notes project B',owner:'test1',status:'active'}})).project;
  await request('/operations/roles',{method:'POST',body:{projectId:projectA.id,membershipNumber:'test2',role:'manager'}});
  await request('/operations/roles',{method:'POST',body:{projectId:projectB.id,membershipNumber:'test4',role:'manager'}});
  const apply=async(project,user,name)=>{
    const p=(await request('/positions',{user,method:'POST',status:201,body:{projectId:project.id,createdBy:user,name,status:'open',seats:5}})).position;
    const result=await request(`/positions/${p.id}/applications`,{user:'test3',method:'POST',status:201,body:{}});
    return {position:p,application:result.positionApplication};
  };
  const empty=await apply(projectA,'test2','Empty rejection');
  await request(`/operations/applications/${empty.application.id}/review`,{user:'test2',method:'POST',body:{status:'rejected'}});
  pass('Rejection with both messages omitted succeeds');
  const first=await apply(projectA,'test2','Noted rejection');
  const secret='ADMIN_ONLY_SENTINEL_ONE', secret2='ADMIN_ONLY_SENTINEL_TWO';
  await request(`/operations/applications/${first.application.id}/review`,{user:'test2',method:'POST',body:{status:'rejected',note:'Public reply for volunteer',adminNote:secret}});
  const legacy=await apply(projectA,'test2','Legacy noted rejection');
  await request(`/position-applications/${legacy.application.id}`,{user:'test2',method:'PUT',body:{status:'rejected',adminNote:secret2}});
  const later=await apply(projectB,'test4','Later application under other manager');
  const notes=await request(`/operations/applications/${later.application.id}/admin-notes`,{user:'test4'});
  assert(notes.notes.some(n=>n.note===secret&&n.author==='test2'&&n.author_name&&n.project_name===projectA.name));
  assert(notes.notes.some(n=>n.note===secret2));
  pass('Later project manager sees previous private notes, author name and source project across both review routes');
  await request(`/operations/applications/${later.application.id}/admin-notes`,{user:'test3',status:403});
  await request(`/operations/applications/${later.application.id}/admin-notes`,{user:'test2',status:403});
  await request(`/operations/applications/${first.application.id}/admin-notes`,{user:'test4',status:403});
  for(const user of ['test3'])for(const path of ['/operations/requests','/operations/notifications','/positions']){
    const data=await request(path,{user});
    assert(!JSON.stringify(data).includes('ADMIN_ONLY_SENTINEL'),`Private note leaked to ${user} ${path}`);
    if(path==='/operations/notifications')assert(JSON.stringify(data).includes('Public reply for volunteer'));
  }
  const posData=await request(`/positions/${first.position.id}`,{user:'test2'});
  assert(!JSON.stringify(posData).includes('ADMIN_ONLY_SENTINEL'));
  const logs=await request('/operations/admin');assert(!JSON.stringify(logs).includes('ADMIN_ONLY_SENTINEL'));
  pass('Volunteer responses/notifications, position payloads and audit contain no private note; unrelated managers are denied');
  console.log(JSON.stringify({checks,isolatedState:runDir}));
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

