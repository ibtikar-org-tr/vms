import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types/hono';
import { getActorMembershipNumber } from '../utils/actor';
import { verifyPassword } from '../utils/password';
import { clearRefreshTokenCookie } from '../utils/auth-cookies';
import { allowLoginAttempt, clearAccountAttempts } from '../services/login-protection.service';
import { verifyMfa } from '../services/mfa.service';
import { finishAccountDeletion, ownedProjects } from '../services/account-deletion.service';

export const accountDeletionRoute = new Hono<AppEnv>();
accountDeletionRoute.use('/account/*', async (c, next) => {
  if (c.env.LOCAL_ACCOUNT_DELETION_ENABLED !== 'true') return c.json({ error: 'حذف الحساب غير مفعّل في هذه البيئة.' }, 404);
  await next();
});
accountDeletionRoute.get('/account/deletion', async c => {
  const member = getActorMembershipNumber(c);
  const projects = await ownedProjects(c.env, member);
  const mfa = await c.env.VMS_DB.prepare('SELECT enabled FROM ops_mfa WHERE membership_number=?').bind(member).first<{ enabled: number }>();
  return c.json({ ownedProjects: projects, mfaRequired: !!mfa?.enabled });
});
accountDeletionRoute.post('/account/delete', zValidator('json', z.object({
  password: z.string().min(1).max(200),
  confirmation: z.literal('حذف حسابي'),
  otp: z.string().trim().max(100).optional(),
}).strict()), async c => {
  const member = getActorMembershipNumber(c);
  const payload = c.req.valid('json');
  const attempts = await allowLoginAttempt(c.env.VMS_LOGS_DB, 'account', `delete:${member}`);
  if (!attempts.allowed) return c.json({ error: 'تكررت المحاولات. حاول بعد عشر دقائق.' }, 429);
  const user = await c.env.MEMBERS_DB.prepare('SELECT password_hash FROM users WHERE membership_number=?').bind(member).first<{ password_hash: string }>();
  if (!user || !await verifyPassword(payload.password, user.password_hash)) return c.json({ error: 'كلمة المرور غير صحيحة.' }, 400);
  const mfa = await c.env.VMS_DB.prepare('SELECT enabled FROM ops_mfa WHERE membership_number=?').bind(member).first<{ enabled: number }>();
  if (mfa?.enabled && !await verifyMfa(c.env, member, payload.otp || '')) return c.json({ error: 'أدخل رمز المصادقة الثنائية الصحيح أو رمز استرداد صالحًا.' }, 400);
  const projects = await ownedProjects(c.env, member);
  if (projects.length) return c.json({ error: 'انقل ملكية جميع مشاريعك قبل حذف الحساب.', ownedProjects: projects }, 409);
  await clearAccountAttempts(c.env.VMS_LOGS_DB, attempts.bucket);
  await c.env.MEMBERS_DB.prepare('INSERT OR IGNORE INTO account_deletion_jobs(membership_number) VALUES(?)').bind(member).run();
  try {
    await finishAccountDeletion(c.env, member);
    clearRefreshTokenCookie(c);
    return c.json({ success: true, pending: false });
  } catch (error) {
    if (String(error).includes('account_still_owns_projects')) {
      await c.env.MEMBERS_DB.prepare("DELETE FROM account_deletion_jobs WHERE membership_number=? AND state='pending'").bind(member).run();
      return c.json({ error: 'انقل ملكية جميع مشاريعك قبل حذف الحساب.' }, 409);
    }
    // Consent is durable: the background worker resumes cleanup without
    // re-enabling the account or crediting archived hours a second time.
    console.error('Account deletion will resume in the local cleanup worker.', String(error).slice(0, 300));
    clearRefreshTokenCookie(c);
    return c.json({ success: true, pending: true }, 202);
  }
});
