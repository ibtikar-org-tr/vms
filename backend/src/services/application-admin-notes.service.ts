import type { AppBindings } from '../types/bindings';
import { getUserDisplayNamesByMembershipNumbers } from '../repositories/user-info.repository';

export async function saveApplicationAdminNote(
  env: AppBindings,
  data: { applicationId: string; member: string; author: string; projectId: string; projectName: string; note: string },
) {
  if (!data.note.trim()) return;
  await env.VMS_DB.prepare(
    `INSERT INTO application_admin_notes(id,application_id,membership_number,author,project_id,project_name,note) VALUES(?,?,?,?,?,?,?)`,
  ).bind(crypto.randomUUID(),data.applicationId,data.member,data.author,data.projectId,data.projectName,data.note.trim()).run();
}

// Call only after authorizing a manager against an application in their project.
// Never merge these records into public applications, audit details or notifications.
export async function listApplicationAdminNotes(env: AppBindings, member: string) {
  const rows = (await env.VMS_DB.prepare(
    `SELECT id,author,project_name,note,created_at FROM application_admin_notes WHERE membership_number=? ORDER BY created_at DESC,rowid DESC LIMIT 100`,
  ).bind(member).all<{ id: string; author: string; project_name: string; note: string; created_at: string }>()).results;
  const names = await getUserDisplayNamesByMembershipNumbers(env.MEMBERS_DB, rows.map(row => row.author));
  return rows.map(row => ({ ...row, author_name: names.get(row.author) || 'الاسم غير متاح' }));
}
