import { Hono } from "hono";
import {
  formField,
  validateFormAnswers,
} from "../services/form-answers.service";
import {
  allFormResponsesSql,
  formStatistics,
} from "../services/form-results.service";
import { reviewPositionApplicationSchema } from "../schemas/vms-position.schema";
import { absenceWarnings } from "../services/attendance.service";
import { HTTPException } from "hono/http-exception";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { Context } from "hono";
import type { AppEnv } from "../types/hono";
import { getActorMembershipNumber, getActorUser } from "../utils/actor";
import { getProjectAccess } from "../utils/project-access";
import { getUserDisplayNamesByMembershipNumbers } from "../repositories/user-info.repository";
import {
  audit,
  notify,
  runOperationsJobs,
} from "../services/operations.service";
import { syncPositionAfterReview } from "../repositories/vms-positions.repository";
import { getTaskById } from "../repositories/vms-tasks.repository";
import { presentAudit } from "../services/audit-presentation.service";
import { listGroupedAudit } from "../services/audit-groups.service";
import { syncTaskCompletionPoints } from "../services/task-points.service";
import { workspaceProjectIds } from "../utils/project-workspace-access";
import { managedProjectIdsSql } from '../utils/project-management-scope';
import { listApplicationAdminNotes, saveApplicationAdminNote } from '../services/application-admin-notes.service';
import {
  approvedVolunteerEntriesSql,
  getVolunteerImpact,
} from "../services/volunteer-impact.service";

export const operationsRoute = new Hono<AppEnv>();
operationsRoute.get("/operations/announcements/:id", async (c) => {
  const id = c.req.param("id");
  const message = await c.env.VMS_DB.prepare(
    `SELECT a.id,a.subject,a.body,a.image_url,a.created_at FROM assembly_announcements a JOIN assembly_announcement_in_app i ON i.announcement_id=a.id WHERE a.id=? AND EXISTS(SELECT 1 FROM ops_notifications n WHERE n.membership_number=? AND n.dedupe_key=?)`,
  )
    .bind(
      id,
      getActorMembershipNumber(c),
      `assembly:${id}:${getActorMembershipNumber(c)}`,
    )
    .first();
  if (!message)
    return c.json({ error: "الرسالة غير موجودة أو لم تُرسل إلى حسابك." }, 404);
  return c.json({ message });
});
const text = z.string().trim().min(1).max(200);
const projectField = z.string().trim().min(1).max(100);
const actor = (c: Context<AppEnv>) => getActorMembershipNumber(c);
const admin = (c: Context<AppEnv>) => getActorUser(c).role === "admin";
const scope = (column: string) =>
  `(${column} IN (${managedProjectIdsSql}) OR ?=1)`;
const scopeArgs = (c: Context<AppEnv>) => [
  actor(c),
  actor(c),
  admin(c) ? 1 : 0,
];
async function manage(c: Context<AppEnv>, project: string) {
  const access = await getProjectAccess(c.env.VMS_DB, project, actor(c));
  if (!access.project)
    throw new HTTPException(404, { message: "المشروع غير موجود۔" });
  if (!admin(c) && !access.canManage)
    throw new HTTPException(403, {
      message: "هذا الإجراء متاح لمسؤول المشروع فقط۔",
    });
}
async function names<T extends { membership_number: string }>(
  c: Context<AppEnv>,
  rows: T[],
) {
  const map = await getUserDisplayNamesByMembershipNumbers(
    c.env.MEMBERS_DB,
    rows.map((r) => r.membership_number),
  );
  return rows.map((r) => ({
    ...r,
    display_name: map.get(r.membership_number) || "الاسم غير متاح",
  }));
}
operationsRoute.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ error: e.message }, e.status);
  console.error("Operations request failed", e);
  return c.json(
    { error: "تعذّر إتمام العملية۔ حدّث الصفحة وأعد المحاولة۔" },
    500,
  );
});

operationsRoute.get("/operations/overview", async (c) => {
  const db = c.env.VMS_DB,
    member = actor(c);
  const workspaceIds = await workspaceProjectIds(db, c.get("authUser"));
  const projects = (
    await db
      .prepare(
        `SELECT p.id,p.name,p.owner,CASE WHEN ${scope("p.id")} THEN 1 ELSE 0 END can_manage FROM projects p WHERE p.status='active' AND
    (${scope("p.id")} OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.membership_number=?)) ORDER BY p.name`,
      )
      .bind(...scopeArgs(c), ...scopeArgs(c), member)
      .all()
  ).results;
  const tasks = (
    await db
      .prepare(
        "SELECT id,name,project_id,due_date,status FROM tasks WHERE assigned_to=? AND status IN ('open','in_progress') ORDER BY due_date IS NULL,due_date LIMIT 6",
      )
      .bind(member)
      .all()
  ).results;
  const summary = await db
    .prepare(
      `SELECT
    (SELECT COUNT(*) FROM position_applications a JOIN positions p ON p.id=a.position_id WHERE a.status='pending' AND (${scope("p.project_id")} OR a.membership_number=?)) pending_applications,
    (SELECT COUNT(*) FROM ops_hours h JOIN ops_shifts s ON s.id=h.shift_id WHERE h.status='pending' AND (${scope("s.project_id")} OR h.membership_number=?)) pending_hours,
    (SELECT COUNT(*) FROM tasks t LEFT JOIN task_completion_reports r ON r.task_id=t.id WHERE t.status='completed' AND t.approved_by IS NULL AND (${scope("t.project_id")} OR COALESCE(r.membership_number,t.completed_by,t.assigned_to)=?)) pending_tasks,
    (SELECT COALESCE(SUM(minutes),0) FROM (${approvedVolunteerEntriesSql})) approved_minutes,
    (SELECT COUNT(*) FROM ops_notifications n LEFT JOIN ops_preferences pref ON pref.membership_number=n.membership_number WHERE n.membership_number=? AND n.read_at IS NULL AND COALESCE(pref.in_app,1)=1) unread`,
    )
    .bind(
      ...scopeArgs(c),
      member,
      ...scopeArgs(c),
      member,
      ...scopeArgs(c),
      member,
      member,
      member,
      member,
    )
    .first();
  return c.json({
    projects,
    tasks: tasks.filter(
      (task) =>
        workspaceIds === null || workspaceIds.has(String(task.project_id)),
    ),
    summary,
    isAdmin: admin(c),
  });
});

operationsRoute.get("/operations/impact", async (c) =>
  c.json(await getVolunteerImpact(c.env.VMS_DB, actor(c))),
);

