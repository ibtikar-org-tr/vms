import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
  getUserProfileByMembershipNumber,
  prepareUserInfoUpdate,
} from "../repositories/user-info.repository";
import {
  hydrateProfileSkills,
  prepareProfileSkillsFromText,
} from "../services/member-skills-profile.service";
import { sendEmailVerificationEmail } from "../services/signup-email.service";
import { createEmailVerificationLink } from "../services/signup-link.service";
import type { AppEnv } from "../types/hono";
import { getActorMembershipNumber } from "../utils/actor";

const profileParamsSchema = z.object({
  membershipNumber: z.string().trim().min(1),
});

const nullableStringField = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.string().nullable().optional(),
);

const updateProfileSchema = z.object({
  enName: nullableStringField,
  arName: nullableStringField,
  phoneNumber: nullableStringField,
  sex: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? null : value,
    z.enum(["male", "female"]).nullable().optional(),
  ),
  dateOfBirth: nullableStringField,
  country: nullableStringField,
  region: nullableStringField,
  city: nullableStringField,
  address: nullableStringField,
  educationLevel: nullableStringField,
  school: nullableStringField,
  graduationYear: z.number().int().nullable().optional(),
  fieldOfStudy: nullableStringField,
  bloodType: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? null : value,
    z
      .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
      .nullable()
      .optional(),
  ),
  socialMediaLinks: nullableStringField,
  biography: nullableStringField,
  interests: nullableStringField,
  skills: nullableStringField,
  languages: nullableStringField,
});

export const profileRoute = new Hono<AppEnv>();

profileRoute.get(
  "/profile/:membershipNumber",
  zValidator("param", profileParamsSchema),
  async (c) => {
    try {
      const { membershipNumber } = c.req.valid("param");
      const actorMembershipNumber = getActorMembershipNumber(c);

      if (membershipNumber !== actorMembershipNumber) {
        return c.json({ error: "Forbidden" }, 403);
      }

      const profile = await getUserProfileByMembershipNumber(
        c.env.MEMBERS_DB,
        membershipNumber,
      );

      if (!profile) {
        return c.json({ error: "Profile not found." }, 404);
      }

      const skillFields = await hydrateProfileSkills(
        c.env.MEMBERS_DB,
        c.env.VMS_DB,
        membershipNumber,
      );

      return c.json({ profile: { ...profile, ...skillFields } });
    } catch (error) {
      console.error("Failed to fetch profile", error);
      return c.json({ error: "Could not fetch profile." }, 500);
    }
  },
);

profileRoute.post(
  "/profile/:membershipNumber/resend-email-verification",
  zValidator("param", profileParamsSchema),
  async (c) => {
    try {
      const { membershipNumber } = c.req.valid("param");
      const actorMembershipNumber = getActorMembershipNumber(c);

      if (membershipNumber !== actorMembershipNumber) {
        return c.json({ error: "Forbidden" }, 403);
      }

      const profile = await getUserProfileByMembershipNumber(
        c.env.MEMBERS_DB,
        membershipNumber,
      );
      if (!profile) {
        return c.json({ error: "Profile not found." }, 404);
      }

      if (profile.emailVerified) {
        return c.json({ error: "البريد الإلكتروني مؤكد مسبقاً." }, 400);
      }

      const verificationUrl = await createEmailVerificationLink(
        c.env,
        membershipNumber,
        profile.email,
      );
      await sendEmailVerificationEmail(c.env, profile.email, verificationUrl);

      return c.json({ message: "أرسلنا رابط تأكيد جديد إلى بريدك." });
    } catch (error) {
      console.error("Failed to resend email verification", error);
      return c.json({ error: "تعذّر إرسال رابط التأكيد. حاول مرة أخرى." }, 500);
    }
  },
);

profileRoute.put(
  "/profile/:membershipNumber",
  zValidator("param", profileParamsSchema),
  zValidator("json", updateProfileSchema),
  async (c) => {
    try {
      const { membershipNumber } = c.req.valid("param");
      const actorMembershipNumber = getActorMembershipNumber(c);

      if (membershipNumber !== actorMembershipNumber) {
        return c.json({ error: "Forbidden" }, 403);
      }

      const payload = c.req.valid("json");
      const { skills, interests, ...userInfoPayload } = payload;

      const infoUpdate = prepareUserInfoUpdate(
        c.env.MEMBERS_DB,
        membershipNumber,
        userInfoPayload,
      );
      const tagUpdates = await prepareProfileSkillsFromText(
        c.env.MEMBERS_DB,
        c.env.VMS_DB,
        membershipNumber,
        skills,
        interests,
      );
      const statements = [...(infoUpdate ? [infoUpdate] : []), ...tagUpdates];
      if (statements.length) await c.env.MEMBERS_DB.batch(statements);

      const profile = await getUserProfileByMembershipNumber(
        c.env.MEMBERS_DB,
        membershipNumber,
      );

      if (!profile) {
        return c.json({ error: "Profile not found." }, 404);
      }

      const skillFields = await hydrateProfileSkills(
        c.env.MEMBERS_DB,
        c.env.VMS_DB,
        membershipNumber,
      );

      return c.json({ profile: { ...profile, ...skillFields } });
    } catch (error) {
      console.error("Failed to update profile", error);
      const messages: string[] = [];
      let detail: unknown = error;
      for (let depth = 0; depth < 6 && detail instanceof Error; depth++) {
        messages.push(detail.message);
        detail = detail.cause;
      }
      const message = messages.join(" ");

      if (
        message.includes("UNIQUE constraint failed: user_info.phone_number")
      ) {
        return c.json(
          {
            error:
              "رقم الهاتف مستخدم في حساب آخر. تحقّق من الرقم أو اتركه فارغاً.",
          },
          409,
        );
      }

      if (message.includes("CHECK constraint failed")) {
        return c.json(
          {
            error:
              "توجد قيمة غير صالحة في بيانات الملف. راجع الحقول ثم أعد الحفظ.",
          },
          400,
        );
      }

      return c.json(
        { error: "تعذّر حفظ الملف الشخصي. لم تُحفظ التغييرات؛ أعد المحاولة." },
        500,
      );
    }
  },
);
