import type { VolunteerWarning } from "../../../api/operations";
import { date } from "./shared";
export function VolunteerWarnings({
  warnings,
}: {
  warnings?: VolunteerWarning[];
}) {
  if (!warnings?.length) return null;
  return (
    <details className="ops-review-note">
      <summary className="font-semibold">
        القائمة السوداء وملاحظات الغياب — للإدارة فقط ({warnings.length})
      </summary>
      <p>هذه معلومات للمراجعة؛ القرار في الطلب الحالي يرجع لإدارته.</p>
      {warnings.map((w) => (
        <div key={w.id} className="mt-3 border-t border-emerald-900/10 pt-2">
          <p>
            فرصة التطوع: {w.title} · {date(w.starts_at)}
          </p>
          <p>أضيفت بواسطة: {w.flagged_by_name || "الاسم غير متاح"}</p>
          <p>
            السبب:{" "}
            {w.review_note ||
              (w.status === "expired"
                ? "لم يرد على نموذج العذر خلال ثلاثة أيام."
                : "عذر غير معتمد إدارياً.")}
          </p>
        </div>
      ))}
    </details>
  );
}
