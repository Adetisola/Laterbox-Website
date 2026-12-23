import { formatStorageBackendLabel } from "./ei-metrics.ts";
import { resolvePostedToOsCount } from "./notifications.ts";
import type {
  WatchRetentionBreakdownItem,
  WatchRetentionCohortCell,
  WatchRetentionCohortRow,
  WatchRetentionColdVsWarmBucket,
  WatchRetentionDataQuality,
  WatchRetentionExperimentArm,
  WatchRetentionExperimentGuardrail,
  WatchRetentionExperimentItem,
  WatchRetentionExperimentsResponse,
  WatchRetentionFailureCategory,
  WatchRetentionFunnel,
  WatchRetentionFunnelEntryPoint,
  WatchRetentionFunnelStage,
  WatchRetentionLatencyPair,
  WatchRetentionNorthStar,
  WatchRetentionNotificationCategoryRow,
  WatchRetentionNotificationEffectiveness,
  WatchRetentionNotificationPolicyRow,
  WatchRetentionOverview,
  WatchRetentionPlaybackQuality,
  WatchRetentionRailRow,
  WatchRetentionRange,
  WatchRetentionReactionCounts,
  WatchRetentionRecommendationQuality,
  WatchRetentionStrategyRow,
  WatchRetentionTrendPoint,
  WatchRetentionWatchlistAndFollowing,
} from "./types.ts";

export const MIN_COHORT_SIZE_DEFAULT = 10;

