"use client";

import React from "react";
import type {
  ConfigPayload,
  NotificationIntelligenceControlConfig,
  NotificationsAdminOverview,
  NotificationsRange,
} from "@/lib/control-centre/types";
import {
  AlertBanner,
  FormField,
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface Props {
  data: NotificationsAdminOverview | null;
  range: NotificationsRange;
  loading: boolean;
  error: string | null;
  onRangeChange: (range: NotificationsRange) => void;
  onRefresh: () => void;
  draftConfig: ConfigPayload | null;
  publishedConfig: ConfigPayload | null;
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

export const DEFAULT_NOTIFICATION_CONFIG: NotificationIntelligenceControlConfig = {
  globalPaused: false,
  pausedReason: "",
  timingPersonalizationEnabled: true,
  moviesTvNotificationsEnabled: true,
  defaultDailyTier3Cap: 2,
  minTier3SpacingSeconds: 14400,
  moviesNudgeCooldownSeconds: 86400,
  fatigueCooldownMultiplier: 1.5,
  minRelevanceThreshold: 0.45,
  maxPendingDeferredPerCategory: 2,
  categoryWeights: {
    movies_tv: 1,
    inbox_digest: 1,
    collections: 1,
    downloads: 1,
    reminders: 1,
    system: 1,
  },
};

const RANGES: NotificationsRange[] = ["24h", "4d", "7d", "30d"];

const SUPPRESSION_LABELS: Record<string, string> = {
  fatigue_cap: "Fatigue limit",
  daily_cap: "Daily cap reached",
  spacing_cooldown: "Too soon after last",
  entity_cooldown: "Title cooldown",
  quiet_hours: "Quiet hours",
  low_relevance: "Low relevance",
  already_completed: "Already watched",
  muted_or_hidden: "Muted or hidden",
  permission_denied: "Permission off",
  global_paused: "Globally paused",
  feature_disabled: "Feature disabled",
  domain_disabled: "Category disabled",
  timing_deferred: "Deferred for better time",
  duplicate_recent: "Duplicate",
  stale_candidate: "Stale",
  none: "Other",
};

export function resolveNotificationConfig(
  config?: ConfigPayload | null
): NotificationIntelligenceControlConfig {
  return {
    ...DEFAULT_NOTIFICATION_CONFIG,
    ...(config?.notifications ?? {}),
    categoryWeights: {
      ...DEFAULT_NOTIFICATION_CONFIG.categoryWeights,
      ...(config?.notifications?.categoryWeights ?? {}),
    },
  };
}

function pct(r: number): string {
  return `${(Math.max(0, Math.min(1, r)) * 100).toFixed(1)}%`;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-3">
      <p className="text-[11px] text-[var(--text-secondary)]">{label}</p>
      <p className="mt-1 text-lg font-medium text-[var(--text-primary)]">{value}</p>
    </div>
  );
}

export function NotificationIntelligenceSection({
  data,
  range,
  loading,
  error,
  onRangeChange,
  onRefresh,
  draftConfig,
  fieldErrors,
  onChange,
}: Props) {
  const cfg = resolveNotificationConfig(draftConfig);

  const patch = (partial: Partial<NotificationIntelligenceControlConfig>) =>
    onChange((prev) => ({
      ...prev,
      notifications: { ...resolveNotificationConfig(prev), ...partial },
    }));

  const num = (v: string, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  return (
    <div className="space-y-5">
      {cfg.globalPaused && (
        <AlertBanner
          tone="warning"
          title="Proactive notifications are paused"
          message="Publish to apply. User-scheduled reminders and essential alerts keep working."
        />
      )}

      <SectionCard
        title="Delivery & Engagement"
        description="Privacy-safe aggregate outcomes. No notification content or user identifiers are stored."
        actions={
          <>
            <select
              aria-label="Range"
              className={inputClassName()}
              value={range}
              onChange={(e) => onRangeChange(e.target.value as NotificationsRange)}
            >
              {RANGES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onRefresh}
              className="min-h-[44px] rounded-lg border border-[var(--border-strong)] px-3 text-xs cursor-pointer"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </>
        }
      >
        {error && <AlertBanner tone="danger" title="Metrics unavailable" message={error} />}
        {!data && !error && (
          <p className="text-xs text-[var(--text-secondary)]">
            {loading ? "Loading metrics…" : "No data yet."}
          </p>
        )}
        {data && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric label="Delivered" value={String(data.totals.posted)} />
              <Metric label="Open rate" value={pct(data.totals.openRate)} />
              <Metric label="Dismissal rate" value={pct(data.totals.dismissalRate)} />
              <Metric label="Suppressed" value={String(data.totals.suppressed)} />
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">By category</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[var(--text-secondary)]">
                      <th className="py-1 pr-3">Domain</th>
                      <th className="pr-3">Delivered</th>
                      <th className="pr-3">Open rate</th>
                      <th className="pr-3">Dismissed</th>
                      <th>Suppressed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byDomain.map((d) => (
                      <tr key={d.domain} className="border-t border-[var(--border-subtle)]">
                        <td className="py-1 pr-3">{d.label}</td>
                        <td className="pr-3">{d.posted}</td>
                        <td className="pr-3">{pct(d.openRate)}</td>
                        <td className="pr-3">{d.dismissed}</td>
                        <td>{d.suppressed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                Why notifications were held back
              </h3>
              {data.suppressionBreakdown.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No suppressions recorded.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {data.suppressionBreakdown.map((s) => (
                    <StatusBadge key={s.reason}>
                      {SUPPRESSION_LABELS[s.reason] ?? s.reason}: {s.count}
                    </StatusBadge>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Notification Policy"
        description="Changes go through the normal validate, publish, and rollback workflow."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Pause proactive notifications">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={cfg.globalPaused}
                onChange={(e) => patch({ globalPaused: e.target.checked })}
              />
              Globally paused
            </label>
          </FormField>
          <FormField label="Pause reason" error={fieldErrors["notifications.pausedReason"]}>
            <input
              className={inputClassName(Boolean(fieldErrors["notifications.pausedReason"]))}
              maxLength={240}
              value={cfg.pausedReason}
              onChange={(e) => patch({ pausedReason: e.target.value })}
            />
          </FormField>
          <FormField label="Movies & TV notifications">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={cfg.moviesTvNotificationsEnabled}
                onChange={(e) => patch({ moviesTvNotificationsEnabled: e.target.checked })}
              />
              Enabled
            </label>
          </FormField>
          <FormField label="Timing personalisation">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={cfg.timingPersonalizationEnabled}
                onChange={(e) => patch({ timingPersonalizationEnabled: e.target.checked })}
              />
              Learn best delivery windows
            </label>
          </FormField>
          <FormField label="Daily proactive cap (0–10)">
            <input
              type="number"
              min={0}
              max={10}
              className={inputClassName()}
              value={cfg.defaultDailyTier3Cap}
              onChange={(e) => patch({ defaultDailyTier3Cap: num(e.target.value, cfg.defaultDailyTier3Cap) })}
            />
          </FormField>
          <FormField label="Minimum spacing (seconds)">
            <input
              type="number"
              min={300}
              max={604800}
              className={inputClassName()}
              value={cfg.minTier3SpacingSeconds}
              onChange={(e) => patch({ minTier3SpacingSeconds: num(e.target.value, cfg.minTier3SpacingSeconds) })}
            />
          </FormField>
          <FormField label="Same-title cooldown (seconds)">
            <input
              type="number"
              min={3600}
              max={2592000}
              className={inputClassName()}
              value={cfg.moviesNudgeCooldownSeconds}
              onChange={(e) =>
                patch({ moviesNudgeCooldownSeconds: num(e.target.value, cfg.moviesNudgeCooldownSeconds) })
              }
            />
          </FormField>
          <FormField label="Relevance threshold (0–1)">
            <input
              type="number"
              step={0.05}
              min={0}
              max={1}
              className={inputClassName()}
              value={cfg.minRelevanceThreshold}
              onChange={(e) => patch({ minRelevanceThreshold: num(e.target.value, cfg.minRelevanceThreshold) })}
            />
          </FormField>
          <FormField label="Fatigue cooldown multiplier (1–5)">
            <input
              type="number"
              step={0.1}
              min={1}
              max={5}
              className={inputClassName()}
              value={cfg.fatigueCooldownMultiplier}
              onChange={(e) =>
                patch({ fatigueCooldownMultiplier: num(e.target.value, cfg.fatigueCooldownMultiplier) })
              }
            />
          </FormField>
        </div>
      </SectionCard>
    </div>
  );
}
