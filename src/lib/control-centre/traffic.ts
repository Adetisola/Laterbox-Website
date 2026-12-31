import type {
  TrafficEnvironment,
  TrafficOverview,
  TrafficRange,
} from "./types.ts";
import {
  formatDateTime,
  formatTime,
  formatWatShortDate,
} from "./format-datetime.ts";

export const TRAFFIC_POLL_INTERVAL_MS = 15_000;

export const TRAFFIC_RANGE_OPTIONS: ReadonlyArray<{
  value: TrafficRange;
  label: string;
  longLabel: string;
}> = [
  { value: "1h", label: "1H", longLabel: "Last 1 hour" },
  { value: "24h", label: "24H", longLabel: "Last 24 hours" },
  { value: "7d", label: "7D", longLabel: "Last 7 days" },
  { value: "30d", label: "30D", longLabel: "Last 30 days" },
];

export const TRAFFIC_ENV_OPTIONS: ReadonlyArray<{
  value: TrafficEnvironment;
  label: string;
}> = [
  { value: "production", label: "Production" },
  { value: "staging", label: "Staging" },
];

/**
 * Distinct, accessible editorial palette mapped to major Laterbox backend services.
 * Avoids harsh neons and stays legible in both warm-light and obsidian-dark themes.
 */
export const TRAFFIC_SERVICE_COLORS: Record<string, string> = {
  discovery_catalogue: "#C85A32", // Terracotta primary
  streaming_resolution: "#2563EB", // Cobalt
  assistant_ai: "#7C3AED", // Violet
  experience_intelligence: "#0D9488", // Teal
  inbox_resolvers: "#D97706", // Amber
  notifications: "#2E7D32", // Forest green
  app_core_config: "#57534E", // Warm slate
  analytics_telemetry: "#6366F1", // Indigo
  watch_party: "#DB2777", // Rose
  other_unclassified: "#9CA3AF", // Neutral gray
};

export function getTrafficServiceColor(serviceId: string): string {
  return TRAFFIC_SERVICE_COLORS[serviceId] ?? TRAFFIC_SERVICE_COLORS.other_unclassified;
}

export function buildTrafficOverviewPath(
  range: TrafficRange,
  environment: TrafficEnvironment,
  forceRefresh: boolean = false
): string {
  const params = new URLSearchParams({
    range,
    environment,
  });
  if (forceRefresh) {
    params.set("refresh", "1");
  }
  return `traffic/overview?${params.toString()}`;
}

export function describeTrafficRange(range: TrafficRange): string {
  return TRAFFIC_RANGE_OPTIONS.find((opt) => opt.value === range)?.longLabel ?? "Selected window";
}

