import { useCallback, useEffect, useState } from "react";
import {
  Copy,
  Download,
  Mail,
  Megaphone,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import {
  continueAssemblyAnnouncement,
  createAssemblyAnnouncement,
  downloadAssemblyMembersCsv,
  fetchAssemblyAccess,
  fetchAssemblyAnnouncement,
  fetchAssemblyAnnouncements,
  retryAssemblyAnnouncement,
} from "../../../api/vms";
import type {
  AssemblyAnnouncement,
  AssemblyAnnouncementFailure,
} from "../../../types/vms";
import {
  AnnouncementImageField,
  AnnouncementLivePreview,
} from "../../announcements/AnnouncementLivePreview";
function announcementStatusLabel(status: AssemblyAnnouncement["status"]) {
  if (status === "sent") return "أُرسلت";
  if (status === "partial") return "أُرسلت جزئياً";
  if (status === "sending" || status === "queued") return "جارٍ الإرسال";
  return "فشلت";
}

function announcementDone(status: AssemblyAnnouncement["status"]) {
  return status === "sent" || status === "partial" || status === "failed";
}

function announcementProgress(item: AssemblyAnnouncement) {
  const telegramTotal = item.sendTelegram ? item.telegramTotal : 0;
  const emailTotal = item.sendEmail ? item.emailTotal : 0;
  const total = telegramTotal + emailTotal + (item.inAppSent || 0);
  const done =
    (item.sendTelegram ? item.telegramSent + item.telegramFailed : 0) +
    (item.sendEmail ? item.emailSent + item.emailFailed : 0) +
    (item.inAppSent || 0);
  const percent =
    item.sendInApp && !item.inAppDelivered
      ? 2
      : total > 0
        ? Math.min(100, Math.round((done / total) * 100))
        : item.status === "queued"
          ? 2
          : 0;
  return { total, done, percent };
}

function channelLabel(channel: AssemblyAnnouncementFailure["channel"]) {
  return channel === "telegram" ? "تيليغرام" : "بريد";
}

function formatTelegramLabel(username: string) {
  const trimmed = username.trim();
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

function telegramProfileUrl(username: string) {
  const handle = username.replace(/^@/, "").trim();
  return `https://t.me/${encodeURIComponent(handle)}`;
}

function messageCopyText(item: Pick<AssemblyAnnouncement, "subject" | "body">) {
  return `${item.subject.trim()}\n\n${item.body.trim()}`;
}

function downloadFailuresCsv(failures: AssemblyAnnouncementFailure[]) {
  const header = [
    "القناة",
    "رقم العضوية",
    "الاسم",
    "البريد",
    "الهاتف",
    "تيليغرام",
    "السبب",
  ];
  const rows = failures.map((item) =>
    [
      channelLabel(item.channel),
      item.membershipNumber ?? "",
      item.displayName ?? "",
      item.email ?? "",
      item.phoneNumber ?? "",
      item.telegramUsername ? formatTelegramLabel(item.telegramUsername) : "",
      item.error ?? "",
    ]
      .map((value) => `"${value.replace(/"/g, '""')}"`)
      .join(","),
  );
  const csv = `\uFEFF${[header.join(","), ...rows].join("\n")}`;
  const objectUrl = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = "assembly-announcement-failures.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export function CommunityAdminTools() {
  const [isLeadership, setIsLeadership] = useState(false);
  const [accessChecked, setAccessChecked] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [sendEmail, setSendEmail] = useState(false);
  const [sendTelegram, setSendTelegram] = useState(false);
  const [sendInApp, setSendInApp] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<AssemblyAnnouncement[]>(
    [],
  );
  const [progress, setProgress] = useState<AssemblyAnnouncement | null>(null);
  const [failures, setFailures] = useState<AssemblyAnnouncementFailure[]>([]);
  const [watchingId, setWatchingId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const emailFailures = failures.filter((item) => item.channel === "email");
  const telegramFailures = failures.filter(
    (item) => item.channel === "telegram",
  );
  useEffect(() => {
    let cancelled = false;
    void fetchAssemblyAccess()
      .then((payload) => {
        if (!cancelled) {
          setIsLeadership(payload.isAssemblyLeadership);
          setAccessChecked(true);
        }
      })
      .catch(() => {
        if (!cancelled) setAccessChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadAnnouncements = useCallback(async () => {
    try {
      const payload = await fetchAssemblyAnnouncements();
      setAnnouncements(payload.announcements);
    } catch {
      setAnnouncements([]);
    }
  }, []);

  useEffect(() => {
    if (isLeadership && expanded) {
      void loadAnnouncements();
    }
  }, [isLeadership, loadAnnouncements, expanded]);

  async function copyText(label: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(label);
    window.setTimeout(() => setCopied(null), 1800);
  }

  async function pumpAnnouncement(
    start: AssemblyAnnouncement,
    startNeedsContinue: boolean,
  ) {
    let announcement = start;
    let needsContinue = startNeedsContinue;
    setProgress(announcement);

    while (needsContinue && announcement?.id) {
      let next: {
        announcement: AssemblyAnnouncement;
        queued?: boolean;
        needsContinue: boolean;
      } | null = null;
      let lastError: unknown = null;

      for (let attempt = 0; attempt < 6; attempt += 1) {
        await new Promise((resolve) =>
          window.setTimeout(resolve, 400 + attempt * 250),
        );
        try {
          next = await continueAssemblyAnnouncement(announcement.id);
          lastError = null;
          break;
        } catch (error) {
          lastError = error;
        }
      }

      if (!next) {
        throw lastError instanceof Error
          ? lastError
          : new Error("تعذر متابعة الإرسال. يمكنك الضغط على متابعة الإرسال.");
      }

      announcement = next.announcement;
      needsContinue = next.queued ? false : next.needsContinue;
      setProgress(announcement);
      if (next.queued) {
        setWatchingId(announcement.id);
        break;
      }
    }

    return announcement;
  }

  useEffect(() => {
    if (!watchingId) return;

    let cancelled = false;

    async function tick(id: string) {
      try {
        const detail = await fetchAssemblyAnnouncement(id);
        if (cancelled) return;
        setProgress(detail.announcement);
        setFailures(detail.failures);
        if (announcementDone(detail.announcement.status)) {
          setWatchingId(null);
          setIsSending(false);
          if (detail.announcement.status === "failed") {
            setSendError(
              detail.announcement.lastError || "تعذر إرسال الرسالة.",
            );
          } else {
            setSendSuccess(
              `تم الإرسال. تيليغرام: ${detail.announcement.telegramSent} · بريد: ${detail.announcement.emailSent}${
                detail.announcement.status === "partial"
                  ? " · راجع من تعذر الوصول إليهم بالأسفل"
                  : ""
              }`,
            );
            setConfirmed(false);
          }
          await loadAnnouncements();
        }
      } catch {
        // Keep polling; a single failed status request should not stop the queue.
      }
    }

    void tick(watchingId);
    const handle = window.setInterval(() => void tick(watchingId), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
    };
  }, [loadAnnouncements, watchingId]);

  async function handleExport() {
    setExportError(null);
    setIsExporting(true);
    try {
      await downloadAssemblyMembersCsv();
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "تعذر التصدير.");
    } finally {
      setIsExporting(false);
    }
  }

  async function handleSend() {
    setSendError(null);
    setSendSuccess(null);
    if (!subject.trim() || !body.trim()) {
      setSendError("أدخل عنوان الرسالة ونصها.");
      return;
    }
    if (!sendEmail && !sendTelegram && !sendInApp) {
      setSendError("اختر إشعارات الموقع أو تيليغرام أو البريد.");
      return;
    }
    if (!confirmed) {
      setSendError("أكّد الإرسال لجميع الأعضاء أولاً.");
      return;
    }

    setIsSending(true);
    setFailures([]);
    try {
      const created = await createAssemblyAnnouncement({
        subject: subject.trim(),
        body: body.trim(),
        sendEmail,
        sendTelegram,
        sendInApp,
        imageUrl,
      });
      let announcement = created.announcement;
      setProgress(announcement);
      await loadAnnouncements();

      if (created.queued || created.needsContinue) {
        setWatchingId(announcement.id);
      }

      if (!created.queued && created.needsContinue) {
        announcement = await pumpAnnouncement(
          announcement,
          created.needsContinue,
        );
      }

      if (!announcementDone(announcement.status)) {
        return;
      }

      setWatchingId(null);
      const detail = await fetchAssemblyAnnouncement(announcement.id).catch(
        () => null,
      );
      if (detail) {
        setProgress(detail.announcement);
        setFailures(detail.failures);
        announcement = detail.announcement;
      }
      if (announcement.status === "failed") {
        setSendError(announcement.lastError || "تعذر إرسال الرسالة.");
      } else {
        setSendSuccess(
          `تم الإرسال. إشعارات الموقع: ${announcement.inAppSent || 0} · تيليغرام: ${announcement.telegramSent} · بريد: ${announcement.emailSent}${
            announcement.status === "partial"
              ? " · راجع من تعذر الوصول إليهم بالأسفل"
              : ""
          }`,
        );
        setConfirmed(false);
      }
      setIsSending(false);
    } catch (error) {
      setSendError(
        error instanceof Error
          ? `${error.message} إن توقف الإرسال، اضغط «متابعة الإرسال» من الرسائل السابقة.`
          : "تعذر إرسال الرسالة. يمكنك الضغط على متابعة الإرسال.",
      );
      await loadAnnouncements();
      setIsSending(false);
    }
  }

  async function watchQueuedAnnouncement(
    announcement: AssemblyAnnouncement,
    queued: boolean,
    needsContinue: boolean,
  ) {
    setProgress(announcement);
    setWatchingId(announcement.id);
    if (!queued && needsContinue) {
      await pumpAnnouncement(announcement, needsContinue);
    }
  }

  async function resumeAnnouncement(item: AssemblyAnnouncement) {
    setIsSending(true);
    setSendError(null);
    setSendSuccess(null);
    setProgress(item);
    setWatchingId(item.id);
    try {
      const next = await continueAssemblyAnnouncement(item.id);
      await watchQueuedAnnouncement(
        next.announcement,
        Boolean(next.queued),
        next.needsContinue,
      );
    } catch (error) {
      setSendError(
        error instanceof Error ? error.message : "تعذر متابعة الإرسال.",
      );
      setIsSending(false);
    }
  }

  async function retryFailed(
    item: AssemblyAnnouncement,
    channel: "email" | "telegram",
  ) {
    setIsSending(true);
    setSendError(null);
    setSendSuccess(null);
    setProgress(item);
    setWatchingId(item.id);
    try {
      const next = await retryAssemblyAnnouncement(item.id, channel);
      setSendSuccess(
        channel === "telegram"
          ? "جارٍ إعادة إرسال تيليغرام لمن تعذر الوصول إليهم..."
          : "جارٍ إعادة إرسال البريد لمن تعذر الوصول إليهم...",
      );
      await watchQueuedAnnouncement(
        next.announcement,
        Boolean(next.queued),
        next.needsContinue,
      );
    } catch (error) {
      setSendError(
        error instanceof Error
          ? error.message
          : "تعذر إعادة الإرسال لمن تعذر الوصول إليهم.",
      );
      setIsSending(false);
      setWatchingId(null);
    }
  }

  if (!accessChecked || !isLeadership) return null;
  return (
    <div className="community-admin-tools">
      <div className="community-admin-toolbar">
        <div>
          <strong>أدوات الإدارة</strong>
          <p>التواصل مع أعضاء المجتمع وتصدير بياناتهم.</p>
        </div>
        <div className="community-admin-actions">
          <button
            type="button"
            className="ops-button"
            disabled={isExporting}
            onClick={() => void handleExport()}
          >
            <Download size={16} aria-hidden="true" />
            {isExporting ? "جارٍ التصدير…" : "تصدير الأعضاء"}
            <span className="text-xs" dir="ltr">
              CSV
            </span>
          </button>
          <button
            type="button"
            className="ops-button primary"
            aria-expanded={expanded}
            aria-controls="community-broadcast"
            onClick={() => setExpanded(!expanded)}
          >
            <Megaphone size={16} aria-hidden="true" />
            رسالة جماعية
          </button>
        </div>
      </div>
      {exportError && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {exportError}
        </p>
      )}
      {expanded && (
        <section
          id="community-broadcast"
          className="community-broadcast"
          aria-labelledby="community-broadcast-title"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id="community-broadcast-title"
                className="text-lg font-semibold"
              >
                رسالة جماعية
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                اكتب الرسالة وراجع معاينتها، ثم اختر قنوات الإرسال.
              </p>
            </div>
            <button
              type="button"
              className="ops-button"
              aria-label="إغلاق محرر الرسالة"
              onClick={() => setExpanded(false)}
            >
              <X size={16} />
            </button>
          </div>
          <div className="mt-5 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSend();
              }}
            >
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  عنوان الرسالة
                </span>
                <input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  maxLength={160}
                  placeholder="مثال: دعوة لحضور اجتماع التجمّع"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-cyan-600"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  نص الرسالة
                </span>
                <textarea
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  rows={10}
                  maxLength={8000}
                  placeholder="اكتب الرسالة بالعربية. ستُرسل بتوقيع مجلس الإدارة وقالب تجمّع إبتكار."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm leading-7 outline-none focus:border-cyan-600"
                />
              </label>
              <AnnouncementImageField
                imageUrl={imageUrl}
                onChange={setImageUrl}
                disabled={isSending}
              />
              <div className="flex flex-wrap gap-4 text-sm text-slate-700">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={sendInApp}
                    onChange={(event) => setSendInApp(event.target.checked)}
                  />
                  إشعارات داخل الموقع
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={sendTelegram}
                    onChange={(event) => setSendTelegram(event.target.checked)}
                  />
                  تيليغرام
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={sendEmail}
                    onChange={(event) => setSendEmail(event.target.checked)}
                  />
                  البريد الإلكتروني
                </label>
              </div>
              <p className="text-xs leading-6 text-slate-500">
                إشعارات الموقع تظهر لكل عضو في قسم الإشعارات عند دخوله، ولا
                تحتاج إلى ربط بريد أو تيليغرام.
              </p>
              <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-1"
                />
                أؤكد إرسال هذه الرسالة لكل أعضاء التجمّع على القنوات المختارة.
              </label>
              {sendError ? (
                <p className="text-sm text-red-600">{sendError}</p>
              ) : null}
              {sendSuccess ? (
                <p className="text-sm text-emerald-700">{sendSuccess}</p>
              ) : null}
              {progress ? (
                <div className="space-y-3 rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-3">
                  <div className="flex items-center justify-between text-sm">
                    <p className="font-semibold text-cyan-950">
                      {announcementDone(progress.status)
                        ? announcementStatusLabel(progress.status)
                        : "جارٍ الإرسال في الخلفية"}
                    </p>
                    <p className="text-xs text-cyan-800">
                      {announcementProgress(progress).percent}%
                    </p>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-cyan-100">
                    <div
                      className="h-full rounded-full bg-cyan-700 transition-all"
                      style={{
                        width: `${announcementProgress(progress).percent}%`,
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
                    {progress.sendInApp && (
                      <p className="col-span-full">
                        داخل الموقع: {progress.inAppSent || 0} إشعار{" "}
                        {progress.inAppDelivered
                          ? "— اكتمل الإرسال"
                          : "— جارٍ الإرسال"}
                      </p>
                    )}
                    <p>
                      تيليغرام: {progress.telegramSent} نجح ·{" "}
                      {progress.telegramFailed} فشل
                      {progress.telegramTotal
                        ? ` من ${progress.telegramTotal}`
                        : ""}
                    </p>
                    <p>
                      بريد: {progress.emailSent} نجح · {progress.emailFailed}{" "}
                      فشل
                      {progress.emailTotal ? ` من ${progress.emailTotal}` : ""}
                    </p>
                  </div>
                </div>
              ) : null}
              <button
                type="submit"
                disabled={isSending}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 py-3 text-sm font-semibold text-white hover:bg-cyan-800 disabled:bg-slate-400"
              >
                <Send className="h-4 w-4" />
                {isSending ? "جارٍ الإرسال..." : "إرسال للجميع"}
              </button>
            </form>

            <div className="space-y-4">
              <AnnouncementLivePreview
                kind="assembly"
                subject={subject}
                body={body}
                imageUrl={imageUrl}
              />
              {failures.length > 0 ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-red-950">
                      تعذر الوصول إلى {failures.length} عضو
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {progress && telegramFailures.length > 0 ? (
                        <button
                          type="button"
                          disabled={isSending}
                          onClick={() => void retryFailed(progress, "telegram")}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          إعادة تيليغرام
                        </button>
                      ) : null}
                      {progress && emailFailures.length > 0 ? (
                        <button
                          type="button"
                          disabled={isSending}
                          onClick={() => void retryFailed(progress, "email")}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          إعادة البريد
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            "emails",
                            failures
                              .map((item) => item.email)
                              .filter((value): value is string =>
                                Boolean(value),
                              )
                              .join("\n"),
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-800 underline"
                      >
                        <Copy className="h-3 w-3" />
                        {copied === "emails" ? "تم النسخ" : "نسخ البريد"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            "numbers",
                            failures
                              .map((item) => item.membershipNumber)
                              .filter((value): value is string =>
                                Boolean(value),
                              )
                              .join("\n"),
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-800 underline"
                      >
                        <Copy className="h-3 w-3" />
                        {copied === "numbers" ? "تم النسخ" : "نسخ الأرقام"}
                      </button>
                      {telegramFailures.length > 0 ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                "telegram",
                                telegramFailures
                                  .map((item) => item.telegramUsername)
                                  .filter((value): value is string =>
                                    Boolean(value),
                                  )
                                  .map((value) => formatTelegramLabel(value))
                                  .join("\n"),
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-800 underline"
                          >
                            <Copy className="h-3 w-3" />
                            {copied === "telegram"
                              ? "تم النسخ"
                              : "نسخ تيليغرام"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                "phones",
                                telegramFailures
                                  .map((item) => item.phoneNumber)
                                  .filter((value): value is string =>
                                    Boolean(value),
                                  )
                                  .join("\n"),
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-800 underline"
                          >
                            <Copy className="h-3 w-3" />
                            {copied === "phones" ? "تم النسخ" : "نسخ الهواتف"}
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => downloadFailuresCsv(failures)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-800 underline"
                      >
                        <Download className="h-3 w-3" />
                        CSV
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 max-h-64 overflow-auto rounded-lg border border-red-100 bg-white">
                    <table className="min-w-full text-right text-xs">
                      <thead className="bg-red-50 text-red-900">
                        <tr>
                          <th className="px-2 py-1.5">العضو</th>
                          <th className="px-2 py-1.5">القناة</th>
                          <th className="px-2 py-1.5">تيليغرام / الهاتف</th>
                          <th className="px-2 py-1.5">السبب</th>
                        </tr>
                      </thead>
                      <tbody>
                        {failures.map((item) => (
                          <tr key={item.id} className="border-t border-red-50">
                            <td className="px-2 py-1.5">
                              <p className="font-semibold text-slate-900">
                                {item.displayName || "الاسم غير متاح"}
                              </p>
                              <p className="text-slate-500">
                                {item.membershipNumber}
                              </p>
                              {item.email ? (
                                <p className="text-slate-500">{item.email}</p>
                              ) : null}
                            </td>
                            <td className="px-2 py-1.5 text-slate-700">
                              {channelLabel(item.channel)}
                            </td>
                            <td className="px-2 py-1.5 text-slate-700">
                              {item.channel === "telegram" ? (
                                <div className="space-y-0.5">
                                  {item.telegramUsername ? (
                                    <a
                                      href={telegramProfileUrl(
                                        item.telegramUsername,
                                      )}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="font-semibold text-cyan-800 underline"
                                    >
                                      {formatTelegramLabel(
                                        item.telegramUsername,
                                      )}
                                    </a>
                                  ) : (
                                    <p className="text-slate-500">
                                      بدون معرف تيليغرام
                                    </p>
                                  )}
                                  <p>{item.phoneNumber || "بدون هاتف"}</p>
                                </div>
                              ) : (
                                <p>{item.phoneNumber || "—"}</p>
                              )}
                            </td>
                            <td className="px-2 py-1.5 text-slate-600">
                              {item.error || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Mail className="h-4 w-4" />
                  الرسائل السابقة
                </p>
                <div className="mt-3 space-y-2">
                  {announcements.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      لا توجد رسائل بعد. بعد الإرسال تبقى هنا ويمكن نسخها.
                    </p>
                  ) : (
                    announcements.slice(0, 8).map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2"
                      >
                        <p className="text-sm font-semibold text-slate-900">
                          {item.subject}
                        </p>
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt=""
                            className="mt-2 max-h-24 w-full rounded object-cover"
                          />
                        ) : null}
                        <p className="mt-1 whitespace-pre-wrap text-xs leading-6 text-slate-600">
                          {item.body}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {announcementStatusLabel(item.status)} · بريد{" "}
                          {item.emailSent}/{item.emailTotal || "—"} · تيليغرام{" "}
                          {item.telegramSent}/{item.telegramTotal || "—"}
                          {item.sendInApp
                            ? ` · إشعارات الموقع: ${item.inAppSent || 0}`
                            : ""}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(item.id, messageCopyText(item))
                            }
                            className="text-xs font-semibold text-cyan-800 underline"
                          >
                            {copied === item.id ? "تم النسخ" : "نسخ الرسالة"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSubject(item.subject);
                              setBody(item.body);
                              setImageUrl(item.imageUrl?.trim() || null);
                              setSendSuccess(
                                "تم تعبئة النموذج من الرسالة السابقة. يمكنك تعديلها ثم الإرسال.",
                              );
                              setProgress(item);
                              void fetchAssemblyAnnouncement(item.id)
                                .then((detail) => {
                                  setProgress(detail.announcement);
                                  setFailures(detail.failures);
                                })
                                .catch(() => undefined);
                            }}
                            className="text-xs font-semibold text-cyan-800 underline"
                          >
                            استخدم في النموذج
                          </button>
                          {item.status === "queued" ||
                          item.status === "sending" ? (
                            <button
                              type="button"
                              disabled={isSending}
                              onClick={() => void resumeAnnouncement(item)}
                              className="text-xs font-semibold text-cyan-800 underline disabled:opacity-50"
                            >
                              متابعة الإرسال
                            </button>
                          ) : null}
                          {announcementDone(item.status) &&
                          (item.emailFailed > 0 || item.telegramFailed > 0) ? (
                            <>
                              {item.telegramFailed > 0 ? (
                                <button
                                  type="button"
                                  disabled={isSending}
                                  onClick={() =>
                                    void retryFailed(item, "telegram")
                                  }
                                  className="text-xs font-semibold text-cyan-800 underline disabled:opacity-50"
                                >
                                  إعادة تيليغرام الفاشل ({item.telegramFailed})
                                </button>
                              ) : null}
                              {item.emailFailed > 0 ? (
                                <button
                                  type="button"
                                  disabled={isSending}
                                  onClick={() =>
                                    void retryFailed(item, "email")
                                  }
                                  className="text-xs font-semibold text-cyan-800 underline disabled:opacity-50"
                                >
                                  إعادة البريد الفاشل ({item.emailFailed})
                                </button>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
