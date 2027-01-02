"use client";

import React from "react";
import { formatDateTime } from "@/lib/control-centre/format-datetime";
import {
  POSTED_TO_OS_TOOLTIP,
  SUPPRESSION_GROUP_META,
  formatNotificationCategoryLabel,
  formatNotificationDomainLabel,
  formatNotificationSuppressionReasonLabel,
  getNotificationCategoryStatus,
  getNotificationDomainStatus,
  groupNotificationSuppressions,
  resolvePostedToOsCount,
} from "@/lib/control-centre/notifications";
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
  dailyTier3Cap: 4,
  dailyMoviesTvCap: 3,
  dailyInboxCap: 2,
  minMoviesTvSpacingSeconds: 14400,
  minInboxSpacingSeconds: 21600,
  globalAntiBurstSpacingSeconds: 7200,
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
  { value: "24h", label: "Today (UTC)", shortLabel: "Today" },
  { value: "4d", label: "4 Days", shortLabel: "4d" },
  { value: "7d", label: "7 Days", shortLabel: "7d" },
  { value: "30d", label: "30 Days", shortLabel: "30d" },
];

const SUPPRESSION_LABELS: Record<string, string> = {
  fatigue_cap: "Fatigue limit",
  daily_cap: "Daily cap reached",
  category_daily_cap: "Category daily cap",
  spacing_cooldown: "Too soon after last",
  category_spacing_cooldown: "Category spacing cooldown",
  global_anti_burst: "Global anti-burst limit",
  entity_cooldown: "Title cooldown",
  quiet_hours: "Quiet hours",
  low_relevance: "Low relevance",
  already_completed: "Already completed",
  muted_or_hidden: "Muted or hidden",
  permission_denied: "OS permission off",
  os_permission_denied: "OS permission denied",
  channel_disabled: "Channel disabled",
  user_toggle_disabled: "User toggle off",
  admin_disabled: "Admin disabled",
  missing_push_token: "Missing push token",
  global_paused: "Globally paused",
  feature_disabled: "Feature disabled",
  domain_disabled: "Domain disabled",
  timing_deferred: "Deferred for better time",
  candidate_expired: "Candidate expired",
  duplicate_recent: "Duplicate recent",
  stale_candidate: "Stale candidate",
  unspecified: "Unspecified",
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

function pct(r: number | null | undefined, denominator?: number | null): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return "—";
  if (denominator !== undefined && denominator !== null && denominator <= 0) return "—";
  return `${(Math.max(0, r) * 100).toFixed(1)}%`;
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
  publishedConfig,
  fieldErrors,
  onChange,
}: Props) {
  const cfg = resolveNotificationConfig(draftConfig);
  const livePaused =
    publishedConfig?.notifications?.globalPaused !== undefined
      ? Boolean(publishedConfig.notifications.globalPaused)
      : Boolean(data?.globalPaused);
  const livePausedReason =
    publishedConfig?.notifications?.globalPaused !== undefined
      ? publishedConfig.notifications.pausedReason ?? ""
      : data?.pausedReason ?? "";
  const pauseChanged = Boolean(cfg.globalPaused) !== Boolean(livePaused);
  const matchingData = data?.range === range ? data : null;
  const domainLabelMap = new Map<string, string>(
    (matchingData?.byDomain ?? []).map((d) => [d.domain, d.label])
  );

  const patch = (partial: Partial<NotificationIntelligenceControlConfig>) =>
    onChange((prev) => ({
      ...prev,
      notifications: { ...resolveNotificationConfig(prev), ...partial },
    }));

  const num = (v: string, fallback: number) => {
    if (v.trim() === "") return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  return (
    <div className="space-y-6">
      {livePaused && (
        <AlertBanner
          tone="warning"
          title="Proactive notifications are currently paused live"
          message={
            livePausedReason
              ? `Reason: ${livePausedReason}. User-scheduled reminders and essential alerts always keep working.`
              : "User-scheduled reminders and essential alerts always keep working."
          }
        />
      )}

      {pauseChanged && (
        <AlertBanner
          tone="info"
          title="Unpublished notification pause change"
          message={
            cfg.globalPaused
              ? "Your draft will pause proactive (Tier-3) notifications once published."
              : "Your draft will resume proactive (Tier-3) notifications once published."
          }
        />
      )}

      {(matchingData?.stale || matchingData?.quotaDegraded) && (
        <AlertBanner
          tone="warning"
          title="Showing cached notification snapshot"
          message="The backend served a cached snapshot while refreshing or throttling upstream storage. Metrics shown reflect the most recent available snapshot."
        />
      )}

      <SectionCard
        title="OS Posting & Engagement"
        description={
          matchingData
            ? `Privacy-safe aggregate outcomes · Updated ${formatDateTime(matchingData.generatedAt)}`
            : "Privacy-safe aggregate outcomes for proactive notifications. No notification text or user identifiers are stored."
        }
        tooltip="Tracks how often proactive digests and discovery nudges are posted to the Android OS, opened, dismissed, or held back by anti-fatigue rules."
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
        {!matchingData && !error && (
          <p className="text-xs text-[var(--text-secondary)]">
            {loading ? "Loading metrics…" : "No notification metrics recorded yet."}
          </p>
        )}
        {matchingData && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric
                label="Posted to OS"
                value={resolvePostedToOsCount(matchingData.totals).toLocaleString("en-US")}
                tooltip={POSTED_TO_OS_TOOLTIP}
              />
              <Metric
                label="Open rate"
                value={pct(matchingData.totals.openRate, resolvePostedToOsCount(matchingData.totals))}
                tooltip="Percentage of proactive notifications posted to OS that users tapped to open (or engaged positively)."
              />
              <Metric
                label="Dismissal rate"
                value={pct(matchingData.totals.dismissalRate, resolvePostedToOsCount(matchingData.totals))}
                tooltip="Percentage of notifications posted to OS that were swiped away without opening. High dismissal triggers fatigue cooldown."
              />
              <Metric
                label="Suppressed"
                value={matchingData.totals.suppressed.toLocaleString("en-US")}
                tooltip="Candidate notifications held back by daily caps, quiet hours, low relevance, or fatigue limits."
              />
            </div>

            <div>
              <h3 className="mb-2.5 text-xs font-semibold text-[var(--text-primary)]">
                Posted to OS by domain
              </h3>
              {/* Mobile stacked cards (<640px) */}
              <div className="space-y-2 sm:hidden">
                {matchingData.byDomain.map((d) => {
                  const postedCount = resolvePostedToOsCount(d);
                  return (
                  <div
                    key={d.domain}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--text-primary)]">{d.label}</span>
                        {(() => {
                          const badge = getNotificationDomainStatus(d.domain);
                          return badge ? <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge> : null;
                        })()}
                      </div>
                      <StatusBadge tone="neutral">{pct(d.openRate, postedCount)} open</StatusBadge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px] text-[var(--text-secondary)]">
                      <div>
                        <span className="text-[var(--text-tertiary)] block">Posted to OS</span>
                        <span className="font-semibold text-[var(--text-primary)]">{postedCount.toLocaleString("en-US")}</span>
                      </div>
                      <div>
                        <span className="text-[var(--text-tertiary)] block">Dismissed</span>
                        <span className="font-semibold text-[var(--text-primary)]">{d.dismissed.toLocaleString("en-US")}</span>
                      </div>
                      <div>
                        <span className="text-[var(--text-tertiary)] block">Suppressed</span>
                        <span className="font-semibold text-[var(--text-primary)]">{d.suppressed.toLocaleString("en-US")}</span>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
              {/* Desktop/tablet table (sm+) */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                      <th className="py-2 pr-3 font-medium">Domain</th>
                      <th className="py-2 pr-3 font-medium">Posted to OS</th>
                      <th className="py-2 pr-3 font-medium">Open rate</th>
                      <th className="py-2 pr-3 font-medium">Dismissed</th>
                      <th className="py-2 font-medium">Suppressed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matchingData.byDomain.map((d) => {
                      const domainBadge = getNotificationDomainStatus(d.domain);
                      const postedCount = resolvePostedToOsCount(d);
                      return (
                        <tr key={d.domain} className="border-t border-[var(--border-subtle)]">
                          <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <span>{d.label}</span>
                              {domainBadge && (
                                <StatusBadge tone={domainBadge.tone}>{domainBadge.label}</StatusBadge>
                              )}
                            </span>
                          </td>
                          <td className="py-2 pr-3">{postedCount.toLocaleString("en-US")}</td>
                          <td className="py-2 pr-3">{pct(d.openRate, postedCount)}</td>
                          <td className="py-2 pr-3">{d.dismissed.toLocaleString("en-US")}</td>
                          <td className="py-2">{d.suppressed.toLocaleString("en-US")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {matchingData.byCategory.length > 0 && (
              <div>
                <h3 className="mb-2.5 text-xs font-semibold text-[var(--text-primary)]">
                  Posted to OS by category
                </h3>
                {/* Mobile stacked cards (<640px) */}
                <div className="space-y-2 sm:hidden">
                  {matchingData.byCategory.map((c) => {
                    const postedCount = resolvePostedToOsCount(c);
                    return (
                    <div
                      key={c.category}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {formatNotificationCategoryLabel(c.category)}
                          </span>
                          {(() => {
                            const badge = getNotificationCategoryStatus(c.category);
                            return badge ? <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge> : null;
                          })()}
                        </div>
                        <StatusBadge tone="neutral">{pct(c.openRate, postedCount)} open</StatusBadge>
                      </div>
                      <p className="text-[11px] text-[var(--text-tertiary)]">
                        {formatNotificationDomainLabel(c.domain, domainLabelMap)}
                      </p>
                      <div className="grid grid-cols-3 gap-2 text-[11px] text-[var(--text-secondary)]">
                        <div>
                          <span className="text-[var(--text-tertiary)] block">Posted to OS</span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {postedCount.toLocaleString("en-US")}
                          </span>
                        </div>
                        <div>
                          <span className="text-[var(--text-tertiary)] block">Dismissed</span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {c.dismissed.toLocaleString("en-US")}
                          </span>
                        </div>
                        <div>
                          <span className="text-[var(--text-tertiary)] block">Held back</span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {c.suppressed.toLocaleString("en-US")}
                          </span>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
                {/* Desktop/tablet table (sm+) */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                        <th className="py-2 pr-3 font-medium">Category</th>
                        <th className="py-2 pr-3 font-medium">Domain</th>
                        <th className="py-2 pr-3 font-medium">Posted to OS</th>
                        <th className="py-2 pr-3 font-medium">Open rate</th>
                        <th className="py-2 pr-3 font-medium">Dismissed</th>
                        <th className="py-2 font-medium">Held back</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matchingData.byCategory.map((c) => {
                        const catBadge = getNotificationCategoryStatus(c.category);
                        const postedCount = resolvePostedToOsCount(c);
                        return (
                          <tr key={c.category} className="border-t border-[var(--border-subtle)]">
                            <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">
                              <span className="inline-flex flex-wrap items-center gap-1.5">
                                <span>{formatNotificationCategoryLabel(c.category)}</span>
                                {catBadge && (
                                  <StatusBadge tone={catBadge.tone}>{catBadge.label}</StatusBadge>
                                )}
                              </span>
                            </td>
                            <td className="py-2 pr-3 text-[var(--text-secondary)]">
                              {formatNotificationDomainLabel(c.domain, domainLabelMap)}
                            </td>
                            <td className="py-2 pr-3">{postedCount.toLocaleString("en-US")}</td>
                            <td className="py-2 pr-3">{pct(c.openRate, postedCount)}</td>
                            <td className="py-2 pr-3">{c.dismissed.toLocaleString("en-US")}</td>
                            <td className="py-2">{c.suppressed.toLocaleString("en-US")}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div>
              <h3 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                Why notifications were held back
              </h3>
              {matchingData.suppressionBreakdown.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No suppressions recorded.</p>
              ) : (
                <div className="space-y-3">
                  {groupNotificationSuppressions(
                    matchingData.suppressionBreakdown,
                    matchingData.suppressionGroups
                  ).map((grp) => {
                    const meta = SUPPRESSION_GROUP_META.find((m) => m.group === grp.group);
                    return (
                      <div
                        key={grp.group}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-semibold text-[var(--text-primary)]">
                              {grp.label}
                            </span>
                            {meta?.description && (
                              <p className="text-[11px] text-[var(--text-tertiary)]">
                                {meta.description}
                              </p>
                            )}
                          </div>
                          <StatusBadge tone={meta?.tone ?? "neutral"}>
                            {grp.count.toLocaleString("en-US")}
                          </StatusBadge>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {grp.reasons.map((s) => (
                            <StatusBadge key={s.reason}>
                              {SUPPRESSION_LABELS[s.reason] ?? formatNotificationSuppressionReasonLabel(s.reason)}: {s.count.toLocaleString("en-US")}
                            </StatusBadge>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3 py-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)] space-y-1">
              <p className="font-semibold text-[var(--text-primary)]">
                Measurement, delivery &amp; policy scope
              </p>
              <p>
                Notifications are dispatched 100% locally on Android (no server-side FCM push).{" "}
                &ldquo;Posted to OS&rdquo; counts client-reported local handoffs to Android
                NotificationManager, not verified user attention or views. Collections notifications
                are not yet implemented, Helpful Tips are off by default (opt-in), and published
                policy ceiling fields apply on Android builds that parse them (older APKs fall back
                to built-in defaults).
              </p>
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
              label="Watch Tab nudges"
              description="Allow proactive watch-next and new-release nudges."
              tooltip="Disable if you want only Inbox/Collection digests without Watch Tab nudges."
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
              label="Daily Tier-3 cap (ceiling, 0–20)"
              htmlFor="field-notifications.dailyTier3Cap"
              error={fieldErrors["notifications.dailyTier3Cap"]}
              tooltip="Aligned server ceiling for total proactive Tier-3 notifications per device per day."
              helperText="Applies on updated Android builds alongside category caps."
            >
              <input
                id="field-notifications.dailyTier3Cap"
                type="number"
                min={0}
                max={20}
                className={`${inputClassName(Boolean(fieldErrors["notifications.dailyTier3Cap"]))} font-mono-meta`}
                value={cfg.dailyTier3Cap ?? cfg.defaultDailyTier3Cap}
                onChange={(e) =>
                  patch({
                    dailyTier3Cap: num(e.target.value, cfg.dailyTier3Cap ?? cfg.defaultDailyTier3Cap),
                  })
                }
              />
            </FormField>

            <FormField
              label="Daily Movies & TV cap (0–10)"
              htmlFor="field-notifications.dailyMoviesTvCap"
              error={fieldErrors["notifications.dailyMoviesTvCap"]}
              tooltip="Maximum Watch Tab proactive nudges allowed per device per day."
              helperText="Prevents discovery nudges from crowding out Inbox digests."
            >
              <input
                id="field-notifications.dailyMoviesTvCap"
                type="number"
                min={0}
                max={10}
                className={`${inputClassName(Boolean(fieldErrors["notifications.dailyMoviesTvCap"]))} font-mono-meta`}
                value={cfg.dailyMoviesTvCap ?? 1}
                onChange={(e) =>
                  patch({ dailyMoviesTvCap: num(e.target.value, cfg.dailyMoviesTvCap ?? 1) })
                }
              />
            </FormField>

            <FormField
              label="Daily Inbox cap (0–10)"
              htmlFor="field-notifications.dailyInboxCap"
              error={fieldErrors["notifications.dailyInboxCap"]}
              tooltip="Maximum Inbox digest and helpful-tip notifications allowed per device per day."
              helperText="Recommended: 1 per day."
            >
              <input
                id="field-notifications.dailyInboxCap"
                type="number"
                min={0}
                max={10}
                className={`${inputClassName(Boolean(fieldErrors["notifications.dailyInboxCap"]))} font-mono-meta`}
                value={cfg.dailyInboxCap ?? 1}
                onChange={(e) =>
                  patch({ dailyInboxCap: num(e.target.value, cfg.dailyInboxCap ?? 1) })
                }
              />
            </FormField>

            <FormField
              label="Min Movies & TV spacing (seconds)"
              htmlFor="field-notifications.minMoviesTvSpacingSeconds"
              error={fieldErrors["notifications.minMoviesTvSpacingSeconds"]}
              tooltip="Minimum wait time between two Watch Tab proactive notifications."
              helperText={`Currently ${formatDurationHuman(cfg.minMoviesTvSpacingSeconds ?? 64800)} (300–604,800s).`}
            >
              <input
                id="field-notifications.minMoviesTvSpacingSeconds"
                type="number"
                min={300}
                max={604800}
                className={`${inputClassName(Boolean(fieldErrors["notifications.minMoviesTvSpacingSeconds"]))} font-mono-meta`}
                value={cfg.minMoviesTvSpacingSeconds ?? 64800}
                onChange={(e) =>
                  patch({
                    minMoviesTvSpacingSeconds: num(
                      e.target.value,
                      cfg.minMoviesTvSpacingSeconds ?? 64800
                    ),
                  })
                }
              />
            </FormField>

            <FormField
              label="Min Inbox spacing (seconds)"
              htmlFor="field-notifications.minInboxSpacingSeconds"
              error={fieldErrors["notifications.minInboxSpacingSeconds"]}
              tooltip="Minimum wait time between two Inbox proactive notifications."
              helperText={`Currently ${formatDurationHuman(cfg.minInboxSpacingSeconds ?? 43200)} (300–604,800s).`}
            >
              <input
                id="field-notifications.minInboxSpacingSeconds"
                type="number"
                min={300}
                max={604800}
                className={`${inputClassName(Boolean(fieldErrors["notifications.minInboxSpacingSeconds"]))} font-mono-meta`}
                value={cfg.minInboxSpacingSeconds ?? 43200}
                onChange={(e) =>
                  patch({
                    minInboxSpacingSeconds: num(
                      e.target.value,
                      cfg.minInboxSpacingSeconds ?? 43200
                    ),
                  })
                }
              />
            </FormField>

            <FormField
              label="Global anti-burst spacing (seconds)"
              htmlFor="field-notifications.globalAntiBurstSpacingSeconds"
              error={fieldErrors["notifications.globalAntiBurstSpacingSeconds"]}
              tooltip="Minimum gap enforced between any two proactive notifications across all categories."
              helperText={`Currently ${formatDurationHuman(cfg.globalAntiBurstSpacingSeconds ?? 10800)} (0–86,400s).`}
            >
              <input
                id="field-notifications.globalAntiBurstSpacingSeconds"
                type="number"
                min={0}
                max={86400}
                className={`${inputClassName(Boolean(fieldErrors["notifications.globalAntiBurstSpacingSeconds"]))} font-mono-meta`}
                value={cfg.globalAntiBurstSpacingSeconds ?? 10800}
                onChange={(e) =>
                  patch({
                    globalAntiBurstSpacingSeconds: num(
                      e.target.value,
                      cfg.globalAntiBurstSpacingSeconds ?? 10800
                    ),
                  })
                }
              />
            </FormField>

            <FormField
              label="Default daily proactive cap (legacy, 0–10)"
              htmlFor="field-notifications.defaultDailyTier3Cap"
              error={fieldErrors["notifications.defaultDailyTier3Cap"]}
              tooltip="Legacy fallback cap for older Android builds that do not yet read dailyTier3Cap."
              helperText="Recommended: 1–3 per day to avoid notification fatigue."
            >
              <input
                id="field-notifications.defaultDailyTier3Cap"
                type="number"
                min={0}
                max={10}
                className={`${inputClassName(Boolean(fieldErrors["notifications.defaultDailyTier3Cap"]))} font-mono-meta`}
                value={cfg.defaultDailyTier3Cap}
                onChange={(e) =>
                  patch({ defaultDailyTier3Cap: num(e.target.value, cfg.defaultDailyTier3Cap) })
                }
              />
            </FormField>

            <FormField
              label="Minimum spacing (legacy, seconds)"
              htmlFor="field-notifications.minTier3SpacingSeconds"
              error={fieldErrors["notifications.minTier3SpacingSeconds"]}
              tooltip="Minimum wait time between any two proactive notifications on older Android builds."
              helperText={`Currently ${formatDurationHuman(cfg.minTier3SpacingSeconds)} between nudges (300–604,800s).`}
            >
              <input
                id="field-notifications.minTier3SpacingSeconds"
                type="number"
                min={300}
                max={604800}
                className={`${inputClassName(Boolean(fieldErrors["notifications.minTier3SpacingSeconds"]))} font-mono-meta`}
                value={cfg.minTier3SpacingSeconds}
                onChange={(e) =>
                  patch({ minTier3SpacingSeconds: num(e.target.value, cfg.minTier3SpacingSeconds) })
                }
              />
            </FormField>

            <FormField
              label="Watch Tab nudge cooldown (seconds)"
              htmlFor="field-notifications.moviesNudgeCooldownSeconds"
              error={fieldErrors["notifications.moviesNudgeCooldownSeconds"]}
              tooltip="Cooldown enforced across Watch Tab nudges on-device before another proactive Watch Tab notification can post."
              helperText={`Applies across Watch Tab nudges on-device; currently ${formatDurationHuman(cfg.moviesNudgeCooldownSeconds)} (3,600–2,592,000s).`}
            >
              <input
                id="field-notifications.moviesNudgeCooldownSeconds"
                type="number"
                min={3600}
                max={2592000}
                className={`${inputClassName(Boolean(fieldErrors["notifications.moviesNudgeCooldownSeconds"]))} font-mono-meta`}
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
              error={fieldErrors["notifications.minRelevanceThreshold"]}
              tooltip="Minimum predicted relevance score required to send a notification. Higher = fewer, more targeted notifications."
              helperText={`Blocks candidates scoring below ${Math.round(cfg.minRelevanceThreshold * 100)}%.`}
            >
              <input
                id="field-notifications.minRelevanceThreshold"
                type="number"
                step={0.05}
                min={0}
                max={1}
                className={`${inputClassName(Boolean(fieldErrors["notifications.minRelevanceThreshold"]))} font-mono-meta`}
                value={cfg.minRelevanceThreshold}
                onChange={(e) =>
                  patch({ minRelevanceThreshold: num(e.target.value, cfg.minRelevanceThreshold) })
                }
              />
            </FormField>

            <FormField
              label="Fatigue cooldown multiplier (1–5)"
              htmlFor="field-notifications.fatigueCooldownMultiplier"
              error={fieldErrors["notifications.fatigueCooldownMultiplier"]}
              tooltip="Multiplies spacing cooldown automatically when a user repeatedly dismisses notifications without opening them."
              helperText={`${cfg.fatigueCooldownMultiplier.toFixed(1)}× longer cooldown after dismissals.`}
            >
              <input
                id="field-notifications.fatigueCooldownMultiplier"
                type="number"
                step={0.1}
                min={1}
                max={5}
                className={`${inputClassName(Boolean(fieldErrors["notifications.fatigueCooldownMultiplier"]))} font-mono-meta`}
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
