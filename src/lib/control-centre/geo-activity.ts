import type {
  GeoActivityPayload,
  GeoMetricView,
  GeoStateSummary,
  GeoWindowKey,
  GeoWindowSummary,
} from "./types.ts";

export const GEO_ACCURACY_DISCLAIMER =
  "Locations are approximate network-based estimates. VPNs and mobile-network routing may affect state attribution.";

export const GEO_WINDOW_OPTIONS: ReadonlyArray<{
  key: GeoWindowKey;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    key: "live",
    label: "Active Now",
    shortLabel: "Live",
    description: "Active sessions with a heartbeat in the last 5 minutes",
  },
  {
    key: "2h",
    label: "2 Hours",
    shortLabel: "2h",
    description: "Qualifying activity events observed in the last 2 hours",
  },
  {
    key: "12h",
    label: "12 Hours",
    shortLabel: "12h",
    description: "Qualifying activity events observed in the last 12 hours",
  },
  {
    key: "24h",
    label: "24 Hours",
    shortLabel: "24h",
    description: "Qualifying activity events observed in the last 24 hours",
  },
] as const;

export const GEO_ERROR_SEVERITY_THRESHOLDS = {
  minElevatedErrorCount: 3,
  criticalErrorRatePercent: 15,
  criticalMinErrorCount: 5,
  criticalAbsoluteErrorCount: 20,
} as const;

export type GeoErrorSeverity = "none" | "low" | "elevated" | "critical";

/**
 * Classifies reported error severity for a Nigerian state with a small-sample guard
 * so 1-2 isolated errors do not trigger strong amber/red warning colours.
 */
export function classifyGeoErrorSeverity(
  errorEvents: number,
  errorRatePercent: number | null
): GeoErrorSeverity {
  if (!Number.isFinite(errorEvents) || errorEvents <= 0) return "none";
  if (errorEvents < GEO_ERROR_SEVERITY_THRESHOLDS.minElevatedErrorCount) {
    return "low";
  }
  const rate = errorRatePercent ?? 0;
  if (
    errorEvents >= GEO_ERROR_SEVERITY_THRESHOLDS.criticalAbsoluteErrorCount ||
    (errorEvents >= GEO_ERROR_SEVERITY_THRESHOLDS.criticalMinErrorCount &&
      rate >= GEO_ERROR_SEVERITY_THRESHOLDS.criticalErrorRatePercent)
  ) {
    return "critical";
  }
  return "elevated";
}

/**
 * Controlled logarithmic + square-root marker radius scaling so a single high-volume
 * state (e.g. Lagos) does not visually dominate or obscure smaller active states.
 */
export function computeGeoMarkerRadius(
  value: number,
  maxValue: number,
  minRadius = 4.5,
  maxRadius = 15
): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (!Number.isFinite(maxValue) || maxValue <= 0) return minRadius;
  const ratio = Math.min(1, Math.max(0, Math.log1p(value) / Math.log1p(maxValue)));
  const scaled = minRadius + Math.sqrt(ratio) * (maxRadius - minRadius);
  return Math.round(scaled * 10) / 10;
}

/**
 * Defaults to Active Now when fresh live session data is present; otherwise falls back
 * transparently to the 2-hour window.
 */
export function resolveDefaultGeoWindow(
  geo: GeoActivityPayload | null | undefined
): { window: GeoWindowKey; fellBackFromLive: boolean; fallbackReason: string | null } {
  if (!geo) {
    return { window: "2h", fellBackFromLive: false, fallbackReason: null };
  }
  const live = geo.windows?.live;
  const hasLive = Boolean(live && (live.totalActiveSessions ?? 0) > 0);
  if (hasLive && !geo.isStale) {
    return { window: "live", fellBackFromLive: false, fallbackReason: null };
  }
  return {
    window: "2h",
    fellBackFromLive: true,
    fallbackReason: geo.isStale
      ? "Live data is currently stale — showing Last 2 Hours snapshot."
      : `No active sessions in the last ${geo.liveWindowMinutes || 5} minutes — showing Last 2 Hours.`,
  };
}

export function getStateMetricValue(
  state: GeoStateSummary,
  windowKey: GeoWindowKey,
  metricView: GeoMetricView
): number {
  if (metricView === "errors") {
    return state.errorEvents;
  }
  if (windowKey === "live") {
    return state.activeSessions ?? 0;
  }
  return state.activityEvents;
}

export function getRankedStatesForView(
  summary: GeoWindowSummary | null | undefined,
  windowKey: GeoWindowKey,
  metricView: GeoMetricView,
  limit = 8
): GeoStateSummary[] {
  if (!summary || !Array.isArray(summary.states)) return [];
  return [...summary.states]
    .filter((s) => getStateMetricValue(s, windowKey, metricView) > 0)
    .sort((a, b) => {
      const diff =
        getStateMetricValue(b, windowKey, metricView) -
        getStateMetricValue(a, windowKey, metricView);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}
