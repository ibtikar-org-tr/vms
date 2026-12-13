import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { bodyLimit } from "hono/body-limit";
import type { AppBindings } from "../types/bindings";
import {
  formAnswerSchema,
  validateFormAnswers,
} from "../services/form-answers.service";
import { notify, audit } from "../services/operations.service";
export const publicFormsRoute = new Hono<{ Bindings: AppBindings }>();
publicFormsRoute.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
publicFormsRoute.onError((e, c) =>
  e instanceof HTTPException
    ? c.json({ error: e.message }, e.status)
    : c.json({ error: "تعذّر إتمام الإرسال. حاول مجدداً." }, 500),
);
publicFormsRoute.get("/public/forms/:id", async (c) => {
  const form = await c.env.VMS_DB.prepare(
    "SELECT id,title,description,fields,version FROM ops_forms WHERE id=? AND status='published'",
  )
    .bind(c.req.param("id"))
    .first<{
      id: string;
      title: string;
      description: string;
      fields: string;
      version: number;
    }>();
  if (!form) return c.json({ error: "النموذج غير متاح لاستقبال الردود." }, 404);
  return c.json({ form: { ...form, fields: JSON.parse(form.fields) } });
});
publicFormsRoute.post(
  "/public/forms/:id/submit",
  bodyLimit({ maxSize: 512 * 1024 }),
  zValidator(
    "json",
    formAnswerSchema
      .extend({
        guest_name: z.string().trim().min(2).max(150),
        submission_key: z.uuid(),
        website: z.string().max(0).optional(),
      })
      .strict(),
  ),
  async (c) => {
    const p = c.req.valid("json"),
      form = await c.env.VMS_DB.prepare(
        "SELECT id,title,fields,version,project_id,created_by FROM ops_forms WHERE id=? AND status='published'",
      )
        .bind(c.req.param("id"))
        .first<{
          id: string;
          title: string;
          fields: string;
          version: number;
          project_id: string;
          created_by: string;
        }>();
    if (!form)
      return c.json({ error: "النموذج غير متاح لاستقبال الردود." }, 404);
    if (form.version !== p.version)
      return c.json(
        { error: "تم تحديث النموذج. حدّث الصفحة قبل الإرسال." },
        409,
      );
    const { fields, clean } = validateFormAnswers(form.fields, p.answers),
      encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(c.env.INTERNAL_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(
        `${form.id}|${c.req.header("CF-Connecting-IP") || "local"}`,
      ),
    );
    const rateKey = Array.from(new Uint8Array(signature))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const id = crypto.randomUUID();
    const row = await c.env.VMS_DB.prepare(
      `INSERT OR IGNORE INTO ops_form_guest_submissions(id,form_id,guest_name,submission_key,rate_key,answers,form_snapshot,version) SELECT ?,?,?,?,?,?,?,? FROM ops_forms current WHERE current.id=? AND current.version=? AND current.status='published' AND (SELECT COUNT(*) FROM ops_form_guest_submissions WHERE rate_key=? AND julianday(created_at)>julianday('now','-1 hour'))<300`,
    )
      .bind(
        id,
        form.id,
        p.guest_name,
        p.submission_key,
        rateKey,
        JSON.stringify(clean),
        JSON.stringify({ title: form.title, fields }),
        form.version,
        form.id,
        p.version,
        rateKey,
      )
      .run();
    if (!row.meta?.changes) {
      const duplicate = await c.env.VMS_DB.prepare(
        "SELECT id FROM ops_form_guest_submissions WHERE form_id=? AND submission_key=?",
      )
        .bind(form.id, p.submission_key)
        .first();
      const current=await c.env.VMS_DB.prepare('SELECT status,version FROM ops_forms WHERE id=?').bind(form.id).first<{status:string;version:number}>();
      if(!current||current.status!=='published')return c.json({error:'النموذج غير متاح لاستقبال الردود.'},404);
      if(current.version!==p.version)return c.json({error:'تم تحديث النموذج. حدّث الصفحة قبل الإرسال.'},409);
      return c.json(
        {
          error: duplicate
            ? "سبق إرسال رد من هذا المتصفح."
            : "وصل عدد كبير من الردود. حاول لاحقاً.",
        },
        duplicate ? 409 : 429,
      );
    }
    await notify(
      c.env,
      form.created_by,
      "وصل رد جديد على النموذج",
      form.title,
      `/operations/forms/${form.id}`,
      `guest-form-response:${id}`,
    );
    await audit(
      c.env.VMS_DB,
      "guest",
      "form.guest_submit",
      form.id,
      form.project_id,
    );
    return c.json({ ok: true }, 201);
  },
);
