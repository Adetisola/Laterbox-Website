import type {
  MaintenanceConfig,
  MaintenanceMode,
  UiSurface,
  ValidationErrorItem,
} from "@/lib/control-centre/types";

export const APP_SURFACE_OPTIONS: Array<{
  id: UiSurface;
  label: string;
  shortLabel: string;
}> = [
  { id: "inbox", label: "Inbox", shortLabel: "Inbox" },
  { id: "collections", label: "Collections", shortLabel: "Collections" },
  { id: "movies", label: "Movies & TV", shortLabel: "Movies & TV" },
  { id: "downloads", label: "Downloads", shortLabel: "Downloads" },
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
    stripColorLabel: "Dark Green top strip when enabled",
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
