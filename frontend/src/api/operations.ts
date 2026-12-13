import { arabicApiError } from '../utils/api-error-message';
import { apiFetch, apiGetJson } from "./client";
export const opsGet = <T>(path: string) => apiGetJson<T>(`/operations${path}`);
export async function opsSend<T = { ok: boolean }>(
  path: string,
  body: unknown = {},
  method = "POST",
): Promise<T> {
  const response = await apiFetch(`/operations${path}`, {
    method,
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      arabicApiError(data.error, "تعذّر حفظ البيانات. تحقّق من الحقول وحاول مجدداً."),
    );
  return data as T;
}
export type OpsProject = {
  id: string;
  name: string;
  owner: string;
  can_manage: number;
};
export type Overview = {
  projects: OpsProject[];
  tasks: {
    id: string;
    name: string;
    project_id: string;
    due_date: string | null;
  }[];
  summary: {
    pending_applications: number;
    pending_hours: number;
    pending_tasks: number;
    approved_minutes: number;
    unread: number;
  };
  isAdmin: boolean;
};
export type AuditRow = {
  actor_name?: string;
  id: string;
  actor: string;
  action: string;
  entity_id: string;
  detail: string;
  created_at: string;
};
export type Application = {
  absence_warnings?: VolunteerWarning[];
  id: string;
  title: string;
  membership_number: string;
  display_name: string;
  project_id: string;
  project_name: string;
  status: string;
  motivation_letter: string | null;
  can_manage: number;
  created_at: string;
  review_note: string | null;
};
export type Hours = {
  id: string;
  shift_id: string;
  title: string;
  membership_number: string;
  display_name: string;
  minutes: number;
  status: string;
  note: string;
  review_note: string;
  reviewer: string | null;
  can_manage: number;
  certificate_token: string;
};
export type Field = {
  id: string;
  label: string;
  type:
    | "text"
    | "textarea"
    | "email"
    | "number"
    | "select"
    | "multiselect"
    | "date"
    | "url";
  required: boolean;
  options: string[];
  condition?: { fieldId: string; equals: string };
};
export type OpsForm = {
  id: string;
  project_id: string;
  title: string;
  description: string;
  fields: Field[];
  status: "draft" | "published" | "closed";
  version: number;
  can_manage: number;
  submissions: number;
};
export type FormResponse = {
  respondent_type: "member" | "guest";
  id: string;
  display_name: string;
  membership_number: string | null;
  created_at: string;
  answers: Record<string, string | string[]>;
  form_snapshot: { title: string; fields: Field[] };
  version: number;
};
export type Notification = {
  application?: {
    position_name: string;
    project_name: string;
    applicant_name: string;
    review_note?: string | null;
    id: string;
    status: string;
    can_review: boolean;
    details_href: string;
    absence_warnings: VolunteerWarning[];
  } | null;
  id: string;
  title: string;
  body: string;
  href: string;
  created_at: string;
  read_at: string | null;
};
export type VolunteerWarning = {
  id: string;
  title: string;
  starts_at: string;
  status: string;
  review_note: string;
  flagged_by_name?: string;
  flagged_at?: string;
};
export type Preferences = {
  in_app: number;
  telegram: number;
  email: number;
  reminders: number;
};
export type SearchResult = {
  id: string;
  title: string;
  kind: string;
  href: string;
};
export type SavedView = {
  id: string;
  name: string;
  query: string;
  kind: string;
};
export type ReportRow = {
  id: string;
  name: string;
  applications: number;
  accepted: number;
  registrations: number;
  attended: number;
  overdue: number;
  minutes: number;
};
export function exportCsv(name: string, rows: unknown[][]) {
  // Prevent spreadsheet formula execution in user-controlled cells.
  const text =
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((v) => {
            let s = String(v ?? "");
            if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(s)) s = "'" + s;
            return '"' + s.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
      new Blob([text], { type: "text/csv;charset=utf-8" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