export const DEFAULT_ATTENTION_NOTE =
  "Notifications labeled 'Posted to OS' count handoffs to Android NotificationManager. They do not confirm the user saw, expanded, or paid attention to the notification.";

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function asArray(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function asNullableNumber(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function asNumber(val: unknown, fallback = 0): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

function asString(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val.trim() : fallback;
}

function asNullableString(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function humanizeSlug(raw: string): string {
  return raw
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function normalizeRatePercent(rate: number): string {
  const pct = rate > 1 && rate <= 100 ? rate : rate * 100;
  return `${pct.toFixed(1)}%`;
}

export function formatSuppressedCohortCell(
  cell: WatchRetentionCohortCell | null | undefined,
  minCohortSize = MIN_COHORT_SIZE_DEFAULT
): string {
  if (cell == null) return "N/A";
  const effectiveMin =
    typeof cell.minCohortSize === "number" && cell.minCohortSize > 0
      ? cell.minCohortSize
      : minCohortSize;
  if (cell.suppressed === true) {
    return `Suppressed (<${effectiveMin})`;
  }
  if (cell.rate == null || !Number.isFinite(cell.rate)) {
    if (cell.count != null && cell.count > 0 && cell.count < effectiveMin) {
      return `Suppressed (<${effectiveMin})`;
    }
    return "N/A";
  }
  return normalizeRatePercent(cell.rate);
}

export function isCohortCellSuppressed(
  cell: WatchRetentionCohortCell | null | undefined,
  minCohortSize = MIN_COHORT_SIZE_DEFAULT
): boolean {
  if (cell == null) return false;
  const effectiveMin =
    typeof cell.minCohortSize === "number" && cell.minCohortSize > 0
      ? cell.minCohortSize
      : minCohortSize;
  if (cell.suppressed === true) return true;
  return cell.rate == null && cell.count != null && cell.count > 0 && cell.count < effectiveMin;
}

export function formatRateOrNA(
  rate: number | null | undefined,
  denominator?: number | null
): string {
  if (rate == null || !Number.isFinite(rate)) return "N/A";
  if (denominator != null && denominator <= 0) return "N/A";
  return normalizeRatePercent(rate);
}

export function formatCountOrNA(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return "N/A";
  return Math.round(val).toLocaleString("en-US");
}

export function formatLatencyMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "N/A";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function getExperimentConfidenceBadge(
  sampleSize: number,
  minSampleSize: number,
  status?: string | null
): { label: "Insufficient sample" | "Directional" | "Ready"; tone: "warning" | "info" | "success" } {
  const effectiveMin = Math.max(1, minSampleSize || MIN_COHORT_SIZE_DEFAULT);
  if (!Number.isFinite(sampleSize) || sampleSize < effectiveMin) {
    return { label: "Insufficient sample", tone: "warning" };
  }
  const normalizedStatus = (status ?? "").trim().toLowerCase();
  if (normalizedStatus === "ready" || normalizedStatus === "concluded" || sampleSize >= effectiveMin * 2) {
    return { label: "Ready", tone: "success" };
  }
  return { label: "Directional", tone: "info" };
}

function normalizeCohortCell(
  raw: unknown,
  defaultMin: number
): WatchRetentionCohortCell | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const minCohortSize = Math.max(1, Math.floor(asNumber(obj.minCohortSize, defaultMin)));
  const count = asNullableNumber(obj.count);
  const suppressed = Boolean(obj.suppressed);
  const rate = suppressed ? null : asNullableNumber(obj.rate);
  return { count, rate, suppressed, minCohortSize };
}

function normalizeCohortRows(raw: unknown, defaultMin: number): WatchRetentionCohortRow[] {
  const rows: WatchRetentionCohortRow[] = [];
  for (const item of asArray(raw)) {
    const obj = asRecord(item);
    if (!obj) continue;
    const cohortStartDate = asString(obj.cohortStartDate);
    if (!cohortStartDate) continue;
    rows.push({
      cohortStartDate,
      cohortSize: Math.max(0, Math.floor(asNumber(obj.cohortSize, 0))),
      d1: normalizeCohortCell(obj.d1, defaultMin),
      d7: normalizeCohortCell(obj.d7, defaultMin),
      d14: normalizeCohortCell(obj.d14, defaultMin),
      d30: normalizeCohortCell(obj.d30, defaultMin),
    });
  }
  return rows;
}

function normalizeNorthStar(raw: unknown, defaultMin: number): WatchRetentionNorthStar | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const trend: WatchRetentionTrendPoint[] = [];
  for (const item of asArray(obj.trend)) {
    const pt = asRecord(item);
    if (!pt) continue;
    const date = asString(pt.date || pt.day);
    if (!date) continue;
    trend.push({
      date,
      weeklyQualifiedReturnWatchers: asNullableNumber(pt.weeklyQualifiedReturnWatchers),
      eligibleInstallations: asNullableNumber(pt.eligibleInstallations),
      returnWatcherRate: pt.suppressed ? null : asNullableNumber(pt.returnWatcherRate),
      suppressed: Boolean(pt.suppressed),
    });
  }
  const minCohortSize = Math.max(1, Math.floor(asNumber(obj.minCohortSize, defaultMin)));
  const suppressed = Boolean(obj.suppressed);
  return {
    weeklyQualifiedReturnWatchers: asNullableNumber(obj.weeklyQualifiedReturnWatchers),
    eligibleInstallations: asNullableNumber(obj.eligibleInstallations),
    returnWatcherRate: suppressed ? null : asNullableNumber(obj.returnWatcherRate),
    trend,
    qualifiedWatchPolicy: asNullableString(obj.qualifiedWatchPolicy),
    suppressed,
    minCohortSize,
  };
}

function normalizeFunnelStage(raw: unknown): WatchRetentionFunnelStage | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const id = asString(obj.id || obj.stage || obj.key);
  if (!id) return null;
  return {
    id,
    label: asString(obj.label) || humanizeSlug(id),
    count: asNullableNumber(obj.count),
    conversionFromPrevious: asNullableNumber(obj.conversionFromPrevious),
    conversionFromStart: asNullableNumber(obj.conversionFromStart),
    suppressed: Boolean(obj.suppressed),
  };
}

function normalizeFunnel(raw: unknown): WatchRetentionFunnel | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const stages = asArray(obj.stages)
    .map(normalizeFunnelStage)
    .filter((s): s is WatchRetentionFunnelStage => s !== null);
  const byEntryPoint: WatchRetentionFunnelEntryPoint[] = [];
  for (const item of asArray(obj.byEntryPoint)) {
    const ep = asRecord(item);
    if (!ep) continue;
    const entryPoint = asString(ep.entryPoint || ep.id || ep.key);
    if (!entryPoint) continue;
    byEntryPoint.push({
      entryPoint,
      label: asString(ep.label) || humanizeSlug(entryPoint),
      stages: asArray(ep.stages)
        .map(normalizeFunnelStage)
        .filter((s): s is WatchRetentionFunnelStage => s !== null),
    });
  }
  return { stages, byEntryPoint };
}

