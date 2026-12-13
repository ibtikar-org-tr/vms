import { DateInput } from "../../DateInput";
import { useEffect, useState } from "react";
import { DashboardModalOverlay } from "../DashboardModalOverlay";
import {
  formatDateEnCA,
  formatDateTimeEnCA,
  toDateInputValue,
} from "../../../utils/date-format";
import {
  formatDueDate,
  priorityBadgeClass,
  taskPriorityLabel,
} from "./helpers";
import { TaskSubtasksChecklist } from "./TaskSubtasksChecklist";
import type {
  VmsProjectMember,
  VmsTask,
  VmsTaskSubtask,
} from "../../../types/vms";

type EditableTaskField =
  | "name"
  | "description"
  | "status"
  | "priority"
  | "points"
  | "dueDate"
  | "assignedTo"
  | "skills";

interface TaskUpdatePatch {
  name?: string;
  description?: string;
  status?: "open" | "in_progress" | "completed" | "archived";
  priority?: "low" | "medium" | "high";
  points?: number;
  dueDate?: string;
  assignedTo?: string;
  completionMinutes?: number;
  completionNote?: string;
  skills?: Record<string, string>;
}

interface TaskDetailsModalProps {
  selectedTask: VmsTask;
  canMoveSelectedTask: boolean;
  completionRequested: boolean;
  canEditSelectedTask: boolean;
  canRemindTask: boolean;
  isRemindingTask: boolean;
  taskUpdateError: string | null;
  taskRemindError: string | null;
  taskRemindSuccess: string | null;
  memberOptions: VmsProjectMember[];
  formatAssignee: (membershipNumber: string | null) => string;
  subtasks: VmsTaskSubtask[];
  isLoadingSubtasks: boolean;
  subtaskLoadingPlaceholderCount?: number;
  subtaskError: string | null;
  onClose: () => void;
  onUpdateTask: (patch: TaskUpdatePatch) => Promise<void>;
  onRemindTask: () => Promise<void>;
  onCreateSubtask: (name: string) => Promise<void>;
  onToggleSubtask: (subtaskId: string, completed: boolean) => Promise<void>;
  onRenameSubtask: (subtaskId: string, name: string) => Promise<void>;
  onDeleteSubtask: (subtaskId: string) => Promise<void>;
}

function normalizeTaskPriority(priority: string) {
  if (priority === "high" || priority === "low" || priority === "medium") {
    return priority;
  }

  return "medium";
}

function normalizeTaskStatus(status: string) {
  if (
    status === "open" ||
    status === "in_progress" ||
    status === "completed" ||
    status === "archived"
  ) {
    return status;
  }

  return "open";
}

function taskDraftFrom(selectedTask: VmsTask) {
  return {
    name: selectedTask.name,
    description: selectedTask.description ?? "",
    status: normalizeTaskStatus(selectedTask.status),
    priority: normalizeTaskPriority(selectedTask.priority),
    points: String(selectedTask.points),
    dueDate: toDateInputValue(selectedTask.dueDate),
    assignedTo: selectedTask.assignedTo ?? "",
    skills: Object.keys(selectedTask.skills ?? {}).join(", "),
  };
}

