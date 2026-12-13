import { readFile, writeFile, mkdir } from 'node:fs/promises';
const origin = 'http://127.0.0.1:5931';
const base = `${origin}/ms/membership-app/api`;
const tokens = {};
export async function request(path, { user = '9901001', method = 'GET', body, expected } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(tokens[user] ? { Authorization: `Bearer ${tokens[user]}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await response.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  if (expected ? response.status !== expected : !response.ok) throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}
for (const membershipNumber of ['9901001','9901002','9901003','9901004']) {
  const data = await request('/login', { method: 'POST', user: 'guest', body: { identifier: membershipNumber, password: 'LocalDemo!2026' } });
  tokens[membershipNumber] = data.accessToken;
}
const output = new URL('../Documentation/demo-fixtures.json', import.meta.url);
let fixtures;
try { fixtures = JSON.parse(await readFile(output, 'utf8')); await request(`/projects/${fixtures.projectId}`); }
catch {
  const { project } = await request('/projects', { method: 'POST', body: { name: 'مختبر تطبيق الهاتف', description: 'بيانات وهمية مستقلة لاختبار تطبيقات أندرويد وآيفون.', owner: '9901001', status: 'active' } });
  fixtures = { projectId: project.id, createdAt: new Date().toISOString(), roles: { owner: '9901001', manager: '9901002', member: '9901003', observer: '9901004' } };
  // Add members through the real application/review workflow, never bypass permissions.
  const { position } = await request('/positions', { method: 'POST', body: { projectId: project.id, name: 'فريق تجربة تطبيق الهاتف', description: 'فرصة داخل المختبر المحلي فقط.', createdBy: '9901001', seats: 10, status: 'open', dates: ['2026-12-15'] } });
  fixtures.positionId = position.id;
  for (const [user, role] of [['9901002','manager'],['9901003','member'],['9901004','observer']]) {
    const result = await request(`/positions/${position.id}/applications`, { user, method: 'POST', body: { motivationLetter: 'المشاركة في اختبار التطبيق المحلي.' } });
    const application = result.application || result.positionApplication;
    if (!application?.id) throw new Error(`Unexpected application response: ${JSON.stringify(result)}`);
    await request(`/position-applications/${application.id}`, { method: 'PUT', body: { status: 'accepted', note: 'حساب تجربة محلي' } });
    if (role !== 'member') await request(`/project-members/${project.id}/${user}`, { method: 'PUT', body: { role } });
  }
  const { task } = await request('/tasks', { user: '9901002', method: 'POST', body: { projectId: project.id, name: 'تجربة المهام من الهاتف', description: 'مهمة تجريبية لمتابعة الحفظ والموافقة.', createdBy: '9901002', assignedTo: '9901003', priority: 'medium', status: 'open', points: 10 } });
  fixtures.taskId = task.id;
  const { event } = await request('/events', { user: '9901002', method: 'POST', body: { projectId: project.id, name: 'ورشة تجربة تطبيق الهاتف', description: '<p>فعالية وهمية للاختبار المحلي.</p>', createdBy: '9901002', status: 'public', startTime: '2026-12-15T10:00:00Z', endTime: '2026-12-15T12:00:00Z' } });
  fixtures.eventId = event.id;
  const { club } = await request('/clubs', { user: '9901002', method: 'POST', body: { projectId: project.id, name: 'نادي مختبر الهاتف', description: 'نادي وهمي لتجربة الانضمام وإدارة الأعضاء.', visibility: 'public', joinPolicy: 'auto_approve' } });
  fixtures.clubId = club.id;
  await mkdir(new URL('../Documentation', import.meta.url), { recursive: true });
  await writeFile(output, JSON.stringify(fixtures, null, 2));
}
const { projectMembers } = await request(`/project-members?projectId=${fixtures.projectId}`);
for (const [role, membershipNumber] of Object.entries(fixtures.roles)) {
  if (!projectMembers.some(member => member.membershipNumber === membershipNumber && member.role === role)) throw new Error(`Missing demo role: ${role}`);
}
await request(`/projects/${fixtures.projectId}`, { user: '9901003', method: 'PUT', body: { name: 'غير مسموح' }, expected: 403 });
await request(`/projects/${fixtures.projectId}`, { user: '9901004', method: 'PUT', body: { name: 'غير مسموح' }, expected: 403 });
console.log(JSON.stringify({ fixtures, verifiedRoles: projectMembers.map(m => ({ membershipNumber: m.membershipNumber, role: m.role })), deniedEdits: ['member', 'observer'] }, null, 2));
