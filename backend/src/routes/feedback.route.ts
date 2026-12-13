import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import type { AppEnv } from "../types/hono";
import { isAssemblyLeadership } from "../utils/assembly-leadership";
import { getUserDisplayNamesByMembershipNumbers } from "../repositories/user-info.repository";
export const feedbackRoute = new Hono<AppEnv>();
feedbackRoute.get("/operations/feedback/access", async (c) =>
  c.json({
    can_manage: await isAssemblyLeadership(c.env.VMS_DB, c.get("authUser")),
  }),
);
feedbackRoute.post(
  "/operations/feedback",
  zValidator(
    "json",
    z
      .object({
        kind: z.enum(["bug", "idea", "feedback"]),
        subject: z.string().trim().min(3).max(150),
        description: z.string().trim().min(10).max(4000),
        page_path: z
          .string()
          .trim()
          .max(200)
          .refine((v) => !v || (/^\/(?!\/)/.test(v) && !/[?#\r\n]/.test(v)), {
            message: "استخدم مسار الصفحة فقط دون بيانات أو رموز دخول.",
          })
          .default(""),
        steps: z.string().trim().max(2000).default(""),
        expected: z.string().trim().max(2000).default(""),
      })
      .strict(),
  ),
  async (c) => {
    const b = c.req.valid("json"),
      id = crypto.randomUUID();
    const row = await c.env.VMS_DB.prepare(
      "INSERT INTO member_feedback(id,membership_number,kind,subject,description,page_path,steps,expected) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM member_feedback WHERE membership_number=? AND julianday(created_at)>julianday('now','-1 hour'))<5 RETURNING id",
    )
      .bind(
        id,
        c.get("authUser").membershipNumber,
        b.kind,
        b.subject,
        b.description,
        b.page_path,
        b.steps,
        b.expected,
        c.get("authUser").membershipNumber,
      )
      .first();
    if (!row)
      return c.json(
        { error: "بلغت الحد المسموح به للرسائل خلال الساعة. حاول لاحقاً." },
        429,
      );
    // Confidential content stays out of shared audit/search/notifications and outbound email.
    return c.json({ ok: true, id }, 201);
  },
);
feedbackRoute.get("/operations/feedback", async (c) => {
  if (!(await isAssemblyLeadership(c.env.VMS_DB, c.get("authUser"))))
    return c.json({ error: "صندوق الملاحظات خاص بالإدارة فقط." }, 403);
  const status = z
    .enum(["all", "new", "in_progress", "resolved", "dismissed"])
    .catch("new")
    .parse(c.req.query("status"));
  const offset = Math.max(
    0,
    Math.min(100000, Math.floor(Number(c.req.query("offset")) || 0)),
  );
  const rows = (
    await c.env.VMS_DB.prepare(
      "SELECT * FROM member_feedback WHERE ?='all' OR status=? ORDER BY created_at DESC,rowid DESC LIMIT 25 OFFSET ?",
    )
      .bind(status, status, offset)
      .all<{ membership_number: string }>()
  ).results;
  const total = await c.env.VMS_DB.prepare(
    "SELECT COUNT(*) n FROM member_feedback WHERE ?='all' OR status=?",
  )
    .bind(status, status)
    .first<{ n: number }>();
  const names = await getUserDisplayNamesByMembershipNumbers(
    c.env.MEMBERS_DB,
    rows.map((r) => r.membership_number),
  );
  return c.json({
    items: rows.map((r) => ({
      ...r,
      display_name: names.get(r.membership_number) || 'الاسم غير متاح',
    })),
    total: total?.n || 0,
    offset,
    limit: 25,
  });
});
feedbackRoute.post(
  "/operations/feedback/:id/review",
  zValidator(
    "json",
    z
      .object({
        status: z.enum(["new", "in_progress", "resolved", "dismissed"]),
        note: z.string().trim().min(3).max(2000),
      })
      .strict(),
  ),
  async (c) => {
    if (!(await isAssemblyLeadership(c.env.VMS_DB, c.get("authUser"))))
      return c.json({ error: "مراجعة الملاحظات متاحة للإدارة فقط." }, 403);
    const b = c.req.valid("json"),
      row = await c.env.VMS_DB.prepare(
        "UPDATE member_feedback SET status=?,admin_note=?,updated_by=?,updated_at=datetime('now') WHERE id=? RETURNING id",
      )
        .bind(
          b.status,
          b.note,
          c.get("authUser").membershipNumber,
          c.req.param("id"),
        )
        .first();
    if (!row) return c.json({ error: "الرسالة غير موجودة." }, 404);
    return c.json({ ok: true });
  },
);
