import { useCallback, useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Inbox,
  MessageSquareText,
  Bell,
  CalendarDays,
  Clock3,
  FileText,
  Search,
  ChartColumn,
  ShieldCheck,
} from "lucide-react";
import { opsGet, opsSend, type Overview } from "../../../api/operations";

export function useResource<T>(path: string) {
  const [state, setState] = useState<{ path: string; data: T | null; error: string; updatedAt: string | null }>({ path, data: null, error: '', updatedAt: null });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    let active = true, inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const data = await opsGet<T>(path);
        if (active) setState({ path, data, error: '', updatedAt: new Date().toISOString() });
      } catch (e) {
        if (active) setState(previous => ({ path, data: previous.path === path ? previous.data : null, updatedAt: previous.path === path ? previous.updatedAt : null, error: e instanceof Error ? e.message : 'تعذّر تحديث البيانات.' }));
      } finally { inFlight = false; }
    };
    const visibleLoad = () => { if (document.visibilityState === 'visible') void load(); };
    void load();
    window.addEventListener('operations-updated', visibleLoad);
    window.addEventListener('focus', visibleLoad);
    document.addEventListener('visibilitychange', visibleLoad);
    const timer = window.setInterval(visibleLoad, 60000);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('operations-updated', visibleLoad); window.removeEventListener('focus', visibleLoad); document.removeEventListener('visibilitychange', visibleLoad); };
  }, [path, version]);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : '', loading: !current || (!state.data && !state.error), reload, updatedAt: current ? state.updatedAt : null };
}
export function useMutation(reload?: () => void) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  async function run(
    task: () => Promise<unknown>,
    success = "تم حفظ التغييرات۔",
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
      setMessage(success);
      window.dispatchEvent(new Event("operations-updated"));
      reload?.();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر إتمام العملية۔");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, message, error, run };
}
export function Feedback({
  error,
  message,
}: {
  error?: string;
  message?: string;
}) {
  return (
    <>
      {error && (
        <p className="ops-message error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="ops-message" role="status">
          {message}
        </p>
      )}
    </>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="ops-empty">{children}</div>;
}
export function Loading() {
  return (
    <p className="ops-loading" role="status">
      جارٍ تحميل البيانات…
    </p>
  );
}
import { formatDateTime as date } from "../../../utils/date-format";
export { date };
const statuses: Record<string, string> = {
  pending: "بانتظار المراجعة",
  accepted: "مقبول",
  rejected: "غير معتمد",
  approved: "معتمد",
  confirmed: "مقعد مؤكد",
  waitlisted: "قائمة الانتظار",
  cancelled: "ملغي",
  draft: "مسودة",
  published: "منشور",
  closed: "مغلق",
  sent: "تم الإرسال",
  blocked: "بانتظار ربط الخدمة",
  failed: "فشل الإرسال",
  sending: "جارٍ الإرسال",
  manager: "مدير",
  member: "عضو",
  observer: "مراقب",
  owner: "مالك",
  open: "مفتوح",
  in_progress: "قيد التنفيذ",
  completed: "مكتمل",
};
export function Status({ value, label }: { value: string; label?: string }) {
  return (
    <span
      className={`ops-status ${["approved", "accepted", "confirmed", "sent", "published"].includes(value) ? "positive" : ["rejected", "failed", "cancelled"].includes(value) ? "negative" : ""}`}
    >
      {label || statuses[value] || value}
    </span>
  );
}
export function Review({
  endpoint,
  reload,
  acceptLabel = "اعتماد",
  rejectLabel = "إعادة للتصحيح",
  application = false,
  task = false,
}: {
  endpoint: string;
  reload: () => void;
  acceptLabel?: string;
  rejectLabel?: string;
  application?: boolean;
  task?: boolean;
}) {
  const [open, setOpen] = useState(false),
    m = useMutation(reload);
  return (
    <>
      <button className="ops-button" onClick={() => setOpen(!open)}>
        {open ? "إغلاق المراجعة" : "مراجعة"}
      </button>
      {open && (
        <form
          className="ops-review"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              accept = f.get("decision") === "yes",
              note = String(f.get("note"));
            const ok = await m.run(() =>
              opsSend(
                endpoint,
                task
                  ? { approved: accept, note }
                  : {
                      status: application
                        ? accept
                          ? "accepted"
                          : "rejected"
                        : accept
                          ? "approved"
                          : "rejected",
                      note,
                      ...(application ? { adminNote: String(f.get('adminNote') || '') } : {}),
                    },
              ),
            );
            if (ok) setOpen(false);
          }}
        >
          <label>
            القرار
            <select name="decision">
              <option value="yes">{acceptLabel}</option>
              <option value="no">{rejectLabel}</option>
            </select>
          </label>
          <label>
            ملاحظة لصاحب الطلب — اختيارية
            <textarea name="note" maxLength={1000} rows={2} />
          </label>
            {application && <label>رسالة للإدارة — اختيارية<textarea name="adminNote" maxLength={1000} rows={2} placeholder="تظهر لمسؤولي المشاريع فقط، ولا تظهر للمتطوع" /></label>}
          <button className="ops-button primary" disabled={m.busy}>
            تأكيد القرار
          </button>
          <Feedback {...m} />
        </form>
      )}
    </>
  );
}
const tabs = [
  ["requests", "الطلبات", Inbox],
  ["notifications", "الإشعارات", Bell],
  ["attendance", "الحضور والأعذار", CalendarDays],
  ["feedback", "الشكاوى", MessageSquareText],
  ["hours", "الساعات", Clock3],
  ["forms", "النماذج", FileText],
  ["search", "البحث", Search],
  ["reports", "التقارير", ChartColumn],
  ["admin", "الإدارة", ShieldCheck],
] as const;
export function OperationsShell({
  children,
  title,
  description,
}: {
  children: ReactNode;
  title: string;
  description: string;
}) {
  const location = useLocation(), navigate = useNavigate();
  const { data, updatedAt } = useResource<Overview>("/overview"),
    manage = data?.projects.some((p) => p.can_manage);
  return (
    <main className="ops-workspace" dir="rtl">
      <header className="ops-page-header">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <span className="ops-workspace-mark">مساحة العمل</span>
      </header>
      <nav className="ops-tabs" aria-label="أقسام مساحة العمل">
        {tabs
          .filter(([id]) => !["reports", "admin"].includes(id) || manage)
          .map(([id, label, Icon]) => (
            <NavLink
              key={id}
              to={`/operations/${id}`}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              <Icon size={17} />
              {label}
            </NavLink>
          ))}
      </nav>
      <label className="ops-mobile-navigation">الانتقال إلى قسم
        <select value={location.pathname.split('/')[2] || 'requests'} onChange={e => navigate(`/operations/${e.target.value}`)}>
          {tabs.filter(([id]) => !['reports','admin'].includes(id) || manage).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <div className="ops-content">
        {updatedAt && <p className="ops-last-updated">آخر تحديث: <bdi dir="ltr">{date(updatedAt)}</bdi> · تُحدّث البيانات تلقائياً.</p>}
        {children}
      </div>
    </main>
  );
}