export function TaskDetailsModal({
  selectedTask,
  canMoveSelectedTask,
  completionRequested,
  canEditSelectedTask,
  canRemindTask,
  isRemindingTask,
  taskUpdateError,
  taskRemindError,
  taskRemindSuccess,
  memberOptions,
  formatAssignee,
  subtasks,
  isLoadingSubtasks,
  subtaskLoadingPlaceholderCount,
  subtaskError,
  onClose,
  onUpdateTask,
  onRemindTask,
  onCreateSubtask,
  onToggleSubtask,
  onRenameSubtask,
  onDeleteSubtask,
}: TaskDetailsModalProps) {
  const [hours, setHours] = useState("");
  const [completionNote, setCompletionNote] = useState("");
  const [sending, setSending] = useState(false);
  const [completionError, setCompletionError] = useState("");
  const [draft, setDraft] = useState(() => taskDraftFrom(selectedTask));
  const [editingField, setEditingField] = useState<EditableTaskField | null>(
    null,
  );

  useEffect(() => {
    if (editingField !== null) {
      return;
    }

    setDraft(taskDraftFrom(selectedTask));
  }, [selectedTask, editingField]);

  useEffect(() => {
    setEditingField(null);
  }, [selectedTask.id]);

  function saveField(field: EditableTaskField, value: string) {
    if (!canEditSelectedTask) {
      return;
    }

    const nextPatch: TaskUpdatePatch = {};

    if (field === "name") {
      const nextName = value.trim();
      if (!nextName) {
        setDraft((current) => ({ ...current, name: selectedTask.name }));
        setEditingField(null);
        return;
      }

      if (nextName === selectedTask.name) {
        setEditingField(null);
        return;
      }

      nextPatch.name = nextName;
      setDraft((current) => ({ ...current, name: nextName }));
    }

    if (field === "description") {
      const nextDescription = value.trim();
      if (nextDescription === (selectedTask.description ?? "")) {
        setEditingField(null);
        return;
      }

      nextPatch.description = nextDescription || undefined;
      setDraft((current) => ({ ...current, description: nextDescription }));
    }

    if (field === "status") {
      const nextStatus = normalizeTaskStatus(value);
      if (nextStatus === selectedTask.status) {
        setEditingField(null);
        return;
      }

      nextPatch.status = nextStatus;
      setDraft((current) => ({ ...current, status: nextStatus }));
    }

    if (field === "priority") {
      const nextPriority = normalizeTaskPriority(value);
      if (nextPriority === selectedTask.priority) {
        setEditingField(null);
        return;
      }

      nextPatch.priority = nextPriority;
      setDraft((current) => ({ ...current, priority: nextPriority }));
    }

    if (field === "points") {
      const nextPoints = Number(value);
      if (!Number.isFinite(nextPoints) || nextPoints < 1) {
        setDraft((current) => ({
          ...current,
          points: String(selectedTask.points),
        }));
        setEditingField(null);
        return;
      }

      if (nextPoints === selectedTask.points) {
        setEditingField(null);
        return;
      }

      nextPatch.points = Math.max(1, Math.trunc(nextPoints));
      setDraft((current) => ({
        ...current,
        points: String(Math.max(1, Math.trunc(nextPoints))),
      }));
    }

    if (field === "dueDate") {
      const nextDueDate = value.trim();
      if (!nextDueDate) {
        setDraft((current) => ({
          ...current,
          dueDate: toDateInputValue(selectedTask.dueDate),
        }));
        setEditingField(null);
        return;
      }

      const nextDueDateIso = new Date(nextDueDate).toISOString();
      if (nextDueDateIso === selectedTask.dueDate) {
        setEditingField(null);
        return;
      }

      nextPatch.dueDate = nextDueDateIso;
      setDraft((current) => ({ ...current, dueDate: nextDueDate }));
    }

    if (field === "assignedTo") {
      const nextAssignedTo = value.trim();
      if (!nextAssignedTo) {
        setDraft((current) => ({
          ...current,
          assignedTo: selectedTask.assignedTo ?? "",
        }));
        setEditingField(null);
        return;
      }

      if (nextAssignedTo === (selectedTask.assignedTo ?? "")) {
        setEditingField(null);
        return;
      }

      nextPatch.assignedTo = nextAssignedTo;
      setDraft((current) => ({ ...current, assignedTo: nextAssignedTo }));
    }

    if (field === "skills") {
      const nextSkills = value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .reduce<Record<string, string>>((accumulator, item) => {
          accumulator[item] = "required";
          return accumulator;
        }, {});

      const currentSkills = Object.keys(selectedTask.skills ?? {}).join(", ");
      const nextSkillsText = Object.keys(nextSkills).join(", ");

      if (nextSkillsText === currentSkills) {
        setEditingField(null);
        return;
      }

      nextPatch.skills = nextSkills;
      setDraft((current) => ({ ...current, skills: nextSkillsText }));
    }

    if (Object.keys(nextPatch).length === 0) {
      return;
    }

    setEditingField(null);
    void onUpdateTask(nextPatch);
  }

  function renderValue(value: string, fallback: string) {
    return value.trim() ? value : fallback;
  }

  const fieldButtonClass = (field: EditableTaskField, spanClass = "") =>
    `group w-full rounded-2xl border px-4 py-3 text-right transition ${spanClass} ${
      editingField === field
        ? "border-cyan-300 bg-white shadow-sm ring-2 ring-cyan-500/15"
        : canEditSelectedTask
          ? "border-transparent bg-transparent hover:border-cyan-200 hover:bg-cyan-50/60"
          : "border-transparent bg-transparent"
    }`;

  return (
    <DashboardModalOverlay onClose={onClose} className="z-40 bg-slate-900/40">
      <article
        className="flex min-h-0 max-h-[min(92dvh,52rem)] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">
              بطاقة المهمة
            </p>
            <p className="mt-1 text-base font-semibold text-slate-950">
              تفاصيل المهمة
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-1 text-xs text-slate-600 transition hover:bg-slate-50"
          >
            إغلاق
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0">
          <section className="space-y-3 rounded-3xl border border-slate-200 bg-slate-50/60 p-4">
            <button
              type="button"
              onClick={() => canEditSelectedTask && setEditingField("name")}
              className={fieldButtonClass("name")}
            >
              <span className="block text-xs font-semibold text-slate-500">
                عنوان المهمة
              </span>
              {editingField === "name" && canEditSelectedTask ? (
                <input
                  autoFocus
                  value={draft.name}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  onBlur={(event) => {
                    void saveField("name", event.currentTarget.value);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void saveField("name", event.currentTarget.value);
                    }
                    if (event.key === "Escape") {
                      setDraft((current) => ({
                        ...current,
                        name: selectedTask.name,
                      }));
                      setEditingField(null);
                    }
                  }}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-lg font-semibold text-slate-950 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/15"
                />
              ) : (
                <span className="mt-2 block text-lg font-semibold text-slate-950 group-hover:text-cyan-700">
                  {draft.name}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                canEditSelectedTask && setEditingField("description")
              }
              className={fieldButtonClass("description")}
            >
              <span className="block text-xs font-semibold text-slate-500">
                الوصف
              </span>
              {editingField === "description" && canEditSelectedTask ? (
                <textarea
                  autoFocus
                  value={draft.description}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  onBlur={(event) => {
                    void saveField("description", event.currentTarget.value);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setDraft((current) => ({
                        ...current,
                        description: selectedTask.description ?? "",
                      }));
                      setEditingField(null);
                    }
                    if (event.key === "Enter" && event.shiftKey) {
                      return;
                    }
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void saveField("description", event.currentTarget.value);
                    }
                  }}
                  rows={5}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-slate-800 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/15"
                />
              ) : (
                <span
                  className={`mt-2 block text-sm leading-6 ${draft.description.trim() ? "text-slate-700" : "text-slate-500"} group-hover:text-cyan-700`}
                >
                  {draft.description.trim() || "لا يوجد وصف للمهمة."}
                </span>
              )}
            </button>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
              <label
                className="block text-sm font-semibold text-slate-700"
                htmlFor="task-status"
              >
                وضع المهمة
              </label>
              <select
                id="task-status"
                value={completionRequested ? "completed" : selectedTask.status}
                disabled={!canMoveSelectedTask || sending}
                onChange={(e) =>
                  void onUpdateTask({
                    status: e.target.value as TaskUpdatePatch["status"],
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm disabled:bg-slate-50"
              >
                <option value="open">مفتوحة</option>
                <option value="in_progress">قيد التنفيذ</option>
                <option value="completed">مكتملة</option>
                <option value="archived" disabled={!canEditSelectedTask}>
                  مؤرشفة
                </option>
              </select>
              {completionRequested && (
                <form
                  className="space-y-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const minutes = Math.round(Number(hours) * 60);
                    if (
                      !Number.isFinite(minutes) ||
                      minutes < 1 ||
                      minutes > 60000
                    ) {
                      setCompletionError(
                        "أدخل وقتاً صحيحاً بين دقيقة واحدة وألف ساعة.",
                      );
                      return;
                    }
                    setSending(true);
                    setCompletionError("");
                    try {
                      await onUpdateTask({
                        status: "completed",
                        completionMinutes: minutes,
                        completionNote,
                      });
                    } finally {
                      setSending(false);
                    }
                  }}
                >
                  <label className="block text-sm">
                    كم ساعة قضيت في هذه المهمة؟
                    <input
                      type="number"
                      min="0.02"
                      max="1000"
                      step="0.01"
                      required
                      value={hours}
                      onChange={(e) => setHours(e.target.value)}
                      placeholder="مثال: 1.5"
                      className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="block text-sm">
                    ملاحظات على الإنجاز{" "}
                    <span className="text-xs text-slate-500">(اختياري)</span>
                    <textarea
                      value={completionNote}
                      maxLength={1000}
                      onChange={(e) => setCompletionNote(e.target.value)}
                      rows={3}
                      placeholder="اكتب باختصار ما أنجزته أو أي ملاحظة للإدارة"
                      className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <p className="text-xs leading-6 text-slate-600">
                    ساعات الإنجاز والنقاط تبقى بانتظار مراجعة الإدارة؛ اختيار
                    مكتملة لا يعني اعتمادها.
                  </p>
                  {completionError && (
                    <p role="alert" className="text-sm text-red-700">
                      {completionError}
                    </p>
                  )}
                  <button
                    disabled={sending}
                    className="w-full rounded-xl bg-[var(--workspace-accent)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {sending ? "جارٍ الإرسال…" : "إرسال الإنجاز للإدارة"}
                  </button>
                </form>
              )}
              {selectedTask.completionReport && (
                <div className="space-y-2 text-sm leading-6">
                  <p className="font-semibold">
                    {selectedTask.completionReport.status === "pending"
                      ? "بانتظار مراجعة الإدارة"
                      : selectedTask.completionReport.status === "approved"
                        ? "الإنجاز معتمد"
                        : "أُعيدت المهمة للتعديل"}
                  </p>
                  <p>
                    الوقت المسجّل: {selectedTask.completionReport.minutes / 60}{" "}
                    ساعة
                  </p>
                  {selectedTask.completionReport.note && (
                    <p className="whitespace-pre-wrap">
                      ملاحظة الإنجاز: {selectedTask.completionReport.note}
                    </p>
                  )}
                  {selectedTask.completionReport.review_note && (
                    <p className="whitespace-pre-wrap">
                      رد الإدارة: {selectedTask.completionReport.review_note}
                    </p>
                  )}
                </div>
              )}
            </div>

            <TaskSubtasksChecklist
              subtasks={subtasks}
              canEdit={canEditSelectedTask}
              isLoading={isLoadingSubtasks}
              loadingPlaceholderCount={subtaskLoadingPlaceholderCount}
              error={subtaskError}
              onCreateSubtask={onCreateSubtask}
              onToggleSubtask={onToggleSubtask}
              onRenameSubtask={onRenameSubtask}
              onDeleteSubtask={onDeleteSubtask}
            />
          </section>

          <section className="space-y-3">
            <div className="grid gap-3 rounded-3xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() =>
                  canEditSelectedTask && setEditingField("priority")
                }
                className={fieldButtonClass("priority")}
              >
                <span className="block text-xs font-semibold text-slate-500">
                  الأولوية
                </span>
                {editingField === "priority" && canEditSelectedTask ? (
                  <select
                    autoFocus
                    value={draft.priority}
                    onChange={(event) => {
                      setDraft((current) => ({
                        ...current,
                        priority: event.target.value,
                      }));
                      void saveField("priority", event.target.value);
                    }}
                    onBlur={() => {
                      setEditingField(null);
                    }}
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/15"
                  >
                    <option value="low">منخفضة</option>
                    <option value="medium">متوسطة</option>
                    <option value="high">عالية</option>
                  </select>
                ) : (
                  <span
                    className={`mt-2 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${priorityBadgeClass(draft.priority)}`}
                  >
                    {taskPriorityLabel(draft.priority)}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => canEditSelectedTask && setEditingField("points")}
                className={fieldButtonClass("points")}
              >
                <span className="block text-xs font-semibold text-slate-500">
                  النقاط
                </span>
                {editingField === "points" && canEditSelectedTask ? (
                  <input
                    autoFocus
                    type="number"
                    min={1}
                    value={draft.points}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        points: event.target.value,
                      }))
                    }
                    onBlur={(event) => {
                      void saveField("points", event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void saveField("points", event.currentTarget.value);
                      }
                      if (event.key === "Escape") {
                        setDraft((current) => ({
                          ...current,
                          points: String(selectedTask.points),
                        }));
                        setEditingField(null);
                      }
                    }}
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/15"
                  />
                ) : (
                  <span className="mt-2 block text-lg font-semibold text-slate-950 group-hover:text-cyan-700">
                    {draft.points}
                  </span>
                )}
              </button>

              <div
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (
                    e.target === e.currentTarget &&
                    (e.key === "Enter" || e.key === " ")
                  ) {
                    e.preventDefault();
                    if (canEditSelectedTask) setEditingField("dueDate");
                  }
                }}
                onClick={() =>
                  canEditSelectedTask && setEditingField("dueDate")
                }
                className={fieldButtonClass("dueDate")}
              >
                <span className="block text-xs font-semibold text-slate-500">
                  الموعد
                </span>
                {editingField === "dueDate" && canEditSelectedTask ? (
                  <DateInput
                    autoFocus
                    type="date"
                    value={draft.dueDate}
                    onValueChange={(nextValue) =>
                      setDraft((current) => ({
                        ...current,
                        dueDate: nextValue,
                      }))
                    }
                    onCommit={(nextValue) => {
                      void saveField("dueDate", nextValue);
                    }}
                    onEscape={() => {
                      setDraft((current) => ({
                        ...current,
                        dueDate: toDateInputValue(selectedTask.dueDate),
                      }));
                      setEditingField(null);
                    }}
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/15"
                  />
                ) : (
                  <span className="mt-2 block text-sm font-medium text-slate-700 group-hover:text-cyan-700">
                    {formatDueDate(draft.dueDate || selectedTask.dueDate)}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  canEditSelectedTask && setEditingField("assignedTo")
                }
                className={fieldButtonClass("assignedTo", "sm:col-span-2")}
              >
                <span className="block text-xs font-semibold text-slate-500">
                  التكليف
                </span>
                {editingField === "assignedTo" && canEditSelectedTask ? (
                  <select
                    autoFocus
                    value={draft.assignedTo}
                    onChange={(event) => {
                      const nextAssignedTo = event.target.value;
                      setDraft((current) => ({
                        ...current,
                        assignedTo: nextAssignedTo,
                      }));
                      if (nextAssignedTo) {
                        void saveField("assignedTo", nextAssignedTo);
                      }
                    }}
                    onBlur={(event) => {
                      if (!event.currentTarget.value.trim()) {
                        setDraft((current) => ({
                          ...current,
                          assignedTo: selectedTask.assignedTo ?? "",
                        }));
                      }

                      setEditingField(null);
                    }}
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/15"
                  >
                    <option value="">غير مسند</option>
                    {memberOptions.map((member) => (
                      <option
                        key={`task-edit-member-${member.membershipNumber}`}
                        value={member.membershipNumber}
                      >
                        {member.displayName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="mt-2 block text-sm font-medium text-slate-700 group-hover:text-cyan-700">
                    {renderValue(
                      formatAssignee(
                        draft.assignedTo || selectedTask.assignedTo,
                      ),
                      "غير مسند",
                    )}
                  </span>
                )}
              </button>
            </div>

            <section className="grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
              <p className="rounded-2xl border border-slate-200 bg-white px-3 py-2">
                أنشئت بواسطة: {formatAssignee(selectedTask.createdBy)}
              </p>
              <p className="rounded-2xl border border-slate-200 bg-white px-3 py-2">
                تاريخ الإنشاء: {formatDateEnCA(selectedTask.createdAt)}
              </p>
              <p className="rounded-2xl border border-slate-200 bg-white px-3 py-2 sm:col-span-2">
                آخر تحديث: {formatDateEnCA(selectedTask.updatedAt)}
              </p>
              <p className="rounded-2xl border border-slate-200 bg-white px-3 py-2 sm:col-span-2">
                آخر تذكير:{" "}
                {selectedTask.lastRemindedAt
                  ? formatDateTimeEnCA(selectedTask.lastRemindedAt)
                  : "لم يُرسل بعد"}
              </p>
            </section>

            {canRemindTask ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onRemindTask()}
                  disabled={isRemindingTask}
                  className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isRemindingTask
                    ? "جار إرسال التذكير..."
                    : "إرسال تذكير عبر تيليجرام"}
                </button>
                {taskRemindSuccess ? (
                  <p className="text-sm text-emerald-700">
                    {taskRemindSuccess}
                  </p>
                ) : null}
                {taskRemindError ? (
                  <p className="text-sm text-red-600">{taskRemindError}</p>
                ) : null}
              </div>
            ) : null}

            {canEditSelectedTask ? (
              <p className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                اضغط على أي حقل لتعديله. الحفظ يتم تلقائياً عند الخروج من الحقل
                أو بعد التأكيد.
              </p>
            ) : (
              <p className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                تفاصيل المهمة تعدّلها الإدارة فقط. إذا كانت مسندة لك، يمكنك
                تغيير وضعها وإرسال وقت الإنجاز وملاحظاتك للمراجعة.
              </p>
            )}

            {taskUpdateError ? (
              <p className="text-sm text-red-600">{taskUpdateError}</p>
            ) : null}
          </section>
        </div>
      </article>
    </DashboardModalOverlay>
  );
}
