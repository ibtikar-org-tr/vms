import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CommunityAdminTools } from "../../components/dashboard/community/CommunityAdminTools";
import { Medal } from "lucide-react";
import { apiGetJson } from "../../api/client";
import type { EngagementMember } from "../../components/dashboard/AchievementsPanel";
import "../../components/dashboard/achievements.css";
const hours = (m: EngagementMember) =>
  (m.metrics.minutes / 60).toLocaleString("en-GB", {
    maximumFractionDigits: 2,
  });
export function DashboardCommunityPage() {
  const [data, setData] = useState<{
      members: EngagementMember[];
      leaders: EngagementMember[];
      total: number;
    } | null>(null),
    [query, setQuery] = useState(""),
    [offset, setOffset] = useState(0),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void apiGetJson<NonNullable<typeof data>>(
        `/engagement/community?q=${encodeURIComponent(query)}&offset=${offset}`,
      )
        .then((value) => {
          if (live) setData(value);
        })
        .catch(() => {
          if (live)
            setError("تعذّر تحميل المجتمع. أعد فتح الصفحة للمحاولة مجدداً.");
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, offset]);
  return (
    <section className="catalog-page">
      <h1 className="workspace-section-title">المجتمع</h1>
      <p className="mt-2 text-sm text-slate-600">
        أثر مشاركتكم بالساعات المعتمدة۔ افتح ملف أي عضو للاطّلاع على أوسمته
        ومساهماته۔
      </p>
      <CommunityAdminTools />
      {!!data?.leaders.length && (
        <div
          className="community-leaders"
          aria-label="المراكز الثلاثة حسب الساعات المعتمدة"
        >
          {data.leaders.map((m, i) => (
            <Link
              key={m.membershipNumber}
              to={`/members/${m.membershipNumber}`}
            >
              <Medal size={30} color={["#a77b20", "#687c8a", "#a36941"][i]} />
              <h3>
                {["المركز الأول", "المركز الثاني", "المركز الثالث"][i]} ·{" "}
                {m.name}
              </h3>
              <p>{hours(m)} ساعة معتمدة</p>
            </Link>
          ))}
        </div>
      )}
      <label className="mt-5 block text-sm font-semibold">
        البحث عن عضو
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOffset(0);
          }}
          placeholder="اسم العضو أو رقم العضوية"
          className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
      </label>
      {error && (
        <p role="alert" className="mt-4 text-red-700">
          {error}
        </p>
      )}
      {loading ? (
        <p className="py-6 text-sm text-slate-600">جارٍ تحميل الأعضاء…</p>
      ) : (
        <div className="community-members">
          {data?.members.map((m) => (
            <Link
              className="community-person"
              key={m.membershipNumber}
              to={`/members/${m.membershipNumber}`}
            >
              <div>
                <h3>{m.name}</h3>
                <p>
                  {m.roleLabel} · رقم العضوية {m.membershipNumber}
                </p>
                <p>
                  <strong className="text-emerald-800">{hours(m)}</strong> ساعة
                  تطوّع كاملة
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-800">
                زيارة الملف
              </span>
            </Link>
          ))}
          {!data?.members.length && (
            <p className="py-5 text-sm">لا يوجد أعضاء يطابقون البحث.</p>
          )}
        </div>
      )}
      {!!data && data.total > 50 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <button
            className="ops-button"
            disabled={offset === 0 || loading}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            السابق
          </button>
          <span>عدد الأعضاء: {data.total}</span>
          <button
            className="ops-button"
            disabled={offset + 50 >= data.total || loading}
            onClick={() => setOffset(offset + 50)}
          >
            التالي
          </button>
        </div>
      )}
    </section>
  );
}
