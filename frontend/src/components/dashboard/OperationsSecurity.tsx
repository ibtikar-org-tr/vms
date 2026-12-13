import { useState } from "react";
import QRCode from "qrcode";
import { opsSend } from "../../api/operations";
import {
  useResource,
  useMutation,
  Feedback,
  date,
} from "../../pages/dashboard/operations/shared";

export function OperationsSecurity() {
  const r = useResource<{ enabled: boolean; recoveryCodes: number }>(
      "/security",
    ),
    sessions = useResource<{
      sessions: { id: string; created_at: string; is_current: boolean }[];
      notice: string;
    }>("/sessions"),
    m = useMutation(() => {
      r.reload();
      sessions.reload();
    }),
    [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null),
    [qr, setQr] = useState(""),
    [codes, setCodes] = useState<string[]>([]),
    [opened, setOpened] = useState(false);
  return (
    <div className="ops-security" dir="rtl">
      <Feedback
        error={r.error || sessions.error || m.error}
        message={m.message}
      />
      <div className="settings-row">
        <div>
          <h3>المصادقة الثنائية</h3>
          <p>
            {r.data?.enabled
              ? "مفعّلة۔ يطلب تسجيل الدخول رمز التطبيق أو رمز استرداد۔"
              : "حماية إضافية باستخدام تطبيق مصادقة، مع رموز استرداد۔"}
          </p>
        </div>
        <button className="ops-button" onClick={() => setOpened(!opened)}>
          {opened
            ? "إغلاق"
            : r.data?.enabled
              ? "إدارة الحماية"
              : "تفعيل الحماية"}
        </button>
      </div>
      {opened && (
        <div className="ops-editor">
          {!r.data?.enabled && !setup && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const password = String(
                  new FormData(e.currentTarget).get("password"),
                );
                await m.run(async () => {
                  const result = await opsSend<{ secret: string; uri: string }>(
                    "/security/setup",
                    { password },
                  );
                  setSetup(result);
                  setQr(
                    await QRCode.toDataURL(result.uri, {
                      width: 180,
                      margin: 1,
                    }),
                  );
                }, "امسح الرمز بتطبيق المصادقة ثم أكّد الرمز۔");
              }}
            >
              <label>
                كلمة المرور الحالية
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <button className="ops-button primary" disabled={m.busy}>
                تجهيز تطبيق المصادقة
              </button>
            </form>
          )}
          {setup && (
            <>
              <img
                src={qr}
                width={180}
                height={180}
                alt="رمز إعداد تطبيق المصادقة"
              />
              <p className="ops-muted">
                إذا لم تستطع المسح، أدخل هذا المفتاح يدوياً بتطبيق المصادقة۔
                تنتهي مهلة الإعداد بعد عشر دقائق۔
              </p>
              <code dir="ltr" className="ops-secret">
                {setup.secret}
              </code>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const code = String(
                    new FormData(e.currentTarget).get("code"),
                  );
                  await m.run(async () => {
                    const result = await opsSend<{ codes: string[] }>(
                      "/security/confirm",
                      { code },
                    );
                    setCodes(result.codes);
                    setSetup(null);
                    setQr("");
                  }, "تم تفعيل المصادقة الثنائية۔ احفظ رموز الاسترداد بمكان آمن۔");
                }}
              >
                <label>
                  الرمز الظاهر بالتطبيق
                  <input
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    required
                  />
                </label>
                <button className="ops-button primary" disabled={m.busy}>
                  تأكيد التفعيل
                </button>
              </form>
            </>
          )}
          {!!codes.length && (
            <div>
              <h3>رموز الاسترداد — تظهر مرة واحدة</h3>
              <p className="ops-muted">
                كل رمز يُستخدم مرة واحدة عند فقدان التطبيق۔ احفظها قبل إغلاق
                الصفحة۔
              </p>
              <pre dir="ltr" className="ops-recovery">
                {codes.join("\n")}
              </pre>
              <button
                className="ops-button"
                onClick={() => {
                  const url = URL.createObjectURL(
                      new Blob([codes.join("\n")], { type: "text/plain" }),
                    ),
                    a = document.createElement("a");
                  a.href = url;
                  a.download = "ibtikar-recovery-codes.txt";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                تنزيل رموز الاسترداد
              </button>
            </div>
          )}
          {r.data?.enabled && !codes.length && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                await m.run(
                  () =>
                    opsSend("/security/disable", {
                      password: f.get("password"),
                      code: f.get("code"),
                    }),
                  "تم إلغاء المصادقة الثنائية۔",
                );
              }}
            >
              <p className="ops-muted">
                رموز الاسترداد المتبقية: {r.data.recoveryCodes}۔ إلغاء الحماية
                يحتاج كلمة المرور ورمزاً صالحاً۔
              </p>
              <label>
                كلمة المرور الحالية
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <label>
                رمز المصادقة أو الاسترداد
                <input
                  name="code"
                  autoComplete="one-time-code"
                  required
                  maxLength={30}
                  dir="ltr"
                />
              </label>
              <button className="ops-button" disabled={m.busy}>
                إلغاء المصادقة الثنائية
              </button>
            </form>
          )}
        </div>
      )}
      <div className="settings-row">
        <div>
          <h3>جلسات الدخول</h3>
          <p>{sessions.data?.notice}</p>
        </div>
        <button className="ops-button" onClick={sessions.reload}>
          تحديث
        </button>
      </div>
      <div className="ops-session-list">
        {sessions.data?.sessions.map((s, i) => (
          <div className="ops-session" key={s.id}>
            <div>
              <strong className={s.is_current ? "text-emerald-800" : undefined}>
                {s.is_current
                  ? "الجلسة الحالية — هذا الجهاز"
                  : `جلسة دخول ${i + 1}`}
              </strong>
              <p>بدأت: {date(s.created_at)}</p>
            </div>
            {!s.is_current && (
              <button
                className="ops-button"
                disabled={m.busy}
                onClick={() =>
                  m.run(
                    () => opsSend(`/sessions/${s.id}/revoke`),
                    "تم إنهاء الجلسة الأخرى۔",
                  )
                }
              >
                إنهاء الجلسة
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
