import { Navigate, useParams } from "react-router-dom";
import { Attendance } from "./operations/Attendance";
import { MemberFeedback } from "./operations/MemberFeedback";
import { OperationsShell } from "./operations/shared";
import { Requests, Notifications } from "./operations/RequestsAndNotifications";
import { HoursPage } from "./operations/Hours";
import { FormsList, FormEditor, FormDetails } from "./operations/Forms";
import { SearchPage, Reports, Admin } from "./operations/SearchReportsAdmin";
import { Certificate } from "./operations/Certificate";
import { getStoredUser } from "../../utils/auth";
export function DashboardOperationsPage() {
  const { section = "requests", formId, action } = useParams();
  const map: Record<string, [string, string]> = {
    attendance: [
      "الحضور والأعذار",
      "تسجيل الحضور ومتابعة الأعذار بخطوات واضحة.",
    ],
    feedback: ["الشكاوى", "اقتراحاتك وملاحظاتك تصل للإدارة بخصوصية."],
    requests: [
      "الطلبات والموافقات",
      "راجع ما يحتاج قرارك، وتابع الطلبات التي قدّمتها۔",
    ],
    notifications: ["مركز الإشعارات", "تحديثات واضحة وخطوة تالية مباشرة۔"],
    hours: [
      "سجل الساعات التطوّعية",
      "مساهمتك موثّقة، من المشاركة إلى الاعتماد۔",
    ],
    forms: ["النماذج", "اجمع المعلومات المطلوبة بخطوات بسيطة۔"],
    search: ["البحث الشامل", "وصول سريع لما تحتاجه عبر أقسام ابتكار۔"],
    reports: ["الأثر والتقارير", "افهم نتائج العمل ضمن نطاق صلاحياتك۔"],
    admin: [
      "الإدارة والتشغيل",
      "صلاحيات واضحة وسجل للتغييرات ومتابعة للإرسال۔",
    ],
  };
  if (section === "shifts")
    return <Navigate to="/operations/requests" replace />;
  const [title, description] = map[section] || map.requests;
  if (section === "certificate" && formId)
    return getStoredUser() ? (
      <OperationsShell
        title="شهادة المشاركة"
        description="سجل الساعات المعتمدة والتحقّق من المشاركة۔"
      >
        <Certificate token={formId} />
      </OperationsShell>
    ) : (
      <main className="ops-workspace ops-content" dir="rtl">
        <Certificate token={formId} />
      </main>
    );
  return (
    <OperationsShell title={title} description={description}>
      {section === "feedback" ? (
        <MemberFeedback />
      ) : section === "attendance" ? (
        <Attendance />
      ) : section === "notifications" ? (
        <Notifications />
      ) : section === "hours" ? (
        <HoursPage />
      ) : section === "forms" ? (
        formId === "new" ? (
          <FormEditor key="new" />
        ) : formId && action === "edit" ? (
          <FormEditor key={formId} formId={formId} />
        ) : formId ? (
          <FormDetails id={formId} />
        ) : (
          <FormsList />
        )
      ) : section === "search" ? (
        <SearchPage />
      ) : section === "reports" ? (
        <Reports />
      ) : section === "admin" ? (
        <Admin />
      ) : (
        <Requests />
      )}
    </OperationsShell>
  );
}
