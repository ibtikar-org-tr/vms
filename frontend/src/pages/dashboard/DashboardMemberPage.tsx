import { Link, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { apiGetJson } from "../../api/client";
import {
  AchievementCollection,
  type EngagementMember,
} from "../../components/dashboard/AchievementsPanel";
export function DashboardMemberPage() {
  const { membershipNumber } = useParams(),
    [loadedMember, setMember] = useState<EngagementMember | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    apiGetJson<EngagementMember>(
      `/engagement/members/${encodeURIComponent(membershipNumber || "")}`,
    )
      .then((m) => {
        if (live) { setMember(m); setError(""); }
      })
      .catch(() => {
        if (live) setError("تعذّر فتح ملف العضو.");
      });
    return () => {
      live = false;
    };
  }, [membershipNumber]);
  const member = loadedMember?.membershipNumber === membershipNumber ? loadedMember : null;
  return (
    <section className="catalog-page space-y-6">
      <Link to="/community" className="text-sm font-semibold text-emerald-800">
        العودة إلى المجتمع
      </Link>
      {error ? (
        <p role="alert">{error}</p>
      ) : !member ? (
        <p>جارٍ تحميل ملف العضو…</p>
      ) : (
        <>
          <header className="flex flex-wrap items-center gap-4 border-b border-slate-200 pb-5">
            {member.profilePictureUrl && (
              <img
                src={member.profilePictureUrl}
                alt=""
                className="size-20 rounded-full object-cover"
              />
            )}
            <div>
              <h1 className="workspace-section-title">{member.name}</h1>
              <p className="mt-2 text-sm text-slate-600">
                {member.roleLabel} · رقم العضوية{" "}
                <bdi>{member.membershipNumber}</bdi>
              </p>
              <p className="mt-2 font-semibold text-emerald-800">
                {(member.metrics.minutes / 60).toLocaleString("en-GB", {
                  maximumFractionDigits: 2,
                })}{" "}
                ساعة تطوّع كاملة معتمدة
              </p>
            </div>
          </header>
          {(member.email || member.phoneNumber) && (
            <section className="flex flex-wrap gap-6 text-sm">
              {member.email && (
                <p>
                  البريد الإلكتروني: <bdi>{member.email}</bdi>
                </p>
              )}
              {member.phoneNumber && (
                <p>
                  رقم الهاتف: <bdi>{member.phoneNumber}</bdi>
                </p>
              )}
            </section>
          )}
          <AchievementCollection member={member} />
        </>
      )}
    </section>
  );
}