function normalizeLatencyPair(raw: unknown, minCohortSize: number): WatchRetentionLatencyPair | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const sampleCount = Math.max(0, Math.floor(asNumber(obj.sampleCount, 0)));
  const suppressed = Boolean(obj.suppressed) || (sampleCount > 0 && sampleCount < minCohortSize);
  return {
    p50Ms: suppressed ? null : asNullableNumber(obj.p50Ms ?? obj.p50),
    p95Ms: suppressed ? null : asNullableNumber(obj.p95Ms ?? obj.p95),
    sampleCount,
    suppressed,
  };
}

function normalizeBreakdownItems(
  raw: unknown,
  minCohortSize: number
): WatchRetentionBreakdownItem[] {
  const out: WatchRetentionBreakdownItem[] = [];
  for (const item of asArray(raw)) {
    const obj = asRecord(item);
    if (!obj) continue;
    const key = asString(obj.key || obj.label || obj.apiLevel || obj.appVersion);
    if (!key) continue;
    const sampleCount = Math.max(0, Math.floor(asNumber(obj.sampleCount ?? obj.count, 0)));
    const suppressed = Boolean(obj.suppressed) || (sampleCount > 0 && sampleCount < minCohortSize);
    out.push({
      key,
      label: asString(obj.label) || key,
      sampleCount,
      suppressed,
      successRate: suppressed ? null : asNullableNumber(obj.successRate),
      firstFrameP50Ms: suppressed ? null : asNullableNumber(obj.firstFrameP50Ms ?? obj.playerFirstFrameP50Ms),
      firstFrameP95Ms: suppressed ? null : asNullableNumber(obj.firstFrameP95Ms ?? obj.playerFirstFrameP95Ms),
      earlyExitRate: suppressed ? null : asNullableNumber(obj.earlyExitRate),
    });
  }
  return out;
}

function normalizeColdVsWarmBucket(
  raw: unknown,
  minCohortSize: number
): WatchRetentionColdVsWarmBucket | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const sampleCount = Math.max(0, Math.floor(asNumber(obj.sampleCount ?? obj.count, 0)));
  const suppressed = Boolean(obj.suppressed) || (sampleCount > 0 && sampleCount < minCohortSize);
  return {
    sampleCount,
    suppressed,
    streamResolveP50Ms: suppressed ? null : asNullableNumber(obj.streamResolveP50Ms),
    playerFirstFrameP50Ms: suppressed ? null : asNullableNumber(obj.playerFirstFrameP50Ms),
    successRate: suppressed ? null : asNullableNumber(obj.successRate),
  };
}

function normalizePlaybackQuality(
  raw: unknown,
  minCohortSize: number
): WatchRetentionPlaybackQuality | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const failureCategories: WatchRetentionFailureCategory[] = [];
  for (const item of asArray(obj.failureCategories)) {
    const fc = asRecord(item);
    if (!fc) continue;
    const category = asString(fc.category || fc.key);
    if (!category) continue;
    failureCategories.push({
      category,
      label: asString(fc.label) || humanizeSlug(category),
      count: Math.max(0, Math.floor(asNumber(fc.count, 0))),
      shareRate: asNullableNumber(fc.shareRate ?? fc.rate),
    });
  }
  const rebuf = asRecord(obj.rebuffering);
  const fb = asRecord(obj.fallbackStats);
  const cwv = asRecord(obj.coldVsWarm);

  return {
    streamResolveMs: normalizeLatencyPair(obj.streamResolveMs ?? obj.stream_resolve_ms, minCohortSize),
    playerPrepareMs: normalizeLatencyPair(obj.playerPrepareMs ?? obj.player_prepare_ms, minCohortSize),
    playerFirstFrameMs: normalizeLatencyPair(
      obj.playerFirstFrameMs ?? obj.player_first_frame_ms,
      minCohortSize
    ),
    successRate: asNullableNumber(obj.successRate),
    totalAttempts: asNullableNumber(obj.totalAttempts),
    failureCategories,
    rebuffering: rebuf
      ? {
          sessionsWithRebuffer: asNullableNumber(rebuf.sessionsWithRebuffer),
          rebufferRate: asNullableNumber(rebuf.rebufferRate),
          avgRebufferEventsPerSession: asNullableNumber(rebuf.avgRebufferEventsPerSession),
          avgRebufferDurationMs: asNullableNumber(rebuf.avgRebufferDurationMs),
        }
      : null,
    earlyExitRate: asNullableNumber(obj.earlyExitRate),
    fallbackStats: fb
      ? {
          attempts: asNullableNumber(fb.attempts),
          successes: asNullableNumber(fb.successes),
          successRate: asNullableNumber(fb.successRate),
        }
      : null,
    failedResumes: asNullableNumber(obj.failedResumes),
    coldVsWarm: cwv
      ? {
          cold: normalizeColdVsWarmBucket(cwv.cold, minCohortSize),
          warm: normalizeColdVsWarmBucket(cwv.warm, minCohortSize),
        }
      : null,
    byApiLevel: normalizeBreakdownItems(obj.byApiLevel, minCohortSize),
    byAppVersion: normalizeBreakdownItems(obj.byAppVersion, minCohortSize),
  };
}

