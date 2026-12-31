"use client";

import React from "react";
import type {
  ServiceStatusView,
  StatusRange,
  SystemStatusOverview,
} from "@/lib/control-centre/types";
import {
  filterIncidents,
  formatRelativeAge,
  formatUptimeSummary,
  getPlatformStatusMeta,
  getServiceStatusMeta,
  getStatusRangeLabels,
  type IncidentStatusFilter,
} from "@/lib/control-centre/system-status";
import { formatLocalDateTime } from "@/lib/control-centre/format-datetime";
import {
  AlertBanner,
  InfoTooltip,
  SectionCard,
  StatusBadge,
  formatDurationHuman,
} from "@/components/control-centre/ui/AdminPrimitives";
import { LaterboxSelect } from "@/components/control-centre/ui/LaterboxPickers";
import {
  StatusTimelineBar,
  StatusTimelineLegend,
} from "@/components/control-centre/ui/StatusTimelineBar";

interface SystemStatusSectionProps {
  data: SystemStatusOverview | null;
  range: StatusRange;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refreshNote: string | null;
  sendingTestAlert?: boolean;
  testAlertResult?: { ok: boolean; message: string } | null;
  onRangeChange: (nextRange: StatusRange) => void;
  onManualRefresh: () => void;
  onSendTestAlert?: () => void;
}

const RANGE_OPTIONS: Array<{ value: StatusRange; label: string }> = [
  { value: "24h", label: "24 Hours" },
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
];

