import type { D1DatabaseLike } from '../types/bindings';

// UNION (rather than UNION ALL) also terminates safely on malformed cycles.
// Compute permissions from current delegations, so revoking one takes effect
// immediately without copied manager rows on every descendant.
export const managedProjectIdsSql = `WITH RECURSIVE managed(id) AS (
  SELECT id FROM projects WHERE owner=?
  UNION SELECT project_id FROM project_members WHERE membership_number=? AND role IN ('owner','manager')
  UNION SELECT p.id FROM projects p JOIN managed m ON p.parent_project_id=m.id
) SELECT id FROM managed`;

export async function managedProjectIds(db: D1DatabaseLike, member: string) {
  const rows = await db.prepare(managedProjectIdsSql).bind(member, member).all<{ id: string }>();
  return new Set(rows.results.map(row => row.id));
}