export function formatLatencyMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return "—";
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(2)}s`;
  }
  return `${Math.round(ms)} ms`;
}

export function formatTrafficBucketTooltipLabel(
  timestampIso: string,
  range: TrafficRange
): string {
  if (range === "1h" || range === "24h") {
    return formatDateTime(timestampIso, true);
  }
  const datePart = formatWatShortDate(timestampIso);
  const timePart = formatTime(timestampIso);
  return `${datePart} · ${timePart} WAT`;
}

export function formatTrafficAxisTick(
  timestampIso: string,
  range: TrafficRange
): string {
  if (range === "1h" || range === "24h") {
    return formatTime(timestampIso);
  }
  return formatWatShortDate(timestampIso);
}

export function getTrafficFreshnessMeta(data: TrafficOverview | null | undefined): {
  tone: "success" | "warning" | "danger" | "neutral";
  label: string;
} {
  if (!data) {
    return { tone: "neutral", label: "Waiting for data" };
  }
  if (data.storageMode === "remote_unavailable") {
    return { tone: "danger", label: "Remote store unavailable" };
  }
  if (data.isStale) {
    return { tone: "warning", label: "Stale metrics" };
  }
  if (!data.dataAvailable) {
    return { tone: "neutral", label: "Tracking idle" };
  }
  if (data.summary.totalRequests === 0) {
    return { tone: "neutral", label: "Quiet window" };
  }
  return { tone: "success", label: "Live · 15s refresh" };
}

export interface TrafficErrorSummary {
  totalErrorRatePercent: number;
  serverErrorRatePercent: number;
  clientErrorRatePercent: number;
  unclassifiedRequests: number;
  unclassifiedErrorRequests: number;
  knownServiceRequests: number;
  knownServiceErrorRequests: number;
  knownServiceErrorRatePercent: number;
  knownServiceServerErrorRatePercent: number;
  hasUnclassifiedNoise: boolean;
}

function round1Pct(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.round((num / den) * 10000) / 100;
}

export function summarizeTrafficErrors(data: TrafficOverview): TrafficErrorSummary {
  const s = data.summary;
  const total = s.totalRequests;
  const unclassifiedSvc = data.services.find((svc) => svc.serviceId === "other_unclassified");
  const unclassifiedRequests = s.unclassifiedRequests ?? unclassifiedSvc?.requests ?? 0;
  const unclassifiedErrorRequests = s.unclassifiedErrorRequests ?? unclassifiedSvc?.errorCount ?? 0;
  const unclassifiedServerErrors = unclassifiedSvc?.serverErrorCount ?? 0;

  const knownServiceRequests = s.knownServiceRequests ?? Math.max(0, total - unclassifiedRequests);
  const knownServiceErrorRequests =
    s.knownServiceErrorRequests ?? Math.max(0, s.errorRequests - unclassifiedErrorRequests);
  const knownServiceServerErrors =
    s.knownServiceServerErrorRequests ?? Math.max(0, s.serverErrorRequests - unclassifiedServerErrors);

  return {
    totalErrorRatePercent: s.errorRatePercent,
    serverErrorRatePercent: s.serverErrorRatePercent ?? round1Pct(s.serverErrorRequests, total),
    clientErrorRatePercent: s.clientErrorRatePercent ?? round1Pct(s.clientErrorRequests, total),
    unclassifiedRequests,
    unclassifiedErrorRequests,
    knownServiceRequests,
    knownServiceErrorRequests,
    knownServiceErrorRatePercent:
      s.knownServiceErrorRatePercent ?? round1Pct(knownServiceErrorRequests, knownServiceRequests),
    knownServiceServerErrorRatePercent:
      s.knownServiceServerErrorRatePercent ?? round1Pct(knownServiceServerErrors, knownServiceRequests),
    hasUnclassifiedNoise: unclassifiedErrorRequests > 0 && knownServiceRequests > 0,
  };
}

/**
 * Returns the focused service ID only if it still exists in the active dataset.
 * Prevents the chart, readout, reset action, and legend from disagreeing when a service ages out.
 */
export function resolveEffectiveFocusedServiceId(
  activeServiceIds: readonly string[],
  focusedServiceId: string | null
): string | null {
  if (!focusedServiceId) return null;
  return activeServiceIds.includes(focusedServiceId) ? focusedServiceId : null;
}

/**
 * Reconciles persisted focusedServiceId state against the current TrafficSection state.
 * Clears stored focus only when a matched, successfully loaded dataset (not loading,
 * no error, and not remote_unavailable) no longer includes the focused service with
 * requests > 0. Preserves stored focus while loading, errored, or when no valid dataset is loaded.
 */
export function resolvePersistedFocusedServiceId(params: {
  data: TrafficOverview | null;
  loading: boolean;
  error: string | null;
  focusedServiceId: string | null;
}): string | null {
  const { data, loading, error, focusedServiceId } = params;
  if (!focusedServiceId) return null;
  if (!data || loading || error || data.storageMode === "remote_unavailable") {
    return focusedServiceId;
  }
  const activeServiceIds = data.services
    .filter((s) => s.requests > 0)
    .map((s) => s.serviceId);
  return resolveEffectiveFocusedServiceId(activeServiceIds, focusedServiceId);
}