operationsRoute.get("/operations/requests", async (c) => {
  const status = z
    .enum(["all", "pending", "accepted", "rejected"])
    .catch("all")
    .parse(c.req.query("status"));
  const offset = Math.max(
    0,
    Math.min(100000, Math.floor(Number(c.req.query("offset")) || 0)),
  );
  const total = await c.env.VMS_DB.prepare(
    `SELECT COUNT(*) n FROM position_applications a JOIN positions p ON p.id=a.position_id WHERE (${scope("p.project_id")} OR a.membership_number=?) AND (?='all' OR a.status=?)`,
  )
    .bind(...scopeArgs(c), actor(c), status, status)
    .first<{ n: number }>();
  const applications = (
    await c.env.VMS_DB.prepare(
      `SELECT a.*,p.name title,p.project_id,pr.name project_name,
    (SELECT detail FROM ops_audit log WHERE log.entity_id=a.id AND log.action='application.review' ORDER BY log.rowid DESC LIMIT 1) review_note,
    CASE WHEN ${scope("p.project_id")} THEN 1 ELSE 0 END can_manage FROM position_applications a JOIN positions p ON p.id=a.position_id JOIN projects pr ON pr.id=p.project_id
    WHERE (${scope("p.project_id")} OR a.membership_number=?) AND (?='all' OR a.status=?) ORDER BY a.created_at DESC,a.rowid DESC LIMIT 50 OFFSET ?`,
    )
      .bind(...scopeArgs(c), ...scopeArgs(c), actor(c), status, status, offset)
      .all<{ id: string; membership_number: string; project_id: string }>()
  ).results;
  const tasks = (
    await c.env.VMS_DB.prepare(
      `SELECT t.*,r.minutes,r.note completion_note,COALESCE(r.membership_number,t.completed_by,t.assigned_to) membership_number FROM tasks t LEFT JOIN task_completion_reports r ON r.task_id=t.id WHERE t.status='completed' AND t.approved_by IS NULL AND ${scope("t.project_id")} ORDER BY COALESCE(r.submitted_at,t.completed_at,t.updated_at) DESC,t.id LIMIT 100`,
    )
      .bind(...scopeArgs(c))
      .all()
  ).results;
  const history = (
    await c.env.VMS_DB.prepare(
      `SELECT * FROM ops_audit a WHERE (a.actor=? OR ${scope("a.project_id")}) AND a.action IN ('application.review','hours.review') ORDER BY created_at DESC LIMIT 80`,
    )
      .bind(actor(c), ...scopeArgs(c))
      .all<{
        id: string;
        actor: string;
        action: string;
        entity_id: string;
        detail: string;
        created_at: string;
      }>()
  ).results;
  const historyNames = await getUserDisplayNamesByMembershipNumbers(
    c.env.MEMBERS_DB,
    history.map((row) => row.actor),
  );
  return c.json({
    applications: await Promise.all(
      (await names(c, applications)).map(async (row) => ({
        ...row,
        ...(Number((row as unknown as { can_manage: number }).can_manage)
          ? {
              absence_warnings: await absenceWarnings(
                c.env,
                row.membership_number,
              ),
            }
          : {}),
      })),
    ),
    tasks: await names(c, tasks as { membership_number: string }[]),
    history: history.map((row) => ({
      ...row,
      actor_name:
        row.actor === "system"
          ? "النظام"
          : historyNames.get(row.actor) || "الاسم غير متاح",
    })),
    pagination: { offset, limit: 50, total: total?.n || 0 },
  });
});

