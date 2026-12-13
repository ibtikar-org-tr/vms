import { toDateInputValue } from "../../../utils/date-format";
import { DateInput } from "../../../components/DateInput";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  opsGet,
  opsSend,
  exportCsv,
  type SearchResult,
  type SavedView,
  type ReportRow,
  type AuditRow,
  type Overview,
} from "../../../api/operations";
import {
  useResource,
  useMutation,
  Feedback,
  Empty,
  Loading,
  Status,
  date,
} from "./shared";

export function SearchPage() {
  const [q, setQ] = useState(""),
    [kind, setKind] = useState("all"),
    [results, setResults] = useState<SearchResult[] | null>(null),
    r = useResource<{ views: SavedView[] }>("/views"),
    m = useMutation(r.reload),
    [name, setName] = useState("");
  async function search(value: string) {
    await m.run(async () => {
      const d = await opsGet<{ results: SearchResult[] }>(
        `/search?q=${encodeURIComponent(value)}`,
      );
      setResults(d.results);
    }, "");
  }
  const rows = results?.filter((s) => kind === "all" || s.kind === kind) || [],
    kinds: Record<string, string> = {
      all: "كل الأنواع",
      project: "مشروع",
      task: "مهمة",
      position: "فرصة تطوّع",
      event: "فعالية",
      form: "نموذج",
    };
  return (
    <>
      <Feedback {...m} error={m.error || r.error} />
      <form
        className="ops-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          void search(q);
        }}
      >
        <label className="ops-search-field">
          ابحث بمساحة عملك
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            required
            maxLength={100}
            placeholder="مشروع، مهمة، فرصة، فعالية أو نموذج"
          />
        </label>
        <label>
          نوع النتيجة
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.entries(kinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button className="ops-button primary" disabled={m.busy}>
          بحث
        </button>
      </form>
      <div className="ops-saved-views">
        {r.data?.views.map((v) => (
          <span key={v.id}>
            <button
              onClick={() => {
                setQ(v.query);
                setKind(v.kind);
                void search(v.query);
              }}
            >
              {v.name}
            </button>
            <button
              aria-label={`حذف العرض ${v.name}`}
              disabled={m.busy}
              onClick={() =>
                m.run(() => opsSend(`/views/${v.id}`, {}, "DELETE"))
              }
            >
              ×
            </button>
          </span>
        ))}
      </div>
      {results !== null && (
        <form
          className="ops-save-search"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await m.run(() => opsSend("/views", { name, query: q, kind })))
              setName("");
          }}
        >
          <label>
            حفظ البحث الحالي
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={200}
              placeholder="اسم العرض المحفوظ"
            />
          </label>
          <button className="ops-button" disabled={m.busy}>
            حفظ العرض
          </button>
        </form>
      )}
      {results === null ? (
        <Empty>
          ابحث مرة واحدة عبر أقسام المنصّة۔ تظهر النتائج المسموح لك الوصول إليها
          فقط۔
        </Empty>
      ) : !rows.length ? (
        <Empty>
          لم نجد نتائج تطابق البحث والتصفية الحالية۔ جرّب كلمات أقصر أو نوعاً
          آخر۔
        </Empty>
      ) : (
        <div className="ops-list">
          {rows.map((s) => (
            <Link
              className="ops-list-row ops-search-result"
              key={`${s.kind}-${s.id}`}
              to={s.href}
            >
              <h3>{s.title}</h3>
              <span className="ops-status">{kinds[s.kind]}</span>
              <span>فتح التفاصيل ←</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
export function Reports() {
  const [from, setFrom] = useState(
      toDateInputValue(new Date(new Date().getFullYear(), 0, 1)),
    ),
    [to, setTo] = useState(toDateInputValue(new Date())),
    [range, setRange] = useState(`?from=${from}&to=${to}`),
    r = useResource<{
      projects: ReportRow[];
      definitions: Record<string, string>;
    }>(`/reports${range}`);
  const rows = r.data?.projects || [];
  return (
    <>
      <Feedback error={r.error} />
      <form
        className="ops-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setRange(`?from=${from}&to=${to}`);
        }}
      >
        <label>
          من
          <DateInput
            type="date"
            value={from}
            onValueChange={(nextValue) => setFrom(nextValue)}
            required
          />
        </label>
        <label>
          إلى
          <DateInput
            type="date"
            value={to}
            onValueChange={(nextValue) => setTo(nextValue)}
            min={from}
            required
          />
        </label>
        <button className="ops-button primary">تحديث التقرير</button>
        <button
          type="button"
          className="ops-button"
          onClick={() =>
            exportCsv("project-impact.csv", [
              [
                "المشروع",
                "المتقدمون",
                "المقبولون",
                "سجلات التسجيل",
                "سجلات الحضور",
                "المهام المتأخرة الآن",
                "الساعات المعتمدة",
              ],
              ...rows.map((p) => [
                p.name,
                p.applications,
                p.accepted,
                p.registrations,
                p.attended,
                p.overdue,
                (p.minutes / 60).toFixed(1),
              ]),
            ])
          }
        >
          تصدير التقرير
        </button>
      </form>
      {r.loading && !r.data ? (
        <Loading />
      ) : !rows.length ? (
        <Empty>لا توجد مشاريع ضمن صلاحياتك لإعداد تقرير عنها۔</Empty>
      ) : (
        <div className="ops-table-wrap">
          <table className="ops-table">
            <caption>أثر المشاريع ضمن نطاق صلاحياتك</caption>
            <thead>
              <tr>
                {[
                  "المشروع",
                  "المتقدّمون",
                  "المقبولون",
                  "التسجيل",
                  "الحضور",
                  "نسبة الحضور",
                  "مهام متأخرة",
                  "ساعات معتمدة",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <th>
                    <Link to={`/projects/${p.id}`}>{p.name}</Link>
                  </th>
                  <td>{p.applications}</td>
                  <td>{p.accepted}</td>
                  <td>{p.registrations}</td>
                  <td>{p.attended}</td>
                  <td>
                    {p.registrations
                      ? `${Math.round((p.attended / p.registrations) * 100)}%`
                      : "—"}
                  </td>
                  <td>{p.overdue}</td>
                  <td>{(p.minutes / 60).toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className="ops-history">
        <summary>كيف نحسب هذه الأرقام؟</summary>
        {Object.entries(r.data?.definitions || {}).map(([k, v]) => (
          <p key={k}>{v}۔</p>
        ))}
        <p>
          نسبة الحضور مبنية على سجلات التذاكر، وقد يحمل الشخص أكثر من تذكرة۔
        </p>
      </details>
    </>
  );
}
type AdminData = {
  audit: {
    group: string;
    counts: Record<AuditGroup, number>;
    offset: number;
    limit: number;
    total: number;
  };
  totalMembers: number;
  members: {
    membership_number: string;
    display_name: string;
    projects: { project_id: string; project_name: string; role: string }[];
  }[];
  logs: (AuditRow & {
    actorPerson: { name: string; membershipNumber: string };
    targetPerson: { name: string; membershipNumber: string } | null;
    actionLabel: string;
    entityName: string | null;
    projectName: string | null;
    change: string | null;
    note: string | null;
  })[];
  deliveries: {
    id: string;
    channel: string;
    status: string;
    attempts: number;
    last_error: string | null;
    updated_at: string;
    title: string;
    membership_number: string;
    display_name: string;
  }[];
  jobs?: { last_started_at: string | null; last_succeeded_at: string | null; last_failed_at: string | null } | null;
  health: { volunteer_days: number; forms: number; failed: number };
  isAdmin: boolean;
  externalEnabled: boolean;
};
type AuditGroup = "management" | "volunteers" | "members";
const auditGroups: [AuditGroup, string][] = [
  ["management", "الإدارة والمدير"],
  ["volunteers", "المراقبون والمتطوّعون"],
  ["members", "الأعضاء العاديون"],
];
function AuditPerson({
  person,
}: {
  person: { name: string; membershipNumber: string };
}) {
  return (
    <div className="ops-audit-person">
      <strong>{person.name}</strong>
      <span>
        رقم العضوية <bdi>{person.membershipNumber}</bdi>
      </span>
    </div>
  );
}
export function Admin() {
  const [memberOffset, setMemberOffset] = useState(0);
  const [auditGroup, setAuditGroup] = useState<AuditGroup>("management"),
    [auditOffset, setAuditOffset] = useState(0);
  const r = useResource<AdminData>(
      `/admin?membersOffset=${memberOffset}&auditGroup=${auditGroup}&auditOffset=${auditOffset}`,
    ),
    o = useResource<Overview>("/overview"),
    m = useMutation(r.reload),
    [tab, setTab] = useState("roles"),
    [role, setRole] = useState(false);
  const [lastRun, setLastRun] = useState<{
    reminders: number;
    deliveries: number;
  } | null>(null);
  const projects = o.data?.projects.filter((p) => p.can_manage) || [];
  return (
    <>
      <Feedback error={r.error || m.error} message={m.message} />
      <div className="ops-subtabs">
        {[
          ["roles", "الصلاحيات"],
          ["audit", "سجل التغييرات"],
          ...(r.data?.isAdmin ? [["delivery", "الإرسال والتشغيل"]] : []),
        ].map(([id, label]) => (
          <button
            className={tab === id ? "active" : ""}
            key={id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {r.loading && !r.data ? (
        <Loading />
      ) : tab === "roles" ? (
        <>
          <div className="ops-toolbar">
            <p>
              للمالك والمدير الصلاحيات الإدارية نفسها داخل المشروع، وللمراقب
              والمتطوع صلاحيات المشاركة نفسها. أما العضو العادي فلا يطّلع على
              تفاصيل المشروع قبل انضمامه إليه.
            </p>
            <button
              className="ops-button primary"
              onClick={() => setRole(!role)}
              disabled={!projects.length}
            >
              تفويض عضو
            </button>
          </div>
          {role && (
            <form
              className="ops-editor"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (
                  await m.run(() =>
                    opsSend("/roles", {
                      projectId: f.get("project"),
                      membershipNumber: f.get("member"),
                      role: f.get("role"),
                    }),
                  )
                )
                  setRole(false);
              }}
            >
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
                  رقم العضوية
                  <input name="member" required inputMode="numeric" />
                </label>
                <label>
                  الصلاحية
                  <select name="role">
                    <option value="member">متطوع</option>
                    <option value="manager">مدير المشروع</option>
                    <option value="observer">مراقب</option>
                  </select>
                </label>
              </div>
              <p className="ops-muted">
                يستطيع مالك المشروع ومديره ومدير المنصّة تعديل التفويض. لا يمكن
                تغيير المالك من هذه الشاشة۔
              </p>
              <button className="ops-button primary" disabled={m.busy}>
                حفظ التفويض
              </button>
            </form>
          )}
          <div className="ops-table-wrap">
            <table className="ops-table ops-permissions-table">
              <caption>أعضاء المشاريع وصلاحياتهم</caption>
              <thead>
                <tr>
                  <th>العضو</th>
                  <th>رقم العضوية</th>
                  <th>المشاريع</th>
                  <th>الصلاحية</th>
                </tr>
              </thead>
              <tbody>
                {r.data?.members.map((v) => (
                  <tr key={v.membership_number}>
                    <td data-label="الاسم">{v.display_name}</td>
                    <td data-label="رقم العضوية">
                      <bdi>{v.membership_number}</bdi>
                    </td>
                    <td
                      data-label="المشاريع"
                      className="ops-member-projects"
                      title={v.projects
                        .map(
                          (p) =>
                            `${p.project_name} — ${p.role === "member" ? "متطوع" : p.role === "observer" ? "مراقب" : p.role === "owner" ? "مالك" : "مدير"}`,
                        )
                        .join("، ")}
                    >
                      {v.projects
                        .slice(0, 3)
                        .map((p) => p.project_name)
                        .join("، ")}
                      {v.projects.length > 3 ? " …" : ""}{v.projects.length > 3 && <details><summary>عرض جميع المشاريع</summary><ul>{v.projects.map(p => <li key={p.project_id}>{p.project_name} — {p.role === 'member' ? 'متطوع' : p.role === 'observer' ? 'مراقب' : p.role === 'owner' ? 'مالك' : 'مدير'}</li>)}</ul></details>}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {[...new Set(v.projects.map((p) => p.role))].map(
                          (role) => (
                            <Status
                              key={role}
                              value={role}
                              label={role === "member" ? "متطوع" : undefined}
                            />
                          ),
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!!r.data && r.data.totalMembers > 50 && (
            <div className="ops-toolbar">
              <p>إجمالي الأشخاص في المشاريع الظاهرة: {r.data.totalMembers}</p>
              <button
                className="ops-button"
                disabled={memberOffset === 0}
                onClick={() => setMemberOffset(Math.max(0, memberOffset - 50))}
              >
                السابق
              </button>
              <button
                className="ops-button"
                disabled={memberOffset + 50 >= r.data.totalMembers}
                onClick={() => setMemberOffset(memberOffset + 50)}
              >
                التالي
              </button>
            </div>
          )}
        </>
      ) : tab === "audit" ? (
        <>
          <div
            className="ops-audit-group-tabs"
            role="tablist"
            aria-label="فئات سجل التغييرات"
          >
            {auditGroups.map(([group, label]) => (
              <button
                type="button"
                key={group}
                id={`audit-group-${group}`}
                role="tab"
                aria-selected={auditGroup === group}
                aria-controls="audit-group-panel"
                onClick={() => {
                  setAuditGroup(group);
                  setAuditOffset(0);
                }}
              >
                {label}
                <span>{r.data?.audit.counts[group] ?? 0}</span>
              </button>
            ))}
          </div>
          <p className="ops-muted">
            يستند التصنيف إلى الشخص الذي نفّذ الإجراء ودوره الحالي في المشروع
            المرتبط به۔ حركات الحساب العامة تتبع أعلى دور للشخص۔
          </p>
          <section
            id="audit-group-panel"
            role="tabpanel"
            aria-labelledby={`audit-group-${auditGroup}`}
          >
            {r.loading ? (
              <Loading />
            ) : r.error ? (
              <Empty>
                تعذّر تحميل حركات هذه الفئة۔{" "}
                <button className="ops-button" onClick={r.reload}>
                  إعادة المحاولة
                </button>
              </Empty>
            ) : !r.data?.logs.length ? (
              <Empty>
                لا توجد حركات مسجّلة ضمن قسم «
                {auditGroups.find(([group]) => group === auditGroup)?.[1]}»
                حالياً۔
              </Empty>
            ) : (
              <div className="ops-list">
                {r.data.logs.map((a) => (
                  <article key={a.id} className="ops-audit-entry">
                    <header>
                      <h3>{a.actionLabel}</h3>
                      <time>{date(a.created_at)}</time>
                    </header>
                    <dl className="ops-audit-facts">
                      <div>
                        <dt>نفّذ الإجراء</dt>
                        <dd>
                          <AuditPerson person={a.actorPerson} />
                        </dd>
                      </div>
                      {a.targetPerson && (
                        <div>
                          <dt>
                            {[
                              "application.submit",
                              "application.review",
                            ].includes(a.action)
                              ? "صاحب طلب التطوّع"
                              : a.action.startsWith("hours.")
                                ? "صاحب الساعات"
                                : "العضو المعني"}
                          </dt>
                          <dd>
                            <AuditPerson person={a.targetPerson} />
                          </dd>
                        </div>
                      )}
                      {a.projectName && (
                        <div>
                          <dt>المشروع</dt>
                          <dd>{a.projectName}</dd>
                        </div>
                      )}
                      {a.entityName && a.entityName !== a.projectName && (
                        <div>
                          <dt>العنصر المرتبط</dt>
                          <dd>{a.entityName}</dd>
                        </div>
                      )}
                    </dl>
                    {a.change && (
                      <p className="ops-audit-change">
                        <strong>ما الذي تغيّر؟</strong> {a.change}
                      </p>
                    )}
                    {a.note && (
                      <p className="ops-review-note">
                        ملاحظة المسؤول: {a.note}
                      </p>
                    )}
                    {a.action === "jobs.run" && (
                      <p className="ops-muted">
                        هذا إجراء على مستوى المنصّة، وليس على حساب عضو محدد۔
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
            {!!r.data && r.data.audit.total > r.data.audit.limit && (
              <div className="ops-audit-pagination">
                <span>
                  حركات القسم: {r.data.audit.total} · الصفحة{" "}
                  {Math.floor(auditOffset / r.data.audit.limit) + 1}
                </span>
                <div className="ops-actions">
                  <button
                    className="ops-button"
                    disabled={r.loading || auditOffset === 0}
                    onClick={() =>
                      setAuditOffset(
                        Math.max(0, auditOffset - r.data!.audit.limit),
                      )
                    }
                  >
                    السابق
                  </button>
                  <button
                    className="ops-button"
                    disabled={
                      r.loading ||
                      auditOffset + r.data.audit.limit >= r.data.audit.total
                    }
                    onClick={() =>
                      setAuditOffset(auditOffset + r.data!.audit.limit)
                    }
                  >
                    التالي
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          <div className="ops-toolbar">
            <div>
              <h2>متابعة وصول التنبيهات</h2>
              <p>آخر تشغيل ناجح: {r.data?.jobs?.last_succeeded_at ? date(r.data.jobs.last_succeeded_at) : 'لم يُسجَّل تشغيل بعد.'}</p>
              {r.data?.jobs?.last_failed_at && <p>آخر تعثّر: {date(r.data.jobs.last_failed_at)}</p>}
              <p>
                يمكنك معرفة مستلم التنبيه وموضوعه، وما إذا أُرسل أو تعذّر
                إرساله۔
              </p>
              <p>
                {r.data?.externalEnabled
                  ? "الإرسال يعمل بحسب الخدمات المربوطة۔"
                  : "البيئة المحلية معزولة؛ الإشعارات الداخلية تعمل والإرسال الخارجي محظور۔"}
              </p>
            </div>
            <button
              className="ops-button primary"
              disabled={m.busy}
              onClick={() =>
                m.run(async () => {
                  const result = await opsSend<{
                    reminders: number;
                    deliveries: number;
                  }>("/jobs/run");
                  setLastRun(result);
                }, "تم فحص المواعيد وتشغيل الإشعارات المتاحة۔")
              }
            >
              فحص التذكيرات الآن
            </button>
          </div>
          <p className="ops-muted">
            أيام التطوع: {r.data?.health.volunteer_days} · النماذج:{" "}
            {r.data?.health.forms} · عمليات الإرسال الفاشلة:{" "}
            {r.data?.health.failed}
          </p>
          <p className="ops-delivery-help">
            يراجع زر الفحص المهام وفرص التطوع والفعاليات القريبة، ويجهّز
            التذكيرات المستحقة ويحاول إرسال الرسائل المنتظرة۔ الرسالة الجديدة
            تنشأ من أحداث المنصّة؛ هذا القسم مخصص للمتابعة وإعادة المحاولة۔
          </p>
          {lastRun && (
            <p className="ops-message" role="status">
              نتيجة آخر فحص: تذكيرات جديدة {lastRun.reminders}، ورسائل خارجية تم
              فحصها {lastRun.deliveries}۔
            </p>
          )}
          {!r.data?.deliveries.length ? (
            <Empty>
              لا توجد رسائل خارجية للمتابعة حالياً۔ عندما يصدر تنبيه لعضو فعّل
              البريد أو تلغرام، تظهر محاولة إرساله هنا۔ الإشعارات الداخلية تبقى
              في مركز الإشعارات۔
            </Empty>
          ) : (
            <div className="ops-list">
              {r.data.deliveries.map((d) => (
                <article key={d.id} className="ops-list-row">
                  <div className="ops-row-main">
                    <h3>{d.title}</h3>
                    <AuditPerson
                      person={{
                        name: d.display_name,
                        membershipNumber: d.membership_number,
                      }}
                    />
                    <p>
                      القناة:{" "}
                      {d.channel === "email" ? "البريد الإلكتروني" : "تلغرام"}
                    </p>
                    <p>عدد المحاولات: {d.attempts}</p>
                    {d.last_error && (
                      <p className="ops-muted">
                        الإرسال متعذّر أو يحتاج إعداد الخدمة۔
                      </p>
                    )}
                  </div>
                  <Status value={d.status} />
                  {["failed", "blocked"].includes(d.status) && (
                    <button
                      className="ops-button"
                      disabled={
                        m.busy ||
                        (d.status === "blocked" && !r.data?.externalEnabled)
                      }
                      onClick={() =>
                        m.run(() => opsSend(`/deliveries/${d.id}/retry`))
                      }
                    >
                      {d.status === "blocked" && !r.data?.externalEnabled
                        ? "بانتظار ربط الخدمة"
                        : "إعادة تجهيز الإرسال"}
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
