"use client";

import React, { useMemo, useState } from "react";
import { formatDateTime } from "@/lib/control-centre/format-datetime";
import {
  DEFAULT_ATTENTION_NOTE,
  MIN_COHORT_SIZE_DEFAULT,
  applyComplementarySuppression,
  formatCountOrNA,
  formatExperimentArmAbandonment,
  formatFallbackSubtext,
  formatLatencyMs,
  formatRateOrNA,
  formatSuppressedCohortCell,
  getExperimentConfidenceBadge,
  humanizeWatchRetentionSlug,
  isCohortCellSuppressed,
} from "@/lib/control-centre/watch-retention";
import type {
  WatchRetentionCohortCell,
  WatchRetentionCohortRow,
  WatchRetentionExperimentItem,
  WatchRetentionOverview,
  WatchRetentionRange,
} from "@/lib/control-centre/types";
import {
  AlertBanner,
  InfoTooltip,
  SectionCard,
  StatusBadge,
  formatDurationHuman,
} from "@/components/control-centre/ui/AdminPrimitives";

interface WatchRetentionSectionProps {
  data: WatchRetentionOverview | null;
  experiments: WatchRetentionExperimentItem[] | null;
  experimentsError: string | null;
  range: WatchRetentionRange;
  loading: boolean;
  error: string | null;
  onRangeChange: (next: WatchRetentionRange) => void;
  onRefresh: () => void;
}

const RANGE_OPTIONS: Array<{ value: WatchRetentionRange; label: string }> = [
  { value: "7d", label: "7d" },
  { value: "14d", label: "14d" },
  { value: "30d", label: "30d" },
  { value: "90d", label: "90d" },
];

function MetricTile({
  label,
  value,
  subtext,
  tooltip,
  badge,
}: {
  label: string;
  value: string;
  subtext?: string;
  tooltip?: string;
  badge?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] text-[var(--text-secondary)] leading-snug">{label}</p>
        {tooltip && <InfoTooltip label={`About ${label}`} text={tooltip} />}
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-2">
        <p className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">{value}</p>
        {badge}
      </div>
      {subtext && <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">{subtext}</p>}
    </div>
  );
}

function CohortCellBadge({
  cell,
  minCohortSize,
}: {
  cell: WatchRetentionCohortCell | null;
  minCohortSize: number;
}) {
  const label = formatSuppressedCohortCell(cell, minCohortSize);
  const suppressed = isCohortCellSuppressed(cell, minCohortSize);
  if (suppressed) {
    return <StatusBadge tone="warning">{label}</StatusBadge>;
  }
  if (label === "N/A" || label === "Immature") {
    return <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">{label}</span>;
  }
  return (
    <span className="inline-flex flex-col">
      <span className="font-mono-meta font-semibold text-[var(--text-primary)]">{label}</span>
      {cell?.count != null && (
        <span className="text-[10px] text-[var(--text-tertiary)]">
          n={cell.count.toLocaleString("en-US")}
        </span>
      )}
    </span>
  );
}

