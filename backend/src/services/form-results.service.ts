import type { D1DatabaseLike } from "../types/bindings";
export const allFormResponsesSql = `SELECT id,form_id,membership_number,NULL guest_name,answers,form_snapshot,version,created_at,'member' respondent_type,rowid source_order FROM ops_form_submissions UNION ALL SELECT id,form_id,NULL membership_number,guest_name,answers,form_snapshot,version,created_at,'guest' respondent_type,rowid source_order FROM ops_form_guest_submissions`;
type Question = { id: string; label: string; type: string; options: string[] };
export async function formStatistics(db: D1DatabaseLike, id: string) {
  const totals = await db
    .prepare(
      `SELECT COUNT(*) total,SUM(CASE WHEN respondent_type='member' THEN 1 ELSE 0 END) members,SUM(CASE WHEN respondent_type='guest' THEN 1 ELSE 0 END) guests FROM (${allFormResponsesSql}) WHERE form_id=?`,
    )
    .bind(id)
    .first<{ total: number; members: number; guests: number }>();
  const rows = (
    await db
      .prepare(
        `SELECT s.version,j.value field,json_extract(s.answers,'$.'||json_quote(json_extract(j.value,'$.id'))) answer FROM (${allFormResponsesSql}) s,json_each(s.form_snapshot,'$.fields') j WHERE s.form_id=? AND json_extract(j.value,'$.type') IN ('select','multiselect')`,
      )
      .bind(id)
      .all<{ version: number; field: string; answer: string | null }>()
  ).results;
  const groups = new Map<
    string,
    {
      id: string;
      label: string;
      type: string;
      versions: number[];
      answered: number;
      options: { label: string; count: number; percent: number }[];
    }
  >();
  for (const row of rows) {
    const field = JSON.parse(row.field) as Question,
      key = JSON.stringify([field.id, field.label, field.type, field.options]);
    let group = groups.get(key);
    if (!group) {
      group = {
        id: field.id,
        label: field.label,
        type: field.type,
        versions: [],
        answered: 0,
        options: field.options.map((label) => ({
          label,
          count: 0,
          percent: 0,
        })),
      };
      groups.set(key, group);
    }
    if (!group.versions.includes(row.version)) group.versions.push(row.version);
    if (row.answer === null || row.answer === "") continue;
    const values =
      field.type === "multiselect"
        ? (JSON.parse(row.answer) as string[])
        : [row.answer];
    const selected = new Set(values.filter((v) => field.options.includes(v)));
    if (!selected.size) continue;
    group.answered++;
    for (const option of group.options)
      if (selected.has(option.label)) option.count++;
  }
  const charts = [...groups.values()].map((g) => ({
    ...g,
    versions: g.versions.sort((a, b) => a - b),
    options: g.options.map((o) => ({
      ...o,
      percent: g.answered ? Math.round((o.count / g.answered) * 1000) / 10 : 0,
    })),
  }));
  return {
    total: totals?.total || 0,
    members: totals?.members || 0,
    guests: totals?.guests || 0,
    charts,
  };
}
