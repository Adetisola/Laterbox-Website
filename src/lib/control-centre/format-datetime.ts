const LAGOS_TZ = "Africa/Lagos";

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function toValidDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Extracts deterministic calendar & clock fields in WAT (Africa/Lagos, fixed UTC+1, no DST).
 */
function getWatParts(date: Date): {
  weekday: string;
  day: number;
  monthIndex: number;
  monthShort: string;
  year: number;
  hour24: number;
  hour12: number;
  minute: number;
  ampm: "AM" | "PM";
  dayKey: string;
} {
  // Africa/Lagos is permanently UTC+1 with no daylight saving transitions.
  const shifted = new Date(date.getTime() + 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const monthIndex = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const weekday = SHORT_WEEKDAYS[shifted.getUTCDay()];
  const monthShort = SHORT_MONTHS[monthIndex];
  const hour24 = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const ampm: "AM" | "PM" = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const dayKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { weekday, day, monthIndex, monthShort, year, hour24, hour12, minute, ampm, dayKey };
}

/**
 * Formats a date-only label in WAT: "Mon, 18 Dec 2026".
 */
export function formatDate(value: string | number | Date | null | undefined): string {
  const date = toValidDate(value);
  if (!date) return "—";
  const p = getWatParts(date);
  return `${p.weekday}, ${p.day} ${p.monthShort} ${p.year}`;
}

/**
 * Formats a UTC-midnight calendar day bucket (e.g. "2026-12-17T00:00:00Z") as
 * a date-only label without shifting to 01:00 AM WAT: "Thu, 17 Dec 2026".
 */
export function formatUtcCalendarDate(value: string | number | Date | null | undefined): string {
  const date = toValidDate(value);
  if (!date) return "—";
  const weekday = SHORT_WEEKDAYS[date.getUTCDay()];
  const day = date.getUTCDate();
  const monthShort = SHORT_MONTHS[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  return `${weekday}, ${day} ${monthShort} ${year}`;
}

/**
 * Formats a compact UTC-midnight calendar day label for chart axes: "Thu, 17 Dec".
 */
export function formatUtcCalendarShortDate(value: string | number | Date | null | undefined): string {
  const date = toValidDate(value);
  if (!date) return "—";
  const weekday = SHORT_WEEKDAYS[date.getUTCDay()];
  const day = date.getUTCDate();
  const monthShort = SHORT_MONTHS[date.getUTCMonth()];
  return `${weekday}, ${day} ${monthShort}`;
}

/**
 * Formats a compact calendar date label in WAT (Africa/Lagos, UTC+1): "Thu, 17 Dec".
 */
export function formatWatShortDate(value: string | number | Date | null | undefined): string {
  const date = toValidDate(value);
  if (!date) return "—";
  const p = getWatParts(date);
  return `${p.weekday}, ${p.day} ${p.monthShort}`;
}

/**
 * Formats a 12-hour clock time in WAT with uppercase AM/PM: "2:30 PM".
 */
export function formatTime(value: string | number | Date | null | undefined): string {
  const date = toValidDate(value);
  if (!date) return "—";
  const p = getWatParts(date);
  return `${p.hour12}:${String(p.minute).padStart(2, "0")} ${p.ampm}`;
}

/**
 * Standardized Control Centre timestamp in WAT:
 * "Mon, 18 Dec 2026 · 2:30 PM WAT"
 */
export function formatDateTime(
  value: string | number | Date | null | undefined,
  includeTz: boolean = true
): string {
  const date = toValidDate(value);
  if (!date) return "—";
  const p = getWatParts(date);
  const timeStr = `${p.hour12}:${String(p.minute).padStart(2, "0")} ${p.ampm}`;
  return includeTz
    ? `${p.weekday}, ${p.day} ${p.monthShort} ${p.year} · ${timeStr} WAT`
    : `${p.weekday}, ${p.day} ${p.monthShort} ${p.year} · ${timeStr}`;
}

/**
 * Formats Analytics Activity Trend time buckets cleanly:
 * - For `24h`: "Today, 2:00 PM" for today's WAT hours, "Yesterday, 11:00 PM" for yesterday's WAT hours.
 * - For multi-day ranges (`4d`, `7d`, `30d`): date-only "Thu, 17 Dec 2026" (never "1:00 AM").
 */
export function formatAnalyticsBucketLabel(
  timestampIso: string,
  range: string,
  nowMs: number = Date.now()
): string {
  const date = toValidDate(timestampIso);
  if (!date) return "—";
  if (range !== "24h") {
    return formatUtcCalendarDate(date);
  }
  const p = getWatParts(date);
  const todayWat = getWatParts(new Date(nowMs));
  const yesterdayWat = getWatParts(new Date(nowMs - 24 * 60 * 60 * 1000));
  const timeStr = `${p.hour12}:${String(p.minute).padStart(2, "0")} ${p.ampm}`;
  if (p.dayKey === todayWat.dayKey) {
    return `Today, ${timeStr}`;
  }
  if (p.dayKey === yesterdayWat.dayKey) {
    return `Yesterday, ${timeStr}`;
  }
  return `${p.weekday}, ${p.day} ${p.monthShort} · ${timeStr}`;
}

/**
 * Compact label for SVG x-axis ticks on Analytics Activity Trend.
 */
export function formatAnalyticsBucketShortLabel(
  timestampIso: string,
  range: string,
  nowMs: number = Date.now()
): string {
  const date = toValidDate(timestampIso);
  if (!date) return "—";
  if (range !== "24h") {
    return formatUtcCalendarShortDate(date);
  }
  const p = getWatParts(date);
  const todayWat = getWatParts(new Date(nowMs));
  const yesterdayWat = getWatParts(new Date(nowMs - 24 * 60 * 60 * 1000));
  const compactHour = p.minute === 0 ? `${p.hour12} ${p.ampm}` : `${p.hour12}:${String(p.minute).padStart(2, "0")} ${p.ampm}`;
  if (p.dayKey === todayWat.dayKey) {
    return compactHour;
  }
  if (p.dayKey === yesterdayWat.dayKey) {
    return `Yest ${compactHour}`;
  }
  return `${p.weekday} ${compactHour}`;
}

/**
 * Formats a recurring "MM-DD" string (e.g. "12-25") into a friendly date label ("25 Dec").
 */
export function formatMonthDayLabel(mmDd?: string | null): string {
  const clean = (mmDd || "").trim();
  const match = clean.match(/^(\d{2})-(\d{2})$/);
  if (!match) return clean || "Select date";
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return clean;
  return `${day} ${SHORT_MONTHS[month - 1]}`;
}

/**
 * Converts a UTC ISO-8601 timestamp to YYYY-MM-DDTHH:mm in Africa/Lagos (WAT, UTC+1)
 * for date-time display/editing regardless of browser local timezone.
 */
export function isoToLagosDateTimeInput(iso?: string | null): string {
  const date = toValidDate(iso);
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LAGOS_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const byType: Record<string, string> = {};
  for (const part of parts) {
    byType[part.type] = part.value;
  }
  if (!byType.year || !byType.month || !byType.day || !byType.hour || !byType.minute) {
    return "";
  }
  const normalizedHour = byType.hour === "24" ? "00" : byType.hour;
  return `${byType.year}-${byType.month}-${byType.day}T${normalizedHour}:${byType.minute}`;
}

/**
 * Converts a YYYY-MM-DDTHH:mm value entered in Africa/Lagos (WAT, fixed UTC+1, no DST)
 * back to a normalized UTC ISO-8601 string ("...Z") for backend storage.
 */
export function lagosDateTimeInputToIso(watLocalVal: string): string | null {
  const clean = watLocalVal.trim();
  if (!clean) return null;
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) {
    const parsed = new Date(clean);
    return Number.isNaN(parsed.getTime())
      ? null
      : parsed.toISOString().replace(/\.\d{3}Z$/, "Z");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  // Africa/Lagos is permanently UTC+1 with no DST transitions.
  const utcMs = Date.UTC(year, month - 1, day, hour - 1, minute, 0, 0);
  const d = new Date(utcMs);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * Returns "WAT" as the canonical Control Centre timezone label.
 */
export function getBrowserTimeZoneLabel(refDate: Date = new Date()): string {
  void refDate;
  return "WAT";
}

/**
 * Standardized Control Centre timestamp helper (delegates to canonical WAT format:
 * "Mon, 18 Dec 2026 · 2:30 PM WAT").
 */
export function formatLocalDateTime(
  value: string | number | Date | null | undefined
): string {
  return formatDateTime(value, true);
}

/**
 * Converts a UTC ISO-8601 timestamp to YYYY-MM-DDTHH:mm in the browser's local timezone.
 */
export function isoToBrowserDateTimeInput(iso?: string | null): string {
  const date = toValidDate(iso);
  if (!date) return "";
  const yyyy = String(date.getFullYear()).padStart(4, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Converts a browser-local YYYY-MM-DDTHH:mm value to a normalized UTC ISO-8601 string ("...Z").
 */
export function browserDateTimeInputToIso(localVal: string): string | null {
  const clean = localVal.trim();
  if (!clean) return null;
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) {
    const parsed = new Date(clean);
    return Number.isNaN(parsed.getTime())
      ? null
      : parsed.toISOString().replace(/\.\d{3}Z$/, "Z");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const d = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}
