import {
  browserDateTimeInputToIso,
  formatLocalDateTime,
  isoToBrowserDateTimeInput,
} from "./format-datetime.ts";
import type {
  BannerTone,
  MaintenanceConfig,
  MaintenanceMode,
  UiSurface,
  ValidationErrorItem,
} from "./types.ts";

export interface BannerToneOption {
  id: BannerTone;
  label: string;
  semanticLabel: string;
  description: string;
  swatchClass: string;
  previewBgClass: string;
  selectedCardClass: string;
  badgeTone: "success" | "info" | "warning" | "danger";
}

export const BANNER_TONE_OPTIONS: BannerToneOption[] = [
  {
    id: "success",
    label: "Green",
    semanticLabel: "Positive / Update",
    description: "Calm positive update or confirmation.",
    swatchClass: "bg-[#1B5E20]",
    previewBgClass: "bg-[#1B5E20]",
    selectedCardClass:
      "border-emerald-600 bg-emerald-50/60 dark:border-emerald-500/70 dark:bg-emerald-950/25",
    badgeTone: "success",
  },
  {
    id: "info",
    label: "Blue",
    semanticLabel: "Informational",
    description: "Neutral announcement or helpful tip.",
    swatchClass: "bg-[#1565C0]",
    previewBgClass: "bg-[#1565C0]",
    selectedCardClass:
      "border-sky-600 bg-sky-50/60 dark:border-sky-500/70 dark:bg-sky-950/25",
    badgeTone: "info",
  },
  {
    id: "warning",
    label: "Amber",
    semanticLabel: "Warning / Advisory",
    description: "Important heads-up without pausing services.",
    swatchClass: "bg-[#E65100]",
    previewBgClass: "bg-[#E65100]",
    selectedCardClass:
      "border-amber-600 bg-amber-50/70 dark:border-amber-500/70 dark:bg-amber-950/25",
    badgeTone: "warning",
  },
  {
    id: "critical",
    label: "Red",
    semanticLabel: "Urgent Notice",
    description: "High-visibility notice while services stay online.",
    swatchClass: "bg-[#B71C1C]",
    previewBgClass: "bg-[#B71C1C]",
    selectedCardClass:
      "border-rose-600 bg-rose-50/70 dark:border-rose-500/70 dark:bg-rose-950/25",
    badgeTone: "danger",
  },
];

export function resolveBannerTone(raw?: string | null): BannerTone {
  switch (raw?.trim().toLowerCase()) {
    case "info":
      return "info";
    case "warning":
      return "warning";
    case "critical":
      return "critical";
    case "success":
    default:
      return "success";
  }
}

export function getBannerToneOption(raw?: string | null): BannerToneOption {
  const tone = resolveBannerTone(raw);
  return (
    BANNER_TONE_OPTIONS.find((item) => item.id === tone) ??
    BANNER_TONE_OPTIONS[0]
  );
}

export const APP_SURFACE_OPTIONS: Array<{
  id: UiSurface;
  label: string;
  shortLabel: string;
}> = [
  { id: "home", label: "Home", shortLabel: "Home" },
  { id: "inbox", label: "Inbox", shortLabel: "Inbox" },
  { id: "movies", label: "Movies & TV", shortLabel: "Movies & TV" },
  { id: "profile", label: "Profile", shortLabel: "Profile" },
  { id: "downloads", label: "Downloads", shortLabel: "Downloads" },
  { id: "collections", label: "Collections", shortLabel: "Collections" },
  { id: "archive", label: "Archive", shortLabel: "Archive" },
  { id: "assistant", label: "Assistant screen", shortLabel: "Assistant" },
];

export function getSurfaceLabel(surface: UiSurface): string {
  return APP_SURFACE_OPTIONS.find((item) => item.id === surface)?.label || surface;
}

export function formatSurfaceList(surfaces: UiSurface[]): string {
  if (!surfaces.length) return "No screens selected";
  return surfaces.map(getSurfaceLabel).join(", ");
}

