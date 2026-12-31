"use client";

import React from "react";
import type {
  AnalyticsInstallsHistory,
  AnalyticsInstallsRange,
  AnalyticsOverview,
  AnalyticsRange,
  AnalyticsRankedItem,
  AnalyticsTrendPoint,
  ConfigPayload,
} from "@/lib/control-centre/types";
import { DailyInstallsChart } from "@/components/control-centre/ui/DailyInstallsChart";
import {
  formatAnalyticsBucketLabel,
  formatAnalyticsBucketShortLabel,
  formatDateTime,
} from "@/lib/control-centre/format-datetime";
import { LaterboxSelect } from "@/components/control-centre/ui/LaterboxPickers";

function formatBucketLabel(timestampIso: string | undefined, fallback: string, range: AnalyticsRange): string {
  if (!timestampIso) return fallback;
  const formatted = formatAnalyticsBucketLabel(timestampIso, range);
  return formatted === "—" ? fallback : formatted;
}

function formatBucketAxisLabel(timestampIso: string | undefined, fallback: string, range: AnalyticsRange): string {
  if (!timestampIso) return fallback;
  const formatted = formatAnalyticsBucketShortLabel(timestampIso, range);
  return formatted === "—" ? fallback : formatted;
}
import { resolveAnalyticsControlPresentation } from "@/lib/control-centre/analytics-status";
import {
  AlertBanner,
  FormField,
  InfoTooltip,
  SectionCard,
  StatusBadge,
  ToggleSwitch,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface AnalyticsSectionProps {
  data: AnalyticsOverview | null;
  range: AnalyticsRange;
  loading: boolean;
  error: string | null;
  onRangeChange: (nextRange: AnalyticsRange) => void;
  onRefresh: () => void;
  installsData?: AnalyticsInstallsHistory | null;
  installsRange?: AnalyticsInstallsRange;
  installsLoading?: boolean;
  installsError?: string | null;
  onInstallsRangeChange?: (next: AnalyticsInstallsRange) => void;
  onRefreshInstalls?: () => void;
  draftConfig?: ConfigPayload | null;
  publishedConfig?: ConfigPayload | null;
  onChange?: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
  fieldErrors?: Record<string, string>;
}

const RANGE_OPTIONS: Array<{ value: AnalyticsRange; label: string; shortLabel: string; longLabel: string }> = [
  { value: "24h", label: "24 Hours", shortLabel: "24h", longLabel: "Last 24 hours" },
  { value: "4d", label: "4 Days", shortLabel: "4d", longLabel: "Last 4 days" },
  { value: "7d", label: "7 Days", shortLabel: "7d", longLabel: "Last 7 days" },
  { value: "30d", label: "30 Days", shortLabel: "30d", longLabel: "Last 30 days" },
];

export function describeAnalyticsRange(range: AnalyticsRange): string {
  return RANGE_OPTIONS.find((opt) => opt.value === range)?.longLabel ?? "Selected period";
}

export function AnalyticsSection({
  data,
  range,
  loading,
  error,
  onRangeChange,
  onRefresh,
  installsData = null,
  installsRange = "30d",
  installsLoading = false,
  installsError = null,
  onInstallsRangeChange,
  onRefreshInstalls,
  draftConfig,
  publishedConfig,
  onChange,
  fieldErrors = {},
}: AnalyticsSectionProps) {
  const matchingData = data?.range === range ? data : null;
  const kpis = matchingData?.kpis;
  const dq = matchingData?.dataQuality;
  const trend = matchingData?.trend ?? [];
  const topFeatures = matchingData?.topFeatures ?? [];
  const topScreens = matchingData?.topScreens ?? [];
  const errorBreakdown = matchingData?.errorBreakdown ?? [];
  const performanceSummary = matchingData?.performanceSummary ?? [];
  const versions = matchingData?.versionDistribution ?? [];
  const missingVersionCount = matchingData?.missingVersionInstallCount ?? 0;
  const otherVersionsCount = matchingData?.otherVersionsCount ?? 0;
  const otherVersionsShare = matchingData?.otherVersionsSharePercent ?? 0;
  const periodLabel = describeAnalyticsRange(range);
  const bucketUnitLabel = range === "24h" ? "hour" : "UTC day";

  const publishedCollectionEnabled =
    publishedConfig?.analytics?.collectionEnabled ?? matchingData?.collectionEnabled ?? true;
  const publishedPausedReason =
    publishedConfig?.analytics?.pausedReason ?? matchingData?.pausedReason ?? "";
  const draftCollectionEnabled =
    draftConfig?.analytics?.collectionEnabled ?? publishedCollectionEnabled;
  const draftPausedReason = draftConfig?.analytics?.pausedReason ?? publishedPausedReason;

  const controlPresentation = resolveAnalyticsControlPresentation({
    publishedCollectionEnabled,
    draftCollectionEnabled,
    publishedPausedReason,
    draftPausedReason,
  });

  const truncatedReasons: string[] = [];
  if (dq?.truncated?.liveSessions) {
    truncatedReasons.push(`live sessions (${dq.limits?.liveSessions ?? 500} cap)`);
  }
  if (dq?.truncated?.installs) {
    truncatedReasons.push(`installations (${dq.limits?.installs ?? 2000} cap)`);
  }
  if (dq?.truncated?.sessionWindows) {
    truncatedReasons.push(`session windows (${dq.limits?.sessionWindows ?? 2000} cap)`);
  }

  const stickinessPct =
    kpis?.stickinessPercent !== undefined
      ? kpis.stickinessPercent
      : kpis?.dau !== undefined && kpis?.mau && kpis.mau > 0
      ? Math.round((kpis.dau / kpis.mau) * 1000) / 10
      : null;

  const screensPerSession =
    kpis?.screensPerSession !== undefined
      ? kpis.screensPerSession
      : kpis && kpis.totalSessions > 0
      ? Math.round((kpis.totalScreenViews / kpis.totalSessions) * 100) / 100
      : null;

  const errorRatePct =
    kpis?.totalEvents === 0
      ? null
      : kpis?.errorRatePercent !== undefined
      ? kpis.errorRatePercent
      : kpis && kpis.totalEvents > 0 && kpis.totalErrorEvents !== undefined
      ? Math.round((kpis.totalErrorEvents / kpis.totalEvents) * 10000) / 100
      : null;

  return (
    <div className="space-y-6 min-w-0">
      {/* Immediate top alert ONLY when analytics collection is paused or has a pending pause/resume change */}
      {(!publishedCollectionEnabled || controlPresentation.pendingExplanation) && (
        <AlertBanner
          tone={!publishedCollectionEnabled ? "warning" : "info"}
          title={
            !publishedCollectionEnabled
              ? "Analytics collection is currently paused live"
              : "Unpublished analytics collection change"
          }
          message={
            controlPresentation.pendingExplanation ||
            (publishedPausedReason
              ? `Paused reason: ${publishedPausedReason}. Resume below and publish to restart telemetry ingestion.`
              : "Backend is currently rejecting new analytics writes cleanly. Resume below and publish to restart.")
          }
        />
      )}

      {/* Stale / Quota Degraded or Query Cap Warnings */}
      {(matchingData?.stale || matchingData?.quotaDegraded) && (
        <AlertBanner
          tone="warning"
          title="Showing cached analytics snapshot"
          message="Firestore quota limits were reached on the last fetch. Metrics shown are the most recent cached snapshot and will update once quota recovers."
        />
      )}

      {truncatedReasons.length > 0 && (
        <AlertBanner
          tone="warning"
          title="Some counts hit Firestore query caps"
          message={`Results for ${truncatedReasons.join(", ")} reached the per-query safety limit, so totals may be slightly undercounted.`}
        />
      )}

      <SectionCard
        title="App Activity & Usage"
        description={
          matchingData
            ? `${periodLabel} • Auto-refreshes every 11 min • Updated ${formatDateTime(matchingData.generatedAt)}${
                dq?.cacheStatus === "hit" ? " (cached)" : ""
              }`
            : "Built-in, privacy-safe usage and reliability summary from Laterbox installations."
        }
        tooltip="All metrics use pseudonymous install IDs with a 45-day retention window, plus coarse network-derived Nigerian state aggregates (never raw IP addresses, GPS, or per-user location history). Personal content, search queries, URLs, and chat prompts are never collected."
        actions={
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <div
              role="group"
              aria-label="Analytics reporting period"
              className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5 max-w-full"
            >
              {RANGE_OPTIONS.map((opt) => {
                const active = range === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onRangeChange(opt.value)}
                    className={`min-h-[38px] sm:min-h-[32px] rounded-md px-2.5 sm:px-3 py-1 text-xs transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--surface-primary)] text-[var(--text-primary)] font-semibold shadow-xs border border-[var(--border-subtle)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="sm:hidden">{opt.shortLabel}</span>
                    <span className="hidden sm:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="min-h-[38px] sm:min-h-[32px] rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        }
      >
        {error && (
          <div className="mb-4">
            <AlertBanner tone="danger" title="Could not load analytics" message={error} />
          </div>
        )}

        {!matchingData && loading ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-10 text-center text-xs text-[var(--text-secondary)]">
            Loading app activity…
          </div>
        ) : error && !matchingData ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-8 text-center text-xs text-[var(--text-secondary)]">
            Analytics metrics are currently unavailable. Retry when the backend recovers.
          </div>
        ) : !matchingData ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-8 text-center text-xs text-[var(--text-secondary)]">
            Waiting for analytics data for {periodLabel.toLowerCase()}…
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {/* A. Currently active */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <span>Live sessions</span>
                  <InfoTooltip
                    label="About live sessions"
                    text={`Estimated foreground sessions that sent a heartbeat within the last ${matchingData?.liveWindowMinutes ?? 5} minutes. Offline replayed events and ended sessions are excluded.`}
                  />
                </span>
                <StatusBadge tone="success">
                  {matchingData?.liveWindowMinutes ?? 5}m window
                </StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <p className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatCount(kpis?.liveActiveSessions ?? 0)}
                  </p>
                  <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Active sessions
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatCount(kpis?.liveActiveInstalls ?? 0)}
                  </p>
                  <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Active installs
                  </p>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
                Real-time estimate from active heartbeats; offline replays excluded.
              </p>
            </div>

            {/* B. Known & Active Installations */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <span>Installations</span>
                  <InfoTooltip
                    label="About installations"
                    text="Counts unique pseudonymous app installations with qualifying activity (session start, screen view, feature use, error, or timing) in the rolling window. Heartbeat-only installs are counted in Known (45d) but not DAU/WAU/MAU."
                  />
                </span>
                <StatusBadge tone="accent">{periodLabel}</StatusBadge>
              </div>
              <div>
                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  <div>
                    <p className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
                      {formatCount(kpis?.activeInstalls ?? 0)}
                    </p>
                    <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Active ({periodLabel.toLowerCase()})
                    </p>
                  </div>
                  {kpis?.knownInstalls !== undefined && (
                    <div>
                      <p className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
                        {formatCount(kpis.knownInstalls)}
                      </p>
                      <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                        Known ({matchingData?.retentionDays ?? 45}d)
                      </p>
                    </div>
                  )}
                </div>
                {kpis?.dau !== undefined && kpis?.wau !== undefined && kpis?.mau !== undefined && (
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-lg bg-[var(--surface-primary)]/70 p-2 text-center text-[11px]">
                    <div>
                      <p className="text-[10px] text-[var(--text-tertiary)]">DAU (24h)</p>
                      <p className="font-semibold text-[var(--text-primary)]">{formatCount(kpis.dau)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[var(--text-tertiary)]">WAU (7d)</p>
                      <p className="font-semibold text-[var(--text-primary)]">{formatCount(kpis.wau)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[var(--text-tertiary)]">MAU (30d)</p>
                      <p className="font-semibold text-[var(--text-primary)]">{formatCount(kpis.mau)}</p>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-tertiary)]">
                <span className="inline-flex items-center gap-1">
                  <span>Stickiness (DAU/MAU)</span>
                  <InfoTooltip
                    label="About DAU/MAU stickiness"
                    text="Share of monthly active installations (30d) that returned in the last 24 hours. Higher means stronger daily habit."
                  />
                </span>
                <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                  {stickinessPct !== null ? `${stickinessPct.toFixed(1)}%` : "—"}
                </span>
              </div>
            </div>

            {/* C. Meaningful Activity */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <span>Engagement &amp; Quality</span>
                  <InfoTooltip
                    label="About engagement metrics"
                    text="Counts intentional app usage in the selected range, excluding background keep-alive heartbeats. Error rate = reported error events divided by total meaningful events."
                  />
                </span>
                <StatusBadge tone={errorRatePct !== null && errorRatePct >= 5 ? "warning" : "neutral"}>
                  {errorRatePct !== null ? `${errorRatePct.toFixed(1)}% err` : "—"}
                </StatusBadge>
              </div>
              <div className="space-y-1.5">
                <ActivityRow
                  label="Sessions started"
                  value={formatCount(kpis?.totalSessions ?? 0)}
                />
                <ActivityRow
                  label="Screens opened"
                  value={formatCount(kpis?.totalScreenViews ?? 0)}
                />
                <ActivityRow
                  label="Features used"
                  value={formatCount(kpis?.totalFeatureUses ?? 0)}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-tertiary)]">
                <span>Avg screens / session</span>
                <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                  {screensPerSession !== null ? screensPerSession.toFixed(1) : "—"}
                </span>
              </div>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Daily Installations"
        description="New unique Laterbox installations per day. Swipe or step through 7-day windows across 7D, 30D, 90D, and all tracked history."
        tooltip="Each bar counts brand-new installation IDs recorded on that UTC calendar day. Y-axis automatically scales to the highest bar in the visible 7-day window."
      >
        <DailyInstallsChart
          data={installsData}
          range={installsRange}
          loading={installsLoading}
          error={installsError}
          onRangeChange={(next) => onInstallsRangeChange?.(next)}
          onRefresh={onRefreshInstalls}
        />
      </SectionCard>

      <SectionCard
        title={`Activity Trend (${periodLabel} • ${range === "24h" ? "WAT" : "UTC days"})`}
        description={`Sessions started = new app foreground. Sessions active = sessions overlapping this ${bucketUnitLabel}. Screens opened = navigations during those sessions.`}
        tooltip={
          range === "24h"
            ? "Hourly buckets across the last 24 hours, displayed in West Africa Time (WAT) with Today / Yesterday labels."
            : "Full-day calendar buckets across the selected range. Active installs above use a rolling 24h/4d/7d/30d cutoff so 7d matches WAU and 30d matches MAU."
        }
      >
        {trend.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No activity recorded yet for {periodLabel.toLowerCase()}.
          </p>
        ) : (
          <TrendChart points={trend} range={range} />
        )}
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2 min-w-0">
        <SectionCard
          title="Feature interactions"
          description={`How often Laterbox features were used during ${periodLabel.toLowerCase()}.`}
        >
          <RankedBarList
            items={topFeatures}
            emptyMessage="No feature interactions recorded in this period."
            barColorClass="bg-[var(--accent-primary)]"
          />
        </SectionCard>

        <SectionCard
          title="Most opened screens"
          description={`How often top screens in Laterbox were visited during ${periodLabel.toLowerCase()}.`}
        >
          <RankedBarList
            items={topScreens}
            emptyMessage="No screen visits recorded in this period."
            barColorClass="bg-[var(--status-success)]"
          />
        </SectionCard>
      </div>

      {/* Reliability Errors & Performance Summary */}
      <div className="grid gap-6 lg:grid-cols-2 min-w-0">
        <SectionCard
          title="Reliability & Errors"
          description={`Categorized non-personal error events observed in ${periodLabel.toLowerCase()}.`}
          actions={
            kpis?.totalErrorEvents !== undefined ? (
              <StatusBadge tone={(kpis.totalErrorEvents ?? 0) > 0 ? "warning" : "neutral"}>
                {formatCount(kpis.totalErrorEvents ?? 0)} reported
              </StatusBadge>
            ) : undefined
          }
        >
          <RankedBarList
            items={errorBreakdown}
            emptyMessage="No error categories recorded in this period."
            barColorClass="bg-[var(--status-danger)]"
          />
        </SectionCard>

        <SectionCard
          title="App Performance & Stability"
          description={`Latency and count samples reported in ${periodLabel.toLowerCase()} (average and approximate histogram 95th percentile).`}
        >
          {performanceSummary.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              No performance timing samples recorded in this period yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {performanceSummary.map((metric) => {
                const isCountMetric =
                  metric.unit === "count" ||
                  (metric.unit === undefined && metric.id.endsWith("_count"));
                const unitSuffix = isCountMetric ? "" : "ms";
                return (
                <div
                  key={metric.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-primary)] break-words">
                      {metric.label}
                    </p>
                    <p className="text-[11px] text-[var(--text-tertiary)]">
                      {formatCount(metric.count)} {metric.count === 1 ? "sample" : "samples"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 font-mono-meta text-[11px] shrink-0">
                    <span className="text-[var(--text-secondary)]">
                      Avg <strong className="text-[var(--text-primary)]">{formatCount(metric.avgMs)}{unitSuffix}</strong>
                    </span>
                    <span
                      className="text-[var(--text-secondary)]"
                      title={
                        metric.p95IsApproximate
                          ? isCountMetric
                            ? "Estimated upper bound from bounded count histogram buckets"
                            : "Estimated upper bound from bounded latency histogram buckets"
                          : undefined
                      }
                    >
                      p95{" "}
                      <strong className="text-[var(--text-primary)]">
                        {metric.p95Ms !== null && metric.p95Ms !== undefined
                          ? `${metric.p95IsApproximate ? "~" : ""}${formatCount(metric.p95Ms)}${unitSuffix}`
                          : "—"}
                      </strong>
                    </span>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="App Version Distribution"
        description={`Latest version reported by each active pseudonymous installation seen during ${periodLabel.toLowerCase()}.`}
        tooltip="Each installation is counted once under the latest version it reported during the rolling window. Shares are divided across all active installations in this period."
        actions={
          <StatusBadge tone="neutral">
            {formatCount(kpis?.activeInstalls ?? 0)} active {periodLabel.toLowerCase()}
          </StatusBadge>
        }
      >
        {missingVersionCount > 0 && (
          <div className="mb-4">
            <AlertBanner
              tone="info"
              title="Some installations did not report version metadata"
              message={`${formatCount(missingVersionCount)} active ${
                missingVersionCount === 1 ? "installation" : "installations"
              } in this period had incomplete version fields. Shares below are divided across all ${formatCount(
                kpis?.activeInstalls ?? 0
              )} active installations in ${periodLabel.toLowerCase()}.`}
            />
          </div>
        )}

        {versions.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No version information recorded for {periodLabel.toLowerCase()} yet.
          </p>
        ) : (
          <div className="space-y-3">
            {versions.map((bucket) => {
              const display = formatVersionBucketDisplay(bucket);
              return (
                <div key={bucket.label} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {display.title}
                      </span>
                      {display.buildLabel && (
                        <span className="text-[11px] text-[var(--text-tertiary)]">
                          {display.buildLabel}
                        </span>
                      )}
                    </div>
                    <span className="text-[var(--text-secondary)] shrink-0">
                      {formatCount(bucket.count)}{" "}
                      {bucket.count === 1 ? "installation" : "installations"} (
                      {bucket.sharePercent.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                      style={{ width: `${Math.min(100, Math.max(2, bucket.sharePercent))}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {otherVersionsCount > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Other older versions (outside top 8)
                  </span>
                  <span className="text-[var(--text-secondary)] shrink-0">
                    {formatCount(otherVersionsCount)}{" "}
                    {otherVersionsCount === 1 ? "installation" : "installations"} (
                    {otherVersionsShare.toFixed(1)}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                  <div
                    className="h-full rounded-full bg-[var(--text-tertiary)] transition-all"
                    style={{ width: `${Math.min(100, Math.max(2, otherVersionsShare))}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* Analytics Collection Control (Emergency Pause / Resume) */}
      {draftConfig && onChange && (
        <SectionCard
          title="Analytics Collection Control"
          description="Built-in product and reliability analytics are enabled by default. Pause only during storage incidents or maintenance."
          tooltip="Pausing stops backend ingestion of new analytics batches cleanly without affecting any user-facing app features. Takes effect only after you Publish Changes."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={controlPresentation.liveBadge.tone}>
                {controlPresentation.liveBadge.label}
              </StatusBadge>
              {controlPresentation.draftBadge && (
                <StatusBadge tone={controlPresentation.draftBadge.tone}>
                  {controlPresentation.draftBadge.label}
                </StatusBadge>
              )}
            </div>
          }
        >
          <div className="space-y-4">
            <ToggleSwitch
              id="field-analytics.collectionEnabled"
              checked={draftCollectionEnabled}
              onChange={(nextEnabled) => {
                onChange((prev) => ({
                  ...prev,
                  analytics: {
                    collectionEnabled: nextEnabled,
                    pausedReason: nextEnabled ? "" : prev.analytics?.pausedReason ?? "",
                  },
                }));
              }}
              label="Collect anonymous product & reliability analytics"
              description="When paused live, the backend rejects new event writes cleanly without interrupting app features. Changes apply after you publish."
            />

            {!draftCollectionEnabled && (
              <FormField
                label="Operational pause reason (optional)"
                htmlFor="field-analytics.pausedReason"
                helperText="Recorded in Control Centre audit history (plain text, up to 240 characters)."
                error={fieldErrors["analytics.pausedReason"]}
              >
                <input
                  id="field-analytics.pausedReason"
                  type="text"
                  maxLength={240}
                  value={draftPausedReason}
                  onChange={(e) => {
                    const pausedReason = e.target.value;
                    onChange((prev) => ({
                      ...prev,
                      analytics: {
                        collectionEnabled: false,
                        pausedReason,
                      },
                    }));
                  }}
                  placeholder="e.g. Investigating analytics storage or scheduled maintenance"
                  className={inputClassName(Boolean(fieldErrors["analytics.pausedReason"]))}
                />
              </FormField>
            )}
          </div>
        </SectionCard>
      )}

      <SectionCard
        title="Data Quality & Telemetry Diagnostics"
        description="Raw signal volume, query accuracy checks, privacy boundaries, and storage retention status."
      >
        <details className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-4 text-xs">
          <summary className="cursor-pointer select-none font-medium text-[var(--text-primary)]">
            View data accuracy, raw telemetry volume &amp; retention details
          </summary>
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-[var(--text-primary)]">
                    Meaningful events ({periodLabel.toLowerCase()})
                  </span>
                  <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                    {formatCount(kpis?.totalEvents ?? 0)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Sessions, screen views, feature interactions, errors, and performance timings (excludes heartbeats).
                </p>
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-[var(--text-primary)]">
                    Total raw signals incl. heartbeats
                  </span>
                  <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                    {formatCount(kpis?.totalRawSignals ?? kpis?.totalEvents ?? 0)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  All ingested packets including background keep-alive heartbeats, session endings, and version check-ins.
                </p>
              </div>
            </div>

            {dq && (
              <dl className="grid gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-3.5 sm:grid-cols-3 text-[11px]">
                <div>
                  <dt className="text-[var(--text-tertiary)]">Cache status</dt>
                  <dd className="mt-0.5 font-mono-meta font-medium text-[var(--text-primary)]">
                    {dq.cacheStatus}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-tertiary)]">Version coverage</dt>
                  <dd className="mt-0.5 font-mono-meta font-medium text-[var(--text-primary)]">
                    {(kpis?.activeInstalls ?? 0) > 0
                      ? `${dq.versionCoveragePercent.toFixed(1)}%`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-tertiary)]">Sanity-filtered buckets</dt>
                  <dd className="mt-0.5 font-mono-meta font-medium text-[var(--text-primary)]">
                    {dq.droppedContradictoryBuckets} dropped · {dq.backfilledSessionBuckets} backfilled
                  </dd>
                </div>
              </dl>
            )}

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[var(--text-primary)]">
                  Automatic expiration status
                </span>
                <StatusBadge tone={matchingData?.ttlPolicyConfirmed ? "success" : "warning"}>
                  {matchingData?.ttlPolicyConfirmed ? "Confirmed active" : "Unconfirmed in Firebase"}
                </StatusBadge>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {matchingData?.ttlPolicyNote ||
                  `Records include ${matchingData?.retentionDays ?? 45}-day expiration timestamps and records older than ${matchingData?.retentionDays ?? 45} days are excluded when reading or ingesting analytics. Automatic Firestore deletion cannot be confirmed until billing and Firestore TTL policies are enabled in the Firebase project.`}
              </p>
            </div>

            <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
              Collected fields use pseudonymous app-generated identifiers: random installation and session IDs,
              allowlisted screen/feature IDs, app version details, categorized error codes, performance timings, and timestamps. Chat prompts,
              assistant responses, movie titles, search queries, URLs, and personal user content
              are never collected.
            </p>
          </div>
        </details>
      </SectionCard>
    </div>
  );
}

function ActivityRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-primary)]/70 px-3 py-1.5 text-xs">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className="font-semibold text-[var(--text-primary)]">{value}</span>
    </div>
  );
}

function formatVersionBucketDisplay(bucket: {
  label: string;
  versionName?: string;
  versionCode?: number | null;
}): { title: string; buildLabel: string | null } {
  if (bucket.versionName) {
    return {
      title: `Laterbox ${bucket.versionName}`,
      buildLabel: bucket.versionCode ? `Build ${bucket.versionCode}` : null,
    };
  }
  const match = bucket.label.match(/^(.+?)\s*\((\d+)\)$/);
  if (match) {
    return {
      title: `Laterbox ${match[1].trim()}`,
      buildLabel: `Build ${match[2]}`,
    };
  }
  return {
    title: `Laterbox ${bucket.label}`,
    buildLabel: null,
  };
}

function RankedBarList({
  items,
  emptyMessage,
  barColorClass,
}: {
  items: AnalyticsRankedItem[];
  emptyMessage: string;
  barColorClass: string;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-[var(--text-secondary)]">{emptyMessage}</p>;
  }
  const maxCount = Math.max(1, ...items.map((item) => item.count));

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.max(3, (item.count / maxCount) * 100);
        return (
          <div key={item.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[var(--text-primary)] break-words min-w-0">
                {item.label}
              </span>
              <span className="font-semibold text-[var(--text-primary)] shrink-0">
                {formatCount(item.count)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
              <div
                className={`h-full rounded-full transition-all ${barColorClass}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TrendChart({
  points,
  range,
}: {
  points: AnalyticsTrendPoint[];
  range: AnalyticsRange;
}) {
  const selectionKey = `${range}:${points.length}`;
  const [selection, setSelection] = React.useState<{ key: string; index: number }>({
    key: selectionKey,
    index: Math.max(0, points.length - 1),
  });
  const [showMeaningfulEvents, setShowMeaningfulEvents] = React.useState(false);

  const setSelectedIndex = (index: number) => setSelection({ key: selectionKey, index });
  const rawIdx = selection.key === selectionKey ? selection.index : Math.max(0, points.length - 1);
  const safeIdx = Math.min(Math.max(0, rawIdx), Math.max(0, points.length - 1));
  const selectedPoint = points[safeIdx] ?? points[points.length - 1];

  const width = 640;
  const height = 210;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const sessionsActiveFor = (p: AnalyticsTrendPoint) =>
    Math.max(p.sessionsActive ?? p.sessionsStarted, p.sessionsStarted);

  const maxY = Math.max(
    1,
    ...points.flatMap((p) =>
      showMeaningfulEvents
        ? [p.eventsCount, p.screenViews, p.featureUses, sessionsActiveFor(p), p.sessionsStarted]
        : [p.screenViews, p.featureUses, sessionsActiveFor(p), p.sessionsStarted]
    )
  );

  const xAt = (idx: number) =>
    points.length <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (points.length - 1)) * plotW;
  const yAt = (val: number) => padTop + plotH - (val / maxY) * plotH;

  const buildPath = (extractor: (p: AnalyticsTrendPoint) => number) =>
    points
      .map((p, idx) => `${idx === 0 ? "M" : "L"} ${xAt(idx).toFixed(1)} ${yAt(extractor(p)).toFixed(1)}`)
      .join(" ");

  const labelStep = points.length <= 5 ? 1 : Math.ceil(points.length / 5);
  const yTicks = [0, Math.round(maxY / 2), maxY];

  const totalSessions = points.reduce((sum, p) => sum + p.sessionsStarted, 0);
  const peakActiveSessions = points.reduce((best, p) => Math.max(best, sessionsActiveFor(p)), 0);
  const totalScreens = points.reduce((sum, p) => sum + p.screenViews, 0);
  const totalFeatures = points.reduce((sum, p) => sum + p.featureUses, 0);
  const hitWidth = points.length > 0 ? Math.max(16, plotW / points.length) : plotW;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <LegendItem color="#38bdf8" label="Sessions started" />
          <LegendItem color="#a855f7" label="Sessions active" />
          <LegendItem color="var(--status-success)" label="Screens opened" />
          <LegendItem color="#f59e0b" label="Features used" />
          {showMeaningfulEvents && (
            <LegendItem color="var(--accent-primary)" label="Meaningful events" />
          )}
        </div>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={showMeaningfulEvents}
            onChange={(e) => setShowMeaningfulEvents(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
          />
          <span>Show meaningful events</span>
        </label>
      </div>

      {/* Fully responsive container: scales inside parent width with ZERO horizontal scrolling */}
      <div className="w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-auto max-h-60 select-none overflow-visible"
          role="img"
          aria-label={`Activity trend chart for ${describeAnalyticsRange(range)}`}
        >
          {yTicks.map((tick, idx) => {
            const y = yAt(tick);
            return (
              <g key={`${tick}-${idx}`}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[var(--text-tertiary)] text-[10px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Selected vertical guide */}
          {selectedPoint && (
            <line
              x1={xAt(safeIdx)}
              y1={padTop}
              x2={xAt(safeIdx)}
              y2={padTop + plotH}
              stroke="var(--border-strong)"
              strokeDasharray="2 2"
            />
          )}

          {showMeaningfulEvents && (
            <path
              d={buildPath((p) => p.eventsCount)}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth={1.8}
              strokeDasharray="4 3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <path
            d={buildPath((p) => p.screenViews)}
            fill="none"
            stroke="var(--status-success)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={buildPath((p) => p.featureUses)}
            fill="none"
            stroke="#f59e0b"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={buildPath(sessionsActiveFor)}
            fill="none"
            stroke="#a855f7"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={buildPath((p) => p.sessionsStarted)}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {points.map((point, idx) => {
            const x = xAt(idx);
            const showLabel = idx === 0 || idx === points.length - 1 || idx % labelStep === 0;
            const isSelected = idx === safeIdx;
            const activeCount = sessionsActiveFor(point);
            return (
              <g key={point.timestampIso}>
                <circle
                  cx={x}
                  cy={yAt(point.sessionsStarted)}
                  r={isSelected ? 4.5 : 3}
                  fill="#38bdf8"
                />
                <circle
                  cx={x}
                  cy={yAt(activeCount)}
                  r={isSelected ? 4.5 : 3}
                  fill="#a855f7"
                />
                <circle
                  cx={x}
                  cy={yAt(point.screenViews)}
                  r={isSelected ? 4 : 2.5}
                  fill="var(--status-success)"
                />
                <circle
                  cx={x}
                  cy={yAt(point.featureUses)}
                  r={isSelected ? 4 : 2.5}
                  fill="#f59e0b"
                />
                <rect
                  x={x - hitWidth / 2}
                  y={padTop}
                  width={hitWidth}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => setSelectedIndex(idx)}
                >
                  <title>
                    {`${formatBucketLabel(point.timestampIso, point.bucketLabel, range)}${range === "24h" ? " WAT" : ""}: ${point.sessionsStarted} sessions started, ${activeCount} sessions active, ${point.screenViews} screens opened, ${point.featureUses} features used`}
                  </title>
                </rect>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 8}
                    textAnchor="middle"
                    className={`text-[10px] ${
                      isSelected
                        ? "fill-[var(--text-primary)] font-semibold"
                        : "fill-[var(--text-tertiary)]"
                    }`}
                  >
                    {formatBucketAxisLabel(point.timestampIso, point.bucketLabel, range)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Accessible Bucket Selector & Live Values Readout */}
      {selectedPoint && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              Selected {range === "24h" ? "time bucket (WAT)" : "day"}: {formatBucketLabel(selectedPoint.timestampIso, selectedPoint.bucketLabel, range)}
            </span>
            <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
              <span>Inspect {range === "24h" ? "hour" : "day"}:</span>
              <div className="w-52">
                <LaterboxSelect
                  compact
                  ariaLabel="Inspect chart time bucket"
                  value={String(safeIdx)}
                  options={points.map((pt, idx) => ({
                    value: String(idx),
                    label: `${formatBucketLabel(pt.timestampIso, pt.bucketLabel, range)}${range === "24h" ? " WAT" : ""}`,
                  }))}
                  onChange={(val) => setSelectedIndex(Number(val))}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-lg bg-[var(--surface-primary)] px-3 py-2">
              <p className="text-[11px] text-[var(--text-tertiary)]">Sessions started</p>
              <p className="font-semibold text-[var(--text-primary)]">
                {formatCount(selectedPoint.sessionsStarted)}
              </p>
            </div>
            <div className="rounded-lg bg-[var(--surface-primary)] px-3 py-2">
              <p className="text-[11px] text-[var(--text-tertiary)]">Sessions active</p>
              <p className="font-semibold text-[var(--text-primary)]">
                {formatCount(sessionsActiveFor(selectedPoint))}
              </p>
            </div>
            <div className="rounded-lg bg-[var(--surface-primary)] px-3 py-2">
              <p className="text-[11px] text-[var(--text-tertiary)]">Screens opened</p>
              <p className="font-semibold text-[var(--text-primary)]">
                {formatCount(selectedPoint.screenViews)}
              </p>
            </div>
            <div className="rounded-lg bg-[var(--surface-primary)] px-3 py-2">
              <p className="text-[11px] text-[var(--text-tertiary)]">Features used</p>
              <p className="font-semibold text-[var(--text-primary)]">
                {formatCount(selectedPoint.featureUses)}
              </p>
            </div>
          </div>

          <p className="text-[11px] text-[var(--text-tertiary)]">
            Period summary: {formatCount(totalSessions)} sessions started • peak {formatCount(peakActiveSessions)} active/bucket •{" "}
            {formatCount(totalScreens)} screens opened • {formatCount(totalFeatures)} features used
          </p>
          <p className="text-[11px] text-[var(--text-tertiary)]">
            Sessions started = new app foreground. Sessions active = sessions overlapping this{" "}
            {range === "24h" ? "hour" : "UTC day"}. Screens opened = navigations during those sessions.
          </p>
        </div>
      )}
    </div>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="inline-block h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
      />
      <span>{label}</span>
    </span>
  );
}

function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}