function normalizeReactionCounts(raw: unknown): WatchRetentionReactionCounts | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const likes =
    asNullableNumber(obj.likes) ??
    asNumber(obj.titleLikes, 0) + asNumber(obj.episodeLikes, 0);
  const dislikes =
    asNullableNumber(obj.dislikes) ??
    asNumber(obj.titleDislikes, 0) + asNumber(obj.episodeDislikes, 0);
  const dismissals = Math.max(0, Math.floor(asNumber(obj.dismissals, 0)));
  const hides = Math.max(0, Math.floor(asNumber(obj.hides, 0)));
  const total =
    asNullableNumber(obj.total) ?? likes + dislikes + dismissals + hides;
  return {
    likes: Math.max(0, Math.floor(likes)),
    dislikes: Math.max(0, Math.floor(dislikes)),
    dismissals,
    hides,
    total: Math.max(0, Math.floor(total)),
  };
}

function normalizeRecommendationQuality(
  raw: unknown,
  minCohortSize: number
): WatchRetentionRecommendationQuality | null {
  const obj = asRecord(raw);
  if (!obj) return null;

  const byStrategy: WatchRetentionStrategyRow[] = [];
  for (const item of asArray(obj.byStrategy)) {
    const st = asRecord(item);
    if (!st) continue;
    const strategy = asString(st.strategy || st.id || st.key);
    if (!strategy) continue;
    const impressions = Math.max(0, Math.floor(asNumber(st.impressions, 0)));
    const suppressed = Boolean(st.suppressed) || (impressions > 0 && impressions < minCohortSize);
    byStrategy.push({
      strategy,
      label: asString(st.label) || humanizeSlug(strategy),
      impressions,
      opens: Math.max(0, Math.floor(asNumber(st.opens, 0))),
      playbackStarts: Math.max(0, Math.floor(asNumber(st.playbackStarts, 0))),
      qualifiedWatches: Math.max(0, Math.floor(asNumber(st.qualifiedWatches, 0))),
      completions: Math.max(0, Math.floor(asNumber(st.completions, 0))),
      ctr: suppressed ? null : asNullableNumber(st.ctr),
      qualifiedWatchRate: suppressed ? null : asNullableNumber(st.qualifiedWatchRate),
      suppressed,
    });
  }

  const byRailPosition: WatchRetentionRailRow[] = [];
  for (const item of asArray(obj.byRailPosition)) {
    const rl = asRecord(item);
    if (!rl) continue;
    const railId = asString(rl.railId || rl.id || rl.key);
    if (!railId) continue;
    const impressions = Math.max(0, Math.floor(asNumber(rl.impressions, 0)));
    const suppressed = Boolean(rl.suppressed) || (impressions > 0 && impressions < minCohortSize);
    byRailPosition.push({
      railId,
      label: asString(rl.label) || humanizeSlug(railId),
      position: asNullableNumber(rl.position),
      impressions,
      opens: Math.max(0, Math.floor(asNumber(rl.opens, 0))),
      playbackStarts: Math.max(0, Math.floor(asNumber(rl.playbackStarts, 0))),
      qualifiedWatches: Math.max(0, Math.floor(asNumber(rl.qualifiedWatches, 0))),
      ctr: suppressed ? null : asNullableNumber(rl.ctr),
      qualifiedWatchRate: suppressed ? null : asNullableNumber(rl.qualifiedWatchRate),
      suppressed,
    });
  }

  return {
    impressions: asNullableNumber(obj.impressions),
    opens: asNullableNumber(obj.opens),
    playbackStarts: asNullableNumber(obj.playbackStarts),
    firstFrames: asNullableNumber(obj.firstFrames),
    meaningfulWatches: asNullableNumber(obj.meaningfulWatches),
    qualifiedWatches: asNullableNumber(obj.qualifiedWatches),
    completions: asNullableNumber(obj.completions),
    watchlistAdds: asNullableNumber(obj.watchlistAdds),
    dismissals: asNullableNumber(obj.dismissals),
    likes: asNullableNumber(obj.likes),
    dislikes: asNullableNumber(obj.dislikes),
    reactionCounts: normalizeReactionCounts(obj.reactionCounts),
    repeatExposureRate: asNullableNumber(obj.repeatExposureRate ?? obj.repeatExposure),
    byStrategy,
    byRailPosition,
  };
}