operationsRoute.get("/operations/notifications", async (c) => {
  const notifications = (
    await c.env.VMS_DB.prepare(
      `SELECT n.*,a.id application_id,a.status application_status,a.membership_number applicant_number,pos.id position_id,pos.project_id,pos.name position_name,(SELECT name FROM projects WHERE id=pos.project_id) project_name,
       (SELECT detail FROM ops_audit log WHERE log.entity_id=a.id AND log.action='application.review' ORDER BY log.rowid DESC LIMIT 1) review_note,
       CASE WHEN a.id IS NOT NULL AND ${scope("pos.project_id")} THEN 1 ELSE 0 END can_review
       FROM ops_notifications n LEFT JOIN ops_preferences p ON p.membership_number=n.membership_number
       LEFT JOIN position_applications a ON n.dedupe_key='application-submit:'||a.id OR (n.dedupe_key='application-submit:'||a.position_id||':'||a.membership_number AND julianday(a.created_at)<=julianday(n.created_at))
       LEFT JOIN positions pos ON pos.id=a.position_id
       WHERE n.membership_number=? AND COALESCE(p.in_app,1)=1 ORDER BY n.created_at DESC LIMIT 100`,
    )
      .bind(...scopeArgs(c), actor(c))
      .all<{
        id: string;
        application_id: string | null;
        application_status: string | null;
        applicant_number: string | null;
        position_id: string | null;
        can_review: number;
        review_note: string | null;
        position_name: string | null;
        project_name: string | null;
      }>()
  ).results;
  const applicantNames = await getUserDisplayNamesByMembershipNumbers(
    c.env.MEMBERS_DB,
    notifications
      .filter((n) => n.can_review && n.applicant_number)
      .map((n) => n.applicant_number!),
  );
  const preferences = await c.env.VMS_DB.prepare(
    "SELECT in_app,telegram,email,reminders FROM ops_preferences WHERE membership_number=?",
  )
    .bind(actor(c))
    .first();
  return c.json({
    notifications: await Promise.all(
      notifications.map(async (n) => ({
        ...n,
        application:
          n.application_id && n.can_review
            ? {
                id: n.application_id,
                status: n.application_status,
                position_name: n.position_name || "غير محدد",
                project_name: n.project_name || "غير محدد",
                applicant_name:
                  applicantNames.get(n.applicant_number!) || "الاسم غير متاح",
                review_note: n.review_note?.replace(
                  /^(accepted|rejected):\s*/,
                  "",
                ),
                can_review: n.applicant_number !== actor(c),
                details_href: `/positions/${encodeURIComponent(n.position_id!)}/edit`,
                absence_warnings: await absenceWarnings(
                  c.env,
                  n.applicant_number!,
                ),
              }
            : null,
      })),
    ),
    preferences: preferences || {
      in_app: 1,
      telegram: 0,
      email: 0,
      reminders: 1,
    },
  });
});
operationsRoute.post(
  "/operations/applications/:id/review",
  zValidator("json", reviewPositionApplicationSchema),
  async (c) => {
    const db = c.env.VMS_DB,
      id = c.req.param("id"),
      p = c.req.valid("json");
    const a = await db
      .prepare(
        "SELECT a.*,p.project_id,p.name title,pr.name project_name FROM position_applications a JOIN positions p ON p.id=a.position_id JOIN projects pr ON pr.id=p.project_id WHERE a.id=?",
      )
      .bind(id)
      .first<{
        position_id: string;
        project_id: string;
        membership_number: string;
        title: string;
        project_name: string;
      }>();
    if (!a) throw new HTTPException(404);
    await manage(c, a.project_id);
    if (a.membership_number === actor(c))
      throw new HTTPException(403, { message: "يراجع طلبك مسؤول آخر۔" });
    const changed = await db
      .prepare(
        `UPDATE position_applications SET status=?,reviewed_by=?,updated_at=datetime('now') WHERE id=? AND status='pending' AND (?='rejected' OR (SELECT COUNT(*) FROM position_applications WHERE position_id=? AND status='accepted')<(SELECT seats FROM positions WHERE id=?)) RETURNING id`,
      )
      .bind(p.status, actor(c), id, p.status, a.position_id, a.position_id)
      .first();
    if (!changed)
      throw new HTTPException(409, {
        message: "تمت مراجعة الطلب أو اكتملت المقاعد۔",
      });
    await saveApplicationAdminNote(c.env, {
      applicationId: id, member: a.membership_number, author: actor(c),
      projectId: a.project_id, projectName: a.project_name, note: p.adminNote,
    });
    if (p.status === "accepted")
      await db
        .prepare(
          "INSERT OR IGNORE INTO project_members(project_id,membership_number,role) VALUES(?,?,'member')",
        )
        .bind(a.project_id, a.membership_number)
        .run();
    await syncPositionAfterReview(db, a.position_id);
    await audit(
      db,
      actor(c),
      "application.review",
      id,
      a.project_id,
      `${p.status}: ${p.note}`,
    );
    const applicantName =
      (
        await getUserDisplayNamesByMembershipNumbers(c.env.MEMBERS_DB, [
          a.membership_number,
        ])
      ).get(a.membership_number) || "الاسم غير متاح";
    await notify(
      c.env,
      a.membership_number,
      p.status === "accepted" ? "تم قبول طلبك" : "تم رفض طلبك",
      `فرصة التطوع: ${a.title}\nالاسم: ${applicantName}\nالمشروع: ${a.project_name}${p.note ? `\nرسالة الإدارة: ${p.note}` : ''}`,
      "/operations/requests",
      `application-decision:${id}`,
    );
    return c.json({ ok: true });
  },
);
operationsRoute.get('/operations/applications/:id/admin-notes', async c => {
  const application = await c.env.VMS_DB.prepare(
    `SELECT a.membership_number,p.project_id FROM position_applications a JOIN positions p ON p.id=a.position_id WHERE a.id=?`,
  ).bind(c.req.param('id')).first<{ membership_number: string; project_id: string }>();
  if (!application) throw new HTTPException(404);
  if (application.membership_number === actor(c)) throw new HTTPException(403);
  await manage(c, application.project_id);
  return c.json({ notes: await listApplicationAdminNotes(c.env, application.membership_number) });
});
operationsRoute.post(
  "/operations/tasks/:id/review",
  zValidator(
    "json",
    z.object({
      approved: z.boolean(),
      note: z.string().trim().max(1000).default(""),
    }),
  ),
  async (c) => {
    const db = c.env.VMS_DB,
      id = c.req.param("id"),
      p = c.req.valid("json"),
      old = await getTaskById(db, id);
    if (!old) throw new HTTPException(404);
    await manage(c, old.projectId);
    if (old.completedBy === actor(c) || old.assignedTo === actor(c))
      throw new HTTPException(403, { message: "يراجع إنجازك مسؤول آخر۔" });
    if (old.status !== "completed" || old.approvedBy)
      throw new HTTPException(409, {
        message: "هذه المهمة ليست بانتظار المراجعة۔",
      });
    const reviewResult = await db.batch([
      db
        .prepare(
          "UPDATE tasks SET approved_by=?,status=?,completed_by=CASE WHEN ?=1 THEN completed_by ELSE NULL END,completed_at=CASE WHEN ?=1 THEN completed_at ELSE NULL END WHERE id=? AND status='completed' AND approved_by IS NULL",
        )
        .bind(
          p.approved ? actor(c) : null,
          p.approved ? "completed" : "in_progress",
          +p.approved,
          +p.approved,
          id,
        ),
      db
        .prepare(
          "UPDATE task_completion_reports SET status=?,reviewer=?,review_note=?,reviewed_at=datetime('now') WHERE task_id=? AND changes()>0",
        )
        .bind(p.approved ? "approved" : "rejected", actor(c), p.note, id),
    ]);
    const changed = reviewResult[0].meta.changes;
    if (!changed)
      throw new HTTPException(409, {
        message: "تمت مراجعة هذه المهمة من مسؤول آخر۔",
      });
    const updated = await getTaskById(db, id);
    if (updated)
      await syncTaskCompletionPoints(c.env.MEMBERS_DB, db, old, updated);
    await audit(
      db,
      actor(c),
      "task.review",
      id,
      old.projectId,
      JSON.stringify({
        auditVersion: 1,
        context: {
          outcome: p.approved ? "approved" : "rejected",
          note: p.note,
          entityTitle: old.name,
          targetMember: old.assignedTo || old.completedBy,
        },
      }),
    );
    if (old.assignedTo)
      await notify(
        c.env,
        old.assignedTo,
        "تمت مراجعة إنجاز المهمة",
        p.note ||
          (p.approved ? "تم اعتماد إنجاز المهمة." : "أُعيدت المهمة للتصحيح."),
        "/agenda",
        `task-reviewed:${id}:${crypto.randomUUID()}`,
      );
    return c.json({ ok: true });
  },
);
operationsRoute.post(
  "/operations/notifications/read",
  zValidator("json", z.object({ id: z.string().optional() })),
  async (c) => {
    const { id } = c.req.valid("json");
    await c.env.VMS_DB.prepare(
      "UPDATE ops_notifications SET read_at=datetime('now') WHERE membership_number=? AND (? IS NULL OR id=?)",
    )
      .bind(actor(c), id || null, id || null)
      .run();
    return c.json({ ok: true });
  },
);
operationsRoute.post(
  "/operations/preferences",
  zValidator(
    "json",
    z.object({
      in_app: z.boolean(),
      telegram: z.boolean(),
      email: z.boolean(),
      reminders: z.boolean(),
    }),
  ),
  async (c) => {
    const p = c.req.valid("json");
    await c.env.VMS_DB.prepare(
      `INSERT INTO ops_preferences(membership_number,in_app,telegram,email,reminders) VALUES(?,?,?,?,?) ON CONFLICT(membership_number) DO UPDATE SET in_app=excluded.in_app,telegram=excluded.telegram,email=excluded.email,reminders=excluded.reminders`,
    )
      .bind(actor(c), +p.in_app, +p.telegram, +p.email, +p.reminders)
      .run();
    for (const channel of ["email", "telegram"] as const)
      if (!p[channel])
        await c.env.VMS_DB.prepare(
          "UPDATE ops_deliveries SET status='blocked',last_error='Channel disabled by recipient' WHERE channel=? AND status IN ('pending','failed') AND notification_id IN (SELECT id FROM ops_notifications WHERE membership_number=?)",
        )
          .bind(channel, actor(c))
          .run();
    return c.json({ ok: true });
  },
);

