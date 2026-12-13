import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../types/hono";
import { getProjectAccess } from "../utils/project-access";
import { isAssemblyLeadership } from "../utils/assembly-leadership";
import { getUserDisplayNamesByMembershipNumbers } from "../repositories/user-info.repository";
import { notify, audit } from "../services/operations.service";
import {
  eligibleShiftMembersSql,
  absenceWarnings,
} from "../services/attendance.service";

export const attendanceRoute = new Hono<AppEnv>();
attendanceRoute.onError((e, c) =>
  e instanceof HTTPException
    ? c.json({ error: e.message }, e.status)
    : c.json({ error: "تعذّر إتمام طلب الحضور. حاول مجدداً." }, 500),
);
const actor = (c: Context<AppEnv>) => c.get("authUser").membershipNumber;
async function manage(c: Context<AppEnv>, project: string) {
  const access = await getProjectAccess(c.env.VMS_DB, project, actor(c));
  if (!access.project)
    throw new HTTPException(404, { message: "المشروع غير موجود." });
  if (
    !access.canManage &&
    !(await isAssemblyLeadership(c.env.VMS_DB, c.get("authUser")))
  )
    throw new HTTPException(403, {
      message: "الحضور والملاحظات متاحة لإدارة المشروع فقط.",
    });
}
async function shift(c: Context<AppEnv>, id: string) {
  const s = await c.env.VMS_DB.prepare(
    "SELECT id,project_id,title,starts_at,ends_at FROM ops_shifts WHERE id=? AND EXISTS(SELECT 1 FROM position_schedule_dates d WHERE d.shift_id=ops_shifts.id)",
  )
    .bind(id)
    .first<{
      id: string;
      project_id: string;
      title: string;
      starts_at: string;
      ends_at: string;
    }>();
  if (!s)
    throw new HTTPException(404, {
      message: "موعد التطوع غير موجود.",
    });
  await manage(c, s.project_id);
  return s;
}
async function sendAbsenceRequest(
  c: Context<AppEnv>,
  s: { id: string; project_id: string; title: string },
  member: string,
) {
  const id = crypto.randomUUID();
  const inserted = await c.env.VMS_DB.prepare(
    `INSERT OR IGNORE INTO absence_requests(id,shift_id,membership_number,requested_by) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM volunteer_attendance WHERE shift_id=? AND membership_number=? AND status='absent') AND EXISTS(SELECT 1 FROM (${eligibleShiftMembersSql}) WHERE membership_number=?) RETURNING id`,
  )
    .bind(id, s.id, member, actor(c), s.id, member, s.id, s.id, member)
    .first();
  if (!inserted) return null;
  await notify(
    c.env,
    member,
    "طلب توضيح سبب الغياب",
    `يرجى توضيح سبب غيابك عن «${s.title}» خلال ثلاثة أيام من هذا الإشعار.`,
    "/operations/attendance",
    `absence:${id}`,
  );
  await audit(
    c.env.VMS_DB,
    actor(c),
    "attendance.request",
    member,
    s.project_id,
    "إرسال نموذج سبب الغياب بمهلة ثلاثة أيام",
  );
  return id;
}
attendanceRoute.get("/operations/attendance", async (c) => {
  const member = actor(c),
    lead = await isAssemblyLeadership(c.env.VMS_DB, c.get("authUser"));
  const shifts = (
    await c.env.VMS_DB.prepare(
      "SELECT s.*,p.name project_name FROM ops_shifts s JOIN projects p ON p.id=s.project_id JOIN position_schedule_dates d ON d.shift_id=s.id WHERE (?=1 OR p.owner=? OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.membership_number=? AND m.role IN ('owner','manager'))) ORDER BY s.starts_at DESC LIMIT 100",
    )
      .bind(+lead, member, member)
      .all()
  ).results;
  const mine = (
    await c.env.VMS_DB.prepare(
      "SELECT r.id,r.status,r.requested_at,r.deadline_at,r.reason,r.responded_at,s.title,s.starts_at FROM absence_requests r JOIN ops_shifts s ON s.id=r.shift_id WHERE r.membership_number=? AND EXISTS(SELECT 1 FROM position_schedule_dates d WHERE d.shift_id=s.id) ORDER BY r.requested_at DESC LIMIT 50",
    )
      .bind(member)
      .all()
  ).results;
  return c.json({ shifts, mine });
});
attendanceRoute.get("/operations/attendance/:shiftId", async (c) => {
  const s = await shift(c, c.req.param("shiftId"));
  const rows = (
    await c.env.VMS_DB.prepare(
      `WITH eligible AS (${eligibleShiftMembersSql}) SELECT a.membership_number,COALESCE(v.status,'unmarked') attendance,(SELECT q.requested_at FROM volunteer_hour_requests q WHERE q.shift_id=v.shift_id AND q.membership_number=v.membership_number) hours_requested_at,r.id request_id,r.status request_status,r.deadline_at,r.reason,r.review_note,(SELECT id FROM volunteer_restrictions f WHERE f.shift_id=? AND f.membership_number=a.membership_number AND f.active=1) manual_flag_id FROM eligible a LEFT JOIN volunteer_attendance v ON v.shift_id=? AND v.membership_number=a.membership_number LEFT JOIN absence_requests r ON r.shift_id=? AND r.membership_number=a.membership_number ORDER BY a.membership_number`,
    )
      .bind(s.id, s.id, s.id, s.id, s.id)
      .all<{ membership_number: string }>()
  ).results;
  const names = await getUserDisplayNamesByMembershipNumbers(
    c.env.MEMBERS_DB,
    rows.map((r) => r.membership_number),
  );
  return c.json({
    shift: s,
    roster: await Promise.all(
      rows.map(async (r) => ({
        ...r,
        display_name: names.get(r.membership_number) || "الاسم غير متاح",
        warnings: await absenceWarnings(c.env, r.membership_number),
      })),
    ),
  });
});
attendanceRoute.post(
  "/operations/attendance/:shiftId/:member/mark",
  zValidator(
    "json",
    z
      .object({
        status: z.enum(["attended", "absent"]),
        requestExcuse: z.boolean().default(false),
      })
      .strict(),
  ),
  async (c) => {
    const s = await shift(c, c.req.param("shiftId")),
      member = c.req.param("member"),
      status = c.req.valid("json").status;
    if (Date.parse(s.starts_at) > Date.now())
      return c.json({ error: "يمكن تسجيل الحضور بعد بدء موعد التطوع." }, 409);
    if (status === "absent" && Date.parse(s.ends_at) > Date.now())
      return c.json(
        { error: "انتظر انتهاء يوم التطوع قبل تثبيت الغياب." },
        409,
      );
    const signup = await c.env.VMS_DB.prepare(
      `SELECT membership_number FROM (${eligibleShiftMembersSql}) WHERE membership_number=?`,
    )
      .bind(s.id, s.id, member)
      .first();
    if (!signup) return c.json({ error: "العضو غير مسجّل بمقعد مؤكد." }, 404);
    await c.env.VMS_DB.batch([
      c.env.VMS_DB.prepare(
        "INSERT INTO volunteer_attendance(shift_id,membership_number,status,marked_by) VALUES(?,?,?,?) ON CONFLICT(shift_id,membership_number) DO UPDATE SET status=excluded.status,marked_by=excluded.marked_by,marked_at=datetime('now')",
      ).bind(s.id, member, status, actor(c)),
      c.env.VMS_DB.prepare(
        "UPDATE absence_requests SET status='corrected',reviewed_by=?,reviewed_at=datetime('now'),review_note='صححت الإدارة الحضور: حضر العضو' WHERE shift_id=? AND membership_number=? AND ?='attended'",
      ).bind(actor(c), s.id, member, status),
    ]);
    await audit(
      c.env.VMS_DB,
      actor(c),
      "attendance.mark",
      member,
      s.project_id,
      status === "attended" ? "تسجيل حضور" : "تسجيل غياب",
    );
    if (status === "absent" && c.req.valid("json").requestExcuse)
      await sendAbsenceRequest(c, s, member);
    return c.json({ ok: true });
  },
);
attendanceRoute.post("/operations/attendance/:shiftId/confirm", async (c) => {
  const s = await shift(c, c.req.param("shiftId"));
  if (Date.parse(s.ends_at) > Date.now())
    return c.json(
      { error: "انتظر انتهاء يوم التطوع قبل تأكيد الحضور وطلب الساعات." },
      409,
    );
  const confirmation = crypto.randomUUID(),
    db = c.env.VMS_DB;
  const result = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO volunteer_hour_requests(shift_id,membership_number,requested_by,confirmation_id)
        SELECT ?,v.membership_number,?,? FROM volunteer_attendance v WHERE v.shift_id=? AND v.status='attended' AND EXISTS(SELECT 1 FROM (${eligibleShiftMembersSql}) e WHERE e.membership_number=v.membership_number) AND NOT EXISTS(SELECT 1 FROM ops_hours h WHERE h.shift_id=v.shift_id AND h.membership_number=v.membership_number AND h.status IN ('pending','approved'))`,
      )
      .bind(s.id, actor(c), confirmation, s.id, s.id, s.id),
    db
      .prepare(
        `INSERT OR IGNORE INTO ops_notifications(id,membership_number,title,body,href,dedupe_key)
        SELECT 'hours-request:'||shift_id||':'||membership_number,membership_number,'سجّل ساعات تطوعك',?,?, 'hours-request:'||shift_id||':'||membership_number FROM volunteer_hour_requests WHERE confirmation_id=?`,
      )
      .bind(
        `فرصة التطوع: ${s.title}\nأكدت الإدارة حضورك. يرجى تسجيل عدد ساعات تطوعك لإرسالها للمراجعة.`,
        `/operations/hours?day=${encodeURIComponent(s.id)}`,
        confirmation,
      ),
    db
      .prepare(
        `INSERT INTO ops_audit(id,actor,action,entity_id,project_id,detail) SELECT ?,?,'attendance.confirm',?,?, 'تأكيد حضور المتطوعين وإرسال طلب تسجيل الساعات' WHERE EXISTS(SELECT 1 FROM volunteer_hour_requests WHERE confirmation_id=?)`,
      )
      .bind(crypto.randomUUID(), actor(c), s.id, s.project_id, confirmation),
  ]);
  return c.json({ ok: true, requested: result[0].meta.changes || 0 });
});
attendanceRoute.post(
  "/operations/attendance/:shiftId/:member/request",
  async (c) => {
    const s = await shift(c, c.req.param("shiftId")),
      member = c.req.param("member");
    if (Date.parse(s.ends_at) > Date.now())
      return c.json({ error: "انتظر انتهاء يوم التطوع." }, 409);
    const id = await sendAbsenceRequest(c, s, member);
    if (!id)
      return c.json(
        {
          error:
            "طلب التوضيح مرسل مسبقاً، أو لم يثبّت الغياب. المهلة الأصلية لا تتغير.",
        },
        409,
      );
    return c.json({ ok: true, id });
  },
);
attendanceRoute.post(
  "/operations/absence/:id/respond",
  zValidator(
    "json",
    z.object({ reason: z.string().trim().min(3).max(2000) }).strict(),
  ),
  async (c) => {
    const row = await c.env.VMS_DB.prepare(
      "UPDATE absence_requests SET reason=?,responded_at=datetime('now'),status='submitted' WHERE id=? AND membership_number=? AND status='awaiting' AND julianday(deadline_at)>julianday('now') AND EXISTS(SELECT 1 FROM position_schedule_dates d WHERE d.shift_id=absence_requests.shift_id) RETURNING id,requested_by,shift_id",
    )
      .bind(c.req.valid("json").reason, c.req.param("id"), actor(c))
      .first<{ id: string; requested_by: string; shift_id: string }>();
    if (!row)
      return c.json(
        {
          error:
            "لا يوجد نموذج مفتوح لك، أو انتهت مهلة الرد. تواصل مع إدارة المشروع لتصحيح السجل.",
        },
        409,
      );
    await notify(
      c.env,
      row.requested_by,
      "وصل عذر الغياب",
      "وصل رد على نموذج العذر. افتح قائمة الحضور لمراجعته.",
      `/operations/attendance?shift=${encodeURIComponent(row.shift_id)}`,
      `absence-response:${row.id}`,
    );
    return c.json({ ok: true });
  },
);
attendanceRoute.post(
  "/operations/attendance/:shiftId/:member/flag",
  zValidator(
    "json",
    z.object({ reason: z.string().trim().min(3).max(1000) }).strict(),
  ),
  async (c) => {
    const s = await shift(c, c.req.param("shiftId")),
      member = c.req.param("member");
    if (member === actor(c))
      return c.json({ error: "يجب أن يتولى إداري آخر هذا الإجراء." }, 403);
    if (Date.parse(s.ends_at) > Date.now())
      return c.json(
        { error: "يمكن تسجيل الملاحظة بعد انتهاء يوم التطوع." },
        409,
      );
    const eligible = await c.env.VMS_DB.prepare(
      `SELECT 1 FROM (${eligibleShiftMembersSql}) WHERE membership_number=?`,
    )
      .bind(s.id, s.id, member)
      .first();
    if (!eligible)
      return c.json({ error: "العضو ليس من المقبولين في هذا الموعد." }, 404);
    const id = crypto.randomUUID(),
      row = await c.env.VMS_DB.prepare(
        "INSERT OR IGNORE INTO volunteer_restrictions(id,membership_number,project_id,shift_id,reason,created_by) VALUES(?,?,?,?,?,?) RETURNING id",
      )
        .bind(
          id,
          member,
          s.project_id,
          s.id,
          c.req.valid("json").reason,
          actor(c),
        )
        .first();
    if (!row)
      return c.json(
        { error: "توجد ملاحظة نشطة بالفعل لهذا العضو بهذا الموعد." },
        409,
      );
    await audit(
      c.env.VMS_DB,
      actor(c),
      "attendance.flag",
      member,
      s.project_id,
      "إضافة ملاحظة للقائمة السوداء بسبب إداري موثّق",
    );
    return c.json({ ok: true, id }, 201);
  },
);
attendanceRoute.post(
  "/operations/attendance/:shiftId/:member/flag/clear",
  zValidator(
    "json",
    z.object({ reason: z.string().trim().min(3).max(1000) }).strict(),
  ),
  async (c) => {
    const s = await shift(c, c.req.param("shiftId")),
      member = c.req.param("member");
    const row = await c.env.VMS_DB.prepare(
      "UPDATE volunteer_restrictions SET active=0,cleared_by=?,cleared_at=datetime('now'),clear_reason=? WHERE shift_id=? AND membership_number=? AND active=1 RETURNING id",
    )
      .bind(actor(c), c.req.valid("json").reason, s.id, member)
      .first();
    if (!row) return c.json({ error: "لا توجد ملاحظة نشطة بهذا الموعد." }, 404);
    await audit(
      c.env.VMS_DB,
      actor(c),
      "attendance.flag_clear",
      member,
      s.project_id,
      "إزالة ملاحظة من القائمة السوداء مع توثيق التصحيح",
    );
    return c.json({ ok: true });
  },
);
attendanceRoute.post(
  "/operations/absence/:id/review",
  zValidator(
    "json",
    z
      .object({
        accepted: z.boolean(),
        note: z.string().trim().min(3).max(1000),
      })
      .strict(),
  ),
  async (c) => {
    const r = await c.env.VMS_DB.prepare(
      "SELECT r.*,s.project_id FROM absence_requests r JOIN ops_shifts s ON s.id=r.shift_id WHERE r.id=? AND EXISTS(SELECT 1 FROM position_schedule_dates d WHERE d.shift_id=s.id)",
    )
      .bind(c.req.param("id"))
      .first<{ id: string; project_id: string; membership_number: string }>();
    if (!r) return c.json({ error: "الطلب غير موجود." }, 404);
    await manage(c, r.project_id);
    if (r.membership_number === actor(c))
      return c.json({ error: "يجب أن يراجع عذرك إداري آخر." }, 403);
    const { accepted, note } = c.req.valid("json");
    const updated = await c.env.VMS_DB.prepare(
      "UPDATE absence_requests SET status=?,reviewed_by=?,reviewed_at=datetime('now'),review_note=? WHERE id=? AND status IN ('submitted','expired','rejected') RETURNING id",
    )
      .bind(accepted ? "accepted" : "rejected", actor(c), note, r.id)
      .first();
    if (!updated)
      return c.json({ error: "لا يوجد رد أو مهلة منتهية لمراجعتها." }, 409);
    await audit(
      c.env.VMS_DB,
      actor(c),
      "attendance.review",
      r.membership_number,
      r.project_id,
      accepted
        ? "قبول عذر الغياب وإزالة الملاحظة النشطة"
        : "رفض عذر الغياب مع ملاحظة إدارية",
    );
    await notify(
      c.env,
      r.membership_number,
      "تمت مراجعة توضيح الغياب",
      accepted ? "قبلت الإدارة العذر." : `يرجى التواصل مع الإدارة. ${note}`,
      "/operations/attendance",
      `absence-review:${r.id}:${crypto.randomUUID()}`,
    );
    return c.json({ ok: true });
  },
);