export function SystemStatusSection({
  data,
  range,
  loading,
  refreshing,
  error,
  refreshNote,
  sendingTestAlert = false,
  testAlertResult = null,
  onRangeChange,
  onManualRefresh,
  onSendTestAlert,
}: SystemStatusSectionProps) {
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  const [incidentStatusFilter, setIncidentStatusFilter] =
    React.useState<IncidentStatusFilter>("all");
  const [incidentServiceFilter, setIncidentServiceFilter] = React.useState<string>("all");
  React.useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const matchingData = data?.range === range ? data : null;
  const filteredIncidents = React.useMemo(
    () => filterIncidents(matchingData?.incidents ?? [], incidentStatusFilter, incidentServiceFilter),
    [matchingData?.incidents, incidentStatusFilter, incidentServiceFilter]
  );

  const platformMeta = getPlatformStatusMeta(matchingData?.overallStatus);
  const { periodLabel } = getStatusRangeLabels(range);

  // Group services by category preserving backend order
  const groupedServices = React.useMemo(() => {
    const map = new Map<string, ServiceStatusView[]>();
    for (const svc of matchingData?.services ?? []) {
      const list = map.get(svc.category) ?? [];
      list.push(svc);
      map.set(svc.category, list);
    }
    return Array.from(map.entries());
  }, [matchingData]);

  return (
    <div className="space-y-6 min-w-0">
      {error && (
        <AlertBanner
          tone="danger"
          title="Unable to load latest system status"
          message={error}
        />
      )}

      {refreshNote && (
        <AlertBanner tone="info" title="Monitoring refresh" message={refreshNote} />
      )}

      {testAlertResult && (
        <AlertBanner
          tone={testAlertResult.ok ? "success" : "warning"}
          title={testAlertResult.ok ? "Test alert sent" : "Test alert"}
          message={testAlertResult.message}
        />
      )}

      {/* Overall Platform Health & Segmented Timeline */}
      <SectionCard
        title={platformMeta.headline}
        description={
          matchingData
            ? `${periodLabel} · Last check ${formatRelativeAge(matchingData.lastCheckedAtIso, nowMs)}${
                matchingData.lastCheckedAtIso ? ` (${formatLocalDateTime(matchingData.lastCheckedAtIso)})` : ""
              } · Auto-refreshes every 5 min`
            : "Historical health and real-time diagnostics across Laterbox services."
        }
        tooltip={
          matchingData?.severityRules ||
          "Overall status is computed from individual service health and severity rules, not solely from /health."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <StatusBadge tone={platformMeta.tone}>{platformMeta.label}</StatusBadge>
            {matchingData?.isStale && <StatusBadge tone="warning">Stale</StatusBadge>}

            <div
              role="group"
              aria-label="System status time range"
              className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5"
            >
              {RANGE_OPTIONS.map((opt) => {
                const active = range === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onRangeChange(opt.value)}
                    className={`min-h-[36px] sm:min-h-[32px] rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onManualRefresh}
              disabled={refreshing || loading}
              className="min-h-[36px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {refreshing ? "Running checks…" : "Run check now"}
            </button>
          </div>
        }
      >
        {loading && !matchingData ? (
          <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
            Loading persisted service health history…
          </div>
        ) : error && !matchingData ? (
          <div className="py-8 text-center text-xs text-[var(--text-tertiary)]">
            System status history is currently unavailable. Retry when the backend recovers.
          </div>
        ) : !matchingData ? (
          <div className="py-8 text-center text-xs text-[var(--text-tertiary)]">
            No status history available for {periodLabel.toLowerCase()} yet. Click &ldquo;Run check now&rdquo; to collect an initial baseline.
          </div>
        ) : (
          <div className="space-y-5">
            {matchingData.currentCriticalIncident && (
              <AlertBanner
                tone={matchingData.currentCriticalIncident.severity === "outage" ? "danger" : "warning"}
                title={`Ongoing ${matchingData.currentCriticalIncident.severity}: ${matchingData.currentCriticalIncident.serviceName}`}
                message={`${matchingData.currentCriticalIncident.summary} (Started ${formatLocalDateTime(
                  matchingData.currentCriticalIncident.startedAtIso
                )})`}
              />
            )}

            {/* Alerting & Catalogue Freshness Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={matchingData.alerting?.configured ? "success" : "neutral"}>
                  {matchingData.alerting?.configured
                    ? matchingData.alerting.provider === "ntfy"
                      ? "Push Alerts Active (ntfy)"
                      : "WhatsApp Alerts Active"
                    : "Alerts Not Configured"}
                </StatusBadge>
                {matchingData.catalogFreshness && (
                  <span className="font-mono-meta text-[11px] text-[var(--text-secondary)]">
                    Catalogue:{" "}
                    {matchingData.catalogFreshness.lastCompletedAtIso
                      ? `synced ${formatRelativeAge(matchingData.catalogFreshness.lastCompletedAtIso, nowMs)}`
                      : "no sync recorded"}
                    {matchingData.catalogFreshness.totalRecords !== null
                      ? ` · ${matchingData.catalogFreshness.totalRecords.toLocaleString("en-US")} titles`
                      : ""}
                  </span>
                )}
              </div>
              {onSendTestAlert && (
                <button
                  type="button"
                  onClick={onSendTestAlert}
                  disabled={sendingTestAlert}
                  className="min-h-[36px] rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-secondary)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {sendingTestAlert ? "Sending test…" : "Send test alert"}
                </button>
              )}
            </div>

            {/* Summary Counters */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                <span className="text-[11px] text-[var(--text-tertiary)]">Operational</span>
                <p className="mt-0.5 text-lg font-semibold font-mono-meta text-[var(--status-success)]">
                  {matchingData.summaryCounts.operational}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                <span className="text-[11px] text-[var(--text-tertiary)]">Degraded</span>
                <p className="mt-0.5 text-lg font-semibold font-mono-meta text-[var(--status-warning)]">
                  {matchingData.summaryCounts.degraded}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                <span className="text-[11px] text-[var(--text-tertiary)]">Outage</span>
                <p className="mt-0.5 text-lg font-semibold font-mono-meta text-[var(--status-danger)]">
                  {matchingData.summaryCounts.outage}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                <span className="text-[11px] text-[var(--text-tertiary)]">Maintenance</span>
                <p className="mt-0.5 text-lg font-semibold font-mono-meta text-[var(--status-info)]">
                  {matchingData.summaryCounts.maintenance}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5 col-span-2 sm:col-span-1">
                <span className="text-[11px] text-[var(--text-tertiary)]">Unknown</span>
                <p className="mt-0.5 text-lg font-semibold font-mono-meta text-[var(--text-secondary)]">
                  {matchingData.summaryCounts.unknown}
                </p>
              </div>
            </div>

            {/* Overall Platform Timeline */}
            <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Overall Platform History
                  </span>
                  <InfoTooltip
                    label="About uptime calculation"
                    text="Uptime is calculated strictly over observed intervals. Missing monitoring intervals appear grey (Unknown) and are never counted as operational uptime."
                  />
                </div>
                <span className="font-mono-meta text-[11px] text-[var(--text-secondary)]">
                  {formatUptimeSummary(matchingData.platformUptimePercent, matchingData.platformCoveragePercent)}
                </span>
              </div>

              <StatusTimelineBar
                segments={matchingData.platformTimeline}
                range={range}
                label="Overall Laterbox platform status timeline"
                showLegend
              />
            </div>
          </div>
        )}
      </SectionCard>

      {/* Per-Service Monitoring Breakdown */}
      {matchingData && groupedServices.length > 0 && (
        <div className="space-y-5">
          {groupedServices.map(([category, services]) => (
            <SectionCard
              key={category}
              title={category}
              description="Hover or select any segment to inspect interval timestamp, status, latency, and diagnostics."
              actions={
                <div className="hidden md:block">
                  <StatusTimelineLegend />
                </div>
              }
            >
              <div className="divide-y divide-[var(--border-subtle)]">
                {services.map((svc) => {
                  const meta = getServiceStatusMeta(svc.currentStatus);
                  return (
                    <div
                      key={svc.id}
                      className="py-4 first:pt-0 last:pb-0 space-y-2.5"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                              {svc.name}
                            </h3>
                            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                            {svc.monitoringError && (
                              <StatusBadge tone="warning">Monitor probe error</StatusBadge>
                            )}
                            {svc.dampened && (
                              <StatusBadge tone="neutral">Transient 1/2</StatusBadge>
                            )}
                            <InfoTooltip label={`About ${svc.name}`} text={svc.description} />
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] leading-relaxed break-words">
                            {svc.diagnostic}
                          </p>
                          {svc.limitations && (
                            <p className="text-[11px] text-[var(--text-tertiary)] leading-relaxed">
                              Note: {svc.limitations}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 shrink-0 font-mono-meta text-[11px] text-[var(--text-secondary)] sm:text-right">
                          {svc.latencyMs !== null && <span>{svc.latencyMs}ms</span>}
                          {svc.successRatePercent !== null && (
                            <span>{svc.successRatePercent.toFixed(1)}% ok</span>
                          )}
                          {svc.sampleCount !== null && svc.sampleCount !== undefined && (
                            <span>n={svc.sampleCount.toLocaleString("en-US")}</span>
                          )}
                          <span>
                            {formatUptimeSummary(svc.uptimePercent, svc.coveragePercent)}
                          </span>
                        </div>
                      </div>

                      <StatusTimelineBar
                        segments={svc.timeline}
                        range={range}
                        label={`${svc.name} status timeline`}
                      />
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          ))}
        </div>
      )}

      {/* Recent Incidents & Degradation Events */}
      {matchingData && (
        <SectionCard
          title="Recent Incidents & Degradation Events"
          description={`Tracked across the last ${matchingData.retentionDays} days of monitoring history (timestamps displayed in WAT).`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter incidents by status"
                className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5"
              >
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "ongoing", label: "Ongoing" },
                    { id: "resolved", label: "Resolved" },
                  ] as const
                ).map((opt) => {
                  const active = incidentStatusFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setIncidentStatusFilter(opt.id)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="w-44">
                <LaterboxSelect
                  compact
                  ariaLabel="Filter incidents by service"
                  value={incidentServiceFilter}
                  options={[
                    { value: "all", label: "All services" },
                    ...matchingData.services.map((s) => ({
                      value: s.id,
                      label: s.name,
                    })),
                  ]}
                  onChange={setIncidentServiceFilter}
                />
              </div>
            </div>
          }
        >
          {filteredIncidents.length === 0 ? (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-4 text-xs text-[var(--text-secondary)]">
              {matchingData.incidents.length === 0
                ? "No service incidents or degradation events have been recorded in the current history window."
                : "No incidents match the selected filters."}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredIncidents.map((inc) => {
                const isOngoing = inc.status === "ongoing";
                const tone =
                  inc.severity === "outage"
                    ? "danger"
                    : inc.severity === "maintenance"
                    ? "info"
                    : "warning";
                return (
                  <div
                    key={inc.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-3.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {inc.serviceName}
                        </span>
                        <StatusBadge tone={tone}>
                          {inc.severity === "outage"
                            ? "Outage"
                            : inc.severity === "maintenance"
                            ? "Maintenance"
                            : "Degraded"}
                        </StatusBadge>
                        <StatusBadge tone={isOngoing ? "danger" : "success"}>
                          {isOngoing ? "Ongoing" : "Resolved"}
                        </StatusBadge>
                      </div>
                      <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">
                        {formatLocalDateTime(inc.startedAtIso)}
                        {inc.durationSeconds !== null && inc.durationSeconds !== undefined
                          ? ` · lasted ${formatDurationHuman(inc.durationSeconds)}`
                          : ""}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed break-words">
                      {inc.summary}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}
