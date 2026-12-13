import { Hono } from "hono";
import type { AppEnv } from "../types/hono";
import { engagementMembers } from "../services/achievements.service";
import { getUserDisplayNamesByMembershipNumbers } from '../repositories/user-info.repository';
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import {
  privacyFor,
  applyContactPrivacy,
} from "../services/member-privacy.service";
export const engagementRoute = new Hono<AppEnv>();
engagementRoute.get('/engagement/names', async c => {
  const ids = [...new Set((c.req.query('ids') || '').split(',').map(s=>s.trim()).filter(Boolean))];
  if(ids.length > 50 || ids.some(id=>id.length>100)) return c.json({error:'عدد الأسماء المطلوبة أكبر من المسموح.'},400);
  const names = await getUserDisplayNamesByMembershipNumbers(c.env.MEMBERS_DB,ids);
  // Names are already visible in the authenticated community. No contact data.
  return c.json({names:Object.fromEntries(ids.map(id=>[id,names.get(id)||'الاسم غير متاح']))});
});
engagementRoute.get("/engagement/community", async (c) => {
  const members = await engagementMembers(c.env),
    q = (c.req.query("q") || "").trim().toLocaleLowerCase(),
    offset = Math.max(0, Math.floor(Number(c.req.query("offset")) || 0));
  const rows = members.filter((member) =>
    `${member.name} ${member.membershipNumber}`.toLocaleLowerCase().includes(q),
  );
  return c.json({
    members: rows.slice(offset, offset + 50),
    total: rows.length,
    offset,
    limit: 50,
    leaders: members.filter((m) => m.metrics.minutes > 0).slice(0, 3),
  });
});
engagementRoute.get("/engagement/members/:id", async (c) => {
  const member = (await engagementMembers(c.env)).find(
    (m) => m.membershipNumber === c.req.param("id"),
  );
  if (!member) return c.json({ error: "العضو غير موجود." }, 404);
  const profile = await c.env.MEMBERS_DB.prepare(
    "SELECT u.email,i.phone_number phoneNumber,i.profile_picture_url profilePictureUrl FROM users u LEFT JOIN user_info i ON i.membership_number=u.membership_number WHERE u.membership_number=?",
  )
    .bind(member.membershipNumber)
    .first<{
      email: string;
      phoneNumber: string | null;
      profilePictureUrl: string | null;
    }>();
  return c.json({
    ...member,
    ...(profile
      ? await applyContactPrivacy(
          c.env,
          c.get("authUser"),
          member.membershipNumber,
          profile,
        )
      : {}),
  });
});
engagementRoute.get("/engagement/privacy", async (c) =>
  c.json(await privacyFor(c.env, c.get("authUser").membershipNumber)),
);
engagementRoute.put(
  "/engagement/privacy",
  zValidator(
    "json",
    z
      .object({
        phone_public: z.boolean(),
        email_public: z.boolean(),
        photo_public: z.boolean(),
      })
      .strict(),
  ),
  async (c) => {
    const p = c.req.valid("json");
    await c.env.VMS_DB.prepare(
      `INSERT INTO member_privacy(membership_number,phone_public,email_public,photo_public) VALUES(?,?,?,?) ON CONFLICT(membership_number) DO UPDATE SET phone_public=excluded.phone_public,email_public=excluded.email_public,photo_public=excluded.photo_public,updated_at=datetime('now')`,
    )
      .bind(
        c.get("authUser").membershipNumber,
        +p.phone_public,
        +p.email_public,
        +p.photo_public,
      )
      .run();
    return c.json({ ok: true });
  },
);
