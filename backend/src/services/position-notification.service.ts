import type { AppBindings } from "../types/bindings";
import {
  buildMemberContactFallbackLines,
  buildMemberTelegramDmLink,
  memberHasTelegramWithoutUsername,
  type TelegramMemberContact,
} from "../utils/telegram-links";
import { sendBackendTelegramNotification } from "./telegram-notification.service";
import { notify } from "./operations.service";
import { getProjectAccess } from "../utils/project-access";

interface PositionNotificationContext {
  frontendBaseUrl?: string;
  projectId: string;
  projectName: string | null;
  positionId: string;
  positionName: string;
}

interface PositionApplicationSubmittedNotification
  extends PositionNotificationContext {
  applicationId: string;
  applicantMembershipNumber: string;
  applicantDisplayName: string;
  ownerMembershipNumber: string;
}

interface PositionApplicationReviewedNotification
  extends PositionNotificationContext {
  applicationId: string;
  note?: string;
  applicantMembershipNumber: string;
  decision: "accepted" | "rejected";
}

interface PositionApplicationAcceptedManagerNotification
  extends PositionNotificationContext {
  managerMembershipNumber: string;
  applicantMembershipNumber: string;
  applicantDisplayName: string;
  applicantContact: TelegramMemberContact;
  groupInviteSent: boolean;
}

function trimLabel(value: string | null | undefined) {
  return value?.trim() || "غير محدد";
}

function buildOpenPositionsLink(frontendBaseUrl: string | undefined) {
  const baseUrl = frontendBaseUrl?.trim().replace(/\/+$/, "");
  return baseUrl ? `${baseUrl}/volunteering` : null;
}

function buildProjectPositionsLink(
  frontendBaseUrl: string | undefined,
  projectId: string,
) {
  const baseUrl = frontendBaseUrl?.trim().replace(/\/+$/, "");
  return baseUrl
    ? `${baseUrl}/projects/${encodeURIComponent(projectId)}/positions`
    : null;
}

export async function notifyPositionApplicationSubmitted(
  env: AppBindings,
  context: PositionApplicationSubmittedNotification,
) {
  const projectLabel = trimLabel(context.projectName);
  // One responsible recipient: the creator while they manage this project,
  // otherwise the current project owner. Never broadcast to all managers/admins.
  const access = await getProjectAccess(
    env.VMS_DB,
    context.projectId,
    context.ownerMembershipNumber,
  );
  const recipient = access.canManage
    ? context.ownerMembershipNumber
    : access.project?.owner;
  if (!recipient) return;
  await notify(
    env,
    recipient,
    "طلب تطوّع جديد",
    `فرصة التطوع: ${context.positionName}\nالاسم: ${context.applicantDisplayName}\nالمشروع: ${projectLabel}`,
    `/positions/${encodeURIComponent(context.positionId)}/edit`,
    `application-submit:${context.applicationId}`,
  );

  const ownerResult = await sendBackendTelegramNotification(env, {
    target: recipient,
    message: [
      "💚 طلب تطوع جديد",
      `فرصة التطوع: ${context.positionName}`,
      `المشروع: ${projectLabel}`,
      `الاسم: ${context.applicantDisplayName}`,
      "راجع الطلب من صفحة الفرص التطوعية.",
    ].join("\n"),
    ...(buildProjectPositionsLink(context.frontendBaseUrl, context.projectId)
      ? {
          boxes: [
            {
              text: "فتح الفرص التطوعية",
              link: buildProjectPositionsLink(
                context.frontendBaseUrl,
                context.projectId,
              )!,
            },
          ],
        }
      : {}),
  });

  if (!ownerResult.success) {
    console.warn(
      "Failed to notify position owner about new application:",
      ownerResult,
    );
  }

  if (context.applicantMembershipNumber === recipient) {
    return;
  }

  const applicantResult = await sendBackendTelegramNotification(env, {
    target: context.applicantMembershipNumber,
    message: [
      "✅ تم استلام طلب التطوع",
      `فرصة التطوع: ${context.positionName}`,
      `المشروع: ${projectLabel}`,
      "سيتم إشعارك عند مراجعة الطلب.",
    ].join("\n"),
    ...(buildOpenPositionsLink(context.frontendBaseUrl)
      ? {
          boxes: [
            {
              text: "استعراض الفرص المفتوحة",
              link: buildOpenPositionsLink(context.frontendBaseUrl)!,
            },
          ],
        }
      : {}),
  });

  if (!applicantResult.success) {
    console.warn(
      "Failed to notify applicant about submitted application:",
      applicantResult,
    );
  }
}

