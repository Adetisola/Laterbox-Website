"use client";

import React, { useState } from "react";
import type {
  ConfigPayload,
  EiAdminOverview,
  EiCatalogStatusResponse,
  IntelligenceGatewayControlConfig,
} from "@/lib/control-centre/types";
import {
  AlertBanner,
  FormField,
  InfoTooltip,
  SectionCard,
  StatusBadge,
  ToggleSwitch,
  formatDurationHuman,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";
import { LaterboxSelect } from "@/components/control-centre/ui/LaterboxPickers";
import {
  formatGatewayPercent,
  formatStorageBackendLabel,
  normalizeEiV3Stats,
} from "@/lib/control-centre/ei-metrics";

const EI_FAILURE_THRESHOLD_OPTIONS = [2, 3, 4, 5, 6, 8, 10, 15, 20].map((n) => ({
  value: String(n),
  label: `${n} consecutive failures${n === 4 ? " (Default)" : ""}`,
}));

const EI_COOLDOWN_SEC_OPTIONS = [5, 10, 15, 20, 30, 45, 60, 120, 180, 300, 600].map((s) => ({
  value: String(s),
  label: s >= 60 ? `${s / 60} ${s === 60 ? "minute" : "minutes"} (${s}s)` : `${s} seconds`,
}));

const EI_QUOTA_COOLDOWN_OPTIONS = [5, 10, 15, 20, 30, 45, 60, 120, 180, 300].map((s) => ({
  value: String(s),
  label: s >= 60 ? `${s / 60} ${s === 60 ? "minute" : "minutes"} (${s}s)` : `${s} seconds`,
}));

const EI_TTL_SEC_OPTIONS = [
  { value: "60", label: "1 minute (60s)" },
  { value: "300", label: "5 minutes (300s)" },
  { value: "900", label: "15 minutes (900s)" },
  { value: "1800", label: "30 minutes (Default)" },
  { value: "3600", label: "1 hour (3600s)" },
  { value: "7200", label: "2 hours (7200s)" },
  { value: "21600", label: "6 hours (21600s)" },
  { value: "86400", label: "24 hours (86400s)" },
];

interface ExperienceIntelligenceSectionProps {
  data: EiAdminOverview | null;
  catalogStatus?: EiCatalogStatusResponse | null;
  loading: boolean;
  error: string | null;
  catalogSyncing?: boolean;
  catalogActionMessage?: string | null;
  onRefresh: () => void;
  onTriggerCatalogSync?: () => void;
  onMigrateCatalog?: () => void;
  draftConfig: ConfigPayload | null;
  publishedConfig: ConfigPayload | null;
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

const DEFAULT_INTELLIGENCE_CONFIG: IntelligenceGatewayControlConfig = {
  globalPaused: false,
  pausedReason: "",
  disabledModels: [],
  dailyTokenBudget: 2_000_000,
  monthlyCostBudgetUsd: 50.0,
  maxRetriesPerModel: 1,
  circuitFailureThreshold: 4,
  circuitCooldownSec: 45.0,
  projectQuotaCooldownSec: 20.0,
  taskRoutes: {},
  decision1FitConfidenceMin: 0.55,
  decision1ClassificationConfidenceMin: 0.6,
  eiV3Enabled: true,
  userUnderstandingRefreshIntervalSec: 1800,
  userUnderstandingMinSignalsForRefresh: 3,
  homepageCompositionTtlSec: 1800,
  homepageCompositionStaleMaxSec: 86400,
  catalogIndexingEnabled: true,
  semanticRetrievalEnabled: true,
  embeddingDimensionality: 256,
  maxComposeRefreshesPerUserPerHour: 12,
  catalogSweepPagesPerInvocation: 15,
  catalogRefreshIntervalSec: 3600,
  metadataFreshnessTtlSec: 86400,
  hydrationMaxItemsPerInvocation: 15,
  geminiCatalogEnrichmentEnabled: true,
  catalogEnrichmentMaxPerInvocation: 3,
  catalogEnrichmentMinPopularity: 5.5,
  catalogWebSearchGroundingEnabled: false,
  embeddingMaxPerInvocation: 30,
  streamVerificationEnabled: true,
  streamVerificationCronBudget: 8,
  allowUnknownStreamStatusInRecommendations: true,
};

function resolveIntelConfig(config?: ConfigPayload | null): IntelligenceGatewayControlConfig {
  return {
    ...DEFAULT_INTELLIGENCE_CONFIG,
    ...(config?.intelligence ?? {}),
    disabledModels: [...(config?.intelligence?.disabledModels ?? [])],
    taskRoutes: { ...(config?.intelligence?.taskRoutes ?? {}) },
  };
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-US").format(Math.max(0, Math.round(n)));
}

function formatUsd(n: number): string {
  return `$${Math.max(0, n).toFixed(4).replace(/00$/, "")}`;
}

export function ExperienceIntelligenceSection({
  data,
  catalogStatus,
  loading,
  error,
  catalogSyncing = false,
  catalogActionMessage = null,
  onRefresh,
  onTriggerCatalogSync,
  onMigrateCatalog,
  draftConfig,
  publishedConfig,
  fieldErrors,
  onChange,
}: ExperienceIntelligenceSectionProps) {
  const draftIntel = resolveIntelConfig(draftConfig);
  const publishedIntel = resolveIntelConfig(publishedConfig);

  const updateIntel = (
    mutator: (current: IntelligenceGatewayControlConfig) => IntelligenceGatewayControlConfig
  ) => {
    onChange((prev) => ({
      ...prev,
      intelligence: mutator(resolveIntelConfig(prev)),
    }));
  };

  const pauseToggleDirty =
    Boolean(draftIntel.globalPaused) !== Boolean(publishedIntel.globalPaused);
  const pauseReasonDirty =
    draftIntel.pausedReason !== publishedIntel.pausedReason;

  const gateway = data?.gateway;
  const eiStats = data?.experienceIntelligence;
  const eiV3Stats = data?.experienceIntelligenceV3;
  const eiV3Norm = normalizeEiV3Stats(eiV3Stats, catalogStatus);
  const livePaused = gateway?.globalPaused ?? Boolean(publishedIntel.globalPaused);
  const liveMonthlyBudget = gateway?.monthlyCostBudgetUsd ?? publishedIntel.monthlyCostBudgetUsd;
  const liveDisabledSet = new Set(gateway?.disabledModels ?? publishedIntel.disabledModels);
  const openCircuitEntries = Object.entries(gateway?.openCircuits ?? {});
  const errorEntries = Object.entries(gateway?.errorCounts ?? {});
  const taskRouteEntries = Object.entries(gateway?.taskRoutes ?? draftIntel.taskRoutes ?? {});
  const disabledSet = new Set(draftIntel.disabledModels);

  const knownModelNames = Array.from(
    new Set([
      ...Object.keys(gateway?.models ?? {}),
      ...Object.values(gateway?.taskRoutes ?? {}).flatMap((r) => [
        r.primaryModel,
        ...(r.fallbackModels ?? []),
      ]),
      ...draftIntel.disabledModels,
    ])
  ).filter(Boolean);

  const [tabSelection, setTabSelection] = useState<{
    tab: "operations" | "pipeline" | "routing";
    errorSig: string;
  }>({ tab: "operations", errorSig: "" });

  const errorKeys = Object.keys(fieldErrors);
  const errorSig = errorKeys.join("|");
  const operationsErrorCount = errorKeys.filter(
    (k) => k === "intelligence.pausedReason" || k === "intelligence.globalPaused"
  ).length;
  const pipelineErrorCount = errorKeys.filter(
    (k) =>
      k.startsWith("intelligence.homepageComposition") ||
      k.startsWith("intelligence.userUnderstanding") ||
      k.startsWith("intelligence.catalog") ||
      k.startsWith("intelligence.streamVerification") ||
      k.startsWith("intelligence.eiV3") ||
      k.startsWith("intelligence.semanticRetrieval") ||
      k.startsWith("intelligence.geminiCatalogEnrichment") ||
      k.startsWith("intelligence.allowUnknownStreamStatus") ||
      k.startsWith("intelligence.embedding") ||
      k.startsWith("intelligence.maxComposeRefreshes") ||
      k.startsWith("intelligence.metadataFreshness") ||
      k.startsWith("intelligence.hydration")
  ).length;
  const routingErrorCount = errorKeys.filter(
    (k) =>
      k.startsWith("intelligence.dailyToken") ||
      k.startsWith("intelligence.monthlyCost") ||
      k.startsWith("intelligence.maxRetries") ||
      k.startsWith("intelligence.circuit") ||
      k.startsWith("intelligence.projectQuota") ||
      k.startsWith("intelligence.decision1") ||
      k.startsWith("intelligence.disabledModels") ||
      k.startsWith("intelligence.taskRoutes")
  ).length;

  const advancedRoutingHasError = Boolean(
    fieldErrors["intelligence.maxRetriesPerModel"] ||
      fieldErrors["intelligence.circuitFailureThreshold"] ||
      fieldErrors["intelligence.circuitCooldownSec"] ||
      fieldErrors["intelligence.projectQuotaCooldownSec"] ||
      fieldErrors["intelligence.decision1FitConfidenceMin"] ||
      fieldErrors["intelligence.decision1ClassificationConfidenceMin"]
  );

  const activeTab: "operations" | "pipeline" | "routing" =
    tabSelection.errorSig === errorSig
      ? tabSelection.tab
      : operationsErrorCount > 0
      ? "operations"
      : pipelineErrorCount > 0
      ? "pipeline"
      : routingErrorCount > 0
      ? "routing"
      : tabSelection.tab;

  const setActiveTab = (tab: "operations" | "pipeline" | "routing") => {
    setTabSelection({ tab, errorSig });
  };

  return (
    <div className="space-y-6">
      {/* Operational Sub-Navigation (Progressive Disclosure) */}
      <div
        role="tablist"
        aria-label="Experience Intelligence sections"
        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-1"
      >
        {(
          [
            { id: "operations", label: "Health & Kill Switch", errors: operationsErrorCount },
            { id: "pipeline", label: "Catalog & Pipeline", errors: pipelineErrorCount },
            { id: "routing", label: "Models & Budgets", errors: routingErrorCount },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                selected
                  ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span>{tab.label}</span>
              {tab.errors > 0 && (
                <span
                  className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-danger)] px-1 text-[10px] font-semibold text-white"
                  aria-label={`${tab.errors} validation error${tab.errors === 1 ? "" : "s"}`}
                >
                  {tab.errors}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. Kill Switch & Operational Policy */}
      {activeTab === "operations" && (
      <SectionCard
        title="EI 3.0 & Model Gateway Kill Switch"
        description="Control server-side AI routing across Assistant chat, voice transcription, Smart Digests, Unified Catalog Understanding, and Experience Intelligence 3.0. Changes apply after you Publish Changes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={gateway?.providerConfigured ? "success" : "warning"}>
              {gateway?.providerConfigured ? "Provider Connected" : "Fallback Mode"}
            </StatusBadge>
            <StatusBadge tone={livePaused ? "warning" : "success"}>
              {livePaused ? "Live: Paused" : "Live: Active"}
            </StatusBadge>
            {pauseToggleDirty ? (
              <StatusBadge tone="info">
                Draft: {draftIntel.globalPaused ? "Will pause" : "Will resume"}
              </StatusBadge>
            ) : pauseReasonDirty ? (
              <StatusBadge tone="info">Draft: Pause reason updated</StatusBadge>
            ) : null}
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Refreshing…" : "Refresh Metrics"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {error && (
            <AlertBanner
              tone="danger"
              title="Could not load EI & Model Gateway telemetry"
              message={error}
            />
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Global Model Gateway Execution
                </p>
                <InfoTooltip
                  label="About Global Model Gateway Execution"
                  text="Server-side master switch for all Gemini & decision-model calls. Local on-device Experience Intelligence, Watchlist, and deterministic fallbacks remain online."
                />
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Pausing stops all upstream Gemini &amp; decision-model invocations immediately on publish while keeping local on-device Experience Intelligence, Watchlist, and deterministic fallbacks online.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!draftIntel.globalPaused}
              aria-label="Global Model Gateway execution enabled"
              onClick={() => {
                const nextPaused = !draftIntel.globalPaused;
                updateIntel((curr) => ({
                  ...curr,
                  globalPaused: nextPaused,
                  pausedReason: nextPaused ? curr.pausedReason : "",
                }));
              }}
              className={`shrink-0 self-start sm:self-center rounded-lg border px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                draftIntel.globalPaused
                  ? "border-[var(--status-success)]/40 bg-[var(--status-success-bg)] text-[var(--status-success)] hover:opacity-90"
                  : "border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] text-[var(--status-warning)] hover:opacity-90"
              }`}
            >
              {draftIntel.globalPaused ? "Resume Model Gateway" : "Pause Model Gateway"}
            </button>
          </div>

          {(pauseToggleDirty || pauseReasonDirty) && (
            <AlertBanner
              tone="info"
              title={
                pauseToggleDirty
                  ? "Unpublished gateway switch change"
                  : "Unpublished gateway pause reason update"
              }
              message={
                pauseToggleDirty
                  ? draftIntel.globalPaused
                    ? "Draft pauses the Model Gateway globally once published."
                    : "Draft resumes upstream Model Gateway processing once published."
                  : "Draft updates the operational pause reason once published."
              }
            />
          )}

          {draftIntel.globalPaused && (
            <FormField
              label="Operational pause reason (optional)"
              htmlFor="field-intelligence.pausedReason"
              error={fieldErrors["intelligence.pausedReason"]}
              helperText="Recorded in Control Centre audit history (plain text, up to 240 characters)."
            >
              <input
                id="field-intelligence.pausedReason"
                type="text"
                maxLength={240}
                value={draftIntel.pausedReason}
                onChange={(e) => {
                  const pausedReason = e.target.value;
                  updateIntel((curr) => ({ ...curr, pausedReason }));
                }}
                placeholder="e.g. Investigating upstream provider quota or cost spike"
                className={inputClassName(Boolean(fieldErrors["intelligence.pausedReason"]))}
              />
            </FormField>
          )}
        </div>
      </SectionCard>
      )}

      {/* 2. Aggregate Telemetry & Privacy Boundary Summary */}
      {activeTab === "operations" && (
      <SectionCard
        title="Live Gateway & EI Operations"
        description="Aggregate operational health, token/cost budget consumption, cache hit rate, and pseudonymous/scoped storage counts. Individual user profiles, taste history, and API secrets are never exposed here."
      >
        {!data && loading ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-10 text-center text-xs text-[var(--text-secondary)]">
            Loading Experience Intelligence metrics…
          </div>
        ) : error && !data ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-8 text-center text-xs text-[var(--text-secondary)]">
            Live Model Gateway and EI 3.0 metrics are currently unavailable. Retry when the backend recovers.
          </div>
        ) : (
          <div className="space-y-3">
          <div className="grid gap-4 md:grid-cols-3">
            {/* Budgets & Volume */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Token &amp; Cost Budgets
                </span>
                <StatusBadge
                  tone={
                    (gateway?.dailyTokenBudget ?? 0) <= 0
                      ? "neutral"
                      : (gateway?.dailyBudgetUtilization ?? 0) >= 0.9
                      ? "danger"
                      : (gateway?.dailyBudgetUtilization ?? 0) >= 0.7
                      ? "warning"
                      : "accent"
                  }
                >
                  {(gateway?.dailyTokenBudget ?? 0) > 0
                    ? `${formatGatewayPercent(gateway?.dailyBudgetUtilization, gateway?.dailyTokenBudget)} daily`
                    : "Unlimited"}
                </StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(gateway?.dailyTokens ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Daily tokens ({gateway?.dayKey || "UTC"})
                  </p>
                </div>
                <div>
                  <p className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(gateway?.dailyRequests ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Requests today
                  </p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatUsd(gateway?.monthlyCostUsd ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Est. spend (UTC){" "}
                    {liveMonthlyBudget > 0 ? `/ $${liveMonthlyBudget.toFixed(0)}` : "/ Unlimited"}
                  </p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(gateway?.monthlyTokens ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Monthly tokens
                  </p>
                </div>
              </div>
            </div>

            {/* Cache & Circuit Health */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Cache &amp; Resilience
                </span>
                <StatusBadge
                  tone={
                    openCircuitEntries.length > 0 || (gateway?.projectQuotaCooldownSec ?? 0) > 0
                      ? "warning"
                      : "success"
                  }
                >
                  {openCircuitEntries.length > 0
                    ? `${openCircuitEntries.length} Open Circuit`
                    : "All Circuits Closed"}
                </StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatGatewayPercent(
                      gateway?.cacheHitRate,
                      (gateway?.cacheHits ?? 0) + (gateway?.cacheMisses ?? 0)
                    )}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Gateway cache hit rate
                  </p>
                </div>
                <div>
                  <p className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(gateway?.cacheEntries ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Active cached entries
                  </p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(gateway?.cacheHits ?? 0)} / {formatNumber(gateway?.cacheMisses ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Hits / Misses
                  </p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                    {(gateway?.projectQuotaCooldownSec ?? 0) > 0
                      ? `${gateway?.projectQuotaCooldownSec}s`
                      : "0s"}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Project quota cooldown
                  </p>
                </div>
              </div>
            </div>

            {/* Experience Intelligence 3.0 & Legacy Cloud Repository Counts */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  EI 3.0 Cloud Repository
                </span>
                <StatusBadge tone="accent">
                  {formatStorageBackendLabel(eiV3Norm.storageBackend || eiStats?.storageBackend)}
                </StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(eiV3Norm.cachedUsers ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Cached EI 3.0 profiles
                  </p>
                </div>
                <div>
                  <p className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(eiV3Norm.totalCatalogRecords ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Catalog records ({formatNumber(eiV3Norm.cachedSnapshots)} snapshots)
                  </p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(eiV3Norm.enrichedRecords)} / {formatNumber(eiV3Norm.embeddedRecords)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Enriched / Embedded
                  </p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(eiV3Norm.playableVerifiedRecords)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Stream-verified titles
                  </p>
                </div>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-[var(--text-tertiary)]">
            {gateway?.telemetryScope === "worker_process" || !gateway?.telemetryScope
              ? "Worker-process counters: gateway usage, cache stats, and warm EI 3.0 counts reflect the serving API worker."
              : `Telemetry scope: ${gateway.telemetryScope}.`}
          </p>
          </div>
        )}

        {(eiV3Stats?.regionalCoverage || eiV3Stats?.aggregateQuality || eiV3Norm.reactionCounts) && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {eiV3Stats?.regionalCoverage && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Regional Cinema &amp; Original Language Coverage
                  </span>
                  <StatusBadge tone="accent">
                    {Number.isFinite(eiV3Stats.regionalCoverage.coveragePct)
                      ? `${eiV3Stats.regionalCoverage.coveragePct.toFixed(1)}% covered`
                      : "N/A"}
                  </StatusBadge>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Stats.regionalCoverage.originalLanguageKnown)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Original language</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Stats.regionalCoverage.productionCountriesKnown)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Origin country</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Stats.regionalCoverage.cinemaClusterKnown)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Industry cluster</p>
                  </div>
                </div>
              </div>
            )}
            {eiV3Stats?.aggregateQuality && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Aggregate Recommendation Quality (Non-PII)
                  </span>
                  <StatusBadge tone="success">
                    CTR{" "}
                    {formatGatewayPercent(
                      eiV3Stats.aggregateQuality.openRate,
                      eiV3Stats.aggregateQuality.impressions
                    )}
                  </StatusBadge>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Stats.aggregateQuality.impressions)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Impressions</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Stats.aggregateQuality.opens)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Opens</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Stats.aggregateQuality.completions)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Completions</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Stats.aggregateQuality.dismissals)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Dismissals</p>
                  </div>
                </div>
              </div>
            )}
            {eiV3Norm.reactionCounts && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Durable User Reactions (EI 3.0)
                  </span>
                  <StatusBadge tone="info">
                    {formatNumber(eiV3Norm.reactionCounts.total)} total
                  </StatusBadge>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Norm.reactionCounts.likes)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Likes ({formatNumber(eiV3Norm.reactionCounts.titleLikes)}T /{" "}
                      {formatNumber(eiV3Norm.reactionCounts.episodeLikes)}E)
                    </p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Norm.reactionCounts.dislikes)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Dislikes ({formatNumber(eiV3Norm.reactionCounts.titleDislikes)}T /{" "}
                      {formatNumber(eiV3Norm.reactionCounts.episodeDislikes)}E)
                    </p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Norm.reactionCounts.dismissals)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Dismissals</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {formatNumber(eiV3Norm.reactionCounts.scopesWithReactions)}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Active scopes</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {(openCircuitEntries.length > 0 || errorEntries.length > 0) && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {openCircuitEntries.length > 0 && (
              <div className="rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] p-3.5 text-xs space-y-1.5">
                <p className="font-semibold text-[var(--status-warning)]">
                  Open Circuit Breakers
                </p>
                <div className="flex flex-wrap gap-2">
                  {openCircuitEntries.map(([model, retryAfter]) => (
                    <StatusBadge key={model} tone="warning">
                      {model}: {retryAfter}s cooldown
                    </StatusBadge>
                  ))}
                </div>
              </div>
            )}
            {errorEntries.length > 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5 text-xs space-y-1.5">
                <p className="font-semibold text-[var(--text-primary)]">
                  Gateway Error Breakdown
                </p>
                <div className="flex flex-wrap gap-2">
                  {errorEntries.map(([kind, count]) => (
                    <StatusBadge key={kind} tone="neutral">
                      {kind}: {formatNumber(count)}
                    </StatusBadge>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </SectionCard>
      )}

      {/* 2b. Unified Catalog Ingestion & Maintenance */}
      {activeTab === "pipeline" && (
      <SectionCard
        title="Unified Catalog Sync & Shard Maintenance"
        description="Inspect background MovieBox catalog sweep, hydration, enrichment, embedding, and stream verification status, or trigger an on-demand bounded cycle."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {onTriggerCatalogSync && (
              <button
                type="button"
                disabled={catalogSyncing}
                onClick={onTriggerCatalogSync}
                className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-on)] hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
              >
                {catalogSyncing ? "Syncing…" : "Run Catalog Sync"}
              </button>
            )}
            {onMigrateCatalog && (
              <button
                type="button"
                disabled={catalogSyncing}
                onClick={onMigrateCatalog}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
              >
                Migrate Shards
              </button>
            )}
          </div>
        }
      >
        {catalogActionMessage && (
          <div className="mb-3">
            <AlertBanner
              tone={catalogActionMessage.toLowerCase().includes("fail") ? "warning" : "info"}
              title="Catalog Operation"
              message={catalogActionMessage}
            />
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">Last Sync Status</p>
            <p className="mt-1 font-semibold text-[var(--text-primary)]">
              {eiV3Norm.syncStatus.toUpperCase()}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">Total Indexed</p>
            <p className="mt-1 font-semibold text-[var(--text-primary)]">
              {formatNumber(eiV3Norm.totalCatalogRecords)}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">Embedded Vectors</p>
            <p className="mt-1 font-semibold text-[var(--text-primary)]">
              {formatNumber(eiV3Norm.embeddedRecords)}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">Streams Available / Unavailable</p>
            <p className="mt-1 font-semibold text-[var(--text-primary)]">
              {formatNumber(eiV3Norm.playableVerifiedRecords)} /{" "}
              {formatNumber(eiV3Norm.unavailableRecords)}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">Next Sweep Cursor</p>
            <p className="mt-1 font-semibold text-[var(--text-primary)]">
              Page{" "}
              {catalogStatus?.status?.cursor?.page ??
                catalogStatus?.status?.nextPageCursor ??
                data?.experienceIntelligenceV3?.catalogSync?.cursor?.page ??
                data?.experienceIntelligenceV3?.catalogSync?.nextPageCursor ??
                1}
            </p>
          </div>
        </div>
      </SectionCard>
      )}

      {/* 3. Budgets, Resilience & Cloud Intelligence Confidence */}
      {activeTab === "routing" && (
      <SectionCard
        title="Budgets, Circuit Breakers & Cloud Intelligence Confidence"
        description="Tune gateway spend/token limits, retry backoff, and minimum confidence thresholds for EI 3.0 recommendation & catalog classification schemas."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField
            label="Daily Token Budget"
            htmlFor="field-intelligence.dailyTokenBudget"
            tooltip="Hard daily cap on total tokens sent through the Model Gateway across all tasks (UTC day). Set to 0 for unlimited."
            error={fieldErrors["intelligence.dailyTokenBudget"]}
            helperText="0–500,000,000 tokens per UTC day (0 = unlimited). Background tasks yield at 90%."
          >
            <input
              id="field-intelligence.dailyTokenBudget"
              type="number"
              min={0}
              max={500_000_000}
              value={draftIntel.dailyTokenBudget}
              onChange={(e) => {
                const v = Number.parseInt(e.target.value, 10);
                updateIntel((curr) => ({
                  ...curr,
                  dailyTokenBudget: Number.isFinite(v) ? Math.max(0, v) : 0,
                }));
              }}
              className={`${inputClassName(Boolean(fieldErrors["intelligence.dailyTokenBudget"]))} font-mono-meta`}
            />
          </FormField>

          <FormField
            label="Monthly Cost Budget (USD)"
            htmlFor="field-intelligence.monthlyCostBudgetUsd"
            tooltip="Estimated monthly spend ceiling. When reached, the gateway falls back to deterministic local ranking cleanly."
            error={fieldErrors["intelligence.monthlyCostBudgetUsd"]}
            helperText="0–50,000 USD estimate guard before falling back cleanly."
          >
            <input
              id="field-intelligence.monthlyCostBudgetUsd"
              type="number"
              min={0}
              max={50_000}
              step="1"
              value={draftIntel.monthlyCostBudgetUsd}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                updateIntel((curr) => ({
                  ...curr,
                  monthlyCostBudgetUsd: Number.isFinite(v) ? Math.max(0, v) : 0,
                }));
              }}
              className={`${inputClassName(Boolean(fieldErrors["intelligence.monthlyCostBudgetUsd"]))} font-mono-meta`}
            />
          </FormField>
        </div>

        <details
          open={advancedRoutingHasError || undefined}
          className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/40 p-4"
        >
          <summary className="cursor-pointer select-none text-xs font-semibold text-[var(--text-primary)]">
            Advanced Gateway Retries, Circuit Breakers &amp; Confidence Thresholds
          </summary>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            Defaults are tuned for production stability. Adjust only when troubleshooting upstream quota limits or model accuracy.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField
              label="Max Retries Per Model"
              htmlFor="field-intelligence.maxRetriesPerModel"
              tooltip="How many times to retry transient errors on a single model before falling back to the next model in the route."
              error={fieldErrors["intelligence.maxRetriesPerModel"]}
              helperText="Transient retry count per candidate model (0–4)."
            >
              <input
                id="field-intelligence.maxRetriesPerModel"
                type="number"
                min={0}
                max={4}
                value={draftIntel.maxRetriesPerModel}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  updateIntel((curr) => ({
                    ...curr,
                    maxRetriesPerModel: Number.isFinite(v) ? Math.min(4, Math.max(0, v)) : 0,
                  }));
                }}
                className={`${inputClassName(Boolean(fieldErrors["intelligence.maxRetriesPerModel"]))} font-mono-meta`}
              />
            </FormField>

            <FormField
              label="Circuit Failure Threshold"
              htmlFor="field-intelligence.circuitFailureThreshold"
              tooltip="Number of consecutive failures before temporarily bypassing a degraded model."
              error={fieldErrors["intelligence.circuitFailureThreshold"]}
              helperText="Consecutive upstream failures before opening circuit (2–20)."
            >
              <LaterboxSelect
                id="field-intelligence.circuitFailureThreshold"
                ariaLabel="Circuit Failure Threshold"
                value={String(draftIntel.circuitFailureThreshold)}
                hasError={Boolean(fieldErrors["intelligence.circuitFailureThreshold"])}
                options={
                  EI_FAILURE_THRESHOLD_OPTIONS.some(
                    (o) => o.value === String(draftIntel.circuitFailureThreshold)
                  )
                    ? EI_FAILURE_THRESHOLD_OPTIONS
                    : [
                        ...EI_FAILURE_THRESHOLD_OPTIONS,
                        {
                          value: String(draftIntel.circuitFailureThreshold),
                          label: `${draftIntel.circuitFailureThreshold} consecutive failures`,
                        },
                      ].sort((a, b) => Number(a.value) - Number(b.value))
                }
                onChange={(val) =>
                  updateIntel((curr) => ({
                    ...curr,
                    circuitFailureThreshold: Number(val) || 4,
                  }))
                }
              />
            </FormField>

            <FormField
              label="Circuit Cooldown"
              htmlFor="field-intelligence.circuitCooldownSec"
              tooltip="How long an open model circuit stays bypassed before allowing a probe request."
              error={fieldErrors["intelligence.circuitCooldownSec"]}
              helperText={`Currently ${formatDurationHuman(draftIntel.circuitCooldownSec)} (5–600s).`}
            >
              <LaterboxSelect
                id="field-intelligence.circuitCooldownSec"
                ariaLabel="Circuit Cooldown"
                value={String(draftIntel.circuitCooldownSec)}
                hasError={Boolean(fieldErrors["intelligence.circuitCooldownSec"])}
                options={
                  EI_COOLDOWN_SEC_OPTIONS.some(
                    (o) => o.value === String(draftIntel.circuitCooldownSec)
                  )
                    ? EI_COOLDOWN_SEC_OPTIONS
                    : [
                        ...EI_COOLDOWN_SEC_OPTIONS,
                        {
                          value: String(draftIntel.circuitCooldownSec),
                          label: `${formatDurationHuman(draftIntel.circuitCooldownSec)} (${draftIntel.circuitCooldownSec}s)`,
                        },
                      ].sort((a, b) => Number(a.value) - Number(b.value))
                }
                onChange={(val) =>
                  updateIntel((curr) => ({
                    ...curr,
                    circuitCooldownSec: Number(val) || 45,
                  }))
                }
              />
            </FormField>

            <FormField
              label="Project Quota Cooldown"
              htmlFor="field-intelligence.projectQuotaCooldownSec"
              tooltip="Project-wide pause after upstream quota exhaustion (HTTP 429) to avoid hammering rate limits."
              error={fieldErrors["intelligence.projectQuotaCooldownSec"]}
              helperText={`Currently ${formatDurationHuman(draftIntel.projectQuotaCooldownSec)} (5–300s).`}
            >
              <LaterboxSelect
                id="field-intelligence.projectQuotaCooldownSec"
                ariaLabel="Project Quota Cooldown"
                value={String(draftIntel.projectQuotaCooldownSec)}
                hasError={Boolean(fieldErrors["intelligence.projectQuotaCooldownSec"])}
                options={
                  EI_QUOTA_COOLDOWN_OPTIONS.some(
                    (o) => o.value === String(draftIntel.projectQuotaCooldownSec)
                  )
                    ? EI_QUOTA_COOLDOWN_OPTIONS
                    : [
                        ...EI_QUOTA_COOLDOWN_OPTIONS,
                        {
                          value: String(draftIntel.projectQuotaCooldownSec),
                          label: `${formatDurationHuman(draftIntel.projectQuotaCooldownSec)} (${draftIntel.projectQuotaCooldownSec}s)`,
                        },
                      ].sort((a, b) => Number(a.value) - Number(b.value))
                }
                onChange={(val) =>
                  updateIntel((curr) => ({
                    ...curr,
                    projectQuotaCooldownSec: Number(val) || 20,
                  }))
                }
              />
            </FormField>

            <FormField
              label="Recommendation Fit Confidence Min"
              htmlFor="field-intelligence.decision1FitConfidenceMin"
              tooltip="Minimum model confidence (0–0.99) required before cloud ranking overrides local recommendation order."
              error={fieldErrors["intelligence.decision1FitConfidenceMin"]}
              helperText={`Requires ≥ ${Math.round(draftIntel.decision1FitConfidenceMin * 100)}% confidence.`}
            >
              <input
                id="field-intelligence.decision1FitConfidenceMin"
                type="number"
                min={0}
                max={0.99}
                step="0.05"
                value={draftIntel.decision1FitConfidenceMin}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  updateIntel((curr) => ({
                    ...curr,
                    decision1FitConfidenceMin: Number.isFinite(v)
                      ? Math.min(0.99, Math.max(0, Number(v.toFixed(2))))
                      : 0.55,
                  }));
                }}
                className={`${inputClassName(
                  Boolean(fieldErrors["intelligence.decision1FitConfidenceMin"])
                )} font-mono-meta`}
              />
            </FormField>

            <FormField
              label="Catalog Classification Confidence Min"
              htmlFor="field-intelligence.decision1ClassificationConfidenceMin"
              tooltip="Minimum confidence (0–0.99) required before saving AI-inferred genres, moods, or regional tags into the catalog."
              error={fieldErrors["intelligence.decision1ClassificationConfidenceMin"]}
              helperText={`Requires ≥ ${Math.round(draftIntel.decision1ClassificationConfidenceMin * 100)}% confidence.`}
            >
              <input
                id="field-intelligence.decision1ClassificationConfidenceMin"
                type="number"
                min={0}
                max={0.99}
                step="0.05"
                value={draftIntel.decision1ClassificationConfidenceMin}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  updateIntel((curr) => ({
                    ...curr,
                    decision1ClassificationConfidenceMin: Number.isFinite(v)
                      ? Math.min(0.99, Math.max(0, Number(v.toFixed(2))))
                      : 0.6,
                  }));
                }}
                className={`${inputClassName(
                  Boolean(fieldErrors["intelligence.decision1ClassificationConfidenceMin"])
                )} font-mono-meta`}
              />
            </FormField>
          </div>
        </details>
      </SectionCard>
      )}

      {/* 3b. EI 3.0 Engine, Catalog & Regional Pipeline Policies */}
      {activeTab === "pipeline" && (
      <SectionCard
        title="Experience Intelligence 3.0 Pipeline Policies"
        description="Configure cloud EI 3.0 composition, semantic vector retrieval, background catalog enrichment, and stream availability checks."
        tooltip="Each toggle controls a distinct stage of the server-side EI 3.0 pipeline. On-device learning stays active even if cloud stages are paused."
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                [
                  "eiV3Enabled",
                  "EI 3.0 Cloud Engine",
                  "Personalized homepage composition in the cloud.",
                  true,
                ],
                [
                  "catalogIndexingEnabled",
                  "Catalog Indexing",
                  "Periodically sweep providers into the unified catalog.",
                  true,
                ],
                [
                  "semanticRetrievalEnabled",
                  "Semantic Retrieval",
                  "Use vector embeddings to match mood and taste.",
                  true,
                ],
                [
                  "geminiCatalogEnrichmentEnabled",
                  "Gemini Catalog Enrichment",
                  "Generate mood, theme, and regional tags for new titles.",
                  true,
                ],
                [
                  "catalogWebSearchGroundingEnabled",
                  "Catalog Web Grounding",
                  "Allow grounded web lookups for obscure titles (higher cost).",
                  false,
                ],
                [
                  "streamVerificationEnabled",
                  "Stream Availability Checks",
                  "Verify playback links before promoting titles on home.",
                  true,
                ],
                [
                  "allowUnknownStreamStatusInRecommendations",
                  "Allow Unverified Streams",
                  "Include titles whose stream status hasn't been checked yet.",
                  true,
                ],
              ] as const
            ).map(([key, label, tip, defVal]) => {
              const checked = (draftIntel[key] ?? defVal) as boolean;
              return (
                <ToggleSwitch
                  key={key}
                  id={`field-intelligence.${key}`}
                  checked={checked}
                  onChange={(next) => updateIntel((curr) => ({ ...curr, [key]: next }))}
                  label={label}
                  tooltip={tip}
                />
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField
              label="Homepage Composition TTL (s)"
              htmlFor="field-intelligence.homepageCompositionTtlSec"
              tooltip="How long a user's composed cloud homepage stays fresh before recomposing."
              helperText={`Currently ${formatDurationHuman(draftIntel.homepageCompositionTtlSec ?? 1800)}.`}
              error={fieldErrors["intelligence.homepageCompositionTtlSec"]}
            >
              <LaterboxSelect
                id="field-intelligence.homepageCompositionTtlSec"
                ariaLabel="Homepage Composition TTL"
                value={String(draftIntel.homepageCompositionTtlSec ?? 1800)}
                hasError={Boolean(fieldErrors["intelligence.homepageCompositionTtlSec"])}
                options={
                  EI_TTL_SEC_OPTIONS.some(
                    (o) => o.value === String(draftIntel.homepageCompositionTtlSec ?? 1800)
                  )
                    ? EI_TTL_SEC_OPTIONS
                    : [
                        ...EI_TTL_SEC_OPTIONS,
                        {
                          value: String(draftIntel.homepageCompositionTtlSec ?? 1800),
                          label: `${formatDurationHuman(draftIntel.homepageCompositionTtlSec ?? 1800)} (${draftIntel.homepageCompositionTtlSec ?? 1800}s)`,
                        },
                      ].sort((a, b) => Number(a.value) - Number(b.value))
                }
                onChange={(val) =>
                  updateIntel((curr) => ({
                    ...curr,
                    homepageCompositionTtlSec: Number(val) || 1800,
                  }))
                }
              />
            </FormField>
            <FormField
              label="Understanding Refresh Interval"
              htmlFor="field-intelligence.userUnderstandingRefreshIntervalSec"
              tooltip="Minimum interval between cloud taste-profile refreshes for a single user."
              helperText={`Currently ${formatDurationHuman(draftIntel.userUnderstandingRefreshIntervalSec ?? 1800)}.`}
              error={fieldErrors["intelligence.userUnderstandingRefreshIntervalSec"]}
            >
              <LaterboxSelect
                id="field-intelligence.userUnderstandingRefreshIntervalSec"
                ariaLabel="Understanding Refresh Interval"
                value={String(draftIntel.userUnderstandingRefreshIntervalSec ?? 1800)}
                hasError={Boolean(fieldErrors["intelligence.userUnderstandingRefreshIntervalSec"])}
                options={
                  EI_TTL_SEC_OPTIONS.some(
                    (o) =>
                      o.value === String(draftIntel.userUnderstandingRefreshIntervalSec ?? 1800)
                  )
                    ? EI_TTL_SEC_OPTIONS
                    : [
                        ...EI_TTL_SEC_OPTIONS,
                        {
                          value: String(draftIntel.userUnderstandingRefreshIntervalSec ?? 1800),
                          label: `${formatDurationHuman(draftIntel.userUnderstandingRefreshIntervalSec ?? 1800)} (${draftIntel.userUnderstandingRefreshIntervalSec ?? 1800}s)`,
                        },
                      ].sort((a, b) => Number(a.value) - Number(b.value))
                }
                onChange={(val) =>
                  updateIntel((curr) => ({
                    ...curr,
                    userUnderstandingRefreshIntervalSec: Number(val) || 1800,
                  }))
                }
              />
            </FormField>
            <FormField
              label="Catalog Sweep Pages / Sync"
              htmlFor="field-intelligence.catalogSweepPagesPerInvocation"
              error={fieldErrors["intelligence.catalogSweepPagesPerInvocation"]}
            >
              <input
                id="field-intelligence.catalogSweepPagesPerInvocation"
                type="number"
                min={1}
                max={60}
                value={draftIntel.catalogSweepPagesPerInvocation ?? 15}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  updateIntel((curr) => ({
                    ...curr,
                    catalogSweepPagesPerInvocation: Number.isFinite(v) ? Math.min(60, Math.max(1, v)) : 15,
                  }));
                }}
                className={inputClassName(
                  Boolean(fieldErrors["intelligence.catalogSweepPagesPerInvocation"])
                )}
              />
            </FormField>
            <FormField
              label="Enrichment Max / Sync"
              htmlFor="field-intelligence.catalogEnrichmentMaxPerInvocation"
              error={fieldErrors["intelligence.catalogEnrichmentMaxPerInvocation"]}
            >
              <input
                id="field-intelligence.catalogEnrichmentMaxPerInvocation"
                type="number"
                min={0}
                max={20}
                value={draftIntel.catalogEnrichmentMaxPerInvocation ?? 3}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  updateIntel((curr) => ({
                    ...curr,
                    catalogEnrichmentMaxPerInvocation: Number.isFinite(v) ? Math.min(20, Math.max(0, v)) : 3,
                  }));
                }}
                className={inputClassName(
                  Boolean(fieldErrors["intelligence.catalogEnrichmentMaxPerInvocation"])
                )}
              />
            </FormField>
            <FormField
              label="Enrichment Min Popularity"
              htmlFor="field-intelligence.catalogEnrichmentMinPopularity"
              error={fieldErrors["intelligence.catalogEnrichmentMinPopularity"]}
            >
              <input
                id="field-intelligence.catalogEnrichmentMinPopularity"
                type="number"
                min={0}
                max={10}
                step="0.5"
                value={draftIntel.catalogEnrichmentMinPopularity ?? 5.5}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  updateIntel((curr) => ({
                    ...curr,
                    catalogEnrichmentMinPopularity: Number.isFinite(v)
                      ? Math.min(10, Math.max(0, Number(v.toFixed(1))))
                      : 5.5,
                  }));
                }}
                className={inputClassName(
                  Boolean(fieldErrors["intelligence.catalogEnrichmentMinPopularity"])
                )}
              />
            </FormField>
            <FormField
              label="Stream Verification Cron Budget"
              htmlFor="field-intelligence.streamVerificationCronBudget"
              error={fieldErrors["intelligence.streamVerificationCronBudget"]}
            >
              <input
                id="field-intelligence.streamVerificationCronBudget"
                type="number"
                min={0}
                max={30}
                value={draftIntel.streamVerificationCronBudget ?? 8}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  updateIntel((curr) => ({
                    ...curr,
                    streamVerificationCronBudget: Number.isFinite(v) ? Math.min(30, Math.max(0, v)) : 8,
                  }));
                }}
                className={inputClassName(
                  Boolean(fieldErrors["intelligence.streamVerificationCronBudget"])
                )}
              />
            </FormField>
          </div>
        </div>
      </SectionCard>
      )}

      {/* 4. Model Registry, Usage & Disable Switches */}
      {activeTab === "routing" && (
      <SectionCard
        title="Model Pool & Disable Controls"
        description="Inspect per-model traffic and toggle individual models out of routing without code changes. Routing automatically shifts to configured fallback models."
      >
        {knownModelNames.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No model routing telemetry recorded yet in the current worker window.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] font-mono-meta text-[var(--text-tertiary)]">
                  <th className="py-2 pr-3 font-medium">Model</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-3 font-medium">Requests</th>
                  <th className="py-2 px-3 font-medium">Errors</th>
                  <th className="py-2 px-3 font-medium">Avg Latency</th>
                  <th className="py-2 px-3 font-medium">Est. Cost</th>
                  <th className="py-2 pl-3 text-right font-medium">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {knownModelNames.map((modelName) => {
                  const stats = gateway?.models?.[modelName];
                  const isDisabled = disabledSet.has(modelName);
                  const isLiveDisabled = liveDisabledSet.has(modelName);
                  const modelDiff = isDisabled !== isLiveDisabled;
                  return (
                    <tr key={modelName} className="align-middle">
                      <td className="py-2.5 pr-3 font-mono-meta text-[var(--text-primary)]">
                        {modelName}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isLiveDisabled ? (
                            <StatusBadge tone="warning">Live: Disabled</StatusBadge>
                          ) : stats?.circuitOpen ? (
                            <StatusBadge tone="danger">
                              Circuit Open ({stats.circuitRetryAfterSec}s)
                            </StatusBadge>
                          ) : (
                            <StatusBadge tone="success">Active</StatusBadge>
                          )}
                          {modelDiff && (
                            <StatusBadge tone="info">
                              {isDisabled ? "Draft: Will disable" : "Draft: Will enable"}
                            </StatusBadge>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {formatNumber(stats?.requests ?? 0)}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {formatNumber(stats?.errors ?? 0)}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {stats && stats.requests > 0 ? `${stats.avgLatencyMs} ms` : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {formatUsd(stats?.estimatedCostUsd ?? 0)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            updateIntel((curr) => {
                              const next = new Set(curr.disabledModels);
                              if (isDisabled) {
                                next.delete(modelName);
                              } else {
                                next.add(modelName);
                              }
                              return { ...curr, disabledModels: Array.from(next).sort() };
                            });
                          }}
                          className={`min-h-[36px] rounded-md border px-3 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                            isDisabled
                              ? "border-[var(--status-success)]/40 bg-[var(--status-success-bg)] text-[var(--status-success)]"
                              : "border-[var(--border-strong)] bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:border-[var(--status-warning)]"
                          }`}
                        >
                          {isDisabled ? "Enable" : "Disable"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
      )}

      {/* 5. Task Routing Table */}
      {activeTab === "routing" && (
      <SectionCard
        title="Task Routing & Fallbacks"
        description="Current effective routing per intelligence task, including primary models, fallback chains, concurrency caps, and task execution counts."
      >
        {taskRouteEntries.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            Refresh metrics while online to view active task routing rules.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] font-mono-meta text-[var(--text-tertiary)]">
                  <th className="py-2 pr-3 font-medium">Task</th>
                  <th className="py-2 px-3 font-medium">Primary Model</th>
                  <th className="py-2 px-3 font-medium">Fallback Chain</th>
                  <th className="py-2 px-3 font-medium">Timeout / Concurrency</th>
                  <th className="py-2 pl-3 text-right font-medium">Calls Today</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {taskRouteEntries.map(([taskName, route]) => (
                  <tr key={taskName}>
                    <td className="py-2.5 pr-3 font-mono-meta text-[var(--text-primary)]">
                      {taskName}
                    </td>
                    <td className="py-2.5 px-3 font-mono-meta text-[var(--accent-primary)]">
                      {route.primaryModel}
                    </td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                      {(route.fallbackModels ?? []).length > 0
                        ? (route.fallbackModels ?? []).join(" → ")
                        : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                      {route.timeoutSec}s · max {route.maxConcurrency}
                      {route.thinkingLevel ? ` · ${route.thinkingLevel}` : ""}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono-meta text-[var(--text-primary)]">
                      <span>{formatNumber(gateway?.taskCounts?.[taskName] ?? 0)}</span>
                      {(gateway?.taskErrorCounts?.[taskName] ?? 0) > 0 && (
                        <span className="ml-1.5 text-[11px] font-medium text-[var(--status-danger)]">
                          ({formatNumber(gateway?.taskErrorCounts?.[taskName] ?? 0)} err)
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
      )}
    </div>
  );
}