operationsRoute.all("/operations/shifts", (c) =>
  c.json({ error: "القسم غير موجود." }, 404),
);
operationsRoute.all("/operations/shifts/*", (c) =>
  c.json({ error: "القسم غير موجود." }, 404),
);
operationsRoute.get("/operations/hours/eligible", async (c) => {
  const days = (
    await c.env.VMS_DB.prepare(
      `SELECT s.id,s.title,s.starts_at,s.ends_at FROM ops_shifts s JOIN position_schedule_dates d ON d.shift_id=s.id JOIN position_applications a ON a.position_id=s.position_id WHERE a.membership_number=? AND a.status='accepted' AND EXISTS(SELECT 1 FROM volunteer_hour_requests q JOIN volunteer_attendance v ON v.shift_id=q.shift_id AND v.membership_number=q.membership_number WHERE q.shift_id=s.id AND q.membership_number=a.membership_number AND v.status='attended') AND julianday(s.ends_at)<=julianday('now') AND NOT EXISTS(SELECT 1 FROM ops_hours h WHERE h.shift_id=s.id AND h.membership_number=a.membership_number AND h.status IN ('pending','approved')) ORDER BY s.starts_at DESC LIMIT 200`,
    )
      .bind(actor(c))
      .all()
  ).results;
  return c.json({ days });
});
operationsRoute.get("/operations/hours", async (c) => {
  const rows = (
    await c.env.VMS_DB.prepare(
      `SELECT h.*,s.title,s.project_id,s.starts_at,s.ends_at,CASE WHEN ${scope("s.project_id")} THEN 1 ELSE 0 END can_manage FROM ops_hours h JOIN ops_shifts s ON s.id=h.shift_id WHERE h.membership_number=? OR ${scope("s.project_id")} ORDER BY h.submitted_at DESC LIMIT 300`,
    )
      .bind(...scopeArgs(c), actor(c), ...scopeArgs(c))
      .all<{ membership_number: string }>()
  ).results;
  return c.json({ hours: await names(c, rows) });
});
operationsRoute.post(
  "/operations/hours",
  zValidator(
    "json",
    z.object({
      shiftId: projectField,
      minutes: z.number().int().min(1).max(1440),
      note: z.string().trim().max(2000),
    }),
  ),
  async (c) => {
    const h = c.req.valid("json"),
      db = c.env.VMS_DB;
    const s = await db
      .prepare(
        `SELECT s.*,(SELECT requested_by FROM volunteer_hour_requests q WHERE q.shift_id=s.id AND q.membership_number=a.membership_number) hours_requested_by FROM ops_shifts s JOIN position_schedule_dates d ON d.shift_id=s.id JOIN position_applications a ON a.position_id=s.position_id WHERE s.id=? AND a.membership_number=? AND a.status='accepted'`,
      )
      .bind(h.shiftId, actor(c))
      .first<{
        ends_at: string;
        starts_at: string;
        project_id: string;
        title: string;
        created_by: string;
        hours_requested_by: string | null;
      }>();
    if (!s)
      throw new HTTPException(403, {
        message: "تسجيل الساعات متاح للمقبولين في فرصة التطوع فقط۔",
      });
    if (Date.parse(s.ends_at) > Date.now())
      throw new HTTPException(400, {
        message: "يمكن تسجيل الساعات بعد انتهاء يوم التطوع۔",
      });
    const confirmed = await db
      .prepare(
        "SELECT 1 FROM volunteer_attendance WHERE shift_id=? AND membership_number=? AND status='attended'",
      )
      .bind(h.shiftId, actor(c))
      .first();
    if (!s.hours_requested_by || !confirmed)
      throw new HTTPException(403, {
        message:
          "تسجيل الساعات متاح بعد تأكيد الإدارة حضورك وإرسال طلب الساعات.",
      });
    if (
      h.minutes >
      Math.ceil((Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 60000)
    )
      throw new HTTPException(400, {
        message: "الساعات تتجاوز مدة يوم التطوع۔",
      });
    const existing = await db
      .prepare(
        "SELECT status FROM ops_hours WHERE shift_id=? AND membership_number=?",
      )
      .bind(h.shiftId, actor(c))
      .first<{ status: string }>();
    if (existing && existing.status !== "rejected")
      throw new HTTPException(409, {
        message: "يوجد سجل لهذه المشاركة بالفعل۔",
      });
    const submitted = await db
      .prepare(
        `INSERT INTO ops_hours(id,shift_id,membership_number,minutes,note,certificate_token) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM volunteer_attendance v JOIN volunteer_hour_requests q ON q.shift_id=v.shift_id AND q.membership_number=v.membership_number WHERE v.shift_id=? AND v.membership_number=? AND v.status='attended') ON CONFLICT(shift_id,membership_number) DO UPDATE SET minutes=excluded.minutes,note=excluded.note,status='pending',reviewer=NULL,review_note='',reviewed_at=NULL,submitted_at=datetime('now') WHERE ops_hours.status='rejected'`,
      )
      .bind(
        crypto.randomUUID(),
        h.shiftId,
        actor(c),
        h.minutes,
        h.note,
        crypto.randomUUID(),
        h.shiftId,
        actor(c),
      )
      .run();
    if (!submitted.meta.changes)
      throw new HTTPException(409, {
        message:
          "تغيّر وضع الحضور أو يوجد طلب ساعات قيد المراجعة. حدّث الصفحة.",
      });
    const reviewer = await getProjectAccess(
      db,
      s.project_id,
      s.hours_requested_by,
    );
    await notify(
      c.env,
      reviewer.canManage ? s.hours_requested_by : reviewer.project!.owner,
      "ساعات بانتظار الاعتماد",
      s.title,
      "/operations/hours",
      `hours-submitted:${h.shiftId}:${actor(c)}:${crypto.randomUUID()}`,
    );
    await audit(db, actor(c), "hours.submit", h.shiftId, s.project_id);
    return c.json({ ok: true }, 201);
  },
);
operationsRoute.post(
  "/operations/hours/:id/review",
  zValidator(
    "json",
    z.object({
      status: z.enum(["approved", "rejected"]),
      note: z.string().trim().max(1000).default(""),
    }),
  ),
  async (c) => {
    const db = c.env.VMS_DB,
      id = c.req.param("id"),
      p = c.req.valid("json");
    const h = await db
      .prepare(
        "SELECT h.*,s.project_id FROM ops_hours h JOIN ops_shifts s ON s.id=h.shift_id WHERE h.id=?",
      )
      .bind(id)
      .first<{
        membership_number: string;
        project_id: string;
        status: string;
      }>();
    if (!h) throw new HTTPException(404);
    await manage(c, h.project_id);
    if (h.membership_number === actor(c))
      throw new HTTPException(403, {
        message: "لا يمكنك اعتماد ساعاتك بنفسك۔ يراجعها مسؤول آخر۔",
      });
    const changed = await db
      .prepare(
        "UPDATE ops_hours SET status=?,reviewer=?,review_note=?,reviewed_at=datetime('now') WHERE id=? AND status='pending' AND (?='rejected' OR NOT EXISTS(SELECT 1 FROM volunteer_hour_requests q WHERE q.shift_id=ops_hours.shift_id AND q.membership_number=ops_hours.membership_number) OR EXISTS(SELECT 1 FROM volunteer_attendance v WHERE v.shift_id=ops_hours.shift_id AND v.membership_number=ops_hours.membership_number AND v.status='attended')) RETURNING id",
      )
      .bind(p.status, actor(c), p.note, id, p.status)
      .first();
    if (!changed)
      throw new HTTPException(409, {
        message:
          "تغيّر وضع الطلب أو الحضور. حدّث الصفحة وتأكد من الحضور قبل الاعتماد.",
      });
    await audit(
      db,
      actor(c),
      "hours.review",
      id,
      h.project_id,
      `${p.status}: ${p.note}`,
    );
    await notify(
      c.env,
      h.membership_number,
      "تمت مراجعة ساعاتك",
      p.note ||
        (p.status === "approved"
          ? "تم اعتماد ساعات تطوعك."
          : "أُعيد طلب الساعات للمراجعة."),
      "/operations/hours",
      `hours-reviewed:${id}:${crypto.randomUUID()}`,
    );
    return c.json({ ok: true });
  },
);

export const formSchema = z
  .object({
    projectId: projectField,
    title: text,
    description: z.string().trim().max(4000),
    status: z.enum(["draft", "published", "closed"]),
    fields: z.array(formField).min(1).max(40),
  })
  .superRefine((f, ctx) => {
    const seen = new Set<string>();
    for (const field of f.fields) {
      if (
        seen.has(field.id) ||
        (["select", "multiselect"].includes(field.type) &&
          field.options.length < 1) ||
        (field.condition && !seen.has(field.condition.fieldId))
      )
        ctx.addIssue({
          code: "custom",
          message: "تحقق من معرفات الأسئلة والخيارات وترتيب شروط الظهور۔",
        });
      seen.add(field.id);
    }
  });
operationsRoute.get("/operations/forms", async (c) => {
  const forms = (
    await c.env.VMS_DB.prepare(
      `SELECT f.id,f.project_id,f.title,f.description,f.status,f.version,f.updated_at,CASE WHEN ${scope("f.project_id")} THEN 1 ELSE 0 END can_manage,
    (SELECT COUNT(*) FROM (${allFormResponsesSql}) s WHERE s.form_id=f.id) submissions FROM ops_forms f WHERE f.status='published' OR ${scope("f.project_id")} ORDER BY f.created_at DESC LIMIT 200`,
    )
      .bind(...scopeArgs(c), ...scopeArgs(c))
      .all()
  ).results;
  return c.json({ forms });
});
operationsRoute.get("/operations/forms/:id", async (c) => {
  const f = await c.env.VMS_DB.prepare("SELECT * FROM ops_forms WHERE id=?")
    .bind(c.req.param("id"))
    .first<{
      id: string;
      project_id: string;
      fields: string;
      status: string;
    }>();
  if (!f) throw new HTTPException(404);
  const access = await getProjectAccess(c.env.VMS_DB, f.project_id, actor(c)),
    canManage = admin(c) || access.canManage;
  if (f.status !== "published" && !canManage) throw new HTTPException(403);
  const submission = await c.env.VMS_DB.prepare(
    "SELECT id,created_at FROM ops_form_submissions WHERE form_id=? AND membership_number=?",
  )
    .bind(f.id, actor(c))
    .first();
  return c.json({
    form: { ...f, fields: JSON.parse(f.fields) },
    canManage,
    submission,
  });
});
operationsRoute.post(
  "/operations/forms",
  zValidator("json", formSchema),
  async (c) => {
    const f = c.req.valid("json");
    await manage(c, f.projectId);
    const id = crypto.randomUUID();
    await c.env.VMS_DB.prepare(
      "INSERT INTO ops_forms(id,project_id,title,description,status,fields,created_by) VALUES(?,?,?,?,?,?,?)",
    )
      .bind(
        id,
        f.projectId,
        f.title,
        f.description,
        f.status,
        JSON.stringify(f.fields),
        actor(c),
      )
      .run();
    await audit(
      c.env.VMS_DB,
      actor(c),
      "form.create",
      id,
      f.projectId,
      f.title,
    );
    return c.json({ id }, 201);
  },
);
operationsRoute.put(
  "/operations/forms/:id",
  zValidator("json", formSchema),
  async (c) => {
    const f = c.req.valid("json"),
      id = c.req.param("id");
    const old = await c.env.VMS_DB.prepare(
      "SELECT project_id FROM ops_forms WHERE id=?",
    )
      .bind(id)
      .first<{ project_id: string }>();
    if (!old) throw new HTTPException(404);
    await manage(c, old.project_id);
    await manage(c, f.projectId);
    await c.env.VMS_DB.prepare(
      "UPDATE ops_forms SET title=?,description=?,status=?,fields=?,version=version+1,updated_at=datetime('now') WHERE id=?",
    )
      .bind(f.title, f.description, f.status, JSON.stringify(f.fields), id)
      .run();
    await audit(
      c.env.VMS_DB,
      actor(c),
      "form.update",
      id,
      old.project_id,
      `status:${f.status}`,
    );
    return c.json({ ok: true });
  },
);
operationsRoute.post(
  "/operations/forms/:id/submit",
  zValidator(
    "json",
    z.object({
      version: z.number().int(),
      answers: z.record(
        z.string(),
        z.union([z.string().max(4000), z.array(z.string().max(200)).max(30)]),
      ),
    }),
  ),
  async (c) => {
    const f = await c.env.VMS_DB.prepare(
      "SELECT * FROM ops_forms WHERE id=? AND status='published'",
    )
      .bind(c.req.param("id"))
      .first<{
        id: string;
        fields: string;
        version: number;
        title: string;
        created_by: string;
        project_id: string;
      }>();
    if (!f)
      throw new HTTPException(404, {
        message: "النموذج غير متاح لاستقبال الردود۔",
      });
    const p = c.req.valid("json");
    if (p.version !== f.version)
      throw new HTTPException(409, {
        message: "تم تحديث النموذج۔ حدّث الصفحة قبل الإرسال۔",
      });
    const { fields, clean } = validateFormAnswers(f.fields, p.answers);
    const inserted = await c.env.VMS_DB.prepare(
      "INSERT OR IGNORE INTO ops_form_submissions(id,form_id,membership_number,answers,form_snapshot,version) VALUES(?,?,?,?,?,?) RETURNING id",
    )
      .bind(
        crypto.randomUUID(),
        f.id,
        actor(c),
        JSON.stringify(clean),
        JSON.stringify({ title: f.title, fields }),
        f.version,
      )
      .first();
    if (!inserted)
      throw new HTTPException(409, {
        message: "أرسلت إجابتك على هذا النموذج مسبقاً۔",
      });
    await notify(
      c.env,
      f.created_by,
      "وصل رد جديد على النموذج",
      f.title,
      `/operations/forms/${f.id}`,
      `form-response:${f.id}:${actor(c)}`,
    );
    await audit(c.env.VMS_DB, actor(c), "form.submit", f.id, f.project_id);
    return c.json({ ok: true }, 201);
  },
);
operationsRoute.get("/operations/forms/:id/responses", async (c) => {
  const kind = z
    .enum(["all", "member", "guest"])
    .catch("all")
    .parse(c.req.query("kind"));
  const offset = Math.max(
    0,
    Math.min(100000, Math.floor(Number(c.req.query("offset")) || 0)),
  );
  const f = await c.env.VMS_DB.prepare(
    "SELECT project_id FROM ops_forms WHERE id=?",
  )
    .bind(c.req.param("id"))
    .first<{ project_id: string }>();
  if (!f) throw new HTTPException(404);
  await manage(c, f.project_id);
  const rows = (
    await c.env.VMS_DB.prepare(
      `SELECT * FROM (${allFormResponsesSql}) WHERE form_id=? AND (?='all' OR respondent_type=?) ORDER BY created_at DESC,source_order DESC,respondent_type LIMIT 25 OFFSET ?`,
    )
      .bind(c.req.param("id"), kind, kind, offset)
      .all<{
        membership_number: string | null;
        guest_name: string | null;
        answers: string;
        form_snapshot: string;
      }>()
  ).results;
  const total = await c.env.VMS_DB.prepare(
    `SELECT COUNT(*) n FROM (${allFormResponsesSql}) WHERE form_id=? AND (?='all' OR respondent_type=?)`,
  )
    .bind(c.req.param("id"), kind, kind)
    .first<{ n: number }>();
  const displayNames = await getUserDisplayNamesByMembershipNumbers(
    c.env.MEMBERS_DB,
    rows.map((r) => r.membership_number).filter((s): s is string => !!s),
  );
  return c.json({
    total: total?.n || 0,
    offset,
    responses: rows.map((r) => ({
      ...r,
      display_name: r.membership_number
        ? displayNames.get(r.membership_number) || "الاسم غير متاح"
        : r.guest_name || "مشارك غير منتسب",
      rate_key: undefined,
      submission_key: undefined,
      answers: JSON.parse(r.answers),
      form_snapshot: JSON.parse(r.form_snapshot),
    })),
  });
});

operationsRoute.get("/operations/forms/:id/statistics", async (c) => {
  const form = await c.env.VMS_DB.prepare(
    "SELECT project_id FROM ops_forms WHERE id=?",
  )
    .bind(c.req.param("id"))
    .first<{ project_id: string }>();
  if (!form) throw new HTTPException(404);
  await manage(c, form.project_id);
  return c.json(await formStatistics(c.env.VMS_DB, c.req.param("id")));
});

operationsRoute.get("/operations/search", async (c) => {
  const q = (c.req.query("q") || "").trim().slice(0, 100),
    member = actor(c);
  if (!q) return c.json({ results: [] });
  const term = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const projects = (
    await c.env.VMS_DB.prepare(
      `SELECT p.id,p.name title,'project' kind,'/projects/'||p.id href FROM projects p WHERE p.name LIKE ? ESCAPE '\\' AND (${scope("p.id")} OR EXISTS(SELECT 1 FROM project_members WHERE project_id=p.id AND membership_number=?)) LIMIT 30`,
    )
      .bind(term, ...scopeArgs(c), member)
      .all()
  ).results;
  const tasks = (
    await c.env.VMS_DB.prepare(
      `SELECT t.id,t.name title,'task' kind,'/projects/'||t.project_id href FROM tasks t WHERE t.name LIKE ? ESCAPE '\\' AND (${scope("t.project_id")} OR EXISTS(SELECT 1 FROM project_members WHERE project_id=t.project_id AND membership_number=?)) LIMIT 30`,
    )
      .bind(term, ...scopeArgs(c), member)
      .all()
  ).results;
  const positions = (
    await c.env.VMS_DB.prepare(
      `SELECT p.id,p.name title,'position' kind,'/volunteering' href FROM positions p WHERE p.name LIKE ? ESCAPE '\\' AND (p.status='open' OR ${scope("p.project_id")} OR EXISTS(SELECT 1 FROM position_applications WHERE position_id=p.id AND membership_number=?)) LIMIT 30`,
    )
      .bind(term, ...scopeArgs(c), member)
      .all()
  ).results;
  const events = (
    await c.env.VMS_DB.prepare(
      `SELECT e.id,e.name title,'event' kind,'/events/'||e.id href FROM events e WHERE e.name LIKE ? ESCAPE '\\' AND (e.status='public' OR ${scope("e.project_id")}) LIMIT 30`,
    )
      .bind(term, ...scopeArgs(c))
      .all()
  ).results;
  const forms = (
    await c.env.VMS_DB.prepare(
      `SELECT f.id,f.title,'form' kind,'/operations/forms/'||f.id href FROM ops_forms f WHERE f.title LIKE ? ESCAPE '\\' AND (f.status='published' OR ${scope("f.project_id")}) LIMIT 30`,
    )
      .bind(term, ...scopeArgs(c))
      .all()
  ).results;
  return c.json({
    results: [...projects, ...tasks, ...positions, ...events, ...forms],
  });
});
operationsRoute.get("/operations/views", async (c) =>
  c.json({
    views: (
      await c.env.VMS_DB.prepare(
        "SELECT * FROM ops_saved_views WHERE membership_number=? ORDER BY created_at DESC",
      )
        .bind(actor(c))
        .all()
    ).results,
  }),
);
operationsRoute.post(
  "/operations/views",
  zValidator(
    "json",
    z.object({
      name: text,
      query: z.string().trim().min(1).max(100),
      kind: z.enum(["all", "project", "task", "position", "event", "form"]),
    }),
  ),
  async (c) => {
    const p = c.req.valid("json"),
      id = crypto.randomUUID();
    const count = await c.env.VMS_DB.prepare(
      "SELECT COUNT(*) n FROM ops_saved_views WHERE membership_number=?",
    )
      .bind(actor(c))
      .first<{ n: number }>();
    if ((count?.n || 0) >= 30)
      throw new HTTPException(400, {
        message: "الحد الأقصى ثلاثون عرضاً محفوظاً۔",
      });
    await c.env.VMS_DB.prepare(
      "INSERT INTO ops_saved_views(id,membership_number,name,query,kind) VALUES(?,?,?,?,?)",
    )
      .bind(id, actor(c), p.name, p.query, p.kind)
      .run();
    return c.json({ id }, 201);
  },
);
operationsRoute.delete("/operations/views/:id", async (c) => {
  await c.env.VMS_DB.prepare(
    "DELETE FROM ops_saved_views WHERE id=? AND membership_number=?",
  )
    .bind(c.req.param("id"), actor(c))
    .run();
  return c.json({ ok: true });
});

operationsRoute.get("/operations/reports", async (c) => {
  const from = c.req.query("from") || "2000-01-01",
    to = c.req.query("to") || "2100-01-01";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
    from > to
  )
    throw new HTTPException(400, { message: "اختر فترة زمنية صحيحة۔" });
  const rows = (
    await c.env.VMS_DB.prepare(
      `SELECT p.id,p.name,
    (SELECT COUNT(*) FROM position_applications a JOIN positions ps ON ps.id=a.position_id WHERE ps.project_id=p.id AND date(a.created_at) BETWEEN ? AND ?) applications,
    (SELECT COUNT(*) FROM position_applications a JOIN positions ps ON ps.id=a.position_id WHERE ps.project_id=p.id AND a.status='accepted' AND date(a.created_at) BETWEEN ? AND ?) accepted,
    (SELECT COUNT(*) FROM event_registrations r JOIN events e ON e.id=r.event_id WHERE e.project_id=p.id AND date(r.created_at) BETWEEN ? AND ?) registrations,
    (SELECT COUNT(*) FROM event_registrations r JOIN events e ON e.id=r.event_id WHERE e.project_id=p.id AND r.status='attended' AND date(r.created_at) BETWEEN ? AND ?) attended,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id AND t.status IN ('open','in_progress') AND julianday(t.due_date)<julianday('now')) overdue,
    (SELECT COALESCE(SUM(h.minutes),0) FROM (
      SELECT s.project_id,h.minutes,h.reviewed_at credited_at FROM ops_hours h JOIN ops_shifts s ON s.id=h.shift_id WHERE h.status='approved'
      UNION ALL SELECT project_id,minutes,credited_at FROM anonymous_volunteer_hours WHERE source='shift'
    ) h WHERE h.project_id=p.id AND date(h.credited_at) BETWEEN ? AND ?) minutes
    FROM projects p WHERE ${scope("p.id")} ORDER BY p.name`,
    )
      .bind(from, to, from, to, from, to, from, to, from, to, ...scopeArgs(c))
      .all()
  ).results;
  return c.json({
    projects: rows,
    from,
    to,
    definitions: {
      applications: "طلبات أُنشئت خلال الفترة",
      accepted: "طلبات أُنشئت خلال الفترة وحالتها الحالية مقبول",
      registrations:
        "سجلات تذاكر أُنشئت خلال الفترة، وقد يحمل الشخص أكثر من تذكرة",
      attended: "سجلات التذاكر الحاضرة من المسجلين خلال الفترة",
      overdue: "المهام المتأخرة الآن",
      minutes: "الساعات المعتمدة خلال الفترة",
    },
  });
});
operationsRoute.get("/operations/admin", async (c) => {
  const db = c.env.VMS_DB;
  const memberOffset = Math.max(
    0,
    Math.min(100000, Math.floor(Number(c.req.query("membersOffset")) || 0)),
  );
  // Group before pagination so one person's projects never split across pages.
  const memberScope = `WITH accessible_projects AS (SELECT p.* FROM projects p WHERE ${scope("p.id")}),
    memberships AS (
      SELECT p.owner membership_number,p.id project_id,p.name project_name,'owner' role FROM accessible_projects p
      UNION ALL
      SELECT m.membership_number,p.id,p.name,m.role FROM project_members m JOIN accessible_projects p ON p.id=m.project_id WHERE m.membership_number<>p.owner
    )`;
  const totalMembers = await db
    .prepare(
      `${memberScope} SELECT COUNT(DISTINCT membership_number) n FROM memberships`,
    )
    .bind(...scopeArgs(c))
    .first<{ n: number }>();
  const groupedMembers = (
    await db
      .prepare(
        `${memberScope}
    SELECT membership_number,json_group_array(json_object('project_id',project_id,'project_name',project_name,'role',role)) affiliations
    FROM (SELECT * FROM memberships ORDER BY project_name,project_id)
    GROUP BY membership_number ORDER BY membership_number LIMIT 50 OFFSET ?`,
      )
      .bind(...scopeArgs(c), memberOffset)
      .all<{ membership_number: string; affiliations: string }>()
  ).results;
  const members = groupedMembers.map((row) => ({
    membership_number: row.membership_number,
    projects: JSON.parse(row.affiliations) as {
      project_id: string;
      project_name: string;
      role: string;
    }[],
  }));
  const auditGroup = z
    .enum(["management", "volunteers", "members", "all"])
    .catch("all")
    .parse(c.req.query("auditGroup"));
  const auditOffset = Math.max(
    0,
    Math.min(1000000, Math.floor(Number(c.req.query("auditOffset")) || 0)),
  );
  const groupedAudit = await listGroupedAudit(c.env, {
    scopeSql: `${scope("a.project_id")} ${admin(c) ? "OR 1=1" : ""}`,
    scopeValues: scopeArgs(c),
    group: auditGroup,
    offset: auditOffset,
  });
  const logs = groupedAudit.records;
  const deliveries = admin(c)
    ? (
        await db
          .prepare(
            "SELECT d.id,d.channel,d.status,d.attempts,d.last_error,d.updated_at,n.title,n.membership_number FROM ops_deliveries d JOIN ops_notifications n ON n.id=d.notification_id ORDER BY d.updated_at DESC LIMIT 100",
          )
          .bind()
          .all<{ membership_number: string }>()
      ).results
    : [];
  const health = await db
    .prepare(
      "SELECT COUNT(*) volunteer_days,(SELECT COUNT(*) FROM ops_forms) forms,(SELECT COUNT(*) FROM ops_deliveries WHERE status='failed') failed FROM position_schedule_dates",
    )
    .bind()
    .first();
  return c.json({
    members: await names(c, members),
    totalMembers: totalMembers?.n || 0,
    logs: await presentAudit(c.env, logs),
    audit: groupedAudit.pagination,
    deliveries: await names(c, deliveries),
    health,
    jobs: admin(c) ? await c.env.VMS_LOGS_DB.prepare("SELECT * FROM operations_job_health WHERE name='operations'").bind().first() : null,
    isAdmin: admin(c),
    externalEnabled: c.env.CRON_DRY_RUN !== "true",
  });
});
operationsRoute.post(
  "/operations/roles",
  zValidator(
    "json",
    z.object({
      projectId: projectField,
      membershipNumber: projectField,
      role: z.enum(["manager", "member", "observer"]),
    }),
  ),
  async (c) => {
    const p = c.req.valid("json"),
      access = await getProjectAccess(c.env.VMS_DB, p.projectId, actor(c));
    if (!admin(c) && !access.canManage)
      throw new HTTPException(403, {
        message: "تعديل التفويض متاح لمالك المشروع ومديره أو مدير المنصة۔",
      });
    if (!access.project) throw new HTTPException(404);
    if (p.membershipNumber === access.project.owner)
      throw new HTTPException(400, {
        message:
          "مالك المشروع يحتفظ بملكيته۔ نقل الملكية يتم من إدارة المشروع۔",
      });
    const member = await c.env.MEMBERS_DB.prepare(
      "SELECT membership_number FROM users WHERE membership_number=?",
    )
      .bind(p.membershipNumber)
      .first();
    if (!member)
      throw new HTTPException(404, { message: "رقم العضوية غير موجود۔" });
    const previousRole = await c.env.VMS_DB.prepare(
      "SELECT role FROM project_members WHERE project_id=? AND membership_number=?",
    )
      .bind(p.projectId, p.membershipNumber)
      .first<{ role: string }>();
    await c.env.VMS_DB.prepare(
      "INSERT INTO project_members(project_id,membership_number,role) VALUES(?,?,?) ON CONFLICT(project_id,membership_number) DO UPDATE SET role=excluded.role",
    )
      .bind(p.projectId, p.membershipNumber, p.role)
      .run();
    await audit(
      c.env.VMS_DB,
      actor(c),
      "role.change",
      p.membershipNumber,
      p.projectId,
      JSON.stringify({
        auditVersion: 1,
        context: {
          beforeRole: previousRole?.role || null,
          afterRole: p.role,
          entityTitle: access.project.name,
          targetMember: p.membershipNumber,
        },
      }),
    );
    await notify(
      c.env,
      p.membershipNumber,
      "تم تحديث صلاحيتك بالمشروع",
      access.project.name,
      `/projects/${p.projectId}`,
      `role:${p.projectId}:${p.membershipNumber}:${crypto.randomUUID()}`,
    );
    return c.json({ ok: true });
  },
);
operationsRoute.post("/operations/jobs/run", async (c) => {
  if (!admin(c)) throw new HTTPException(403);
  const result = await runOperationsJobs(c.env);
  await audit(c.env.VMS_DB, actor(c), "jobs.run", "operations");
  return c.json(result);
});
operationsRoute.post("/operations/deliveries/:id/retry", async (c) => {
  if (!admin(c)) throw new HTTPException(403);
  await c.env.VMS_DB.prepare(
    "UPDATE ops_deliveries SET status='pending',attempts=0,last_error=NULL WHERE id=? AND status IN ('failed','blocked')",
  )
    .bind(c.req.param("id"))
    .run();
  return c.json({ ok: true });
});
operationsRoute.get("/operations/sessions", async (c) => {
  const currentSessionId = c.get("currentSessionId");
  const sessions = (
    await c.env.VMS_LOGS_DB.prepare(
      "SELECT id,expires_at,created_at FROM refresh_tokens WHERE membership_number=? AND revoked_at IS NULL AND julianday(expires_at)>julianday('now') ORDER BY created_at DESC LIMIT 50",
    )
      .bind(actor(c))
      .all<{ id: string; created_at: string; expires_at: string }>()
  ).results;
  return c.json({
    sessions: sessions.map((session) => ({
      ...session,
      is_current: session.id === currentSessionId,
    })),
    notice: currentSessionId
      ? "الجلسة الحالية مميّزة بعبارة «هذا الجهاز»۔ يمكنك إنهاء الجلسات الأخرى التي لا تعرفها۔"
      : "لتحديد الجلسة الحالية بدقة، سجّل الخروج ثم ادخل مجدداً من هذا الجهاز۔",
  });
});
operationsRoute.post("/operations/sessions/:id/revoke", async (c) => {
  await c.env.VMS_LOGS_DB.prepare(
    "UPDATE refresh_tokens SET revoked_at=datetime('now') WHERE id=? AND membership_number=?",
  )
    .bind(c.req.param("id"), actor(c))
    .run();
  return c.json({ ok: true });
});

// Public certificate check deliberately discloses only a name and approved participation, never contact details.
export const operationsPublicRoute = new Hono<AppEnv>();
operationsPublicRoute.get("/certificates/:token", async (c) => {
  const row = await c.env.VMS_DB.prepare(
    `SELECT h.minutes,h.reviewed_at,h.membership_number,s.title,p.name project_name FROM ops_hours h JOIN ops_shifts s ON s.id=h.shift_id JOIN projects p ON p.id=s.project_id WHERE h.certificate_token=? AND h.status='approved'`,
  )
    .bind(c.req.param("token"))
    .first<{ membership_number: string; minutes: number; title: string }>();
  if (!row)
    return c.json({ error: "الشهادة غير موجودة أو لم تعد معتمدة۔" }, 404);
  const display = await getUserDisplayNamesByMembershipNumbers(
    c.env.MEMBERS_DB,
    [row.membership_number],
  );
  const { membership_number, ...safe } = row;
  return c.json({
    certificate: {
      ...safe,
      name: display.get(membership_number) || "عضو ابتكار",
      verified: true,
    },
  });
});
