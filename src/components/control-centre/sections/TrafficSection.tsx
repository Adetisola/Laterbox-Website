"use client";

import React, { useMemo, useState } from "react";
import type {
  TrafficEnvironment,
  TrafficOverview,
  TrafficRange,
  TrafficServiceStats,
} from "@/lib/control-centre/types";
import { formatDateTime } from "@/lib/control-centre/format-datetime";
import {
  TRAFFIC_ENV_OPTIONS,
  TRAFFIC_RANGE_OPTIONS,
  describeTrafficRange,
  formatLatencyMs,
  formatTrafficAxisTick,
  formatTrafficBucketTooltipLabel,
  getTrafficFreshnessMeta,
  getTrafficServiceColor,
  resolveEffectiveFocusedServiceId,
  resolvePersistedFocusedServiceId,
  summarizeTrafficErrors,
} from "@/lib/control-centre/traffic";
import {
  AlertBanner,
  InfoTooltip,
  SectionCard,
  StatusBadge,
} from "@/components/control-centre/ui/AdminPrimitives";

interface TrafficSectionProps {
  data: TrafficOverview | null;
  range: TrafficRange;
  environment: TrafficEnvironment;
  loading: boolean;
  error: string | null;
  onRangeChange: (next: TrafficRange) => void;
  onEnvironmentChange: (next: TrafficEnvironment) => void;
  onRefresh: () => void;
}

