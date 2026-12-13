import { useState } from "react";
import {ChevronDown} from 'lucide-react';
import {
  opsGet,
  exportCsv,
  type FormResponse,
  type Field,
} from "../../../api/operations";
import {
  useResource,
  useMutation,
  Feedback,
  Loading,
  Empty,
  date,
} from "./shared";
import { formatDate } from "../../../utils/date-format";
import "./form-results.css";
type Statistics = {
  total: number;
  members: number;
  guests: number;
  charts: {
    id: string;
    label: string;
    type: string;
    versions: number[];
    answered: number;
    options: { label: string; count: number; percent: number }[];
  }[];
};
function answer(field: Field, value: string | string[] | undefined) {
  return field.type === "date" && typeof value === "string" && value
    ? formatDate(value)
    : Array.isArray(value)
      ? value.join("، ")
      : value || "دون إجابة";
}
export function FormResults({ id }: { id: string }) {
  const [offset, setOffset] = useState(0),
    [kind, setKind] = useState("all"),
    r = useResource<{ responses: FormResponse[]; total: number }>(
      `/forms/${id}/responses?offset=${offset}&kind=${kind}`,
    ),
    stats = useResource<Statistics>(`/forms/${id}/statistics`),
    m = useMutation();
  async function exportAll() {
    await m.run(async () => {
      let at = 0,
        total = 0;
      const all: FormResponse[] = [];
      do {
        const data = await opsGet<{ responses: FormResponse[]; total: number }>(
          `/forms/${id}/responses?offset=${at}`,
        );
        all.push(...data.responses);
        total = data.total;
        at += data.responses.length;
        if (!data.responses.length) break;
      } while (at < total);
      exportCsv("form-responses.csv", [
        [
          "المشارك",
          "نوع المشارك",
          "رقم العضوية",
          "التاريخ",
          "نسخة النموذج",
          "الإجابات",
        ],
        ...all.map((s) => [
          s.display_name,
          s.respondent_type === "guest" ? "غير منتسب" : "منتسب",
          s.membership_number || "",
          date(s.created_at),
          s.version,
          s.form_snapshot.fields
            .filter((f) => s.answers[f.id] !== undefined)
            .map((f) => `${f.label}: ${answer(f, s.answers[f.id])}`)
            .join("\n"),
        ]),
      ]);
    }, "تم تصدير جميع الردود.");
  }
  return (
    <section className="form-results">
      <Feedback error={r.error || stats.error || m.error} message={m.message} />
      <div className="form-results-heading">
        <div>
          <h2>ملخص نتائج النموذج</h2>
          <p>كل الردود في الإحصاءات، مع بقاء تفاصيل كل مشارك محفوظة.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="ops-button"
            disabled={r.loading || stats.loading}
            onClick={() => {
              r.reload();
              stats.reload();
            }}
          >
            تحديث النتائج
          </button>
          <button
            className="ops-button"
            disabled={m.busy || !stats.data?.total}
            onClick={() => void exportAll()}
          >
            تصدير جميع الردود
          </button>
        </div>
      </div>
      {stats.loading && !stats.data ? (
        <Loading />
      ) : (
        stats.data && (
          <>
            <div className="form-results-counts">
              <span>
                <strong>{stats.data.total}</strong> إجمالي الردود
              </span>
              <span>{stats.data.members} منتسب</span>
              <span>{stats.data.guests} غير منتسب</span>
            </div>
            <div className="form-chart-grid">
              {stats.data.charts.map((chart, i) => (
                <section className="form-result-chart" key={`${chart.id}-${i}`}>
                  <h3>{chart.label}</h3>
                  <p>
                    {chart.answered} إجابة على هذا السؤال
                    {chart.versions.length > 1
                      ? ` · النسخ ${chart.versions.join("، ")}`
                      : ""}
                  </p>
                  <ul>
                    {chart.options.map((o, j) => (
                      <li key={o.label}>
                        <div className="form-chart-label">
                          <span>{o.label}</span>
                          <span>
                            <bdi>{o.percent}%</bdi> · {o.count} شخص
                          </span>
                        </div>
                        <div className="form-chart-track" aria-hidden="true">
                          <span
                            style={{ width: `${o.percent}%` }}
                            data-tone={j % 3}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                  {chart.type === "multiselect" && (
                    <small>
                      يمكن اختيار أكثر من إجابة؛ النسبة من عدد المجيبين على
                      السؤال، لذلك قد يتجاوز مجموعها المئة.
                    </small>
                  )}
                </section>
              ))}
            </div>
            {!stats.data.charts.length && (
              <p className="ops-muted">
                تظهر الرسوم هنا عند وصول إجابات لأسئلة الاختيار الواحد أو
                الاختيارات المتعددة.
              </p>
            )}
          </>
        )
      )}
      <div className="form-results-heading">
        <h2>ردود المشاركين</h2>
        <label>
          عرض الردود
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setOffset(0);
            }}
          >
            <option value="all">الجميع</option>
            <option value="member">المنتسبون</option>
            <option value="guest">غير المنتسبين</option>
          </select>
        </label>
      </div>
      {r.loading && !r.data ? (
        <Loading />
      ) : !r.data?.responses.length ? (
        <Empty>لا توجد ردود بهذه الفئة حالياً.</Empty>
      ) : (
        <div className="form-response-list">
          {r.data.responses.map((s) => {
            const fields = s.form_snapshot.fields.filter(
              (f) => s.answers[f.id] !== undefined,
            );
            return (
              <details className="form-response-item" key={s.id}>
                <summary>
                  <div className="form-response-identity">
                    <strong>{s.display_name}</strong>
                    <span>
                      {s.respondent_type === "guest"
                        ? "غير منتسب — الاسم كما أدخله المشارك"
                        : "منتسب"}
                    </span>
                  </div>
                  <span className="form-response-preview">
                    {fields
                      .slice(0, 2)
                      .map((f) => `${f.label}: ${answer(f, s.answers[f.id])}`)
                      .join(" · ")}
                  </span>
                  <time>{date(s.created_at)}</time>
                  <ChevronDown className="form-response-chevron" size={16} aria-hidden/>
                </summary>
                <div className="form-response-body">
                  <p className="ops-muted">
                    نسخة النموذج: {s.version}
                    {s.membership_number
                      ? ` · رقم العضوية: ${s.membership_number}`
                      : ""}
                  </p>
                  <dl>
                    {fields.map((f) => (
                      <div key={f.id}>
                        <dt>{f.label}</dt>
                        <dd>{answer(f, s.answers[f.id])}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </details>
            );
          })}
        </div>
      )}
      {!!r.data && (
        <div className="form-response-pagination">
          <span>
            {r.data.total
              ? `${offset + 1}–${Math.min(offset + r.data.responses.length, r.data.total)} من ${r.data.total} رد`
              : "لا توجد ردود"}
          </span>
          <button
            className="ops-button"
            disabled={!offset || r.loading}
            onClick={() => setOffset(Math.max(0, offset - 25))}
          >
            السابق
          </button>
          <button
            className="ops-button"
            disabled={offset + 25 >= r.data.total || r.loading}
            onClick={() => setOffset(offset + 25)}
          >
            التالي
          </button>
        </div>
      )}
    </section>
  );
}
