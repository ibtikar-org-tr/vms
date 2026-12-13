import type { D1DatabaseLike } from "../types/bindings";
export const NOTIFICATION_RETENTION_DAYS = 14;

export async function purgeExpiredNotifications(db: D1DatabaseLike) {
  // One absolute timestamp per run; every row is judged on its own age.
  const cutoff = new Date(
    Date.now() - NOTIFICATION_RETENTION_DAYS * 86400000,
  ).toISOString();
  let deleted = 0;
  // Bounded batches keep normal application requests responsive. A backlog
  // continues on the next scheduled run; there is no trash/archive copy.
  for (let batch = 0; batch < 4; batch++) {
    const ids = (
      await db
        .prepare(
          "SELECT id FROM ops_notifications WHERE julianday(created_at)<=julianday(?) ORDER BY julianday(created_at),id LIMIT 500",
        )
        .bind(cutoff)
        .all<{ id: string }>()
    ).results.map((n) => n.id);
    if (!ids.length) break;
    const payload = JSON.stringify(ids);
    const result = await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO ops_attendance_reminders(shift_id,membership_number) SELECT s.id,n.membership_number FROM ops_notifications n JOIN ops_shifts s ON n.dedupe_key='attendance-review:'||s.id||':'||n.membership_number WHERE n.id IN (SELECT value FROM json_each(?))`,
        )
        .bind(payload),
      db
        .prepare(
          "DELETE FROM ops_deliveries WHERE notification_id IN (SELECT value FROM json_each(?))",
        )
        .bind(payload),
      db
        .prepare(
          "DELETE FROM ops_notifications WHERE id IN (SELECT value FROM json_each(?)) AND julianday(created_at)<=julianday(?)",
        )
        .bind(payload, cutoff),
    ]);
    deleted += result[2].meta.changes || 0;
    if (ids.length < 500) break;
  }
  // Once the last recipient's copy has expired, remove the shared body of
  // completed site-only broadcasts too. External campaign history is separate.
  // Image objects may be reused elsewhere and are not deleted blindly.
  const expired = (
    await db
      .prepare(
        `SELECT a.id FROM assembly_announcements a JOIN assembly_announcement_in_app i ON i.announcement_id=a.id WHERE a.send_email=0 AND a.send_telegram=0 AND i.delivered_at IS NOT NULL AND a.status='sent' AND julianday(a.created_at)<=julianday(?) AND NOT EXISTS(SELECT 1 FROM ops_notifications n WHERE n.dedupe_key LIKE 'assembly:'||a.id||':%') ORDER BY a.created_at LIMIT 100`,
      )
      .bind(cutoff)
      .all<{ id: string }>()
  ).results;
  if (expired.length) {
    const ids = JSON.stringify(expired.map((a) => a.id));
    await db.batch([
      db
        .prepare(
          "DELETE FROM assembly_announcement_failures WHERE announcement_id IN (SELECT value FROM json_each(?))",
        )
        .bind(ids),
      db
        .prepare(
          "DELETE FROM assembly_announcement_in_app WHERE announcement_id IN (SELECT value FROM json_each(?))",
        )
        .bind(ids),
      db
        .prepare(
          "DELETE FROM assembly_announcements WHERE id IN (SELECT value FROM json_each(?))",
        )
        .bind(ids),
    ]);
  }
  return { deleted };
}
