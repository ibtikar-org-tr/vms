import type { AppBindings } from "../types/bindings";
import type { AuditRecord } from "./audit-presentation.service";
import { isBoardProject } from "../utils/member-display-title";

export type AuditGroup = "management" | "volunteers" | "members";
export async function listGroupedAudit(
  env: AppBindings,
  options: {
    scopeSql: string;
    scopeValues: unknown[];
    group: AuditGroup | "all";
    offset: number;
  },
) {
  const [administrators, projects] = await Promise.all([
    env.MEMBERS_DB.prepare(
      "SELECT membership_number FROM users WHERE LOWER(TRIM(role))='admin'",
    )
      .bind()
      .all<{ membership_number: string }>(),
    env.VMS_DB.prepare("SELECT id,name FROM projects")
      .bind()
      .all<{ id: string; name: string }>(),
  ]);
  const admins = JSON.stringify(
    administrators.results.map((p) => p.membership_number),
  );
  const boards = JSON.stringify(
    projects.results.filter((p) => isBoardProject(p.name)).map((p) => p.id),
  );
  // Visibility is applied first. Classification never expands the viewer's permissions.
  // Numbered parameters reuse the two JSON arrays without large IN clauses.
  const adminParameter = `?${options.scopeValues.length + 1}`,
    boardParameter = `?${options.scopeValues.length + 2}`;
  const management = `a.actor IN (SELECT value FROM json_each(${adminParameter}))
    OR EXISTS(SELECT 1 FROM project_members b WHERE b.membership_number=a.actor AND b.role IN ('owner','manager','member') AND b.project_id IN (SELECT value FROM json_each(${boardParameter})))
    OR EXISTS(SELECT 1 FROM projects b WHERE b.owner=a.actor AND b.id IN (SELECT value FROM json_each(${boardParameter})))
    OR EXISTS(SELECT 1 FROM projects p WHERE p.owner=a.actor AND (a.project_id IS NULL OR p.id=a.project_id))
    OR EXISTS(SELECT 1 FROM project_members m WHERE m.membership_number=a.actor AND m.role IN ('owner','manager') AND (a.project_id IS NULL OR m.project_id=a.project_id))`;
  const volunteers = `EXISTS(SELECT 1 FROM project_members m WHERE m.membership_number=a.actor AND m.role IN ('member','observer') AND (a.project_id IS NULL OR m.project_id=a.project_id))
    OR EXISTS(SELECT 1 FROM position_applications ap JOIN positions p ON p.id=ap.position_id WHERE ap.membership_number=a.actor AND ap.status='accepted' AND (a.project_id IS NULL OR p.project_id=a.project_id))
    OR EXISTS(SELECT 1 FROM ops_shift_signups su JOIN ops_shifts s ON s.id=su.shift_id WHERE su.membership_number=a.actor AND su.status='confirmed' AND (a.project_id IS NULL OR s.project_id=a.project_id))`;
  const cte = `WITH visible AS (SELECT a.*,a.rowid audit_sequence FROM ops_audit a WHERE (${options.scopeSql})),
    classified AS (SELECT a.*,CASE WHEN (${management}) THEN 'management' WHEN (${volunteers}) THEN 'volunteers' ELSE 'members' END actor_group FROM visible a)`;
  const values = [...options.scopeValues, admins, boards];
  const countsRows = await env.VMS_DB.prepare(
    `${cte} SELECT actor_group,COUNT(*) count FROM classified GROUP BY actor_group`,
  )
    .bind(...values)
    .all<{ actor_group: AuditGroup; count: number }>();
  const counts: Record<AuditGroup, number> = {
    management: 0,
    volunteers: 0,
    members: 0,
  };
  for (const row of countsRows.results) counts[row.actor_group] = row.count;
  const groupParameter = `?${values.length + 1}`,
    offsetParameter = `?${values.length + 2}`;
  const records = await env.VMS_DB.prepare(
    `${cte} SELECT * FROM classified WHERE (${groupParameter}='all' OR actor_group=${groupParameter}) ORDER BY created_at DESC,audit_sequence DESC LIMIT 50 OFFSET ${offsetParameter}`,
  )
    .bind(...values, options.group, options.offset)
    .all<AuditRecord & { actor_group: AuditGroup }>();
  return {
    records: records.results,
    pagination: {
      group: options.group,
      counts,
      offset: options.offset,
      limit: 50,
      total:
        options.group === "all"
          ? counts.management + counts.volunteers + counts.members
          : counts[options.group],
    },
  };
}
