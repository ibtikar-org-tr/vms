import { useNow } from '../../../hooks/useNow'
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { VolunteerWarning } from "../../../api/operations";
import { VolunteerWarnings } from "./VolunteerWarnings";
import { opsSend } from "../../../api/operations";
import { getStoredUser } from "../../../utils/auth";
import {
  useResource,
  useMutation,
  Feedback,
  Empty,
  Loading,
  date,
} from "./shared";
type Request = {
  id: string;
  title: string;
  starts_at: string;
  deadline_at: string;
  reason: string | null;
  status: string;
};
type Shift = {
  id: string;
  position_id?: string | null;
  title: string;
  starts_at: string;
  ends_at: string;
  project_name: string;
};
type Row = {
  hours_requested_at?: string | null;
  manual_flag_id?: string | null;
  warnings?: VolunteerWarning[];
  membership_number: string;
  display_name: string;
  attendance: string;
  request_id: string | null;
  request_status: string | null;
  reason: string | null;
  review_note: string;
  deadline_at: string | null;
};
const status: Record<string, string> = {
  awaiting: "بانتظار العذر",
  submitted: "العذر بانتظار المراجعة",
  accepted: "عذر مقبول",
  rejected: "عذر غير معتمد",
  expired: "انتهت المهلة دون رد",
  corrected: "تم تصحيح الحضور",
};
export function Attendance() {
  const [params] = useSearchParams();
  const r = useResource<{ shifts: Shift[]; mine: Request[] }>("/attendance"),
    [selected, setSelected] = useState(params.get("shift") || "");
  const requested = params.get('shift') || '';
  const [previousRequested, setPreviousRequested] = useState(requested);
  if (requested !== previousRequested) { setPreviousRequested(requested); setSelected(requested); }
  if (r.loading && !r.data) return <Loading />;
  return (
    <>
      <Feedback error={r.error} />
      <p className="ops-prose">
        حدّد الحاضرين ثم أكّد حضورهم لإرسال طلب تسجيل الساعات إليهم فقط. يمكنك
        تسجيل الغياب وحده، أو إرسال نموذج عذر بمهلة ثلاثة أيام.
      </p>
      {!!r.data?.mine.length && (
        <section>
          <h2 className="ops-section-title">طلبات توضيح الغياب الخاصة بك</h2>
          <div className="ops-list">
            {r.data.mine.map((q) => (
              <Reason key={q.id} item={q} reload={r.reload} />
            ))}
          </div>
        </section>
      )}
      {r.data?.shifts.length ? (
        <>
          <label>
            يوم فرصة التطوع — قائمة الحضور للإدارة
            <select
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">اختر يوم فرصة التطوع</option>
              {r.data.shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  فرصة التطوع: {s.title} · المشروع: {s.project_name} ·{" "}
                  {date(s.starts_at)}
                </option>
              ))}
            </select>
          </label>
          {selected && <Roster key={selected} id={selected} />}
        </>
      ) : (
        <Empty>
          لا توجد أيام تطوع تديرها حالياً. حدّد الأيام عند إنشاء فرصة التطوع
          ليظهر المقبولون فيها هنا. إذا وصلك نموذج غياب سيظهر هنا أيضاً، وسيصلك
          إشعار به.
        </Empty>
      )}
    </>
  );
}
function Reason({ item: q, reload }: { item: Request; reload: () => void }) {
  const m = useMutation(reload);
  return (
    <article className="ops-list-row">
      <div className="ops-row-main">
        <h3>{q.title}</h3>
        <p>موعد التطوع: {date(q.starts_at)}</p>
        <p>آخر موعد للرد: {date(q.deadline_at)}</p>
        <p>{status[q.status]}</p>
        {q.reason && <p className="ops-prose">{q.reason}</p>}
        {q.status === "awaiting" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void m.run(
                () =>
                  opsSend(`/absence/${q.id}/respond`, {
                    reason: f.get("reason"),
                  }),
                "تم إرسال العذر للإدارة.",
              );
            }}
          >
            <label>
              سبب عدم الحضور
              <textarea
                name="reason"
                required
                minLength={3}
                maxLength={2000}
                rows={3}
              />
            </label>
            <button className="ops-button primary" disabled={m.busy}>
              إرسال العذر
            </button>
          </form>
        )}
        <Feedback {...m} />
      </div>
    </article>
  );
}
function Roster({ id }: { id: string }) {
  const r = useResource<{ shift: Shift; roster: Row[] }>(`/attendance/${id}`);
  const now = useNow();
  const confirmation = useMutation(r.reload);
  if (r.loading && !r.data) return <Loading />;
  return (
    <>
      <Feedback error={r.error} />
      <h2 className="ops-section-title">الحضور والأعذار</h2>
      <p>
        «لم يحضر» يسجّل الغياب فقط. «إرسال نموذج عذر» يرسل طلب التوضيح، والقائمة
        السوداء قرار مستقل يتطلب سبباً.
      </p>
      <div className="ops-toolbar mt-4">
        <button
          className="ops-button primary"
          disabled={
            confirmation.busy ||
            !r.data ||
            Date.parse(r.data.shift.ends_at) > now ||
            !r.data.roster.some(
              (row) => row.attendance === "attended" && !row.hours_requested_at,
            )
          }
          onClick={() =>
            void confirmation.run(
              () => opsSend(`/attendance/${id}/confirm`),
              "تم تأكيد الحضور وإرسال طلب تسجيل الساعات للحاضرين فقط.",
            )
          }
        >
          تأكيد الحضور وطلب الساعات
        </button>
        <p className="ops-muted">
          يُرسل بعد انتهاء يوم التطوع، دون تكرار الطلب لمن وصله سابقاً.
        </p>
      </div>
      <Feedback {...confirmation} />
      {r.data?.roster.length ? (
        <div className="ops-list">
          {r.data.roster.map((row) => (
            <AttendanceRow
              key={row.membership_number}
              row={row}
              shiftId={id}
              reload={r.reload}
              ended={Date.parse(r.data!.shift.ends_at) <= now}
              started={Date.parse(r.data!.shift.starts_at) <= now}
            />
          ))}
        </div>
      ) : (
        <Empty>
          لا يوجد متطوعون مقبولون أو مسجّلون بمقاعد مؤكدة لهذا الموعد.
        </Empty>
      )}
    </>
  );
}
function AttendanceRow({
  row: r,
  shiftId,
  reload,
  ended,
  started,
}: {
  row: Row;
  shiftId: string;
  reload: () => void;
  ended: boolean;
  started: boolean;
}) {
  const m = useMutation(reload),
    [review, setReview] = useState(false);
  return (
    <article className="ops-list-row">
      <div className="ops-row-main">
        <h3>الاسم: {r.display_name}</h3>
        <small>رقم العضوية: {r.membership_number}</small>
        <p>
          {r.attendance === "attended"
            ? "حضر"
            : r.attendance === "absent"
              ? "غائب"
              : "لم يسجّل الحضور بعد"}
        </p>
        {r.hours_requested_at && (
          <p className="ops-muted">أُرسل طلب تسجيل الساعات لهذا المتطوع.</p>
        )}
        <VolunteerWarnings warnings={r.warnings} />
        <div className="ops-toolbar">
          <button
            className="ops-button"
            disabled={m.busy || !started || r.attendance === "attended"}
            onClick={() =>
              void m.run(() =>
                opsSend(`/attendance/${shiftId}/${r.membership_number}/mark`, {
                  status: "attended",
                }),
              )
            }
          >
            حضر
          </button>
          <button
            className="ops-button"
            disabled={m.busy || !ended || !!r.request_id}
            onClick={() =>
              void m.run(() =>
                opsSend(`/attendance/${shiftId}/${r.membership_number}/mark`, {
                  status: "absent",
                  requestExcuse: true,
                }),
              )
            }
          >
            إرسال نموذج عذر
          </button>
          <button
            className="ops-button"
            disabled={m.busy || !ended || r.attendance === "absent"}
            onClick={() =>
              void m.run(() =>
                opsSend(`/attendance/${shiftId}/${r.membership_number}/mark`, {
                  status: "absent",
                  requestExcuse: false,
                }),
              )
            }
          >
            لم يحضر
          </button>
        </div>
        <AttendanceFlag
          row={r}
          shiftId={shiftId}
          ended={ended}
          reload={reload}
        />
        {r.request_status && (
          <>
            <p>
              {status[r.request_status]}
              {r.deadline_at && ` · آخر موعد: ${date(r.deadline_at)}`}
            </p>
            {r.reason && (
              <blockquote className="ops-prose">{r.reason}</blockquote>
            )}
            {r.review_note && (
              <p className="ops-prose">ملاحظة المراجعة: {r.review_note}</p>
            )}
            {["submitted", "expired", "rejected"].includes(
              r.request_status,
            ) && (
              <>
                <button
                  className="ops-button"
                  onClick={() => setReview(!review)}
                >
                  مراجعة العذر أو تصحيح الملاحظة
                </button>
                {review && (
                  <form
                    className="ops-review"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void m.run(() =>
                        opsSend(`/absence/${r.request_id}/review`, {
                          accepted: f.get("decision") === "yes",
                          note: f.get("note"),
                        }),
                      );
                    }}
                  >
                    <label>
                      القرار
                      <select name="decision">
                        <option value="yes">
                          قبول العذر وإزالة الملاحظة النشطة
                        </option>
                        <option value="no">
                          عدم قبول العذر وتسجيل ملاحظة إدارية
                        </option>
                      </select>
                    </label>
                    <label>
                      سبب القرار
                      <textarea
                        name="note"
                        required
                        minLength={3}
                        maxLength={1000}
                        rows={2}
                      />
                    </label>
                    <button className="ops-button primary" disabled={m.busy}>
                      حفظ القرار
                    </button>
                  </form>
                )}
              </>
            )}
          </>
        )}
        <Feedback {...m} />
      </div>
    </article>
  );
}

