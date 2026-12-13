import { useState } from "react";
import { MessageSquareText, Bug, Lightbulb, Send } from "lucide-react";
import { opsSend } from "../../../api/operations";
import {
  useResource,
  useMutation,
  Feedback,
  Empty,
  Loading,
  date,
} from "./shared";
import "./member-feedback.css";
const labels: Record<string, string> = {
  bug: "مشكلة تقنية",
  idea: "اقتراح تطوير",
  feedback: "ملاحظة عامة",
  new: "جديد",
  in_progress: "قيد المعالجة",
  resolved: "تمت المعالجة",
  dismissed: "مغلق",
};
type Item = {
  id: string;
  kind: string;
  subject: string;
  description: string;
  page_path: string;
  steps: string;
  expected: string;
  status: string;
  admin_note: string;
  display_name: string;
  membership_number: string;
  created_at: string;
};
export function MemberFeedback() {
  const access = useResource<{ can_manage: boolean }>("/feedback/access"),
    [inbox, setInbox] = useState(false),
    [kind, setKind] = useState("bug"),
    [receipt, setReceipt] = useState(""),
    m = useMutation();
  return (
    <>
      <div className="feedback-intro">
        <MessageSquareText size={28} />
        <div>
          <h2>ساعدنا على تحسين ابتكار</h2>
          <p>
            هل واجهت مشكلة أو لديك اقتراح؟ تصل رسالتك إلى صندوق خاص بالإدارة، ولا تظهر
            لبقية الأعضاء.
          </p>
        </div>
      </div>
      <Feedback error={access.error} />
      {access.data?.can_manage && (
        <div className="ops-toolbar">
          <button
            className={`ops-button ${!inbox ? "primary" : ""}`}
            onClick={() => setInbox(false)}
          >
            إرسال ملاحظة
          </button>
          <button
            className={`ops-button ${inbox ? "primary" : ""}`}
            onClick={() => setInbox(true)}
          >
            صندوق الإدارة
          </button>
        </div>
      )}
      {inbox && access.data?.can_manage ? (
        <FeedbackInbox />
      ) : receipt ? (
        <div className="feedback-receipt" role="status">
          <Send size={30} />
          <h2>وصلت رسالتك، شكراً لمساعدتك</h2>
          <p>تم حفظها في صندوق الإدارة الخاص.</p>
          <small>رقم المتابعة</small>
          <code dir="ltr">{receipt}</code>
          <button className="ops-button" onClick={() => setReceipt("")}>
            إرسال ملاحظة أخرى
          </button>
        </div>
      ) : (
        <form
          className="feedback-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            let id = "";
            const ok = await m.run(async () => {
              id = (
                await opsSend<{ id: string }>("/feedback", {
                  kind,
                  subject: f.get("subject"),
                  description: f.get("description"),
                  page_path: f.get("page_path"),
                  steps: f.get("steps") || "",
                  expected: f.get("expected") || "",
                })
              ).id;
            });
            if (ok) setReceipt(id);
          }}
        >
          <fieldset className="feedback-kinds">
            <legend>ما الذي تودّ إخبارنا به؟</legend>
            {(
              [
                ["bug", Bug],
                ["idea", Lightbulb],
                ["feedback", MessageSquareText],
              ] as const
            ).map(([value, Icon]) => (
              <label key={value} className={kind === value ? "selected" : ""}>
                <input
                  type="radio"
                  name="kind"
                  value={value}
                  checked={kind === value}
                  onChange={() => setKind(value)}
                />
                <Icon size={18} />
                {labels[value]}
              </label>
            ))}
          </fieldset>
          <label>
            عنوان مختصر
            <input
              name="subject"
              required
              minLength={3}
              maxLength={150}
              placeholder="مثلاً: تعذّر حفظ تعديل الملف الشخصي"
            />
          </label>
          <label>
            {kind === "bug" ? "ما المشكلة التي واجهتها؟" : "أخبرنا بالتفاصيل"}
            <textarea
              name="description"
              required
              minLength={10}
              maxLength={4000}
              rows={4}
            />
          </label>
          {kind === "bug" && (
            <div className="feedback-extra">
              <label>
                الخطوات التي سبقت المشكلة — اختياري
                <textarea
                  name="steps"
                  maxLength={2000}
                  rows={3}
                  placeholder="ما الصفحة التي فتحتها؟ وما الزر الذي ضغطت عليه؟"
                />
              </label>
              <label>
                ما النتيجة التي كنت تتوقعها؟ — اختياري
                <textarea name="expected" maxLength={2000} rows={3} />
              </label>
            </div>
          )}
          <label>
            مسار الصفحة — اختياري
            <input
              name="page_path"
              dir="ltr"
              maxLength={200}
              placeholder="/profile"
              pattern="/(?!/)[^?#]*"
            />
            <small>المسار فقط، بدون بيانات دخول أو معلومات حساسة.</small>
          </label>
          <Feedback {...m} />
          <button className="ops-button primary" disabled={m.busy}>
            <Send size={17} />
            {m.busy ? "جارٍ الإرسال…" : "إرسال للإدارة"}
          </button>
        </form>
      )}
    </>
  );
}
function FeedbackInbox() {
  const [filter, setFilter] = useState("new"),
    [offset, setOffset] = useState(0),
    r = useResource<{ items: Item[]; total: number }>(
      `/feedback?status=${filter}&offset=${offset}`,
    );
  return (
    <>
      <div className="ops-toolbar">
        <label>
          حالة الرسائل
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setOffset(0);
            }}
          >
            <option value="all">كل الرسائل</option>
            {["new", "in_progress", "resolved", "dismissed"].map((s) => (
              <option value={s} key={s}>
                {labels[s]}
              </option>
            ))}
          </select>
        </label>
        <p>صندوق خاص بالإدارة · {r.data?.total || 0} رسالة</p>
      </div>
      <Feedback error={r.error} />
      {r.loading && !r.data ? (
        <Loading />
      ) : !r.data?.items.length ? (
        <Empty>لا توجد رسائل بهذه الحالة.</Empty>
      ) : (
        <div className="ops-list">
          {r.data.items.map((item) => (
            <InboxItem key={item.id} item={item} reload={r.reload} />
          ))}
        </div>
      )}
      {!!r.data && r.data.total > 25 && (
        <div className="ops-toolbar">
          <button
            className="ops-button"
            disabled={!offset}
            onClick={() => setOffset(offset - 25)}
          >
            السابق
          </button>
          <button
            className="ops-button"
            disabled={offset + 25 >= r.data.total}
            onClick={() => setOffset(offset + 25)}
          >
            التالي
          </button>
        </div>
      )}
    </>
  );
}
function InboxItem({ item: r, reload }: { item: Item; reload: () => void }) {
  const m = useMutation(reload);
  return (
    <article className="feedback-inbox-item">
      <details>
        <summary>
          <strong>{r.subject}</strong>
          <span>
            {labels[r.kind]} · {labels[r.status]}
          </span>
        </summary>
        <p>
          {r.display_name} · رقم العضوية: {r.membership_number} ·{" "}
          {date(r.created_at)}
        </p>
        <p className="ops-prose">{r.description}</p>
        {r.page_path && <p dir="ltr">{r.page_path}</p>}
        {r.steps && (
          <>
            <h4>خطوات حدوث المشكلة</h4>
            <p className="ops-prose">{r.steps}</p>
          </>
        )}
        {r.expected && (
          <>
            <h4>النتيجة المتوقعة</h4>
            <p className="ops-prose">{r.expected}</p>
          </>
        )}
        <form
          className="ops-review"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void m.run(() =>
              opsSend(`/feedback/${r.id}/review`, {
                status: f.get("status"),
                note: f.get("note"),
              }),
            );
          }}
        >
          <label>
            حالة المتابعة
            <select name="status" defaultValue={r.status}>
              {["new", "in_progress", "resolved", "dismissed"].map((s) => (
                <option value={s} key={s}>
                  {labels[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            ملاحظة داخلية للإدارة
            <textarea
              name="note"
              required
              minLength={3}
              maxLength={2000}
              rows={2}
              defaultValue={r.admin_note}
            />
          </label>
          <button className="ops-button primary" disabled={m.busy}>
            حفظ المتابعة
          </button>
          <Feedback {...m} />
        </form>
      </details>
    </article>
  );
}
