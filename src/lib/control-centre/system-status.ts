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

export function getStatusRangeLabels(range: StatusRange): {
  startLabel: string;
  endLabel: string;
  periodLabel: string;
} {
  if (range === "7d") {
    return { startLabel: "7 days ago", endLabel: "Now", periodLabel: "Last 7 days" };
  }
  if (range === "30d") {
    return { startLabel: "30 days ago", endLabel: "Now", periodLabel: "Last 30 days" };
  }
  return { startLabel: "24 hours ago", endLabel: "Now", periodLabel: "Last 24 hours" };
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
  const intervalMs = Math.max(60_000, (overview.monitoringIntervalSeconds || 300) * 1000);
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
