import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { DateInput } from "../DateInput";
import { formatDate } from "../../utils/date-format";
export function readPositionDates(data: FormData) {
  if (data.get("position-date-mode") === "none") return [];
  const dates = JSON.parse(
    String(data.get("position-dates") || "[]"),
  ) as string[];
  if (!dates.length || dates.length > 90)
    throw new Error("حدد موعداً صالحاً للفرصة، بحد أقصى تسعين يوماً.");
  return [...new Set(dates)].sort();
}
export function positionDatesLabel(dates: string[] = []) {
  if (!dates.length) return "دون تحديد تاريخ";
  const sorted = [...dates].sort();
  return sorted.length > 2 &&
    sorted.every(
      (d, i) => !i || Date.parse(d) - Date.parse(sorted[i - 1]) === 86400000,
    )
    ? `من ${formatDate(sorted[0])} إلى ${formatDate(sorted.at(-1)!)}`
    : sorted.map((d) => formatDate(d)).join("، ");
}
export function PositionDates() {
  const [mode, setMode] = useState("single"),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [days, setDays] = useState(["", ""]);
  let dates: string[] = [];
  if (mode === "single") dates = start ? [start] : [];
  else if (mode === "separate")
    dates =
      days.filter(Boolean).length === days.length
        ? [...new Set(days)].sort()
        : [];
  else if (
    mode === "range" &&
    start &&
    end &&
    end >= start &&
    (Date.parse(end) - Date.parse(start)) / 86400000 < 90
  ) {
    for (let at = Date.parse(start); at <= Date.parse(end); at += 86400000)
      dates.push(new Date(at).toISOString().slice(0, 10));
  }
  return (
    <fieldset className="wide col-span-full grid min-w-0 gap-3 rounded-xl border border-emerald-900/15 bg-white p-4">
      <legend className="px-2 text-sm font-semibold">أيام فرصة التطوع</legend>
      <label className="grid gap-1 text-sm">
        نوع الموعد
        <select
          name="position-date-mode"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
          className="rounded-lg border border-emerald-900/20 bg-white p-2"
        >
          <option value="single">يوم واحد</option>
          <option value="range">فترة من تاريخ إلى تاريخ</option>
          <option value="separate">أيام متفرقة</option>
          <option value="none">دون تحديد تاريخ</option>
        </select>
      </label>
      {mode === "none" ? null : mode !== "separate" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            {mode === "single" ? "التاريخ" : "من تاريخ"}
            <DateInput
              type="date"
              value={start}
              onValueChange={setStart}
              required
            />
          </label>
          {mode === "range" && (
            <label className="grid gap-1 text-sm">
              إلى تاريخ
              <DateInput
                type="date"
                value={end}
                onValueChange={setEnd}
                required
              />
            </label>
          )}
        </div>
      ) : (
        <div className="grid gap-2">
          {days.map((day, i) => (
            <div key={i} className="flex items-end gap-2">
              <label className="grid min-w-0 flex-1 gap-1 text-sm">
                اليوم {i + 1}
                <DateInput
                  type="date"
                  value={day}
                  onValueChange={(v) =>
                    setDays(days.map((d, j) => (i === j ? v : d)))
                  }
                  required
                />
              </label>
              {days.length > 2 && (
                <button
                  type="button"
                  aria-label={`إزالة اليوم ${i + 1}`}
                  onClick={() => setDays(days.filter((_, j) => j !== i))}
                  className="ops-button"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            className="ops-button justify-self-start"
            disabled={days.length >= 90}
            onClick={() => setDays([...days, ""])}
          >
            <Plus size={16} />
            إضافة يوم آخر
          </button>
        </div>
      )}
      <input
        type="hidden"
        name="position-dates"
        value={JSON.stringify(dates)}
      />
      <p className="text-xs leading-6 text-emerald-900/80">
        {mode === "none"
          ? "هذه الفرصة غير مرتبطة بتاريخ محدد. لن يُرسل تذكير تلقائي بانتهاء موعدها، ويمكنك إغلاقها يدوياً عند انتهاء التطوع."
          : <>{dates.length
          ? `${positionDatesLabel(dates)} · ${dates.length} يوم`
          : "أكمل التواريخ. الفترة تشمل جميع الأيام بين البداية والنهاية، حتى تسعين يوماً."}{" "}
        يُرسل تذكير مراجعة الحضور بعد انتهاء كل يوم، بتوقيت التجمّع.</>}
      </p>
    </fieldset>
  );
}
