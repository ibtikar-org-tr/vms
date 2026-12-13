import { useEffect, useState, type FormEvent } from "react";
import { FormResults } from "./FormResults";
import { DateInput } from "../../../components/DateInput";

import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Copy,
  Eye,
  Save,
} from "lucide-react";
import {
  opsSend,
  opsGet,
  type OpsForm,
  type Field,
  type Overview,
} from "../../../api/operations";
import { getStoredUser } from "../../../utils/auth";
import {
  useResource,
  useMutation,
  Feedback,
  Empty,
  Loading,
  Status,
  date,
} from "./shared";

type Answer = string | string[];
const fieldLabels: Record<Field["type"], string> = {
  text: "نص قصير",
  textarea: "نص طويل",
  email: "بريد إلكتروني",
  number: "رقم",
  select: "اختيار واحد",
  multiselect: "اختيارات متعددة",
  date: "تاريخ",
  url: "رابط",
};
function visibleFields(fields: Field[], answers: Record<string, Answer>) {
  const visible = new Set<string>();
  return fields.filter((f) => {
    if (
      f.condition &&
      (!visible.has(f.condition.fieldId) ||
        ![answers[f.condition.fieldId]].flat().includes(f.condition.equals))
    )
      return false;
    visible.add(f.id);
    return true;
  });
}
export function FormQuestions({
  fields,
  answers,
  setAnswers,
}: {
  fields: Field[];
  answers: Record<string, Answer>;
  setAnswers: (answers: Record<string, Answer>) => void;
}) {
  return (
    <div className="ops-questions">
      {visibleFields(fields, answers).map((f) => (
        <div className="ops-question" key={f.id}>
          <label htmlFor={`answer-${f.id}`}>
            {f.label}
            {f.required && <span className="ops-required"> مطلوب</span>}
          </label>
          {f.type === "multiselect" ? (
            <fieldset aria-label={f.label}>
              {f.options.map((option) => (
                <label className="ops-check-row" key={option}>
                  <input
                    type="checkbox"
                    checked={
                      Array.isArray(answers[f.id]) &&
                      (answers[f.id] as string[]).includes(option)
                    }
                    onChange={(e) => {
                      const old = Array.isArray(answers[f.id])
                        ? (answers[f.id] as string[])
                        : [];
                      setAnswers({
                        ...answers,
                        [f.id]: e.target.checked
                          ? [...old, option]
                          : old.filter((v) => v !== option),
                      });
                    }}
                  />
                  {option}
                </label>
              ))}
            </fieldset>
          ) : f.type === "select" ? (
            <select
              id={`answer-${f.id}`}
              required={f.required}
              value={String(answers[f.id] || "")}
              onChange={(e) =>
                setAnswers({ ...answers, [f.id]: e.target.value })
              }
            >
              <option value="">اختر إجابتك</option>
              {f.options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          ) : f.type === "textarea" ? (
            <textarea
              id={`answer-${f.id}`}
              required={f.required}
              rows={4}
              maxLength={4000}
              value={String(answers[f.id] || "")}
              onChange={(e) =>
                setAnswers({ ...answers, [f.id]: e.target.value })
              }
            />
          ) : f.type === "date" ? (
            <DateInput
              id={`answer-${f.id}`}
              type="date"
              required={f.required}
              value={String(answers[f.id] || "")}
              onValueChange={(value) =>
                setAnswers({ ...answers, [f.id]: value })
              }
            />
          ) : (
            <input
              id={`answer-${f.id}`}
              required={f.required}
              type={f.type}
              maxLength={4000}
              value={String(answers[f.id] || "")}
              onChange={(e) =>
                setAnswers({ ...answers, [f.id]: e.target.value })
              }
            />
          )}
        </div>
      ))}
    </div>
  );
}
export function FormsList() {
  const r = useResource<{ forms: OpsForm[] }>("/forms"),
    o = useResource<Overview>("/overview"),
    [q, setQ] = useState(""),
    [copied, setCopied] = useState("");
  const rows = r.data?.forms.filter((f) => f.title.includes(q)) || [];
  return (
    <>
      <Feedback error={r.error} message={copied} />
      <div className="ops-toolbar">
        <label>
          البحث بالنماذج
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="اسم النموذج"
          />
        </label>
        {o.data?.projects.some((p) => p.can_manage) && (
          <Link to="/operations/forms/new" className="ops-button primary">
            <Plus size={16} />
            إنشاء نموذج
          </Link>
        )}
      </div>
      {r.loading && !r.data ? (
        <Loading />
      ) : !rows.length ? (
        <Empty>
          لا توجد نماذج متاحة حالياً۔ يستطيع مسؤول المشروع إنشاء نموذج ونشره
          ومشاركته بالرابط مع المنتسبين وغير المنتسبين۔
        </Empty>
      ) : (
        <div className="ops-list">
          {rows.map((f) => (
            <article key={f.id} className="ops-list-row">
              <div className="ops-row-main">
                <div className="ops-row-title">
                  <h3>{f.title}</h3>
                  <Status value={f.status} />
                </div>
                <p>{f.description}</p>
                {!!f.can_manage && (
                  <small>
                    الردود: {f.submissions} · النسخة: {f.version}
                  </small>
                )}
              </div>
              <Link className="ops-button" to={`/operations/forms/${f.id}`}>
                {f.can_manage ? "إدارة النموذج" : "تعبئة النموذج"}
              </Link>
              {f.status === "published" && (
                <button
                  className="ops-button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        `${location.origin}/forms/${f.id}`,
                      );
                      setCopied(
                        "تم نسخ الرابط العام. يمكن للمنتسبين وغير المنتسبين تعبئته.",
                      );
                    } catch {
                      setCopied("يمكنك نسخ الرابط من صفحة النموذج۔");
                    }
                  }}
                >
                  <Copy size={15} />
                  نسخ الرابط
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
export function FormEditor({ formId }: { formId?: string }) {
  const [draft] = useState(() => {
    if (formId) return null;
    try { return JSON.parse(localStorage.getItem(`ibtikar.form-draft.${getStoredUser()?.membershipNumber || ''}.new`) || 'null') as { title?: string; description?: string; project?: string; fields?: Field[] } | null; }
    catch { return null; }
  });
  const o = useResource<Overview>("/overview"),
    m = useMutation(),
    navigate = useNavigate(),
    [title, setTitle] = useState(draft?.title || ""),
    [description, setDescription] = useState(draft?.description || ""),
    [project, setProject] = useState(draft?.project || ""),
    [status, setStatus] = useState<OpsForm["status"]>("draft"),
    [fields, setFields] = useState<Field[]>(Array.isArray(draft?.fields) ? draft.fields : []),
    [loading, setLoading] = useState(!!formId),
    [preview, setPreview] = useState(false),
    [answers, setAnswers] = useState<Record<string, Answer>>({}),
    [error, setError] = useState(""),
    [draftReady, setDraftReady] = useState(!formId);
  const member = getStoredUser()?.membershipNumber || "",
    draftKey = `ibtikar.form-draft.${member}.${formId || "new"}`;
  useEffect(() => {
    let live = true;
    if (formId)
      opsGet<{ form: OpsForm }>(`/forms/${formId}`)
        .then(({ form: f }) => {
          if (live) {
            setTitle(f.title);
            setDescription(f.description);
            setProject(f.project_id);
            setStatus(f.status);
            setFields(f.fields);
          }
        })
        .catch((e) => {
          if (live) setError(e.message);
        })
        .finally(() => {
          if (live) {
            setLoading(false);
            setDraftReady(true);
          }
        });
    return () => {
      live = false;
    };
  }, [formId, draftKey]);
  useEffect(() => {
    if (draftReady && !formId)
      try {
        localStorage.setItem(
          draftKey,
          JSON.stringify({ title, description, project, fields }),
        );
      } catch {
        /* Browser storage may be disabled. */
      }
  }, [title, description, project, fields, draftKey, draftReady, formId]);
  const projects = o.data?.projects.filter((p) => p.can_manage) || [];
  function update(id: string, p: Partial<Field>) {
    setFields(fields.map((f) => (f.id === id ? { ...f, ...p } : f)));
  }
  function move(i: number, d: number) {
    const next = [...fields],
      j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    const seen = new Set<string>();
    setFields(
      next.map((f) => {
        const condition =
          f.condition && seen.has(f.condition.fieldId)
            ? f.condition
            : undefined;
        seen.add(f.id);
        return { ...f, condition };
      }),
    );
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!fields.length) {
      setError("أضف سؤالاً واحداً على الأقل۔");
      return;
    }
    setError("");
    const body = {
      projectId: project || projects[0]?.id,
      title,
      description,
      status,
      fields,
    };
    const ok = await m.run(async () => {
      if (formId) await opsSend(`/forms/${formId}`, body, "PUT");
      else {
        const result = await opsSend<{ id: string }>("/forms", body);
        try {
          localStorage.removeItem(draftKey);
        } catch { /* Browser storage may be unavailable; server submission remains available. */ }
        navigate(`/operations/forms/${result.id}`);
      }
    });
    if (ok && formId) navigate(`/operations/forms/${formId}`);
  }
  if (loading) return <Loading />;
  return (
    <>
      <Feedback error={error || m.error} message={m.message} />
      <div className="ops-toolbar">
        <Link className="ops-button" to="/operations/forms">
          العودة للنماذج
        </Link>
        <button className="ops-button" onClick={() => setPreview(!preview)}>
          <Eye size={16} />
          {preview ? "متابعة التحرير" : "معاينة النموذج"}
        </button>
      </div>
      {preview ? (
        <section className="ops-form-preview">
          <h2>{title || "عنوان النموذج"}</h2>
          <p>{description}</p>
          <FormQuestions
            fields={fields}
            answers={answers}
            setAnswers={setAnswers}
          />
          <p className="ops-muted">هذه معاينة فقط، ولا ترسل أي رد۔</p>
        </section>
      ) : (
        <form onSubmit={submit} className="ops-form-designer">
          <div className="ops-form-grid">
            <label>
              عنوان النموذج
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                required
              />
            </label>
            <label>
              المشروع
              <select
                value={project || projects[0]?.id || ""}
                onChange={(e) => setProject(e.target.value)}
                required
                disabled={!!formId}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="wide">
              وصف يساعد الشخص على التعبئة
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={4000}
                rows={2}
              />
            </label>
            <label>
              حالة النموذج
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as OpsForm["status"])}
              >
                <option value="draft">مسودة خاصة بالمسؤولين</option>
                <option value="published">
                  منشور — متاح للجميع عبر الرابط
                </option>
                <option value="closed">مغلق أمام الردود</option>
              </select>
            </label>
          </div>
          <p className="ops-muted">
            يُحفظ مسوّدة النموذج الجديد على هذا المتصفح أثناء التحرير۔ كل رد
            محفوظ يحتفظ بنسخة أسئلته وقت الإرسال۔
          </p>
          <div className="ops-field-list">
            {fields.map((f, i) => (
              <section className="ops-field-editor" key={f.id}>
                <div className="ops-field-head">
                  <strong>السؤال {i + 1}</strong>
                  <div className="ops-actions">
                    <button
                      type="button"
                      className="ops-icon-button"
                      aria-label="نقل السؤال للأعلى"
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="ops-icon-button"
                      aria-label="نقل السؤال للأسفل"
                      disabled={i === fields.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="ops-icon-button"
                      aria-label="حذف السؤال"
                      onClick={() =>
                        setFields(
                          fields
                            .filter((x) => x.id !== f.id)
                            .map((x) =>
                              x.condition?.fieldId === f.id
                                ? { ...x, condition: undefined }
                                : x,
                            ),
                        )
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <div className="ops-form-grid">
                  <label>
                    نص السؤال
                    <input
                      value={f.label}
                      onChange={(e) => update(f.id, { label: e.target.value })}
                      required
                      maxLength={200}
                    />
                  </label>
                  <label>
                    نوع الإجابة
                    <select
                      value={f.type}
                      onChange={(e) =>
                        update(f.id, { type: e.target.value as Field["type"] })
                      }
                    >
                      {Object.entries(fieldLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {["select", "multiselect"].includes(f.type) && (
                    <label className="wide">
                      الخيارات، خيار بكل سطر
                      <textarea
                        rows={3}
                        value={f.options.join("\n")}
                        onChange={(e) =>
                          update(f.id, { options: e.target.value.split("\n") })
                        }
                        onBlur={() =>
                          update(f.id, {
                            options: [
                              ...new Set(
                                f.options.map((s) => s.trim()).filter(Boolean),
                              ),
                            ],
                          })
                        }
                        required
                      />
                    </label>
                  )}
                  <label className="ops-check-row">
                    <input
                      type="checkbox"
                      checked={f.required}
                      onChange={(e) =>
                        update(f.id, { required: e.target.checked })
                      }
                    />
                    الإجابة مطلوبة
                  </label>
                  <label>
                    متى يظهر السؤال؟
                    <select
                      value={f.condition?.fieldId || ""}
                      onChange={(e) =>
                        update(f.id, {
                          condition: e.target.value
                            ? { fieldId: e.target.value, equals: "" }
                            : undefined,
                        })
                      }
                    >
                      <option value="">يظهر دائماً</option>
                      {fields
                        .slice(0, i)
                        .filter((x) =>
                          ["select", "multiselect", "text"].includes(x.type),
                        )
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            حسب إجابة: {x.label || "سؤال سابق"}
                          </option>
                        ))}
                    </select>
                  </label>
                  {f.condition && (
                    <label>
                      يظهر عندما تكون الإجابة
                      <input
                        value={f.condition.equals}
                        required
                        maxLength={200}
                        onChange={(e) =>
                          update(f.id, {
                            condition: {
                              ...f.condition!,
                              equals: e.target.value,
                            },
                          })
                        }
                      />
                    </label>
                  )}
                </div>
              </section>
            ))}
          </div>
          <div className="ops-actions">
            <button
              type="button"
              className="ops-button"
              disabled={fields.length >= 40}
              onClick={() =>
                setFields([
                  ...fields,
                  {
                    id: crypto.randomUUID(),
                    label: "",
                    type: "text",
                    required: true,
                    options: [],
                  },
                ])
              }
            >
              <Plus size={16} />
              إضافة سؤال
            </button>
            <button
              className="ops-button primary"
              disabled={m.busy || !projects.length}
            >
              <Save size={16} />
              {m.busy ? "جارٍ الحفظ…" : "حفظ النموذج"}
            </button>
          </div>
        </form>
      )}
    </>
  );
}
export function FormDetails({ id }: { id: string }) {
  const r = useResource<{
      form: OpsForm;
      canManage: boolean;
      submission: { id: string; created_at: string } | null;
    }>(`/forms/${id}`),
    m = useMutation(r.reload),
    [answers, setAnswers] = useState<Record<string, Answer>>({}),
    [copied, setCopied] = useState("");
  if (r.loading && !r.data) return <Loading />;
  if (!r.data) return <Feedback error={r.error} />;
  const { form: f, canManage, submission } = r.data;
  return (
    <>
      <Feedback error={r.error || m.error} message={m.message || copied} />
      <div className="ops-toolbar">
        <Link className="ops-button" to="/operations/forms">
          كل النماذج
        </Link>
        {canManage && (
          <Link className="ops-button" to={`/operations/forms/${id}/edit`}>
            تعديل النموذج
          </Link>
        )}
        <Link className="ops-button" to={`/forms/${id}`}>
          فتح صفحة التعبئة
        </Link>
        {f.status === "published" && (
          <button
            className="ops-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  `${location.origin}/forms/${id}`,
                );
                setCopied("تم نسخ الرابط العام للمنتسبين وغير المنتسبين.");
              } catch {
                setCopied("يمكنك نسخ الرابط من صفحة التعبئة.");
              }
            }}
          >
            نسخ رابط المشاركة
          </button>
        )}
      </div>
      <header>
        <div className="ops-row-title">
          <h2>{f.title}</h2>
          <Status value={f.status} />
        </div>
        <p className="ops-prose">{f.description}</p>
      </header>
      {canManage ? (
        <FormResults id={id} />
      ) : submission ? (
        <div className="ops-message">
          تم استلام ردك بتاريخ {date(submission.created_at)}. شكراً لمشاركتك.
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await m.run(
              () =>
                opsSend(`/forms/${id}/submit`, { version: f.version, answers }),
              "تم إرسال ردك بنجاح.",
            );
          }}
        >
          <FormQuestions
            fields={f.fields}
            answers={answers}
            setAnswers={setAnswers}
          />
          <button
            className="ops-button primary"
            disabled={m.busy || f.status !== "published"}
          >
            إرسال الإجابات
          </button>
        </form>
      )}
    </>
  );
}