function normalizeNotificationEffectiveness(
  raw: unknown,
  minCohortSize: number
): WatchRetentionNotificationEffectiveness | null {
  const obj = asRecord(raw);
  if (!obj) return null;

  const suppressedByReason: Array<{ reason: string; count: number }> = [];
  const rawReasons = obj.suppressedByReason;
  if (Array.isArray(rawReasons)) {
    for (const item of rawReasons) {
      const r = asRecord(item);
      if (!r) continue;
      const reason = asString(r.reason);
      if (!reason) continue;
      suppressedByReason.push({ reason, count: Math.max(0, Math.floor(asNumber(r.count, 0))) });
    }
  } else if (asRecord(rawReasons)) {
    for (const [reason, count] of Object.entries(asRecord(rawReasons)!)) {
      const n = asNullableNumber(count);
      if (n !== null && n > 0) {
        suppressedByReason.push({ reason, count: Math.floor(n) });
      }
    }
  }
  suppressedByReason.sort((a, b) => b.count - a.count);

  const byCategory: WatchRetentionNotificationCategoryRow[] = [];
  for (const item of asArray(obj.byCategory)) {
    const c = asRecord(item);
    if (!c) continue;
    const category = asString(c.category);
    if (!category) continue;
    const postedToOs = resolvePostedToOsCount({
      postedToOs: asNullableNumber(c.postedToOs),
      delivered: asNullableNumber(c.delivered),
      posted: asNullableNumber(c.posted),
    });
    const suppressed = Boolean(c.suppressed) || (postedToOs > 0 && postedToOs < minCohortSize);
    byCategory.push({
      category,
      label: asString(c.label) || humanizeSlug(category),
      postedToOs,
      opened: Math.max(0, Math.floor(asNumber(c.opened, 0))),
      actioned: Math.max(0, Math.floor(asNumber(c.actioned, 0))),
      dismissed: Math.max(0, Math.floor(asNumber(c.dismissed, 0))),
      attributedQualifiedWatches: asNullableNumber(c.attributedQualifiedWatches),
      openRate: suppressed ? null : asNullableNumber(c.openRate),
      suppressed,
    });
  }

  const byPolicyVersion: WatchRetentionNotificationPolicyRow[] = [];
  for (const item of asArray(obj.byPolicyVersion)) {
    const pv = asRecord(item);
    if (!pv) continue;
    const policyVersion = asString(pv.policyVersion || pv.version);
    if (!policyVersion) continue;
    const postedToOs = resolvePostedToOsCount({
      postedToOs: asNullableNumber(pv.postedToOs),
      delivered: asNullableNumber(pv.delivered),
      posted: asNullableNumber(pv.posted),
    });
    byPolicyVersion.push({
      policyVersion,
      postedToOs,
      opened: Math.max(0, Math.floor(asNumber(pv.opened, 0))),
      dismissed: Math.max(0, Math.floor(asNumber(pv.dismissed, 0))),
      suppressedCount: Math.max(0, Math.floor(asNumber(pv.suppressedCount ?? pv.suppressed, 0))),
      attributedQualifiedWatches: asNullableNumber(pv.attributedQualifiedWatches),
      openRate: asNullableNumber(pv.openRate),
    });
  }

  const rawPosted = asNullableNumber(obj.postedToOs ?? obj.delivered ?? obj.posted);

  return {
    evaluated: asNullableNumber(obj.evaluated),
    eligible: asNullableNumber(obj.eligible),
    suppressed: asNullableNumber(obj.suppressed),
    suppressedByReason,
    deferred: asNullableNumber(obj.deferred),
    scheduled: asNullableNumber(obj.scheduled),
    postedToOs: rawPosted,
    opened: asNullableNumber(obj.opened),
    actioned: asNullableNumber(obj.actioned),
    dismissed: asNullableNumber(obj.dismissed),
    attributedPlaybackStarts: asNullableNumber(obj.attributedPlaybackStarts),
    attributedQualifiedWatches: asNullableNumber(obj.attributedQualifiedWatches),
    returnWatchingAfterNotif: asNullableNumber(obj.returnWatchingAfterNotif),
    byCategory,
    byPolicyVersion,
    attentionNote: asString(obj.attentionNote) || DEFAULT_ATTENTION_NOTE,
  };
}

