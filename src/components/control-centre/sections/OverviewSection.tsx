"use client";

import React from "react";
import type {
  AdminOverview,
  AnalyticsInstallsHistory,
  AnalyticsInstallsRange,
  AnalyticsOverview,
  EiAdminOverview,
  EiCatalogStatusResponse,
  PublishedConfigRecord,
  SystemStatusOverview,
} from "@/lib/control-centre/types";
import { normalizeEiV3Stats } from "@/lib/control-centre/ei-metrics";
import type { AdminSectionId } from "@/lib/control-centre/error-normalization";
import { formatLocalDateTime } from "@/lib/control-centre/format-datetime";
import { isNoticeActiveNow } from "@/lib/control-centre/maintenance-state";
import {
  formatRelativeAge,
  formatUptimeSummary,
  getPlatformStatusMeta,
  isTimestampStale,
} from "@/lib/control-centre/system-status";
import {
  LATEST_PUBLISHED_FALLBACK,
  REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE,
} from "@/lib/control-centre/compatibility";
import {
  AlertBanner,
  InfoTooltip,
  SectionCard,
  StatusBadge,
} from "@/components/control-centre/ui/AdminPrimitives";
import { NigeriaActivityMap } from "@/components/control-centre/ui/NigeriaActivityMap";
import { StatusTimelineBar } from "@/components/control-centre/ui/StatusTimelineBar";
import {
  DailyInstallsModal,
  MiniDailyInstallsSparkline,
} from "@/components/control-centre/ui/DailyInstallsChart";

interface OverviewSectionProps {
  overview: AdminOverview;
  published: PublishedConfigRecord;
  analyticsData?: AnalyticsOverview | null;
  analyticsLoading?: boolean;
  analyticsError?: string | null;
  onRefreshAnalytics?: () => void;
  installsData?: AnalyticsInstallsHistory | null;
  installsRange?: AnalyticsInstallsRange;
  installsLoading?: boolean;
  installsError?: string | null;
  onInstallsRangeChange?: (next: AnalyticsInstallsRange) => void;
  onRefreshInstalls?: () => void;
  statusData?: SystemStatusOverview | null;
  statusLoading?: boolean;
  statusError?: string | null;
  onRefreshStatus?: () => void;
  eiData?: EiAdminOverview | null;
  eiCatalogStatus?: EiCatalogStatusResponse | null;
  latestAndroidTag: string;
  latestAndroidVersionCode: number;
  dirty: boolean;
  onOpenSection: (sec: AdminSectionId) => void;
  onOpenPublish: () => void;
}

