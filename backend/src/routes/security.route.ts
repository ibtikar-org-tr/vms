import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AppEnv } from "../types/hono";
import { getActorMembershipNumber } from "../utils/actor";
import { getUserByMembershipNumber } from "../repositories/users.repository";
import { verifyPassword } from "../utils/password";
import { sha256Hex } from "../utils/crypto";
import { base32, seal, verifyMfa } from "../services/mfa.service";
import { audit } from "../services/operations.service";
export const securityRoute = new Hono<AppEnv>();
securityRoute.get("/operations/security", async (c) => {
  const m = getActorMembershipNumber(c),
    s = await c.env.VMS_DB.prepare(
      "SELECT enabled FROM ops_mfa WHERE membership_number=?",
    )
      .bind(m)
      .first<{ enabled: number }>();
  const recovery = await c.env.VMS_DB.prepare(
    "SELECT COUNT(*) n FROM ops_mfa_recovery WHERE membership_number=? AND used_at IS NULL",
  )
    .bind(m)
    .first<{ n: number }>();
  return c.json({ enabled: !!s?.enabled, recoveryCodes: recovery?.n || 0 });
});
securityRoute.post(
  "/operations/security/setup",
  zValidator("json", z.object({ password: z.string().min(1) })),
  async (c) => {
    const m = getActorMembershipNumber(c),
      user = await getUserByMembershipNumber(c.env.MEMBERS_DB, m);
    if (
      !user ||
      !(await verifyPassword(c.req.valid("json").password, user.password_hash))
    )
      return c.json({ error: "كلمة المرور الحالية غير صحيحة۔" }, 403);
    const old = await c.env.VMS_DB.prepare(
      "SELECT enabled FROM ops_mfa WHERE membership_number=?",
    )
      .bind(m)
      .first<{ enabled: number }>();
    if (old?.enabled)
      return c.json({ error: "المصادقة الثنائية مفعّلة بالفعل۔" }, 409);
    const secret = base32(crypto.getRandomValues(new Uint8Array(20))),
      encrypted = await seal(c.env, secret, m);
    await c.env.VMS_DB.prepare(
      "INSERT INTO ops_mfa(membership_number,secret,expires_at) VALUES(?,?,?) ON CONFLICT(membership_number) DO UPDATE SET secret=excluded.secret,expires_at=excluded.expires_at,last_counter=-1,failures=0,blocked_until=0",
    )
      .bind(m, encrypted, Date.now() + 600000)
      .run();
    return c.json({
      secret,
      uri: `otpauth://totp/Ibtikar:${encodeURIComponent(user.email)}?secret=${secret}&issuer=Ibtikar&algorithm=SHA1&digits=6&period=30`,
    });
  },
);
securityRoute.post(
  "/operations/security/confirm",
  zValidator("json", z.object({ code: z.string().regex(/^\d{6}$/) })),
  async (c) => {
    const m = getActorMembershipNumber(c);
    if (!(await verifyMfa(c.env, m, c.req.valid("json").code, true)))
      return c.json(
        { error: "الرمز غير صحيح أو انتهت مهلة الإعداد۔ جرّب رمزاً جديداً۔" },
        403,
      );
    // Recovery codes are shown once. Only their digests are persisted.
    const codes = Array.from({ length: 8 }, () =>
      Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join(""),
    );
    await c.env.VMS_DB.prepare(
      "DELETE FROM ops_mfa_recovery WHERE membership_number=?",
    )
      .bind(m)
      .run();
    for (const code of codes)
      await c.env.VMS_DB.prepare(
        "INSERT INTO ops_mfa_recovery(digest,membership_number) VALUES(?,?)",
      )
        .bind(await sha256Hex(code), m)
        .run();
    await c.env.VMS_DB.prepare(
      "UPDATE ops_mfa SET enabled=1 WHERE membership_number=?",
    )
      .bind(m)
      .run();
    await audit(c.env.VMS_DB, m, "security.mfa.enable", m);
    return c.json({ codes });
  },
);
securityRoute.post(
  "/operations/security/disable",
  zValidator(
    "json",
    z.object({ password: z.string().min(1), code: z.string().min(1).max(30) }),
  ),
  async (c) => {
    const m = getActorMembershipNumber(c),
      p = c.req.valid("json"),
      user = await getUserByMembershipNumber(c.env.MEMBERS_DB, m);
    if (
      !user ||
      !(await verifyPassword(p.password, user.password_hash)) ||
      !(await verifyMfa(c.env, m, p.code))
    )
      return c.json({ error: "تحقق من كلمة المرور ورمز المصادقة۔" }, 403);
    await c.env.VMS_DB.prepare(
      "DELETE FROM ops_mfa_recovery WHERE membership_number=?",
    )
      .bind(m)
      .run();
    await c.env.VMS_DB.prepare("DELETE FROM ops_mfa WHERE membership_number=?")
      .bind(m)
      .run();
    await audit(c.env.VMS_DB, m, "security.mfa.disable", m);
    return c.json({ ok: true });
  },
);
