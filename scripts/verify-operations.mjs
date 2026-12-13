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
  const { project } = await request("/projects", {
      method: "POST",
      body: {
        name: "مشروع الاختبار المعزول",
        owner: "test1",
        status: "active",
      },
      status: 201,
    }),
    projectId = project.id;
  await request("/operations/roles", {
    user: "test2",
    method: "POST",
    body: { projectId, membershipNumber: "test2", role: "manager" },
    status: 403,
  });
  await request("/operations/roles", {
    method: "POST",
    body: { projectId, membershipNumber: "test2", role: "member" },
  });
  pass("Role escalation rejected; owner delegation works");
  await request("/operations/roles", {
    method: "POST",
    body: { projectId, membershipNumber: "test2", role: "observer" },
  });
  let readable = await request("/operations/admin");
  assert(
    readable.logs.some(
      (r) =>
        r.action === "project.create" &&
        r.entityName === "مشروع الاختبار المعزول" &&
        r.actorPerson.membershipNumber === "test1",
    ),
  );
  const changedRole = readable.logs.find(
    (r) =>
      r.action === "role.change" &&
      r.targetPerson?.membershipNumber === "test2" &&
      r.change.includes("مراقب"),
  );
  assert(changedRole);
  assert.equal(changedRole.actorPerson.membershipNumber, "test1");
  assert.equal(changedRole.actorPerson.name, "عضو اختبار 1");
  assert.equal(changedRole.targetPerson.name, "عضو اختبار 2");
  assert.equal(changedRole.projectName, "مشروع الاختبار المعزول");
  assert.equal(changedRole.change, "من عضو إلى مراقب");
  sql(
    "VMS_DB",
    `INSERT INTO ops_audit(id,actor,project_id,action,entity_id,detail) VALUES('legacy-role-audit','test1','${projectId}','role.change','test2','observer')`,
  );
  readable = await request("/operations/admin");
  assert.equal(
    readable.logs.find((r) => r.id === "legacy-role-audit").change,
    "الصلاحية المعيّنة: مراقب",
  );
  await request("/operations/roles", {
    method: "POST",
    body: { projectId, membershipNumber: "test2", role: "member" },
  });
  pass(
    "Readable audit actor and target identities, Arabic role changes, project context and legacy entries",
  );
  let auditFixtures = `INSERT INTO projects(id,name,owner,status) VALUES('audit-other-project','مشروع آخر','test2','active'),('audit-hidden-project','مشروع محجوب','test1','active');
INSERT INTO ops_audit(id,actor,project_id,action,entity_id,detail,created_at) VALUES
('audit-volunteer','test2','${projectId}','form.submit','fixture','', '2020-01-01'),
('audit-member','test3','${projectId}','form.submit','fixture','', '2020-01-01'),
('audit-global','test2',NULL,'form.submit','fixture','', '2020-01-01'),
('audit-hidden','test1','audit-hidden-project','form.submit','fixture','', '2020-01-01');`;
  for (let i = 0; i < 55; i++)
    auditFixtures += `INSERT INTO ops_audit(id,actor,project_id,action,entity_id,detail) VALUES('audit-page-${i}','test1','${projectId}','form.submit','fixture','');`;
  sql("VMS_DB", auditFixtures);
  const managementAudit = await request(
    "/operations/admin?auditGroup=management",
  );
  const volunteerAudit = await request(
    "/operations/admin?auditGroup=volunteers",
  );
  const memberAudit = await request("/operations/admin?auditGroup=members");
  assert.equal(managementAudit.logs.length, 50);
  assert(managementAudit.audit.total > 50);
  assert.deepEqual(
    volunteerAudit.logs.map((a) => a.id),
    ["audit-volunteer"],
  );
  assert.deepEqual(
    memberAudit.logs.map((a) => a.id),
    ["audit-member"],
  );
  assert.equal(memberAudit.audit.counts.volunteers, 1);
  assert.equal(memberAudit.audit.counts.members, 1);
  const managementTail = await request(
    "/operations/admin?auditGroup=management&auditOffset=50",
  );
  assert(managementTail.logs.some((a) => a.id === "audit-global"));
  assert(
    managementTail.logs.some((a) => a.id === changedRole.id),
    "Actor determines group, not the affected observer",
  );
  assert(
    !managementTail.logs.some((a) =>
      managementAudit.logs.some((b) => b.id === a.id),
    ),
  );
  await request("/operations/roles", {
    method: "POST",
    body: { projectId, membershipNumber: "test2", role: "observer" },
  });
  assert(
    (await request("/operations/admin?auditGroup=volunteers")).logs.some(
      (a) => a.id === "audit-volunteer",
    ),
  );
  await request("/operations/roles", {
    method: "POST",
    body: { projectId, membershipNumber: "test2", role: "manager" },
  });
  const scopedAudit = await request("/operations/admin?auditGroup=management", {
    user: "test2",
  });
  assert.equal(scopedAudit.audit.counts.members, 1);
  assert.equal(scopedAudit.audit.counts.volunteers, 0);
  assert.equal(
    scopedAudit.audit.total,
    managementAudit.audit.total + 1,
    "Global and other-project rows stay hidden from project managers",
  );
  await request("/operations/roles", {
    method: "POST",
    body: { projectId, membershipNumber: "test2", role: "member" },
  });
  pass(
    "Audit groups classify the actor per project, respect visibility, and paginate after filtering",
  );
  await request("/tasks", {
    user: "test2",
    method: "POST",
    body: {
      projectId,
      name: "مكافأة ذاتية غير مسموحة",
      createdBy: "test2",
      points: 500,
      assignedTo: "test2",
    },
    status: 403,
  });
  const { task } = await request("/tasks", {
    method: "POST",
    body: {
      projectId,
      name: "مهمة تحتاج مراجعة",
      createdBy: "test1",
      points: 10,
      assignedTo: "test2",
    },
    status: 201,
  });
  await request(`/projects/${projectId}`, { user: "test3", status: 404 });
  await request(`/tasks/${task.id}`, { user: "test3", status: 404 });
  await request(`/tasks/${task.id}/subtasks`, { user: "test3", status: 404 });
  await request(`/project-members?projectId=${projectId}`, {
    user: "test3",
    status: 403,
  });
  assert(
    !(await request("/project-members", { user: "test3" })).projectMembers.some(
      (m) => m.projectId === projectId,
    ),
  );
  assert(
    !(
      await request("/tasks?membershipNumber=test1", { user: "test3" })
    ).tasks.some((t) => t.id === task.id),
  );
  sql(
    "VMS_DB",
    `INSERT INTO projects(id,name,owner,status) VALUES('privacy-parent','مشروع الوصول','test1','active'); INSERT INTO projects(id,name,owner,status,parent_project_id) VALUES('privacy-child','مشروع فرعي خاص','test1','active','privacy-parent'); INSERT INTO project_members(project_id,membership_number,role) VALUES('privacy-parent','test3','member'); INSERT INTO tasks(id,project_id,name,created_by,status,assigned_to) VALUES('privacy-task','privacy-child','مهمة داخلية مخفية','test1','open','test3');`,
  );
  await request("/projects/privacy-parent", { user: "test3" });
  await request("/projects/privacy-child", { user: "test3", status: 404 });
  await request("/tasks/privacy-task", { user: "test3", status: 404 });
  assert(
    !(await request("/operations/overview", { user: "test3" })).tasks.some(
      (t) => t.id === "privacy-task",
    ),
  );
  assert(
    !(
      await request(
        "/operations/search?q=" + encodeURIComponent("مهمة داخلية مخفية"),
        { user: "test3" },
      )
    ).results.some((t) => t.id === "privacy-task"),
  );
  assert(
    !(await request("/tasks", { user: "test3" })).tasks.some(
      (t) => t.id === "privacy-task",
    ),
  );
  await request("/projects/privacy-child", { user: "test2", status: 404 });
  await request("/tasks/privacy-task");
  pass(
    "Project workspaces, team lists and task details deny ordinary members and unrelated or parent-project volunteers",
  );
  for (const body of [
    { name: "محاولة تغيير العنوان" },
    { description: "تعديل الوصف" },
    { priority: "high" },
    { points: 99 },
    { skills: { hidden: "skill" } },
    { approvedBy: "test2" },
  ])
    await request(`/tasks/${task.id}`, {
      user: "test2",
      method: "PUT",
      body,
      status: 403,
    });
  await request(`/tasks/${task.id}`, {
    user: "test2",
    method: "DELETE",
    status: 403,
  });
  await request(`/tasks/${task.id}/subtasks`, {
    user: "test2",
    method: "POST",
    body: { name: "تعديل غير مسموح" },
    status: 403,
  });
  await request("/operations/roles", {
    method: "POST",
    body: { projectId, membershipNumber: "test2", role: "observer" },
  });
  await request(`/tasks/${task.id}`, {
    user: "test2",
    method: "PUT",
    body: { description: "محاولة المراقب" },
    status: 403,
  });
  await request(`/projects/${projectId}`, { user: "test2" });
  await request(`/tasks/${task.id}`, { user: "test2" });
  await request(`/tasks/${task.id}`, {
    user: "test3",
    method: "PUT",
    body: { status: "in_progress" },
    status: 404,
  });
  await request(`/tasks/${task.id}`, {
    user: "test2",
    method: "PUT",
    body: { status: "in_progress" },
  });
  await request(`/tasks/${task.id}`, {
    user: "test2",
    method: "PUT",
    body: { status: "completed" },
    status: 400,
  });
  await request(`/tasks/${task.id}`, {
    user: "test2",
    method: "PUT",
    body: { status: "completed", completionMinutes: 0 },
    status: 400,
  });
  const completion = await request(`/tasks/${task.id}`, {
    user: "test2",
    method: "PUT",
    body: {
      status: "completed",
      completionMinutes: 90,
      completionNote: "أنهيت المتابعة وأرفقت الملاحظات",
    },
  });
  assert.equal(completion.task.completionReport.minutes, 90);
  assert.equal(completion.task.completionReport.status, "pending");
  assert.equal(completion.task.approvedBy, null);
  assert.equal(
    (await request("/point-transactions", { user: "test2" })).pointTransactions
      .filter((t) => t.taskId === task.id)
      .reduce((sum, t) => sum + t.amount, 0),
    0,
    "Pending completion awards no points",
  );
  assert.equal(
    (await request("/operations/impact", { user: "test2" })).approved_minutes,
    0,
    "Pending task hours are excluded",
  );
  assert.equal(
    (await request("/operations/overview", { user: "test2" })).summary
      .approved_minutes,
    0,
  );
  const reviews = await request("/operations/requests");
  assert(
    reviews.tasks.some(
      (t) =>
        t.id === task.id &&
        t.minutes === 90 &&
        t.completion_note.includes("الملاحظات") &&
        t.display_name === "عضو اختبار 2",
    ),
  );
  await request(`/tasks/${task.id}`, {
    user: "test2",
    method: "PUT",
    body: { status: "archived" },
    status: 409,
  });
  await request(`/tasks/${task.id}`, {
    user: "test2",
    method: "PUT",
    body: { status: "completed", completionMinutes: 60 },
    status: 409,
  });
  await request(`/operations/tasks/${task.id}/review`, {
    user: "test2",
    method: "POST",
    body: { approved: true, note: "اعتماد ذاتي" },
    status: 403,
  });
  await request(`/operations/tasks/${task.id}/review`, {
    method: "POST",
    body: { approved: false, note: "أكمل توثيق العمل" },
  });
  const rejected = (await request("/tasks", { user: "test2" })).tasks.find(
    (t) => t.id === task.id,
  );
  assert.equal(rejected.status, "in_progress");
  assert.equal(rejected.completionReport.review_note, "أكمل توثيق العمل");
  assert.equal(
    (await request("/operations/impact", { user: "test2" })).approved_minutes,
    0,
    "Rejected task hours are excluded",
  );
  await request(`/tasks/${task.id}`, {
    user: "test2",
    method: "PUT",
    body: {
      status: "completed",
      completionMinutes: 300,
      completionNote: "أكملت التوثيق المطلوب",
    },
  });
  await request(`/operations/tasks/${task.id}/review`, {
    method: "POST",
    body: { approved: true },
  });
  let reviewed = (await request("/tasks", { user: "test2" })).tasks.find(
    (t) => t.id === task.id,
  );
  assert.equal(reviewed.completionReport.status, "approved");
  assert.equal(reviewed.completionReport.review_note, "");
  await request(`/tasks/${task.id}`, {
    method: "PUT",
    body: { status: "archived" },
  });
  reviewed = (await request("/tasks")).tasks.find((t) => t.id === task.id);
  assert.equal(reviewed.completionReport.status, "approved");
  assert(reviewed.approvedBy);
  const taskImpact = await request("/operations/impact", { user: "test2" });
  assert.equal(taskImpact.approved_minutes, 300);
  assert.equal(taskImpact.task_minutes, 300);
  assert.equal(taskImpact.approved_tasks, 1);
  assert.equal(
    (await request("/operations/overview", { user: "test2" })).summary
      .approved_minutes,
    300,
    "Home and profile agree after archive",
  );
  await request(`/operations/tasks/${task.id}/review`, {
    method: "POST",
    body: { approved: true, note: "اعتماد مكرر" },
    status: 409,
  });
  assert.equal(
    (await request("/operations/impact", { user: "test2" })).approved_minutes,
    300,
    "Repeated approval cannot add hours twice",
  );
  assert.equal(
    (await request("/operations/impact", { user: "test1" })).approved_minutes,
    0,
    "Reviewer does not receive assignee hours",
  );
  assert.equal(
    (
      await request("/operations/impact?membershipNumber=test2", {
        user: "test3",
      })
    ).approved_minutes,
    0,
    "Impact always belongs to signed-in member",
  );
  await request(`/tasks/${task.id}`, {
    method: "PUT",
    body: { status: "open" },
    status: 409,
  });
  assert.equal(
    (await request("/point-transactions", { user: "test2" })).pointTransactions
      .filter((t) => t.taskId === task.id)
      .reduce((sum, t) => sum + t.amount, 0),
    10,
    "Approval awards once and archiving preserves the reward",
  );
  await request("/operations/roles", {
    method: "POST",
    body: { projectId, membershipNumber: "test2", role: "member" },
  });
  pass(
    "Task details restricted to management; observer completion hours and notes reviewed independently; approved archive preserved",
  );
  const future = new Date(Date.now() + 86400000), end = new Date(+future + 3600000), shiftId='hours-opportunity-day', waiter='test3';
  for(const user of ['test1','test2','test3']) {
    await request('/operations/shifts',{user,status:404});
    await request('/operations/shifts',{user,method:'POST',body:{},status:404});
    await request('/operations/shifts/retired/signup',{user,method:'POST',status:404});
    await request('/operations/shifts/retired/cancel',{user,method:'POST',status:404});
  }
  sql('VMS_DB',`INSERT INTO positions(id,project_id,name,created_by,seats,status) VALUES('hours-position','${projectId}','تطوع لاختبار الساعات','test1',1,'filled'); INSERT INTO position_applications(id,position_id,membership_number,status) VALUES('hours-application','hours-position','test3','accepted'); INSERT INTO ops_shifts(id,project_id,position_id,title,starts_at,ends_at,capacity,created_by) VALUES('${shiftId}','${projectId}','hours-position','مشاركة اختبار','${future.toISOString()}','${end.toISOString()}',1,'test1'); INSERT INTO position_schedule_dates(position_id,volunteer_date,shift_id) VALUES('hours-position','${future.toISOString().slice(0,10)}','${shiftId}');`);
  await request('/operations/hours',{user:'test4',method:'POST',body:{shiftId,minutes:60,note:'محاولة غير مقبول'},status:403});
  assert.equal((await request('/operations/hours/eligible',{user:waiter})).days.length,0);
  sql('VMS_DB',`INSERT INTO ops_shifts(id,project_id,title,starts_at,ends_at,capacity,created_by) VALUES('retired-booking','${projectId}','سجل سابق غير ظاهر','2000-01-01T08:00:00Z','2000-01-01T10:00:00Z',2,'test1'); INSERT INTO ops_shift_signups(id,shift_id,membership_number,status) VALUES('retired-signup','retired-booking','test3','confirmed'); INSERT INTO absence_requests(id,shift_id,membership_number,requested_by,deadline_at) VALUES('retired-absence','retired-booking','test3','test1','2000-01-05');`);
  await request('/operations/attendance/retired-booking',{status:404});
  await request('/operations/hours',{user:'test3',method:'POST',body:{shiftId:'retired-booking',minutes:60,note:'حجز سابق'},status:403});
  assert(!(await request('/operations/attendance')).shifts.some(s=>s.id==='retired-booking'));
  await request('/operations/jobs/run',{method:'POST'});
  assert.match(sql('VMS_DB',"SELECT status retired_absence_status FROM absence_requests WHERE id='retired-absence'"),/"retired_absence_status":\s*"awaiting"/);
  pass('Retired shift creation, browsing, booking and cancellation return 404 for all roles; legacy bookings do not surface or cause absence penalties, and opportunity hours require an accepted application');
  await request("/operations/hours", {
    user: waiter,
    method: "POST",
    body: { shiftId, minutes: 60, note: "مساهمة" },
    status: 400,
  });
  const pastStart = new Date(Date.now() - 7200000).toISOString(),
    pastEnd = new Date(Date.now() - 3600000).toISOString();
  sql(
    "VMS_DB",
    `UPDATE ops_shifts SET starts_at='${pastStart}',ends_at='${pastEnd}' WHERE id='${shiftId}'`,
  );
  await request('/operations/hours',{user:waiter,method:'POST',body:{shiftId,minutes:60,note:'قبل تأكيد الحضور'},status:403});
  await request(`/operations/attendance/${shiftId}/${waiter}/mark`,{method:'POST',body:{status:'attended'}});
  assert.equal((await request(`/operations/attendance/${shiftId}/confirm`,{method:'POST'})).requested,1);
  await request("/operations/hours", {
    user: waiter,
    method: "POST",
    body: { shiftId, minutes: 90, note: "أكثر من المدة" },
    status: 400,
  });
  await request("/operations/hours", {
    user: waiter,
    method: "POST",
    body: { shiftId, minutes: 60, note: "مشاركة مكتملة" },
    status: 201,
  });
  const hour = (await request("/operations/hours")).hours[0];
  await request(`/operations/hours/${hour.id}/review`, {
    user: waiter,
    method: "POST",
    body: { status: "approved", note: "اعتماد ذاتي" },
    status: 403,
  });
  await request(`/operations/hours/${hour.id}/review`, {
    method: "POST",
    body: { status: "approved" },
  });
  const cert = await request(`/certificates/${hour.certificate_token}`, {
    user: null,
  });
  assert.equal(cert.certificate.verified, true);
  assert(!("membership_number" in cert.certificate));
  pass("Hours duration, independent approval and minimal public certificate");
  const fields = [
    {
      id: "kind",
      label: "نوع المشاركة",
      type: "select",
      required: true,
      options: ["تقنية", "تنظيم"],
    },
    {
      id: "details",
      label: "التفاصيل التقنية",
      type: "text",
      required: true,
      options: [],
      condition: { fieldId: "kind", equals: "تقنية" },
    },
  ];
  const { id: formId } = await request("/operations/forms", {
    method: "POST",
    body: {
      projectId,
      title: "نموذج اختبار",
      description: "للاختبار",
      status: "draft",
      fields,
    },
    status: 201,
  });
  await request(`/operations/forms/${formId}`, { user: "test2", status: 403 });
  await request(`/public/forms/${formId}`,{user:null,status:404});
  assert(
    !(
      await request("/operations/search?q=نموذج", { user: "test2" })
    ).results.some((s) => s.id === formId),
  );
  await request(`/operations/forms/${formId}`, {
    method: "PUT",
    body: {
      projectId,
      title: "نموذج اختبار",
      description: "للاختبار",
      status: "published",
      fields,
    },
  });
  const { form } = await request(`/operations/forms/${formId}`, {
    user: "test2",
  });
  await request(`/operations/forms/${formId}/submit`, {
    user: "test2",
    method: "POST",
    body: { version: form.version, answers: { kind: "تقنية" } },
    status: 400,
  });
  await request(`/operations/forms/${formId}/submit`, {
    user: "test2",
    method: "POST",
    body: {
      version: form.version,
      answers: { kind: "تنظيم", details: "يجب تجاهل السؤال المخفي" },
    },
    status: 201,
  });
  await request(`/operations/forms/${formId}/submit`, {
    user: "test2",
    method: "POST",
    body: { version: form.version, answers: { kind: "تنظيم" } },
    status: 409,
  });
  await request(`/operations/forms/${formId}/responses`, {
    user: "test3",
    status: 403,
  });
  const response = (await request(`/operations/forms/${formId}/responses`))
    .responses[0];
  assert.deepEqual(response.answers, { kind: "تنظيم" });
  assert.equal(response.form_snapshot.fields.length, 2);
  pass(
    "Draft access, conditional required fields, hidden-answer removal, duplicate and response privacy",
  );
  await request(`/operations/forms/${formId}`, {
    method: "PUT",
    body: {
      projectId,
      title: "نسخة جديدة",
      description: "",
      status: "published",
      fields,
    },
  });
  await request(`/operations/forms/${formId}/submit`, {
    user: "test3",
    method: "POST",
    body: { version: form.version, answers: { kind: "تنظيم" } },
    status: 409,
  });
  pass("Form version conflict and historical snapshot");
  const publicFields=[{id:'gender',label:'الجنس',type:'select',required:true,options:['أنثى','ذكر']},{id:'age',label:'الفئة العمرية',type:'select',required:true,options:['18–25','26–35']},{id:'topics',label:'الاهتمامات',type:'multiselect',required:true,options:['قراءة','رياضة']},{id:'detail',label:'تفاصيل إضافية',type:'text',required:true,options:[],condition:{fieldId:'gender',equals:'ذكر'}}];
  const publicForm=(await request('/operations/forms',{method:'POST',body:{projectId,title:'نموذج عام مع إحصاءات',description:'اختبار المنتسبين والضيوف',status:'published',fields:publicFields},status:201})).id;
  const publicMeta=(await request(`/public/forms/${publicForm}`,{user:null})).form;
  assert.deepEqual(Object.keys(publicMeta).sort(),['id','title','description','fields','version'].sort());
  await request(`/operations/forms/${publicForm}/responses`,{user:null,status:401});
  await request(`/operations/forms/${publicForm}/statistics`,{user:null,status:401});
  await request(`/operations/forms/${publicForm}/statistics`,{user:'test2',status:403});
  const guestBody={version:publicMeta.version,guest_name:'زائر اختباري',submission_key:crypto.randomUUID(),answers:{gender:'ذكر',age:'26–35',topics:['قراءة','رياضة','رياضة'],detail:'جواب تفصيلي خاص'}};
  await request(`/public/forms/${publicForm}/submit`,{user:null,method:'POST',body:{...guestBody,membership_number:'test1'},status:400});
  await request(`/public/forms/${publicForm}/submit`,{user:null,method:'POST',body:{...guestBody,website:'spam'},status:400});
  await request(`/public/forms/${publicForm}/submit`,{user:null,method:'POST',body:{...guestBody,version:999},status:409});
  await request(`/public/forms/${publicForm}/submit`,{user:null,method:'POST',body:{...guestBody,answers:{...guestBody.answers,detail:''}},status:400});
  await request(`/public/forms/${publicForm}/submit`,{user:null,method:'POST',body:guestBody,status:201});
  await request(`/public/forms/${publicForm}/submit`,{user:null,method:'POST',body:guestBody,status:409});
  await request(`/operations/forms/${publicForm}/submit`,{user:'test2',method:'POST',body:{version:publicMeta.version,answers:{gender:'أنثى',age:'18–25',topics:['قراءة'],detail:'إجابة مخفية لا تحفظ'}},status:201});
  let publicStats=await request(`/operations/forms/${publicForm}/statistics`);
  assert.equal(publicStats.total,2);assert.equal(publicStats.members,1);assert.equal(publicStats.guests,1);
  const topicChart=publicStats.charts.find(q=>q.id==='topics');assert.equal(topicChart.answered,2);assert.deepEqual(topicChart.options.map(o=>[o.count,o.percent]),[[2,100],[1,50]]);
  const publicRows=(await request(`/operations/forms/${publicForm}/responses`)).responses;
  assert.equal(publicRows.find(r=>r.respondent_type==='guest').display_name,guestBody.guest_name);
  assert.deepEqual(publicRows.find(r=>r.respondent_type==='guest').answers.topics,['قراءة','رياضة']);
  assert(!publicRows.find(r=>r.respondent_type==='member').answers.detail);
  assert(publicRows.every(r=>!('rate_key' in r)&&!('submission_key' in r)));
  let publicBulk='';const quoteSql=v=>`'${String(v).replaceAll("'","''")}'`;
  for(let i=0;i<99;i++)publicBulk+=`INSERT INTO ops_form_guest_submissions(id,form_id,guest_name,submission_key,rate_key,answers,form_snapshot,version) VALUES('guest-page-${i}','${publicForm}','زائر ${i}','key-${i}','fixture',${quoteSql(JSON.stringify({...guestBody.answers,topics:['قراءة','رياضة']}))},${quoteSql(JSON.stringify({title:'نموذج عام مع إحصاءات',fields:publicFields}))},1);\n`;
  const publicBulkFile=resolve(runDir,'public-form-fixtures.sql');writeFileSync(publicBulkFile,publicBulk);cli(['d1','execute','VMS_DB','--local','--persist-to',state,'--file',publicBulkFile]);
  publicStats=await request(`/operations/forms/${publicForm}/statistics`);assert.equal(publicStats.total,101);assert.equal(publicStats.guests,100);assert.equal(publicStats.charts.find(q=>q.id==='topics').options[0].count,101);
  const publicFirst=await request(`/operations/forms/${publicForm}/responses`),publicLast=await request(`/operations/forms/${publicForm}/responses?offset=100`);assert.equal(publicFirst.responses.length,25);assert.equal(publicFirst.total,101);assert.equal(publicLast.responses.length,1);
  const guestOnly=await request(`/operations/forms/${publicForm}/responses?kind=guest`);assert.equal(guestOnly.total,100);assert(guestOnly.responses.every(r=>r.respondent_type==='guest'));
  await request(`/operations/forms/${publicForm}`,{method:'PUT',body:{projectId,title:'أسئلة تغيّرت',description:'',status:'published',fields:publicFields.map(f=>f.id==='gender'?{...f,label:'سؤال مختلف',options:['أ','ب']}:f)}});
  assert.equal((await request(`/operations/forms/${publicForm}/statistics`)).charts.find(q=>q.id==='gender').label,'الجنس');
  await request(`/operations/forms/${publicForm}`,{method:'PUT',body:{projectId,title:'نموذج مغلق',description:'',status:'closed',fields:publicFields}});
  await request(`/public/forms/${publicForm}`,{user:null,status:404});
  await request(`/public/forms/${publicForm}/submit`,{user:null,method:'POST',body:{...guestBody,submission_key:crypto.randomUUID()},status:404});
  pass('Public form access for guests, member identity protection, validation, repeat protection, closed-form privacy and complete historical statistics over paginated mixed responses');
  let bulk = `INSERT INTO positions(id,project_id,name,created_by,seats,status) VALUES('bulk-position','${projectId}','اختبار الصفحات','test1',55,'closed');\n`;
  for (let i = 0; i < 55; i++)
    bulk += `INSERT INTO project_members(project_id,membership_number,role) VALUES('${projectId}','page-member-${i}','member'); INSERT INTO position_applications(id,position_id,membership_number,status) VALUES('page-application-${i}','bulk-position','page-member-${i}','pending');\n`;
  for (let i = 0; i < 101; i++)
    bulk += `INSERT INTO ops_form_submissions(id,form_id,membership_number,answers,form_snapshot,version) VALUES('page-response-${i}','${formId}','page-member-${i}','{}','{"title":"اختبار","fields":[]}',1);\n`;
  const bulkFile = resolve(runDir, "pagination-fixtures.sql");
  writeFileSync(bulkFile, bulk);
  cli([
    "d1",
    "execute",
    "VMS_DB",
    "--local",
    "--persist-to",
    state,
    "--file",
    bulkFile,
  ]);
  const firstPage = await request("/operations/requests?status=pending"),
    lastPage = await request("/operations/requests?status=pending&offset=50");
  assert.equal(firstPage.applications.length, 50);
  assert.equal(lastPage.applications.length, 5);
  assert.equal(firstPage.pagination.total, 55);
  const tailResponses = await request(
    `/operations/forms/${formId}/responses?offset=100`,
  );
  assert.equal(tailResponses.total, 102);
  assert.equal(tailResponses.responses.length, 2);
  const tailMembers = await request("/operations/admin?membersOffset=50");
  const headMembers = await request("/operations/admin");
  const allMemberRows = [...headMembers.members, ...tailMembers.members];
  assert.equal(new Set(allMemberRows.map(row => row.membership_number)).size, allMemberRows.length);
  assert.equal(allMemberRows.length, tailMembers.totalMembers);
  assert.equal(headMembers.members.length,50);
  for(let i=0;i<55;i++) assert(allMemberRows.some(row => row.membership_number===`page-member-${i}`));
  pass(
    "Paginated requests, member administration and complete response traversal",
  );
  const pos = await request("/positions", {
    method: "POST",
    body: {
      projectId,
      name: "فرصة اختبار",
      createdBy: "test1",
      seats: 1,
      status: "open",
    },
    status: 201,
  });
  await request(`/positions/${pos.position.id}/applications`, {
    user: "test2",
    method: "POST",
    body: { motivationLetter: "أرغب بالمشاركة" },
    status: 201,
  });
  const application = (await request("/operations/requests")).applications.find(
    (a) => a.position_id === pos.position.id,
  );
  const applicationNotice=(await request('/operations/notifications')).notifications.find(n=>n.application?.id===application.id);
  assert(applicationNotice?.application.can_review);
  assert.equal(applicationNotice.application.status,'pending');
  assert.equal(applicationNotice.application.details_href,`/positions/${pos.position.id}/edit`);
  for(const other of ['test2','test3'])assert(!(await request('/operations/notifications',{user:other})).notifications.some(n=>n.title==='طلب تطوّع جديد'&&n.body.includes('فرصة اختبار')));
  await request(`/operations/applications/${application.id}/review`, {
    user: "test3",
    method: "POST",
    body: { status: "accepted", note: "غير مسموح" },
    status: 403,
  });
  await request(`/operations/applications/${application.id}/review`, {
    method: "POST",
    body: { status: "accepted", note: "مرحباً بالفريق" },
  });
  const decisionHistory=(await request('/operations/requests')).history;
  const namedDecision=decisionHistory.find(h=>h.entity_id===application.id&&h.actor==='test1');
  assert(namedDecision?.actor_name && namedDecision.actor_name!=='test1');
  assert.equal((await request('/operations/notifications')).notifications.find(n=>n.id===applicationNotice.id).application.status,'accepted');
  await request(`/operations/applications/${application.id}/review`,{method:'POST',body:{status:'rejected',note:'قرار مكرر'},status:409});
  const actorNames=(await request('/engagement/names?ids=test1,test2,missing-member',{user:'test2'})).names;
  assert.equal(actorNames.test1,namedDecision.actor_name);
  assert.equal(actorNames['missing-member'],'الاسم غير متاح');
  assert(Object.values(actorNames).every(name=>typeof name==='string'&&!name.includes('@')));
  await request('/engagement/names?ids=test1',{user:null,status:401});
  await request(`/engagement/names?ids=${Array.from({length:51},(_,i)=>`unknown-${i}`).join(',')}`,{status:400});
  assert(
    (
      await request("/operations/notifications", { user: "test2" })
    ).notifications.some((n) => n.title === "تم قبول طلبك"),
  );
  pass("Central application approval and recipient notification");
  await request("/operations/preferences", {
    user: "test2",
    method: "POST",
    body: { in_app: true, email: true, telegram: true, reminders: true },
  });
  sql(
    "VMS_DB",
    `INSERT INTO tasks(id,project_id,name,created_by,assigned_to,status,due_date) VALUES('fixture-reminder','${projectId}','تذكير اختبار','test1','test2','open','2020-01-01')`,
  );
  await request("/operations/jobs/run", { method: "POST" });
  const n1 = (await request("/operations/notifications", { user: "test2" }))
    .notifications.length;
  await request("/operations/jobs/run", { method: "POST" });
  assert.equal(
    (await request("/operations/notifications", { user: "test2" }))
      .notifications.length,
    n1,
  );
  const delivery = (await request("/operations/admin")).deliveries;
  assert(delivery.length >= 2);
  assert(delivery.every((d) => d.status === "blocked"));
  assert(
    delivery.every(
      (d) =>
        d.membership_number === "test2" &&
        d.display_name === "عضو اختبار 2" &&
        typeof d.title === "string",
    ),
  );
  pass("Reminder deduplication and strict outbound isolation");
  await request("/operations/jobs/run", {
    user: "test2",
    method: "POST",
    status: 403,
  });
  const combinedImpact = await request("/operations/impact", {
    user: waiter,
  });
  assert.equal(combinedImpact.shift_minutes, 60);
  assert.equal(combinedImpact.task_minutes, waiter === "test2" ? 300 : 0);
  assert.equal(combinedImpact.approved_minutes, waiter === "test2" ? 360 : 60);
  assert.equal(
    (await request("/operations/overview", { user: waiter })).summary
      .approved_minutes,
    combinedImpact.approved_minutes,
    "Shift and task sources counted once in both summaries",
  );
  const reports = await request("/operations/reports");
  assert.equal(reports.projects.find((p) => p.id === projectId).minutes, 60);
  assert.equal(
    (await request("/operations/reports", { user: "test3" })).projects.length,
    0,
  );
  pass("Permission-scoped reports and approved impact totals");
  const view = await request("/operations/views", {
    user: "test2",
    method: "POST",
    body: { name: "بحثي", query: "اختبار", kind: "all" },
    status: 201,
  });
  await request(`/operations/views/${view.id}`, {
    user: "test3",
    method: "DELETE",
  });
  assert(
    (await request("/operations/views", { user: "test2" })).views.some(
      (v) => v.id === view.id,
    ),
  );
  pass("Saved-view ownership");
  const earned=await request('/engagement/members/test2',{user:'test3'});assert.equal(earned.metrics.minutes,(await request('/operations/impact',{user:'test2'})).approved_minutes);assert(earned.badges.find(b=>b.id==='first').earned);assert(!earned.badges.find(b=>b.id==='hours-20').earned);
  assert.equal(earned.email,null);assert.equal(earned.phoneNumber,null);
  const community=await request('/engagement/community?q=test2',{user:'test3'});assert.equal(community.members.length,1);assert.equal(community.members[0].membershipNumber,'test2');
  await request('/engagement/members/test2',{user:null,status:401});
  pass('Community and member achievements use approved work, preserve archive credit and expose no contact data');
  await request('/profile/test2',{user:'test2',method:'PUT',body:{phoneNumber:'+000000002'}});
  await request('/engagement/privacy',{user:'test2',method:'PUT',body:{phone_public:false,email_public:false,photo_public:false}});
  assert.equal((await request('/engagement/members/test2',{user:'test3'})).email,null);
  assert.equal((await request('/engagement/members/test2',{user:'test3'})).phoneNumber,null);
  assert.equal((await request('/engagement/members/test2')).phoneNumber,'+000000002');
  await request('/engagement/privacy',{user:'test3',method:'PUT',body:{membershipNumber:'test2',phone_public:true,email_public:true,photo_public:true},status:400});
  const imageData=new FormData();imageData.set('image',new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1kAAAAASUVORK5CYII=','base64')],'avatar.png',{type:'image/png'}));
  const imageResponse=await fetch(base+'/profile/picture',{method:'PUT',headers:{Authorization:'Bearer '+tokens.test2},body:imageData});assert.equal(imageResponse.status,200);const imageUrl=(await imageResponse.json()).profilePictureUrl;
  const imageOther=await fetch(imageUrl,{headers:{Authorization:'Bearer '+tokens.test3}});assert.equal(imageOther.status,403);
  assert.equal((await fetch(imageUrl)).status,401);
  const imageAdmin=await fetch(imageUrl,{headers:{Authorization:'Bearer '+tokens.test1}});assert.equal(imageAdmin.status,200);assert.equal(imageAdmin.headers.get('cache-control'),'private, no-store');
  await request('/engagement/privacy',{user:'test2',method:'PUT',body:{phone_public:true,email_public:true,photo_public:true}});
  const visible=await request('/engagement/members/test2',{user:'test3'});assert.equal(visible.email,'test2@example.invalid');assert.equal(visible.phoneNumber,'+000000002');assert(visible.profilePictureUrl);
  assert.equal((await fetch(imageUrl,{headers:{Authorization:'Bearer '+tokens.test3}})).status,200);
  await request('/engagement/privacy',{method:'PUT',body:{phone_public:false,email_public:false,photo_public:false}});
  const teammateContact=await request(`/project-members/${projectId}/test1/contact`,{user:'test2'});assert.equal(teammateContact.contact.email,null);
  pass('Privacy hides contact fields and image bytes from peers, allows authorized administration, and prevents preference spoofing');


  const disposable=(await request('/projects',{method:'POST',body:{name:'مشروع للحذف التجريبي',owner:'test1',status:'active'},status:201})).project;
  await request(`/projects/${disposable.id}`,{user:null,method:'DELETE',status:401});
  await request(`/projects/${disposable.id}`,{user:'test2',method:'DELETE',status:403});
  const disposablePosition=(await request('/positions',{method:'POST',body:{projectId:disposable.id,name:'فرصة للحذف التجريبي',createdBy:'test1',seats:2,status:'open'},status:201})).position;
  sql('VMS_DB',`INSERT INTO position_applications(id,position_id,membership_number,status) VALUES('cancel-fixture','${disposablePosition.id}','test3','pending');`);
  await request('/position-applications/cancel-fixture/self-cancel',{user:'test2',method:'POST',status:403});
  await request('/position-applications/cancel-fixture/self-cancel',{user:'test3',method:'POST'});
  assert(!(await request(`/positions/${disposablePosition.id}`)).position.applications.some(a=>a.id==='cancel-fixture'));
  await request(`/positions/${disposablePosition.id}`,{user:'test2',method:'DELETE',status:403});
  await request(`/positions/${disposablePosition.id}`,{method:'DELETE'});
  await request(`/positions/${disposablePosition.id}`,{status:404});
  sql('VMS_DB',`INSERT INTO positions(id,project_id,name,created_by,seats,status) VALUES('protected-position','${disposable.id}','فرصة مرتبطة بمقبول','test1',1,'filled'); INSERT INTO position_applications(id,position_id,membership_number,status) VALUES('protected-application','protected-position','test3','accepted');`);
  await request('/position-applications/protected-application/self-cancel',{user:'test3',method:'POST',status:400});
  await request('/positions/protected-position',{method:'DELETE',status:409});
  await request(`/projects/${disposable.id}`,{method:'DELETE',status:409});
  await request(`/projects/${projectId}`,{method:'DELETE',status:409});
  assert.equal((await request('/operations/impact',{user:'test2'})).task_minutes,300);
  const clean=(await request('/projects',{method:'POST',body:{name:'مشروع فارغ آمن',owner:'test1',status:'active'},status:201})).project;
  sql('VMS_DB',`INSERT INTO tasks(id,project_id,name,created_by,status) VALUES('disposable-task','${clean.id}','مهمة تجريبية للحذف','test1','open'); INSERT INTO positions(id,project_id,name,created_by,seats,status) VALUES('disposable-position','${clean.id}','فرصة فارغة','test1',1,'open'); INSERT INTO position_applications(id,position_id,membership_number,status) VALUES('disposable-app','disposable-position','test3','pending');`);
  await request(`/projects/${clean.id}`,{method:'DELETE'});
  await request(`/projects/${clean.id}`,{status:404});await request('/tasks/disposable-task',{status:404});await request('/positions/disposable-position',{status:404});
  const deletionLog=(await request('/operations/admin')).logs.find(a=>a.action==='project.delete'&&a.entity_id===clean.id);assert(deletionLog);assert.equal(deletionLog.entityName,'مشروع فارغ آمن');
  pass('Project and position deletion require management, cancellation is owner-only, dependent participation history is protected and deletion is audited');

  const originalSessions = (
    await request("/operations/sessions", { user: "test4" })
  ).sessions;
  const originalSession = originalSessions.find((s) => s.is_current);
  assert(originalSession);
  assert.equal(originalSessions.filter((s) => s.is_current).length, 1);
  tokens["test4-previous"] = tokens.test4;
  await login("test4");
  const newSessions = (await request("/operations/sessions", { user: "test4" }))
    .sessions;
  const session = newSessions.find((s) => s.is_current);
  assert(session);
  assert.notEqual(session.id, originalSession.id);
  assert.equal(newSessions.filter((s) => s.is_current).length, 1);
  assert.equal(
    newSessions.find((s) => s.id === originalSession.id).is_current,
    false,
  );
  const previousSessions = (
    await request("/operations/sessions", { user: "test4-previous" })
  ).sessions;
  assert.equal(
    previousSessions.find((s) => s.is_current).id,
    originalSession.id,
  );
  assert.equal(
    previousSessions.find((s) => s.id === session.id).is_current,
    false,
  );
  pass(
    "Current-session marker follows the authenticated token independently on each device",
  );
  await request(`/operations/sessions/${session.id}/revoke`, {
    user: "test4",
    method: "POST",
  });
  await request("/operations/overview", { user: "test4", status: 401 });
  pass("Immediate access-token revocation for new sessions");
  await login("test4");
  const setup = await request("/operations/security/setup", {
    user: "test4",
    method: "POST",
    body: { password },
  });
  const confirm = await request("/operations/security/confirm", {
    user: "test4",
    method: "POST",
    body: { code: code32(setup.secret) },
  });
  assert.equal(confirm.codes.length, 8);
  await request("/login", {
    user: null,
    method: "POST",
    body: { identifier: "test4", password },
    status: 401,
  });
  await login("test4", confirm.codes[0]);
  await request("/login", {
    user: null,
    method: "POST",
    body: { identifier: "test4", password, otp: confirm.codes[0] },
    status: 401,
  });
  await request("/operations/security/disable", {
    user: "test4",
    method: "POST",
    body: { password, code: confirm.codes[1] },
  });
  await login("test4");
  pass("MFA enrollment, required challenge, single-use recovery and disable");
  sql('VMS_DB',`INSERT INTO ops_shifts(id,project_id,title,starts_at,ends_at,capacity,created_by) VALUES('attendance-past','${projectId}','حضور اختباري','2019-01-01T08:00:00Z','2019-01-01T10:00:00Z',5,'test1'),('attendance-future','${projectId}','تطوع مستقبلي','2099-01-01T08:00:00Z','2099-01-01T10:00:00Z',5,'test1'); INSERT INTO positions(id,project_id,name,created_by,seats,status) VALUES('attendance-position','${projectId}','فرصة حضور','test1',5,'open'); UPDATE ops_shifts SET position_id='attendance-position' WHERE id IN ('attendance-past','attendance-future'); INSERT INTO position_schedule_dates(position_id,volunteer_date,shift_id) VALUES('attendance-position','2019-01-01','attendance-past'),('attendance-position','2099-01-01','attendance-future'); INSERT INTO position_applications(id,position_id,membership_number,status) VALUES('attendance-two','attendance-position','test2','accepted'),('attendance-three','attendance-position','test3','accepted');`);
  await request('/operations/attendance/attendance-past',{user:'test3',status:403});
  await request('/operations/attendance/attendance-past/test2/mark',{user:'test3',method:'POST',body:{status:'absent'},status:403});
  await request('/operations/attendance/attendance-future/test2/mark',{method:'POST',body:{status:'absent'},status:409});
  const absenceIds={};
  for(const member of ['test2','test3']){
    await request(`/operations/attendance/attendance-past/${member}/mark`,{method:'POST',body:{status:'absent',requestExcuse:true}});
    absenceIds[member]=(await request('/operations/attendance/attendance-past')).roster.find(r=>r.membership_number===member).request_id;
    assert(absenceIds[member],'Marking absent must send the explanation form automatically');
    await request(`/operations/attendance/attendance-past/${member}/request`,{method:'POST',status:409});
  }
  assert((await request('/operations/attendance',{user:'test2'})).mine.some(r=>r.id===absenceIds.test2));
  await request(`/operations/absence/${absenceIds.test2}/respond`,{user:'test3',method:'POST',body:{reason:'عذر عضو آخر'},status:409});
  await request(`/operations/absence/${absenceIds.test2}/respond`,{user:'test2',method:'POST',body:{reason:'طارئ عائلي منعني من الحضور'}});
  sql('VMS_DB',"UPDATE absence_requests SET deadline_at=datetime('now','-1 day');");
  for(let i=0;i<2;i++){const job=await fetch(`${base}/internal/operations-jobs`,{method:'POST',headers:{'X-API-Key':config.vars.INTERNAL_SECRET}});assert.equal(job.status,200);}
  const roster=(await request('/operations/attendance/attendance-past')).roster;
  assert.equal(roster.find(r=>r.membership_number==='test2').request_status,'submitted');
  assert.equal(roster.find(r=>r.membership_number==='test3').request_status,'expired');
  assert(sql('VMS_DB',"SELECT COUNT(*) n FROM ops_audit WHERE action='attendance.expired'").includes('1'));
  const adminApps=(await request('/operations/requests')).applications.filter(a=>a.membership_number==='test3');
  assert(adminApps.some(a=>a.absence_warnings.some(w=>w.id===absenceIds.test3)));
  assert((await request('/operations/requests',{user:'test3'})).applications.every(a=>!('absence_warnings' in a)));
  await request(`/operations/absence/${absenceIds.test2}/review`,{user:'test2',method:'POST',body:{accepted:true,note:'قبول العذر'},status:403});
  await request(`/operations/absence/${absenceIds.test2}/review`,{method:'POST',body:{accepted:true,note:'قبلنا العذر المرسل'}});
  await request(`/operations/absence/${absenceIds.test3}/review`,{method:'POST',body:{accepted:true,note:'تم التواصل وقبول العذر المتأخر'}});
  assert((await request('/operations/attendance/attendance-past')).roster.every(r=>r.request_status==='accepted'));
  pass('Attendance authorization, three-day form deadline, answered exemption, one-time expiry, private application warnings and administrative correction');
  const fbBody={kind:'bug',subject:'اختبار بلاغ خاص',description:'تفاصيل سرية تجريبية لا تظهر لأي عضو آخر',page_path:'/profile',steps:'فتح الملف ثم الحفظ',expected:'حفظ البيانات'};
  const feedback=(await request('/operations/feedback',{user:'test3',method:'POST',body:fbBody,status:201}));
  await request('/operations/feedback',{user:'test3',status:403});
  await request('/operations/feedback',{user:null,status:401});
  assert.equal((await request('/operations/feedback/access',{user:'test3'})).can_manage,false);
  await request(`/operations/feedback/${feedback.id}/review`,{user:'test3',method:'POST',body:{status:'resolved',note:'محاولة تعديل'},status:403});
  await request('/operations/feedback',{user:'test3',method:'POST',body:{...fbBody,status:'resolved'},status:400});
  await request('/operations/feedback',{user:'test3',method:'POST',body:{...fbBody,page_path:'/profile?token=secret'},status:400});
  const privateItem=(await request('/operations/feedback')).items.find(r=>r.id===feedback.id);
  assert.equal(privateItem.description,fbBody.description);assert.equal(privateItem.membership_number,'test3');assert(privateItem.display_name);
  await request(`/operations/feedback/${feedback.id}/review`,{method:'POST',body:{status:'in_progress',note:'تم تحويل المشكلة للمتابعة'}});
  assert((await request('/operations/feedback?status=in_progress')).items.some(r=>r.id===feedback.id));
  for(let i=0;i<4;i++)await request('/operations/feedback',{user:'test3',method:'POST',body:fbBody,status:201});
  await request('/operations/feedback',{user:'test3',method:'POST',body:fbBody,status:429});
  const searchPrivate=await request(`/operations/search?q=${encodeURIComponent('تفاصيل سرية تجريبية')}`,{user:'test2'});
  assert(!JSON.stringify(searchPrivate).includes(fbBody.description));
  pass('Confidential feedback inbox, administrative triage, strict input, sender identity, no public search leakage and per-member submission rate limit');
  const noticeProject=(await request('/projects',{method:'POST',body:{name:'إشعارات المسؤول فقط',description:'اختبار معزول',owner:'test1',status:'active'},status:201})).project;
  sql('VMS_DB',`INSERT INTO project_members(project_id,membership_number,role) VALUES('${noticeProject.id}','test2','manager'),('${noticeProject.id}','test3','manager');`);
  const managerPosition=(await request('/positions',{user:'test2',method:'POST',body:{projectId:noticeProject.id,name:'فرصة أنشأها المدير',createdBy:'test2',seats:2,status:'open'},status:201})).position;
  const managerApplication=(await request(`/positions/${managerPosition.id}/applications`,{user:'test4',method:'POST',body:{motivationLetter:'طلب اختبار'},status:201})).positionApplication;
  const managerNotice=(await request('/operations/notifications',{user:'test2'})).notifications.find(n=>n.application?.id===managerApplication.id);
  assert(managerNotice?.application.can_review);
  for(const note of ['x'.repeat(1001)]){
    await request(`/operations/applications/${managerApplication.id}/review`,{user:'test2',method:'POST',body:{status:'rejected',...(note!==undefined?{note}:{})},status:400});
    await request(`/position-applications/${managerApplication.id}`,{user:'test2',method:'PUT',body:{status:'rejected',...(note!==undefined?{note}:{})},status:400});
  }
  assert.equal((await request('/operations/notifications',{user:'test2'})).notifications.find(n=>n.id===managerNotice.id).application.status,'pending');
  for(const other of ['test1','test3','test4'])assert(!(await request('/operations/notifications',{user:other})).notifications.some(n=>n.title==='طلب تطوّع جديد'&&n.body.includes('فرصة أنشأها المدير')));
  await request(`/operations/applications/${managerApplication.id}/review`,{user:'test4',method:'POST',body:{status:'accepted',note:'لا يمكن اعتماد طلبي'},status:403});
  await request(`/operations/applications/${managerApplication.id}/review`,{user:'test2',method:'POST',body:{status:'rejected',note:'رفض من الإشعارات'}});
  assert.equal((await request('/operations/notifications',{user:'test2'})).notifications.find(n=>n.id===managerNotice.id).application.status,'rejected');
  assert.equal((await request('/operations/notifications',{user:'test2'})).notifications.find(n=>n.id===managerNotice.id).application.review_note,'رفض من الإشعارات');
  assert((await request('/operations/requests?status=rejected',{user:'test4'})).applications.some(a=>a.id===managerApplication.id&&a.review_note.includes('رفض من الإشعارات')));
  const fallbackPosition=(await request('/positions',{user:'test2',method:'POST',body:{projectId:noticeProject.id,name:'فرصة مسؤول سابق',createdBy:'test2',seats:2,status:'open'},status:201})).position;
  sql('VMS_DB',`UPDATE project_members SET role='observer' WHERE project_id='${noticeProject.id}' AND membership_number='test2';`);
  const fallbackApplication=(await request(`/positions/${fallbackPosition.id}/applications`,{user:'test4',method:'POST',body:{motivationLetter:'طلب بعد تغيير الإدارة'},status:201})).positionApplication;
  assert((await request('/operations/notifications')).notifications.some(n=>n.application?.id===fallbackApplication.id));
  assert(!(await request('/operations/notifications',{user:'test2'})).notifications.some(n=>n.title==='طلب تطوّع جديد'&&n.body.includes('فرصة مسؤول سابق')));
  await request(`/position-applications/${fallbackApplication.id}`,{method:'PUT',body:{status:'rejected',note:'لا يتوافق موعد الفرصة مع تفرغ المتقدم'}});
  assert((await request('/operations/requests?status=rejected',{user:'test4'})).applications.some(a=>a.id===fallbackApplication.id&&a.review_note.includes('لا يتوافق موعد الفرصة')));
  assert((await request('/operations/notifications',{user:'test4'})).notifications.some(n=>n.body.includes('لا يتوافق موعد الفرصة')));
  pass('Actionable application notifications, one responsible recipient, no broadcasts, stale-decision protection and fallback to current owner');
  pass('Optional public review messages enforce their length limit, persist in decisions and remain visible to the applicant and responsible administrator');
  sql('VMS_DB',"INSERT INTO projects(id,name,owner,status) VALUES('dated-project','مشروع المواعيد والحضور','test3','active'); INSERT INTO project_members(project_id,membership_number,role) VALUES('dated-project','test2','manager');");
  const scheduledPosition=(await request('/positions',{user:'test2',method:'POST',body:{projectId:'dated-project',name:'فرصة بمواعيد محددة',createdBy:'test2',seats:3,status:'open',dates:['2099-01-03','2001-01-01','2099-01-03']},status:201})).position;
  assert.deepEqual(scheduledPosition.dates,['2001-01-01','2099-01-03']);
  await request('/positions',{user:'test2',method:'POST',body:{projectId:'dated-project',name:'تاريخ غير صالح',createdBy:'test2',dates:['2026-02-30']},status:400});
  const scheduleApplication=(await request(`/positions/${scheduledPosition.id}/applications`,{user:'test4',method:'POST',body:{motivationLetter:'أشارك في الموعدين'},status:201})).positionApplication;
  await request(`/operations/applications/${scheduleApplication.id}/review`,{user:'test2',method:'POST',body:{status:'accepted'}});
  const scheduleShifts=(await request('/operations/attendance',{user:'test2'})).shifts.filter(s=>s.position_id===scheduledPosition.id);assert.equal(scheduleShifts.length,2);
  const pastDay=scheduleShifts.find(s=>Date.parse(s.ends_at)<Date.now()),futureDay=scheduleShifts.find(s=>Date.parse(s.ends_at)>Date.now());
  assert((await request(`/operations/attendance/${pastDay.id}`,{user:'test2'})).roster.some(r=>r.membership_number==='test4'));
  const opportunityAgenda=await request('/agenda?from=2001-01-01&to=2001-02-01',{user:'test4'});assert(opportunityAgenda.participations.some(d=>d.id===pastDay.id));assert(!('shifts' in opportunityAgenda));
  await request(`/operations/attendance/${pastDay.id}`,{user:'test4',status:403});
  for(let i=0;i<2;i++)await request('/operations/jobs/run',{method:'POST'});
  for(const responsible of ['test2'])assert.equal((await request('/operations/notifications',{user:responsible})).notifications.filter(n=>n.title==='حان وقت مراجعة حضور المتطوعين'&&n.body.includes('فرصة بمواعيد محددة')).length,1);
  for(const outsider of ['test1','test3','test4'])assert(!(await request('/operations/notifications',{user:outsider})).notifications.some(n=>n.title==='حان وقت مراجعة حضور المتطوعين'&&n.body.includes('فرصة بمواعيد محددة')));
  await request(`/operations/attendance/${pastDay.id}/test4/mark`,{user:'test2',method:'POST',body:{status:'absent',requestExcuse:true}});
  const scheduledAbsence=(await request('/operations/attendance',{user:'test4'})).mine.find(r=>r.title==='فرصة بمواعيد محددة');assert(scheduledAbsence);
  await request(`/operations/absence/${scheduledAbsence.id}/respond`,{user:'test4',method:'POST',body:{reason:'تعذّر الحضور لظرف طارئ'}});
  assert((await request('/operations/notifications',{user:'test2'})).notifications.some(n=>n.title==='وصل عذر الغياب'&&n.href.includes(pastDay.id)));
  await request(`/operations/attendance/${pastDay.id}/test4/flag`,{user:'test2',method:'POST',body:{reason:' '},status:400});
  await request(`/operations/attendance/${pastDay.id}/test4/flag`,{user:'test4',method:'POST',body:{reason:'محاولة غير مخولة'},status:403});
  await request(`/operations/attendance/${futureDay.id}/test4/flag`,{user:'test2',method:'POST',body:{reason:'لم يحن الموعد'},status:409});
  const administrativeFlag=(await request(`/operations/attendance/${pastDay.id}/test4/flag`,{user:'test2',method:'POST',body:{reason:'غياب دون تنسيق مع فريق المشروع'},status:201})).id;
  await request(`/operations/attendance/${pastDay.id}/test4/flag`,{user:'test2',method:'POST',body:{reason:'تكرار الملاحظة'},status:409});
  const otherPosition=(await request('/positions',{method:'POST',body:{projectId,name:'فرصة يراجعها مدير آخر',createdBy:'test1',seats:1,status:'open'},status:201})).position;
  const otherApplication=(await request(`/positions/${otherPosition.id}/applications`,{user:'test4',method:'POST',body:{motivationLetter:'طلب جديد في مشروع آخر'},status:201})).positionApplication;
  const warnedApplicant=(await request('/operations/requests?status=pending')).applications.find(a=>a.id===otherApplication.id);
  const sharedWarning=warnedApplicant.absence_warnings.find(w=>w.id===administrativeFlag);assert.equal(sharedWarning.flagged_by_name,'عضو اختبار 2');assert.equal(sharedWarning.review_note,'غياب دون تنسيق مع فريق المشروع');assert.equal(warnedApplicant.status,'pending');
  assert((await request('/operations/notifications')).notifications.find(n=>n.application?.id===otherApplication.id).application.absence_warnings.some(w=>w.id===administrativeFlag));
  assert((await request('/operations/requests',{user:'test4'})).applications.every(a=>!('absence_warnings' in a)));
  assert(!JSON.stringify(await request('/engagement/members/test4',{user:'test2'})).includes('غياب دون تنسيق'));
  await request(`/operations/attendance/${pastDay.id}/test4/flag/clear`,{user:'test3',method:'POST',body:{reason:''},status:400});
  await request(`/operations/attendance/${pastDay.id}/test4/flag/clear`,{user:'test3',method:'POST',body:{reason:'تمت المراجعة وتصحيح الملاحظة'}});
  assert(!(await request('/operations/requests?status=pending')).applications.find(a=>a.id===otherApplication.id).absence_warnings.some(w=>w.id===administrativeFlag));
  await request(`/positions/${scheduledPosition.id}`,{user:'test2',method:'DELETE',status:409});
  const unusedScheduled=(await request('/positions',{user:'test2',method:'POST',body:{projectId:'dated-project',name:'تقويم غير مستخدم للحذف',createdBy:'test2',dates:['2099-02-01']},status:201})).position;
  await request(`/positions/${unusedScheduled.id}`,{user:'test2',method:'DELETE'});
  assert(!(await request('/operations/attendance',{user:'test2'})).shifts.some(s=>s.title==='تقويم غير مستخدم للحذف'));
  pass('Opportunity dates, automatic accepted-volunteer roster, end-of-day project-scoped notices, automatic absence forms, private cross-project flags with reasons and author names, documented correction and unused-calendar deletion');
  sql('MEMBERS_DB',`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<300) INSERT INTO users(membership_number,email,password_hash,role,email_verified) SELECT 'bulk'||printf('%03d',i),'bulk'||i||'@example.invalid','${hash}','member',1 FROM n;`);
  const siteMessage={subject:'إعلان داخلي لجميع الأعضاء',body:'هذه رسالة جماعية تجريبية طويلة لا يتم تكرار محتواها لكل عضو.',sendInApp:true,sendEmail:false,sendTelegram:false};
  await request('/assembly/announcements',{user:'test4',method:'POST',body:siteMessage,status:403});
  await request('/assembly/announcements',{method:'POST',body:{...siteMessage,sendInApp:false},status:400});
  const siteBroadcast=await request('/assembly/announcements',{method:'POST',body:siteMessage,status:201});
  assert(siteBroadcast.needsContinue);assert.equal(siteBroadcast.announcement.inAppSent,250);
  await request('/operations/jobs/run',{method:'POST'});
  const deliveredBroadcast=(await request(`/assembly/announcements/${siteBroadcast.announcement.id}`)).announcement;
  assert.equal(deliveredBroadcast.status,'sent');assert.equal(deliveredBroadcast.inAppSent,304);assert.equal(deliveredBroadcast.sendEmail,false);assert.equal(deliveredBroadcast.sendTelegram,false);
  await request(`/assembly/announcements/${deliveredBroadcast.id}/continue`,{method:'POST'});
  assert.equal((await request(`/assembly/announcements/${deliveredBroadcast.id}`)).announcement.inAppSent,304);
  await request('/operations/preferences',{user:'test4',method:'POST',body:{in_app:true,email:false,telegram:false,reminders:true}});
  const broadcastNotification=(await request('/operations/notifications',{user:'test4'})).notifications.filter(n=>n.title===siteMessage.subject);assert.equal(broadcastNotification.length,1);assert(!broadcastNotification[0].body.includes(siteMessage.body));assert(broadcastNotification[0].href.includes(deliveredBroadcast.id));
  const receivedMessage=(await request(`/operations/announcements/${deliveredBroadcast.id}`,{user:'test4'})).message;assert.equal(receivedMessage.body,siteMessage.body);
  await request(`/operations/announcements/${deliveredBroadcast.id}`,{user:null,status:401});
  sql('MEMBERS_DB',`INSERT INTO users(membership_number,email,password_hash,role,email_verified) VALUES('late-member','late@example.invalid','${hash}','member',1); INSERT INTO user_info(membership_number,en_name,ar_name,telegram_id) VALUES('late-member','Late Fixture','عضو اختبار لاحق','-late-fixture');`);await login('late-member');
  await request(`/operations/announcements/${deliveredBroadcast.id}`,{user:'late-member',status:404});
  await request('/operations/notifications/read',{user:'test4',method:'POST',body:{id:broadcastNotification[0].id}});
  assert((await request('/operations/notifications',{user:'test4'})).notifications.find(n=>n.id===broadcastNotification[0].id).read_at);
  assert.equal((await request('/operations/notifications')).notifications.find(n=>n.title===siteMessage.subject).read_at,null);
  const deliveryEvidence=sql('VMS_DB',`SELECT COUNT(*) forbidden_external_delivery FROM ops_deliveries d JOIN ops_notifications n ON n.id=d.notification_id WHERE n.dedupe_key LIKE 'assembly:${deliveredBroadcast.id}:%'`);assert.match(deliveryEvidence, /"forbidden_external_delivery":\s*0/);
  pass('In-app assembly broadcasts reach all members in resumable deduplicated batches, remain independent of external channels, store content once, protect recipient-only details and preserve per-member read state');
  sql('VMS_DB',`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<550) INSERT INTO ops_notifications(id,membership_number,title,body,href,dedupe_key,created_at,read_at) SELECT 'retention-old-'||i,'test'||(i%4+1),'قديم للاختبار','محتوى يُحذف نهائياً','/operations/notifications','retention-old-'||i,datetime('now','-15 days'),CASE WHEN i%2=0 THEN datetime('now') ELSE NULL END FROM n;
  INSERT INTO ops_notifications(id,membership_number,title,body,href,dedupe_key,created_at) VALUES
  ('retention-exact','test1','عمره أسبوعان','','/','retention-exact',strftime('%Y-%m-%dT%H:%M:%fZ','now','-14 days')),
  ('retention-recent','test2','عمره عشرة أيام','','/','retention-recent',datetime('now','-10 days')),
  ('retention-near','test3','أقل من أسبوعين','','/','retention-near',datetime('now','-13 days','-23 hours')),
  ('retention-future','test4','مؤرخ في المستقبل','','/','retention-future',datetime('now','+1 day'));
  INSERT INTO ops_deliveries(id,notification_id,channel,status) VALUES('retention-delivery-1','retention-old-1','email','pending'),('retention-delivery-2','retention-old-2','telegram','failed'),('retention-delivery-3','retention-old-3','email','blocked'),('retention-delivery-4','retention-recent','email','blocked');
  UPDATE ops_notifications SET created_at=datetime('now','-15 days') WHERE dedupe_key='attendance-review:${pastDay.id}:'||membership_number;
  DELETE FROM ops_attendance_reminders WHERE shift_id='${pastDay.id}';
  UPDATE assembly_announcements SET created_at=datetime('now','-20 days') WHERE id='${deliveredBroadcast.id}';
  UPDATE ops_notifications SET created_at=datetime('now','-15 days') WHERE dedupe_key LIKE 'assembly:${deliveredBroadcast.id}:%';
  UPDATE ops_notifications SET created_at=datetime('now','-10 days') WHERE dedupe_key='assembly:${deliveredBroadcast.id}:test1';`);
  await request('/operations/jobs/run',{method:'POST'});
  assert.match(sql('VMS_DB',"SELECT COUNT(*) expired FROM ops_notifications WHERE julianday(created_at)<=julianday('now','-14 days')"),/"expired":\s*0/);
  assert.match(sql('VMS_DB',"SELECT COUNT(*) preserved FROM ops_notifications WHERE id IN ('retention-recent','retention-near','retention-future')"),/"preserved":\s*3/);
  assert.match(sql('VMS_DB',"SELECT COUNT(*) old_deliveries FROM ops_deliveries WHERE id IN ('retention-delivery-1','retention-delivery-2','retention-delivery-3')"),/"old_deliveries":\s*0/);
  assert.match(sql('VMS_DB',"SELECT COUNT(*) recent_delivery FROM ops_deliveries WHERE id='retention-delivery-4'"),/"recent_delivery":\s*1/);
  assert.equal((await request(`/operations/announcements/${deliveredBroadcast.id}`)).message.body,siteMessage.body);
  await request('/operations/jobs/run',{method:'POST'});
  assert(!(await request('/operations/notifications',{user:'test2'})).notifications.some(n=>n.href.includes(pastDay.id)&&n.title==='حان وقت مراجعة حضور المتطوعين'));
  sql('VMS_DB',`UPDATE ops_notifications SET created_at=datetime('now','-15 days') WHERE dedupe_key='assembly:${deliveredBroadcast.id}:test1'`);
  await request('/operations/jobs/run',{method:'POST'});
  await request(`/operations/announcements/${deliveredBroadcast.id}`,{status:404});
  assert.match(sql('VMS_DB',`SELECT COUNT(*) retained_bodies FROM assembly_announcements WHERE id='${deliveredBroadcast.id}'`),/"retained_bodies":\s*0/);
  assert.match(sql('VMS_DB',`SELECT COUNT(*) retained_metadata FROM assembly_announcement_in_app WHERE announcement_id='${deliveredBroadcast.id}'`),/"retained_metadata":\s*0/);
  assert((await request(`/operations/attendance/${pastDay.id}`,{user:'test2'})).roster.some(r=>r.membership_number==='test4'));
  pass('Fourteen-day hard deletion is per notification across all roles and read states, preserves newer timestamps and delivery records, clears expired dependencies and shared site-only bodies, and prevents regeneration without touching attendance history');
  const confirmedOpportunity=(await request('/positions',{user:'test2',method:'POST',body:{projectId:'dated-project',name:'تأكيد الحضور وطلب الساعات',createdBy:'test2',seats:2,status:'open',dates:['2003-01-01','2099-05-01']},status:201})).position;
  for(const user of ['test4','test1']){
    const application=(await request(`/positions/${confirmedOpportunity.id}/applications`,{user,method:'POST',body:{motivationLetter:'تجربة الحضور'},status:201})).positionApplication;
    await request(`/operations/applications/${application.id}/review`,{user:'test2',method:'POST',body:{status:'accepted'}});
  }
  const confirmedDays=(await request('/operations/attendance',{user:'test2'})).shifts.filter(s=>s.position_id===confirmedOpportunity.id),confirmedDay=confirmedDays.find(s=>Date.parse(s.ends_at)<Date.now()),notEndedDay=confirmedDays.find(s=>Date.parse(s.ends_at)>Date.now());
  await request('/operations/jobs/run',{method:'POST'});
  for(const user of ['test4','test1'])assert(!(await request('/operations/notifications',{user})).notifications.some(n=>n.title==='سجّل ساعات تطوعك'&&n.href.includes(confirmedDay.id)));
  await request(`/operations/attendance/${confirmedDay.id}/confirm`,{user:'test4',method:'POST',status:403});
  await request(`/operations/attendance/${notEndedDay.id}/confirm`,{user:'test2',method:'POST',status:409});
  await request(`/operations/attendance/${confirmedDay.id}/test4/mark`,{user:'test2',method:'POST',body:{status:'attended'}});
  await request(`/operations/attendance/${confirmedDay.id}/test1/mark`,{user:'test2',method:'POST',body:{status:'absent'}});
  assert.equal((await request(`/operations/attendance/${confirmedDay.id}`,{user:'test2'})).roster.find(r=>r.membership_number==='test1').request_id,null);
  await request('/operations/hours',{user:'test4',method:'POST',body:{shiftId:confirmedDay.id,minutes:120,note:'قبل التأكيد'},status:403});
  assert.equal((await request(`/operations/attendance/${confirmedDay.id}/confirm`,{user:'test2',method:'POST'})).requested,1);
  assert.equal((await request(`/operations/attendance/${confirmedDay.id}/confirm`,{user:'test3',method:'POST'})).requested,0);
  assert.equal((await request('/operations/notifications',{user:'test4'})).notifications.filter(n=>n.title==='سجّل ساعات تطوعك'&&n.href.includes(confirmedDay.id)).length,1);
  assert(!(await request('/operations/notifications')).notifications.some(n=>n.title==='سجّل ساعات تطوعك'&&n.href.includes(confirmedDay.id)));
  assert((await request('/operations/hours/eligible',{user:'test4'})).days.some(d=>d.id===confirmedDay.id));
  await request('/operations/hours',{method:'POST',body:{shiftId:confirmedDay.id,minutes:120,note:'لم أحضر'},status:403});
  await request('/operations/hours',{user:'test4',method:'POST',body:{shiftId:confirmedDay.id,minutes:120,note:'أكملت التنظيم'},status:201});
  assert((await request('/operations/notifications',{user:'test2'})).notifications.some(n=>n.title==='ساعات بانتظار الاعتماد'&&n.body===confirmedOpportunity.name));
  const confirmedHours=(await request('/operations/hours',{user:'test2'})).hours.find(h=>h.shift_id===confirmedDay.id&&h.membership_number==='test4');
  await request(`/operations/attendance/${confirmedDay.id}/test4/mark`,{user:'test2',method:'POST',body:{status:'absent'}});
  await request(`/operations/hours/${confirmedHours.id}/review`,{user:'test2',method:'POST',body:{status:'approved'},status:409});
  await request(`/operations/attendance/${confirmedDay.id}/test4/mark`,{user:'test2',method:'POST',body:{status:'attended'}});
  await request(`/operations/hours/${confirmedHours.id}/review`,{user:'test2',method:'POST',body:{status:'approved'}});
  assert.equal((await request('/operations/hours',{user:'test4'})).hours.find(h=>h.id===confirmedHours.id).review_note,'');
  assert((await request('/operations/notifications',{user:'test4'})).notifications.some(n=>n.title==='تمت مراجعة ساعاتك'&&n.body==='تم اعتماد ساعات تطوعك.'));
  await request(`/operations/attendance/${confirmedDay.id}/test1/mark`,{user:'test2',method:'POST',body:{status:'absent',requestExcuse:true}});
  assert((await request(`/operations/attendance/${confirmedDay.id}`,{user:'test2'})).roster.find(r=>r.membership_number==='test1').request_id);
  pass('Only responsible manager is notified at day end; confirmed attendance alone unlocks deduplicated hour invitations and submissions, absent-only sends nothing, excuse is separate, and task/hour review messages are optional');
  // Role parity and grouping fixtures stay inside this isolated database.
  sql('VMS_DB', `INSERT INTO projects(id,name,owner,status) VALUES
    ('parity-a','مشروع الصلاحيات الأول','test3','active'),
    ('parity-b','مشروع الصلاحيات الثاني','test3','active'),
    ('parity-c','مشروع الصلاحيات الثالث','test3','active'),
    ('parity-d','مشروع الصلاحيات الرابع','test3','active');
    INSERT INTO project_members(project_id,membership_number,role) VALUES
    ('parity-a','test3','owner'),('parity-a','test2','manager'),('parity-a','test4','observer'),
    ('parity-b','test2','manager'),('parity-b','test4','member');`);
  for(const manager of ['test3','test2']) {
    await request('/operations/roles',{user:manager,method:'POST',body:{projectId:'parity-a',membershipNumber:'test4',role:'observer'}});
    await request('/project-members/parity-a/test4',{user:manager,method:'PUT',body:{role:'member'}});
    await request('/project-members/parity-a/test4',{user:manager,method:'PUT',body:{role:'observer'}});
    await request('/projects/parity-a',{user:manager,method:'PUT',body:{description:'تحديث إداري'}});
  }
  for(const participant of ['test4','late-member']) {
    await request('/operations/roles',{user:participant,method:'POST',body:{projectId:'parity-a',membershipNumber:'test2',role:'observer'},status:403});
    await request('/project-members/parity-a/test2',{user:participant,method:'PUT',body:{role:'member'},status:403});
    await request('/projects/parity-a',{user:participant,method:'PUT',body:{description:'غير مسموح'},status:403});
  }
  const parityNote=(await request('/project-notes',{user:'test2',method:'POST',body:{projectId:'parity-a',title:'ملاحظات التعاون'},status:201})).note;
  assert.equal((await request(`/project-notes/${parityNote.id}`,{user:'test4'})).note.canEdit,true);
  await request('/operations/roles',{user:'test2',method:'POST',body:{projectId:'parity-a',membershipNumber:'test4',role:'member'}});
  assert.equal((await request(`/project-notes/${parityNote.id}`,{user:'test4'})).note.canEdit,true);
  await request(`/project-notes/${parityNote.id}`,{user:'late-member',status:403});
  await request('/project-notes',{user:'test4',method:'POST',body:{projectId:'parity-a',title:'غير مسموح'},status:403});
  await request('/projects/parity-a',{user:'test2',method:'PUT',body:{owner:'test2'}});
  await request('/projects/parity-a',{user:'test3',method:'PUT',body:{owner:'test3'}});
  await request('/operations/roles',{user:'test2',method:'POST',body:{projectId:'parity-c',membershipNumber:'test4',role:'observer'},status:403});
  const groupedOwner=(await request('/operations/admin',{user:'test2'})).members.filter(row => row.membership_number==='test3');
  assert.equal(groupedOwner.length,1);
  assert.deepEqual(groupedOwner[0].projects.filter(p=>p.project_id.startsWith('parity-')).map(p=>p.project_id).sort(),['parity-a','parity-b']);
  const ownerRows=(await request('/operations/admin',{user:'test3'})).members.filter(row => row.membership_number==='test3');
  assert.equal(ownerRows.length,1);
  assert.equal(ownerRows[0].projects.filter(p=>p.project_id.startsWith('parity-')).length,4);
  pass('Owners and managers share project delegation, member-role editing, settings and ownership-transfer permissions; observers and volunteers share note collaboration while ordinary members and unrelated project managers remain denied; grouping precedes pagination and includes canonical owners without mirrored rows');
  const profilePatch={arName:'اسم اختبار الحفظ',city:'مدينة اختبار الحفظ',graduationYear:2026,languages:'ar, en',skills:'تطوير الويب',interests:'تطوير الويب، القراءة، اهتمام مخصص للحفظ'};
  await request('/profile/test4',{user:'test4',method:'PUT',body:profilePatch});
  let savedProfile=(await request('/profile/test4',{user:'test4'})).profile;
  assert.equal(savedProfile.arName,profilePatch.arName);
  assert.equal(savedProfile.city,profilePatch.city);
  assert.equal(savedProfile.graduationYear,2026);
  assert.equal(savedProfile.skills,'تطوير الويب');
  assert.deepEqual(new Set(savedProfile.interests.split(', ').map(s=>s.trim())),new Set(['تطوير الويب','القراءة','اهتمام مخصص للحفظ']));
  await request('/profile/test4',{user:'test4',method:'PUT',body:{city:'مدينة معدلة',graduationYear:null}});
  savedProfile=(await request('/profile/test4',{user:'test4'})).profile;
  assert.equal(savedProfile.graduationYear,null);assert.equal(savedProfile.city,'مدينة معدلة');assert.equal(savedProfile.skills,'تطوير الويب');assert(savedProfile.interests.includes('اهتمام مخصص للحفظ'));
  await request('/profile/test4',{user:'test4',method:'PUT',body:{interests:''}});
  savedProfile=(await request('/profile/test4',{user:'test4'})).profile;
  assert.equal(savedProfile.interests,null);assert.equal(savedProfile.skills,'تطوير الويب');
  await Promise.all(['test3','test4'].map(user=>request(`/profile/${user}`,{user,method:'PUT',body:{interests:'اهتمام مشترك جديد بالتزامن'}})));
  for(const user of ['test3','test4']) assert.equal((await request(`/profile/${user}`,{user})).profile.interests,'اهتمام مشترك جديد بالتزامن');
  await request('/profile/test3',{user:'test3',method:'PUT',body:{phoneNumber:'+905550000003'}});
  await request('/profile/test4',{user:'test4',method:'PUT',body:{phoneNumber:'+905550000004'}});
  const duplicatePhone=await request('/profile/test4',{user:'test4',method:'PUT',body:{phoneNumber:'+905550000003',interests:'لن يُستبدل الاهتمام عند تعارض الهاتف'},status:409});
  assert(duplicatePhone.error.includes('رقم الهاتف'));
  const beforeFailure=(await request('/profile/test4',{user:'test4'})).profile;
  sql('MEMBERS_DB',`CREATE TRIGGER reject_profile_interest_fixture BEFORE INSERT ON user_skills WHEN NEW.membership_number='test4' AND NEW.type='interest' BEGIN SELECT RAISE(ABORT,'profile atomicity fixture'); END;`);
  await request('/profile/test4',{user:'test4',method:'PUT',body:{arName:'هذا التغيير يجب التراجع عنه',interests:'اهتمام غير محفوظ'},status:500});
  sql('MEMBERS_DB','DROP TRIGGER reject_profile_interest_fixture');
  const afterFailure=(await request('/profile/test4',{user:'test4'})).profile;
  assert.equal(afterFailure.arName,beforeFailure.arName);assert.equal(afterFailure.interests,beforeFailure.interests);assert.equal(afterFailure.skills,beforeFailure.skills);
  await request('/profile/test4',{user:'test3',method:'PUT',body:{arName:'غير مخول'},status:403});
  pass('Profile changes survive fresh reads, skills and interests can share a name without replacing each other, omitted fields survive partial edits, clearing year/interests persists, concurrent custom interests resolve safely, and a failed tag insertion rolls back the whole profile without data loss');
  const pendingBefore=(await request('/operations/overview',{user:'test2'})).summary.pending_tasks;
  const reviewTask=(await request('/tasks',{user:'test2',method:'POST',body:{projectId:'parity-a',name:'مهمة اختبار أولوية المراجعة',createdBy:'test2',assignedTo:'test4',status:'open',points:1},status:201})).task;
  await request(`/tasks/${reviewTask.id}`,{user:'test4',method:'PUT',body:{status:'completed',completionMinutes:300,completionNote:'أُنجزت المهمة'}});
  assert.equal((await request('/operations/overview',{user:'test2'})).summary.pending_tasks,pendingBefore+1);
  const reviewRequests=await request('/operations/requests',{user:'test2'});assert.equal(reviewRequests.tasks[0].id,reviewTask.id);assert.equal(reviewRequests.tasks[0].minutes,300);
  let reviewNotices=(await request('/operations/notifications',{user:'test2'})).notifications.filter(n=>n.title==='إنجاز مهمة بانتظار المراجعة' && n.body.includes(reviewTask.name));
  assert.equal(reviewNotices.length,1);assert(reviewNotices[0].href.includes('#task-reviews'));assert(reviewNotices[0].body.includes('5 ساعة'));assert(reviewNotices[0].body.includes('اسم اختبار الحفظ'));
  assert(!(await request('/operations/notifications',{user:'test3'})).notifications.some(n=>n.title==='إنجاز مهمة بانتظار المراجعة' && n.body.includes(reviewTask.name)));
  await request(`/tasks/${reviewTask.id}`,{user:'test2',method:'PUT',body:{description:'تعديل إداري لا يعيد إشعار الإنجاز'}});
  assert.equal((await request('/operations/notifications',{user:'test2'})).notifications.filter(n=>n.title==='إنجاز مهمة بانتظار المراجعة' && n.body.includes(reviewTask.name)).length,1);
  await request(`/operations/tasks/${reviewTask.id}/review`,{user:'test2',method:'POST',body:{approved:false,note:'استكمال بسيط'}});
  await request(`/tasks/${reviewTask.id}`,{user:'test4',method:'PUT',body:{status:'completed',completionMinutes:300}});
  assert.equal((await request('/operations/notifications',{user:'test2'})).notifications.filter(n=>n.title==='إنجاز مهمة بانتظار المراجعة' && n.body.includes(reviewTask.name)).length,2);
  await request(`/operations/tasks/${reviewTask.id}/review`,{user:'test2',method:'POST',body:{approved:true}});
  assert.equal((await request('/operations/overview',{user:'test2'})).summary.pending_tasks,pendingBefore);
  assert(!(await request('/operations/requests',{user:'late-member'})).tasks.some(t=>t.id===reviewTask.id));
  pass('Task completions appear newest first in review requests, increment the pending counter, notify the current responsible task manager with name and hours and a review anchor, do not notify unrelated managers or repeat on unrelated edits, notify again after resubmission, and leave the queue after approval');
  // Regression coverage for the security issues found in the project review.
  await request('/project-members/parity-b/test4',{user:'test2',method:'PUT',body:{projectId:'parity-c',membershipNumber:'test2',role:'manager'},status:400});
  assert(!(await request('/operations/overview',{user:'test2'})).projects.some(p=>p.id==='parity-c' && p.can_manage));
  await request('/project-members/parity-a/test4',{user:'late-member',status:403});
  await request('/point-transactions',{user:'late-member',method:'POST',body:{membershipNumber:'test3',amount:777,type:'task_reward'},status:403});
  sql('VMS_DB', "INSERT INTO points_transactions(id,membership_number,amount,type) VALUES('review-owned-points','test3',1,'task_reward')");
  await request('/point-transactions/review-owned-points',{user:'test3'});
  await request('/point-transactions/review-owned-points',{user:'late-member',status:403});
  for(const method of ['PUT','DELETE']) await request('/point-transactions/review-owned-points',{user:'late-member',method,body:method==='PUT'?{amount:888}:undefined,status:403});
  const catalog=(await request('/skills',{user:'test3',method:'POST',body:{name:'review-catalog-skill'},status:201})).skill;
  await request('/profile/test3',{user:'test3',method:'PUT',body:{interests:catalog.name}});
  await request(`/skills/${catalog.id}`,{user:'late-member',method:'DELETE',status:403});
  await request(`/skills/${catalog.id}`,{user:'test1',method:'DELETE',status:409});
  assert.equal((await request('/profile/test3',{user:'test3'})).profile.interests,catalog.name);
  const imageEvent=(await request('/events',{user:'test3',method:'POST',body:{projectId:'parity-d',name:'صورة اختبار الحماية',createdBy:'test3',status:'draft'},status:201})).event;
  const imageClub=(await request('/clubs',{user:'test3',method:'POST',body:{projectId:'parity-d',name:'نادي اختبار الحماية',visibility:'private',joinPolicy:'invite_only'},status:201})).club;
  async function banner(kind,item,user,valid,status) {
    const form=new FormData();form.set('image',new Blob([valid?Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'):Buffer.from('<script>bad</script>')],{type:'image/png'}),'test.png');
    const res=await fetch(`${base}/${kind}/${item.id}/banner`,{method:'PUT',headers:{Authorization:`Bearer ${tokens[user]}`},body:form});
    assert.equal(res.status,status,await res.text());
  }
  for(const [kind,item] of [['events',imageEvent],['clubs',imageClub]]) {
    await banner(kind,item,'late-member',true,403);
    await banner(kind,item,'test3',false,400);
    await banner(kind,item,'test3',true,200);
  }
  await request('/profile/late-member',{user:'late-member',method:'PUT',body:{arName:'=1+1'}});
  const exported=await fetch(`${base}/assembly/members/export`,{headers:{Authorization:`Bearer ${tokens.test1}`}});
  assert.equal(exported.status,200);const csv=await exported.text();assert(!csv.includes('"=1+1"'));assert(csv.includes("'=1+1"));
  await request('/assembly/members/export',{user:'late-member',status:403});
  pass('Security regressions: cross-project role escalation, shared-skill deletion, point tampering, private team reads and unrelated banner writes are denied; referenced interests survive, genuine image writes work and CSV formulas are neutralized');
  for(let i=0;i<20;i++) await request('/login',{user:null,method:'POST',body:{identifier:i%2?'test4@example.invalid':'test4',password:'WrongPassword!'},status:401});
  await request('/login',{user:null,method:'POST',body:{identifier:'test4',password},status:429});
  sql('VMS_LOGS_DB',"UPDATE auth_attempt_buckets SET started_at=unixepoch()-601");
  await login('test4');
  pass('Login throttling combines email and membership identifiers, blocks repeated attempts, and recovers after the fixed window; existing password hashes remain compatible');
  assert.match(sql('MEMBERS_DB', "SELECT COUNT(*) n FROM users WHERE membership_number='test4' AND password_hash LIKE 'pbkdf2_sha256$100000$%'"), /"n":\s*1/);
  const volunteerPublicStats=await request('/stats',{user:null});assert(Number.isFinite(volunteerPublicStats.volunteering.hours));assert(volunteerPublicStats.volunteering.volunteers>=1);assert(!JSON.stringify(volunteerPublicStats.volunteering).includes('@'));
  await request('/operations/jobs/run',{method:'POST'});
  const jobHealth=(await request('/operations/admin')).jobs;assert(jobHealth.last_started_at);assert(jobHealth.last_succeeded_at);
  pass('Legacy password hashes upgrade on successful login, public volunteer statistics use source data without contact information, and job health records successful operations runs');

  const undatedProject=(await request('/projects',{method:'POST',body:{name:'مشروع اختبار الفرصة المستمرة',owner:'test1',status:'active'},status:201})).project;
  const undatedPosition=(await request('/positions',{method:'POST',body:{projectId:undatedProject.id,name:'فرصة مستمرة دون تاريخ',createdBy:'test1',seats:2,status:'open',dates:[]},status:201})).position;
  assert.deepEqual(undatedPosition.dates,[]);
  assert.deepEqual((await request(`/positions/${undatedPosition.id}`)).position.dates,[]);
  await request(`/positions/${undatedPosition.id}`,{method:'PUT',body:{description:'فرصة طويلة دون موعد نهائي'}});
  const undatedApplication=(await request(`/positions/${undatedPosition.id}/applications`,{user:'test4',method:'POST',body:{},status:201})).positionApplication;
  await request(`/operations/applications/${undatedApplication.id}/review`,{method:'POST',body:{status:'accepted'}});
  await request('/operations/jobs/run',{method:'POST'});
  assert(!(await request('/operations/attendance')).shifts.some(day=>day.position_id===undatedPosition.id));
  assert(!(await request('/operations/notifications')).notifications.some(n=>n.title==='حان وقت مراجعة حضور المتطوعين' && n.body.includes(undatedPosition.name)));
  pass('Undated opportunities accept explicit empty dates, persist across reads and edits, accept volunteers, and create neither artificial attendance days nor end-of-day reminders');
  writeFileSync(
    resolve(runDir, "result.json"),
    JSON.stringify(
      { passed: checks.length, checks, finishedAt: new Date().toISOString() },
      null,
      2,
    ),
  );
  console.log(
    `All ${checks.length} integration groups passed. Isolated evidence: ${runDir}`,
  );
  if (process.argv.includes("--serve")) {
    const frontend = resolve(root, "frontend");
    const ui = spawn(
      process.execPath,
      [
        resolve(frontend, "node_modules/vite/bin/vite.js"),
        "--host",
        "127.0.0.1",
        "--port",
        "5940",
        "--strictPort",
      ],
      {
        cwd: frontend,
        windowsHide: true,
        stdio: ["ignore", log, log],
        env: {
          ...env,
          VITE_BASE_PATH: "/",
          VITE_MEMBER_MS: "/ms/membership-app",
          VITE_DEV_API_PROXY: "http://127.0.0.1:5941",
        },
      },
    );
    writeFileSync(
      resolve(backend, ".wrangler/staging-processes.json"),
      JSON.stringify(
        {
          runner: process.pid,
          backend: child.pid,
          frontend: ui.pid,
          state,
          configPath,
          runDir,
        },
        null,
        2,
      ),
    );
    console.log(
      "Staging ready at http://127.0.0.1:5940 — test1 / FixtureOnly!2026 (synthetic users only)",
    );
    const timer = setInterval(() => {
      void fetch(`${base}/internal/operations-jobs`, {
        method: "POST",
        headers: { "X-API-Key": config.vars.INTERNAL_SECRET },
        signal: AbortSignal.timeout(15000),
      }).catch(() =>
        console.log("Staging reminder runner is waiting for the backend."),
      );
    }, 60000);
    const stop = () => {
      ui.kill();
      child.kill();
      process.exit();
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    await new Promise((resolve) => ui.once("exit", resolve));
    clearInterval(timer);
  }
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
