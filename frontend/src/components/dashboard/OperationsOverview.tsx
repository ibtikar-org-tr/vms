import { formatDate } from "../../utils/date-format";
import { PositionDates, readPositionDates } from "./PositionDates";
import { DateInput } from "../DateInput";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, ArrowUpLeft, Bell, CheckCheck, Clock3 } from "lucide-react";
import { opsGet, type Overview } from "../../api/operations";
import { apiPostJson } from "../../api/client";
import { getStoredUser } from "../../utils/auth";

export function OperationsOverview() {
  const [data, setData] = useState<Overview | null>(null),
    [error, setError] = useState(""),
    [creating, setCreating] = useState<"position" | "event" | null>(null),
    [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    let live = true;
    const load = () => {
      void opsGet<Overview>("/overview")
        .then((d) => {
          if (live) {
            setData(d);
            setError("");
          }
        })
        .catch((e) => {
          if (live) setError(e.message);
        });
    };
    load();
    const refreshVisible = () => { if (document.visibilityState === 'visible') load(); };
    const timer = window.setInterval(refreshVisible, 60000);
    document.addEventListener('visibilitychange', refreshVisible);
    window.addEventListener('operations-updated', refreshVisible);
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
      window.removeEventListener('operations-updated', refreshVisible);
    };
  }, []);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      projectId = String(f.get("project")),
      name = String(f.get("name")),
      description = String(f.get("description"));
    setBusy(true);
    setError("");
    try {
      const user = getStoredUser();
      if (!user) throw new Error("سجّل الدخول مجدداً۔");
      if (creating === "position") {
        await apiPostJson("/positions", {
          projectId,
          name,
          description,
          createdBy: user.membershipNumber,
          seats: Number(f.get("seats")),
          status: "open",
          dates: readPositionDates(f),
        });
        navigate(`/projects/${projectId}/positions`);
      } else {
        const start = String(f.get("start")),
          end = String(f.get("end"));
        if (end && end <= start)
          throw new Error("وقت النهاية يجب أن يكون بعد البداية۔");
        const d = await apiPostJson<{ event: { id: string } }, unknown>(
          "/events",
          {
            projectId,
            name,
            description,
            createdBy: user.membershipNumber,
            status: "draft",
            ...(start ? { startTime: new Date(start).toISOString() } : {}),
            ...(end ? { endTime: new Date(end).toISOString() } : {}),
          },
        );
        navigate(`/event/${d.event.id}/edit`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر الإنشاء۔");
    } finally {
      setBusy(false);
    }
  }
  if (error && !data)
    return (
      <div className="ops-message" role="alert">
        {error}
      </div>
    );
  if (!data)
    return (
      <div className="ops-loading" role="status">
        جارٍ تجهيز مساحة عملك…
      </div>
    );
  const projects = data.projects.filter((p) => p.can_manage);
  return (
    <section className="ops-overview" dir="rtl">
      <div className="ops-heading">
        <div>
          <h2>{projects.length ? "مساحة عملك اليوم" : "مشاركتك في ابتكار"}</h2>
          <p>خطوتك التالية، وكل ما يحتاج انتباهك في مكان واحد۔</p>
        </div>
        <Link to="/operations/requests" className="ops-button">
          فتح مساحة العمل <ArrowUpLeft size={16} />
        </Link>
      </div>
      <div className="ops-action-strip">
        <Link to="/operations/requests">
          <CheckCheck size={18} />
          <strong>
            {data.summary.pending_applications +
              data.summary.pending_hours +
              (data.summary.pending_tasks || 0)}
          </strong>
          <span>طلب بانتظار المراجعة</span>
        </Link>
        <Link to="/operations/notifications">
          <Bell size={18} />
          <strong>{data.summary.unread}</strong>
          <span>تحديث غير مقروء</span>
        </Link>
        <Link to="/profile#volunteer-impact">
          <Clock3 size={18} />
          <strong>{(data.summary.approved_minutes / 60).toFixed(1)}</strong>
          <span>ساعات تطوعك المعتمدة</span>
        </Link>
      </div>
      <div className="ops-actions">
        {projects.length > 0 && (
          <>
            <button
              className="ops-button primary"
              onClick={() =>
                setCreating(creating === "position" ? null : "position")
              }
            >
              <Plus size={16} />
              إضافة فرصة تطوّع
            </button>
            <button
              className="ops-button"
              onClick={() => setCreating(creating === "event" ? null : "event")}
            >
              إنشاء فعالية
            </button>
            <Link className="ops-button" to="/operations/forms/new">
              إنشاء نموذج
            </Link>
          </>
        )}
        <Link className="ops-button" to="/volunteering">
          استكشاف الفرص
        </Link>
        <Link className="ops-button" to="/operations/search">
          البحث الشامل
        </Link>
      </div>
      {creating && (
        <form className="ops-editor" onSubmit={create}>
          <div className="ops-heading">
            <h3>
              {creating === "position" ? "فرصة تطوّع جديدة" : "فعالية جديدة"}
            </h3>
            <button
              type="button"
              className="ops-button"
              onClick={() => setCreating(null)}
            >
              إغلاق
            </button>
          </div>
          <div className="ops-form-grid">
            <label>
              المشروع
              <select name="project" required>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {creating === "position" ? "عنوان فرصة التطوع" : "الاسم"}
              <input name="name" maxLength={160} required />
            </label>
            {creating === "position" ? (
              <label>
                عدد المقاعد
                <input
                  name="seats"
                  type="number"
                  min={1}
                  max={999}
                  defaultValue={5}
                  required
                />
              </label>
            ) : (
              <>
                <label>
                  البداية
                  <DateInput name="start" type="datetime-local" required />
                </label>
                <label>
                  النهاية
                  <DateInput name="end" type="datetime-local" required />
                </label>
              </>
            )}
            <label className="wide">
              التفاصيل
              <textarea name="description" rows={3} />
            </label>
            {creating === "position" && <PositionDates />}
          </div>
          <p className="ops-muted">
            {creating === "event"
              ? "تُحفظ الفعالية كمسودة وتنتقل لتفاصيلها لإضافة الصورة والتذاكر ثم نشرها۔"
              : "ستظهر الفرصة المفتوحة للأعضاء بعد حفظها۔"}
          </p>
          <button className="ops-button primary" disabled={busy}>
            {busy ? "جارٍ الحفظ…" : "حفظ ومتابعة"}
          </button>
        </form>
      )}
      {error && (
        <p className="ops-message error" role="alert">
          {error}
        </p>
      )}
      {data.tasks.length > 0 && (
        <div className="ops-next">
          <h3>مهامك القادمة</h3>
          {data.tasks.slice(0, 3).map((t) => (
            <Link key={t.id} to={`/projects/${t.project_id}`}>
              <span>{t.name}</span>
              <small>
                {t.due_date ? formatDate(t.due_date) : "دون موعد محدد"}
              </small>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
