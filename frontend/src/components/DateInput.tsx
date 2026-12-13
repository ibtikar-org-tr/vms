import {
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  formatDateEntry,
  parseDateEntry,
  mondayOffset,
  toDateInputValue,
} from "../utils/date-format";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "defaultValue" | "onChange" | "onBlur" | "onKeyDown"
> & {
  type?: "date" | "datetime-local";
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  onCommit?: (value: string) => void;
  onEscape?: () => void;
  onFieldBlur?: () => void;
};
const days = [
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
  "الأحد",
];
const months = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];
export function DateInput({
  type = "date",
  value,
  defaultValue = "",
  onValueChange,
  onCommit,
  onEscape,
  onFieldBlur,
  name,
  id,
  className = "",
  required,
  min,
  max,
  disabled,
  readOnly,
  ...rest
}: Props) {
  const withTime = type === "datetime-local",
    uid = useId(),
    inputId = id || uid,
    root = useRef<HTMLSpanElement>(null),
    panel = useRef<HTMLDivElement>(null),
    field = useRef<HTMLInputElement>(null);
  const [internal, setInternal] = useState(defaultValue),
    current = value ?? internal,
    [text, setText] = useState(() => formatDateEntry(current, withTime)),
    [open, setOpen] = useState(false),
    [position, setPosition] = useState({ top: 0, left: 0 }),
    [month, setMonth] = useState(() => {
      const d = current ? new Date(current) : new Date();
      return new Date(d.getFullYear(), d.getMonth(), 1);
    }),
    lastCommit = useRef<string | undefined>(undefined);
  const [today, setToday] = useState(() => toDateInputValue(new Date()));
  useEffect(() => {
    if (!open) return;
    let timer: ReturnType<typeof setTimeout>;
    const refreshToday = () => {
      clearTimeout(timer);
      const now = new Date();
      setToday(toDateInputValue(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(refreshToday, midnight.getTime() - now.getTime() + 50);
    };
    refreshToday();
    window.addEventListener("focus", refreshToday);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refreshToday);
    };
  }, [open]);
  const parsed = parseDateEntry(text, withTime),
    isValid =
      parsed !== null &&
      (!parsed ||
        ((!min || parsed >= String(min)) && (!max || parsed <= String(max))));
  const source = `${current}:${withTime}`;
  const [textSource, setTextSource] = useState(source);
  if (source !== textSource) { setTextSource(source); setText(formatDateEntry(current, withTime)); }
  useEffect(() => {
    field.current?.setCustomValidity(
      isValid
        ? ""
        : withTime
          ? "أدخل تاريخاً صحيحاً: يوم/شهر/سنة ثم الساعة والدقائق۔"
          : "أدخل تاريخاً صحيحاً بالترتيب: يوم/شهر/سنة۔",
    );
  }, [isValid, withTime]);
  function update(next: string) {
    setText(formatDateEntry(next, withTime));
    setInternal(next);
    onValueChange?.(next);
  }
  function commit(next: string) {
    if (lastCommit.current !== next) {
      lastCommit.current = next;
      onCommit?.(next);
    }
  }
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const box = root.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(320, innerWidth - 24),
        height = withTime ? 430 : 350;
      setPosition({
        left: Math.max(
          12,
          Math.min(box.right - width, innerWidth - width - 12),
        ),
        top:
          box.bottom + height < innerHeight
            ? box.bottom + 7
            : Math.max(12, box.top - height - 7),
      });
    };
    place();
    const outside = (e: PointerEvent) => {
      if (
        !root.current?.contains(e.target as Node) &&
        !panel.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        field.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, withTime]);
  const y = month.getFullYear(),
    mo = month.getMonth(),
    offset = mondayOffset(y, mo),
    count = new Date(y, mo + 1, 0).getDate(),
    selected = parsed?.slice(0, 10),
    time = parsed?.slice(11) || "00:00";
  function select(day: number) {
    const iso = `${y}-${String(mo + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}${withTime ? "T" + time : ""}`;
    update(iso);
    if (!withTime) {
      setOpen(false);
      commit(iso);
      field.current?.focus();
    }
  }
  function timeChange(hour: string, minute: string) {
    const date = selected || toDateInputValue(new Date());
    update(`${date}T${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`);
  }
  const years = Array.from({ length: 201 }, (_, i) => 1900 + i);
  if (!years.includes(y)) years.push(y);
  return (
    <span
      ref={root}
      className="date-entry"
      onBlur={(e) => {
        if (
          root.current?.contains(e.relatedTarget) ||
          panel.current?.contains(e.relatedTarget)
        )
          return;
        onFieldBlur?.();
        if (parsed !== null && isValid) {
          setText(formatDateEntry(parsed, withTime));
          commit(parsed);
        }
        setOpen(false);
      }}
    >
      <input
        {...rest}
        id={inputId}
        ref={field}
        type="text"
        dir="ltr"
        className={className}
        value={text}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        placeholder={withTime ? "DD/MM/YYYY HH:mm" : "DD/MM/YYYY"}
        maxLength={withTime ? 16 : 10}
        autoComplete="off"
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          const next = parseDateEntry(raw, withTime);
          if (next !== null) {
            setInternal(next);
            onValueChange?.(next);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && e.altKey) {
            e.preventDefault();
            setOpen(true);
          }
          if (e.key === "Escape" && !open) onEscape?.();
          if (e.key === "Enter" && onCommit) {
            e.preventDefault();
            if (parsed !== null && isValid) commit(parsed);
            else field.current?.reportValidity();
          }
        }}
      />
      {name && (
        <input
          type="hidden"
          name={name}
          value={parsed && isValid ? parsed : ""}
          disabled={disabled}
        />
      )}
      <button
        type="button"
        className="date-entry-toggle"
        aria-label="فتح التقويم"
        aria-expanded={open}
        aria-controls={`${inputId}-calendar`}
        disabled={disabled || readOnly}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!open) {
            const d = parsed ? new Date(parsed) : new Date();
            setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
          }
          setOpen(!open);
        }}
      >
        <CalendarDays size={16} />
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={`${inputId}-calendar`}
            className="date-calendar"
            role="dialog"
            aria-label="اختيار التاريخ، الأسبوع يبدأ الاثنين"
            dir="rtl"
            style={position}
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <button
                type="button"
                aria-label="الشهر السابق"
                onClick={() => setMonth(new Date(y, mo - 1, 1))}
              >
                <ChevronRight size={17} />
              </button>
              <select
                aria-label="الشهر"
                value={mo}
                onChange={(e) =>
                  setMonth(new Date(y, Number(e.target.value), 1))
                }
              >
                {months.map((m, i) => (
                  <option key={m} value={i}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="السنة"
                value={y}
                onChange={(e) =>
                  setMonth(new Date(Number(e.target.value), mo, 1))
                }
              >
                {years
                  .sort((a, b) => a - b)
                  .map((year) => (
                    <option key={year}>{year}</option>
                  ))}
              </select>
              <button
                type="button"
                aria-label="الشهر التالي"
                onClick={() => setMonth(new Date(y, mo + 1, 1))}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                aria-label="إغلاق التقويم"
                onClick={() => {
                  setOpen(false);
                  field.current?.focus();
                }}
              >
                <X size={16} />
              </button>
            </header>
            <div className="date-calendar-grid" dir="ltr">
              <div className="date-calendar-weekdays">
                {days.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="date-calendar-days">
                {Array.from({ length: offset }, (_, i) => (
                  <span key={`empty-${i}`} />
                ))}
                {Array.from({ length: count }, (_, i) => {
                  const day = i + 1,
                    iso = `${y}-${String(mo + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
                    outOfBounds =
                      (min && iso < String(min).slice(0, 10)) ||
                      (max && iso > String(max).slice(0, 10));
                  return (
                    <button
                      key={day}
                      type="button"
                      className={`${selected === iso ? "selected" : ""} ${today === iso ? "today" : ""}`.trim()}
                      aria-label={`${day}/${mo + 1}/${y}`}
                      aria-current={today === iso ? "date" : undefined}
                      aria-pressed={selected === iso}
                      disabled={!!outOfBounds}
                      onClick={() => select(day)}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>
            {withTime && (
              <div className="date-calendar-time">
                <span>الساعة بنظام أربع وعشرين ساعة</span>
                <div dir="ltr">
                  <input
                    aria-label="الساعة"
                    type="number"
                    min={0}
                    max={23}
                    value={Number(time.slice(0, 2))}
                    onChange={(e) => {
                      if (+e.target.value >= 0 && +e.target.value <= 23)
                        timeChange(e.target.value, time.slice(3, 5));
                    }}
                  />
                  <b>:</b>
                  <input
                    aria-label="الدقائق"
                    type="number"
                    min={0}
                    max={59}
                    value={Number(time.slice(3, 5))}
                    onChange={(e) => {
                      if (+e.target.value >= 0 && +e.target.value <= 59)
                        timeChange(time.slice(0, 2), e.target.value);
                    }}
                  />
                </div>
              </div>
            )}
            <footer>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                  const iso =
                    toDateInputValue(d) + (withTime ? "T" + time : "");
                  update(iso);
                  if (!withTime) {
                    setOpen(false);
                    commit(iso);
                  }
                }}
              >
                اليوم
              </button>
              {!required && (
                <button
                  type="button"
                  onClick={() => {
                    update("");
                    setOpen(false);
                    commit("");
                  }}
                >
                  مسح التاريخ
                </button>
              )}
              {withTime && (
                <button
                  type="button"
                  className="confirm"
                  onClick={() => {
                    if (parsed && isValid) {
                      setOpen(false);
                      commit(parsed);
                      field.current?.focus();
                    } else field.current?.reportValidity();
                  }}
                >
                  تأكيد الموعد
                </button>
              )}
            </footer>
          </div>,
          document.body,
        )}
    </span>
  );
}
