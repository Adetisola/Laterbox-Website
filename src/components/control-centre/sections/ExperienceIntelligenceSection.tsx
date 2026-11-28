"use client";

import React from "react";
import type {
  ConfigPayload,
  EiAdminOverview,
  IntelligenceGatewayControlConfig,
} from "@/lib/control-centre/types";
import {
  AlertBanner,
  FormField,
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface ExperienceIntelligenceSectionProps {
  data: EiAdminOverview | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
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

function formatPercent(ratio: number): string {
  return `${(Math.max(0, Math.min(1, ratio)) * 100).toFixed(1)}%`;
}

export function ExperienceIntelligenceSection({
  data,
  loading,
  error,
  onRefresh,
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

  const pauseDirty =
    Boolean(draftIntel.globalPaused) !== Boolean(publishedIntel.globalPaused) ||
    draftIntel.pausedReason !== publishedIntel.pausedReason;

  const gateway = data?.gateway;
  const eiStats = data?.experienceIntelligence;
  const openCircuitEntries = Object.entries(gateway?.openCircuits ?? {});
  const errorEntries = Object.entries(gateway?.errorCounts ?? {});
  const taskRouteEntries = Object.entries(gateway?.taskRoutes ?? draftIntel.taskRoutes ?? {});
  const modelEntries = Object.entries(gateway?.models ?? {});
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

  return (
    <div className="space-y-6">
      {/* 1. Kill Switch & Operational Policy */}
      <SectionCard
        title="Model Gateway & Kill Switch"
        description="Control server-side AI routing across Assistant chat, voice transcription, Smart Digests, Content Understanding, and Recommendations 2.0. Changes apply after you Publish Changes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={gateway?.providerConfigured ? "success" : "warning"}>
              {gateway?.providerConfigured ? "Provider Connected" : "Fallback Mode"}
            </StatusBadge>
            <StatusBadge tone={draftIntel.globalPaused ? "warning" : "success"}>
              {draftIntel.globalPaused ? "Gateway Paused" : "Gateway Active"}
            </StatusBadge>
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
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Global Model Gateway Execution
              </p>
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Pausing stops all upstream Gemini &amp; decision-model invocations immediately on publish while keeping local on-device Experience Intelligence, Watchlist, and deterministic fallbacks online.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!draftIntel.globalPaused}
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

          {pauseDirty && (
            <AlertBanner
              tone="info"
              title="Unpublished gateway switch change"
              message={
                draftIntel.globalPaused
                  ? "Draft pauses the Model Gateway globally once published."
                  : "Draft resumes upstream Model Gateway processing once published."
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

      {/* 2. Aggregate Telemetry & Privacy Boundary Summary */}
      <SectionCard
        title="Live Gateway & EI Operations"
        description="Aggregate operational health, token/cost budget consumption, cache hit rate, and pseudonymous/scoped storage counts. Individual user profiles, taste history, and API secrets are never exposed here."
      >
        {!data && loading ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-10 text-center text-xs text-[var(--text-secondary)]">
            Loading Experience Intelligence metrics…
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {/* Budgets & Volume */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Token &amp; Cost Budgets
                </span>
                <StatusBadge
                  tone={
                    (gateway?.dailyBudgetUtilization ?? 0) >= 0.9
                      ? "danger"
                      : (gateway?.dailyBudgetUtilization ?? 0) >= 0.7
                      ? "warning"
                      : "accent"
                  }
                >
                  {formatPercent(gateway?.dailyBudgetUtilization ?? 0)} daily
                </StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(gateway?.dailyTokens ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Daily tokens ({gateway?.dayKey || "today"})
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
                    Month ({gateway?.monthKey || "MTD"}) / ${draftIntel.monthlyCostBudgetUsd.toFixed(0)}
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
                    {formatPercent(gateway?.cacheHitRate ?? 0)}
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

            {/* Experience Intelligence Cloud Repository Counts */}
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  EI 2.0 Repository
                </span>
                <StatusBadge tone="accent">
                  {eiStats?.storageBackend || "—"}
                </StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(eiStats?.profileCount ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Scoped user profiles
                  </p>
                </div>
                <div>
                  <p className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(eiStats?.cloudEnrichedMediaCount ?? 0)} / {formatNumber(eiStats?.mediaProfileCount ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Enriched / Total media
                  </p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(eiStats?.signalScopes ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Active signal scopes
                  </p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                    {formatNumber(eiStats?.syncScopes ?? 0)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Cloud sync scopes
                  </p>
                </div>
              </div>
            </div>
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

      {/* 3. Budgets, Resilience & Decision 1 Thresholds */}
      <SectionCard
        title="Budgets, Circuit Breakers & Decision 1 Confidence"
        description="Tune gateway spend/token limits, retry backoff, and minimum confidence thresholds for Decision 1 recommendation & content classification schemas."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField
            label="Daily Token Budget"
            htmlFor="field-intelligence.dailyTokenBudget"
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
              className={inputClassName(Boolean(fieldErrors["intelligence.dailyTokenBudget"]))}
            />
          </FormField>

          <FormField
            label="Monthly Cost Budget (USD)"
            htmlFor="field-intelligence.monthlyCostBudgetUsd"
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
              className={inputClassName(Boolean(fieldErrors["intelligence.monthlyCostBudgetUsd"]))}
            />
          </FormField>

          <FormField
            label="Max Retries Per Model"
            htmlFor="field-intelligence.maxRetriesPerModel"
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
              className={inputClassName(Boolean(fieldErrors["intelligence.maxRetriesPerModel"]))}
            />
          </FormField>

          <FormField
            label="Circuit Failure Threshold"
            htmlFor="field-intelligence.circuitFailureThreshold"
            error={fieldErrors["intelligence.circuitFailureThreshold"]}
            helperText="Consecutive upstream failures before opening a model circuit (2–20)."
          >
            <input
              id="field-intelligence.circuitFailureThreshold"
              type="number"
              min={2}
              max={20}
              value={draftIntel.circuitFailureThreshold}
              onChange={(e) => {
                const v = Number.parseInt(e.target.value, 10);
                updateIntel((curr) => ({
                  ...curr,
                  circuitFailureThreshold: Number.isFinite(v) ? Math.min(20, Math.max(2, v)) : 4,
                }));
              }}
              className={inputClassName(Boolean(fieldErrors["intelligence.circuitFailureThreshold"]))}
            />
          </FormField>

          <FormField
            label="Circuit Cooldown (seconds)"
            htmlFor="field-intelligence.circuitCooldownSec"
            error={fieldErrors["intelligence.circuitCooldownSec"]}
            helperText="Half-open retry wait per failed model (5–600s)."
          >
            <input
              id="field-intelligence.circuitCooldownSec"
              type="number"
              min={5}
              max={600}
              value={draftIntel.circuitCooldownSec}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                updateIntel((curr) => ({
                  ...curr,
                  circuitCooldownSec: Number.isFinite(v) ? Math.min(600, Math.max(5, v)) : 45,
                }));
              }}
              className={inputClassName(Boolean(fieldErrors["intelligence.circuitCooldownSec"]))}
            />
          </FormField>

          <FormField
            label="Project Quota Cooldown (seconds)"
            htmlFor="field-intelligence.projectQuotaCooldownSec"
            error={fieldErrors["intelligence.projectQuotaCooldownSec"]}
            helperText="Project-wide cooldown after quota exhaustion (5–300s)."
          >
            <input
              id="field-intelligence.projectQuotaCooldownSec"
              type="number"
              min={5}
              max={300}
              value={draftIntel.projectQuotaCooldownSec}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                updateIntel((curr) => ({
                  ...curr,
                  projectQuotaCooldownSec: Number.isFinite(v) ? Math.min(300, Math.max(5, v)) : 20,
                }));
              }}
              className={inputClassName(Boolean(fieldErrors["intelligence.projectQuotaCooldownSec"]))}
            />
          </FormField>

          <FormField
            label="Decision 1 Fit Confidence Min"
            htmlFor="field-intelligence.decision1FitConfidenceMin"
            error={fieldErrors["intelligence.decision1FitConfidenceMin"]}
            helperText="Minimum confidence (0.00–0.99) required for cloud recommendation fit adjustments."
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
              className={inputClassName(
                Boolean(fieldErrors["intelligence.decision1FitConfidenceMin"])
              )}
            />
          </FormField>

          <FormField
            label="Decision 1 Classification Confidence Min"
            htmlFor="field-intelligence.decision1ClassificationConfidenceMin"
            error={fieldErrors["intelligence.decision1ClassificationConfidenceMin"]}
            helperText="Minimum confidence (0.00–0.99) required to promote enriched media metadata."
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
              className={inputClassName(
                Boolean(fieldErrors["intelligence.decision1ClassificationConfidenceMin"])
              )}
            />
          </FormField>
        </div>
      </SectionCard>

      {/* 4. Model Registry, Usage & Disable Switches */}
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
                  return (
                    <tr key={modelName} className="align-middle">
                      <td className="py-2.5 pr-3 font-mono-meta text-[var(--text-primary)]">
                        {modelName}
                      </td>
                      <td className="py-2.5 px-3">
                        {isDisabled ? (
                          <StatusBadge tone="warning">Disabled</StatusBadge>
                        ) : stats?.circuitOpen ? (
                          <StatusBadge tone="danger">
                            Circuit Open ({stats.circuitRetryAfterSec}s)
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone="success">Active</StatusBadge>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {formatNumber(stats?.requests ?? 0)}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {formatNumber(stats?.errors ?? 0)}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {stats?.avgLatencyMs ? `${stats.avgLatencyMs} ms` : "—"}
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
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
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

      {/* 5. Task Routing Table */}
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
                      {route.fallbackModels.length > 0
                        ? route.fallbackModels.join(" → ")
                        : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                      {route.timeoutSec}s · max {route.maxConcurrency}
                      {route.thinkingLevel ? ` · ${route.thinkingLevel}` : ""}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono-meta text-[var(--text-primary)]">
                      {formatNumber(gateway?.taskCounts?.[taskName] ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
