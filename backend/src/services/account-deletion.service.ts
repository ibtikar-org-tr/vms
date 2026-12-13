import type { AppBindings, D1DatabaseLike, D1PreparedStatementResultLike } from '../types/bindings';
import { getLatestMembershipNumber } from '../repositories/users.repository';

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
  const affectedPositions = (await env.VMS_DB.prepare("SELECT DISTINCT position_id FROM position_applications WHERE membership_number=? AND status='accepted'").bind(member).all<{ position_id: string }>()).results.map(row => row.position_id);
  // Temporary fence while the independent databases are being cleaned.
  add('INSERT OR IGNORE INTO retired_accounts(membership_number) VALUES(?)', member);
  // Remove only notifications attributable to this account, including pending reviews
  // in another person's inbox. Keep unrelated messages and their delivery state.
  const notifications = `WITH target AS (SELECT ? member) SELECT n.id FROM ops_notifications n CROSS JOIN target x WHERE n.membership_number=x.member
    OR EXISTS(SELECT 1 FROM position_applications a WHERE a.membership_number=x.member AND (n.dedupe_key='application-submit:'||a.id OR n.dedupe_key='application-submit:'||a.position_id||':'||x.member))
    OR EXISTS(SELECT 1 FROM task_completion_reports r WHERE r.membership_number=x.member AND n.dedupe_key='task-completed:'||r.task_id||':'||r.submitted_at)
    OR EXISTS(SELECT 1 FROM ops_hours h WHERE h.membership_number=x.member AND substr(n.dedupe_key,1,length('hours-submitted:'||h.shift_id||':'||x.member||':'))='hours-submitted:'||h.shift_id||':'||x.member||':')`;
  add(`DELETE FROM ops_deliveries WHERE notification_id IN (${notifications})`, member);
  add(`DELETE FROM ops_notifications WHERE id IN (${notifications})`, member);
  // Active work returns to the unassigned/open queue. Approved completed work
  // retains its shared task status; the deleted person's hours are not retained.
  add(`UPDATE tasks SET status='open',completed_at=NULL,completed_by=NULL
    WHERE approved_by IS NULL AND ((assigned_to=? AND status='in_progress') OR (status='completed' AND
    (completed_by=? OR id IN (SELECT task_id FROM task_completion_reports WHERE membership_number=?))))`, member, member, member);
  add('UPDATE tasks SET assigned_to=NULL WHERE assigned_to=?', member);
  add('UPDATE tasks SET completed_by=NULL WHERE completed_by=?', member);
  add(`UPDATE event_tickets SET active_registration_count=(
    SELECT COUNT(*) FROM event_registrations r WHERE r.ticket_id=event_tickets.id AND r.status IN ('registered','attended')
    AND (r.membership_number IS NULL OR r.membership_number<>?))
    WHERE id IN (SELECT ticket_id FROM event_registrations WHERE membership_number=?)`, member, member);
  if (schema.has('event_rating_raters') && schema.has('event_ratings')) {
    add(`DELETE FROM event_ratings WHERE id IN (SELECT rating_id FROM event_rating_raters WHERE membership_number=?)
      AND NOT EXISTS(SELECT 1 FROM event_rating_raters other WHERE other.rating_id=event_ratings.id AND other.membership_number<>?)`, member, member);
  }
  for (const [table, fields] of schema) {
    if (table !== 'retired_accounts' && fields.has('membership_number')) add(`DELETE FROM "${table}" WHERE membership_number=?`, member);
  }
  for (const table of ['assembly_announcement_failures','event_announcement_failures']) {
    if (schema.has(table)) add(`DELETE FROM "${table}" WHERE membership_number=? OR (?<>'' AND email=?)`, member, user?.email || '', user?.email || '');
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
  add(`UPDATE positions SET status='open' WHERE id IN (SELECT value FROM json_each(?)) AND status='filled' AND
    (SELECT COUNT(*) FROM position_applications a WHERE a.position_id=positions.id AND a.status='accepted')<seats`, JSON.stringify(affectedPositions));
  await env.VMS_DB.batch(statements);

  await env.MY_BUCKET.delete(`profiles/${member}/avatar.jpg`);
  const logSchema = await columns(env.VMS_LOGS_DB);
  const logStatements: D1PreparedStatementResultLike[] = [];
  for (const [table, fields] of logSchema) {
    if (fields.has('membership_number')) logStatements.push(env.VMS_LOGS_DB.prepare(`DELETE FROM "${table}" WHERE membership_number=?`).bind(member));
  }
  for (const value of [member, `delete:${member}`]) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`account:${value.toLowerCase().trim()}`));
    const bucket = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    logStatements.push(env.VMS_LOGS_DB.prepare('DELETE FROM auth_attempt_buckets WHERE bucket=?').bind(bucket));
  }
  if (logSchema.has('cron_notification_log')) logStatements.push(env.VMS_LOGS_DB.prepare('DELETE FROM cron_notification_log WHERE recipient=?').bind(member));
  logStatements.push(env.VMS_LOGS_DB.prepare("DELETE FROM stats WHERE key='member_stats'").bind());
  await env.VMS_LOGS_DB.batch(logStatements);

  const memberSchema = await columns(env.MEMBERS_DB);
  const memberStatements: D1PreparedStatementResultLike[] = [];
  // Keep one aggregate sequence bound, never a reservation row per deleted person.
  const prefix = env.MEMBERSHIP_NUMBER_PREFIX.trim();
  const latest = await getLatestMembershipNumber(env.MEMBERS_DB, prefix);
  if (latest) memberStatements.push(env.MEMBERS_DB.prepare('INSERT INTO membership_sequence_watermarks(prefix,last_sequence) VALUES(?,?) ON CONFLICT(prefix) DO UPDATE SET last_sequence=MAX(last_sequence,excluded.last_sequence)').bind(prefix, Number(latest.slice(prefix.length))));
  for (const [table, fields] of memberSchema) {
    if (!['users','account_deletion_jobs'].includes(table) && fields.has('membership_number')) memberStatements.push(env.MEMBERS_DB.prepare(`DELETE FROM "${table}" WHERE membership_number=?`).bind(member));
  }
  if (memberSchema.has('signup_intents')) memberStatements.push(env.MEMBERS_DB.prepare("DELETE FROM signup_intents WHERE (?<>'' AND email=?) OR (?<>'' AND telegram_id=?)").bind(user?.email || '', user?.email || '', info?.telegram_id || '', info?.telegram_id || ''));
  memberStatements.push(env.MEMBERS_DB.prepare('DELETE FROM users WHERE membership_number=?').bind(member));
  await env.MEMBERS_DB.batch(memberStatements);
  // Leave a pending retry until the final cross-database fences have been removed.
  await env.VMS_DB.prepare('DELETE FROM retired_accounts WHERE membership_number=?').bind(member).run();
  await env.MEMBERS_DB.prepare('DELETE FROM account_deletion_jobs WHERE membership_number=?').bind(member).run();
}

export async function resumeAccountDeletions(env: AppBindings) {
  if (env.LOCAL_ACCOUNT_DELETION_ENABLED !== 'true') return;
  const pending = (await env.MEMBERS_DB.prepare("SELECT membership_number FROM account_deletion_jobs WHERE state='pending' LIMIT 10").bind().all<{ membership_number: string }>()).results;
  for (const row of pending) {
    try { await finishAccountDeletion(env, row.membership_number); }
    catch (error) { console.error('Local account cleanup is pending; retrying on the next run.', String(error).slice(0, 300)); }
  }
}