export function OverviewSection({
  overview,
  published,
  analyticsData,
  analyticsLoading = false,
  analyticsError = null,
  onRefreshAnalytics,
  installsData = null,
  installsRange = "30d",
  installsLoading = false,
  installsError = null,
  onInstallsRangeChange,
  onRefreshInstalls,
  statusData,
  statusLoading = false,
  statusError = null,
  onRefreshStatus,
  eiData,
  eiCatalogStatus = null,
  latestAndroidTag,
  latestAndroidVersionCode,
  dirty,
  onOpenSection,
  onOpenPublish,
}: OverviewSectionProps) {
  const [installsModalOpen, setInstallsModalOpen] = React.useState(false);
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const isClientCompatible =
    latestAndroidVersionCode >= REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE;
  const maintenanceWindowActive = isNoticeActiveNow(overview.maintenance, nowMs);
  const effectiveMaintenanceActive =
    overview.maintenanceActiveNow !== undefined
      ? overview.maintenanceActiveNow
      : overview.maintenance.enabled && maintenanceWindowActive;
  const effectiveMaintenanceMode = effectiveMaintenanceActive
    ? overview.maintenance.mode
    : "none";
  const effectiveNormalStripActive =
    overview.normalStripActiveNow !== undefined
      ? overview.normalStripActiveNow
      : !effectiveMaintenanceActive &&
        overview.maintenance.showBannerInNormalMode &&
        overview.maintenance.message.trim().length > 0 &&
        maintenanceWindowActive;
  const activeAnnouncementsCount =
    overview.activeAnnouncementCount !== undefined
      ? overview.activeAnnouncementCount
      : (published.config.announcements || []).filter(
          (item) => item.enabled && isNoticeActiveNow(item, nowMs)
        ).length;
  const pausedFeatureCount = Math.max(
    0,
    overview.totalFeatureCount - overview.enabledFeatureCount
  );

  const operatingHeadline =
    effectiveMaintenanceActive && effectiveMaintenanceMode === "full"
      ? "Full maintenance mode is active"
      : effectiveMaintenanceActive && effectiveMaintenanceMode === "partial"
      ? "Some online services are paused"
      : pausedFeatureCount > 0
      ? "Operating with paused features"
      : "All app features enabled";

  const operatingTone: "success" | "warning" | "danger" =
    effectiveMaintenanceActive && effectiveMaintenanceMode === "full"
      ? "danger"
      : effectiveMaintenanceActive || pausedFeatureCount > 0
      ? "warning"
      : "success";

  const operatingBadgeLabel =
    effectiveMaintenanceActive && effectiveMaintenanceMode === "full"
      ? "Maintenance Active"
      : effectiveMaintenanceActive
      ? "Partial Maintenance"
      : pausedFeatureCount > 0
      ? "Partial Config"
      : "Features Enabled";

  const minRequiredVersionLabel = describeVersionRequirement(
    overview.versionPolicy.minimumSupportedVersionCode,
    overview.versionPolicy.recommendedTag,
    latestAndroidTag,
    latestAndroidVersionCode
  );
  const intelCfg = published.config.intelligence;
  const eiGatewayPaused =
    overview.intelligenceSummary?.globalPaused ?? Boolean(intelCfg?.globalPaused);
  const eiV3Enabled =
    (overview.intelligenceSummary?.eiV3Enabled ?? intelCfg?.eiV3Enabled !== false) &&
    !eiGatewayPaused;
  const eiV3Norm = normalizeEiV3Stats(eiData?.experienceIntelligenceV3, eiCatalogStatus);
  const v3CatalogCount = eiV3Norm.totalCatalogRecords;
  const v3RegPct = eiData?.experienceIntelligenceV3?.regionalCoverage?.coveragePct;

  const notifPaused =
    overview.notificationsSummary?.globalPaused ??
    Boolean(published.config.notifications?.globalPaused);
  const notifPausedReason =
    overview.notificationsSummary?.pausedReason ||
    published.config.notifications?.pausedReason ||
    "";

  const liveSessions = analyticsData?.kpis?.liveActiveSessions;
  const lifetimeInstalls = analyticsData?.kpis?.lifetimeInstalls;
  const lifetimeInstallsExact = Boolean(analyticsData?.kpis?.lifetimeInstallsExact);
  const knownInstalls45d = analyticsData?.kpis?.knownInstalls;
  const newInstalls24h = analyticsData?.kpis?.newInstalls24h;
  const newInstalls7d = analyticsData?.kpis?.newInstalls7d;
  const dau = analyticsData?.kpis?.dau;
  const errorRatePct =
    analyticsData?.kpis?.totalEvents === 0
      ? null
      : analyticsData?.kpis?.errorRatePercent !== undefined && analyticsData.kpis.errorRatePercent !== null
      ? analyticsData.kpis.errorRatePercent
      : analyticsData?.kpis && analyticsData.kpis.totalEvents > 0 && analyticsData.kpis.totalErrorEvents !== undefined
      ? Math.round((analyticsData.kpis.totalErrorEvents / analyticsData.kpis.totalEvents) * 10000) / 100
      : null;

  const analyticsStale =
    Boolean(analyticsData?.stale) ||
    isTimestampStale(analyticsData?.generatedAt, 12 * 60 * 1000, nowMs);

  const platformMeta = getPlatformStatusMeta(statusData?.overallStatus);
  const statusLastCheckedRel = formatRelativeAge(statusData?.lastCheckedAtIso, nowMs);

  return (
    <div className="space-y-6">
      {overview.draftIsStale && !dirty && (
        <AlertBanner
          tone="info"
          title="Saved server draft is behind the latest published revision"
          message={`Published revision #${overview.publishedRevision} is newer than the last saved server draft (#${overview.draftBaseRevision}). Any new edits you make start cleanly from live revision #${overview.publishedRevision}.`}
        />
      )}

      {/* Top-Level Platform Metrics */}
      <section aria-label="Platform metrics" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Platform Overview
            </h2>
            {analyticsData && (
              <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">
                · Updated {formatRelativeAge(analyticsData.generatedAt, nowMs)}
              </span>
            )}
            {analyticsData && analyticsStale && (
              <StatusBadge tone="warning">Stale</StatusBadge>
            )}
          </div>
          {onRefreshAnalytics && (
            <button
              type="button"
              onClick={onRefreshAnalytics}
              disabled={analyticsLoading}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {analyticsLoading ? "Refreshing…" : "Refresh metrics"}
            </button>
          )}
        </div>

        {analyticsError && !analyticsData && (
          <AlertBanner
            tone="warning"
            title="Platform metrics temporarily unavailable"
            message={analyticsError}
          />
        )}
        {analyticsError && analyticsData && (
          <AlertBanner
            tone="warning"
            title="Metrics refresh failed — showing last received snapshot"
            message={analyticsError}
          />
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Total Installations (Lifetime) */}
          <div
            onClick={() => onOpenSection("analytics")}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSection("analytics");
                }}
                className="text-left text-[11px] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
              >
                Total installations (lifetime)
              </button>
              <InfoTooltip
                label="About total installations"
                text="All-time unique registered Laterbox installations deduplicated by stable installation ID (not active devices). When unavailable, displays 45-day known installs without substituting an all-time estimate."
              />
            </div>
            <div className="mt-1.5 flex items-end justify-between gap-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSection("analytics");
                }}
                className="min-w-0 flex-1 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
              >
                <p className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight font-mono-meta leading-none">
                  {analyticsLoading && !analyticsData
                    ? "…"
                    : lifetimeInstallsExact && lifetimeInstalls !== null && lifetimeInstalls !== undefined
                    ? lifetimeInstalls.toLocaleString("en-US")
                    : "—"}
                </p>
                <p className="mt-1.5 text-[11px] text-[var(--text-secondary)] truncate">
                  {analyticsError && !analyticsData
                    ? "Installation registry unavailable"
                    : !analyticsData
                    ? "Loading installation registry"
                    : lifetimeInstallsExact
                    ? (() => {
                        const parts: string[] = [];
                        if (newInstalls24h !== null && newInstalls24h !== undefined) {
                          parts.push(`+${newInstalls24h.toLocaleString("en-US")} (24h)`);
                        }
                        if (newInstalls7d !== null && newInstalls7d !== undefined) {
                          parts.push(`+${newInstalls7d.toLocaleString("en-US")} (7d)`);
                        }
                        return parts.length > 0 ? parts.join(" · ") : "All-time deduplicated installs";
                      })()
                    : knownInstalls45d !== undefined
                    ? `Lifetime counter unavailable · ${knownInstalls45d.toLocaleString("en-US")} in 45d window`
                    : "Lifetime counter unavailable"}
                </p>
              </button>
              <MiniDailyInstallsSparkline
                points={installsData?.points}
                loading={installsLoading}
                onExpand={() => setInstallsModalOpen(true)}
              />
            </div>
          </div>

          {/* 2. Currently Active Sessions */}
          <div
            onClick={() => onOpenSection("analytics")}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSection("analytics");
                }}
                className="text-left text-[11px] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
              >
                Currently active sessions
              </button>
              <InfoTooltip
                label="About active sessions"
                text={`Foreground sessions with a heartbeat in the last ${analyticsData?.liveWindowMinutes ?? 5} minutes. Auto-refreshes every 11 minutes.`}
              />
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSection("analytics");
              }}
              className="mt-1.5 block w-full text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
            >
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight font-mono-meta">
                  {analyticsLoading && !analyticsData
                    ? "…"
                    : liveSessions !== undefined
                    ? liveSessions.toLocaleString("en-US")
                    : "—"}
                </p>
                {analyticsData && !analyticsStale && !analyticsError && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--status-success)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]" />
                    Live
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {analyticsError && !analyticsData
                  ? "Live session data unavailable"
                  : analyticsData
                  ? `${analyticsData.liveWindowMinutes ?? 5}m window · ${formatLocalDateTime(analyticsData.generatedAt)}`
                  : "Auto-refreshes every 11 min"}
              </p>
            </button>
          </div>

          {/* 3. Active Users (DAU / WAU / MAU) */}
          <div
            onClick={() => onOpenSection("analytics")}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSection("analytics");
                }}
                className="text-left text-[11px] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
              >
                Active users (24h DAU)
              </button>
              <InfoTooltip
                label="About DAU"
                text="Unique pseudonymous app installations with qualifying activity in the last 24 hours."
              />
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSection("analytics");
              }}
              className="mt-1.5 block w-full text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
            >
              <p className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight font-mono-meta">
                {analyticsLoading && !analyticsData
                  ? "…"
                  : dau !== undefined
                  ? dau.toLocaleString("en-US")
                  : "—"}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                WAU {analyticsData?.kpis?.wau?.toLocaleString("en-US") ?? "—"} · MAU{" "}
                {analyticsData?.kpis?.mau?.toLocaleString("en-US") ?? "—"}
              </p>
            </button>
          </div>

          {/* 4. Reliability / Error Rate */}
          <div
            onClick={() => onOpenSection("analytics")}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSection("analytics");
                }}
                className="text-left text-[11px] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
              >
                Error rate ({analyticsData?.range ?? "4d"})
              </button>
              <InfoTooltip
                label="About error rate"
                text="Percentage of meaningful client telemetry events categorized as errors in the active analytics window."
              />
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSection("analytics");
              }}
              className="mt-1.5 block w-full text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
            >
              <p className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight font-mono-meta">
                {analyticsLoading && !analyticsData
                  ? "…"
                  : errorRatePct !== null
                  ? `${errorRatePct.toFixed(1)}%`
                  : "—"}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {analyticsData
                  ? `${(analyticsData.kpis.totalErrorEvents ?? 0).toLocaleString("en-US")} errors across ${(analyticsData.kpis.totalEvents ?? 0).toLocaleString("en-US")} events`
                  : "Client & API error telemetry"}
              </p>
            </button>
          </div>
        </div>
      </section>

      {/* Compact System Status Summary Panel */}
      <SectionCard
        title="System Status"
        description={
          statusData
            ? `${platformMeta.headline} · Last check ${statusLastCheckedRel}`
            : "Real-time health across API, catalogue, search, streaming, Firestore, and AI services."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={platformMeta.tone}>
              {statusLoading && !statusData ? "Checking…" : platformMeta.label}
            </StatusBadge>
            {statusData?.isStale && (
              <StatusBadge tone="warning">Stale check</StatusBadge>
            )}
            <button
              type="button"
              onClick={() => onOpenSection("status")}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              View System Status →
            </button>
          </div>
        }
      >
        {statusError && !statusData ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3 text-xs text-[var(--text-secondary)]">
            <span>{statusError}</span>
            {onRefreshStatus && (
              <button
                type="button"
                onClick={onRefreshStatus}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        ) : !statusData ? (
          <div className="text-xs text-[var(--text-tertiary)] py-2">
            Loading persisted system status history…
          </div>
        ) : (
          <div className="space-y-4">
            {statusData.currentCriticalIncident && (
              <AlertBanner
                tone={statusData.currentCriticalIncident.severity === "outage" ? "danger" : "warning"}
                title={`Active incident: ${statusData.currentCriticalIncident.serviceName}`}
                message={statusData.currentCriticalIncident.summary}
              />
            )}

            {statusError && statusData && (
              <AlertBanner
                tone="warning"
                title="Status refresh failed — showing last received snapshot"
                message={statusError}
              />
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2">
                <span className="text-[11px] text-[var(--text-tertiary)]">Operational</span>
                <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--status-success)]">
                  {statusData.summaryCounts.operational}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2">
                <span className="text-[11px] text-[var(--text-tertiary)]">Degraded</span>
                <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--status-warning)]">
                  {statusData.summaryCounts.degraded}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2">
                <span className="text-[11px] text-[var(--text-tertiary)]">Outage</span>
                <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--status-danger)]">
                  {statusData.summaryCounts.outage}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2">
                <span className="text-[11px] text-[var(--text-tertiary)]">Maintenance</span>
                <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--status-info)]">
                  {statusData.summaryCounts.maintenance}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2">
                <span className="text-[11px] text-[var(--text-tertiary)]">Unverified / Unknown</span>
                <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--text-secondary)]">
                  {statusData.summaryCounts.unknown}
                </p>
              </div>
            </div>

            {statusData.range === "24h" && (
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                  <span>24-hour platform status history</span>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-meta text-[10px]">
                    {statusData.catalogFreshness && (
                      <span>
                        Catalogue:{" "}
                        {statusData.catalogFreshness.lastCompletedAtIso
                          ? `synced ${formatRelativeAge(statusData.catalogFreshness.lastCompletedAtIso, nowMs)}`
                          : "not yet synced"}
                        {statusData.catalogFreshness.totalRecords !== null
                          ? ` (${statusData.catalogFreshness.totalRecords.toLocaleString("en-US")} titles)`
                          : ""}
                      </span>
                    )}
                    <span>
                      {formatUptimeSummary(
                        statusData.platformUptimePercent,
                        statusData.platformCoveragePercent
                      )}
                    </span>
                  </div>
                </div>
                <StatusTimelineBar
                  segments={statusData.platformTimeline}
                  range="24h"
                  compact
                  label="Compact 24-hour platform status timeline"
                />
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* Operational Status Summary — promoted above geographic map for 5-second operational triage */}
      <SectionCard
        title={operatingHeadline}
        description="Live status across app services, active notices, update rules, and cloud intelligence. Click any card to edit."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={operatingTone}>{operatingBadgeLabel}</StatusBadge>
            {dirty ? (
              <StatusBadge tone="warning">Unpublished changes</StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Rev #{overview.publishedRevision} live</StatusBadge>
            )}
          </div>
        }
      >
        <dl className="mb-5 grid gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5 sm:grid-cols-3 text-xs">
          <div className="min-w-0 space-y-0.5">
            <dt className="text-[11px] font-medium text-[var(--text-tertiary)]">
              Last published
            </dt>
            <dd className="font-medium text-[var(--text-primary)] break-words">
              {overview.publishedSummary || "Live configuration active"}
            </dd>
          </div>
          <div className="min-w-0 space-y-0.5">
            <dt className="text-[11px] font-medium text-[var(--text-tertiary)]">
              Published by
            </dt>
            <dd className="font-medium text-[var(--text-primary)] break-words">
              {overview.publishedByEmail || "Administrator"}
            </dd>
          </div>
          <div className="min-w-0 space-y-0.5">
            <dt className="text-[11px] font-medium text-[var(--text-tertiary)]">
              Published on
            </dt>
            <dd className="font-medium text-[var(--text-primary)] break-words">
              {formatLocalDateTime(overview.publishedAt)}
            </dd>
          </div>
        </dl>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard
            label="Online Features"
            value={
              pausedFeatureCount === 0
                ? "All enabled"
                : `${pausedFeatureCount} paused`
            }
            hint={
              pausedFeatureCount === 0
                ? `${overview.enabledFeatureCount} of ${overview.totalFeatureCount} app services running`
                : `${overview.enabledFeatureCount} of ${overview.totalFeatureCount} running (${pausedFeatureCount} paused)`
            }
            badge={
              <StatusBadge tone={pausedFeatureCount === 0 ? "success" : "warning"}>
                {pausedFeatureCount === 0 ? "Normal" : "Paused"}
              </StatusBadge>
            }
            actionHint="Manage features"
            onClick={() => onOpenSection("features")}
          />
          <MetricCard
            label="Notices & Maintenance"
            value={
              effectiveMaintenanceActive
                ? effectiveMaintenanceMode === "full"
                  ? "Full maintenance"
                  : "Partial pause"
                : effectiveNormalStripActive
                ? activeAnnouncementsCount > 0
                  ? `Top strip + ${activeAnnouncementsCount} ${
                      activeAnnouncementsCount === 1 ? "notice" : "notices"
                    }`
                  : "Top strip active"
                : activeAnnouncementsCount > 0
                ? `${activeAnnouncementsCount} active ${
                    activeAnnouncementsCount === 1 ? "notice" : "notices"
                  }`
                : "No notices active"
            }
            hint={
              effectiveMaintenanceActive
                ? overview.maintenance.message.trim() ||
                  "Maintenance strip is displayed across the app"
                : effectiveNormalStripActive
                ? overview.maintenance.message.trim()
                : activeAnnouncementsCount > 0
                ? "Targeted announcements are visible inside Laterbox"
                : "Normal operation with no visible banners"
            }
            badge={
              <StatusBadge
                tone={
                  effectiveMaintenanceActive
                    ? effectiveMaintenanceMode === "full"
                      ? "danger"
                      : "warning"
                    : effectiveNormalStripActive || activeAnnouncementsCount > 0
                    ? "accent"
                    : "success"
                }
              >
                {effectiveMaintenanceActive
                  ? "Maintenance"
                  : effectiveNormalStripActive || activeAnnouncementsCount > 0
                  ? "Notice Live"
                  : "Clear"}
              </StatusBadge>
            }
            actionHint="Edit notices & status"
            onClick={() => onOpenSection("maintenance")}
          />
          <MetricCard
            label="Latest Published App"
            value={`Laterbox ${(latestAndroidTag || LATEST_PUBLISHED_FALLBACK.tagName).replace(/^v/i, "")}`}
            hint={
              isClientCompatible
                ? "Supports all live Control Centre settings"
                : "Older app build; update release recommended"
            }
            badge={
              <StatusBadge tone={isClientCompatible ? "success" : "neutral"}>
                Current release
              </StatusBadge>
            }
            actionHint="View update rules"
            onClick={() => onOpenSection("version")}
          />
          <MetricCard
            label="App Update Policy"
            value={
              overview.versionPolicy.minimumSupportedVersionCode > 0 &&
              (overview.versionPolicy.enforcementMode || (overview.versionPolicy.enforcementEnabled ? "enforce" : "disabled")) !== "disabled"
                ? overview.versionPolicy.minimumSupportedTag || minRequiredVersionLabel
                : "Disabled"
            }
            hint={
              (overview.versionPolicy.enforcementMode || (overview.versionPolicy.enforcementEnabled ? "enforce" : "disabled")) === "enforce"
                ? `Blocking below min (HTTP 426) + required update to ${overview.versionPolicy.recommendedTag || "recommended release"}`
                : overview.versionPolicy.enforcementMode === "monitor"
                ? overview.versionPolicy.recommendLatestRelease
                  ? "Monitoring compatibility; dismissible update prompt follows the latest production release"
                  : overview.versionPolicy.recommendedVersionCode > 0
                  ? `Monitoring compatibility; dismissible Update Available prompt for ${overview.versionPolicy.recommendedTag || "recommended release"}`
                  : "Monitoring older builds without blocking or prompting"
                : "All versions allowed; update prompts off"
            }
            badge={
              <StatusBadge
                tone={
                  (overview.versionPolicy.enforcementMode || (overview.versionPolicy.enforcementEnabled ? "enforce" : "disabled")) === "enforce"
                    ? "danger"
                    : overview.versionPolicy.enforcementMode === "monitor"
                    ? "warning"
                    : "neutral"
                }
              >
                {(overview.versionPolicy.enforcementMode || (overview.versionPolicy.enforcementEnabled ? "enforce" : "disabled")) === "enforce"
                  ? "Enforcing"
                  : overview.versionPolicy.enforcementMode === "monitor"
                  ? "Monitor only"
                  : "Disabled"}
              </StatusBadge>
            }
            actionHint="Configure update rules"
            onClick={() => onOpenSection("version")}
          />
          <MetricCard
            label="Experience Intelligence 3.0"
            value={
              eiGatewayPaused
                ? "Gateway paused"
                : eiV3Enabled
                ? v3CatalogCount > 0
                  ? `${v3CatalogCount.toLocaleString("en-US")} titles`
                  : "EI 3.0 active"
                : "Cloud paused"
            }
            hint={
              v3RegPct !== undefined
                ? `${v3RegPct.toFixed(1)}% regional language/origin coverage · ${eiV3Norm.cachedUsers.toLocaleString("en-US")} cached profiles`
                : eiV3Enabled
                ? "Catalog indexing, regional discovery & personalized cloud composer running"
                : "Falling back to deterministic local intelligence"
            }
            badge={
              <StatusBadge tone={eiV3Enabled ? "success" : "warning"}>
                {eiGatewayPaused ? "Paused" : eiV3Enabled ? "Active" : "Fallback"}
              </StatusBadge>
            }
            actionHint="Manage EI 3.0 & Gateway"
            onClick={() => onOpenSection("intelligence")}
          />
          <MetricCard
            label="Notification Intelligence"
            value={notifPaused ? "Globally paused" : "Active"}
            hint={
              notifPaused
                ? notifPausedReason ||
                  "Proactive nudges paused; user reminders still fire"
                : "Smart timing, relevance filtering & fatigue caps running"
            }
            badge={
              <StatusBadge tone={notifPaused ? "warning" : "success"}>
                {notifPaused ? "Paused" : "Active"}
              </StatusBadge>
            }
            actionHint="Manage notifications"
            onClick={() => onOpenSection("notifications")}
          />
        </div>
      </SectionCard>

      {/* Geographic Activity (Nigeria) */}
      <NigeriaActivityMap
        geoActivity={analyticsData?.geoActivity ?? null}
        liveWindowMinutes={analyticsData?.liveWindowMinutes ?? 5}
        loading={analyticsLoading}
        error={analyticsError}
        collectionEnabled={published.config.analytics?.collectionEnabled ?? analyticsData?.collectionEnabled ?? true}
        pausedReason={published.config.analytics?.pausedReason || analyticsData?.pausedReason || ""}
        onRefresh={onRefreshAnalytics}
      />

      {!isClientCompatible && (
        <AlertBanner
          tone="info"
          title={`Latest public release (${latestAndroidTag}) predates newer remote controls`}
          message="Some remote settings activate automatically once users install the latest compatible Laterbox release. Any changes you publish are saved safely."
          action={
            <button
              type="button"
              onClick={() => onOpenSection("version")}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              Open Update Rules →
            </button>
          }
        />
      )}

      {dirty && (
        <div className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-container)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              You have unpublished changes ready to review
            </p>
            <p className="text-xs text-[var(--text-secondary)] break-words">
              Your edits are only visible in this session until you click Publish Changes.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPublish}
            className="shrink-0 self-start sm:self-center rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-4 py-2 text-xs font-medium text-[var(--accent-on)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2"
          >
            Publish Changes
          </button>
        </div>
      )}

      {/* Recent Activity */}
      <SectionCard
        title="Recent Activity"
        description="Latest published updates, service changes, and restores in plain language."
        actions={
          <button
            type="button"
            onClick={() => onOpenSection("audit")}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <span>View all activity</span>
            <span aria-hidden="true">→</span>
          </button>
        }
      >
        {overview.recentAudit.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No administrative updates have been recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {overview.recentAudit.map((ev) => (
              <div
                key={ev.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <StatusBadge tone={activityTone(ev.action)}>
                    {formatActivityActionLabel(ev.action)}
                  </StatusBadge>
                  {ev.revision != null ? (
                    <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">
                      Rev #{ev.revision}
                    </span>
                  ) : null}
                  <span className="font-medium text-[var(--text-primary)] break-words">
                    {formatActivitySentence(ev.action, ev.summary, ev.diffSummary)}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-tertiary)] sm:text-right break-words">
                  {ev.actorEmail} • {formatLocalDateTime(ev.timestamp)}
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <DailyInstallsModal
        open={installsModalOpen}
        onClose={() => setInstallsModalOpen(false)}
        onOpenAnalytics={() => onOpenSection("analytics")}
        data={installsData}
        range={installsRange}
        loading={installsLoading}
        error={installsError}
        onRangeChange={(next) => onInstallsRangeChange?.(next)}
        onRefresh={onRefreshInstalls}
      />
    </div>
  );
}

function MetricCard({
  label,
  value,
  hint,
  badge,
  actionHint,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  badge: React.ReactNode;
  actionHint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value}. ${actionHint}`}
      className="group min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 text-left hover:border-[var(--accent-primary)]/50 hover:bg-[var(--surface-secondary)] hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 transition-all cursor-pointer flex flex-col justify-between gap-3"
    >
      <div className="flex items-start justify-between gap-2 w-full">
        <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-tertiary)]">
          {label}
        </span>
        {badge}
      </div>
      <div className="min-w-0">
        <p className="text-base font-semibold text-[var(--text-primary)] break-words">
          {value}
        </p>
        <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2 break-words">
          {hint}
        </p>
      </div>
      <div className="flex items-center justify-between border-t border-[var(--border-subtle)]/70 pt-2 text-[11px] font-medium text-[var(--accent-primary)]">
        <span>{actionHint}</span>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
          className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
        >
          <path d="M7 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </button>
  );
}

function describeVersionRequirement(
  minimumSupportedVersionCode: number,
  recommendedTag: string,
  latestAndroidTag: string,
  latestAndroidVersionCode: number
): string {
  if (minimumSupportedVersionCode <= 0) {
    return "No minimum version";
  }
  if (minimumSupportedVersionCode === latestAndroidVersionCode && latestAndroidTag) {
    return `Laterbox ${latestAndroidTag.replace(/^v/i, "")}`;
  }
  if (recommendedTag && minimumSupportedVersionCode > 0) {
    return `Min active · Rec ${recommendedTag.replace(/^v/i, "")}`;
  }
  return "Minimum version active";
}

function activityTone(action: string): "neutral" | "success" | "warning" | "accent" {
  const clean = action.toLowerCase();
  if (clean.includes("publish")) return "success";
  if (clean.includes("rollback")) return "warning";
  return "neutral";
}

function formatActivityActionLabel(action: string): string {
  const clean = action.toLowerCase();
  if (clean === "publish") return "Published";
  if (clean === "rollback") return "Restored";
  if (clean === "draft_updated" || clean === "save_draft") return "Saved";
  return "Updated";
}

function formatActivitySentence(
  action: string,
  summary: string,
  diffSummary: string[]
): string {
  const cleanSummary = (summary || "").trim();
  const isGenericAutoSummary =
    /^publish revision #\d+$/i.test(cleanSummary) ||
    cleanSummary.toLowerCase().includes("diff");
  if (cleanSummary && !isGenericAutoSummary) {
    return cleanSummary;
  }
  if (
    diffSummary.some(
      (d) =>
        d.includes("maintenance.mode") ||
        d.includes("maintenance.enabled") ||
        d.startsWith("maintenance:")
    )
  ) {
    return "Maintenance or service status was updated.";
  }
  if (diffSummary.some((d) => d.includes("announcements"))) {
    return "App announcements were updated.";
  }
  if (diffSummary.some((d) => d.includes("features.") || d.startsWith("feature."))) {
    return "Online app feature availability was updated.";
  }
  if (diffSummary.some((d) => d.includes("versionPolicy"))) {
    return "Application update requirements were changed.";
  }
  const clean = action.toLowerCase();
  if (clean === "rollback") return "Previous live settings were restored.";
  if (clean === "publish") return "Updated settings were published to Laterbox.";
  return cleanSummary || "Configuration was updated.";
}
