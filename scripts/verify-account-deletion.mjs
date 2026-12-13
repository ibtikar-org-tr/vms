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
  LOCAL_ACCOUNT_DELETION_ENABLED: "true",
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
  if(folder==='vms')source+='\n'+readFileSync(resolve(root,'database/vms/migrations/2026_12_11_2_account_deletion_audit.sql'),'utf8');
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


  const rows=(binding,command)=>JSON.parse(cli(['d1','execute',binding,'--local','--persist-to',state,'--command',command,'--json']))[0].results;
  const parent=(await request('/projects',{method:'POST',status:201,body:{name:'Deletion test parent',owner:'test1',status:'active'}})).project;
  await request('/operations/roles',{method:'POST',body:{projectId:parent.id,membershipNumber:'test3',role:'manager'}});
  const owned=(await request('/projects',{user:'test3',method:'POST',status:201,body:{name:'Must transfer before deletion',owner:'test3',parentProjectId:parent.id,status:'active'}})).project;
  const info=await request('/account/deletion',{user:'test3'});assert(info.ownedProjects.some(p=>p.id===owned.id));
  const deleteBody={password,confirmation:'حذف حسابي'};
  await request('/account/delete',{user:'test3',method:'POST',body:{...deleteBody,password:'wrong'},status:400});
  await request('/account/delete',{user:'test3',method:'POST',body:deleteBody,status:409});
  assert.equal(rows('MEMBERS_DB',"SELECT COUNT(*) n FROM users WHERE membership_number='test3'")[0].n,1);
  await request('/operations/roles',{user:'test3',method:'POST',body:{projectId:owned.id,membershipNumber:'test1',role:'manager'}});
  await request('/projects/'+owned.id,{user:'test3',method:'PUT',body:{owner:'test1'}});
  pass('Password required; project owner cannot delete until ownership has been transferred');
  sql('VMS_DB',`
    INSERT INTO project_members(project_id,membership_number,role) VALUES('${parent.id}','test2','member');
    INSERT INTO tasks(id,project_id,name,created_by,status,assigned_to) VALUES('delete-active','${parent.id}','Active task','test3','in_progress','test3');
    INSERT INTO tasks(id,project_id,name,created_by,status,assigned_to,completed_by,approved_by) VALUES('delete-done','${parent.id}','Approved task','test1','completed','test3','test3','test1');
    INSERT INTO tasks(id,project_id,name,created_by,status,assigned_to,completed_by,approved_by) VALUES('other-done','${parent.id}','Other member task','test1','completed','test2','test2','test3');
    INSERT INTO task_completion_reports(task_id,membership_number,minutes,note,status,reviewer,reviewed_at) VALUES('delete-done','test3',120,'Private work note','approved','test1',datetime('now')),('other-done','test2',60,'Other work','approved','test3',datetime('now'));
    INSERT INTO ops_shifts(id,project_id,title,starts_at,ends_at,capacity,created_by) VALUES('delete-day','${parent.id}','Completed day','2026-11-01','2026-11-02',5,'test1');
    INSERT INTO ops_hours(id,shift_id,membership_number,minutes,note,status,certificate_token,reviewer,reviewed_at) VALUES('delete-hours','delete-day','test3',180,'Private hours note','approved','delete-cert','test1',datetime('now'));
    INSERT INTO events(id,name,created_by,project_id,status) VALUES('delete-event','Event','test1','${parent.id}','public');
    INSERT INTO event_tickets(id,event_id,name,point_price,quantity,active_registration_count) VALUES('delete-ticket','delete-event','Ticket',0,10,2);
    INSERT INTO event_registrations(id,event_id,ticket_id,membership_number,status) VALUES('delete-registration','delete-event','delete-ticket','test3','registered'),('other-registration','delete-event','delete-ticket','test2','registered');
    INSERT INTO clubs(id,name,project_id,visibility,join_policy) VALUES('delete-club','Club','${parent.id}','public','open');
    INSERT INTO club_members(club_id,membership_number,status) VALUES('delete-club','test3','active');
    INSERT INTO ops_mfa(membership_number,secret,enabled,expires_at) VALUES('test3','unused',0,9999999999999);
  `);
  sql('VMS_DB',"UPDATE ops_mfa SET enabled=1 WHERE membership_number='test3'");
  assert((await request('/account/deletion',{user:'test3'})).mfaRequired);
  await request('/account/delete',{user:'test3',method:'POST',body:deleteBody,status:400});
  sql('VMS_DB',"UPDATE ops_mfa SET enabled=0 WHERE membership_number='test3'");
  tokens.old3=tokens.test3;await login('test3');
  const before=(await request('/stats')).volunteering;
  assert.equal(before.hours,6);
  await request('/account/delete',{user:'test3',method:'POST',body:{...deleteBody,membershipNumber:'test2'},status:400});
  const deleted=await request('/account/delete',{user:'test3',method:'POST',body:deleteBody});assert.equal(deleted.pending,false);
  for(const user of ['test3','old3'])await request('/operations/overview',{user,status:401});
  await request('/login',{user:null,method:'POST',body:{identifier:'test3',password},status:401});
  assert.equal(rows('MEMBERS_DB',"SELECT COUNT(*) n FROM users WHERE membership_number='test3'")[0].n,0);
  assert.equal(rows('MEMBERS_DB',"SELECT COUNT(*) n FROM user_info WHERE membership_number='test3'")[0].n,0);
  for(const table of ['project_members','club_members','event_registrations','ops_hours','task_completion_reports'])assert.equal(rows('VMS_DB',`SELECT COUNT(*) n FROM ${table} WHERE membership_number='test3'`)[0].n,0,table);
  const task=rows('VMS_DB',"SELECT assigned_to,status FROM tasks WHERE id='delete-active'")[0];assert.equal(task.assigned_to,null);assert.equal(task.status,'open');
  assert.equal(rows('VMS_DB',"SELECT assigned_to FROM tasks WHERE id='delete-done'")[0].assigned_to,null);
  assert.equal(rows('VMS_DB',"SELECT active_registration_count n FROM event_tickets WHERE id='delete-ticket'")[0].n,1);
  assert.equal(rows('VMS_LOGS_DB',"SELECT COUNT(*) n FROM refresh_tokens WHERE membership_number='test3'")[0].n,0);
  const after=(await request('/stats')).volunteering;assert.equal(after.hours,before.hours);assert.equal(after.volunteers,before.volunteers);
  const ledger=rows('VMS_DB',"SELECT * FROM anonymous_volunteer_hours");assert.equal(ledger.reduce((n,r)=>n+r.minutes,0),300);assert(!JSON.stringify(ledger).includes('test3'));
  const team=await request('/project-members?projectId='+parent.id);assert(!team.projectMembers?.some(m=>m.membershipNumber==='test3'));
  assert.throws(()=>sql('VMS_DB',`INSERT INTO project_members(project_id,membership_number,role) VALUES('${parent.id}','test3','member')`));
  assert.throws(()=>sql('VMS_DB',"UPDATE tasks SET assigned_to='test3' WHERE id='delete-active'"));
  pass('Hard deletion clears membership/assignments/sessions; approved anonymous hours and other members approvals stay accurate');
  sql('MEMBERS_DB',"CREATE TRIGGER fail_deletion_test BEFORE DELETE ON users WHEN OLD.membership_number='test4' BEGIN SELECT RAISE(ABORT,'injected_cleanup_failure'); END;");
  const pending=await request('/account/delete',{user:'test4',method:'POST',body:deleteBody,status:202});assert(pending.pending);
  await request('/operations/overview',{user:'test4',status:401});
  sql('MEMBERS_DB','DROP TRIGGER fail_deletion_test');
  const resumed=await fetch(base+'/internal/operations-jobs',{method:'POST',headers:{'X-API-Key':config.vars.INTERNAL_SECRET}});assert(resumed.ok,await resumed.text());
  assert.equal(rows('MEMBERS_DB',"SELECT COUNT(*) n FROM users WHERE membership_number='test4'")[0].n,0);
  assert.equal(rows('MEMBERS_DB',"SELECT state FROM account_deletion_jobs WHERE membership_number='test4'")[0].state,'completed');
  assert.equal((await request('/stats')).volunteering.hours,before.hours);
  pass('Injected cross-database failure stays blocked and cleanup resumes without duplicating historical hours');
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