function clearExpiredPastWindow(current: MaintenanceConfig, nowMs: number = Date.now()): Partial<MaintenanceConfig> {
  if (current.showBannerInNormalMode) return {};
  const endCandidate = current.ends_at || current.expires_at;
  if (!endCandidate) return {};
  const endMs = Date.parse(endCandidate);
  if (!Number.isNaN(endMs) && endMs < nowMs) {
    return {
      starts_at: null,
      ends_at: null,
      expires_at: null,
      duration_hours: 0,
    };
  }
  return {};
}

/**
 * Atomically applies a maintenance mode selection so `enabled` and `mode`
 * can never drift out of sync, while preserving message, banner toggle, and offline preference.
 */
export function applyMaintenanceModeSelection(
  current: MaintenanceConfig,
  nextMode: MaintenanceMode
): MaintenanceConfig {
  return {
    ...current,
    ...(nextMode === "none" ? clearExpiredPastWindow(current) : {}),
    enabled: nextMode !== "none",
    mode: nextMode,
  };
}

/**
 * Synchronizes a toggle change cleanly with `mode`.
 */
export function applyMaintenanceEnabledToggle(
  current: MaintenanceConfig,
  enabled: boolean,
  fallbackActiveMode: Exclude<MaintenanceMode, "none"> = "partial"
): MaintenanceConfig {
  if (!enabled) {
    return {
      ...current,
      ...clearExpiredPastWindow(current),
      enabled: false,
      mode: "none",
    };
  }
  return {
    ...current,
    enabled: true,
    mode: current.mode === "none" ? fallbackActiveMode : current.mode,
  };
}

export interface NoticeScheduleFieldsState {
  duration_hours?: number;
  starts_at?: string | null;
  ends_at?: string | null;
  expires_at?: string | null;
}

export function isoToLocalDateTimeInput(iso?: string | null): string {
  return isoToBrowserDateTimeInput(iso);
}

export function localDateTimeInputToIso(localVal: string): string | null {
  return browserDateTimeInputToIso(localVal);
}

export function applyNoticeScheduleUpdate<T extends NoticeScheduleFieldsState>(
  current: T,
  patch: Partial<NoticeScheduleFieldsState>,
  nowMs: number = Date.now()
): T {
  const startsAt =
    patch.starts_at !== undefined ? patch.starts_at : current.starts_at ?? null;
  const endsAt =
    patch.ends_at !== undefined ? patch.ends_at : current.ends_at ?? null;
  const durationHours =
    patch.duration_hours !== undefined
      ? Math.max(0, Number(patch.duration_hours) || 0)
      : Math.max(0, Number(current.duration_hours) || 0);

  let expiresAt: string | null = null;
  if (endsAt) {
    expiresAt = endsAt;
  } else if (durationHours > 0) {
    const baseMs = startsAt ? Date.parse(startsAt) : nowMs;
    const refMs = Number.isNaN(baseMs) ? nowMs : baseMs;
    expiresAt = new Date(refMs + durationHours * 3600_000)
      .toISOString()
      .replace(/\.\d{3}Z$/, "Z");
  }

  return {
    ...current,
    starts_at: startsAt,
    ends_at: endsAt,
    duration_hours: durationHours,
    expires_at: expiresAt,
  };
}

export function isNoticeActiveNow(
  schedule: NoticeScheduleFieldsState,
  nowMs: number = Date.now()
): boolean {
  if (schedule.starts_at) {
    const startMs = Date.parse(schedule.starts_at);
    if (Number.isNaN(startMs) || startMs > nowMs) return false;
  }
  const endSource = schedule.ends_at || schedule.expires_at;
  if (endSource) {
    const endMs = Date.parse(endSource);
    if (Number.isNaN(endMs) || endMs < nowMs) return false;
  }
  return true;
}

export function formatScheduleSummary(schedule: NoticeScheduleFieldsState): string {
  const startText = schedule.starts_at
    ? `Starts ${formatLocalDateTime(schedule.starts_at)}`
    : "Starts immediately";
  const endSource = schedule.ends_at || schedule.expires_at;
  if (endSource) {
    return `${startText} • Ends ${formatLocalDateTime(endSource)}`;
  }
  if ((schedule.duration_hours ?? 0) > 0) {
    return `${startText} • Lasts ${schedule.duration_hours}h`;
  }
  return `${startText} • No expiry`;
}

/**
 * Validates maintenance configuration inline so administrators get immediate field-level feedback.
 */
