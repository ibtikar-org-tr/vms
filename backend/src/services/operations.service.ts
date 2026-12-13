import type { AppBindings, D1DatabaseLike } from "../types/bindings";
import { expireAbsenceRequests } from "./attendance.service";
import { sendBackendTelegramNotification } from "./telegram-notification.service";
import { isAppEmailConfigured, sendAppEmail } from "./app-email.service";
import { deliverAssemblyAnnouncement } from "./assembly-announcement.service";
import { purgeExpiredNotifications } from "./notification-retention.service";
import { processMobilePush } from './mobile-push.service';
import { resumeAccountDeletions } from './account-deletion.service';

export async function audit(
  db: D1DatabaseLike,
  actor: string,
  action: string,
  entity: string,
  project: string | null = null,
  detail = "",
) {
  await db
    .prepare(
      "INSERT INTO ops_audit(id,actor,action,entity_id,project_id,detail) VALUES(?,?,?,?,?,?)",
    )
    .bind(
      crypto.randomUUID(),
      actor,
      action,
      entity,
      project,
      detail.slice(0, 2000),
    )
    .run();
}

export async function notify(
  env: AppBindings,
  member: string,
  title: string,
  body: string,
  href: string,
  key: string,
) {
  const db = env.VMS_DB;
  const id = crypto.randomUUID();
  await db
    .prepare(
      "INSERT OR IGNORE INTO ops_notifications(id,membership_number,title,body,href,dedupe_key) VALUES(?,?,?,?,?,?)",
    )
    .bind(id, member, title, body, href, key)
    .run();
  // Preferences are evaluated by the delivery worker; do not expose email addresses or tokens in the outbox.
  for (const channel of ["telegram", "email"]) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO ops_deliveries(id,notification_id,channel)
      SELECT ?,n.id,? FROM ops_notifications n JOIN ops_preferences p ON p.membership_number=n.membership_number
      WHERE n.dedupe_key=? AND ${channel}=1`,
      )
      .bind(crypto.randomUUID(), channel, key)
      .run();
  }
  await processMobilePush(env,key).catch(() => {});
}

async function runOperationsJobsCore(env: AppBindings) {
  await resumeAccountDeletions(env);
  await purgeExpiredNotifications(env.VMS_DB);
  await expireAbsenceRequests(env);
  const db = env.VMS_DB;
  const broadcasts = (
    await db
      .prepare(
        "SELECT i.announcement_id FROM assembly_announcement_in_app i JOIN assembly_announcements a ON a.id=i.announcement_id WHERE i.delivered_at IS NULL OR a.status IN ('queued','sending') ORDER BY a.created_at LIMIT 3",
      )
      .bind()
      .all<{ announcement_id: string }>()
  ).results;
  for (const broadcast of broadcasts)
    await deliverAssemblyAnnouncement(env, broadcast.announcement_id);
  const attendanceDue = (
    await db
      .prepare(
        `WITH due AS (SELECT s.id,s.title,d.volunteer_date,p.name project_name,s.ends_at,CASE WHEN s.created_by=p.owner OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.membership_number=s.created_by AND m.role IN ('owner','manager')) THEN s.created_by ELSE p.owner END membership_number FROM ops_shifts s JOIN position_schedule_dates d ON d.shift_id=s.id JOIN projects p ON p.id=s.project_id WHERE julianday(s.ends_at)<=julianday('now') AND EXISTS(SELECT 1 FROM position_applications a WHERE a.position_id=s.position_id AND a.status='accepted')) SELECT * FROM due WHERE NOT EXISTS(SELECT 1 FROM ops_attendance_reminders sent WHERE sent.shift_id=due.id AND sent.membership_number=due.membership_number) AND NOT EXISTS(SELECT 1 FROM ops_notifications n WHERE n.dedupe_key='attendance-review:'||due.id||':'||due.membership_number) ORDER BY ends_at LIMIT 50`,
      )
      .bind()
      .all<{
        id: string;
        title: string;
        volunteer_date: string;
        project_name: string;
        membership_number: string;
      }>()
  ).results;
  for (const item of attendanceDue) {
    await notify(
      env,
      item.membership_number,
      "حان وقت مراجعة حضور المتطوعين",
      `فرصة التطوع: ${item.title}\nالمشروع: ${item.project_name}\nاليوم: ${item.volunteer_date.split("-").reverse().join("/")}\nحدّد من حضر ومن غاب، ثم أكّد الحضور لإرسال طلب الساعات للحاضرين فقط. إرسال نموذج العذر قرار مستقل.`,
      `/operations/attendance?shift=${encodeURIComponent(item.id)}`,
      `attendance-review:${item.id}:${item.membership_number}`,
    );
    await db
      .prepare(
        "INSERT OR IGNORE INTO ops_attendance_reminders(shift_id,membership_number) VALUES(?,?)",
      )
      .bind(item.id, item.membership_number)
      .run();
  }
  const tasks = await db
    .prepare(
      `SELECT t.id,t.name,t.assigned_to,t.due_date FROM tasks t
    LEFT JOIN ops_preferences p ON p.membership_number=t.assigned_to
    WHERE t.assigned_to IS NOT NULL AND t.status IN ('open','in_progress')
    AND julianday(t.due_date) <= julianday('now','+1 day') AND COALESCE(p.reminders,1)=1
    AND NOT EXISTS(SELECT 1 FROM ops_notifications n WHERE n.dedupe_key='task:'||t.id||':'||t.due_date||':'||strftime('%Y-%m-%d','now')) LIMIT 25`,
    )
    .bind()
    .all<{ id: string; name: string; assigned_to: string; due_date: string }>();
  for (const t of tasks.results)
    await notify(
      env,
      t.assigned_to,
      "تذكير بموعد المهمة",
      t.name,
      "/agenda",
      `task:${t.id}:${t.due_date}:${new Date().toISOString().slice(0, 10)}`,
    );
  const events = await db
    .prepare(
      `SELECT DISTINCT e.id,e.name,e.start_time,r.membership_number FROM events e JOIN event_registrations r ON r.event_id=e.id
    LEFT JOIN ops_preferences p ON p.membership_number=r.membership_number WHERE e.status='public' AND r.membership_number IS NOT NULL AND r.status='registered'
    AND julianday(e.start_time) BETWEEN julianday('now') AND julianday('now','+1 day') AND COALESCE(p.reminders,1)=1
    AND NOT EXISTS(SELECT 1 FROM ops_notifications n WHERE n.dedupe_key='event-reminder:'||e.id||':'||r.membership_number||':'||e.start_time) LIMIT 25`,
    )
    .bind()
    .all<{
      id: string;
      name: string;
      start_time: string;
      membership_number: string;
    }>();
  for (const e of events.results)
    await notify(
      env,
      e.membership_number,
      "تذكير بفعاليتك القادمة",
      e.name,
      `/event/${e.id}`,
      `event-reminder:${e.id}:${e.membership_number}:${e.start_time}`,
    );
  await db
    .prepare(
      "UPDATE ops_deliveries SET status='failed',last_error='Previous delivery attempt was interrupted' WHERE status='sending' AND julianday(updated_at)<julianday('now','-10 minutes')",
    )
    .bind()
    .run();
  const items = await db
    .prepare(
      `SELECT d.id,d.channel,n.membership_number,n.title,n.body FROM ops_deliveries d JOIN ops_notifications n ON n.id=d.notification_id
    WHERE d.status IN ('pending','failed') AND d.attempts<3 LIMIT 30`,
    )
    .bind()
    .all<{
      id: string;
      channel: string;
      membership_number: string;
      title: string;
      body: string;
    }>();
  for (const item of items.results) {
    // Local isolation is deliberate. Never silently label an unsent message as delivered.
    if (
      env.CRON_DRY_RUN === "true" ||
      (item.channel === "email" ? !isAppEmailConfigured(env) : !env.TELEGRAM_MS)
    ) {
      await db
        .prepare(
          "UPDATE ops_deliveries SET status='blocked',last_error=?,updated_at=datetime('now') WHERE id=?",
        )
        .bind("Outbound integrations are disabled or unconfigured.", item.id)
        .run();
      continue;
    }
    const claimed = await db
      .prepare(
        "UPDATE ops_deliveries SET status='sending',attempts=attempts+1,updated_at=datetime('now') WHERE id=? AND status IN ('pending','failed') RETURNING id",
      )
      .bind(item.id)
      .first();
    if (!claimed) continue;
    try {
      let result = { success: false };
      if (item.channel === "email") {
        const user = await env.MEMBERS_DB.prepare(
          "SELECT email FROM users WHERE membership_number=?",
        )
          .bind(item.membership_number)
          .first<{ email: string }>();
        if (!user) throw new Error("Recipient missing");
        await sendAppEmail(env, {
          to: user.email,
          subject: item.title,
          text: item.body,
        });
        result = { success: true };
      } else
        result = await sendBackendTelegramNotification(env, {
          target: item.membership_number,
          message: `${item.title}\n${item.body}`,
        });
      await db
        .prepare(
          "UPDATE ops_deliveries SET status=?,last_error=?,updated_at=datetime('now') WHERE id=?",
        )
        .bind(
          result.success ? "sent" : "failed",
          result.success ? null : "Provider rejected delivery",
          item.id,
        )
        .run();
    } catch {
      await db
        .prepare(
          "UPDATE ops_deliveries SET status='failed',last_error='Provider request failed',updated_at=datetime('now') WHERE id=?",
        )
        .bind(item.id)
        .run();
    }
  }
  return {
    reminders: tasks.results.length + events.results.length,
    deliveries: items.results.length,
  };
}

export async function runOperationsJobs(env: AppBindings) {
  const db = env.VMS_LOGS_DB;
  await db.prepare("INSERT INTO operations_job_health(name,last_started_at) VALUES('operations',datetime('now')) ON CONFLICT(name) DO UPDATE SET last_started_at=datetime('now')").bind().run();
  try {
    const result = await runOperationsJobsCore(env);
    await processMobilePush(env).catch(() => {});
    await db.prepare("DELETE FROM auth_attempt_buckets WHERE started_at<unixepoch()-86400").bind().run();
    await db.prepare("UPDATE operations_job_health SET last_succeeded_at=datetime('now') WHERE name='operations'").bind().run();
    return result;
  } catch (error) {
    await db.prepare("UPDATE operations_job_health SET last_failed_at=datetime('now') WHERE name='operations'").bind().run().catch(() => {});
    throw error;
  }
}
