import { opsSend, type Preferences } from "../../api/operations";
import {
  useResource,
  useMutation,
  Feedback,
} from "../../pages/dashboard/operations/shared";
export function NotificationPreferences() {
  const r = useResource<{ preferences: Preferences }>("/notifications"),
    m = useMutation(r.reload);
  return (
    <div className="ops-workspace" style={{ border: 0 }}>
      <Feedback error={r.error || m.error} message={m.message} />
      {r.data && (
        <form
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
          {(
            [
              ["in_app", "داخل المنصة"],
              ["telegram", "تلغرام"],
              ["email", "البريد الإلكتروني"],
              ["reminders", "تذكيرات المواعيد"],
            ] as const
          ).map(([key, label]) => (
            <label className="settings-row ops-check-row" key={key}>
              <input
                type="checkbox"
                name={key}
                defaultChecked={!!r.data?.preferences[key]}
              />
              {label}
            </label>
          ))}
          <p className="settings-note">
            التفضيلات محفوظة بحسابك۔ تعمل إشعارات القرارات والمهام وفرص التطوع۔
            بالبيئة المحلية يبقى الإرسال الخارجي محظوراً حتى ربط خدمات فعلية
            ببيئة منفصلة۔
          </p>
          <button className="ops-button primary" disabled={m.busy}>
            حفظ التفضيلات
          </button>
        </form>
      )}
    </div>
  );
}
