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
    label: "No Maintenance (Normal Operation)",
    shortLabel: "No Maintenance",
    summary: "All remote streaming providers, AI Assistant, and online services operate normally.",
    impact: [
      "No maintenance banner is shown in Laterbox Android.",
      "Movies & TV streaming and Gemini AI Assistant run as configured by feature flags.",
    ],
  },
  partial: {
    label: "Partial Maintenance",
    shortLabel: "Partial",
    summary: "Pauses MovieBox streaming and AI Assistant while keeping local library features normal.",
    impact: [
      "Shows a warning notice banner in Inbox and Movies & TV.",
      "Pauses MovieBox streaming lookups and AI Assistant.",
      "Local Inbox, Reader, Collections, and offline Downloads remain fully usable.",
    ],
  },
  full: {
    label: "Full Maintenance",
    shortLabel: "Full",
    summary: "Displays a prominent critical maintenance notice across online flows.",
    impact: [
      "Shows a critical maintenance banner in Inbox and Movies & TV.",
      "Pauses MovieBox streaming lookups and AI Assistant.",
      "Offline local Inbox, Reader, Collections, and already-downloaded media remain usable when offline access is preserved.",
    ],
  },
};
