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
  InfoTooltip,
  SectionCard,
  StatusBadge,
  ToggleSwitch,
  formatDurationHuman,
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
  minTier3SpacingSeconds: 21600,
  moviesNudgeCooldownSeconds: 64800,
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

const RANGE_OPTIONS: Array<{ value: NotificationsRange; label: string; shortLabel: string }> = [
  { value: "24h", label: "24 Hours", shortLabel: "24h" },
  { value: "4d", label: "4 Days", shortLabel: "4d" },
  { value: "7d", label: "7 Days", shortLabel: "7d" },
  { value: "30d", label: "30 Days", shortLabel: "30d" },
];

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

function Metric({ label, value, tooltip }: { label: string; value: string; tooltip: string }) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
      <div className="flex items-center justify-between gap-1">
        <p className="text-[11px] text-[var(--text-secondary)]">{label}</p>
        <InfoTooltip label={`About ${label}`} text={tooltip} />
      </div>
      <p className="mt-1 text-xl font-semibold text-[var(--text-primary)] tracking-tight">{value}</p>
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
    <div className="space-y-6">
      {cfg.globalPaused && (
        <AlertBanner
          tone="warning"
          title="Proactive notifications are paused"
          message="Publish Changes to apply. User-scheduled reminders and essential alerts always keep working."
        />
      )}

      <SectionCard
        title="Delivery & Engagement"
        description="Privacy-safe aggregate outcomes for proactive notifications. No notification text or user identifiers are stored."
        tooltip="Tracks how often proactive digests and discovery nudges are delivered, opened, dismissed, or held back by anti-fatigue rules."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Notification metrics period"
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
              onClick={onRefresh}
              disabled={loading}
              className="min-h-[38px] sm:min-h-[32px] rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        }
      >
        {error && <AlertBanner tone="danger" title="Metrics unavailable" message={error} />}
        {!data && !error && (
          <p className="text-xs text-[var(--text-secondary)]">
            {loading ? "Loading metrics…" : "No notification metrics recorded yet."}
          </p>
        )}
        {data && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric
                label="Delivered"
                value={data.totals.posted.toLocaleString("en-US")}
                tooltip="Total proactive notifications posted to user devices during this window."
              />
              <Metric
                label="Open rate"
                value={pct(data.totals.openRate)}
                tooltip="Percentage of delivered proactive notifications that users tapped to open."
              />
              <Metric
                label="Dismissal rate"
                value={pct(data.totals.dismissalRate)}
                tooltip="Percentage of delivered notifications swiped away without opening. High dismissal triggers fatigue cooldown."
              />
              <Metric
                label="Suppressed"
                value={data.totals.suppressed.toLocaleString("en-US")}
                tooltip="Candidate notifications held back by daily caps, quiet hours, low relevance, or fatigue limits."
              />
            </div>

            <div>
              <h3 className="mb-2.5 text-xs font-semibold text-[var(--text-primary)]">
                Delivery by category
              </h3>
              {/* Mobile stacked cards (<640px) */}
              <div className="space-y-2 sm:hidden">
                {data.byDomain.map((d) => (
                  <div
                    key={d.domain}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">{d.label}</span>
                      <StatusBadge tone="neutral">{pct(d.openRate)} open</StatusBadge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px] text-[var(--text-secondary)]">
                      <div>
                        <span className="text-[var(--text-tertiary)] block">Delivered</span>
                        <span className="font-semibold text-[var(--text-primary)]">{d.posted}</span>
                      </div>
                      <div>
                        <span className="text-[var(--text-tertiary)] block">Dismissed</span>
                        <span className="font-semibold text-[var(--text-primary)]">{d.dismissed}</span>
                      </div>
                      <div>
                        <span className="text-[var(--text-tertiary)] block">Suppressed</span>
                        <span className="font-semibold text-[var(--text-primary)]">{d.suppressed}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {/* Desktop/tablet table (sm+) */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                      <th className="py-2 pr-3 font-medium">Category</th>
                      <th className="py-2 pr-3 font-medium">Delivered</th>
                      <th className="py-2 pr-3 font-medium">Open rate</th>
                      <th className="py-2 pr-3 font-medium">Dismissed</th>
                      <th className="py-2 font-medium">Suppressed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byDomain.map((d) => (
                      <tr key={d.domain} className="border-t border-[var(--border-subtle)]">
                        <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{d.label}</td>
                        <td className="py-2 pr-3">{d.posted}</td>
                        <td className="py-2 pr-3">{pct(d.openRate)}</td>
                        <td className="py-2 pr-3">{d.dismissed}</td>
                        <td className="py-2">{d.suppressed}</td>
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
        title="Notification Policy & Anti-Fatigue Rules"
        description="Control proactive Tier-3 digests and discovery nudges. User-scheduled reminders (Tier-1) and system alerts (Tier-2) are never blocked here."
        tooltip="Changes go through the standard Review & Publish workflow and can be rolled back from Published Changes."
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ToggleSwitch
              id="field-notifications.globalPaused"
              checked={cfg.globalPaused}
              onChange={(checked) =>
                patch({ globalPaused: checked, pausedReason: checked ? cfg.pausedReason : "" })
              }
              label="Pause proactive notifications"
              description="Emergency kill switch for all Tier-3 digests and nudges."
              tooltip="User-set reminders and download completion alerts stay unaffected."
            />
            <ToggleSwitch
              id="field-notifications.moviesTvNotificationsEnabled"
              checked={cfg.moviesTvNotificationsEnabled}
              onChange={(checked) => patch({ moviesTvNotificationsEnabled: checked })}
              label="Movies & TV nudges"
              description="Allow proactive watch-next and new-release nudges."
              tooltip="Disable if you want only Inbox/Collection digests without Movies & TV nudges."
            />
            <ToggleSwitch
              id="field-notifications.timingPersonalizationEnabled"
              checked={cfg.timingPersonalizationEnabled}
              onChange={(checked) => patch({ timingPersonalizationEnabled: checked })}
              label="Timing personalization"
              description="Defer nudges until the user's most responsive local hours."
              tooltip="Learned 100% on-device from past open times; never leaves the phone."
            />
          </div>

          {cfg.globalPaused && (
            <FormField
              label="Pause reason (optional)"
              htmlFor="field-notifications.pausedReason"
              error={fieldErrors["notifications.pausedReason"]}
              helperText="Recorded in Activity Log (up to 240 characters)."
            >
              <input
                id="field-notifications.pausedReason"
                className={inputClassName(Boolean(fieldErrors["notifications.pausedReason"]))}
                maxLength={240}
                placeholder="e.g. Pausing nudges during release rollout"
                value={cfg.pausedReason}
                onChange={(e) => patch({ pausedReason: e.target.value })}
              />
            </FormField>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 pt-2">
            <FormField
              label="Daily proactive cap (0–10)"
              htmlFor="field-notifications.defaultDailyTier3Cap"
              tooltip="Maximum number of proactive Tier-3 notifications a device can show per day."
              helperText="Recommended: 1–3 per day to avoid notification fatigue."
            >
              <input
                id="field-notifications.defaultDailyTier3Cap"
                type="number"
                min={0}
                max={10}
                className={`${inputClassName()} font-mono-meta`}
                value={cfg.defaultDailyTier3Cap}
                onChange={(e) =>
                  patch({ defaultDailyTier3Cap: num(e.target.value, cfg.defaultDailyTier3Cap) })
                }
              />
            </FormField>

            <FormField
              label="Minimum spacing (seconds)"
              htmlFor="field-notifications.minTier3SpacingSeconds"
              tooltip="Minimum wait time between any two proactive notifications on the same device."
              helperText={`Currently ${formatDurationHuman(cfg.minTier3SpacingSeconds)} between nudges (300–604,800s).`}
            >
              <input
                id="field-notifications.minTier3SpacingSeconds"
                type="number"
                min={300}
                max={604800}
                className={`${inputClassName()} font-mono-meta`}
                value={cfg.minTier3SpacingSeconds}
                onChange={(e) =>
                  patch({ minTier3SpacingSeconds: num(e.target.value, cfg.minTier3SpacingSeconds) })
                }
              />
            </FormField>

            <FormField
              label="Same-title cooldown (seconds)"
              htmlFor="field-notifications.moviesNudgeCooldownSeconds"
              tooltip="Prevents nudging a user about the same movie or series again before this cooldown expires."
              helperText={`Currently ${formatDurationHuman(cfg.moviesNudgeCooldownSeconds)} per title (3,600–2,592,000s).`}
            >
              <input
                id="field-notifications.moviesNudgeCooldownSeconds"
                type="number"
                min={3600}
                max={2592000}
                className={`${inputClassName()} font-mono-meta`}
                value={cfg.moviesNudgeCooldownSeconds}
                onChange={(e) =>
                  patch({
                    moviesNudgeCooldownSeconds: num(
                      e.target.value,
                      cfg.moviesNudgeCooldownSeconds
                    ),
                  })
                }
              />
            </FormField>

            <FormField
              label="Relevance threshold (0–1)"
              htmlFor="field-notifications.minRelevanceThreshold"
              tooltip="Minimum predicted relevance score required to send a notification. Higher = fewer, more targeted notifications."
              helperText={`Blocks candidates scoring below ${Math.round(cfg.minRelevanceThreshold * 100)}%.`}
            >
              <input
                id="field-notifications.minRelevanceThreshold"
                type="number"
                step={0.05}
                min={0}
                max={1}
                className={`${inputClassName()} font-mono-meta`}
                value={cfg.minRelevanceThreshold}
                onChange={(e) =>
                  patch({ minRelevanceThreshold: num(e.target.value, cfg.minRelevanceThreshold) })
                }
              />
            </FormField>

            <FormField
              label="Fatigue cooldown multiplier (1–5)"
              htmlFor="field-notifications.fatigueCooldownMultiplier"
              tooltip="Multiplies spacing cooldown automatically when a user repeatedly dismisses notifications without opening them."
              helperText={`${cfg.fatigueCooldownMultiplier.toFixed(1)}× longer cooldown after dismissals.`}
            >
              <input
                id="field-notifications.fatigueCooldownMultiplier"
                type="number"
                step={0.1}
                min={1}
                max={5}
                className={`${inputClassName()} font-mono-meta`}
                value={cfg.fatigueCooldownMultiplier}
                onChange={(e) =>
                  patch({
                    fatigueCooldownMultiplier: num(e.target.value, cfg.fatigueCooldownMultiplier),
                  })
                }
              />
            </FormField>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
