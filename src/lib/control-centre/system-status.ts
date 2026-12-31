import type {
  PlatformStatus,
  ServiceStatus,
  StatusRange,
  SystemStatusOverview,
} from "./types.ts";

export type StatusVisualTone = "success" | "warning" | "danger" | "info" | "neutral";

export function getPlatformStatusMeta(status: PlatformStatus | undefined): {
  label: string;
  headline: string;
  tone: StatusVisualTone;
} {
  switch (status) {
    case "operational":
      return {
        label: "Operational",
        headline: "All monitored systems operational",
        tone: "success",
      };
    case "degraded":
      return {
        label: "Degraded",
        headline: "Degraded performance on one or more services",
        tone: "warning",
      };
    case "partial_outage":
      return {
        label: "Partial Outage",
        headline: "Partial service outage detected",
        tone: "danger",
      };
    case "major_outage":
      return {
        label: "Major Outage",
        headline: "Major platform outage in progress",
        tone: "danger",
      };
    case "maintenance":
      return {
        label: "Maintenance",
        headline: "Scheduled maintenance window active",
        tone: "info",
      };
    default:
      return {
        label: "Unknown",
        headline: "Insufficient or stale monitoring data",
        tone: "neutral",
      };
  }
}

export function getServiceStatusMeta(status: ServiceStatus | undefined): {
  label: string;
  tone: StatusVisualTone;
  barColorVar: string;
} {
  switch (status) {
    case "operational":
      return {
        label: "Operational",
        tone: "success",
        barColorVar: "var(--status-success)",
      };
    case "degraded":
      return {
        label: "Degraded",
        tone: "warning",
        barColorVar: "var(--status-warning)",
      };
    case "outage":
      return {
        label: "Outage",
        tone: "danger",
        barColorVar: "var(--status-danger)",
      };
    case "maintenance":
      return {
        label: "Maintenance",
        tone: "info",
        barColorVar: "var(--status-info)",
      };
    default:
      return {
        label: "Unknown",
        tone: "neutral",
        barColorVar: "var(--status-unknown)",
      };
  }
}

export interface StatusTimelineMarker {
  id: string;
  label: string;
  shortLabel: string;
  positionPct: number;
  align: "start" | "center" | "end";
}

export function getStatusRangeLabels(range: StatusRange): {
  startLabel: string;
  endLabel: string;
  periodLabel: string;
} {
  if (range === "7d") {
    return { startLabel: "7d ago", endLabel: "Now", periodLabel: "Last 7 days" };
  }
  if (range === "30d") {
    return { startLabel: "30d ago", endLabel: "Now", periodLabel: "Last 30 days" };
  }
  return { startLabel: "24h ago", endLabel: "Now", periodLabel: "Last 24 hours" };
}

export function getStatusTimelineMarkers(range: StatusRange): StatusTimelineMarker[] {
  if (range === "7d") {
    return [
      { id: "start", label: "7d ago", shortLabel: "7d", positionPct: 0, align: "start" },
      { id: "mid-1", label: "3d ago", shortLabel: "3d", positionPct: 57.1, align: "center" },
      { id: "mid-2", label: "1d ago", shortLabel: "1d", positionPct: 85.7, align: "center" },
      { id: "end", label: "Now", shortLabel: "Now", positionPct: 100, align: "end" },
    ];
  }
  if (range === "30d") {
    return [
      { id: "start", label: "30d ago", shortLabel: "30d", positionPct: 0, align: "start" },
      { id: "mid-1", label: "14d ago", shortLabel: "14d", positionPct: 53.3, align: "center" },
      { id: "mid-2", label: "7d ago", shortLabel: "7d", positionPct: 76.7, align: "center" },
      { id: "end", label: "Now", shortLabel: "Now", positionPct: 100, align: "end" },
    ];
  }
  return [
    { id: "start", label: "24h ago", shortLabel: "24h", positionPct: 0, align: "start" },
    { id: "mid-1", label: "12h ago", shortLabel: "12h", positionPct: 50, align: "center" },
    { id: "mid-2", label: "6h ago", shortLabel: "6h", positionPct: 75, align: "center" },
    { id: "end", label: "Now", shortLabel: "Now", positionPct: 100, align: "end" },
  ];
}

export function formatRelativeAge(
  iso: string | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!iso) return "Never";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "—";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h ago`;
}

export function isTimestampStale(
  iso: string | null | undefined,
  maxAgeMs: number,
  nowMs: number = Date.now()
): boolean {
  if (!iso) return true;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return true;
  return nowMs - ts > maxAgeMs;
}

export function formatUptimeSummary(
  uptimePercent: number | null | undefined,
  coveragePercent: number | undefined
): string {
  if (uptimePercent === null || uptimePercent === undefined) {
    return "No verified checks";
  }
  const cov = coveragePercent !== undefined ? ` (${coveragePercent.toFixed(0)}% coverage)` : "";
  return `${uptimePercent.toFixed(uptimePercent === 100 ? 0 : 2)}% uptime${cov}`;
}

export function shouldAutoRefreshStatus(
  overview: SystemStatusOverview | null,
  nowMs: number = Date.now()
): boolean {
  if (!overview) return false;
  if (overview.isStale) return true;
  const intervalMs = Math.max(60_000, (overview.monitoringIntervalSeconds || 900) * 1000);
  return isTimestampStale(overview.lastCheckedAtIso, intervalMs, nowMs);
}


export type IncidentStatusFilter = "all" | "ongoing" | "resolved";

export function filterIncidents<T extends { status: string; serviceId: string }>(
  incidents: ReadonlyArray<T>,
  statusFilter: IncidentStatusFilter,
  serviceFilter: string
): T[] {
  return incidents.filter((inc) => {
    if (statusFilter !== "all" && inc.status !== statusFilter) return false;
    if (serviceFilter && serviceFilter !== "all" && inc.serviceId !== serviceFilter) return false;
    return true;
  });
}

export interface TimelineSelectionKey {
  range: StatusRange;
  startMs: number;
}

/**
 * Resolves the active timeline segment by immutable interval startMs instead of array index,
 * so rolling-window refreshes never silently repin a different interval.
 */
export function resolveActiveTimelineSegment<T extends { startMs: number }>(
  segments: readonly T[],
  range: StatusRange,
  pinned: TimelineSelectionKey | null,
  hovered: TimelineSelectionKey | null
): { segment: T | null; activeStartMs: number | null; pinnedValid: boolean } {
  const pinnedSeg =
    pinned && pinned.range === range
      ? segments.find((seg) => seg.startMs === pinned.startMs) ?? null
      : null;
  if (pinnedSeg) {
    return { segment: pinnedSeg, activeStartMs: pinnedSeg.startMs, pinnedValid: true };
  }
  const hoveredSeg =
    hovered && hovered.range === range
      ? segments.find((seg) => seg.startMs === hovered.startMs) ?? null
      : null;
  if (hoveredSeg) {
    return { segment: hoveredSeg, activeStartMs: hoveredSeg.startMs, pinnedValid: false };
  }
  return { segment: null, activeStartMs: null, pinnedValid: false };
}
