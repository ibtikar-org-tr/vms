import type { AppBindings } from "../types/bindings";
import { getUserDisplayNamesByMembershipNumbers } from "../repositories/user-info.repository";

export type AuditRecord = {
  id: string;
  actor: string;
  action: string;
  entity_id: string;
  project_id: string | null;
  detail: string;
  created_at: string;
};
type Subject = { id: string; title: string; member: string | null };
type Context = {
  beforeRole?: string | null;
  afterRole?: string;
  outcome?: string;
  entityTitle?: string;
  targetMember?: string | null;
  note?: string;
};
const roles: Record<string, string> = {
  owner: "مالك المشروع",
  manager: "مدير المشروع",
  member: "عضو",
  observer: "مراقب",
};
const states: Record<string, string> = {
  open: "مفتوحة",
  in_progress: "قيد التنفيذ",
  completed: "مكتملة",
  archived: "مؤرشفة",
  accepted: "قبول الطلب",
  rejected: "إعادة أو رفض الطلب",
  approved: "اعتماد الساعات",
  draft: "مسودة",
  published: "منشور",
  closed: "مغلق",
};
const titles: Record<string, string> = {
  'attendance.flag':'إضافة ملاحظة للقائمة السوداء',
  'attendance.flag_clear':'إزالة ملاحظة من القائمة السوداء',
  'form.guest_submit':'إرسال رد من مشارك غير منتسب',
  'attendance.confirm':'تأكيد الحضور وطلب ساعات التطوع',
  'attendance.mark':'تسجيل حضور أو غياب',
  'attendance.request':'إرسال نموذج سبب الغياب',
  'attendance.review':'مراجعة عذر الغياب',
  'attendance.expired':'انتهاء مهلة توضيح الغياب',
  "project.create": "إنشاء مشروع",
  "project.update": "تعديل مشروع",
  "project.delete": "حذف مشروع",
  "event.create": "إنشاء فعالية",
  "event.update": "تعديل فعالية",
  "event.delete": "حذف فعالية",
  "position.create": "إنشاء فرصة تطوّع",
  "position.update": "تعديل فرصة تطوّع",
  "position.delete": "حذف فرصة تطوّع",
  "club.create": "إنشاء نادٍ",
  "club.update": "تعديل نادٍ",
  "club.delete": "حذف نادٍ",
  "task.create": "إنشاء مهمة",
  "task.update": "تعديل مهمة",
  "role.change": "تغيير صلاحية عضو",
  "application.review": "مراجعة طلب تطوّع",
  "application.submit": "تقديم طلب تطوّع",
  "task.review": "مراجعة إنجاز مهمة",
  "task.post": "إنشاء مهمة",
  "task.put": "تعديل مهمة",
  "task.patch": "تعديل مهمة",
  "task.delete": "حذف مهمة",
  "hours.review": "مراجعة ساعات تطوّع",
  "hours.submit": "تقديم ساعات للاعتماد",
  "shift.create": "إنشاء موعد مشاركة سابق",
  "shift.signup": "تسجيل مشاركة سابقة",
  "shift.cancel": "إلغاء مشاركة سابقة",
  "form.create": "إنشاء نموذج",
  "form.update": "تعديل نموذج",
  "form.submit": "إرسال إجابة على نموذج",
  "jobs.run": "تشغيل فحص التذكيرات",
  "security.mfa.enable": "تفعيل المصادقة الثنائية",
  "security.mfa.disable": "إلغاء المصادقة الثنائية",
};
function context(detail: string): Context {
  try {
    const value = JSON.parse(detail);
    if (
      value?.auditVersion === 1 &&
      value.context &&
      typeof value.context === "object"
    )
      return value.context;
  } catch {
    /* Older rows intentionally remain readable. */
  }
  return {};
}
export async function presentAudit(env: AppBindings, rows: AuditRecord[]) {
  const subjects = new Map<string, Subject>(),
    projects = new Map<string, string>();
  async function load(
    ids: string[],
    select: string,
    target: Map<string, Subject>,
  ) {
    const unique = [...new Set(ids)];
    for (let i = 0; i < unique.length; i += 50) {
      const chunk = unique.slice(i, i + 50);
      const found = await env.VMS_DB.prepare(
        `${select} IN (${chunk.map(() => "?").join(",")})`,
      )
        .bind(...chunk)
        .all<Subject>();
      for (const row of found.results) target.set(row.id, row);
    }
  }
  const groups: [string[], string][] = [
    [rows.filter(r=>r.action==='attendance.expired').map(r=>r.entity_id), 'SELECT r.id,s.title,r.membership_number member FROM absence_requests r JOIN ops_shifts s ON s.id=r.shift_id WHERE r.id'],
    [
      rows.filter((r) => r.action.startsWith("task.")).map((r) => r.entity_id),
      "SELECT id,name title,COALESCE(assigned_to,completed_by) member FROM tasks WHERE id",
    ],
    [
      rows
        .filter((r) => r.action === "application.review")
        .map((r) => r.entity_id),
      "SELECT a.id,p.name title,a.membership_number member FROM position_applications a JOIN positions p ON p.id=a.position_id WHERE a.id",
    ],
    [
      rows
        .filter((r) => r.action === "application.submit")
        .map((r) => r.entity_id),
      "SELECT id,name title,NULL member FROM positions WHERE id",
    ],
    [
      rows.filter((r) => r.action === "hours.review").map((r) => r.entity_id),
      "SELECT h.id,s.title,h.membership_number member FROM ops_hours h JOIN ops_shifts s ON s.id=h.shift_id WHERE h.id",
    ],
    [
      rows
        .filter(
          (r) => r.action.startsWith("shift.") || r.action === "hours.submit",
        )
        .map((r) => r.entity_id),
      "SELECT id,title,NULL member FROM ops_shifts WHERE id",
    ],
    [
      rows.filter((r) => r.action.startsWith("form.")).map((r) => r.entity_id),
      "SELECT id,title,NULL member FROM ops_forms WHERE id",
    ],
  ];
  for (const [ids, select] of groups) await load(ids, select, subjects);
  const projectSubjects = new Map<string, Subject>();
  await load(
    rows.map((r) => r.project_id).filter((id): id is string => !!id),
    "SELECT id,name title,NULL member FROM projects WHERE id",
    projectSubjects,
  );
  for (const [id, p] of projectSubjects) projects.set(id, p.title);
  const targets = rows.map((r) => {
    const saved = context(r.detail);
    return (
      saved.targetMember ||
      (r.entity_id.startsWith("/profile") ? r.actor : null) ||
      (r.action === "role.change" || ['attendance.mark','attendance.request','attendance.review','attendance.flag','attendance.flag_clear'].includes(r.action) || r.action.startsWith("security.")
        ? r.entity_id
        : subjects.get(r.entity_id)?.member) ||
      ([
        "shift.signup",
        "shift.cancel",
        "hours.submit",
        "form.submit",
        "application.submit",
      ].includes(r.action)
        ? r.actor
        : null)
    );
  });
  const display = await getUserDisplayNamesByMembershipNumbers(env.MEMBERS_DB, [
    ...rows.map((r) => r.actor),
    ...targets.filter((s): s is string => !!s),
  ]);
  const person = (id: string) => ({
    membershipNumber: id,
    name: id==='system'?'النظام':id==='guest'?'مشارك غير منتسب':display.get(id) || "عضو غير متاح اسمه",
  });
  return rows.map((r, index) => {
    const saved = context(r.detail),
      subject = subjects.get(r.entity_id),
      entityName = saved.entityTitle || subject?.title || null;
    let change: string | null = null,
      note: string | null = null;
    if (r.action === "role.change") {
      const after = roles[saved.afterRole || r.detail] || "صلاحية غير معروفة";
      change = saved.beforeRole
        ? `من ${roles[saved.beforeRole] || "صلاحية سابقة"} إلى ${after}`
        : saved.beforeRole === null
          ? `إضافة العضو بصلاحية ${after}`
          : `الصلاحية المعيّنة: ${after}`;
    } else if (["application.review", "hours.review"].includes(r.action)) {
      const match = r.detail.match(
        /^(accepted|rejected|approved)(?::\s*(.*))?$/s,
      );
      if (match) {
        change =
          r.action === "application.review"
            ? match[1] === "accepted"
              ? "تم قبول المتطوّع"
              : "لم يُقبل طلب التطوّع"
            : match[1] === "approved"
              ? "تم اعتماد الساعات"
              : "أُعيدت الساعات للتصحيح";
        note = match[2] || null;
      } else note = r.detail || null;
    } else if (r.action === "task.review") {
      change = saved.outcome
        ? saved.outcome === "approved"
          ? "تم اعتماد إنجاز المهمة"
          : "أُعيدت المهمة للعمل والتصحيح"
        : "تمت مراجعة إنجاز المهمة";
      note = saved.note || r.detail || null;
    } else if (r.action.startsWith("task."))
      change = states[r.detail] ? `حالة المهمة: ${states[r.detail]}` : null;
    else if (r.action === "form.update")
      change = states[r.detail.replace(/^status:/, "")]
        ? `حالة النموذج: ${states[r.detail.replace(/^status:/, "")]}`
        : null;
    const generic: Record<string, string> = {
      post: "إضافة عنصر",
      put: "تعديل عنصر",
      patch: "تعديل عنصر",
      delete: "حذف عنصر",
    };
    let actionLabel = titles[r.action] || generic[r.action] || "تحديث مسجّل";
    if (!titles[r.action]) {
      const resource = r.entity_id.match(
        /^\/(projects|events|positions|clubs|profile)(?:\/|$)/,
      )?.[1];
      const labels: Record<string, string> = {
        projects: "مشروع",
        events: "فعالية",
        positions: "فرصة تطوّع",
        clubs: "نادٍ",
        profile: "الملف الشخصي",
      };
      if (resource)
        actionLabel =
          resource === "profile"
            ? r.entity_id.includes("picture")
              ? "تحديث صورة الحساب"
              : "تعديل الملف الشخصي"
            : `${r.action === "post" ? "إضافة" : r.action === "delete" ? "حذف" : "تعديل"} ${labels[resource]}`;
    }
    return {
      ...r,
      actorPerson: person(r.actor),
      targetPerson: targets[index] ? person(targets[index]!) : null,
      actionLabel,
      entityName,
      projectName: r.project_id
        ? projects.get(r.project_id) || "مشروع لم يعد متاحاً"
        : null,
      change,
      note,
    };
  });
}
