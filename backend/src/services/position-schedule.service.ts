import type { D1DatabaseLike } from "../types/bindings";
export function positionScheduleStatements(
  db: D1DatabaseLike,
  position: {
    id: string;
    projectId: string;
    name: string;
    createdBy: string;
    seats?: number;
    dates?: string[];
  },
) {
  return (position.dates || []).flatMap((day) => {
    const id = crypto.randomUUID(),
      starts = new Date(`${day}T00:00:00+03:00`).toISOString(),
      ends = new Date(Date.parse(starts) + 86400000).toISOString();
    return [
      db
        .prepare(
          "INSERT INTO ops_shifts(id,project_id,position_id,title,starts_at,ends_at,capacity,created_by) VALUES(?,?,?,?,?,?,?,?)",
        )
        .bind(
          id,
          position.projectId,
          position.id,
          position.name,
          starts,
          ends,
          position.seats || 1,
          position.createdBy,
        ),
      db
        .prepare(
          "INSERT INTO position_schedule_dates(position_id,volunteer_date,shift_id) VALUES(?,?,?)",
        )
        .bind(position.id, day, id),
    ];
  });
}
