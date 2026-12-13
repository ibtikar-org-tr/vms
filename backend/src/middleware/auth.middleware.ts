import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types/hono";
import { accessTokenToAuthUser, verifyAccessToken } from "../utils/jwt";

export const authMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const header = c.req.header("Authorization");
  if (!header?.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  try {
    const payload = await verifyAccessToken(c.env, token);
    if (!payload) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const account = await c.env.MEMBERS_DB.prepare(
      `SELECT u.membership_number,CASE WHEN j.membership_number IS NULL THEN 0 ELSE 1 END deleting
       FROM users u LEFT JOIN account_deletion_jobs j ON j.membership_number=u.membership_number WHERE u.membership_number=?`,
    ).bind(payload.sub).first<{ membership_number: string; deleting: number }>();
    if (!account || (account.deleting && !c.req.path.endsWith('/account/delete')))
      return c.json({ error: 'هذا الحساب لم يعد متاحًا.' }, 401);

    c.set("authUser", accessTokenToAuthUser(payload));
    c.set("currentSessionId", payload.sid);
    await next();
  } catch (error) {
    console.error("Auth middleware failed", error);
    return c.json({ error: "Unauthorized" }, 401);
  }
};
