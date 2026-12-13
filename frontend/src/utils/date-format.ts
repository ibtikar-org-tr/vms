function parseDate(input: string | Date | null | undefined): Date | null {
  if (input === null || input === undefined || input === "") {
    return null;
  }

  let candidate: Date;
  if (input instanceof Date) candidate = input;
  else if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, d] = input.split("-").map(Number);
    candidate = new Date(y, m - 1, d);
  } else
    candidate = new Date(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(input)
        ? input.replace(" ", "T") + "Z"
        : input,
    );

  if (Number.isNaN(candidate.getTime())) {
    return null;
  }

  return candidate;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatDateEnCA(
  input: string | Date | null | undefined,
): string {
  const date = parseDate(input);

  if (!date) {
    return "-";
  }

  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());

  return `${day}/${month}/${year}`;
}

export function formatDateTimeEnCA(
  input: string | Date | null | undefined,
): string {
  const date = parseDate(input);

  if (!date) {
    return "-";
  }

  const datePart = formatDateEnCA(date);
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());

  return `${datePart} ${hours}:${minutes}`;
}

export function formatTimeEnCA(
  input: string | Date | null | undefined,
): string {
  const date = parseDate(input);

  if (!date) {
    return "-";
  }

  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatTimezoneEnCA(
  input: string | Date | null | undefined,
): string {
  const date = parseDate(input);

  if (!date) {
    return "-";
  }

  const timezoneOffset = -date.getTimezoneOffset();
  const sign = timezoneOffset >= 0 ? "+" : "-";
  const absoluteOffset = Math.abs(timezoneOffset);
  const offsetHours = Math.floor(absoluteOffset / 60);
  const offsetMinutes = absoluteOffset % 60;

  return `GMT${sign}${offsetHours}${offsetMinutes !== 0 ? `:${pad(offsetMinutes)}` : ""}`;
}

// Keep storage and form values independent from the human-readable date format.
export function toDateInputValue(
  input: string | Date | null | undefined,
): string {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input))
    return input;
  const d = parseDate(input);
  return d
    ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    : "";
}
export function toDateTimeInputValue(
  input: string | Date | null | undefined,
): string {
  const d = parseDate(input);
  return d
    ? `${toDateInputValue(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
    : "";
}
export const formatDate = formatDateEnCA;
export const formatDateTime = formatDateTimeEnCA;
export function parseDateEntry(value: string, withTime = false): string | null {
  if (!value.trim()) return "";
  const m = value
    .trim()
    .match(
      withTime
        ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/
        : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
    );
  if (!m) return null;
  const day = Number(m[1]),
    month = Number(m[2]),
    year = Number(m[3]),
    hour = Number(m[4] || 0),
    minute = Number(m[5] || 0);
  const date = new Date(year, month - 1, day, hour, minute);
  if (
    year < 100 ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    hour > 23 ||
    minute > 59
  )
    return null;
  return `${year}-${pad(month)}-${pad(day)}${withTime ? `T${pad(hour)}:${pad(minute)}` : ""}`;
}
export function formatDateEntry(value: string, withTime = false): string {
  if (!value) return "";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  return match
    ? `${match[3]}/${match[2]}/${match[1]}${withTime ? ` ${match[4] || "00"}:${match[5] || "00"}` : ""}`
    : "";
}
export function mondayOffset(year: number, month: number) {
  return (new Date(year, month, 1).getDay() + 6) % 7;
}
