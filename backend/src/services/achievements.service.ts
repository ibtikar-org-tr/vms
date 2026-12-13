import type { AppBindings } from "../types/bindings";
type Metrics = {
  minutes: number;
  participations: number;
  days: number;
  projects: number;
  months: number;
};
export const achievementCatalog = [
  {
    id: "first",
    title: "الخطوة الأولى",
    description: "أول مشاركة تطوّعية معتمدة",
    metric: "participations",
    target: 1,
    icon: "heart",
    tier: "bronze",
  },
  {
    id: "five",
    title: "يدٌ لا تتوقف",
    description: "خمس مشاركات معتمدة",
    metric: "participations",
    target: 5,
    icon: "hands",
    tier: "silver",
  },
  {
    id: "ten-days",
    title: "عشرة أيام من الأثر",
    description: "التطوّع في عشرة أيام مختلفة",
    metric: "days",
    target: 10,
    icon: "calendar",
    tier: "gold",
  },
  {
    id: "hours-20",
    title: "بداية الأثر",
    description: "عشرون ساعة تطوّع معتمدة",
    metric: "minutes",
    target: 1200,
    icon: "clock",
    tier: "bronze",
  },
  {
    id: "hours-50",
    title: "صانع الأثر",
    description: "خمسون ساعة تطوّع معتمدة",
    metric: "minutes",
    target: 3000,
    icon: "flame",
    tier: "silver",
  },
  {
    id: "hours-100",
    title: "مئة ساعة عطاء",
    description: "مئة ساعة تطوّع معتمدة",
    metric: "minutes",
    target: 6000,
    icon: "award",
    tier: "gold",
  },
  {
    id: "hours-200",
    title: "عطاء استثنائي",
    description: "مئتا ساعة تطوّع معتمدة",
    metric: "minutes",
    target: 12000,
    icon: "gem",
    tier: "gold",
  },
  {
    id: "projects-3",
    title: "جسور التعاون",
    description: "مشاركات معتمدة في ثلاثة مشاريع مختلفة",
    metric: "projects",
    target: 3,
    icon: "layers",
    tier: "silver",
  },
  {
    id: "months-3",
    title: "عطاء مستمر",
    description: "مشاركات معتمدة في ثلاثة أشهر مختلفة",
    metric: "months",
    target: 3,
    icon: "spark",
    tier: "gold",
  },
] as const;
export function memberAchievements(metrics: Metrics, rank: number | null) {
  const badges = achievementCatalog.map((badge) => ({
    ...badge,
    progress: Math.min(metrics[badge.metric], badge.target),
    earned: metrics[badge.metric] >= badge.target,
  }));
  return {
    badges,
    podium:
      rank && rank <= 3 && metrics.minutes > 0
        ? {
            rank,
            tier: rank === 1 ? "gold" : rank === 2 ? "silver" : "bronze",
            title: ["المركز الأول", "المركز الثاني", "المركز الثالث"][rank - 1],
          }
        : null,
  };
}
export async function engagementMembers(env: AppBindings) {
  const [members, activity] = await Promise.all([
    env.MEMBERS_DB.prepare(
      `SELECT u.membership_number,u.role,COALESCE(NULLIF(TRIM(i.ar_name),''),NULLIF(TRIM(i.en_name),''),'عضو') name FROM users u LEFT JOIN user_info i ON i.membership_number=u.membership_number`,
    )
      .bind()
      .all<{ membership_number: string; role: string; name: string }>(),
    env.VMS_DB.prepare(
      `WITH entries AS (
   SELECT h.membership_number,h.minutes,s.starts_at occurred_at,s.project_id FROM ops_hours h JOIN ops_shifts s ON s.id=h.shift_id WHERE h.status='approved'
   UNION ALL SELECT r.membership_number,r.minutes,r.submitted_at,t.project_id FROM task_completion_reports r JOIN tasks t ON t.id=r.task_id WHERE r.status='approved' AND t.approved_by IS NOT NULL AND t.status IN ('completed','archived')
  ) SELECT membership_number,SUM(minutes) minutes,COUNT(*) participations,COUNT(DISTINCT date(occurred_at,'+3 hours')) days,COUNT(DISTINCT project_id) projects,COUNT(DISTINCT strftime('%Y-%m',occurred_at,'+3 hours')) months FROM entries GROUP BY membership_number`,
    )
      .bind()
      .all<Metrics & { membership_number: string }>(),
  ]);
  const affiliations = await env.VMS_DB.prepare(
    `SELECT membership_number,MAX(CASE role WHEN 'owner' THEN 3 WHEN 'manager' THEN 3 WHEN 'observer' THEN 2 WHEN 'member' THEN 1 ELSE 0 END) weight FROM project_members GROUP BY membership_number`,
  )
    .bind()
    .all<{ membership_number: string; weight: number }>();
  const metricMap = new Map(
    activity.results.map((row) => [row.membership_number, row]),
  );
  const roleMap = new Map(
    affiliations.results.map((row) => [row.membership_number, row.weight]),
  );
  return members.results
    .map((member) => ({
      membershipNumber: member.membership_number,
      name: member.name,
      roleLabel:
        member.role === "admin"
          ? "الإدارة"
          : roleMap.get(member.membership_number) === 3
            ? "مدير مشروع"
            : roleMap.get(member.membership_number) === 2
              ? "مراقب"
              : roleMap.get(member.membership_number) === 1
                ? "متطوّع"
                : "عضو",
      metrics: metricMap.get(member.membership_number) ?? {
        minutes: 0,
        participations: 0,
        days: 0,
        projects: 0,
        months: 0,
      },
    }))
    .sort(
      (a, b) =>
        b.metrics.minutes - a.metrics.minutes ||
        b.metrics.participations - a.metrics.participations ||
        a.membershipNumber.localeCompare(b.membershipNumber),
    )
    .map((member, index) => ({
      ...member,
      rank: index + 1,
      ...memberAchievements(member.metrics, index + 1),
    }));
}
