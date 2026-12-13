import type { AuthUser } from "../types/auth";
import type { D1DatabaseLike } from "../types/bindings";
import { getProjectById } from "../repositories/vms-projects.repository";
import { isAssemblyLeadership } from "./assembly-leadership";
import { managedProjectIds } from './project-management-scope';

// A platform member is not automatically a project volunteer.
// Project role "member" means a volunteer assigned to that specific team.
export async function workspaceProjectIds(db: D1DatabaseLike, actor: AuthUser) {
  if (await isAssemblyLeadership(db, actor)) return null; // leadership can see every workspace
  const rows = await db
    .prepare(
      `SELECT id FROM projects WHERE owner=? UNION
    SELECT project_id id FROM project_members WHERE membership_number=? AND role IN ('owner','manager','member','observer')`,
    )
    .bind(actor.membershipNumber, actor.membershipNumber)
    .all<{ id: string }>();
  return new Set([...rows.results.map((row) => row.id), ...await managedProjectIds(db, actor.membershipNumber)]);
}

export async function getWorkspaceProject(
  db: D1DatabaseLike,
  id: string,
  actor: AuthUser,
) {
  const ids = await workspaceProjectIds(db, actor);
  if (ids !== null && !ids.has(id)) return null;
  return getProjectById(db, id);
}
