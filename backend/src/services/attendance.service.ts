import type { AppBindings } from "../types/bindings";
import { getUserDisplayNamesByMembershipNumbers } from "../repositories/user-info.repository";

export const eligibleShiftMembersSql = `SELECT a.membership_number FROM position_applications a JOIN ops_shifts s ON s.position_id=a.position_id JOIN position_schedule_dates d ON d.shift_id=s.id WHERE s.id=? AND d.shift_id=? AND a.status='accepted'`;

// The compare-and-set and audit insertion share a D1 transaction. A second job
// cannot flag or log the same unanswered request again.
export async function expireAbsenceRequests(env: AppBindings) {
  const due = await env.VMS_DB.prepare(
    "SELECT id FROM absence_requests WHERE status='awaiting' AND reason IS NULL AND julianday(deadline_at)<=julianday('now') AND EXISTS(SELECT 1 FROM position_schedule_dates d WHERE d.shift_id=absence_requests.shift_id) LIMIT 100",
  )
    .bind()
    .all<{ id: string }>();
  for (const row of due.results)
    await env.VMS_DB.batch([
      env.VMS_DB.prepare(
        "UPDATE absence_requests SET status='expired' WHERE id=? AND status='awaiting' AND reason IS NULL AND julianday(deadline_at)<=julianday('now')",
      ).bind(row.id),
      env.VMS_DB.prepare(
        "INSERT INTO ops_audit(id,actor,action,entity_id,project_id,detail) SELECT ?,'system','attendance.expired',r.id,s.project_id,'انتهت مهلة الرد على طلب توضيح الغياب' FROM absence_requests r JOIN ops_shifts s ON s.id=r.shift_id WHERE r.id=? AND changes()>0",
      ).bind(crypto.randomUUID(), row.id),
    ]);
}

export async function absenceWarnings(env: AppBindings, member: string) {
  const rows = (
    await env.VMS_DB.prepare(
      `SELECT r.id,s.title,s.starts_at,r.status,COALESCE(NULLIF(r.review_note,''),'لم يرد على نموذج العذر خلال ثلاثة أيام') review_note,CASE WHEN r.status='expired' THEN r.requested_by ELSE r.reviewed_by END flagged_by,r.requested_at flagged_at FROM absence_requests r JOIN ops_shifts s ON s.id=r.shift_id WHERE r.membership_number=? AND r.status IN ('expired','rejected') AND EXISTS(SELECT 1 FROM position_schedule_dates d WHERE d.shift_id=s.id)
       UNION ALL SELECT f.id,s.title,s.starts_at,'manual' status,f.reason review_note,f.created_by flagged_by,f.created_at flagged_at FROM volunteer_restrictions f JOIN ops_shifts s ON s.id=f.shift_id WHERE f.membership_number=? AND f.active=1 AND EXISTS(SELECT 1 FROM position_schedule_dates d WHERE d.shift_id=s.id) ORDER BY flagged_at DESC LIMIT 50`,
    )
      .bind(member, member)
      .all<{
        id: string;
        title: string;
        starts_at: string;
        status: string;
        review_note: string;
        flagged_by: string;
        flagged_at: string;
      }>()
  ).results;
  const names = await getUserDisplayNamesByMembershipNumbers(
    env.MEMBERS_DB,
    rows.map((r) => r.flagged_by),
  );
  return rows.map((r) => ({
    ...r,
    flagged_by_name: names.get(r.flagged_by) || "الاسم غير متاح",
  }));
}
