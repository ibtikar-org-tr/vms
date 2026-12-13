import type { D1DatabaseLike } from "../types/bindings";

// Read approved source records directly: no copied balances or repeated credits.
// Membership is the person who submitted the work, not the reviewing manager.
export const approvedVolunteerEntriesSql = `
 SELECT minutes,'shift' source FROM ops_hours WHERE membership_number=? AND status='approved'
 UNION ALL
 SELECT r.minutes,'task' source FROM task_completion_reports r JOIN tasks t ON t.id=r.task_id
 WHERE r.membership_number=? AND r.status='approved' AND t.approved_by IS NOT NULL AND t.status IN ('completed','archived')
`;

export async function getVolunteerImpact(db: D1DatabaseLike, member: string) {
  return db
    .prepare(
      `SELECT COALESCE(SUM(minutes),0) approved_minutes,
    COALESCE(SUM(CASE WHEN source='task' THEN minutes ELSE 0 END),0) task_minutes,
    COALESCE(SUM(CASE WHEN source='shift' THEN minutes ELSE 0 END),0) shift_minutes,
    COALESCE(SUM(CASE WHEN source='task' THEN 1 ELSE 0 END),0) approved_tasks
    FROM (${approvedVolunteerEntriesSql})`,
    )
    .bind(member, member)
    .first<{
      approved_minutes: number;
      task_minutes: number;
      shift_minutes: number;
      approved_tasks: number;
    }>();
}
