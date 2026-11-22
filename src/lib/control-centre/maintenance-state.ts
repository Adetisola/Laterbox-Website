import type {
  MaintenanceConfig,
  MaintenanceMode,
  ValidationErrorItem,
} from "@/lib/control-centre/types";

/**
 * Atomically applies a maintenance mode selection so `enabled` and `mode`
 * can never drift out of sync, while preserving title, message, and offline preference.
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
 * Synchronizes a legacy toggle change cleanly with `mode`.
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
 * Validates maintenance configuration inline using the exact backend rules
 * (`config/validation.py`) so administrators get immediate field-level feedback.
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
  if (maintenance.enabled && !maintenance.title.trim()) {
    errors.push({
      field: "maintenance.title",
      message: "Maintenance banner title is required when maintenance is active.",
    });
  }
  return errors;
}

export const MAINTENANCE_MODE_DESCRIPTIONS: Record<
  MaintenanceMode,
  {
    label: string;
    shortLabel: string;
    summary: string;
    impact: string[];
  }
> = {
  none: {
    label: "Everything running",
    shortLabel: "Everything running",
    summary: "All streaming providers, AI Assistant, and online services operate normally.",
    impact: [
      "No maintenance notice is shown in Laterbox Android.",
      "Movies & TV streaming and Gemini AI Assistant run according to your active feature controls.",
    ],
  },
  partial: {
    label: "Pause selected online services",
    shortLabel: "Pause selected online services",
    summary: "Pauses online streaming and AI Assistant while keeping local library features normal.",
    impact: [
      "Shows a warning notice banner in Inbox and Movies & TV.",
      "Pauses online streaming lookups and AI Assistant.",
      "Local Inbox, Reader, Collections, and offline Downloads remain completely usable.",
    ],
  },
  full: {
    label: "Full maintenance mode",
    shortLabel: "Full maintenance mode",
    summary: "Displays a prominent maintenance notice across the app and pauses remote streaming and AI.",
    impact: [
      "Shows an urgent maintenance banner in Inbox and Movies & TV.",
      "Pauses all remote catalogue, streaming, and AI Assistant network access.",
      "Offline local Inbox, Reader, Collections, and already-downloaded media remain usable when offline access is preserved.",
    ],
  },
};
