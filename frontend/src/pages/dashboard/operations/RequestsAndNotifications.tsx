import { ApplicantAdminNotes } from './ApplicantAdminNotes';
import { VolunteerWarnings } from "./VolunteerWarnings";
import { useState } from "react";
import { ApplicationDecision } from "./ApplicationDecision";
import { Link, useSearchParams } from "react-router-dom";
import { getStoredUser } from "../../../utils/auth";
import { selfCancelPositionApplication } from "../../../api/vms";
import {
  opsSend,
  type Application,
  type AuditRow,
  type Notification,
  type Preferences,
} from "../../../api/operations";
import {
  useResource,
  useMutation,
  Feedback,
  Empty,
  Loading,
  Status,
  Review,
  date,
} from "./shared";

export function Requests() {
  const [filter, setFilter] = useState("pending"),
    [offset, setOffset] = useState(0);
  const r = useResource<{
      applications: Application[];
      tasks: {
        id: string;
        name: string;
        project_id: string;
        membership_number: string;
        display_name: string;
        minutes: number | null;
        completion_note: string | null;
      }[];
      history: AuditRow[];
      pagination: { offset: number; limit: number; total: number };
    }>(`/requests?status=${filter}&offset=${offset}`),
    [q, setQ] = useState("");
  const cancellation = useMutation(r.reload);
  if (r.loading && !r.data) return <Loading />;
  const rows =
    r.data?.applications.filter(
      (a) =>
        (filter === "all" || a.status === filter) &&
        `${a.title} ${a.display_name} ${a.project_name}`.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()),
    ) || [];
  const taskRows = r.data?.tasks.filter(t => `${t.name} ${t.display_name}`.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())) || [];
  return (
    <>
      <Feedback
        error={r.error || cancellation.error}
        message={cancellation.message}
      />
      <div className="ops-toolbar">
        <label>
          البحث
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث في طلبات ومهام الصفحة الحالية"
          />
        </label>
        <label>
          الحالة
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setOffset(0);
            }}
          >
            <option value="pending">بانتظار المراجعة</option>
            <option value="accepted">مقبول</option>
            <option value="rejected">مرفوض</option>
            <option value="all">كل الطلبات</option>
          </select>
        </label>
        <Link className="ops-button" to="/operations/hours">
          مراجعة الساعات
        </Link>
      </div>
      {!!taskRows.length && (
        <>
          <h2 id="task-reviews" className="ops-section-title">
            إنجازات المهام بانتظار المراجعة <span>{taskRows.length}</span>
          </h2>
          <div className="ops-card-grid">
            {taskRows.map((t) => (
              <article className="ops-list-row" key={t.id} tabIndex={0}>
                <div className="ops-row-title">
                  <h3>المهمة: {t.name}</h3>
                  <Status value="pending" />
                </div>
                <div className="ops-row-main">
                  <p>
                    {t.display_name} · رقم العضوية {t.membership_number}
                  </p>
                  <p>
                    {t.minutes
                      ? `الوقت المسجّل: ${t.minutes / 60} ساعة`
                      : "إنجاز قديم دون وقت مسجّل"}
                  </p>
                  {t.completion_note && (
                    <details><summary>ملاحظة الإنجاز</summary><p className="ops-prose">{t.completion_note}</p></details>
                  )}
                </div>
                <Review
                  endpoint={`/tasks/${t.id}/review`}
                  reload={r.reload}
                  task
                />
              </article>
            ))}
          </div>
        </>
      )}
      <h2 className="ops-section-title">
        طلبات التطوّع <span>{rows.length}</span>
      </h2>
      {!!r.data && r.data.pagination.total > 50 && (
        <div className="ops-toolbar">
          <p>إجمالي الطلبات بهذه الحالة: {r.data.pagination.total}</p>
          <button
            className="ops-button"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            السابق
          </button>
          <button
            className="ops-button"
            disabled={offset + 50 >= r.data.pagination.total}
            onClick={() => setOffset(offset + 50)}
          >
            التالي
          </button>
        </div>
      )}
      {!rows.length ? (
        <Empty>
          لا توجد طلبات تطابق التصفية الحالية۔ عند تقديمك أو وصول طلب جديد سيظهر
          هنا۔
        </Empty>
      ) : (
        <div className="ops-card-grid">
          {rows.map((a) => (
            <article key={a.id} className="ops-list-row" tabIndex={0}>
              <div className="ops-row-main">
                <div className="ops-row-title">
                  <h3>فرصة التطوع: {a.title}</h3>
                </div>
                <div className="ops-row-title">
                  <strong>الاسم: {a.display_name}</strong>
                  <Status
                    value={a.status}
                    label={a.status === "rejected" ? "مرفوض" : undefined}
                  />
                </div>
                <p>المشروع: {a.project_name}</p>
                <small>{date(a.created_at)}</small>
                {!!a.can_manage &&
                  a.status === "pending" &&
                  a.membership_number === getStoredUser()?.membershipNumber && (
                    <p className="ops-muted">
                      هذا طلبك الشخصي؛ يراجعه مسؤول آخر عن المشروع.
                    </p>
                  )}
                <VolunteerWarnings warnings={a.absence_warnings} />
                {!!a.can_manage && a.membership_number !== getStoredUser()?.membershipNumber && <ApplicantAdminNotes applicationId={a.id} />}
                {(a.review_note || a.status === "rejected") && (
                  <details className="ops-review-note"><summary>تفاصيل القرار</summary><p>
                    {a.status === "rejected" ? "رسالة الإدارة:" : "قرار المراجعة:"}{" "}
                    {a.review_note
                      ?.replace(/^(accepted|rejected)(?::\s*|$)/, "")
                      .trim() || "لا توجد رسالة إضافية."}
                  </p></details>
                )}
                {a.motivation_letter && (
                  <details>
                    <summary>رسالة المتقدّم</summary>
                    <p className="ops-prose">{a.motivation_letter}</p>
                  </details>
                )}
              </div>
              <div className="ops-card-actions">
                {a.status === "pending" &&
                  a.membership_number === getStoredUser()?.membershipNumber && (
                    <button
                      type="button"
                      className="ops-button"
                      disabled={cancellation.busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            "هل تريد إلغاء طلب التطوّع هذا؟ يمكنك التقديم من جديد لاحقاً إذا بقيت الفرصة متاحة.",
                          )
                        )
                          void cancellation.run(
                            () => selfCancelPositionApplication(a.id),
                            "تم إلغاء طلب التطوّع.",
                          );
                      }}
                    >
                      إلغاء طلبي
                    </button>
                  )}
                {!!a.can_manage &&
                  a.status === "pending" &&
                  a.membership_number !== getStoredUser()?.membershipNumber && (
                    <ApplicationDecision
                      id={a.id}
                      reload={() => {
                        setFilter("all");
                        r.reload();
                      }}
                    />
                  )}
                <Link
                  to={`/projects/${a.project_id}/positions`}
                  className="ops-text-link"
                >
                  تفاصيل الفرصة
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
      {!!r.data?.history.length && (
        <details className="ops-history">
          <summary>سجل القرارات</summary>
          {r.data.history.map((h) => (
            <div className="ops-history-row" key={h.id}>
              <span>{h.detail}</span>
              <small>
                بواسطة {h.actor_name || "الاسم غير متاح"} · {date(h.created_at)}
              </small>
            </div>
          ))}
        </details>
      )}
    </>
  );
}
export function Notifications() {
  const [params] = useSearchParams();
  const announcement = params.get("announcement");
  const r = useResource<{
      notifications: Notification[];
      preferences: Preferences;
    }>("/notifications"),
    m = useMutation(r.reload),
    [editing, setEditing] = useState(false);
  if (r.loading && !r.data) return <Loading />;
  return (
    <>
      <Feedback error={r.error || m.error} message={m.message} />
      {announcement && (
        <AnnouncementMessage key={announcement} id={announcement} />
      )}
      <div className="ops-toolbar">
        <div>
          <p>تحديثات طلباتك ومهامك ومشاركاتك، مع رابط مباشر للمتابعة۔</p>
          <p className="ops-muted">
            تُحذف الإشعارات نهائياً بعد مرور أسبوعين على إنشائها، سواء قُرئت أم
            لا.
          </p>
        </div>
        <button
          className="ops-button"
          disabled={m.busy}
          onClick={() => m.run(() => opsSend("/notifications/read"))}
        >
          تحديد الكل كمقروء
        </button>
        <button className="ops-button" onClick={() => setEditing(!editing)}>
          تفضيلات الإشعارات
        </button>
      </div>
      {editing && r.data && (
        <form
          className="ops-editor"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await m.run(() =>
              opsSend(
                "/preferences",
                Object.fromEntries(
                  ["in_app", "telegram", "email", "reminders"].map((k) => [
                    k,
                    f.has(k),
                  ]),
                ),
              ),
            );
          }}
        >
          <h2>كيف تفضّل تلقي التحديثات؟</h2>
          {(
            [
              ["in_app", "داخل المنصة"],
              ["telegram", "تلغرام"],
              ["email", "البريد الإلكتروني"],
              ["reminders", "تذكيرات المواعيد"],
            ] as const
          ).map(([k, label]) => (
            <label className="ops-check-row" key={k}>
              <input
                type="checkbox"
                name={k}
                defaultChecked={!!r.data?.preferences[k]}
              />
              {label}
            </label>
          ))}
          <p className="ops-muted">
            تُحفظ تفضيلاتك۔ الإرسال الخارجي يحتاج إعداد خدمة البريد أو تلغرام؛
            بالبيئة المحلية يبقى محفوظاً كإرسال محظور۔
          </p>
          <button className="ops-button primary" disabled={m.busy}>
            حفظ التفضيلات
          </button>
        </form>
      )}
      {!r.data?.notifications.length ? (
        <Empty>
          كل شيء هادئ حالياً۔ ستظهر هنا القرارات والتذكيرات الجديدة۔
        </Empty>
      ) : (
        <div className="ops-card-grid">
          {r.data.notifications.map((n) => (
            <article
              key={n.id}
              tabIndex={0}
              className={`ops-list-row ${n.read_at ? "" : "unread"}`}
            >
              <div className="ops-row-main">
                <h3>{n.title}</h3>
                {!n.application && <p className="ops-prose">{n.body}</p>}
                {n.application && (
                  <p>فرصة التطوع: {n.application.position_name}</p>
                )}
                <small>{date(n.created_at)}</small>
                <VolunteerWarnings warnings={n.application?.absence_warnings} />
                {n.application?.can_review && <ApplicantAdminNotes applicationId={n.application.id} />}
                {n.application && (
                  <>
                    <div className="ops-row-title">
                      <strong>الاسم: {n.application.applicant_name}</strong>
                      <Status
                        value={n.application.status}
                        label={
                          n.application.status === "rejected"
                            ? "مرفوض"
                            : undefined
                        }
                      />
                    </div>
                    <p>المشروع: {n.application.project_name}</p>
                    {n.application.status === "rejected" && (
                      <p className="ops-review-note">
                        رسالة الإدارة:{" "}
                        {n.application.review_note
                          ?.replace(/^(accepted|rejected)(?::\s*|$)/, "")
                          .trim() || "لا توجد رسالة إضافية."}
                      </p>
                    )}
                  </>
                )}
              </div>
              <div className="ops-card-actions">
                <Link
                  className="ops-button"
                  to={n.application?.details_href || n.href}
                  onClick={() => {
                    void opsSend("/notifications/read", { id: n.id });
                  }}
                >
                  {n.application
                    ? "تفاصيل الفرصة"
                    : n.href.startsWith("/operations/attendance?shift=")
                      ? "مراجعة قائمة الحضور"
                      : "فتح التحديث"}
                </Link>
                {n.application?.can_review &&
                  n.application.status === "pending" && (
                    <ApplicationDecision
                      id={n.application.id}
                      notificationId={n.id}
                      reload={r.reload}
                    />
                  )}
                {!n.read_at && (
                  <button
                    className="ops-button"
                    disabled={m.busy}
                    onClick={() =>
                      m.run(() => opsSend("/notifications/read", { id: n.id }))
                    }
                  >
                    تمت القراءة
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
function AnnouncementMessage({ id }: { id: string }) {
  const r = useResource<{
    message: {
      subject: string;
      body: string;
      image_url: string | null;
      created_at: string;
    };
  }>(`/announcements/${encodeURIComponent(id)}`);
  if (r.loading && !r.data) return <Loading />;
  const message = r.data?.message;
  return (
    <section className="ops-editor mb-6" aria-label="رسالة من إدارة التجمّع">
      <Feedback error={r.error} />
      {message && (
        <>
          <p className="ops-muted">
            رسالة من إدارة التجمّع · {date(message.created_at)}
          </p>
          <h2 className="ops-section-title">{message.subject}</h2>
          {message.image_url && (
            <img
              src={message.image_url}
              alt="الصورة المرفقة بالرسالة"
              className="max-h-80 w-full rounded-xl object-contain"
            />
          )}
          <p className="ops-prose whitespace-pre-wrap break-words">
            {message.body}
          </p>
        </>
      )}
      <Link className="ops-button" to="/operations/notifications">
        العودة إلى الإشعارات
      </Link>
    </section>
  );
}