function CohortTable({
  title,
  description,
  rows,
  minCohortSize,
}: {
  title: string;
  description: string;
  rows: WatchRetentionCohortRow[];
  minCohortSize: number;
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-4 space-y-3">
      <div>
        <h3 className="text-xs font-semibold text-[var(--text-primary)]">{title}</h3>
        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{description}</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-[var(--text-tertiary)]">
          No cohort data recorded yet for this window.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                <th className="py-2 pr-3 font-medium">Cohort</th>
                <th className="py-2 pr-3 font-medium">Size</th>
                <th className="py-2 pr-3 font-medium">D1</th>
                <th className="py-2 pr-3 font-medium">D7</th>
                <th className="py-2 pr-3 font-medium">D14</th>
                <th className="py-2 font-medium">D30</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.cohortStartDate} className="border-t border-[var(--border-subtle)]">
                  <td className="py-2.5 pr-3 font-mono-meta text-[var(--text-primary)] whitespace-nowrap">
                    {row.cohortStartDate}
                  </td>
                  <td className="py-2.5 pr-3 font-mono-meta text-[var(--text-secondary)]">
                    {row.suppressed || row.cohortSize == null ? (
                      <StatusBadge tone="warning">Suppressed (&lt;{minCohortSize})</StatusBadge>
                    ) : (
                      row.cohortSize.toLocaleString("en-US")
                    )}
                  </td>
                  <td className="py-2.5 pr-3">
                    <CohortCellBadge cell={row.d1} minCohortSize={minCohortSize} />
                  </td>
                  <td className="py-2.5 pr-3">
                    <CohortCellBadge cell={row.d7} minCohortSize={minCohortSize} />
                  </td>
                  <td className="py-2.5 pr-3">
                    <CohortCellBadge cell={row.d14} minCohortSize={minCohortSize} />
                  </td>
                  <td className="py-2.5">
                    <CohortCellBadge cell={row.d30} minCohortSize={minCohortSize} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function NorthStarTrendSparkline({
  points,
  minCohortSize,
}: {
  points: NonNullable<WatchRetentionOverview["northStar"]>["trend"];
  minCohortSize: number;
}) {
  const valid = points.filter(
    (p) => !p.suppressed && p.returnWatcherRate != null && Number.isFinite(p.returnWatcherRate)
  );
  if (points.length === 0) {
    return (
      <p className="text-xs text-[var(--text-tertiary)]">
        No trend points recorded yet for the North Star metric.
      </p>
    );
  }
  if (valid.length === 0) {
    return (
      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3 py-2 text-xs text-[var(--text-secondary)]">
        All {points.length} trend buckets are suppressed (&lt;{minCohortSize}) to protect privacy.
      </div>
    );
  }

  const maxRate = Math.max(
    0.01,
    ...valid.map((p) => Math.max(0, p.returnWatcherRate ?? 0))
  );

  return (
    <div className="space-y-2">
      <div
        className="flex items-end gap-1.5 h-24 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 px-3 py-2"
        role="img"
        aria-label="Weekly qualified return watcher rate trend"
      >
        {points.map((pt) => {
          const rawRate = pt.returnWatcherRate;
          const normalized =
            rawRate == null || !Number.isFinite(rawRate) || pt.suppressed
              ? null
              : Math.max(0, rawRate);
          const heightPct =
            normalized == null ? 8 : Math.max(8, Math.min(100, Math.round((normalized / maxRate) * 100)));
          return (
            <div
              key={pt.date}
              className="flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-1"
              title={
                pt.suppressed || normalized == null
                  ? `${pt.date}: Suppressed (<${minCohortSize})`
                  : `${pt.date}: ${(normalized * 100).toFixed(1)}% (${formatCountOrNA(pt.weeklyQualifiedReturnWatchers)} / ${formatCountOrNA(pt.eligibleInstallations)})`
              }
            >
              <div
                className={`w-full rounded-t transition-all ${
                  normalized == null
                    ? "bg-[var(--border-strong)]/60 border border-dashed border-[var(--border-strong)]"
                    : "bg-[var(--accent-primary)]/85"
                }`}
                style={{ height: `${heightPct}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] font-mono-meta text-[var(--text-tertiary)]">
        <span>{points[0]?.date}</span>
        <span>Peak {formatRateOrNA(maxRate)}</span>
        <span>{points[points.length - 1]?.date}</span>
      </div>
    </div>
  );
}

export function WatchRetentionSection({
  data,
  experiments,
  experimentsError,
  range,
  loading,
  error,
  onRangeChange,
  onRefresh,
}: WatchRetentionSectionProps) {
  const [entryPointSelection, setEntryPointSelection] = useState<{
    range: WatchRetentionRange;
    entryPoint: string;
  }>({ range, entryPoint: "all" });

  const matchingData = data && data.range === range ? data : null;
  const minCohortSize = matchingData?.dataQuality.minCohortSize ?? MIN_COHORT_SIZE_DEFAULT;
  const effectiveExperiments = experiments ?? matchingData?.experiments?.items ?? [];

  const selectedEntryPoint = useMemo(() => {
    const byEntryPoint = matchingData?.watchFunnel?.byEntryPoint;
    if (!byEntryPoint) {
      return entryPointSelection.range === range ? entryPointSelection.entryPoint : "all";
    }
    if (entryPointSelection.entryPoint === "all") return "all";
    return byEntryPoint.some((ep) => ep.entryPoint === entryPointSelection.entryPoint)
      ? entryPointSelection.entryPoint
      : "all";
  }, [entryPointSelection, matchingData?.watchFunnel?.byEntryPoint, range]);

  const activeFunnelStages = useMemo(() => {
    const funnel = matchingData?.watchFunnel;
    if (!funnel) return [];
    if (selectedEntryPoint === "all") return funnel.stages;
    const match = funnel.byEntryPoint.find((ep) => ep.entryPoint === selectedEntryPoint);
    return match ? match.stages : funnel.stages;
  }, [matchingData?.watchFunnel, selectedEntryPoint]);

  const maxFunnelCount = useMemo(() => {
    const nums = activeFunnelStages
      .map((s) => s.count)
      .filter((n): n is number => n != null && n > 0);
    return nums.length > 0 ? Math.max(...nums) : 0;
  }, [activeFunnelStages]);

  const northStar = matchingData?.northStar ?? null;
  const playback = matchingData?.playbackQuality ?? null;
  const rec = matchingData?.recommendationQuality ?? null;
  const notif = matchingData?.notificationEffectiveness ?? null;
  const wl = matchingData?.watchlistAndFollowing ?? null;
  const dq = matchingData?.dataQuality ?? null;

  return (
    <div className="space-y-6">
      {/* Header Controls & Alerts */}
      {error && (
        <AlertBanner
          tone="danger"
          title="Watch & Retention metrics unavailable"
          message={error}
          action={
            <button
              type="button"
              onClick={onRefresh}
              className="min-h-[34px] rounded-md border border-[var(--border-strong)] bg-[var(--surface-primary)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            >
              Retry
            </button>
          }
        />
      )}

      {dq?.stale && (
        <AlertBanner
          tone="warning"
          title="Snapshot may be stale"
          message={`Showing the latest stored Watch & Retention snapshot${dq.snapshotFreshnessSec != null ? ` (${formatDurationHuman(dq.snapshotFreshnessSec)} old)` : ""}. Trigger a refresh once new telemetry arrives.`}
        />
      )}

      {/* 1. North Star */}
      <SectionCard
        title="Weekly Qualified Return Watchers"
        description={
          matchingData?.generatedAt
            ? `North Star retention metric · Updated ${formatDateTime(matchingData.generatedAt)}`
            : "Installations that completed a qualified watch in the week and returned to watch on a subsequent day."
        }
        tooltip={
          northStar?.qualifiedWatchPolicy ||
          "A qualified watch requires sustained playback beyond the early-exit threshold (not just opening a title card or failing to buffer). Cohorts below the minimum size are suppressed to protect user privacy."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Watch & Retention time window"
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
                    className={`min-h-[36px] sm:min-h-[32px] rounded-md px-3 py-1 text-xs transition-colors cursor-pointer ${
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
              onClick={onRefresh}
              disabled={loading}
              className="min-h-[36px] sm:min-h-[32px] rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        }
      >
        {!matchingData && loading && (
          <p className="text-xs text-[var(--text-secondary)]">Loading Watch &amp; Retention telemetry…</p>
        )}
        {!matchingData && !loading && !error && (
          <p className="text-xs text-[var(--text-secondary)]">
            No Watch &amp; Retention snapshot available yet. Events appear here after clients begin reporting watch-journey and playback telemetry.
          </p>
        )}
        {matchingData && (
          <div className="space-y-4">
            {!northStar ? (
              <p className="text-xs text-[var(--text-tertiary)]">
                North Star data has not been computed yet for this window.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <MetricTile
                    label="Weekly Qualified Return Watchers"
                    value={
                      northStar.suppressed
                        ? `Suppressed (<${northStar.minCohortSize})`
                        : formatCountOrNA(northStar.weeklyQualifiedReturnWatchers)
                    }
                    tooltip="Unique installations with qualified watching across separate days within the active 7-day window."
                  />
                  <MetricTile
                    label="Eligible Installations"
                    value={
                      northStar.suppressed
                        ? `Suppressed (<${northStar.minCohortSize})`
                        : formatCountOrNA(northStar.eligibleInstallations)
                    }
                    tooltip="Installations active or onboarded long enough to qualify for the return-watching window."
                  />
                  <MetricTile
                    label="Return Watcher Rate"
                    value={
                      northStar.suppressed
                        ? `Suppressed (<${northStar.minCohortSize})`
                        : formatRateOrNA(
                            northStar.returnWatcherRate,
                            northStar.eligibleInstallations
                          )
                    }
                    badge={
                      northStar.suppressed ? (
                        <StatusBadge tone="warning">
                          &lt;{northStar.minCohortSize} privacy floor
                        </StatusBadge>
                      ) : null
                    }
                    tooltip="Share of eligible installations that returned for a qualified watch."
                  />
                </div>
                {northStar.qualifiedWatchPolicy && (
                  <p className="text-[11px] text-[var(--text-secondary)] rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 px-3 py-2">
                    <span className="font-semibold text-[var(--text-primary)]">Qualified watch policy:</span>{" "}
                    {northStar.qualifiedWatchPolicy}
                  </p>
                )}
                <NorthStarTrendSparkline points={northStar.trend} minCohortSize={minCohortSize} />
              </>
            )}
          </div>
        )}
      </SectionCard>

      {/* 2. Cohorts */}
      <SectionCard
        title="Retention Cohorts (D1 / D7 / D14 / D30)"
        description="Complementary installation cohorts alongside first qualified-watch cohorts. Cells below the minimum cohort size are suppressed."
        tooltip={`Small cohorts (<${minCohortSize} installations) display 'Suppressed (<${minCohortSize})' instead of a percentage to prevent noise and preserve privacy.`}
      >
        <div className="grid gap-4 xl:grid-cols-2">
          <CohortTable
            title="Installation Cohorts"
            description="Grouped by first-seen date; measures exact-day returning app activity (any active session on D+N, so D7 can exceed D1)."
            rows={matchingData?.cohorts.installationCohorts ?? []}
            minCohortSize={minCohortSize}
          />
          <CohortTable
            title="First Qualified-Watch Cohorts"
            description="Grouped by first qualified watch date; isolates exact-day returning playback retention on D+N."
            rows={matchingData?.cohorts.firstQualifiedWatchCohorts ?? []}
            minCohortSize={minCohortSize}
          />
        </div>
      </SectionCard>

      {/* 3. Watch Journey Funnel */}
      <SectionCard
        title="Watch Journey Funnel"
        description="Impression → Open → Playback Start → First Frame → Meaningful Watch → Qualified Watch → Completion → Return Day (installations)."
        actions={
          matchingData?.watchFunnel && matchingData.watchFunnel.byEntryPoint.length > 0 ? (
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>Entry point</span>
              <select
                value={selectedEntryPoint}
                onChange={(e) =>
                  setEntryPointSelection({ range, entryPoint: e.target.value })
                }
                className="min-h-[34px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
              >
                <option value="all">All entry points</option>
                {matchingData.watchFunnel.byEntryPoint.map((ep) => (
                  <option key={ep.entryPoint} value={ep.entryPoint}>
                    {ep.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null
        }
      >
        {activeFunnelStages.length === 0 ? (
          <p className="text-xs text-[var(--text-tertiary)]">
            No watch funnel events recorded yet for this window.
          </p>
        ) : (
          <div className="space-y-3">
            {activeFunnelStages.map((stage) => {
              const widthPct =
                stage.count != null && maxFunnelCount > 0
                  ? Math.max(3, Math.round((stage.count / maxFunnelCount) * 100))
                  : 0;
              return (
                <div key={stage.id} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-primary)]">{stage.label}</span>
                    <div className="flex flex-wrap items-center gap-2 font-mono-meta text-[11px]">
                      {stage.suppressed ? (
                        <StatusBadge tone="warning">
                          Suppressed (&lt;{minCohortSize})
                        </StatusBadge>
                      ) : (
                        <>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {formatCountOrNA(stage.count)}
                          </span>
                          {stage.id === "returnDay" &&
                          stage.conversionFromPrevious == null &&
                          stage.conversionFromStart == null ? (
                            <span className="text-[var(--text-tertiary)]">
                              unique returning installations
                            </span>
                          ) : (
                            <>
                              <span className="text-[var(--text-tertiary)]">
                                prev {formatRateOrNA(stage.conversionFromPrevious)}
                              </span>
                              <span className="text-[var(--text-secondary)]">
                                overall {formatRateOrNA(stage.conversionFromStart)}
                              </span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                    {!stage.suppressed && widthPct > 0 && (
                      <div
                        className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* 4. Playback Reliability & Speed */}
      <SectionCard
        title="Playback Reliability & Speed"
        description="End-to-end startup latency (p50/p95), playback success, rebuffering, fallbacks, cold vs warm starts, and device/version breakdowns."
      >
        {!playback ? (
          <p className="text-xs text-[var(--text-tertiary)]">
            No playback telemetry recorded yet for this window.
          </p>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricTile
                label="Playback Success Rate"
                value={formatRateOrNA(playback.successRate, playback.totalAttempts)}
                subtext={`Attempts: ${formatCountOrNA(playback.totalAttempts)}`}
              />
              <MetricTile
                label="Stream Resolve (p50 / p95)"
                value={
                  playback.streamResolveMs?.suppressed
                    ? `Suppressed (<${minCohortSize})`
                    : `${formatLatencyMs(playback.streamResolveMs?.p50Ms)} / ${formatLatencyMs(playback.streamResolveMs?.p95Ms)}`
                }
                subtext={
                  playback.streamResolveMs
                    ? `n=${playback.streamResolveMs.sampleCount.toLocaleString("en-US")}`
                    : undefined
                }
              />
              <MetricTile
                label="Player Prepare (p50 / p95)"
                value={
                  playback.playerPrepareMs?.suppressed
                    ? `Suppressed (<${minCohortSize})`
                    : `${formatLatencyMs(playback.playerPrepareMs?.p50Ms)} / ${formatLatencyMs(playback.playerPrepareMs?.p95Ms)}`
                }
                subtext={
                  playback.playerPrepareMs
                    ? `n=${playback.playerPrepareMs.sampleCount.toLocaleString("en-US")}`
                    : undefined
                }
              />
              <MetricTile
                label="First Frame (p50 / p95)"
                value={
                  playback.playerFirstFrameMs?.suppressed
                    ? `Suppressed (<${minCohortSize})`
                    : `${formatLatencyMs(playback.playerFirstFrameMs?.p50Ms)} / ${formatLatencyMs(playback.playerFirstFrameMs?.p95Ms)}`
                }
                subtext={
                  playback.playerFirstFrameMs
                    ? `n=${playback.playerFirstFrameMs.sampleCount.toLocaleString("en-US")}`
                    : undefined
                }
              />
              <MetricTile
                label={
                  playback.rebuffering?.rebufferRate != null
                    ? "Rebuffer Rate"
                    : playback.rebuffering?.rebufferEvents != null
                      ? "Rebuffer Events"
                      : playback.rebuffering?.sessionsWithRebuffer != null
                        ? "Sessions w/ Rebuffer"
                        : "Rebuffer Rate"
                }
                value={
                  playback.rebuffering?.rebufferRate != null
                    ? formatRateOrNA(playback.rebuffering.rebufferRate)
                    : playback.rebuffering?.rebufferEvents != null
                      ? formatCountOrNA(playback.rebuffering.rebufferEvents)
                      : playback.rebuffering?.sessionsWithRebuffer != null
                        ? formatCountOrNA(playback.rebuffering.sessionsWithRebuffer)
                        : "N/A"
                }
                subtext={
                  playback.rebuffering?.avgRebufferDurationMs != null
                    ? `Avg duration ${formatLatencyMs(playback.rebuffering.avgRebufferDurationMs)}`
                    : undefined
                }
              />
              <MetricTile
                label="Early Exit Rate"
                value={formatRateOrNA(playback.earlyExitRate)}
                tooltip="Share of playback starts that exited before meeting the meaningful watch threshold."
              />
              <MetricTile
                label="Fallback Success Rate"
                value={formatRateOrNA(
                  playback.fallbackStats?.successRate,
                  playback.fallbackStats?.attempts
                )}
                subtext={formatFallbackSubtext(playback.fallbackStats)}
              />
              <MetricTile
                label="Failed Resumes"
                value={formatCountOrNA(playback.failedResumes)}
                tooltip="Number of resume attempts on in-progress titles that failed to reach first frame."
              />
            </div>

            {playback.coldVsWarm && (playback.coldVsWarm.cold || playback.coldVsWarm.warm) && (
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    { label: "Cold Start", bucket: playback.coldVsWarm.cold },
                    { label: "Warm Start", bucket: playback.coldVsWarm.warm },
                  ] as const
                ).map(({ label, bucket }) =>
                  bucket ? (
                    <div
                      key={label}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">{label}</span>
                        {bucket.suppressed ? (
                          <StatusBadge tone="warning">
                            Suppressed (&lt;{minCohortSize})
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone="neutral">
                            n={bucket.sampleCount.toLocaleString("en-US")}
                          </StatusBadge>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
                        <div>
                          <span className="block text-[var(--text-tertiary)]">First Frame p50</span>
                          <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                            {bucket.suppressed ? "—" : formatLatencyMs(bucket.playerFirstFrameP50Ms)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[var(--text-tertiary)]">First Frame p95</span>
                          <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                            {bucket.suppressed ? "—" : formatLatencyMs(bucket.playerFirstFrameP95Ms)}
                          </span>
                        </div>
                        {bucket.streamResolveP50Ms != null && (
                          <div>
                            <span className="block text-[var(--text-tertiary)]">Resolve p50</span>
                            <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                              {bucket.suppressed ? "—" : formatLatencyMs(bucket.streamResolveP50Ms)}
                            </span>
                          </div>
                        )}
                        {bucket.successRate != null && (
                          <div>
                            <span className="block text-[var(--text-tertiary)]">Success</span>
                            <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
                              {bucket.suppressed ? "—" : formatRateOrNA(bucket.successRate)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null
                )}
              </div>
            )}

            {playback.failureCategories.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Failure categories
                </h3>
                <div className="flex flex-wrap gap-2">
                  {playback.failureCategories.map((fc) => (
                    <StatusBadge key={fc.category} tone="danger">
                      {fc.label}: {fc.count.toLocaleString("en-US")}
                      {fc.shareRate != null ? ` (${formatRateOrNA(fc.shareRate)})` : ""}
                    </StatusBadge>
                  ))}
                </div>
              </div>
            )}

            {(playback.byApiLevel.length > 0 || playback.byAppVersion.length > 0) && (
              <div className="grid gap-4 lg:grid-cols-2">
                {[
                  { title: "By Android API Level", rows: applyComplementarySuppression(playback.byApiLevel) },
                  { title: "By App Version", rows: applyComplementarySuppression(playback.byAppVersion) },
                ].map(({ title, rows }) => {
                  if (rows.length === 0) return null;
                  const hasComplementarySuppression = rows.some(
                    (r) => !r.suppressed && r.complementarySuppressed
                  );
                  const hasEarlyExit = rows.some(
                    (r) => !r.suppressed && r.earlyExitRate != null
                  );
                  return (
                    <div
                      key={title}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-3.5 overflow-x-auto"
                    >
                      <h3 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                        {title}
                      </h3>
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                            <th className="py-1.5 pr-3 font-medium">Bucket</th>
                            <th className="py-1.5 pr-3 font-medium">Samples</th>
                            <th className="py-1.5 pr-3 font-medium">Success</th>
                            <th className="py-1.5 pr-3 font-medium">FF p50/p95</th>
                            {hasEarlyExit && <th className="py-1.5 font-medium">Early exit</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((r) => (
                            <tr key={r.key} className="border-t border-[var(--border-subtle)]">
                              <td className="py-2 pr-3 font-mono-meta text-[var(--text-primary)]">
                                {r.label}
                              </td>
                              <td className="py-2 pr-3 font-mono-meta text-[var(--text-secondary)]">
                                {r.suppressed ? (
                                  "—"
                                ) : r.complementarySuppressed ? (
                                  <span
                                    className="text-[var(--text-tertiary)]"
                                    title={`Sample count masked to prevent inferring the single suppressed (<${minCohortSize}) bucket from the total.`}
                                  >
                                    Masked
                                  </span>
                                ) : r.sampleCount == null ? (
                                  "—"
                                ) : (
                                  r.sampleCount.toLocaleString("en-US")
                                )}
                              </td>
                              <td className="py-2 pr-3">
                                {r.suppressed ? (
                                  <StatusBadge tone="warning">
                                    Suppressed (&lt;{minCohortSize})
                                  </StatusBadge>
                                ) : (
                                  formatRateOrNA(r.successRate)
                                )}
                              </td>
                              <td className="py-2 pr-3 font-mono-meta">
                                {r.suppressed
                                  ? "—"
                                  : `${formatLatencyMs(r.firstFrameP50Ms)} / ${formatLatencyMs(r.firstFrameP95Ms)}`}
                              </td>
                              {hasEarlyExit && (
                                <td className="py-2 font-mono-meta">
                                  {r.suppressed ? "—" : formatRateOrNA(r.earlyExitRate)}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {hasComplementarySuppression && (
                        <p className="mt-2 text-[10px] leading-relaxed text-[var(--text-tertiary)]">
                          Sample count masked on one unsuppressed bucket to prevent inferring the single suppressed (&lt;{minCohortSize}) bucket from the total.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* 5. Recommendation Quality */}
      <SectionCard
        title="Recommendation Quality"
        description="Impressions through qualified watch, durable reactions (likes/dislikes/dismissals), repeat exposure, and strategy/rail performance."
      >
        {!rec ? (
          <p className="text-xs text-[var(--text-tertiary)]">
            No recommendation quality data recorded yet for this window.
          </p>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
              <MetricTile label="Impressions" value={formatCountOrNA(rec.impressions)} />
              <MetricTile
                label="Opens (CTR)"
                value={formatCountOrNA(rec.opens)}
                subtext={
                  rec.impressions != null && rec.impressions > 0 && rec.opens != null
                    ? `CTR ${formatRateOrNA(rec.opens / rec.impressions)}`
                    : "CTR N/A"
                }
              />
              <MetricTile
                label="Playback Starts"
                value={formatCountOrNA(rec.playbackStarts)}
                subtext={
                  rec.firstFrames != null ? `First frames: ${formatCountOrNA(rec.firstFrames)}` : undefined
                }
              />
              <MetricTile
                label="Qualified Watches"
                value={formatCountOrNA(rec.qualifiedWatches)}
                subtext={
                  rec.meaningfulWatches != null
                    ? `Meaningful: ${formatCountOrNA(rec.meaningfulWatches)}`
                    : undefined
                }
              />
              <MetricTile
                label="Completions"
                value={formatCountOrNA(rec.completions)}
                subtext={`Watchlist adds: ${formatCountOrNA(rec.watchlistAdds)}`}
              />
              <MetricTile label="Likes" value={formatCountOrNA(rec.reactionCounts?.likes ?? rec.likes)} />
              <MetricTile
                label="Dislikes"
                value={formatCountOrNA(rec.reactionCounts?.dislikes ?? rec.dislikes)}
              />
              <MetricTile
                label="Dismissals"
                value={formatCountOrNA(rec.dismissals ?? rec.reactionCounts?.dismissals)}
              />
              {rec.reactionCounts?.hides != null && (
                <MetricTile
                  label="Hides"
                  value={formatCountOrNA(rec.reactionCounts.hides)}
                />
              )}
              <MetricTile
                label="Repeat Exposure Rate"
                value={formatRateOrNA(rec.repeatExposureRate)}
                tooltip="Share of impressions showing titles already surfaced recently to the same installation."
              />
            </div>

            {rec.byStrategy.length > 0 && (() => {
              const showPlays = rec.byStrategy.some((s) => !s.suppressed && s.playbackStarts != null);
              const showQualified = rec.byStrategy.some((s) => !s.suppressed && s.qualifiedWatches != null);
              const showQualifiedRate = rec.byStrategy.some((s) => !s.suppressed && s.qualifiedWatchRate != null);
              const showDismissals = rec.byStrategy.some((s) => !s.suppressed && s.dismissals != null);
              return (
                <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-3.5">
                  <h3 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                    By Strategy
                  </h3>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                        <th className="py-1.5 pr-3 font-medium">Strategy</th>
                        <th className="py-1.5 pr-3 font-medium">Impressions</th>
                        <th className="py-1.5 pr-3 font-medium">Opens</th>
                        {showDismissals && <th className="py-1.5 pr-3 font-medium">Dismissals</th>}
                        {showPlays && <th className="py-1.5 pr-3 font-medium">Plays</th>}
                        {showQualified && <th className="py-1.5 pr-3 font-medium">Qualified</th>}
                        <th className="py-1.5 pr-3 font-medium">CTR</th>
                        {showQualifiedRate && <th className="py-1.5 font-medium">Qualified Rate</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {rec.byStrategy.map((s) => (
                        <tr key={s.strategy} className="border-t border-[var(--border-subtle)]">
                          <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{s.label}</td>
                          <td className="py-2 pr-3 font-mono-meta">
                            {s.suppressed || s.impressions == null ? "—" : s.impressions.toLocaleString("en-US")}
                          </td>
                          <td className="py-2 pr-3 font-mono-meta">
                            {s.suppressed || s.opens == null ? "—" : s.opens.toLocaleString("en-US")}
                          </td>
                          {showDismissals && (
                            <td className="py-2 pr-3 font-mono-meta">
                              {s.suppressed || s.dismissals == null ? "—" : s.dismissals.toLocaleString("en-US")}
                            </td>
                          )}
                          {showPlays && (
                            <td className="py-2 pr-3 font-mono-meta">
                              {s.suppressed || s.playbackStarts == null ? "—" : s.playbackStarts.toLocaleString("en-US")}
                            </td>
                          )}
                          {showQualified && (
                            <td className="py-2 pr-3 font-mono-meta">
                              {s.suppressed || s.qualifiedWatches == null ? "—" : s.qualifiedWatches.toLocaleString("en-US")}
                            </td>
                          )}
                          <td className="py-2 pr-3 font-mono-meta">
                            {s.suppressed ? (
                              <StatusBadge tone="warning">Suppressed (&lt;{minCohortSize})</StatusBadge>
                            ) : (
                              formatRateOrNA(s.ctr)
                            )}
                          </td>
                          {showQualifiedRate && (
                            <td className="py-2 font-mono-meta">
                              {s.suppressed ? "—" : formatRateOrNA(s.qualifiedWatchRate)}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {rec.byRailPosition.length > 0 && (() => {
              const showPlays = rec.byRailPosition.some((rl) => !rl.suppressed && rl.playbackStarts != null);
              const showQualified = rec.byRailPosition.some((rl) => !rl.suppressed && rl.qualifiedWatches != null);
              const showQualifiedRate = rec.byRailPosition.some((rl) => !rl.suppressed && rl.qualifiedWatchRate != null);
              const showDismissals = rec.byRailPosition.some((rl) => !rl.suppressed && rl.dismissals != null);
              return (
                <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-3.5">
                  <h3 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                    By Rail &amp; Position
                  </h3>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                        <th className="py-1.5 pr-3 font-medium">Rail</th>
                        <th className="py-1.5 pr-3 font-medium">Pos</th>
                        <th className="py-1.5 pr-3 font-medium">Impressions</th>
                        <th className="py-1.5 pr-3 font-medium">Opens</th>
                        {showDismissals && <th className="py-1.5 pr-3 font-medium">Dismissals</th>}
                        {showPlays && <th className="py-1.5 pr-3 font-medium">Plays</th>}
                        {showQualified && <th className="py-1.5 pr-3 font-medium">Qualified</th>}
                        <th className="py-1.5 pr-3 font-medium">CTR</th>
                        {showQualifiedRate && <th className="py-1.5 font-medium">Qualified Rate</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {rec.byRailPosition.map((rl) => (
                        <tr
                          key={`${rl.railId}-${rl.position ?? "na"}`}
                          className="border-t border-[var(--border-subtle)]"
                        >
                          <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{rl.label}</td>
                          <td className="py-2 pr-3 font-mono-meta text-[var(--text-secondary)]">
                            {rl.position != null
                              ? typeof rl.position === "number"
                                ? `#${rl.position}`
                                : rl.position
                              : "—"}
                          </td>
                          <td className="py-2 pr-3 font-mono-meta">
                            {rl.suppressed || rl.impressions == null ? "—" : rl.impressions.toLocaleString("en-US")}
                          </td>
                          <td className="py-2 pr-3 font-mono-meta">
                            {rl.suppressed || rl.opens == null ? "—" : rl.opens.toLocaleString("en-US")}
                          </td>
                          {showDismissals && (
                            <td className="py-2 pr-3 font-mono-meta">
                              {rl.suppressed || rl.dismissals == null ? "—" : rl.dismissals.toLocaleString("en-US")}
                            </td>
                          )}
                          {showPlays && (
                            <td className="py-2 pr-3 font-mono-meta">
                              {rl.suppressed || rl.playbackStarts == null ? "—" : rl.playbackStarts.toLocaleString("en-US")}
                            </td>
                          )}
                          {showQualified && (
                            <td className="py-2 pr-3 font-mono-meta">
                              {rl.suppressed || rl.qualifiedWatches == null ? "—" : rl.qualifiedWatches.toLocaleString("en-US")}
                            </td>
                          )}
                          <td className="py-2 pr-3 font-mono-meta">
                            {rl.suppressed ? (
                              <StatusBadge tone="warning">Suppressed (&lt;{minCohortSize})</StatusBadge>
                            ) : (
                              formatRateOrNA(rl.ctr)
                            )}
                          </td>
                          {showQualifiedRate && (
                            <td className="py-2 font-mono-meta">
                              {rl.suppressed ? "—" : formatRateOrNA(rl.qualifiedWatchRate)}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        )}
      </SectionCard>

      {/* 6. Notification Effectiveness */}
      <SectionCard
        title="Notification Effectiveness"
        description="Full lifecycle funnel from candidate evaluation through Posted to OS and attributed watch outcomes."
        tooltip="Counts handoffs to Android NotificationManager as 'Posted to OS' rather than claiming verified user attention."
      >
        {!notif ? (
          <p className="text-xs text-[var(--text-tertiary)]">
            No notification effectiveness telemetry recorded yet for this window.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <MetricTile label="Evaluated" value={formatCountOrNA(notif.evaluated)} />
              <MetricTile label="Eligible" value={formatCountOrNA(notif.eligible)} />
              <MetricTile label="Suppressed" value={formatCountOrNA(notif.suppressed)} />
              <MetricTile label="Deferred" value={formatCountOrNA(notif.deferred)} />
              <MetricTile label="Scheduled" value={formatCountOrNA(notif.scheduled)} />
              <MetricTile
                label="Posted to OS"
                value={formatCountOrNA(notif.postedToOs)}
                tooltip={notif.attentionNote || DEFAULT_ATTENTION_NOTE}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <MetricTile label="Opened" value={formatCountOrNA(notif.opened)} />
              <MetricTile label="Actioned" value={formatCountOrNA(notif.actioned)} />
              <MetricTile label="Dismissed" value={formatCountOrNA(notif.dismissed)} />
              <MetricTile
                label="Attributed Plays"
                value={formatCountOrNA(notif.attributedPlaybackStarts)}
              />
              <MetricTile
                label="Attributed Qualified"
                value={formatCountOrNA(notif.attributedQualifiedWatches)}
              />
              <MetricTile
                label="Return Watching"
                value={formatCountOrNA(notif.returnWatchingAfterNotif)}
                tooltip="Installations returning for a qualified watch after engaging with a notification."
              />
            </div>

            {notif.suppressedByReason.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Suppressed by reason
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {notif.suppressedByReason.map((item) => (
                    <StatusBadge key={item.reason} tone="neutral">
                      {humanizeWatchRetentionSlug(item.reason)}: {item.count.toLocaleString("en-US")}
                    </StatusBadge>
                  ))}
                </div>
              </div>
            )}

            {notif.byCategory.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-3.5">
                <h3 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                  By Category
                </h3>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                      <th className="py-1.5 pr-3 font-medium">Category</th>
                      <th className="py-1.5 pr-3 font-medium">Posted to OS</th>
                      <th className="py-1.5 pr-3 font-medium">Opened</th>
                      <th className="py-1.5 pr-3 font-medium">Actioned</th>
                      <th className="py-1.5 pr-3 font-medium">Dismissed</th>
                      <th className="py-1.5 pr-3 font-medium">Open Rate</th>
                      <th className="py-1.5 font-medium">Attr. Qualified</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notif.byCategory.map((c) => (
                      <tr key={c.category} className="border-t border-[var(--border-subtle)]">
                        <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{c.label}</td>
                        <td className="py-2 pr-3 font-mono-meta">{c.postedToOs.toLocaleString("en-US")}</td>
                        <td className="py-2 pr-3 font-mono-meta">{c.opened.toLocaleString("en-US")}</td>
                        <td className="py-2 pr-3 font-mono-meta">{c.actioned.toLocaleString("en-US")}</td>
                        <td className="py-2 pr-3 font-mono-meta">{c.dismissed.toLocaleString("en-US")}</td>
                        <td className="py-2 pr-3 font-mono-meta">
                          {c.suppressed ? (
                            <StatusBadge tone="warning">Suppressed (&lt;{minCohortSize})</StatusBadge>
                          ) : (
                            formatRateOrNA(c.openRate, c.postedToOs)
                          )}
                        </td>
                        <td className="py-2 font-mono-meta">
                          {formatCountOrNA(c.attributedQualifiedWatches)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {notif.byPolicyVersion.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-3.5">
                <h3 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                  By Policy Version
                </h3>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                      <th className="py-1.5 pr-3 font-medium">Policy Version</th>
                      <th className="py-1.5 pr-3 font-medium">Posted to OS</th>
                      <th className="py-1.5 pr-3 font-medium">Opened</th>
                      <th className="py-1.5 pr-3 font-medium">Dismissed</th>
                      <th className="py-1.5 pr-3 font-medium">Suppressed</th>
                      <th className="py-1.5 font-medium">Attr. Qualified</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notif.byPolicyVersion.map((pv) => (
                      <tr key={pv.policyVersion} className="border-t border-[var(--border-subtle)]">
                        <td className="py-2 pr-3 font-mono-meta text-[var(--text-primary)]">
                          {pv.policyVersion}
                        </td>
                        <td className="py-2 pr-3 font-mono-meta">{pv.postedToOs.toLocaleString("en-US")}</td>
                        <td className="py-2 pr-3 font-mono-meta">{pv.opened.toLocaleString("en-US")}</td>
                        <td className="py-2 pr-3 font-mono-meta">{pv.dismissed.toLocaleString("en-US")}</td>
                        <td className="py-2 pr-3 font-mono-meta">
                          {pv.suppressedCount.toLocaleString("en-US")}
                        </td>
                        <td className="py-2 font-mono-meta">
                          {formatCountOrNA(pv.attributedQualifiedWatches)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              {notif.attentionNote || DEFAULT_ATTENTION_NOTE}
            </p>
          </div>
        )}
      </SectionCard>

      {/* 7. Watchlist & Series Following */}
      <SectionCard
        title="Watchlist & Behaviour-Driven Series Following"
        description="Explicit watchlist actions, inferred vs explicit series follows, unfollows, and Release Radar conversions."
      >
        {!wl ? (
          <p className="text-xs text-[var(--text-tertiary)]">
            No watchlist or series-following telemetry recorded yet for this window.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricTile label="Watchlist Adds" value={formatCountOrNA(wl.adds)} />
            <MetricTile label="Watchlist Removes" value={formatCountOrNA(wl.removes)} />
            <MetricTile
              label="Watchlist → Play"
              value={formatCountOrNA(wl.watchlistToPlay)}
              subtext={`Rate ${formatRateOrNA(wl.watchlistToPlayRate, wl.adds)}`}
            />
            <MetricTile
              label="Inferred Follows"
              value={formatCountOrNA(wl.inferredFollows)}
              tooltip="Series automatically followed from repeat watching behaviour."
            />
            <MetricTile label="Explicit Follows" value={formatCountOrNA(wl.explicitFollows)} />
            <MetricTile label="Unfollows" value={formatCountOrNA(wl.unfollows)} />
            <MetricTile label="Release Radar Opens" value={formatCountOrNA(wl.releaseRadarOpens)} />
            <MetricTile
              label="Release Radar Conversions"
              value={formatCountOrNA(wl.releaseRadarConversions)}
              subtext={`Rate ${formatRateOrNA(wl.releaseRadarConversionRate)}`}
            />
          </div>
        )}
      </SectionCard>

      {/* 8. Experiments & Holdouts */}
      <SectionCard
        title="Experiment Results & Holdout Status"
        description="Primary outcome metrics, guardrails, and sample-size confidence badges. Statistical significance is never claimed on small samples."
      >
        {experimentsError && (
          <AlertBanner tone="warning" title="Experiment metrics unavailable" message={experimentsError} />
        )}
        {effectiveExperiments.length === 0 ? !experimentsError && (
          <p className="text-xs text-[var(--text-tertiary)]">
            No active or historical experiments reported yet.
          </p>
        ) : (
          <div className="space-y-4">
            {effectiveExperiments.map((exp) => {
              const badge = getExperimentConfidenceBadge(
                exp.totalSampleSize,
                exp.minSampleSize,
                exp.status
              );
              const abandonmentGuardrails = exp.guardrails.filter(({ name }) => /abandon/i.test(name));
              const showAbandonment = abandonmentGuardrails.length > 0
                || exp.arms.some((arm) => arm.abandonRate != null);
              const badgeGuardrails = exp.guardrails.filter((guardrail) =>
                !abandonmentGuardrails.includes(guardrail)
                || guardrail.value != null || guardrail.threshold != null || guardrail.status !== "tracked"
              );
              return (
                <div
                  key={exp.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          {exp.name}
                        </h3>
                        <StatusBadge tone={exp.enabled ? "success" : "neutral"}>
                          {exp.enabled ? "Enabled" : "Disabled"}
                        </StatusBadge>
                        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                      </div>
                      <p className="text-[11px] font-mono-meta text-[var(--text-tertiary)]">
                        {exp.id} · policy {exp.policyVersion} · primary: {exp.primaryMetric} · n=
                        {exp.totalSampleSize.toLocaleString("en-US")} / min{" "}
                        {exp.minSampleSize.toLocaleString("en-US")}
                      </p>
                    </div>
                  </div>

                  {badgeGuardrails.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {badgeGuardrails.map((g) => (
                        <StatusBadge
                          key={g.name}
                          tone={
                            g.status === "healthy"
                              ? "success"
                              : g.status === "breached"
                              ? "danger"
                              : g.status === "warning"
                              ? "warning"
                              : "neutral"
                          }
                        >
                          {g.name}: {g.value != null ? formatRateOrNA(g.value) : "N/A"}
                          {g.threshold != null ? ` (limit ${formatRateOrNA(g.threshold)})` : ""}
                        </StatusBadge>
                      ))}
                    </div>
                  )}

                  {exp.arms.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                            <th className="py-1.5 pr-3 font-medium">Arm</th>
                            <th className="py-1.5 pr-3 font-medium">Sample (n)</th>
                            <th className="py-1.5 pr-3 font-medium">Primary Rate</th>
                            {showAbandonment && <th className="py-1.5 pr-3 font-medium">Abandonment Rate</th>}
                            <th className="py-1.5 font-medium">Delta vs Holdout</th>
                          </tr>
                        </thead>
                        <tbody>
                          {exp.arms.map((arm) => (
                            <tr key={arm.arm} className="border-t border-[var(--border-subtle)]">
                              <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">
                                <span className="inline-flex items-center gap-1.5">
                                  <span>{arm.label}</span>
                                  {arm.isHoldout && <StatusBadge tone="info">Holdout</StatusBadge>}
                                </span>
                              </td>
                              <td className="py-2 pr-3 font-mono-meta">
                                {arm.suppressed || arm.sampleSize == null ? (
                                  <StatusBadge tone="warning">
                                    Suppressed (&lt;{arm.minCohortSize ?? minCohortSize})
                                  </StatusBadge>
                                ) : (
                                  arm.sampleSize.toLocaleString("en-US")
                                )}
                              </td>
                              <td className="py-2 pr-3 font-mono-meta">
                                {arm.suppressed ? (
                                  <StatusBadge tone="warning">
                                    Suppressed (&lt;{arm.minCohortSize ?? minCohortSize})
                                  </StatusBadge>
                                ) : (
                                  formatRateOrNA(arm.primaryRate)
                                )}
                              </td>
                              {showAbandonment && (
                                <td className="py-2 pr-3 font-mono-meta">
                                  {formatExperimentArmAbandonment(arm)}
                                </td>
                              )}
                              <td className="py-2 font-mono-meta">
                                {arm.isHoldout
                                  ? "Baseline"
                                  : arm.suppressed || badge.label === "Insufficient sample"
                                  ? "Insufficient sample"
                                  : arm.deltaVsHoldout != null
                                  ? `${arm.deltaVsHoldout >= 0 ? "+" : ""}${(arm.deltaVsHoldout * 100).toFixed(1)} pp`
                                  : "N/A"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* 9. Data-Quality & Privacy Diagnostics */}
      <SectionCard
        title="Data-Quality & Privacy Diagnostics"
        description="Storage backend, TTL pruning health, cohort privacy threshold, and snapshot freshness."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricTile
              label="Storage Backend"
              value={dq?.storageBackendLabel || "Unknown"}
            />
            <MetricTile
              label="TTL Policy"
              value={
                dq?.ttlPolicyConfirmed === true
                  ? "Confirmed"
                  : dq?.ttlPolicyConfirmed === false
                  ? "Unconfirmed"
                  : "N/A"
              }
              subtext={
                dq?.lastPrunedAtMs != null
                  ? `Pruned ${formatDateTime(new Date(dq.lastPrunedAtMs).toISOString())}`
                  : "Last prune: N/A"
              }
            />
            <MetricTile
              label="Minimum Cohort Size"
              value={`n ≥ ${minCohortSize}`}
              tooltip="Cells with fewer than this many installations are suppressed to prevent re-identification and noisy percentages."
            />
            <MetricTile
              label="Snapshot Freshness"
              value={
                dq?.snapshotFreshnessSec != null
                  ? formatDurationHuman(dq.snapshotFreshnessSec)
                  : "N/A"
              }
              badge={
                dq?.stale ? (
                  <StatusBadge tone="warning">Stale</StatusBadge>
                ) : dq?.snapshotFreshnessSec != null ? (
                  <StatusBadge tone="success">Fresh</StatusBadge>
                ) : null
              }
            />
          </div>

          {dq && dq.notes.length > 0 && (
            <ul className="space-y-1 text-xs text-[var(--text-secondary)] list-disc pl-5">
              {dq.notes.map((note, idx) => (
                <li key={`${idx}-${note.slice(0, 24)}`}>{note}</li>
              ))}
            </ul>
          )}

          <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Privacy boundary: Watch &amp; Retention aggregates contain no watch history titles, no raw search queries, no user emails, and no per-user exports. Any cohort cell below{" "}
            <span className="font-mono-meta font-semibold text-[var(--text-primary)]">
              n = {minCohortSize}
            </span>{" "}
            is suppressed server-side and in the UI.
          </p>
        </div>
      </SectionCard>
    </div>
  );
}
