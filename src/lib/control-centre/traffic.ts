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
