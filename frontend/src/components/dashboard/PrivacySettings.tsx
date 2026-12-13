import { useEffect, useState } from "react";
import { apiGetJson, apiPutJson } from "../../api/client";
type Privacy = {
  phone_public: number | boolean;
  email_public: number | boolean;
  photo_public: number | boolean;
};
export function PrivacySettings() {
  const [value, setValue] = useState<Privacy | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    setMessage("");
    apiGetJson<Privacy>("/engagement/privacy")
      .then((p) => {
        if (live) setValue(p);
      })
      .catch(() => {
        if (live) setMessage("تعذّر تحميل خيارات الخصوصية.");
      });
    return () => {
      live = false;
    };
  }, [version]);
  return (
    <section className="settings-panel">
      <h2>من يمكنه رؤية معلوماتي؟</h2>
      <p className="mb-4 text-sm leading-7 text-slate-600">
        «ظاهر للأعضاء» يعني أعضاء المنصّة المسجّلين۔ عند اختيار «خاص»، لا يرى
        المعلومة سوى صاحب الحساب والإدارة المخوّلة۔ الاسم ورقم العضوية وساعات التطوّع
        والأوسمة تبقى ظاهرة للأعضاء۔
      </p>
      {value ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMessage("");
            try {
              await apiPutJson("/engagement/privacy", {
                phone_public: !!value.phone_public,
                email_public: !!value.email_public,
                photo_public: !!value.photo_public,
              });
              setMessage("تم حفظ خيارات الخصوصية.");
            } catch {
              setMessage("تعذّر الحفظ. حاول مجدداً.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {(
            [
              ["phone_public", "رقم الهاتف"],
              ["email_public", "البريد الإلكتروني"],
              ["photo_public", "الصورة الشخصية"],
            ] as const
          ).map(([field, label]) => (
            <label className="settings-row" key={field}>
              <span className="text-sm font-semibold">{label}</span>
              <select
                disabled={busy}
                value={value[field] ? "public" : "private"}
                onChange={(e) =>
                  setValue({ ...value, [field]: e.target.value === "public" })
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="private">خاص</option>
                <option value="public">ظاهر للأعضاء</option>
              </select>
            </label>
          ))}
          <button className="ops-button primary mt-4" disabled={busy}>
            {busy ? "جارٍ الحفظ…" : "حفظ الخصوصية"}
          </button>
        </form>
      ) : (
        <button className="ops-button" onClick={() => setVersion((v) => v + 1)}>
          تحميل الخيارات
        </button>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm text-slate-700">
          {message}
        </p>
      )}
    </section>
  );
}
