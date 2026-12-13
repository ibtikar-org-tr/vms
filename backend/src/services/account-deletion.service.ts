import type { AppBindings, D1DatabaseLike, D1PreparedStatementResultLike } from '../types/bindings';

export const REMOVED_ACTOR = 'system:anonymous';

export async function ownedProjects(env: AppBindings, member: string) {
  return (await env.VMS_DB.prepare('SELECT id,name FROM projects WHERE owner=? ORDER BY name').bind(member).all<{ id: string; name: string }>()).results;
}

async function columns(db: D1DatabaseLike) {
  const tables = (await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").bind().all<{ name: string }>()).results;
  const schema = new Map<string, Set<string>>();
  for (const { name } of tables) {
    if (!/^[a-z_]+$/.test(name)) continue;
    const fields = await db.prepare(`PRAGMA table_info("${name}")`).bind().all<{ name: string }>();
    schema.set(name, new Set(fields.results.map(field => field.name)));
  }
  return schema;
}

// Each database has its own transaction. The durable job blocks access while
// cleanup runs and allows safe retries after any failure between databases.
export async function finishAccountDeletion(env: AppBindings, member: string) {
  const owned = await ownedProjects(env, member);
  if (owned.length) throw new Error('account_still_owns_projects');
  const user = await env.MEMBERS_DB.prepare('SELECT email FROM users WHERE membership_number=?').bind(member).first<{ email: string }>();
  const info = await env.MEMBERS_DB.prepare('SELECT telegram_id FROM user_info WHERE membership_number=?').bind(member).first<{ telegram_id: string | null }>();
  const schema = await columns(env.VMS_DB);
  const statements: D1PreparedStatementResultLike[] = [];
  const add = (sql: string, ...args: unknown[]) => statements.push(env.VMS_DB.prepare(sql).bind(...args));
  const contributor = crypto.randomUUID();
  // This marker has no name, contact details or link to the anonymous ledger.
  // Its triggers prevent ownership/assignment races and membership reuse.
  add('INSERT OR IGNORE INTO retired_accounts(membership_number) VALUES(?)', member);
  add(`INSERT INTO anonymous_volunteer_hours(id,contributor_key,project_id,source,minutes,credited_at)
    SELECT lower(hex(randomblob(16))),?,s.project_id,'shift',h.minutes,COALESCE(h.reviewed_at,h.submitted_at)
    FROM ops_hours h JOIN ops_shifts s ON s.id=h.shift_id WHERE h.membership_number=? AND h.status='approved'`, contributor, member);
  add(`INSERT INTO anonymous_volunteer_hours(id,contributor_key,project_id,source,minutes,credited_at)
    SELECT lower(hex(randomblob(16))),?,t.project_id,'task',r.minutes,COALESCE(r.reviewed_at,r.submitted_at)
    FROM task_completion_reports r JOIN tasks t ON t.id=r.task_id
    WHERE r.membership_number=? AND r.status='approved' AND t.approved_by IS NOT NULL AND t.status IN ('completed','archived')`, contributor, member);
  // Remove actionable notifications about applications before deleting their IDs.
  add(`DELETE FROM ops_notifications WHERE membership_number=? OR dedupe_key IN (
    SELECT 'application-submit:'||id FROM position_applications WHERE membership_number=?)`, member, member);
  // Active work returns to the unassigned/open queue. Approved completed work
  // retains its status; its hours have already been copied without an identity.
  add(`UPDATE tasks SET status='open',completed_at=NULL,completed_by=NULL
    WHERE approved_by IS NULL AND ((assigned_to=? AND status='in_progress') OR (status='completed' AND
    (completed_by=? OR id IN (SELECT task_id FROM task_completion_reports WHERE membership_number=?))))`, member, member, member);
  add('UPDATE tasks SET assigned_to=NULL WHERE assigned_to=?', member);
  add('UPDATE tasks SET completed_by=NULL WHERE completed_by=?', member);
  add(`UPDATE event_tickets SET active_registration_count=(
    SELECT COUNT(*) FROM event_registrations r WHERE r.ticket_id=event_tickets.id AND r.status IN ('registered','attended')
    AND (r.membership_number IS NULL OR r.membership_number<>?))
    WHERE id IN (SELECT ticket_id FROM event_registrations WHERE membership_number=?)`, member, member);
  const personalTables = [
    'application_admin_notes','task_completion_reports','ops_hours','ops_shift_signups',
    'volunteer_attendance','absence_requests','volunteer_restrictions','volunteer_hour_requests',
    'ops_attendance_reminders','position_applications','project_members','event_registrations',
    'event_admins','event_form_submissions','club_members','points_transactions','ops_form_submissions',
    'ops_preferences','ops_saved_views','ops_mfa_recovery','ops_mfa','member_privacy','member_feedback','mobile_push_devices',
  ];
  for (const table of personalTables) {
    if (schema.get(table)?.has('membership_number')) add(`DELETE FROM "${table}" WHERE membership_number=?`, member);
  }
  for (const table of ['assembly_announcement_failures','event_announcement_failures']) {
    if (schema.has(table)) add(`DELETE FROM "${table}" WHERE membership_number=? OR email=?`, member, user?.email || '');
  }
  add('DELETE FROM ops_audit WHERE actor=? OR entity_id=?', member, member);
  // Preserve shared project resources and other members' approved contributions.
  const authors: Record<string, string[]> = {
    tasks: ['created_by','approved_by'], positions: ['created_by','reviewed_by'],
    position_applications: ['reviewed_by'], events: ['created_by'], event_admins: ['granted_by'],
    event_registrations: ['payment_approved_by','attendance_approved_by'], project_notes: ['created_by'],
    task_subtasks: ['completed_by'], assembly_announcements: ['created_by'], event_announcements: ['created_by'],
    ops_shifts: ['created_by'], ops_forms: ['created_by'], ops_hours: ['reviewer'],
    task_completion_reports: ['reviewer'], volunteer_attendance: ['marked_by'],
    absence_requests: ['requested_by','reviewed_by'], volunteer_restrictions: ['created_by','cleared_by'],
    volunteer_hour_requests: ['requested_by'], member_feedback: ['updated_by'], application_admin_notes: ['author'],
  };
  for (const [table, fields] of Object.entries(authors)) {
    for (const field of fields) if (schema.get(table)?.has(field)) add(`UPDATE "${table}" SET "${field}"=? WHERE "${field}"=?`, REMOVED_ACTOR, member);
  }
  add(`UPDATE positions SET status='open' WHERE status='filled' AND
    (SELECT COUNT(*) FROM position_applications a WHERE a.position_id=positions.id AND a.status='accepted')<seats`);
  await env.VMS_DB.batch(statements);

  await env.MY_BUCKET.delete(`profiles/${member}/avatar.jpg`);
  const logSchema = await columns(env.VMS_LOGS_DB);
  const logStatements: D1PreparedStatementResultLike[] = [];
  for (const table of ['refresh_tokens','used_password_reset_tokens','external_auth_codes']) {
    if (logSchema.has(table)) logStatements.push(env.VMS_LOGS_DB.prepare(`DELETE FROM "${table}" WHERE membership_number=?`).bind(member));
  }
  if (logSchema.has('cron_notification_log')) logStatements.push(env.VMS_LOGS_DB.prepare('DELETE FROM cron_notification_log WHERE recipient=?').bind(member));
  logStatements.push(env.VMS_LOGS_DB.prepare("DELETE FROM stats WHERE key='member_stats'").bind());
  await env.VMS_LOGS_DB.batch(logStatements);

  const memberSchema = await columns(env.MEMBERS_DB);
  const memberStatements: D1PreparedStatementResultLike[] = [];
  for (const table of ['email_verification_tokens','user_skills','user_registration_info','user_info']) {
    if (memberSchema.has(table)) memberStatements.push(env.MEMBERS_DB.prepare(`DELETE FROM "${table}" WHERE membership_number=?`).bind(member));
  }
  if (memberSchema.has('signup_intents')) memberStatements.push(env.MEMBERS_DB.prepare('DELETE FROM signup_intents WHERE email=? OR telegram_id=?').bind(user?.email || '', info?.telegram_id || ''));
  memberStatements.push(env.MEMBERS_DB.prepare('DELETE FROM users WHERE membership_number=?').bind(member));
  memberStatements.push(env.MEMBERS_DB.prepare("UPDATE account_deletion_jobs SET state='completed',completed_at=datetime('now') WHERE membership_number=?").bind(member));
  await env.MEMBERS_DB.batch(memberStatements);
}

export async function resumeAccountDeletions(env: AppBindings) {
  if (env.LOCAL_ACCOUNT_DELETION_ENABLED !== 'true') return;
  const pending = (await env.MEMBERS_DB.prepare("SELECT membership_number FROM account_deletion_jobs WHERE state='pending' LIMIT 10").bind().all<{ membership_number: string }>()).results;
  for (const row of pending) {
    try { await finishAccountDeletion(env, row.membership_number); }
    catch (error) { console.error('Local account cleanup is pending; retrying on the next run.', String(error).slice(0, 300)); }
  }
}
