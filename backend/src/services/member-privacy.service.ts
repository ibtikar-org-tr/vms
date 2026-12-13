import type { AppBindings } from "../types/bindings";
import type { AuthUser } from "../types/auth";
import { isAssemblyLeadership } from "../utils/assembly-leadership";
export async function privacyFor(env: AppBindings, member: string) {
  return (
    (await env.VMS_DB.prepare(
      "SELECT phone_public,email_public,photo_public FROM member_privacy WHERE membership_number=?",
    )
      .bind(member)
      .first<{
        phone_public: number;
        email_public: number;
        photo_public: number;
      }>()) ?? { phone_public: 0, email_public: 0, photo_public: 1 }
  );
}
export async function canReadPrivateProfile(
  env: AppBindings,
  actor: AuthUser,
  target: string,
) {
  if (
    actor.membershipNumber === target ||
    (await isAssemblyLeadership(env.VMS_DB, actor))
  )
    return true;
  const row = await env.VMS_DB.prepare(
    `SELECT 1 allowed FROM projects p LEFT JOIN project_members manager ON manager.project_id=p.id AND manager.membership_number=? WHERE (p.owner=? OR manager.role IN ('owner','manager')) AND (p.owner=? OR EXISTS(SELECT 1 FROM project_members target WHERE target.project_id=p.id AND target.membership_number=?)) LIMIT 1`,
  )
    .bind(actor.membershipNumber, actor.membershipNumber, target, target)
    .first();
  return !!row;
}
export async function applyContactPrivacy<
  T extends {
    email?: string | null;
    phoneNumber?: string | null;
    profilePictureUrl?: string | null;
  },
>(env: AppBindings, actor: AuthUser, target: string, profile: T): Promise<T> {
  if (await canReadPrivateProfile(env, actor, target)) return profile;
  const settings = await privacyFor(env, target);
  return {
    ...profile,
    ...("email" in profile && !settings.email_public ? { email: null } : {}),
    ...("phoneNumber" in profile && !settings.phone_public
      ? { phoneNumber: null }
      : {}),
    ...("profilePictureUrl" in profile && !settings.photo_public
      ? { profilePictureUrl: null }
      : {}),
  };
}
