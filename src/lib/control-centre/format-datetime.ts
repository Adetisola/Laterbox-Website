const LAGOS_TZ = "Africa/Lagos";

function toValidDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(value: string | number | Date | null | undefined): string {
  const date = toValidDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: LAGOS_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h12",
  }).format(date);
}

export function formatTime(value: string | number | Date | null | undefined): string {
  const date = toValidDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: LAGOS_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h12",
  }).format(date);
}

export function formatDate(value: string | number | Date | null | undefined): string {
  const date = toValidDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: LAGOS_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * Converts a UTC ISO-8601 timestamp to YYYY-MM-DDTHH:mm in Africa/Lagos (WAT, UTC+1)
 * for <input type="datetime-local"> display/editing regardless of browser local timezone.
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
