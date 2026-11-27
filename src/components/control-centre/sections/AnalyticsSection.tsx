"use client";

import React from "react";
import type {
  AnalyticsOverview,
  AnalyticsRange,
  AnalyticsRankedItem,
  AnalyticsTrendPoint,
  ConfigPayload,
} from "@/lib/control-centre/types";
import { formatDateTime, formatTime } from "@/lib/control-centre/format-datetime";

function formatLagosBucketLabel(timestampIso: string | undefined, fallback: string, range: AnalyticsRange): string {
  if (!timestampIso) return fallback;
  const formatted = range === "24h" ? formatTime(timestampIso) : formatDateTime(timestampIso);
  return formatted === "—" ? fallback : formatted;
}
import { resolveAnalyticsControlPresentation } from "@/lib/control-centre/analytics-status";
import {
  AlertBanner,
  FormField,
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface AnalyticsSectionProps {
  data: AnalyticsOverview | null;
  range: AnalyticsRange;
  loading: boolean;
  error: string | null;
  onRangeChange: (nextRange: AnalyticsRange) => void;
  onRefresh: () => void;
  draftConfig?: ConfigPayload | null;
  publishedConfig?: ConfigPayload | null;
  onChange?: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

const RANGE_OPTIONS: Array<{ value: AnalyticsRange; label: string; longLabel: string }> = [
  { value: "4d", label: "4 Days", longLabel: "Last 4 days" },
  { value: "24h", label: "24 Hours", longLabel: "Last 24 hours" },
  { value: "7d", label: "7 Days", longLabel: "Last 7 days" },
  { value: "30d", label: "30 Days", longLabel: "Last 30 days" },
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
  draftConfig,
  publishedConfig,
  onChange,
}: AnalyticsSectionProps) {
  const kpis = data?.kpis;
  const trend = data?.trend ?? [];
  const topFeatures = data?.topFeatures ?? [];
  const topScreens = data?.topScreens ?? [];
  const errorBreakdown = data?.errorBreakdown ?? [];
  const performanceSummary = data?.performanceSummary ?? [];
  const versions = data?.versionDistribution ?? [];
  const missingVersionCount = data?.missingVersionInstallCount ?? 0;
  const periodLabel = describeAnalyticsRange(range);

  const publishedCollectionEnabled =
    publishedConfig?.analytics?.collectionEnabled ?? data?.collectionEnabled ?? true;
  const publishedPausedReason =
    publishedConfig?.analytics?.pausedReason ?? data?.pausedReason ?? "";
  const draftCollectionEnabled =
    draftConfig?.analytics?.collectionEnabled ?? publishedCollectionEnabled;
  const draftPausedReason = draftConfig?.analytics?.pausedReason ?? publishedPausedReason;

  const controlPresentation = resolveAnalyticsControlPresentation({
    publishedCollectionEnabled,
    draftCollectionEnabled,
    publishedPausedReason,
    draftPausedReason,
  });

  return (
    <div className="space-y-6 min-w-0">
      {/* Administrative Emergency Control for Built-in Product Analytics */}
      {draftConfig && onChange && (
        <SectionCard
          title="Administrative Emergency Control"
          description="Built-in, default-enabled product and reliability analytics across Laterbox Android installations. Pause only during incidents or maintenance."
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
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Built-in product &amp; reliability analytics collection
                </p>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  When paused live, the backend rejects new event writes cleanly without interrupting app features. Changes apply only after you Publish Changes.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draftCollectionEnabled}
                onClick={() => {
                  const nextEnabled = !draftCollectionEnabled;
                  onChange((prev) => ({
                    ...prev,
                    analytics: {
                      collectionEnabled: nextEnabled,
                      pausedReason: nextEnabled ? "" : prev.analytics?.pausedReason ?? "",
                    },
                  }));
                }}
                className={`shrink-0 self-start sm:self-center rounded-lg border px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  draftCollectionEnabled
                    ? "border-[var(--status-success)]/40 bg-[var(--status-success-bg)] text-[var(--status-success)] hover:opacity-90"
                    : "border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] text-[var(--status-warning)] hover:opacity-90"
                }`}
              >
                {controlPresentation.actionButtonLabel}
              </button>
            </div>

            {controlPresentation.pendingExplanation && (
              <AlertBanner
                tone="info"
                title="Unpublished local draft change"
                message={controlPresentation.pendingExplanation}
              />
            )}

            {!draftCollectionEnabled && (
              <FormField
                label="Operational pause reason (optional)"
                htmlFor="field-analytics.pausedReason"
                helperText="Recorded in Control Centre audit history (plain text, up to 240 characters)."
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
                  className={inputClassName(false)}
                />
              </FormField>
            )}
          </div>
        </SectionCard>
      )}

      <SectionCard
        title="App Activity & Usage"
        description={
          data
            ? `${periodLabel} • Refreshes every 45 seconds • Updated ${formatDateTime(data.generatedAt)} WAT`
            : "Built-in, default-enabled pseudonymous usage and reliability summary from Laterbox installations."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <StatusBadge tone="accent">
              {data?.liveWindowMinutes ?? 5}-min live window
            </StatusBadge>
            <div
              role="group"
              aria-label="Analytics reporting period"
              className="flex flex-wrap rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5 max-w-full"
            >
              {RANGE_OPTIONS.map((opt) => {
                const active = range === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onRangeChange(opt.value)}
                    className={`min-h-[44px] sm:min-h-0 rounded-md px-3 py-2 sm:py-1 text-xs transition-colors cursor-pointer ${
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
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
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

        {!data && loading ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-10 text-center text-xs text-[var(--text-secondary)]">
            Loading app activity…
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {/* A. Currently active */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Live sessions (estimate)
                </span>
                <StatusBadge tone="success">Live</StatusBadge>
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
                    Active installations
                  </p>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
                Sessions with a heartbeat in the last {data?.liveWindowMinutes ?? 5} minutes. Offline replays are excluded.
              </p>
            </div>

            {/* B. Known & Active Installations */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Installations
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
                        Known ({data?.retentionDays ?? 45}d)
                      </p>
                    </div>
                  )}
                </div>
                {kpis?.dau !== undefined && kpis?.wau !== undefined && kpis?.mau !== undefined && (
                  <ul className="mt-2 space-y-0.5 text-[11px] text-[var(--text-secondary)]">
                    <li>24h active (DAU): {formatCount(kpis.dau)}</li>
                    <li>7d active (WAU): {formatCount(kpis.wau)}</li>
                    <li>30d active (MAU): {formatCount(kpis.mau)}</li>
                  </ul>
                )}
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
                Counts distinct pseudonymous app installations within the retained window, not verified individuals.
              </p>
            </div>

            {/* C. Meaningful Activity */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Activity
                </span>
                <StatusBadge tone="neutral">{periodLabel}</StatusBadge>
              </div>
              <div className="space-y-2">
                <ActivityRow
                  label="App sessions started"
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
              <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
                Intentional app usage in {periodLabel.toLowerCase()}, separate from background keep-alive heartbeats.
              </p>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title={`Activity Trend (${periodLabel} • WAT)`}
        description="Sessions started = new app foreground. Sessions active = sessions overlapping this hour. Screens opened = navigations during those sessions."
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
          title="App Performance Timings"
          description={`Latency samples reported in ${periodLabel.toLowerCase()} (average and approximate histogram 95th percentile).`}
        >
          {performanceSummary.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              No performance timing samples recorded in this period yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {performanceSummary.map((metric) => (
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
                      Avg <strong className="text-[var(--text-primary)]">{formatCount(metric.avgMs)}ms</strong>
                    </span>
                    <span
                      className="text-[var(--text-secondary)]"
                      title={
                        metric.p95IsApproximate
                          ? "Estimated upper bound from bounded latency histogram buckets"
                          : undefined
                      }
                    >
                      p95{" "}
                      <strong className="text-[var(--text-primary)]">
                        {metric.p95Ms !== null && metric.p95Ms !== undefined
                          ? `${metric.p95IsApproximate ? "~" : ""}${formatCount(metric.p95Ms)}ms`
                          : "—"}
                      </strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="App Version Distribution"
        description={`Latest version reported by each active pseudonymous installation seen during ${periodLabel.toLowerCase()}.`}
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
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Advanced Analytics & Diagnostics"
        description="Background telemetry counts, privacy boundaries, and storage retention status."
      >
        <details className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-4 text-xs">
          <summary className="cursor-pointer select-none font-medium text-[var(--text-primary)]">
            View raw telemetry volume &amp; retention verification details
          </summary>
          <div className="mt-4 space-y-4">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[var(--text-primary)]">
                  Raw telemetry signals ingested ({periodLabel.toLowerCase()})
                </span>
                <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                  {formatCount(kpis?.totalEvents ?? 0)}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Includes background heartbeats, session endings, and version check-in packets alongside
                screens opened and features used. This count is kept here for diagnostics rather than
                as a headline activity figure.
              </p>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[var(--text-primary)]">
                  Automatic expiration status
                </span>
                <StatusBadge tone={data?.ttlPolicyConfirmed ? "success" : "warning"}>
                  {data?.ttlPolicyConfirmed ? "Confirmed active" : "Unconfirmed in Firebase"}
                </StatusBadge>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {data?.ttlPolicyNote ||
                  `Records include ${data?.retentionDays ?? 45}-day expiration timestamps and records older than ${data?.retentionDays ?? 45} days are excluded when reading or ingesting analytics. Automatic Firestore deletion cannot be confirmed until billing and Firestore TTL policies are enabled in the Firebase project.`}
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
  const [selectedIndex, setSelectedIndex] = React.useState<number>(Math.max(0, points.length - 1));
  const [showRawSignals, setShowRawSignals] = React.useState(false);

  const safeIdx = Math.min(Math.max(0, selectedIndex), Math.max(0, points.length - 1));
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
      showRawSignals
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
          {showRawSignals && (
            <LegendItem color="var(--accent-primary)" label="All telemetry signals" />
          )}
        </div>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={showRawSignals}
            onChange={(e) => setShowRawSignals(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
          />
          <span>Show raw signals</span>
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

          {showRawSignals && (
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
                    {`${formatLagosBucketLabel(point.timestampIso, point.bucketLabel, range)} WAT: ${point.sessionsStarted} sessions started, ${activeCount} sessions active, ${point.screenViews} screens opened, ${point.featureUses} features used`}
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
                    {formatLagosBucketLabel(point.timestampIso, point.bucketLabel, range)}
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
              Selected time bucket (WAT): {formatLagosBucketLabel(selectedPoint.timestampIso, selectedPoint.bucketLabel, range)}
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <span>Inspect WAT bucket:</span>
              <select
                aria-label="Inspect chart time bucket (WAT)"
                value={safeIdx}
                onChange={(e) => setSelectedIndex(Number(e.target.value))}
                className="min-h-[44px] sm:min-h-0 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-2 sm:py-0.5 text-xs text-[var(--text-primary)]"
              >
                {points.map((pt, idx) => (
                  <option key={pt.timestampIso} value={idx}>
                    {formatLagosBucketLabel(pt.timestampIso, pt.bucketLabel, range)} WAT
                  </option>
                ))}
              </select>
            </label>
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
            Sessions started = new app foreground. Sessions active = sessions overlapping this hour. Screens opened = navigations during those sessions.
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
