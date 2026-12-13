import { getUserDisplayNamesByMembershipNumbers } from "../repositories/user-info.repository";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types/hono";
import { audit, notify } from "../services/operations.service";

// Records metadata only. Passwords, form answers, session tokens and request bodies never enter the audit log.
export const operationsActivity: MiddlewareHandler<AppEnv> = async (
  c,
  next,
) => {
  const mutation = ["POST", "PUT", "PATCH", "DELETE"].includes(c.req.method);
  const pathBefore = c.req.path.replace("/ms/membership-app/api", "");
  const resource = pathBefore.match(
    /^\/(projects|events|positions|clubs|tasks)(?:\/([^/]+))?$/,
  );
  type Snapshot = {
    id: string;
    name: string;
    project_id: string;
    member: string | null;
    status?: string | null;
  };
  let snapshot: Snapshot | null = null;
  if (mutation && resource?.[2]) {
    const table = resource[1],
      column = table === "projects" ? "id" : "project_id",
      member =
        table === "projects"
          ? "owner"
          : table === "tasks"
            ? "assigned_to"
            : "NULL";
    try {
      snapshot = await c.env.VMS_DB.prepare(
        `SELECT id,name,${column} project_id,${member} member,${table === "tasks" ? "status" : "NULL"} status FROM ${table} WHERE id=?`,
      )
        .bind(decodeURIComponent(resource[2]))
        .first<Snapshot>();
    } catch (e) {
      console.error("Could not capture audit context", e);
    }
  }
  await next();
  if (
    !["POST", "PUT", "PATCH", "DELETE"].includes(c.req.method) ||
    c.res.status >= 400 ||
    c.req.path.includes("/operations/")
  )
    return;
  const actor = c.get("authUser").membershipNumber,
    db = c.env.VMS_DB;
  try {
    const path = c.req.path.replace("/ms/membership-app/api", "");
    const submitted = path.match(/^\/positions\/([^/]+)\/applications$/);
    if (submitted && c.req.method === "POST") {
      const p = await db
        .prepare(
          "SELECT p.id,p.project_id,p.name,pr.owner FROM positions p JOIN projects pr ON pr.id=p.project_id WHERE p.id=?",
        )
        .bind(submitted[1])
        .first<{
          id: string;
          project_id: string;
          name: string;
          owner: string;
        }>();
      if (p) {
        await audit(db, actor, "application.submit", p.id, p.project_id);
        return;
      }
    }
    const match = path.match(
      /^\/(?:position-applications|positions\/applications)\/([^/]+)/,
    );
    if (match) {
      const a = await db
        .prepare(
          "SELECT a.membership_number,a.status,p.project_id,p.name,pr.name project_name FROM position_applications a JOIN positions p ON p.id=a.position_id JOIN projects pr ON pr.id=p.project_id WHERE a.id=?",
        )
        .bind(decodeURIComponent(match[1]))
        .first<{
          membership_number: string;
          status: string;
          project_id: string;
          name: string;
          project_name: string;
        }>();
      if (a) {
        const body = await c.req
          .json<{ note?: string }>()
          .catch(() => ({ note: undefined }));
        const note =
          typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
        await audit(
          db,
          actor,
          "application.review",
          match[1],
          a.project_id,
          note ? `${a.status}: ${note}` : a.status,
        );
        await notify(
          c.env,
          a.membership_number,
          "تمت مراجعة طلب التطوّع",
          `فرصة التطوع: ${a.name}\nالمشروع: ${a.project_name}\nالقرار: ${a.status === "accepted" ? "مقبول" : "مرفوض"}${a.status === "rejected" && note ? ` — السبب: ${note}` : ""}`,
          "/operations/requests",
          `application:${match[1]}:${a.status}`,
        );
        return;
      }
    }
    let task = path.match(/^\/tasks\/([^/]+)/);
    if (path === "/tasks" && c.req.method === "POST") {
      const response = (await c.res.clone().json()) as {
        task?: { id: string };
      };
      if (response.task?.id) task = ["", response.task.id];
    }
    if (task) {
      const t = await db
        .prepare(
          `SELECT t.name,t.project_id,t.assigned_to,t.status,t.approved_by,p.name project_name,
          r.submitted_at,r.minutes,r.membership_number completed_by,
          CASE WHEN t.created_by<>? AND (t.created_by=p.owner OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.membership_number=t.created_by AND m.role IN ('owner','manager'))) THEN t.created_by ELSE p.owner END reviewer
          FROM tasks t JOIN projects p ON p.id=t.project_id LEFT JOIN task_completion_reports r ON r.task_id=t.id WHERE t.id=?`,
        )
        .bind(actor, decodeURIComponent(task[1]))
        .first<{
          name: string;
          project_id: string;
          assigned_to: string | null;
          status: string;
          reviewer: string;
          approved_by: string | null;
          submitted_at: string | null;
          minutes: number | null;
          completed_by: string | null;
          project_name: string;
        }>();
      if (t) {
        await audit(
          db,
          actor,
          `task.${c.req.method.toLowerCase()}`,
          task[1],
          t.project_id,
          t.status,
        );
        if (t.assigned_to && t.assigned_to !== actor)
          await notify(
            c.env,
            t.assigned_to,
            "تحديث على مهمتك",
            t.name,
            "/agenda",
            `task-update:${task[1]}:${crypto.randomUUID()}`,
          );
        if (
          t.status === "completed" &&
          c.req.method === "PUT" && snapshot != null && snapshot.status !== "completed" &&
          !t.approved_by &&
          t.submitted_at &&
          t.reviewer !== actor
        ) {
          const names = await getUserDisplayNamesByMembershipNumbers(
            c.env.MEMBERS_DB,
            [t.completed_by || actor],
          );
          await notify(
            c.env,
            t.reviewer,
            "إنجاز مهمة بانتظار المراجعة",
            `المهمة: ${t.name}\nالاسم: ${names.get(t.completed_by || actor) || "الاسم غير متاح"}\nالمشروع: ${t.project_name}\nالوقت المسجّل: ${(t.minutes || 0) / 60} ساعة`,
            "/operations/requests#task-reviews",
            `task-completed:${task[1]}:${t.submitted_at}`,
          );
        }
        return;
      }
    }
    const project = path.match(/^\/projects\/([^/]+)/);
    if (resource) {
      if (c.req.method !== "DELETE") {
        const payload = (await c.res
          .clone()
          .json()
          .catch(() => null)) as Record<
          string,
          {
            id?: string;
            name?: string;
            projectId?: string;
            owner?: string;
            assignedTo?: string;
          }
        > | null;
        const singular: Record<string, string> = {
          projects: "project",
          events: "event",
          positions: "position",
          clubs: "club",
          tasks: "task",
        };
        const record = payload?.[singular[resource[1]]];
        if (record?.id && record.name)
          snapshot = {
            id: record.id,
            name: record.name,
            project_id:
              resource[1] === "projects"
                ? record.id
                : record.projectId || snapshot?.project_id || "",
            member: record.assignedTo || record.owner || null,
          };
      }
      if (snapshot) {
        const kind: Record<string, string> = {
          projects: "project",
          events: "event",
          positions: "position",
          clubs: "club",
          tasks: "task",
        };
        const action =
          c.req.method === "POST"
            ? "create"
            : c.req.method === "DELETE"
              ? "delete"
              : "update";
        await audit(
          db,
          actor,
          `${kind[resource[1]]}.${action}`,
          snapshot.id,
          snapshot.project_id || null,
          JSON.stringify({
            auditVersion: 1,
            context: {
              entityTitle: snapshot.name,
              targetMember: snapshot.member,
            },
          }),
        );
        return;
      }
    }
    await audit(
      db,
      actor,
      c.req.method.toLowerCase(),
      path,
      project ? decodeURIComponent(project[1]) : null,
    );
  } catch (e) {
    console.error("Activity capture failed after successful mutation", e);
  }
};
