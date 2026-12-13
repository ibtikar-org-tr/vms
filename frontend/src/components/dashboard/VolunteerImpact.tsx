import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import { opsGet } from "../../api/operations";

type Impact = {
  approved_minutes: number;
  task_minutes: number;
  shift_minutes: number;
  approved_tasks: number;
};
const hours = (minutes: number) =>
  (minutes / 60).toLocaleString("en-GB", { maximumFractionDigits: 2 });

export function VolunteerImpact() {
  const [data, setData] = useState<Impact | null>(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () => {
      void opsGet<Impact>("/impact")
        .then((value) => {
          if (live) {
            setData(value);
            setError(false);
          }
        })
        .catch(() => {
          if (live) setError(true);
        });
    };
    load();
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
    };
  }, [version]);
  return (
    <section
      id="volunteer-impact"
      aria-label="ساعات التطوع الكاملة"
      className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="inline-flex items-center gap-2 text-base font-bold text-slate-900">
            <Clock3 className="h-5 w-5 text-emerald-800" aria-hidden />
            ساعات التطوع الكاملة
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            من ضمنها: التطوع والمهام
          </p>
        </div>
        {data && !error && (
          <p className="text-sm text-slate-700">
            <strong className="text-xl text-emerald-800">
              <bdi>{hours(data.approved_minutes)}</bdi>
            </strong>{" "}
            ساعة تطوّع معتمدة
          </p>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-slate-700">
          تعذّر تحديث ساعات التطوّع۔{" "}
          <button
            type="button"
            className="font-semibold text-emerald-800 underline"
            onClick={() => setVersion((v) => v + 1)}
          >
            إعادة المحاولة
          </button>
        </p>
      ) : !data ? (
        <p className="mt-3 text-sm text-slate-600">
          جارٍ تحميل الساعات المعتمدة…
        </p>
      ) : (
        <>
          <dl className="mt-4 text-sm">
            <div>
              <dt className="text-slate-600">المهام المنجزة والمعتمدة</dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {data.approved_tasks}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-xs leading-6 text-slate-600">
            تُحتسب ساعاتك بعد موافقة الإدارة فقط۔ الإنجازات بانتظار المراجعة أو
            المُعادة للتعديل لا تدخل في الإجمالي، والأرشفة تحفظ ساعات الإنجاز
            المعتمد۔
          </p>
        </>
      )}
    </section>
  );
}
