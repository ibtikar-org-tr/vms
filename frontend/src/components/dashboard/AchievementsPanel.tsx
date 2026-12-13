import { useEffect, useState } from "react";
import {
  Award,
  CalendarDays,
  Clock3,
  Flame,
  Gem,
  Heart,
  HeartHandshake,
  Layers,
  Sparkles,
  Trophy,
} from "lucide-react";
import { apiGetJson } from "../../api/client";
import "./achievements.css";
export type Achievement = {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  earned: boolean;
  icon: string;
  tier: string;
  metric?: string;
};
export type EngagementMember = {
  membershipNumber: string;
  name: string;
  roleLabel: string;
  rank: number;
  metrics: {
    minutes: number;
    participations: number;
    days: number;
    projects: number;
    months: number;
  };
  badges: Achievement[];
  podium: { rank: number; tier: string; title: string } | null;
  email?: string | null;
  phoneNumber?: string | null;
  profilePictureUrl?: string | null;
};
const icons: Record<string, typeof Award> = {
  heart: Heart,
  hands: HeartHandshake,
  calendar: CalendarDays,
  clock: Clock3,
  flame: Flame,
  award: Award,
  gem: Gem,
  layers: Layers,
  spark: Sparkles,
};
export function AchievementCollection({
  member,
}: {
  member: EngagementMember;
}) {
  return (
    <section className="achievement-section">
      <h2>الأوسمة والإنجازات</h2>
      <p className="text-sm leading-6 text-slate-600">
        تُحتسب المشاركات والساعات المعتمدة فقط۔ اليوم هو تاريخ مختلف فيه إنجاز
        معتمد، بتوقيت التجمّع۔
      </p>
      {member.podium && (
        <p className="achievement-podium" data-tier={member.podium.tier}>
          <Trophy size={23} />
          {member.podium.title} في ساعات التطوّع المعتمدة{" "}
          <span className="text-xs">الترتيب الحالي</span>
        </p>
      )}
      <div className="achievement-grid">
        {member.badges.map((badge) => {
          const Icon = icons[badge.icon] || Award;
          return (
            <article
              key={badge.id}
              className="achievement-item"
              data-earned={badge.earned}
            >
              <span
                className="achievement-medal"
                data-tier={badge.tier}
                data-kind={badge.icon}
              >
                <Icon size={29} strokeWidth={1.6} />
              </span>
              <div>
                <h3>{badge.title}</h3>
                <p>{badge.description}</p>
                <span className="achievement-state">
                  {badge.earned
                    ? "مكتسب"
                    : `التقدّم: ${badge.metric === "minutes" ? badge.progress / 60 : badge.progress} من ${badge.metric === "minutes" ? badge.target / 60 : badge.target}${badge.metric === "minutes" ? " ساعة" : ""}`}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
export function AchievementsPanel({
  membershipNumber,
}: {
  membershipNumber: string;
}) {
  const [member, setMember] = useState<EngagementMember | null>(null),
    [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    apiGetJson<EngagementMember>(
      `/engagement/members/${encodeURIComponent(membershipNumber)}`,
    )
      .then((m) => {
        if (live) {
          setMember(m);
          setError(false);
        }
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [membershipNumber]);
  if (error)
    return (
      <p className="text-sm text-slate-600">
        تعذّر تحميل الأوسمة۔ أعد فتح الصفحة للمحاولة مجدداً۔
      </p>
    );
  return member ? (
    <AchievementCollection member={member} />
  ) : (
    <p className="text-sm text-slate-600">جارٍ تحميل الأوسمة…</p>
  );
}