export function TrafficSection({
  data: rawData,
  range,
  environment,
  loading,
  error,
  onRangeChange,
  onEnvironmentChange,
  onRefresh,
}: TrafficSectionProps) {
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState<number | null>(null);
  const [focusedServiceId, setFocusedServiceId] = useState<string | null>(null);

  const data =
    rawData && rawData.range === range && rawData.environment === environment ? rawData : null;
  const freshness = getTrafficFreshnessMeta(data);
  const periodLabel = describeTrafficRange(range);
  const envLabel = environment === "staging" ? "Staging" : "Production";

  const activeServices = useMemo<TrafficServiceStats[]>(() => {
    if (!data) return [];
    return data.services.filter((s) => s.requests > 0);
  }, [data]);

  const nextPersistedFocusedServiceId = resolvePersistedFocusedServiceId({
    data,
    loading,
    error,
    focusedServiceId,
  });
  if (nextPersistedFocusedServiceId !== focusedServiceId) {
    setFocusedServiceId(nextPersistedFocusedServiceId);
  }

  const effectiveFocusedServiceId = useMemo(
    () =>
      resolveEffectiveFocusedServiceId(
        activeServices.map((s) => s.serviceId),
        nextPersistedFocusedServiceId
      ),
    [activeServices, nextPersistedFocusedServiceId]
  );

  const maxServiceRequests = useMemo(() => {
    if (!data || data.services.length === 0) return 1;
    return Math.max(1, ...data.services.map((s) => s.requests));
  }, [data]);

  // Keep legend & stacked order stable: highest-volume services first (bottom of stack).
  const stackOrderIds = useMemo(() => {
    if (!data) return [];
    if (effectiveFocusedServiceId) return [effectiveFocusedServiceId];
    const withTraffic = data.services.filter((s) => s.requests > 0).map((s) => s.serviceId);
    return withTraffic.length > 0 ? withTraffic : [];
  }, [data, effectiveFocusedServiceId]);

  const statusTotal = useMemo(() => {
    if (!data) return 0;
    const sb = data.statusBreakdown;
    return sb["2xx"] + sb["3xx"] + sb["4xx"] + sb["5xx"];
  }, [data]);

  const errorStats = useMemo(() => (data ? summarizeTrafficErrors(data) : null), [data]);

  const isRemoteUnavailable = data?.storageMode === "remote_unavailable";
  const showBlockingError = Boolean(error && !data);
  const showEmptyNotice =
    Boolean(data) &&
    !showBlockingError &&
    !isRemoteUnavailable &&
    data!.summary.totalRequests === 0;

  return (
    <div className="space-y-6 min-w-0">
      {/* Main Controls & Freshness Header */}
      <SectionCard
        title="Traffic"
        description={
          data
            ? `Live request activity across Laterbox backend services · ${envLabel} · ${periodLabel} · Updated ${formatDateTime(data.lastUpdatedAt)}`
            : "Live request activity across Laterbox backend services."
        }
        tooltip="Counts completed HTTP requests received by Laterbox's backend API (excluding health probes, admin endpoints, cron ticks, docs, and CORS preflight). Never tracks unique users, video bytes, or personal identifiers."
        actions={
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <StatusBadge tone={freshness.tone}>{freshness.label}</StatusBadge>

            {/* Environment Switcher (strictly isolated — never merged) */}
            <div
              role="group"
              aria-label="Traffic deployment environment"
              className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5"
            >
              {TRAFFIC_ENV_OPTIONS.map((opt) => {
                const active = environment === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setHoveredBucketIdx(null);
                      setFocusedServiceId(null);
                      onEnvironmentChange(opt.value);
                    }}
                    className={`min-h-[34px] sm:min-h-[30px] rounded-md px-2.5 sm:px-3 py-1 text-xs transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--surface-primary)] text-[var(--text-primary)] font-semibold shadow-xs border border-[var(--border-subtle)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Reporting Range Switcher */}
            <div
              role="group"
              aria-label="Traffic reporting range"
              className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5"
            >
              {TRAFFIC_RANGE_OPTIONS.map((opt) => {
                const active = range === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setHoveredBucketIdx(null);
                      setFocusedServiceId(null);
                      onRangeChange(opt.value);
                    }}
                    className={`min-h-[34px] sm:min-h-[30px] rounded-md px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--surface-primary)] text-[var(--text-primary)] font-semibold shadow-xs border border-[var(--border-subtle)]"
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
              disabled={loading}
              onClick={onRefresh}
              className="min-h-[34px] sm:min-h-[30px] rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        }
      >
        {/* Alerts & Honest Status Notices */}
        <div className="space-y-3">
          {showBlockingError && (
            <AlertBanner
              tone="danger"
              title="Traffic metrics temporarily unavailable"
              message={error || "Could not load backend traffic overview."}
              action={
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={loading}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  Retry
                </button>
              }
            />
          )}

          {error && data && (
            <AlertBanner
              tone="warning"
              title="Refresh failed — showing last received snapshot"
              message={`${error} Last updated ${formatDateTime(data.lastUpdatedAt)}.`}
            />
          )}

          {data && data.storageMode === "remote_unavailable" && (
            <AlertBanner
              tone="warning"
              title={`${envLabel} traffic history is currently unavailable`}
              message={`This backend instance is running in ${data.localEnvironment} and could not reach shared ${envLabel} traffic aggregates.`}
            />
          )}

          {data && data.isStale && data.storageMode !== "remote_unavailable" && (
            <AlertBanner
              tone="warning"
              title="Traffic metrics may be stale"
              message={`Pending updates have not finished flushing recently. Last successful update: ${formatDateTime(data.lastUpdatedAt)}.`}
            />
          )}

          {data && data.hasPreTrackingGap && data.trackingStartedAt && (
            <AlertBanner
              tone="info"
              title="Partial window history"
              message={`Traffic instrumentation started on ${formatDateTime(data.trackingStartedAt)}. Earlier portions of this ${periodLabel.toLowerCase()} window have no recorded history and are never backfilled.`}
            />
          )}
        </div>

        {/* Initial loading state */}
        {loading && !data ? (
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 animate-pulse"
              />
            ))}
          </div>
        ) : data && !isRemoteUnavailable ? (
          /* 4 Primary KPI Cards */
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-medium text-[var(--text-tertiary)] truncate">
                  Total requests
                </span>
                <InfoTooltip
                  label="About total requests"
                  text="Completed incoming product HTTP requests (2xx, 3xx, 4xx, 5xx) across all API workers. Excludes health checks, admin endpoints, internal cron, docs, and CORS preflight."
                />
              </div>
              <p className="mt-1.5 text-2xl font-semibold font-mono-meta text-[var(--text-primary)] tracking-tight">
                {data.summary.totalRequests.toLocaleString("en-US")}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)] truncate">
                {periodLabel} · {envLabel}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-medium text-[var(--text-tertiary)] truncate">
                  Current traffic
                </span>
                <InfoTooltip
                  label="About current traffic rate"
                  text="Incoming product API requests in the last 60 seconds, alongside the 5-minute rolling average per minute."
                />
              </div>
              <p className="mt-1.5 text-2xl font-semibold font-mono-meta text-[var(--text-primary)] tracking-tight">
                {data.summary.requestsLastMinute.toLocaleString("en-US")}
                <span className="ml-1 text-xs font-normal text-[var(--text-tertiary)]">/min</span>
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)] truncate font-mono-meta">
                Avg {data.summary.avgRequestsPerMinute5m.toFixed(1)}/min (5m)
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-medium text-[var(--text-tertiary)] truncate">
                  Successful requests
                </span>
                <InfoTooltip
                  label="About successful requests"
                  text="Share and count of HTTP 2xx and 3xx responses."
                />
              </div>
              <p className="mt-1.5 text-2xl font-semibold font-mono-meta text-[var(--status-success)] tracking-tight">
                {data.summary.totalRequests > 0
                  ? `${data.summary.successRatePercent.toFixed(1)}%`
                  : "—"}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)] truncate font-mono-meta">
                {data.summary.successfulRequests.toLocaleString("en-US")} (2xx / 3xx)
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-medium text-[var(--text-tertiary)] truncate">
                  Error rate (4xx + 5xx)
                </span>
                <InfoTooltip
                  label="About error rate"
                  text="Share of all incoming product HTTP requests returning 4xx client errors (including unknown-route 404 probes) or 5xx server failures. Server 5xx rate is shown separately below."
                />
              </div>
              <p
                className={`mt-1.5 text-2xl font-semibold font-mono-meta tracking-tight ${
                  data.summary.serverErrorRequests > 0
                    ? "text-[var(--status-danger)]"
                    : data.summary.clientErrorRequests > 0
                    ? "text-[var(--status-warning)]"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {data.summary.totalRequests > 0
                  ? `${data.summary.errorRatePercent.toFixed(1)}%`
                  : "—"}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)] truncate font-mono-meta">
                {data.summary.clientErrorRequests.toLocaleString("en-US")} 4xx ·{" "}
                <span
                  className={
                    data.summary.serverErrorRequests > 0
                      ? "font-semibold text-[var(--status-danger)]"
                      : ""
                  }
                >
                  {data.summary.serverErrorRequests.toLocaleString("en-US")} 5xx
                  {data.summary.totalRequests > 0 && errorStats
                    ? ` (${errorStats.serverErrorRatePercent.toFixed(1)}%)`
                    : ""}
                </span>
              </p>
            </div>
          </div>
        ) : null}

        {data && !isRemoteUnavailable && errorStats?.hasUnclassifiedNoise && (
          <div className="mt-3">
            <AlertBanner
              tone="info"
              title="Unclassified route probes separated for context"
              message={`Recognized product API services recorded ${errorStats.knownServiceRequests.toLocaleString("en-US")} requests (${errorStats.knownServiceErrorRatePercent.toFixed(1)}% 4xx+5xx · ${errorStats.knownServiceServerErrorRatePercent.toFixed(1)}% 5xx). ${errorStats.unclassifiedErrorRequests.toLocaleString("en-US")} errors came from unclassified routes (such as scanner 404 probes) and remain included in total HTTP counts above.`}
            />
          </div>
        )}
      </SectionCard>

      {/* Stacked Service-Level Traffic Trend */}
      {data && !isRemoteUnavailable && (
        <SectionCard
          title={`Request Volume Trend (${periodLabel} · WAT)`}
          description={
            range === "1h"
              ? "1-minute buckets stacked by major backend service."
              : range === "24h"
              ? "5-minute buckets stacked by major backend service."
              : "Hourly buckets stacked by major backend service."
          }
          actions={
            effectiveFocusedServiceId ? (
              <button
                type="button"
                onClick={() => setFocusedServiceId(null)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
              >
                Show all services
              </button>
            ) : undefined
          }
        >
          {showEmptyNotice ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-secondary)]/35 px-4 py-10 text-center space-y-1.5">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {!data.dataAvailable
                  ? `No ${envLabel.toLowerCase()} instrumentation data received yet`
                  : `No product API requests recorded in ${envLabel.toLowerCase()} during ${periodLabel.toLowerCase()}`}
              </p>
              <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                {environment === "staging"
                  ? "Staging traffic stays quiet until staging builds or controlled checks send requests to the staging API."
                  : "Once requests reach the backend API, minute-level and hourly bars appear here automatically."}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Interactive hover/tap bucket readout */}
              <div className="flex flex-wrap items-center justify-between gap-2 min-h-[26px] text-xs">
                {hoveredBucketIdx !== null && data.trend[hoveredBucketIdx] ? (
                  (() => {
                    const pt = data.trend[hoveredBucketIdx];
                    if (effectiveFocusedServiceId) {
                      const focusedMeta = data.services.find((s) => s.serviceId === effectiveFocusedServiceId);
                      const focusedCount = pt.byService[effectiveFocusedServiceId] ?? 0;
                      return (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {formatTrafficBucketTooltipLabel(pt.timestampIso, range)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: getTrafficServiceColor(effectiveFocusedServiceId) }}
                            />
                            <span>{focusedMeta?.label ?? effectiveFocusedServiceId}:</span>
                            <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                              {focusedCount.toLocaleString("en-US")} req
                            </span>
                          </span>
                          <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">
                            (all services: {pt.total.toLocaleString("en-US")} req
                            {pt.errorCount > 0 ? ` · ${pt.errorCount} err` : ""})
                          </span>
                        </div>
                      );
                    }
                    const topInBucket = Object.entries(pt.byService)
                      .filter(([, cnt]) => cnt > 0)
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 3);
                    return (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatTrafficBucketTooltipLabel(pt.timestampIso, range)}
                        </span>
                        <span className="font-mono-meta text-[var(--text-secondary)]">
                          {pt.total.toLocaleString("en-US")} req
                          {pt.errorCount > 0 ? ` · ${pt.errorCount} err` : ""}
                        </span>
                        {topInBucket.map(([sid, cnt]) => {
                          const meta = data.services.find((s) => s.serviceId === sid);
                          return (
                            <span
                              key={sid}
                              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]"
                            >
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: getTrafficServiceColor(sid) }}
                              />
                              <span>{meta?.label ?? sid}:</span>
                              <span className="font-mono-meta font-medium text-[var(--text-primary)]">
                                {cnt}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    );
                  })()
                ) : effectiveFocusedServiceId ? (
                  (() => {
                    const svcMeta = data.services.find((s) => s.serviceId === effectiveFocusedServiceId);
                    return (
                      <span className="inline-flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: getTrafficServiceColor(effectiveFocusedServiceId) }}
                        />
                        <span>
                          Filtered to <strong className="text-[var(--text-primary)]">{svcMeta?.label ?? effectiveFocusedServiceId}</strong> — hover or tap any bar to inspect volume.
                        </span>
                      </span>
                    );
                  })()
                ) : (
                  <span className="text-[11px] text-[var(--text-tertiary)]">
                    Hover or tap any bar to inspect service-level request volume in that time bucket.
                  </span>
                )}
              </div>

              <StackedTrafficChart
                points={data.trend}
                range={range}
                stackOrderIds={stackOrderIds}
                hoveredIdx={hoveredBucketIdx}
                onHoverIdx={setHoveredBucketIdx}
              />

              {/* Interactive service legend */}
              {activeServices.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {activeServices.slice(0, 8).map((svc) => {
                    const isActive = effectiveFocusedServiceId === null || effectiveFocusedServiceId === svc.serviceId;
                    return (
                      <button
                        key={svc.serviceId}
                        type="button"
                        onClick={() =>
                          setFocusedServiceId(
                            effectiveFocusedServiceId === svc.serviceId ? null : svc.serviceId
                          )
                        }
                        aria-pressed={effectiveFocusedServiceId === svc.serviceId}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-all cursor-pointer ${
                          effectiveFocusedServiceId === svc.serviceId
                            ? "border-[var(--accent-primary)] bg-[var(--accent-container)] text-[var(--text-primary)] font-semibold"
                            : isActive
                            ? "border-[var(--border-subtle)] bg-[var(--surface-secondary)]/70 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                            : "border-[var(--border-subtle)] bg-transparent text-[var(--text-tertiary)] opacity-55 hover:opacity-100"
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: getTrafficServiceColor(svc.serviceId) }}
                        />
                        <span>{svc.label}</span>
                        <span className="font-mono-meta text-[10px] text-[var(--text-tertiary)]">
                          {svc.requests.toLocaleString("en-US")}
                        </span>
                      </button>
                    );
                  })}
                  {activeServices.length > 8 && (
                    <span className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-2.5 py-1 text-[11px] font-mono-meta text-[var(--text-tertiary)]">
                      +{activeServices.length - 8} other
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </SectionCard>
      )}

      {/* Service Breakdown + Response Health */}
      {data && !isRemoteUnavailable && (
        <div className="grid gap-6 lg:grid-cols-3 min-w-0">
          <div className="lg:col-span-2 min-w-0">
            <SectionCard
              title="Major Services Breakdown"
              description="Sorted by incoming HTTP request volume. Sub-endpoints are grouped into high-level services."
            >
              <div className="divide-y divide-[var(--border-subtle)]">
                {data.services.map((svc) => {
                  const barPct =
                    svc.requests <= 0
                      ? 0
                      : Math.max(2, Math.round((svc.requests / maxServiceRequests) * 100));
                  const hasErrors = svc.errorCount > 0;
                  const errTone =
                    svc.serverErrorCount > 0
                      ? "danger"
                      : svc.clientErrorCount > 0
                      ? "warning"
                      : "neutral";

                  return (
                    <div
                      key={svc.serviceId}
                      className="py-3.5 first:pt-1 last:pb-1 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: getTrafficServiceColor(svc.serviceId) }}
                              aria-hidden="true"
                            />
                            <span className="text-xs font-semibold text-[var(--text-primary)]">
                              {svc.label}
                            </span>
                            {hasErrors && (
                              <StatusBadge tone={errTone}>
                                {svc.errorRatePercent.toFixed(1)}% err
                              </StatusBadge>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)] pl-4.5">
                            {svc.description}
                          </p>
                        </div>

                        <div className="text-right shrink-0 pl-4.5 sm:pl-0">
                          <p className="font-mono-meta text-sm font-semibold text-[var(--text-primary)]">
                            {svc.requests.toLocaleString("en-US")}
                            <span className="ml-1.5 text-[11px] font-normal text-[var(--text-tertiary)]">
                              {data.summary.totalRequests > 0 ? `${svc.sharePercent.toFixed(1)}%` : "—"}
                            </span>
                          </p>
                          <p className="font-mono-meta text-[10px] text-[var(--text-tertiary)]">
                            avg {formatLatencyMs(svc.avgLatencyMs)} · p95~{" "}
                            {formatLatencyMs(svc.p95LatencyMs)}
                          </p>
                        </div>
                      </div>

                      <div className="pl-4.5">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: getTrafficServiceColor(svc.serviceId),
                              opacity: svc.requests > 0 ? 0.9 : 0,
                            }}
                          />
                        </div>
                        {hasErrors && (
                          <p className="mt-1 font-mono-meta text-[10px] text-[var(--text-tertiary)]">
                            {svc.successCount.toLocaleString("en-US")} ok ·{" "}
                            {svc.clientErrorCount.toLocaleString("en-US")} 4xx ·{" "}
                            <span
                              className={
                                svc.serverErrorCount > 0 ? "text-[var(--status-danger)] font-medium" : ""
                              }
                            >
                              {svc.serverErrorCount.toLocaleString("en-US")} 5xx
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          </div>

          <div className="space-y-6 min-w-0">
            {/* Response Status Distribution */}
            <SectionCard
              title="Response Health"
              description="HTTP status class distribution separating client (4xx) and server (5xx) errors."
            >
              <div className="space-y-3">
                <StatusBarRow
                  label="2xx Success"
                  count={data.statusBreakdown["2xx"]}
                  total={statusTotal}
                  colorVar="var(--status-success)"
                />
                <StatusBarRow
                  label="3xx Not Modified / Redirect"
                  count={data.statusBreakdown["3xx"]}
                  total={statusTotal}
                  colorVar="var(--status-info)"
                />
                <StatusBarRow
                  label="4xx Client Errors"
                  count={data.statusBreakdown["4xx"]}
                  total={statusTotal}
                  colorVar="var(--status-warning)"
                />
                <StatusBarRow
                  label="5xx Server Errors"
                  count={data.statusBreakdown["5xx"]}
                  total={statusTotal}
                  colorVar="var(--status-danger)"
                />
              </div>
            </SectionCard>

            {/* Excluded Internal Traffic */}
            <SectionCard
              title="Excluded Internal Traffic"
              description="Operational requests kept separate from product API totals."
              actions={
                <StatusBadge tone="neutral">
                  {data.summary.excludedInternalRequests.toLocaleString("en-US")} total
                </StatusBadge>
              }
            >
              <div className="space-y-2.5">
                {data.excludedBreakdown.map((item) => (
                  <div
                    key={item.categoryId}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-[var(--text-secondary)] truncate">
                      {item.label}
                    </span>
                    <span className="font-mono-meta font-semibold text-[var(--text-primary)] shrink-0">
                      {item.requests.toLocaleString("en-US")}
                    </span>
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {/* Honest Coverage & Downloads Limitation Footer */}
      <SectionCard
        title="What This Dashboard Measures"
        description="Scope, privacy guarantees, and known backend visibility limits."
      >
        <div className="space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          <p>
            {data?.coverageNote ??
              "Counts represent completed HTTP requests received by the Laterbox backend API. They do not represent unique users, active sessions, playback minutes, or transferred video bytes."}
          </p>
          <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">
              Downloads visibility:{" "}
            </span>
            {data?.downloadsNote ??
              "Laterbox movie and episode downloads stream directly from upstream CDN URLs on-device and bypass the Laterbox API. Only stream URL resolution (/api/stream/*) reaches the backend."}
          </p>
          {data && (
            <p className="font-mono-meta text-[10px] text-[var(--text-tertiary)] pt-0.5">
              Retention: {data.retentionDays}d rolling · Store:{" "}
              {data.storageMode === "firestore_hybrid"
                ? "SQLite WAL + Firestore rollup"
                : data.storageMode === "firestore_remote"
                ? "Shared Firestore rollup"
                : data.storageMode === "sqlite_local"
                ? "Local SQLite WAL"
                : "Unavailable"}{" "}
              · Privacy: aggregate counters only (no IPs, paths, query strings, or user IDs)
            </p>
          )}
        </div>
      </SectionCard>
    </div>
  );
}

function StatusBarRow({
  label,
  count,
  total,
  colorVar,
}: {
  label: string;
  count: number;
  total: number;
  colorVar: string;
}) {
  const pct = total > 0 ? (count / total) * 100 : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--text-secondary)]">{label}</span>
        <span className="font-mono-meta text-[var(--text-primary)] font-semibold">
          {count.toLocaleString("en-US")}
          <span className="ml-1.5 text-[10px] font-normal text-[var(--text-tertiary)]">
            {total > 0 ? `${pct.toFixed(1)}%` : "—"}
          </span>
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: count > 0 ? `${Math.max(2, pct)}%` : "0%",
            backgroundColor: colorVar,
          }}
        />
      </div>
    </div>
  );
}

function StackedTrafficChart({
  points,
  range,
  stackOrderIds,
  hoveredIdx,
  onHoverIdx,
}: {
  points: TrafficOverview["trend"];
  range: TrafficRange;
  stackOrderIds: string[];
  hoveredIdx: number | null;
  onHoverIdx: (idx: number | null) => void;
}) {
  const chartHeight = 190;
  const maxTotal = useMemo(() => {
    if (points.length === 0) return 1;
    return Math.max(
      1,
      ...points.map((pt) => {
        if (stackOrderIds.length === 1) {
          return pt.byService[stackOrderIds[0]] ?? 0;
        }
        return pt.total;
      })
    );
  }, [points, stackOrderIds]);

  // Thin out x-axis ticks into up to 5 evenly aligned indices so desktop & mobile never overlap
  const tickIndices = useMemo(() => {
    if (points.length === 0) return [];
    if (points.length <= 5) return points.map((_, idx) => idx);
    const targetTicks = 5;
    const indices: number[] = [];
    for (let i = 0; i < targetTicks; i++) {
      const idx = Math.round((i * (points.length - 1)) / (targetTicks - 1));
      if (indices[indices.length - 1] !== idx) {
        indices.push(idx);
      }
    }
    return indices;
  }, [points]);

  const width = Math.max(points.length, 60);
  const barWidth = width / Math.max(1, points.length);
  const gap = Math.min(0.22 * barWidth, 0.3);

  return (
    <div className="w-full min-w-0">
      <div className="relative" style={{ height: chartHeight }}>
        {/* Y-axis max label + horizontal gridlines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col justify-between"
        >
          <div className="border-t border-dashed border-[var(--border-subtle)]/80 relative">
            <span className="absolute -top-4 left-0 font-mono-meta text-[10px] text-[var(--text-tertiary)]">
              {maxTotal.toLocaleString("en-US")}
            </span>
          </div>
          <div className="border-t border-dashed border-[var(--border-subtle)]/60 relative">
            {maxTotal > 1 && (
              <span className="absolute -top-4 left-0 font-mono-meta text-[10px] text-[var(--text-tertiary)]">
                {Math.round(maxTotal / 2).toLocaleString("en-US")}
              </span>
            )}
          </div>
          <div className="border-t border-[var(--border-subtle)]" />
        </div>

        <svg
          viewBox={`0 0 ${width} ${chartHeight}`}
          preserveAspectRatio="none"
          className="relative z-10 h-full w-full overflow-visible"
          role="img"
          aria-label={`Stacked request volume chart for ${describeTrafficRange(range)}`}
          onMouseLeave={() => onHoverIdx(null)}
        >
          {points.map((pt, idx) => {
            const x = idx * barWidth + gap / 2;
            const w = Math.max(0.15, barWidth - gap);
            let yCursor = chartHeight;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={pt.timestampIso}
                onMouseEnter={() => onHoverIdx(idx)}
                onClick={() => onHoverIdx(hoveredIdx === idx ? null : idx)}
                className="cursor-pointer"
              >
                {/* Invisible full-height hit target for effortless hovering/tapping */}
                <rect
                  x={idx * barWidth}
                  y={0}
                  width={barWidth}
                  height={chartHeight}
                  fill={isHovered ? "var(--surface-secondary)" : "transparent"}
                  opacity={isHovered ? 0.55 : 0}
                />
                {stackOrderIds.map((svcId) => {
                  const val = pt.byService[svcId] ?? 0;
                  if (val <= 0) return null;
                  const segH = Math.max(2, (val / maxTotal) * (chartHeight - 10));
                  const clampedH = Math.min(segH, Math.max(0, yCursor));
                  if (clampedH <= 0) return null;
                  yCursor = Math.max(0, yCursor - clampedH);
                  return (
                    <rect
                      key={svcId}
                      x={x}
                      y={yCursor}
                      width={w}
                      height={clampedH}
                      fill={getTrafficServiceColor(svcId)}
                      opacity={hoveredIdx === null || isHovered ? 0.92 : 0.45}
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Responsive x-axis ticks */}
      <div className="mt-2 flex items-center justify-between gap-2 font-mono-meta text-[10px] text-[var(--text-tertiary)]">
        {tickIndices.map((idx) => (
          <span key={idx} className="truncate">
            {formatTrafficAxisTick(points[idx].timestampIso, range)}
          </span>
        ))}
      </div>
    </div>
  );
}
