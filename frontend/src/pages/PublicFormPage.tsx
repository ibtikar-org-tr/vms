import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { fetchPublicJson, apiPostJson } from "../api/client";
import { opsSend, type OpsForm } from "../api/operations";
import { getStoredUser } from "../utils/auth";
import { FormQuestions } from "./dashboard/operations/Forms";
import "./dashboard/operations/form-results.css";
export function PublicFormPage() {
  const { id } = useParams(),
    [form, setForm] = useState<OpsForm | null>(null),
    [answers, setAnswers] = useState<Record<string, string | string[]>>({}),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false),
    [website, setWebsite] = useState("");
  const member = getStoredUser();
  const [fallbackKey] = useState(() => crypto.randomUUID());
  useEffect(() => {
    let active = true;
    setForm(null);
    setError("");
    setSent(false);
    setAnswers({});
    fetchPublicJson<{ form: OpsForm }>(
      `/public/forms/${encodeURIComponent(id || "")}`,
    )
      .then((d) => {
        if (active) setForm(d.form);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id]);
  return (
    <main className="public-form-page" dir="rtl">
      <header className="public-form-brand">
        <img src="/logo-ivory.svg" width="30" height="30" alt="" />
        <span>تجمّع إبتكار</span>
      </header>
      <section className="ops-workspace">
        <div className="ops-content">
          {error && (
            <p role="alert" className="ops-message error">
              {error}
            </p>
          )}
          {!form ? (
            !error && <p role="status">جارٍ تحميل النموذج…</p>
          ) : sent ? (
            <div className="public-form-success" role="status">
              <h1>وصلت إجابتك، شكراً لمشاركتك</h1>
              <p>تم حفظ ردك وإرساله لإدارة النموذج.</p>
            </div>
          ) : (
            <>
              <h1>{form.title}</h1>
              <p className="ops-prose">{form.description}</p>
              <p className="ops-muted">
                هذا النموذج متاح للمنتسبين وغير المنتسبين. الردود تظهر لإدارة
                المشروع فقط.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy) return;
                  setBusy(true);
                  setError("");
                  try {
                    if (member) {
                      await opsSend(`/forms/${id}/submit`, {
                        version: form.version,
                        answers,
                      });
                    } else {
                      let submissionKey = "";
                      try {
                        submissionKey =
                          localStorage.getItem(`ibtikar.guest-form.${id}`) ||
                          "";
                      } catch { /* Browser storage may be unavailable; server submission remains available. */ }
                      if (!submissionKey) {
                        submissionKey = fallbackKey;
                        try {
                          localStorage.setItem(
                            `ibtikar.guest-form.${id}`,
                            submissionKey,
                          );
                        } catch { /* Browser storage may be unavailable; server submission remains available. */ }
                      }
                      await apiPostJson(
                        `/public/forms/${id}/submit`,
                        {
                          version: form.version,
                          answers,
                          guest_name: name,
                          submission_key: submissionKey,
                          website,
                        },
                        { auth: false },
                      );
                    }
                    setSent(true);
                    setAnswers({});
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "تعذّر الإرسال. حاول مجدداً.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {!member && (
                  <label className="public-form-guest">
                    اسم المشارك
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      minLength={2}
                      maxLength={150}
                      autoComplete="name"
                      required
                    />
                    <small>
                      حتى تعرف الإدارة صاحب الرد. لا تحتاج إلى إنشاء حساب.
                    </small>
                  </label>
                )}
                <div className="form-honeypot" aria-hidden="true">
                  <label>
                    اترك هذا الحقل فارغاً
                    <input
                      tabIndex={-1}
                      autoComplete="off"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                    />
                  </label>
                </div>
                <FormQuestions
                  fields={form.fields}
                  answers={answers}
                  setAnswers={setAnswers}
                />
                <button className="ops-button primary" disabled={busy}>
                  {busy ? "جارٍ الإرسال…" : "إرسال الإجابات"}
                </button>
              </form>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