function AttendanceFlag({
  row,
  shiftId,
  ended,
  reload,
}: {
  row: Row;
  shiftId: string;
  ended: boolean;
  reload: () => void;
}) {
  const [mode, setMode] = useState<"add" | "clear" | null>(null),
    m = useMutation(reload);
  if (row.membership_number === getStoredUser()?.membershipNumber) return null;
  return (
    <div className="my-3">
      <button
        className="ops-button"
        disabled={!ended || m.busy}
        onClick={() => setMode(row.manual_flag_id ? "clear" : "add")}
      >
        {row.manual_flag_id
          ? "إزالة ملاحظة القائمة السوداء"
          : "إضافة إلى القائمة السوداء"}
      </button>
      {mode && (
        <form
          className="ops-review mt-3 max-w-xl"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const ok = await m.run(
              () =>
                opsSend(
                  `/attendance/${shiftId}/${row.membership_number}/flag${mode === "clear" ? "/clear" : ""}`,
                  { reason: data.get("reason") },
                ),
              mode === "add"
                ? "تم تسجيل الملاحظة الإدارية مع السبب."
                : "تمت إزالة الملاحظة النشطة مع توثيق التصحيح.",
            );
            if (ok) setMode(null);
          }}
        >
          <p className="ops-muted">
            تظهر الملاحظة واسمك وسببها لإدارة أي مشروع يراجع طلب تطوع لاحقاً
            لهذا العضو. لا يُرفض طلبه الجديد تلقائياً.
          </p>
          <label>
            {mode === "add"
              ? "سبب الإضافة — مطلوب"
              : "سبب إزالة الملاحظة — مطلوب"}
            <textarea
              name="reason"
              required
              minLength={3}
              maxLength={1000}
              rows={3}
              autoFocus
            />
          </label>
          <div className="flex gap-2">
            <button className="ops-button primary" disabled={m.busy}>
              حفظ السبب والتأكيد
            </button>
            <button
              type="button"
              className="ops-button"
              disabled={m.busy}
              onClick={() => setMode(null)}
            >
              إلغاء
            </button>
          </div>
        </form>
      )}
      <Feedback {...m} />
    </div>
  );
}