function normalizeWatchlistAndFollowing(raw: unknown): WatchRetentionWatchlistAndFollowing | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  return {
    adds: asNullableNumber(obj.adds),
    removes: asNullableNumber(obj.removes),
    watchlistToPlay: asNullableNumber(obj.watchlistToPlay),
    watchlistToPlayRate: asNullableNumber(obj.watchlistToPlayRate),
    inferredFollows: asNullableNumber(obj.inferredFollows),
    explicitFollows: asNullableNumber(obj.explicitFollows),
    unfollows: asNullableNumber(obj.unfollows),
    releaseRadarOpens: asNullableNumber(obj.releaseRadarOpens),
    releaseRadarConversions: asNullableNumber(obj.releaseRadarConversions),
    releaseRadarConversionRate: asNullableNumber(obj.releaseRadarConversionRate),
  };
}

export function normalizeExperimentsResponse(raw: unknown): WatchRetentionExperimentsResponse {
  const obj = asRecord(raw);
  const itemsRaw = obj ? asArray(obj.items) : asArray(raw);
  const items: WatchRetentionExperimentItem[] = [];

  for (const entry of itemsRaw) {
    const exp = asRecord(entry);
    if (!exp) continue;
    const id = asString(exp.id);
    if (!id) continue;
    const minSampleSize = Math.max(1, Math.floor(asNumber(exp.minSampleSize, MIN_COHORT_SIZE_DEFAULT)));

    const arms: WatchRetentionExperimentArm[] = [];
    for (const a of asArray(exp.arms)) {
      const armObj = asRecord(a);
      if (!armObj) continue;
      const arm = asString(armObj.arm || armObj.id || armObj.name);
      if (!arm) continue;
      const sampleSize = Math.max(0, Math.floor(asNumber(armObj.sampleSize ?? armObj.n, 0)));
      const suppressed = Boolean(armObj.suppressed) || (sampleSize > 0 && sampleSize < MIN_COHORT_SIZE_DEFAULT);
      arms.push({
        arm,
        label: asString(armObj.label) || humanizeSlug(arm),
        sampleSize,
        isHoldout: Boolean(armObj.isHoldout || arm.toLowerCase().includes("holdout") || arm.toLowerCase() === "control"),
        primaryRate: suppressed ? null : asNullableNumber(armObj.primaryRate ?? armObj.rate),
        deltaVsHoldout: suppressed ? null : asNullableNumber(armObj.deltaVsHoldout),
        suppressed,
      });
    }

    const guardrails: WatchRetentionExperimentGuardrail[] = [];
    for (const g of asArray(exp.guardrails)) {
      const gr = asRecord(g);
      if (!gr) continue;
      const name = asString(gr.name || gr.metric);
      if (!name) continue;
      guardrails.push({
        name,
        value: asNullableNumber(gr.value),
        threshold: asNullableNumber(gr.threshold),
        status: asString(gr.status) || "unknown",
      });
    }

    const totalSampleSize =
      asNullableNumber(exp.totalSampleSize) ??
      arms.reduce((acc, a) => acc + a.sampleSize, 0);

    items.push({
      id,
      name: asString(exp.name) || humanizeSlug(id),
      enabled: Boolean(exp.enabled),
      status: asString(exp.status) || (exp.enabled ? "active" : "paused"),
      policyVersion: asString(exp.policyVersion) || "v1",
      minSampleSize,
      totalSampleSize: Math.max(0, Math.floor(totalSampleSize)),
      primaryMetric: asString(exp.primaryMetric) || "weekly_qualified_return_watchers",
      guardrails,
      arms,
    });
  }

  return {
    generatedAt: obj ? asNullableString(obj.generatedAt) : null,
    items,
  };
}