export async function notifyPositionApplicationReviewed(
  env: AppBindings,
  context: PositionApplicationReviewedNotification,
) {
  const projectLabel = trimLabel(context.projectName);
  await notify(env, context.applicantMembershipNumber,
    context.decision === 'accepted' ? 'تم قبول طلبك' : 'تم رفض طلبك',
    `فرصة التطوع: ${context.positionName}\nالمشروع: ${projectLabel}${context.note ? `\nرسالة الإدارة: ${context.note}` : ''}`,
    '/operations/requests', `application-decision:${context.applicationId}`);
  const message = [
    context.decision === "accepted" ? "✅ تم قبول طلبك" : "❌ تم رفض طلبك",
    `فرصة التطوع: ${context.positionName}`,
    `المشروع: ${projectLabel}`,
    context.decision === "accepted"
      ? "تمت إضافة عضويتك إلى المشروع."
      : "يمكنك التقديم على فرص أخرى مفتوحة لاحقاً.",
    ...(context.note ? [context.note] : []),
  ].join("\n");

  const result = await sendBackendTelegramNotification(env, {
    target: context.applicantMembershipNumber,
    message,
    ...(buildOpenPositionsLink(context.frontendBaseUrl)
      ? {
          boxes: [
            {
              text: "الفرص التطوعية المفتوحة",
              link: buildOpenPositionsLink(context.frontendBaseUrl)!,
            },
          ],
        }
      : {}),
  });

  if (!result.success) {
    console.warn("Failed to notify applicant about position review:", result);
  }
}

export async function notifyManagerAboutAcceptedApplicant(
  env: AppBindings,
  context: PositionApplicationAcceptedManagerNotification,
) {
  const projectLabel = trimLabel(context.projectName);
  const applicantLabel = context.applicantDisplayName;
  const dmLink = buildMemberTelegramDmLink(context.applicantContact);
  const contactFallback = buildMemberContactFallbackLines(
    context.applicantContact,
  );

  const messageLines = [
    "✅ تم قبول طلب تطوع",
    `الاسم: ${applicantLabel}`,
    `فرصة التطوع: ${context.positionName}`,
    `المشروع: ${projectLabel}`,
    context.groupInviteSent
      ? "تمت إضافة العضو للمشروع وإرسال دعوة مجموعة التلغرام إليه."
      : "تمت إضافة العضو للمشروع.",
  ];

  if (!dmLink) {
    if (memberHasTelegramWithoutUsername(context.applicantContact)) {
      messageLines.push(
        "",
        "العضو مرتبط بتيليجرام لكن لا يوجد اسم مستخدم — لا يمكن إرسال زر مراسلة مباشرة.",
      );
    }

    if (contactFallback.length > 0) {
      messageLines.push("", "بيانات التواصل:", ...contactFallback);
    } else if (!memberHasTelegramWithoutUsername(context.applicantContact)) {
      messageLines.push("", "لا يوجد حساب تيليجرام مرتبط بهذا العضو.");
    }
  }

  const projectPositionsLink = buildProjectPositionsLink(
    context.frontendBaseUrl,
    context.projectId,
  );
  const boxes: Array<{ text: string; link: string }> = [];

  if (dmLink) {
    boxes.push({
      text: "مراسلة العضو على تيليجرام 👤",
      link: dmLink,
    });
  }

  if (projectPositionsLink) {
    boxes.push({
      text: "فتح الفرص التطوعية",
      link: projectPositionsLink,
    });
  }

  const result = await sendBackendTelegramNotification(env, {
    target: context.managerMembershipNumber,
    message: messageLines.join("\n"),
    ...(boxes.length > 0 ? { boxes } : {}),
  });

  if (!result.success) {
    console.warn("Failed to notify manager about accepted applicant:", result);
  }
}
