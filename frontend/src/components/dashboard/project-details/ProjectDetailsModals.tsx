import { DateInput } from "../../DateInput";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  FiArrowDown,
  FiArrowUp,
  FiSearch,
  FiUserMinus,
  FiX,
} from "react-icons/fi";
import type {
  VmsEvent,
  VmsProject,
  VmsProjectMember,
} from "../../../types/vms";
import { formatDateEnCA, formatDateTimeEnCA } from "../../../utils/date-format";
import {
  memberAvatarTone,
  memberInitials,
  projectMemberCardBorderClass,
  projectMemberRoleBadgeClass,
  projectMemberRoleLabel,
  sortProjectMembers,
} from "./helpers";
import { DashboardModalOverlay } from "../DashboardModalOverlay";

function eventStatusLabel(status: string) {
  if (status === "draft") return "مسودة";
  if (status === "public") return "منشورة";
  if (status === "archived") return "مؤرشفة";
  return status;
}

interface ProjectSettingsModalProps {
  project: VmsProject;
  canManageProject: boolean;
  ownershipTransferOptions: VmsProjectMember[];
  isSaving: boolean;
  saveError: string | null;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onDelete: () => Promise<void>;
  isDeleting: boolean;
}

export function ProjectSettingsModal({
  project,
  canManageProject,
  ownershipTransferOptions,
  isSaving,
  saveError,
  onClose,
  onSubmit,
  onDelete,
  isDeleting,
}: ProjectSettingsModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteName, setDeleteName] = useState("");
  return (
    <DashboardModalOverlay onClose={onClose} className="z-40 bg-slate-900/40">
      <article
        className="flex min-h-0 max-h-[min(92dvh,760px)] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div>
            <p className="text-base font-semibold text-slate-950">
              إعدادات المشروع
            </p>
            <p className="mt-1 text-xs text-slate-500">
              آخر تحديث: {formatDateEnCA(project.updatedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-1 text-xs text-slate-600"
          >
            إغلاق
          </button>
        </div>
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                اسم المشروع
              </label>
              <input
                name="name"
                defaultValue={project.name}
                className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:bg-white"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                معرّف مجموعة تلغرام
              </label>
              <input
                name="telegramGroupId"
                defaultValue={project.telegramGroupId ?? ""}
                placeholder="مثال: -1001234567890"
                className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:bg-white"
              />
              <p className="mt-1 text-xs text-slate-500">
                اتركه فارغاً إذا لم تكن تريد ربط مجموعة تلغرام بالمشروع.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                حالة المشروع
              </label>
              <select
                name="status"
                defaultValue={project.status}
                className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:bg-white"
              >
                <option value="active">نشط</option>
                <option value="completed">مكتمل</option>
                <option value="archived">مؤرشف</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                وصف المشروع
              </label>
              <textarea
                name="description"
                defaultValue={project.description ?? ""}
                className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:bg-white"
                rows={4}
              />
            </div>

            {canManageProject ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4">
                <p className="text-xs font-semibold text-amber-950">
                  نقل ملكية المشروع
                </p>
                <p className="mt-1 text-xs text-amber-900/80">
                  يمكن للمالك والمدير نقل الملكية إلى مشارك مسجّل في المشروع.
                  يحتفظ المالك السابق بدور مدير بعد النقل.
                </p>
                {ownershipTransferOptions.length > 0 ? (
                  <label className="mt-3 block">
                    <span className="mb-1 block text-xs font-medium text-amber-950/90">
                      المالك الجديد (اختياري)
                    </span>
                    <select
                      name="transferOwnerTo"
                      defaultValue=""
                      className="w-full rounded-2xl border border-amber-300/80 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-amber-600 focus:ring-2 focus:ring-amber-100"
                    >
                      <option value="">— بدون تغيير —</option>
                      {ownershipTransferOptions.map((member) => (
                        <option
                          key={member.membershipNumber}
                          value={member.membershipNumber}
                        >
                          {member.displayName} ({member.membershipNumber})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="mt-2 text-xs text-amber-900/75">
                    أضف عضوًا آخر إلى المشروع لتتمكن من نقل الملكية.
                  </p>
                )}
              </div>
            ) : null}
            <section className="rounded-xl border border-red-200 bg-red-50/40 p-4">
              <h3 className="text-sm font-semibold text-red-800">
                حذف المشروع
              </h3>
              <p className="mt-2 text-xs leading-6 text-slate-700">
                الحذف نهائي ويزيل مهام المشروع وفرصه وطلبات التقديم غير المقبولة
                وقائمة فريقه، دون حذف حسابات الأعضاء۔ المشاريع المرتبطة بسجلات
                إنجاز أو مشاركات محفوظة تُحمى من الحذف؛ يمكنك أرشفتها بدلاً من
                ذلك۔
              </p>
              {!confirmDelete ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setConfirmDelete(true)}
                  className="mt-3 cursor-pointer rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-800 transition-colors duration-150 hover:border-red-700 hover:bg-red-700 hover:text-white active:border-red-900 active:bg-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-red-300 disabled:hover:bg-white disabled:hover:text-red-800"
                >
                  حذف المشروع…
                </button>
              ) : (
                <div className="mt-3 space-y-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    للتأكيد، اكتب اسم المشروع: {project.name}
                    <input
                      value={deleteName}
                      onChange={(e) => setDeleteName(e.target.value)}
                      className="mt-2 w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm"
                      autoComplete="off"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        isDeleting ||
                        isSaving ||
                        deleteName.trim() !== project.name.trim()
                      }
                      onClick={() => void onDelete()}
                      className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {isDeleting ? "جارٍ الحذف…" : "تأكيد حذف المشروع"}
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => {
                        setConfirmDelete(false);
                        setDeleteName("");
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      تراجع
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
          <div className="shrink-0 space-y-3 border-t border-slate-200 bg-slate-50/80 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
            {saveError ? (
              <p className="text-sm text-red-600">{saveError}</p>
            ) : null}
            <button
              type="submit"
              disabled={isSaving || isDeleting}
              className="inline-flex w-full items-center justify-center rounded-2xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {isSaving ? "جار الحفظ..." : "حفظ التعديلات"}
            </button>
          </div>
        </form>
      </article>
    </DashboardModalOverlay>
  );
}

interface AddTaskModalProps {
  isCreatingTask: boolean;
  taskError: string | null;
  memberOptions: VmsProjectMember[];
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function AddTaskModal({
  isCreatingTask,
  taskError,
  memberOptions,
  onClose,
  onSubmit,
}: AddTaskModalProps) {
  return (
    <DashboardModalOverlay
      onClose={onClose}
      className="z-40 bg-slate-950/55 backdrop-blur-[2px]"
    >
      <article
        className="flex min-h-0 max-h-[min(92dvh,760px)] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="shrink-0 border-b border-slate-200 bg-linear-to-l from-cyan-50 via-white to-emerald-50 px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-lg font-bold text-slate-950">
                إضافة مهمة جديدة
              </p>
              <p className="mt-1 text-xs text-slate-600">
                أضف التفاصيل الأساسية ثم احفظ المهمة لتظهر في لوحة المشروع.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-slate-400 hover:text-slate-800"
            >
              إغلاق
            </button>
          </div>
        </div>

        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 sm:p-6">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
              <p className="mb-3 text-xs font-semibold tracking-wide text-slate-500">
                البيانات الأساسية
              </p>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="xl:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    عنوان المهمة
                  </label>
                  <input
                    name="name"
                    placeholder="مثال: تجهيز تقرير الأنشطة الأسبوعي"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    التكليف
                  </label>
                  <select
                    name="assignedTo"
                    defaultValue=""
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                  >
                    <option value="">غير مسند</option>
                    {memberOptions.map((member) => (
                      <option
                        key={member.membershipNumber}
                        value={member.membershipNumber}
                      >
                        {member.displayName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    الحالة
                  </label>
                  <select
                    name="status"
                    defaultValue="open"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                  >
                    <option value="open">مفتوحة</option>
                    <option value="in_progress">قيد التنفيذ</option>
                    <option value="archived">مؤرشفة</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    الأولوية
                  </label>
                  <select
                    name="priority"
                    defaultValue="medium"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                  >
                    <option value="low">منخفضة</option>
                    <option value="medium">متوسطة</option>
                    <option value="high">عالية</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    الموعد
                  </label>
                  <DateInput
                    name="dueDate"
                    type="date"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    النقاط
                  </label>
                  <input
                    name="points"
                    type="number"
                    min={1}
                    defaultValue={1}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <label className="mb-1 block text-xs font-medium text-slate-600">
                تفاصيل المهمة
              </label>
              <textarea
                name="description"
                placeholder="أضف وصفًا قصيرًا يوضح المطلوب ومعايير الإنجاز."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                rows={3}
              />
            </div>
          </div>

          <div className="shrink-0 space-y-3 border-t border-slate-200 bg-slate-50/80 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
            {taskError ? (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {taskError}
              </p>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:text-slate-900"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={isCreatingTask}
                className="rounded-xl bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                {isCreatingTask ? "جار الإضافة..." : "إضافة المهمة"}
              </button>
            </div>
          </div>
        </form>
      </article>
    </DashboardModalOverlay>
  );
}

interface LeaveProjectConfirmModalProps {
  projectName: string;
  isLeaving: boolean;
  leaveError: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function LeaveProjectConfirmModal({
  projectName,
  isLeaving,
  leaveError,
  onClose,
  onConfirm,
}: LeaveProjectConfirmModalProps) {
  return (
    <DashboardModalOverlay
      onClose={onClose}
      layout="center"
      className="z-50 bg-slate-900/40"
    >
      <article
        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-base font-semibold text-slate-950">مغادرة المشروع</p>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          هل أنت متأكد من مغادرة المشروع «{projectName}»؟ لن تتمكن من الوصول إلى
          مهامه وفعالياته وأنديته حتى تنضم إليه مجدداً.
        </p>
        {leaveError ? (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {leaveError}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isLeaving}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLeaving}
            className="rounded-xl border border-red-200 bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-400"
          >
            {isLeaving ? "جار المغادرة..." : "نعم، مغادرة المشروع"}
          </button>
        </div>
      </article>
    </DashboardModalOverlay>
  );
}

interface RemoveProjectMemberConfirmModalProps {
  memberDisplayName: string;
  membershipNumber: string;
  isRemoving: boolean;
  removeError: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function RemoveProjectMemberConfirmModal({
  memberDisplayName,
  membershipNumber,
  isRemoving,
  removeError,
  onClose,
  onConfirm,
}: RemoveProjectMemberConfirmModalProps) {
  return (
    <DashboardModalOverlay
      onClose={onClose}
      layout="center"
      className="z-50 bg-slate-900/40"
    >
      <article
        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-base font-semibold text-slate-950">
          إزالة عضو من المشروع
        </p>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          هل أنت متأكد من إزالة «{memberDisplayName}» ({membershipNumber}) من
          المشروع؟ لن يتمكن من الوصول إلى مهامه وفعالياته حتى ينضم مجدداً.
        </p>
        {removeError ? (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {removeError}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isRemoving}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isRemoving}
            className="rounded-xl border border-red-200 bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-400"
          >
            {isRemoving ? "جار الإزالة..." : "نعم، إزالة العضو"}
          </button>
        </div>
      </article>
    </DashboardModalOverlay>
  );
}

interface MembersModalProps {
  projectMembers: VmsProjectMember[];
  projectOwnerMembershipNumber: string;
  actorMembershipNumber: string | null;
  canManageMembers: boolean;
  canManageProject: boolean;
  removingMembershipNumber: string | null;
  updatingRoleMembershipNumber: string | null;
  roleUpdateError: string | null;
  onSelectMember: (member: VmsProjectMember) => void;
  onRequestRemove: (member: VmsProjectMember) => void;
  onChangeMemberRole: (
    member: VmsProjectMember,
    role: "member" | "manager",
  ) => void;
  onClose: () => void;
}

export function MembersModal({
  projectMembers,
  projectOwnerMembershipNumber,
  actorMembershipNumber,
  canManageMembers,
  canManageProject,
  removingMembershipNumber,
  updatingRoleMembershipNumber,
  roleUpdateError,
  onSelectMember,
  onRequestRemove,
  onChangeMemberRole,
  onClose,
}: MembersModalProps) {
  const [searchQuery, setSearchQuery] = useState("");

  const sortedMembers = useMemo(
    () => sortProjectMembers(projectMembers, projectOwnerMembershipNumber),
    [projectMembers, projectOwnerMembershipNumber],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleMembers = useMemo(() => {
    if (!normalizedQuery) {
      return sortedMembers;
    }

    return sortedMembers.filter((member) => {
      const haystack =
        `${member.displayName} ${member.membershipNumber} ${projectMemberRoleLabel(member.role)}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [normalizedQuery, sortedMembers]);

  const managerCount = projectMembers.filter(
    (member) => member.role === "manager",
  ).length;

  return (
    <DashboardModalOverlay
      onClose={onClose}
      className="z-40 bg-slate-950/55 backdrop-blur-[2px]"
    >
      <article
        className="flex min-h-0 max-h-[min(92dvh,760px)] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:max-w-3xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-slate-200 bg-linear-to-l from-cyan-50 via-white to-emerald-50 px-4 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-lg font-bold text-slate-950">أعضاء المشروع</p>
              <p className="mt-1 text-xs leading-5 text-slate-600">
                {projectMembers.length === 0
                  ? "لا يوجد أعضاء في هذا المشروع حالياً."
                  : `${projectMembers.length} ${projectMembers.length === 1 ? "عضو" : "أعضاء"}${managerCount > 0 ? ` • ${managerCount} ${managerCount === 1 ? "مدير" : "مديرون"}` : ""}`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 transition hover:border-slate-400 hover:text-slate-800"
            >
              <FiX className="h-4 w-4" aria-hidden />
            </button>
          </div>

          {projectMembers.length > 4 ? (
            <label className="relative mt-4 block">
              <FiSearch
                className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="ابحث بالاسم أو رقم العضوية..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-3 text-sm text-slate-800 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
              />
            </label>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          {projectMembers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                لا يوجد أعضاء بعد
              </p>
              <p className="mt-1 text-xs text-slate-500">
                سيظهر أعضاء المشروع هنا عند انضمامهم.
              </p>
            </div>
          ) : null}

          {projectMembers.length > 0 && visibleMembers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-8 text-center">
              <p className="text-sm text-slate-600">
                لا توجد نتائج مطابقة لبحثك.
              </p>
            </div>
          ) : null}

          <ul className="space-y-2">
            {visibleMembers.map((member) => {
              const isOwner =
                member.role === "owner" ||
                member.membershipNumber === projectOwnerMembershipNumber;
              const isSelf = member.membershipNumber === actorMembershipNumber;
              const isUpdatingRole =
                updatingRoleMembershipNumber === member.membershipNumber;
              const canRemove =
                canManageMembers &&
                !isOwner &&
                !isSelf &&
                removingMembershipNumber !== member.membershipNumber &&
                !isUpdatingRole;
              const isRemoving =
                removingMembershipNumber === member.membershipNumber;
              const canPromote =
                canManageProject &&
                !isOwner &&
                !isSelf &&
                !isRemoving &&
                !isUpdatingRole &&
                (member.role === "member" || member.role === "observer");
              const canDemote =
                canManageProject &&
                !isOwner &&
                !isSelf &&
                !isRemoving &&
                !isUpdatingRole &&
                member.role === "manager";
              const hasActions =
                canPromote ||
                canDemote ||
                canRemove ||
                isRemoving ||
                isUpdatingRole;

              return (
                <li
                  key={`member-${member.projectId}-${member.membershipNumber}`}
                  className={`overflow-hidden rounded-2xl shadow-sm transition hover:shadow-md ${projectMemberCardBorderClass(member.role, isOwner)}`}
                >
                  <div className="flex items-stretch gap-0">
                    <button
                      type="button"
                      onClick={() => onSelectMember(member)}
                      className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-right transition hover:bg-slate-50 sm:px-4 sm:py-3.5"
                      title="عرض معلومات العضو"
                    >
                      <span
                        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-sm font-semibold shadow-sm ${memberAvatarTone(member.membershipNumber)}`}
                      >
                        {memberInitials(
                          member.displayName,
                          member.membershipNumber,
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                            {member.displayName}
                          </span>
                          {isSelf ? (
                            <span className="inline-flex rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800">
                              أنت
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${projectMemberRoleBadgeClass(member.role, isOwner)}`}
                          >
                            {projectMemberRoleLabel(
                              isOwner ? "owner" : member.role,
                            )}
                          </span>
                          <span
                            className="font-mono text-[11px] text-slate-500"
                            dir="ltr"
                          >
                            {member.membershipNumber}
                          </span>
                        </span>
                      </span>
                    </button>

                    {hasActions ? (
                      <div className="flex shrink-0 flex-col border-s border-slate-100">
                        {canPromote ? (
                          <button
                            type="button"
                            onClick={() =>
                              onChangeMemberRole(member, "manager")
                            }
                            className="inline-flex flex-1 flex-col items-center justify-center gap-1 px-3 py-2 text-[11px] font-semibold text-violet-800 transition hover:bg-violet-50 sm:min-w-[4.5rem] sm:px-4"
                            title={`ترقية ${member.displayName} إلى مدير`}
                          >
                            <FiArrowUp className="h-4 w-4" aria-hidden />
                            <span>ترقية</span>
                          </button>
                        ) : null}
                        {canDemote ? (
                          <button
                            type="button"
                            onClick={() => onChangeMemberRole(member, "member")}
                            className="inline-flex flex-1 flex-col items-center justify-center gap-1 border-t border-slate-100 px-3 py-2 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-50 sm:min-w-[4.5rem] sm:px-4"
                            title={`إرجاع ${member.displayName} إلى عضو`}
                          >
                            <FiArrowDown className="h-4 w-4" aria-hidden />
                            <span>خفض</span>
                          </button>
                        ) : null}
                        {canRemove ? (
                          <button
                            type="button"
                            onClick={() => onRequestRemove(member)}
                            className={`inline-flex flex-1 flex-col items-center justify-center gap-1 px-3 py-2 text-[11px] font-semibold text-red-700 transition hover:bg-red-50 sm:min-w-[4.5rem] sm:px-4 ${canPromote || canDemote ? "border-t border-slate-100" : ""}`}
                            title={`إزالة ${member.displayName}`}
                          >
                            <FiUserMinus className="h-4 w-4" aria-hidden />
                            <span className="hidden sm:inline">إزالة</span>
                          </button>
                        ) : isRemoving ? (
                          <span className="inline-flex flex-1 items-center justify-center px-3 py-2 text-[11px] text-slate-500 sm:min-w-[4.5rem]">
                            جار الإزالة...
                          </span>
                        ) : isUpdatingRole ? (
                          <span className="inline-flex flex-1 items-center justify-center px-3 py-2 text-[11px] text-slate-500 sm:min-w-[4.5rem]">
                            جار التحديث...
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="shrink-0 border-t border-slate-200 bg-slate-50/80 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          {roleUpdateError ? (
            <p className="mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {roleUpdateError}
            </p>
          ) : null}
          <p className="text-center text-xs text-slate-500 sm:text-right">
            {canManageProject
              ? "اضغط على أي عضو لعرض معلومات التواصل. يمكنك ترقية الأعضاء إلى مدير أو إرجاعهم إلى متطوع."
              : "اضغط على أي عضو لعرض معلومات التواصل."}
          </p>
        </div>
      </article>
    </DashboardModalOverlay>
  );
}

interface ProjectEventsModalProps {
  events: VmsEvent[];
  isLoading: boolean;
  hasError: boolean;
  canCreateEvents: boolean;
  isCreatingEvent: boolean;
  createError: string | null;
  onClose: () => void;
  onCreateEvent: (event: FormEvent<HTMLFormElement>) => void;
}

export function ProjectEventsModal({
  events,
  isLoading,
  hasError,
  canCreateEvents,
  isCreatingEvent,
  createError,
  onClose,
  onCreateEvent,
}: ProjectEventsModalProps) {
  return (
    <DashboardModalOverlay onClose={onClose} className="z-40 bg-slate-900/40">
      <article
        className="flex min-h-0 max-h-[min(92dvh,760px)] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
          <p className="text-base font-semibold text-slate-950">
            فعاليات المشروع
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-1 text-xs text-slate-600"
          >
            إغلاق
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5">
          {canCreateEvents ? (
            <form
              onSubmit={onCreateEvent}
              className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-5"
            >
              <input
                name="name"
                placeholder="اسم الفعالية"
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cyan-600"
                required
              />
              <DateInput
                name="startTime"
                type="datetime-local"
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cyan-600"
              />
              <DateInput
                name="endTime"
                type="datetime-local"
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cyan-600"
              />
              <select
                name="status"
                defaultValue="draft"
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cyan-600"
              >
                <option value="draft">مسودة</option>
                <option value="public">منشورة</option>
                <option value="archived">مؤرشفة</option>
              </select>
              <button
                type="submit"
                disabled={isCreatingEvent}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-500"
              >
                {isCreatingEvent ? "جار الإضافة..." : "إضافة فعالية"}
              </button>
              <textarea
                name="description"
                placeholder="وصف الفعالية"
                className="md:col-span-5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cyan-600"
                rows={2}
              />
            </form>
          ) : (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              إنشاء الفعاليات متاح فقط لمالك المشروع ومديري المشروع.
            </p>
          )}

          {createError ? (
            <p className="mt-2 text-sm text-red-600">{createError}</p>
          ) : null}

          <div className="mt-5 space-y-3">
            {isLoading ? (
              <p className="text-sm text-slate-500">جار تحميل الفعاليات...</p>
            ) : null}
            {!isLoading && hasError ? (
              <p className="text-sm text-red-600">
                تعذر تحميل فعاليات المشروع.
              </p>
            ) : null}
            {!isLoading && !hasError && events.length === 0 ? (
              <p className="text-sm text-slate-500">
                لا توجد فعاليات مرتبطة بهذا المشروع حالياً.
              </p>
            ) : null}

            {!isLoading &&
              !hasError &&
              events.map((eventItem) => (
                <article
                  key={eventItem.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <p className="text-sm font-semibold text-slate-900">
                      {eventItem.name}
                    </p>
                    <Link
                      to={`/event/${eventItem.id}`}
                      className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                    >
                      عرض الفعالية
                    </Link>
                  </div>
                  <div className="mt-2 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
                    <p>البداية: {formatDateTimeEnCA(eventItem.startTime)}</p>
                    <p>النهاية: {formatDateTimeEnCA(eventItem.endTime)}</p>
                    <p>الحالة: {eventStatusLabel(eventItem.status)}</p>
                  </div>
                </article>
              ))}
          </div>
        </div>
      </article>
    </DashboardModalOverlay>
  );
}