function normalizeDataQuality(raw: unknown): WatchRetentionDataQuality {
  const obj = asRecord(raw);
  const storageBackend = obj ? asNullableString(obj.storageBackend) : null;
  const minCohortSize = obj
    ? Math.max(1, Math.floor(asNumber(obj.minCohortSize, MIN_COHORT_SIZE_DEFAULT)))
    : MIN_COHORT_SIZE_DEFAULT;
  const rawNotes = obj ? asArray(obj.notes) : [];
  const notes = rawNotes
    .filter((n): n is string => typeof n === "string" && n.trim().length > 0)
    .map((n) => n.trim());

  return {
    storageBackend,
    storageBackendLabel: formatStorageBackendLabel(storageBackend),
    ttlPolicyConfirmed:
      obj && typeof obj.ttlPolicyConfirmed === "boolean" ? obj.ttlPolicyConfirmed : null,
    lastPrunedAtMs: obj ? asNullableNumber(obj.lastPrunedAtMs) : null,
    minCohortSize,
    snapshotFreshnessSec: obj ? asNullableNumber(obj.snapshotFreshnessSec) : null,
    stale: Boolean(obj?.stale),
    notes,
  };
}

export function normalizeWatchRetentionOverview(
  raw: unknown,
  fallbackRange: WatchRetentionRange = "30d"
): WatchRetentionOverview {
  const obj = asRecord(raw) ?? {};
  const dataQuality = normalizeDataQuality(obj.dataQuality);
  const minCohortSize = dataQuality.minCohortSize;

  const rawRange = asString(obj.range);
  const range: WatchRetentionRange =
    rawRange === "7d" || rawRange === "14d" || rawRange === "30d" || rawRange === "90d"
      ? rawRange
      : fallbackRange;

  const cohortsObj = asRecord(obj.cohorts);
  const experimentsRaw = obj.experiments;

  return {
    range,
    generatedAt: asNullableString(obj.generatedAt),
    northStar: normalizeNorthStar(obj.northStar, minCohortSize),
    cohorts: {
      installationCohorts: normalizeCohortRows(cohortsObj?.installationCohorts, minCohortSize),
      firstQualifiedWatchCohorts: normalizeCohortRows(
        cohortsObj?.firstQualifiedWatchCohorts,
        minCohortSize
      ),
    },
    watchFunnel: normalizeFunnel(obj.watchFunnel),
    playbackQuality: normalizePlaybackQuality(obj.playbackQuality, minCohortSize),
    recommendationQuality: normalizeRecommendationQuality(
      obj.recommendationQuality,
      minCohortSize
    ),
    notificationEffectiveness: normalizeNotificationEffectiveness(
      obj.notificationEffectiveness,
      minCohortSize
    ),
    watchlistAndFollowing: normalizeWatchlistAndFollowing(obj.watchlistAndFollowing),
    experiments:
      experimentsRaw != null
        ? { items: normalizeExperimentsResponse(experimentsRaw).items }
        : null,
    dataQuality,
  };
}
