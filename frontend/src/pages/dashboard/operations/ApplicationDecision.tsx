import { useId, useState } from "react";
import { opsSend } from "../../../api/operations";
import { Feedback, useMutation } from "./shared";

export function ApplicationDecision({
  id,
  reload,
  notificationId,
}: {
  id: string;
  reload: () => void;
  notificationId?: string;
}) {
  const [rejecting, setRejecting] = useState(false),
    [reason, setReason] = useState(""),
    [adminNote, setAdminNote] = useState(""),
    reasonId = useId();
  const m = useMutation(reload);
  async function decide(status: "accepted" | "rejected") {
    const ok = await m.run(
      async () => {
        await opsSend(`/applications/${id}/review`, {
          status,
          note: status === "rejected" ? reason.trim() : "تم قبول طلب التطوّع.",
          adminNote: status === 'rejected' ? adminNote.trim() : '',
        });
        if (notificationId)
          await opsSend("/notifications/read", { id: notificationId }).catch(
            () => {},
          );
      },
      status === "accepted"
        ? "تم قبول الطلب وإشعار المتقدّم."
        : "تم رفض الطلب وإشعار المتقدّم.",
    );
    if (ok) {
      setRejecting(false);
      setReason("");
      setAdminNote("");
    }
  }
  return (
    <div className="min-w-0 max-w-full">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="ops-button primary"
          disabled={m.busy}
          onClick={() => void decide("accepted")}
        >
          قبول
        </button>
        <button
          type="button"
          className="ops-button"
          disabled={m.busy}
          onClick={() => setRejecting(true)}
        >
          رفض
        </button>
      </div>
      {rejecting && (
        <form
          className="mt-3 grid w-72 max-w-full gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void decide("rejected");
          }}
        >
          <label htmlFor={reasonId}>رسالة للمتطوع — اختيارية</label>
          <textarea
            id={reasonId}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            autoFocus
            maxLength={1000}
            rows={3}
            className="w-full rounded-lg border border-emerald-900/20 bg-white p-2 text-sm"
            placeholder="يمكنك تركها فارغة وتأكيد الرفض مباشرة"
          />
          <label htmlFor={`${reasonId}-admin`}>رسالة للإدارة — اختيارية</label>
          <textarea id={`${reasonId}-admin`} value={adminNote} onChange={e => setAdminNote(e.target.value)} maxLength={1000} rows={3} className="w-full rounded-lg border border-emerald-900/20 bg-white p-2 text-sm" placeholder="تظهر لمسؤولي المشاريع عند مراجعة طلبات هذا المتطوع، ولا تظهر له" />
          <div className="flex flex-wrap gap-2">
            <button
              className="ops-button"
              disabled={m.busy}
            >
              تأكيد الرفض
            </button>
            <button
              type="button"
              className="ops-button"
              disabled={m.busy}
              onClick={() => setRejecting(false)}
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
