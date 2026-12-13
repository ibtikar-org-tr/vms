import type { AppBindings } from "../types/bindings";
import { processMobilePush } from './mobile-push.service';
// Store the long message/image once in assembly_announcements. Each recipient
// gets only a small notification and an independently readable receipt.
export async function deliverAssemblyInApp(env: AppBindings, id: string) {
  const state = await env.VMS_DB.prepare(
    `SELECT i.cursor,a.subject FROM assembly_announcement_in_app i JOIN assembly_announcements a ON a.id=i.announcement_id WHERE i.announcement_id=? AND i.delivered_at IS NULL`,
  )
    .bind(id)
    .first<{ cursor: string; subject: string }>();
  if (!state) return;
  const members = (
    await env.MEMBERS_DB.prepare(
      "SELECT membership_number FROM users WHERE membership_number>? ORDER BY membership_number LIMIT 250",
    )
      .bind(state.cursor)
      .all<{ membership_number: string }>()
  ).results.map((m) => m.membership_number);
  const prefix = `assembly:${id}:`;
  await env.VMS_DB.batch([
    env.VMS_DB.prepare(
      `INSERT OR IGNORE INTO ops_notifications(id,membership_number,title,body,href,dedupe_key)
      SELECT ?||value,value,?,'رسالة جماعية من إدارة التجمّع — افتحها لقراءة التفاصيل.',?,?||value FROM json_each(?)`,
    ).bind(
      prefix,
      state.subject,
      `/operations/notifications?announcement=${encodeURIComponent(id)}`,
      prefix,
      JSON.stringify(members),
    ),
    env.VMS_DB.prepare(
      `UPDATE assembly_announcement_in_app SET cursor=MAX(cursor,?),recipient_count=(SELECT COUNT(*) FROM ops_notifications WHERE dedupe_key LIKE ?),delivered_at=CASE WHEN ?<250 THEN COALESCE(delivered_at,datetime('now')) ELSE delivered_at END WHERE announcement_id=?`,
    ).bind(members.at(-1) || state.cursor, `${prefix}%`, members.length, id),
  ]);
  await processMobilePush(env).catch(() => {});
}