export function validateMaintenanceInline(
  maintenance: MaintenanceConfig
): ValidationErrorItem[] {
  const errors: ValidationErrorItem[] = [];
  if (maintenance.enabled && maintenance.mode === "none") {
    errors.push({
      field: "maintenance.mode",
      message: "Maintenance mode cannot be 'none' while maintenance is active.",
    });
  }
  if (!maintenance.enabled && maintenance.mode !== "none") {
    errors.push({
      field: "maintenance.mode",
      message: "Maintenance mode is set while maintenance is disabled.",
    });
  }
  if (
    (maintenance.enabled || maintenance.showBannerInNormalMode) &&
    !maintenance.message.trim()
  ) {
    errors.push({
      field: "maintenance.message",
      message: maintenance.enabled
        ? "Enter the notice message shown in the top app bar during maintenance."
        : "Enter the announcement message to display in the top app bar.",
    });
  }
  if (maintenance.starts_at && maintenance.ends_at) {
    const startMs = Date.parse(maintenance.starts_at);
    const endMs = Date.parse(maintenance.ends_at);
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs <= startMs) {
      errors.push({
        field: "maintenance.ends_at",
        message: "End time must be after start time.",
      });
    }
  }
  return errors;
}

export const MAINTENANCE_MODE_DESCRIPTIONS: Record<
  MaintenanceMode,
  {
    label: string;
    shortLabel: string;
    stripColorLabel: string;
    summary: string;
    impact: string[];
  }
> = {
  none: {
    label: "Normal Operation",
    shortLabel: "Normal",
    stripColorLabel: "Selectable top strip colour when enabled",
    summary: "All streaming providers, AI Assistant, and online services operate normally.",
    impact: [
      "Top app bar stays clear unless 'Display announcement banner' is turned on.",
      "Movies & TV streaming and Laterbox Assistant run according to your active feature controls.",
    ],
  },
  partial: {
    label: "Partial Maintenance",
    shortLabel: "Partial Maintenance",
    stripColorLabel: "Dark Orange top strip",
    summary: "Pauses online streaming and AI Assistant while keeping local library features normal.",
    impact: [
      "Shows a dark orange scrolling status strip across the top of the app.",
      "Pauses online catalogue, streaming lookups, and AI Assistant.",
      "Local Inbox, Reader, Collections, and already-downloaded media remain completely usable.",
    ],
  },
  full: {
    label: "Full Maintenance",
    shortLabel: "Full Maintenance",
    stripColorLabel: "Dark Red top strip",
    summary: "Shows an urgent dark red strip across the app and pauses all online services.",
    impact: [
      "Shows a dark red scrolling maintenance strip across the top of every screen.",
      "Pauses all remote catalogue, streaming, and AI Assistant network access.",
      "Offline local Inbox, Reader, Collections, and already-downloaded media remain usable when offline access is allowed.",
    ],
  },
};

export function formatNoticeVersionRangeShort(
  minVersionCode: number,
  maxVersionCode: number
): string {
  const min = Math.max(0, Math.floor(minVersionCode || 0));
  const max = Math.max(0, Math.floor(maxVersionCode || 0));
  if (min === 0 && max === 0) return "All builds";
  if (min > 0 && max === 0) return `Builds ≥ ${min}`;
  if (min === 0 && max > 0) return `Builds ≤ ${max}`;
  return `Builds ${min}–${max}`;
}

export function formatNoticeVersionRangeSummary(
  minVersionCode: number,
  maxVersionCode: number
): string {
  const min = Math.max(0, Math.floor(minVersionCode || 0));
  const max = Math.max(0, Math.floor(maxVersionCode || 0));
  if (min === 0 && max === 0) {
    return "All Android builds (no versionCode limit)";
  }
  if (min > 0 && max === 0) {
    return `versionCode ≥ ${min} (inclusive — build ${min} and newer)`;
  }
  if (min === 0 && max > 0) {
    return `versionCode ≤ ${max} (inclusive — includes build ${max}; excludes build ${max + 1}+)`;
  }
  return `versionCode ${min}–${max} (inclusive — includes ${min} through ${max}; excludes build ${max + 1}+)`;
}
