import { useNow } from '../../../hooks/useNow'
import { useSearchParams } from "react-router-dom";
import { useState } from "react";
import { getStoredUser } from "../../../utils/auth";
import { opsSend, exportCsv, type Hours } from "../../../api/operations";
import {
  useResource,
  useMutation,
  Feedback,
  Empty,
  Loading,
  Status,
  Review,
} from "./shared";
export function HoursPage() {
  const now = useNow();
  const [params] = useSearchParams();
  const r = useResource<{ hours: Hours[] }>("/hours"),
    impact = useResource<{ approved_minutes: number }>("/impact"),
    days = useResource<{
      days: { id: string; title: string; starts_at: string; ends_at: string }[];
    }>("/hours/eligible"),
    m = useMutation(r.reload),
    [creating, setCreating] = useState(!!params.get("day"));
  const eligible =
    days.data?.days.filter(
      (s) =>
        Date.parse(s.ends_at) < now &&
        !r.data?.hours.some(
          (h) => h.shift_id === s.id && h.status !== "rejected",
        ),
    ) || [];
  const approved = r.data?.hours.filter((h) => h.status === "approved") || [];
  return (
    <>
      <Feedback error={r.error || impact.error || m.error} message={m.message} />
      <div className="ops-toolbar">
        <p>تسجيل المشاركة، ثم مراجعتها واعتمادها من مسؤول آخر۔</p>
        <button
          className="ops-button primary"
          onClick={() => setCreating(!creating)}
        >
          تسجيل ساعات
        </button>
        <button
          className="ops-button"
          onClick={() =>
            exportCsv("volunteer-hours.csv", [
              ["العضو", "المشاركة", "الدقائق", "الحالة", "ملاحظة المراجع"],
              ...(r.data?.hours || []).map((h) => [
                h.display_name,
                h.title,
                h.minutes,
                h.status,
                h.review_note,
              ]),
            ])
          }
        >
          تصدير السجل
        </button>
      </div>
      {creating && (
        <form
          className="ops-editor"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (
              await m.run(() =>
                opsSend("/hours", {
                  shiftId: f.get("shift"),
                  minutes: Math.round(Number(f.get("hours")) * 60),
                  note: String(f.get("note")),
                }),
              )
            )
              setCreating(false);
          }}
        >
          <h2>ساعات مشاركة مكتملة</h2>
          {!eligible.length ? (
            <Empty>
              لا توجد أيام تطوع أكّدت الإدارة حضورك فيها وطلبت تسجيل ساعاتها
              بعد۔ الساعات المرفوضة يمكن إعادة تقديمها من هنا۔
            </Empty>
          ) : (
            <>
              <div className="ops-form-grid">
                <label>
                  المشاركة
                  <select
                    name="shift"
                    required
                    defaultValue={params.get("day") || undefined}
                    key={eligible.map((s) => s.id).join(",")}
                  >
                    {eligible.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  عدد ساعات التطوع
                  <input
                    type="number"
                    name="hours"
                    min={0.25}
                    max={24}
                    step={0.25}
                    required
                    defaultValue={1}
                  />
                </label>
                <label className="wide">
                  ماذا أنجزت؟
                  <textarea name="note" required maxLength={2000} rows={3} />
                </label>
              </div>
              <button className="ops-button primary" disabled={m.busy}>
                إرسال للاعتماد
              </button>
            </>
          )}
        </form>
      )}
      <p className="ops-summary-line">
        ساعات تطوعك الكاملة المعتمدة، من التطوع والمهام:{" "}
        <strong>
          {impact.data ? (impact.data.approved_minutes / 60).toFixed(1) : "…"}
        </strong>
      </p>
      <p className="ops-summary-line">
        إجمالي ساعات المشاركين المعتمدة في السجلات الظاهرة:{" "}
        <strong>
          {(approved.reduce((n, h) => n + h.minutes, 0) / 60).toFixed(1)}
        </strong>
      </p>
      {r.data?.hours.some(h => h.membership_number !== getStoredUser()?.membershipNumber) && (
        <p>يتضمن هذا السجل ساعات الأعضاء الذين تشرف على مشاركاتهم. تظهر في الرئيسية ساعات تطوعك الشخصية المعتمدة فقط.</p>
      )}
      {r.loading && !r.data ? (
        <Loading />
      ) : !r.data?.hours.length ? (
        <Empty>
          السجل فارغ حالياً۔ ابدأ بمشاركة مؤكدة، وبعد انتهائها سجّل ساعاتك۔
        </Empty>
      ) : (
        <div className="ops-list">
          {r.data.hours.map((h) => (
            <article className="ops-list-row" key={h.id}>
              <div className="ops-row-main">
                <div className="ops-row-title">
                  <h3>{h.title}</h3>
                  <Status value={h.status} />
                </div>
                <p>
                  {h.display_name} · {(h.minutes / 60).toFixed(1)} ساعة
                </p>
                <p className="ops-prose">{h.note}</p>
                {h.review_note && (
                  <p className="ops-review-note">
                    ملاحظة المسؤول: {h.review_note}
                  </p>
                )}
              </div>
              {h.status === "pending" &&
                !!h.can_manage &&
                h.membership_number !== getStoredUser()?.membershipNumber && (
                  <Review
                    endpoint={`/hours/${h.id}/review`}
                    reload={r.reload}
                  />
                )}{" "}
              {h.status === "approved" && (
                <a
                  className="ops-button"
                  target="_blank"
                  rel="noreferrer"
                  href={`/operations/certificate/${h.certificate_token}`}
                >
                  عرض الشهادة
                </a>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
