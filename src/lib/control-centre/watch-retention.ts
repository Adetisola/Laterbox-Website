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

const SLUG_UPPERCASE_ACRONYMS = new Set([
  "http",
  "https",
  "io",
  "api",
  "os",
  "dns",
  "ssl",
  "tls",
  "cdn",
  "url",
  "ui",
  "ai",
  "ei",
  "ttl",
  "apk",
  "sql",
]);

const SLUG_LOWERCASE_CONNECTORS = new Set(["or", "and", "of", "to", "in", "by", "on"]);

export function humanizeWatchRetentionSlug(raw: string): string {
  return raw
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part, idx) => {
      const lower = part.toLowerCase();
      if (SLUG_UPPERCASE_ACRONYMS.has(lower)) {
        return lower.toUpperCase();
      }
      if (idx > 0 && SLUG_LOWERCASE_CONNECTORS.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function humanizeSlug(raw: string): string {
  return humanizeWatchRetentionSlug(raw);
}

function normalizeRatePercent(rate: number): string {
  const pct = rate * 100;
  return `${pct.toFixed(1)}%`;
}

export function watchRetentionRangeToDays(range: WatchRetentionRange): number {
  switch (range) {
    case "7d":
      return 7;
    case "14d":
      return 14;
    case "90d":
      return 90;
    case "30d":
    default:
      return 30;
  }
}

export function formatSuppressedCohortCell(
  cell: WatchRetentionCohortCell | null | undefined,
  minCohortSize = MIN_COHORT_SIZE_DEFAULT
): string {
  if (cell == null) return "N/A";
  if (cell.mature === false) return "Immature";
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
  if (cell == null || cell.mature === false) return false;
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

export function formatExperimentArmAbandonment(arm: WatchRetentionExperimentArm): string {
  return arm.abandonRateSuppressed ? "Suppressed" : formatRateOrNA(arm.abandonRate);
}

export function formatCountOrNA(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return "N/A";
  return Math.round(val).toLocaleString("en-US");
}

export function formatFallbackSubtext(
  fallbackStats: { attempts: number | null; successes: number | null } | null | undefined
): string | undefined {
  if (!fallbackStats) return undefined;
  const validAttempts =
    typeof fallbackStats.attempts === "number" &&
    Number.isFinite(fallbackStats.attempts) &&
    fallbackStats.attempts >= 0
      ? Math.round(fallbackStats.attempts)
      : null;
  const validSuccesses =
    typeof fallbackStats.successes === "number" &&
    Number.isFinite(fallbackStats.successes) &&
    fallbackStats.successes >= 0
      ? Math.round(fallbackStats.successes)
      : null;
  if (validAttempts == null && validSuccesses == null) return undefined;
  if (validAttempts != null && validSuccesses == null) {
    if (validAttempts === 0) {
      return "0 fallback attempts";
    }
    return `${formatCountOrNA(validAttempts)} attempt${validAttempts === 1 ? "" : "s"} · success telemetry unavailable`;
  }
  if (validAttempts == null && validSuccesses != null) {
    return `${formatCountOrNA(validSuccesses)} succeeded · attempt telemetry unavailable`;
  }
  return `${formatCountOrNA(validSuccesses)} / ${formatCountOrNA(validAttempts)} succeeded`;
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
  const normalizedStatus = (status ?? "").trim().toLowerCase();
  if (normalizedStatus === "insufficient_sample") {
    return { label: "Insufficient sample", tone: "warning" };
  }
  if (!Number.isFinite(sampleSize) || sampleSize < effectiveMin) {
    return { label: "Insufficient sample", tone: "warning" };
  }
  if (normalizedStatus === "directional") {
    return { label: "Directional", tone: "info" };
  }
  if (
    normalizedStatus === "ready" ||
    normalizedStatus === "concluded" ||
    (!normalizedStatus && sampleSize >= effectiveMin * 2)
  ) {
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
  const rawCount = asNullableNumber(obj.retained ?? obj.count);
  const mature = typeof obj.mature === "boolean" ? obj.mature : undefined;
  const suppressed = mature === false ? false : Boolean(obj.suppressed);
  const count = suppressed ? null : rawCount;
  const rate = suppressed || mature === false ? null : asNullableNumber(obj.rate);
  return { count, rate, suppressed, mature, minCohortSize };
}

function normalizeCohortRows(raw: unknown, defaultMin: number): WatchRetentionCohortRow[] {
  const sourceArr = Array.isArray(raw)
    ? raw
    : asArray(asRecord(raw)?.rows);
  const rows: WatchRetentionCohortRow[] = [];
  for (const item of sourceArr) {
    const obj = asRecord(item);
    if (!obj) continue;
    const cohortStartDate = asString(obj.cohortStartDate || obj.cohortDay);
    if (!cohortStartDate) continue;
    const suppressed = Boolean(obj.suppressed);
    const rawSize = suppressed ? null : asNullableNumber(obj.cohortSize);
    rows.push({
      cohortStartDate,
      cohortSize: rawSize != null ? Math.max(0, Math.floor(rawSize)) : null,
      suppressed,
      d1: normalizeCohortCell(obj.d1, defaultMin),
      d7: normalizeCohortCell(obj.d7, defaultMin),
      d14: normalizeCohortCell(obj.d14, defaultMin),
      d30: normalizeCohortCell(obj.d30, defaultMin),
    });
  }
  return rows;
}

function formatQualifiedWatchPolicy(raw: unknown): string | null {
  const asStr = asNullableString(raw);
  if (asStr) return asStr;
  const obj = asRecord(raw);
  if (!obj) return null;
  const minMs = asNullableNumber(obj.qualifiedWatchMinMs);
  const maxMs = asNullableNumber(obj.qualifiedWatchMaxMs);
  const ratio = asNullableNumber(obj.qualifiedWatchRatio);
  const minCohort = asNullableNumber(obj.minCohortSize);
  const parts: string[] = [];
  if (minMs != null && maxMs != null) {
    const minLabel = minMs >= 60_000 ? `${Math.round(minMs / 60_000)}m` : `${Math.round(minMs / 1000)}s`;
    const maxLabel = maxMs >= 60_000 ? `${Math.round(maxMs / 60_000)}m` : `${Math.round(maxMs / 1000)}s`;
    parts.push(`${minLabel}–${maxLabel}`);
  }
  if (ratio != null) {
    parts.push(`${Math.round(ratio * 100)}% runtime`);
  }
  if (minCohort != null) {
    parts.push(`min cohort ${Math.round(minCohort)}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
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
    const ptSuppressed = Boolean(pt.suppressed);
    trend.push({
      date,
      weeklyQualifiedReturnWatchers: ptSuppressed ? null : asNullableNumber(pt.weeklyQualifiedReturnWatchers),
      eligibleInstallations: ptSuppressed ? null : asNullableNumber(pt.eligibleInstallations),
      returnWatcherRate: ptSuppressed ? null : asNullableNumber(pt.returnWatcherRate),
      suppressed: ptSuppressed,
    });
  }
  const minCohortSize = Math.max(1, Math.floor(asNumber(obj.minCohortSize, defaultMin)));
  const suppressed = Boolean(obj.suppressed);
  return {
    weeklyQualifiedReturnWatchers: suppressed ? null : asNullableNumber(obj.weeklyQualifiedReturnWatchers),
    eligibleInstallations: suppressed ? null : asNullableNumber(obj.eligibleInstallations),
    returnWatcherRate: suppressed ? null : asNullableNumber(obj.returnWatcherRate),
    trend,
    qualifiedWatchPolicy: formatQualifiedWatchPolicy(obj.qualifiedWatchPolicy),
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

const FLAT_FUNNEL_STAGES: ReadonlyArray<{ id: string; label: string }> = [
  { id: "impression", label: "Impressions" },
  { id: "open", label: "Opens" },
  { id: "playbackStart", label: "Playback Start" },
  { id: "firstFrame", label: "First Frame" },
  { id: "meaningfulWatch", label: "Meaningful Watch" },
  { id: "qualifiedWatch", label: "Qualified Watch" },
  { id: "completion", label: "Completion" },
  { id: "returnDay", label: "Return Day" },
];

function buildStagesFromFlatObject(
  obj: Record<string, unknown>,
  includeReturnDay: boolean
): WatchRetentionFunnelStage[] {
  const specs = includeReturnDay
    ? FLAT_FUNNEL_STAGES
    : FLAT_FUNNEL_STAGES.slice(0, FLAT_FUNNEL_STAGES.length - 1);
  const rawImpression = asNullableNumber(obj.impression);
  const rawOpen = asNullableNumber(obj.open);
  const rawPlaybackStart = asNullableNumber(obj.playbackStart);
  const startVal =
    (rawImpression != null && rawImpression > 0 ? rawImpression : null) ??
    (rawOpen != null && rawOpen > 0 ? rawOpen : null) ??
    (rawPlaybackStart != null && rawPlaybackStart > 0 ? rawPlaybackStart : 0);
  let prevVal: number | null = null;
  return specs.map((spec) => {
    const isReturnDay = spec.id === "returnDay";
    const isSuppressed =
      isReturnDay && Boolean(obj.returnDaySuppressed);
    const count = isSuppressed ? null : asNullableNumber(obj[spec.id]);
    // Return Day counts unique installations while upstream stages count playback/card events;
    // avoid computing misleading cross-unit conversion ratios.
    const convPrev =
      !isReturnDay && count != null && prevVal != null && prevVal > 0 ? count / prevVal : null;
    const convStart =
      !isReturnDay && count != null && startVal > 0 ? count / startVal : null;
    if (!isReturnDay && count != null) {
      prevVal = count;
    }
    return {
      id: spec.id,
      label: spec.label,
      count,
      conversionFromPrevious: convPrev,
      conversionFromStart: convStart,
      suppressed: isSuppressed,
    };
  });
}

function normalizeFunnel(raw: unknown): WatchRetentionFunnel | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const arrayStages = asArray(obj.stages)
    .map(normalizeFunnelStage)
    .filter((s): s is WatchRetentionFunnelStage => s !== null);
  const hasFlatStages = FLAT_FUNNEL_STAGES.some((s) => s.id in obj);
  const stages = arrayStages.length > 0
    ? arrayStages
    : hasFlatStages
      ? buildStagesFromFlatObject(obj, true)
      : [];
  const byEntryPoint: WatchRetentionFunnelEntryPoint[] = [];
  for (const item of asArray(obj.byEntryPoint)) {
    const ep = asRecord(item);
    if (!ep) continue;
    const entryPoint = asString(ep.entryPoint || ep.id || ep.key);
    if (!entryPoint) continue;
    const epArrayStages = asArray(ep.stages)
      .map(normalizeFunnelStage)
      .filter((s): s is WatchRetentionFunnelStage => s !== null);
    const epHasFlat = FLAT_FUNNEL_STAGES.some((s) => s.id in ep);
    byEntryPoint.push({
      entryPoint,
      label: asString(ep.label) || humanizeSlug(entryPoint),
      stages: epArrayStages.length > 0
        ? epArrayStages
        : epHasFlat
          ? buildStagesFromFlatObject(ep, false)
          : [],
    });
  }
  return { stages, byEntryPoint };
}

function normalizeLatencyPair(raw: unknown, minCohortSize: number): WatchRetentionLatencyPair | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const sampleCount = Math.max(0, Math.floor(asNumber(obj.sampleCount ?? obj.count, 0)));
  const suppressed = Boolean(obj.suppressed) || (sampleCount > 0 && sampleCount < minCohortSize);
  return {
    p50Ms: suppressed ? null : asNullableNumber(obj.p50Ms ?? obj.p50),
    p95Ms: suppressed ? null : asNullableNumber(obj.p95Ms ?? obj.p95),
    sampleCount,
    suppressed,
  };
}

export function applyComplementarySuppression(
  items: WatchRetentionBreakdownItem[]
): WatchRetentionBreakdownItem[] {
  const suppressedCount = items.reduce((acc, item) => acc + (item.suppressed ? 1 : 0), 0);
  if (suppressedCount !== 1) return items;
  if (items.some((item) => !item.suppressed && item.complementarySuppressed)) {
    return items;
  }

  let candidateIdx = -1;
  let candidateCount = Number.POSITIVE_INFINITY;
  let fallbackZeroIdx = -1;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.suppressed || item.sampleCount == null) continue;
    if (item.sampleCount === 0) {
      if (fallbackZeroIdx === -1) fallbackZeroIdx = i;
      continue;
    }
    if (item.sampleCount < candidateCount) {
      candidateCount = item.sampleCount;
      candidateIdx = i;
    }
  }

  const targetIdx = candidateIdx !== -1 ? candidateIdx : fallbackZeroIdx;
  if (targetIdx === -1) return items;

  return items.map((item, idx) =>
    idx === targetIdx
      ? { ...item, sampleCount: null, complementarySuppressed: true }
      : item
  );
}

function normalizeBreakdownItems(
  raw: unknown,
  minCohortSize: number
): WatchRetentionBreakdownItem[] {
  const out: WatchRetentionBreakdownItem[] = [];
  for (const item of asArray(raw)) {
    const obj = asRecord(item);
    if (!obj) continue;
    const rawKey = obj.key ?? obj.label ?? obj.apiLevel ?? obj.versionCode ?? obj.appVersion;
    const key = typeof rawKey === "number" ? String(rawKey) : asString(rawKey);
    if (!key) continue;
    const label = asString(obj.label) || (
      obj.apiLevel != null
        ? `API ${String(obj.apiLevel)}`
        : obj.versionCode != null
          ? `vCode ${String(obj.versionCode)}`
          : key
    );
    const rawSample = asNullableNumber(obj.sampleCount ?? obj.count);
    const suppressed = Boolean(obj.suppressed) || (rawSample != null && rawSample > 0 && rawSample < minCohortSize);
    const sampleCount = suppressed
      ? null
      : rawSample != null
        ? Math.max(0, Math.floor(rawSample))
        : null;
    const failureRate = asNullableNumber(obj.failureRate);
    const successRate = asNullableNumber(obj.successRate) ?? (failureRate != null ? Math.max(0, Math.min(1, 1 - failureRate)) : null);
    out.push({
      key,
      label,
      sampleCount,
      suppressed,
      successRate: suppressed ? null : successRate,
      firstFrameP50Ms: suppressed ? null : asNullableNumber(obj.firstFrameP50Ms ?? obj.playerFirstFrameP50Ms),
      firstFrameP95Ms: suppressed ? null : asNullableNumber(obj.firstFrameP95Ms ?? obj.playerFirstFrameP95Ms),
      earlyExitRate: suppressed ? null : asNullableNumber(obj.earlyExitRate),
    });
  }
  return applyComplementarySuppression(out);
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
    playerFirstFrameP50Ms: suppressed ? null : asNullableNumber(obj.playerFirstFrameP50Ms ?? obj.p50Ms),
    playerFirstFrameP95Ms: suppressed ? null : asNullableNumber(obj.playerFirstFrameP95Ms ?? obj.p95Ms),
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
  const rebufMsObj = asRecord(obj.rebufferMs);
  const fb = asRecord(obj.fallbackStats);
  const cwv = asRecord(obj.coldVsWarm);

  const fallbackAttempts = asNullableNumber(fb?.attempts ?? obj.fallbackAttempts);
  const fallbackSuccesses = asNullableNumber(fb?.successes ?? obj.fallbackSuccesses);
  const fallbackRate =
    asNullableNumber(fb?.successRate) ??
    (fallbackAttempts != null && fallbackAttempts > 0 && fallbackSuccesses != null
      ? fallbackSuccesses / fallbackAttempts
      : null);

  return {
    streamResolveMs: normalizeLatencyPair(
      obj.streamResolve ?? obj.streamResolveMs ?? obj.stream_resolve_ms,
      minCohortSize
    ),
    playerPrepareMs: normalizeLatencyPair(
      obj.playerPrepare ?? obj.playerPrepareMs ?? obj.player_prepare_ms,
      minCohortSize
    ),
    playerFirstFrameMs: normalizeLatencyPair(
      obj.firstFrame ?? obj.playerFirstFrameMs ?? obj.player_first_frame_ms,
      minCohortSize
    ),
    successRate: obj.successRateSuppressed ? null : asNullableNumber(obj.successRate),
    totalAttempts: asNullableNumber(obj.totalAttempts),
    failureCategories,
    rebuffering: rebuf
      ? {
          sessionsWithRebuffer: asNullableNumber(rebuf.sessionsWithRebuffer),
          rebufferEvents: asNullableNumber(rebuf.rebufferEvents ?? rebuf.rebufferCount),
          rebufferRate: asNullableNumber(rebuf.rebufferRate),
          avgRebufferEventsPerSession: asNullableNumber(rebuf.avgRebufferEventsPerSession),
          avgRebufferDurationMs: asNullableNumber(rebuf.avgRebufferDurationMs),
        }
      : obj.rebufferCount != null || rebufMsObj != null
        ? {
            sessionsWithRebuffer: null,
            rebufferEvents: asNullableNumber(obj.rebufferCount),
            rebufferRate: null,
            avgRebufferEventsPerSession: null,
            avgRebufferDurationMs: asNullableNumber(rebufMsObj?.avgMs ?? rebufMsObj?.p50Ms),
          }
        : null,
    earlyExitRate: asNullableNumber(obj.earlyExitRate),
    fallbackStats:
      fb || fallbackAttempts != null || fallbackSuccesses != null
        ? {
            attempts: fallbackAttempts,
            successes: fallbackSuccesses,
            successRate: fallbackRate,
          }
        : null,
    failedResumes: asNullableNumber(obj.failedResumes ?? obj.failedResumeCount),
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
  const hasAnyKnownKey =
    "likes" in obj ||
    "like" in obj ||
    "titleLikes" in obj ||
    "episodeLikes" in obj ||
    "dislikes" in obj ||
    "dislike" in obj ||
    "titleDislikes" in obj ||
    "episodeDislikes" in obj ||
    "dismissals" in obj ||
    "not_interested" in obj ||
    "already_watched" in obj ||
    "hides" in obj;
  if (!hasAnyKnownKey) return null;
  const likes =
    asNullableNumber(obj.likes) ??
    asNullableNumber(obj.like) ??
    asNumber(obj.titleLikes, 0) + asNumber(obj.episodeLikes, 0);
  const dislikes =
    asNullableNumber(obj.dislikes) ??
    asNullableNumber(obj.dislike) ??
    asNumber(obj.titleDislikes, 0) + asNumber(obj.episodeDislikes, 0);
  const dismissals =
    asNullableNumber(obj.dismissals) ??
    (asNumber(obj.not_interested, 0) + asNumber(obj.already_watched, 0));
  const rawHides = asNullableNumber(obj.hides);
  const hides = rawHides === null ? null : Math.max(0, Math.floor(rawHides));
  const total =
    asNullableNumber(obj.total) ?? likes + dislikes + dismissals + (hides ?? 0);
  return {
    likes: Math.max(0, Math.floor(likes)),
    dislikes: Math.max(0, Math.floor(dislikes)),
    dismissals: Math.max(0, Math.floor(dismissals)),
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

  const clampCount = (val: number | null): number | null =>
    val == null ? null : Math.max(0, Math.floor(val));

  const byStrategy: WatchRetentionStrategyRow[] = [];
  for (const item of asArray(obj.byStrategy)) {
    const st = asRecord(item);
    if (!st) continue;
    const strategy = asString(st.strategy || st.id || st.key);
    if (!strategy) continue;
    const impressions = Math.max(0, Math.floor(asNumber(st.impressions, 0)));
    const opens = Math.max(0, Math.floor(asNumber(st.opens, 0)));
    const clampedDismissals = clampCount(asNullableNumber(st.dismissals));
    const clampedPlaybackStarts = clampCount(asNullableNumber(st.playbackStarts));
    const clampedQualifiedWatches = clampCount(asNullableNumber(st.qualifiedWatches));
    const clampedCompletions = clampCount(asNullableNumber(st.completions));
    const fallbackActivity = Math.max(
      opens,
      clampedDismissals ?? 0,
      clampedPlaybackStarts ?? 0,
      clampedQualifiedWatches ?? 0,
      clampedCompletions ?? 0
    );
    const suppressed =
      Boolean(st.suppressed) ||
      (impressions > 0
        ? impressions < minCohortSize
        : fallbackActivity > 0 && fallbackActivity < minCohortSize);
    byStrategy.push({
      strategy,
      label: asString(st.label) || humanizeSlug(strategy),
      impressions: suppressed ? null : impressions,
      opens: suppressed ? null : opens,
      dismissals: suppressed ? null : clampedDismissals,
      playbackStarts: suppressed ? null : clampedPlaybackStarts,
      qualifiedWatches: suppressed ? null : clampedQualifiedWatches,
      completions: suppressed ? null : clampedCompletions,
      ctr: suppressed ? null : (asNullableNumber(st.ctr) ?? (impressions > 0 ? opens / impressions : null)),
      qualifiedWatchRate: suppressed ? null : asNullableNumber(st.qualifiedWatchRate),
      suppressed,
    });
  }

  const byRailPosition: WatchRetentionRailRow[] = [];
  for (const item of asArray(obj.byRailPosition)) {
    const rl = asRecord(item);
    if (!rl) continue;
    const railId = asString(rl.railId || rl.rail || rl.id || rl.key);
    if (!railId) continue;
    const impressions = Math.max(0, Math.floor(asNumber(rl.impressions, 0)));
    const opens = Math.max(0, Math.floor(asNumber(rl.opens, 0)));
    const clampedDismissals = clampCount(asNullableNumber(rl.dismissals));
    const clampedPlaybackStarts = clampCount(asNullableNumber(rl.playbackStarts));
    const clampedQualifiedWatches = clampCount(asNullableNumber(rl.qualifiedWatches));
    const fallbackActivity = Math.max(
      opens,
      clampedDismissals ?? 0,
      clampedPlaybackStarts ?? 0,
      clampedQualifiedWatches ?? 0
    );
    const suppressed =
      Boolean(rl.suppressed) ||
      (impressions > 0
        ? impressions < minCohortSize
        : fallbackActivity > 0 && fallbackActivity < minCohortSize);
    const rawPos = rl.position ?? rl.positionBucket;
    const posBucket: string | number | null =
      typeof rawPos === "number" && Number.isFinite(rawPos)
        ? rawPos
        : typeof rawPos === "string" && rawPos.trim().length > 0
          ? rawPos.trim()
          : null;
    byRailPosition.push({
      railId,
      label: asString(rl.label) || humanizeSlug(railId),
      position: posBucket,
      impressions: suppressed ? null : impressions,
      opens: suppressed ? null : opens,
      dismissals: suppressed ? null : clampedDismissals,
      playbackStarts: suppressed ? null : clampedPlaybackStarts,
      qualifiedWatches: suppressed ? null : clampedQualifiedWatches,
      ctr: suppressed ? null : (asNullableNumber(rl.ctr) ?? (impressions > 0 ? opens / impressions : null)),
      qualifiedWatchRate: suppressed ? null : asNullableNumber(rl.qualifiedWatchRate),
      suppressed,
    });
  }

  const totalImpressions = asNullableNumber(obj.impressions);
  const rawRepeatRate = asNullableNumber(obj.repeatExposureRate);
  const rawRepeatCount = asNullableNumber(obj.repeatExposure);
  const repeatExposureRate =
    rawRepeatRate != null
      ? rawRepeatRate
      : rawRepeatCount != null && totalImpressions != null && totalImpressions > 0
        ? rawRepeatCount / totalImpressions
        : null;

  return {
    impressions: totalImpressions,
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
    repeatExposureRate,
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
    // Backend byCategory rows include numeric `suppressed` (count of held-back notifications),
    // which must NOT be coerced with Boolean(...) into a cohort privacy-suppression flag.
    const suppressed =
      c.suppressed === true ||
      c.openRateSuppressed === true ||
      (postedToOs > 0 && postedToOs < minCohortSize);
    byCategory.push({
      category,
      label: asString(c.label) || humanizeSlug(category),
      postedToOs,
      opened: Math.max(0, Math.floor(asNumber(c.opened, 0))),
      actioned: Math.max(0, Math.floor(asNumber(c.actioned, 0))),
      dismissed: Math.max(0, Math.floor(asNumber(c.dismissed, 0))),
      attributedQualifiedWatches: asNullableNumber(c.attributedQualifiedWatches),
      openRate: suppressed || postedToOs <= 0 ? null : asNullableNumber(c.openRate),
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
  const adds = asNullableNumber(obj.adds);
  const watchlistToPlay = asNullableNumber(obj.watchlistToPlay);
  const releaseRadarOpens = asNullableNumber(obj.releaseRadarOpens);
  const releaseRadarConversions = asNullableNumber(obj.releaseRadarConversions);
  const watchlistToPlayRate =
    asNullableNumber(obj.watchlistToPlayRate) ??
    (watchlistToPlay != null && adds != null && adds > 0
      ? Math.round((watchlistToPlay / adds) * 10000) / 10000
      : null);
  const releaseRadarConversionRate =
    asNullableNumber(obj.releaseRadarConversionRate) ??
    (releaseRadarConversions != null && releaseRadarOpens != null && releaseRadarOpens > 0
      ? Math.round((releaseRadarConversions / releaseRadarOpens) * 10000) / 10000
      : null);
  return {
    adds,
    removes: asNullableNumber(obj.removes),
    watchlistToPlay,
    watchlistToPlayRate,
    inferredFollows: asNullableNumber(obj.inferredFollows),
    explicitFollows: asNullableNumber(obj.explicitFollows),
    unfollows: asNullableNumber(obj.unfollows),
    releaseRadarOpens,
    releaseRadarConversions,
    releaseRadarConversionRate,
  };
}

export function normalizeExperimentsResponse(
  raw: unknown,
  minCohortSize = MIN_COHORT_SIZE_DEFAULT
): WatchRetentionExperimentsResponse {
  const defaultMinCohort =
    Number.isFinite(minCohortSize) && minCohortSize > 0
      ? Math.floor(minCohortSize)
      : MIN_COHORT_SIZE_DEFAULT;
  const obj = asRecord(raw);
  const itemsRaw = obj
    ? asArray(obj.items ?? obj.experiments)
    : asArray(raw);
  const items: WatchRetentionExperimentItem[] = [];

  for (const entry of itemsRaw) {
    const exp = asRecord(entry);
    if (!exp) continue;
    const id = asString(exp.id);
    if (!id) continue;
    const minSampleSize = Math.max(1, Math.floor(asNumber(exp.minSampleSize, defaultMinCohort)));

    const arms: WatchRetentionExperimentArm[] = [];
    for (const a of asArray(exp.arms)) {
      const armObj = asRecord(a);
      if (!armObj) continue;
      const arm = asString(armObj.arm || armObj.id || armObj.name);
      if (!arm) continue;
      const rawSample = asNullableNumber(armObj.sampleSize ?? armObj.sampleCount ?? armObj.n);
      // Privacy suppression uses the arm's cohort floor (defaulting to overview minCohortSize),
      // not the experiment-level statistical confidence target (minSampleSize, e.g. 100).
      const armMinCohort = Math.max(1, Math.floor(asNumber(armObj.minCohortSize, defaultMinCohort)));
      const suppressed = Boolean(armObj.suppressed) || (rawSample != null && rawSample > 0 && rawSample < armMinCohort);
      const sampleSize = suppressed ? null : rawSample != null ? Math.max(0, Math.floor(rawSample)) : null;
      const armGuardrails = asRecord(armObj.guardrails);
      const abandonRateSuppressed = suppressed
        || armGuardrails?.abandonRateSuppressed === true
        || armGuardrails?.suppressed === true;
      arms.push({
        arm,
        label: asString(armObj.label) || humanizeSlug(arm),
        sampleSize,
        isHoldout: Boolean(armObj.isHoldout || arm.toLowerCase().includes("holdout") || arm.toLowerCase() === "control"),
        primaryRate: suppressed ? null : asNullableNumber(armObj.primaryRate ?? armObj.rate),
        deltaVsHoldout: suppressed ? null : asNullableNumber(armObj.deltaVsHoldout),
        abandonRate: abandonRateSuppressed ? null : asNullableNumber(armGuardrails?.abandonRate),
        abandonRateSuppressed,
        suppressed,
        minCohortSize: armMinCohort,
      });
    }

    // Derive deltaVsHoldout when backend omits it on non-holdout unsuppressed arms.
    const holdoutArm = arms.find((a) => a.isHoldout && !a.suppressed && a.primaryRate != null);
    if (holdoutArm && holdoutArm.primaryRate != null) {
      for (const arm of arms) {
        if (!arm.isHoldout && !arm.suppressed && arm.deltaVsHoldout == null && arm.primaryRate != null) {
          arm.deltaVsHoldout = Math.round((arm.primaryRate - holdoutArm.primaryRate) * 10000) / 10000;
        }
      }
    }

    const guardrails: WatchRetentionExperimentGuardrail[] = [];
    for (const g of asArray(exp.guardrails)) {
      if (typeof g === "string" && g.trim().length > 0) {
        guardrails.push({ name: g.trim(), value: null, threshold: null, status: "tracked" });
        continue;
      }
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
      arms.reduce((acc, a) => acc + (a.sampleSize ?? 0), 0);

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
  const rawDays = asNullableNumber(obj.days);
  const range: WatchRetentionRange =
    rawRange === "7d" || rawRange === "14d" || rawRange === "30d" || rawRange === "90d"
      ? rawRange
      : rawDays === 7 || rawDays === 14 || rawDays === 30 || rawDays === 90
        ? (`${rawDays}d` as WatchRetentionRange)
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
        ? { items: normalizeExperimentsResponse(experimentsRaw, minCohortSize).items }
        : null,
    dataQuality,
  };
}
