import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveAllowedAdminProxyPath,
  resolveUpstreamAdminPath,
} from "../control-centre/bff-helpers.ts";
import {
  formatStorageBackendLabel,
  normalizeEiReactionCounts,
  normalizeEiV3Stats,
} from "../control-centre/ei-metrics.ts";
import { resolvePostedToOsCount } from "../control-centre/notifications.ts";
import {
  applyComplementarySuppression,
  formatCountOrNA,
  formatExperimentArmAbandonment,
  formatRateOrNA,
  formatSuppressedCohortCell,
  getExperimentConfidenceBadge,
  normalizeExperimentsResponse,
  normalizeWatchRetentionOverview,
  watchRetentionRangeToDays,
} from "../control-centre/watch-retention.ts";

test("BFF allowlist exposes analytics/watch-retention and analytics/experiments and maps upstream cleanly", () => {
  assert.equal(
    resolveAllowedAdminProxyPath(["analytics", "watch-retention"]),
    "analytics/watch-retention"
  );
  assert.equal(
    resolveAllowedAdminProxyPath(["analytics", "experiments"]),
    "analytics/experiments"
  );
  assert.equal(
    resolveUpstreamAdminPath("analytics/watch-retention"),
    "/config/v1/admin/analytics/watch-retention"
  );
  assert.equal(
    resolveUpstreamAdminPath("analytics/experiments"),
    "/config/v1/admin/analytics/experiments"
  );
  assert.equal(
    resolveAllowedAdminProxyPath(["analytics", "watch-retention", "raw"]),
    null
  );
  assert.equal(
    resolveAllowedAdminProxyPath(["analytics", "experiments", "export"]),
    null
  );
});

test("formatSuppressedCohortCell suppresses small cohorts and never renders 0% for missing or suppressed cells", () => {
  assert.equal(formatSuppressedCohortCell(null), "N/A");
  assert.equal(formatSuppressedCohortCell(undefined), "N/A");
  assert.equal(
    formatSuppressedCohortCell({ count: 3, rate: null, suppressed: true, minCohortSize: 10 }),
    "Suppressed (<10)"
  );
  assert.equal(
    formatSuppressedCohortCell({ count: 5, rate: 0.4, suppressed: true, minCohortSize: 10 }),
    "Suppressed (<10)"
  );
  assert.equal(
    formatSuppressedCohortCell({ count: 4, rate: null, suppressed: false, minCohortSize: 10 }),
    "Suppressed (<10)"
  );
  assert.equal(
    formatSuppressedCohortCell({ count: 0, rate: null, suppressed: false, minCohortSize: 10 }),
    "N/A"
  );
  assert.equal(
    formatSuppressedCohortCell({ count: 18, rate: 0.425, suppressed: false, minCohortSize: 10 }),
    "42.5%"
  );
  assert.notEqual(
    formatSuppressedCohortCell({ count: 2, rate: null, suppressed: true, minCohortSize: 10 }),
    "0%"
  );
});

test("normalizeWatchRetentionOverview handles empty, missing, stale, and full payloads safely", () => {
  const empty = normalizeWatchRetentionOverview(null, "30d");
  assert.equal(empty.range, "30d");
  assert.equal(empty.northStar, null);
  assert.deepEqual(empty.cohorts.installationCohorts, []);
  assert.deepEqual(empty.cohorts.firstQualifiedWatchCohorts, []);
  assert.equal(empty.watchFunnel, null);
  assert.equal(empty.playbackQuality, null);
  assert.equal(empty.recommendationQuality, null);
  assert.equal(empty.notificationEffectiveness, null);
  assert.equal(empty.watchlistAndFollowing, null);
  assert.equal(empty.experiments, null);
  assert.equal(empty.dataQuality.storageBackendLabel, "Unknown");
  assert.equal(empty.dataQuality.minCohortSize, 10);
  assert.equal(empty.dataQuality.stale, false);

  const stale = normalizeWatchRetentionOverview({
    range: "7d",
    dataQuality: {
      storageBackend: "sqlite",
      ttlPolicyConfirmed: true,
      lastPrunedAtMs: 1_765_000_000_000,
      minCohortSize: 10,
      snapshotFreshnessSec: 3600,
      stale: true,
      notes: ["Using cached snapshot"],
    },
  });
  assert.equal(stale.range, "7d");
  assert.equal(stale.dataQuality.storageBackendLabel, "SQLite WAL");
  assert.equal(stale.dataQuality.stale, true);
  assert.equal(stale.dataQuality.ttlPolicyConfirmed, true);
  assert.deepEqual(stale.dataQuality.notes, ["Using cached snapshot"]);

  const full = normalizeWatchRetentionOverview({
    range: "14d",
    generatedAt: "2026-12-23T06:00:00Z",
    northStar: {
      weeklyQualifiedReturnWatchers: 42,
      eligibleInstallations: 120,
      returnWatcherRate: 0.35,
      qualifiedWatchPolicy: "60s playback or 25% episode progress",
      suppressed: false,
      minCohortSize: 10,
      trend: [
        { date: "2026-12-22", weeklyQualifiedReturnWatchers: 40, eligibleInstallations: 118, returnWatcherRate: 0.339, suppressed: false },
      ],
    },
    cohorts: {
      installationCohorts: [
        {
          cohortStartDate: "2026-12-01",
          cohortSize: 25,
          d1: { count: 12, rate: 0.48, suppressed: false, minCohortSize: 10 },
          d7: { count: 5, rate: null, suppressed: true, minCohortSize: 10 },
        },
      ],
      firstQualifiedWatchCohorts: [
        {
          cohortStartDate: "2026-12-02",
          cohortSize: 15,
          d1: { count: 9, rate: 0.6, suppressed: false, minCohortSize: 10 },
        },
      ],
    },
    notificationEffectiveness: {
      evaluated: 100,
      eligible: 60,
      suppressed: 40,
      suppressedByReason: { quiet_hours: 25, daily_cap: 15 },
      postedToOs: 50,
      delivered: 999,
      opened: 10,
      byCategory: [
        { category: "movies_resume", postedToOs: 20, opened: 6, actioned: 4, dismissed: 2, openRate: 0.3 },
        { category: "inbox_digest", delivered: 12, opened: 2, actioned: 1, dismissed: 3, openRate: 0.167 },
      ],
    },
    playbackQuality: {
      stream_resolve_ms: { p50: 420, p95: 1350, sampleCount: 80, suppressed: false },
      player_first_frame_ms: { p50: 980, p95: 2500, sampleCount: 6, suppressed: false },
    },
    recommendationQuality: {
      impressions: 500,
      opens: 55,
      reactionCounts: { likes: 14, dislikes: 3, dismissals: 9, hides: 2, total: 28 },
    },
    experiments: {
      items: [
        {
          id: "rec_rank_v2",
          name: "Recommendation Ranking V2",
          enabled: true,
          status: "running",
          policyVersion: "v2.1",
          minSampleSize: 100,
          primaryMetric: "weekly_qualified_return_watchers",
          arms: [
            { arm: "holdout", label: "Holdout", sampleSize: 40, isHoldout: true, primaryRate: 0.25 },
            { arm: "treatment", label: "Treatment", sampleSize: 45, primaryRate: 0.31, deltaVsHoldout: 0.06 },
          ],
          guardrails: [{ name: "early_exit_rate", value: 0.12, threshold: 0.2, status: "healthy" }],
        },
      ],
    },
    dataQuality: { storageBackend: "firestore", minCohortSize: 10, stale: false },
  });

  assert.equal(full.northStar?.returnWatcherRate, 0.35);
  assert.equal(full.cohorts.installationCohorts[0].d7?.rate, null);
  assert.equal(full.notificationEffectiveness?.postedToOs, 50);
  assert.equal(full.notificationEffectiveness?.suppressedByReason[0].reason, "quiet_hours");
  assert.equal(full.notificationEffectiveness?.byCategory[0].postedToOs, 20);
  assert.equal(full.notificationEffectiveness?.byCategory[1].postedToOs, 12);
  assert.equal(full.playbackQuality?.streamResolveMs?.p95Ms, 1350);
  // Small sample (6 < 10) auto-suppressed even when flag omitted
  assert.equal(full.playbackQuality?.playerFirstFrameMs?.suppressed, true);
  assert.equal(full.playbackQuality?.playerFirstFrameMs?.p50Ms, null);
  assert.equal(full.recommendationQuality?.reactionCounts?.likes, 14);
  assert.equal(full.experiments?.items[0].totalSampleSize, 85);
  assert.equal(full.dataQuality.storageBackendLabel, "Firestore");
});

test("ei-metrics normalizes reactionCounts and maps storageBackend labels honestly", () => {
  assert.equal(formatStorageBackendLabel("sqlite"), "SQLite WAL");
  assert.equal(formatStorageBackendLabel("sqlite_local"), "SQLite WAL");
  assert.equal(formatStorageBackendLabel("firestore"), "Firestore");
  assert.equal(formatStorageBackendLabel("in_memory"), "In-Memory");
  assert.equal(formatStorageBackendLabel(null), "Unknown");

  const reactions = normalizeEiReactionCounts({
    titleLikes: 8,
    titleDislikes: 2,
    episodeLikes: 5,
    episodeDislikes: 1,
    total: 16,
    scopesWithReactions: 4,
  });
  assert.deepEqual(reactions, {
    likes: 13,
    dislikes: 3,
    titleLikes: 8,
    titleDislikes: 2,
    episodeLikes: 5,
    episodeDislikes: 1,
    dismissals: 0,
    hides: 0,
    total: 16,
    scopesWithReactions: 4,
  });

  const stats = normalizeEiV3Stats({
    storageBackend: "sqlite",
    reactionCounts: {
      titleLikes: 3,
      titleDislikes: 1,
      episodeLikes: 2,
      episodeDislikes: 0,
      dismissals: 4,
      total: 10,
      scopesWithReactions: 2,
    },
  });
  assert.equal(stats.storageBackendLabel, "SQLite WAL");
  assert.equal(stats.reactionCounts?.likes, 5);
  assert.equal(stats.reactionCounts?.dislikes, 1);
  assert.equal(stats.reactionCounts?.dismissals, 4);
  assert.equal(stats.reactionCounts?.total, 10);
});

test("Posted to OS prefers postedToOs and falls back to delivered then posted", () => {
  assert.equal(resolvePostedToOsCount({ postedToOs: 42, delivered: 10, posted: 5 }), 42);
  assert.equal(resolvePostedToOsCount({ delivered: 17, posted: 5 }), 17);
  assert.equal(resolvePostedToOsCount({ posted: 9 }), 9);
  assert.equal(resolvePostedToOsCount({}), 0);
});

test("normalizeWatchRetentionOverview parses exact Laterbox-API backend payload shape", () => {
  const apiFixture = {
    days: 30,
    generatedAt: "2026-12-23T06:55:00Z",
    northStar: {
      date: "2026-12-23",
      weeklyQualifiedReturnWatchers: 14,
      eligibleInstallations: 40,
      returnWatcherRate: 0.35,
      rate: 0.35,
      suppressed: false,
      minCohortSize: 10,
      trend: [],
      qualifiedWatchPolicy: {
        qualifiedWatchMinMs: 120000,
        qualifiedWatchMaxMs: 600000,
        qualifiedWatchRatio: 0.25,
        minCohortSize: 10,
      },
    },
    cohorts: {
      installationCohorts: {
        d1: { dayOffset: 1, cohortSize: 20, retained: 9, rate: 0.45, suppressed: false, minCohortSize: 10 },
        rows: [
          {
            cohortDay: "2026-12-10",
            cohortSize: 20,
            suppressed: false,
            minCohortSize: 10,
            d1: { suppressed: false, minCohortSize: 10, mature: true, retained: 9, rate: 0.45 },
            d7: { suppressed: true, minCohortSize: 10, rate: null, mature: false },
          },
          {
            cohortDay: "2026-12-11",
            cohortSize: null,
            suppressed: true,
            minCohortSize: 10,
            d1: { suppressed: true, minCohortSize: 10, rate: null },
          },
        ],
      },
      firstQualifiedWatchCohorts: {
        rows: [],
      },
    },
    watchFunnel: {
      impression: 200,
      open: 80,
      playbackStart: 50,
      firstFrame: 46,
      meaningfulWatch: 38,
      qualifiedWatch: 30,
      completion: 15,
      abandoned: 5,
      returnDay: 14,
      returnDaySuppressed: false,
      byEntryPoint: [
        {
          entryPoint: "tonights_three",
          impression: 100,
          open: 45,
          playbackStart: 30,
          firstFrame: 28,
          meaningfulWatch: 24,
          qualifiedWatch: 20,
          completion: 10,
          abandoned: 2,
        },
      ],
    },
    playbackQuality: {
      streamResolve: { count: 40, p50Ms: 380, p95Ms: 1100, avgMs: 490 },
      playerPrepare: { count: 40, p50Ms: 220, p95Ms: 650, avgMs: 280 },
      firstFrame: { count: 40, p50Ms: 910, p95Ms: 2200, avgMs: 1050 },
      rebufferMs: { count: 12, p50Ms: 450, p95Ms: 1200, avgMs: 520 },
      rebufferCount: 12,
      successRate: 0.92,
      successRateSuppressed: false,
      failureCategories: [{ category: "network_timeout", count: 3 }],
      earlyExitCount: 5,
      fallbackAttempts: 8,
      fallbackSuccesses: 6,
      failedResumeCount: 2,
      coldVsWarm: {
        cold: { count: 25, p50Ms: 1200, p95Ms: 2600 },
        warm: { count: 15, p50Ms: 480, p95Ms: 950 },
      },
      byApiLevel: [
        { apiLevel: 31, suppressed: false, minCohortSize: 10, sampleCount: 18, firstFrameP50Ms: 950, firstFrameP95Ms: 2100, failureRate: 0.05 },
        { apiLevel: 34, suppressed: true, minCohortSize: 10, rate: null },
      ],
      byAppVersion: [
        { versionCode: 1096, suppressed: false, minCohortSize: 10, sampleCount: 22, firstFrameP50Ms: 880, firstFrameP95Ms: 1900, failureRate: 0.04 },
      ],
    },
    recommendationQuality: {
      impressions: 120,
      opens: 30,
      selected: 20,
      playbackStarts: 50,
      firstFrames: 46,
      meaningfulWatches: 38,
      qualifiedWatches: 30,
      completions: 15,
      watchlistAdds: 12,
      dismissals: 8,
      likes: 9,
      dislikes: 2,
      reactionCounts: { likes: 9, dislikes: 2, total: 11 },
      repeatExposure: 4,
      byStrategy: [{ strategy: "tonights_three", impressions: 40, opens: 16, dismissals: 2 }],
      byRailPosition: [{ rail: "tonights_three", positionBucket: 1, impressions: 40, opens: 16, dismissals: 2 }],
    },
    experiments: {
      experiments: [
        {
          id: "nbw_v1",
          name: "Next Best Watch v1",
          enabled: false,
          rolloutPercent: 0,
          primaryMetric: "weekly_qualified_return_watchers",
          guardrails: ["abandonRate"],
          minSampleSize: 100,
          status: "insufficient_sample",
          arms: [
            { arm: "control", suppressed: false, minCohortSize: 10, sampleSize: 12, qualifiedReturnWatchers: 3, rate: 0.25 },
            { arm: "treatment", suppressed: true, minCohortSize: 10, sampleSize: null, rate: null },
          ],
        },
      ],
    },
    dataQuality: {
      storageBackend: "sqlite",
      ttlPolicyConfirmed: false,
      lastPrunedAtMs: 1798000000000,
      minCohortSize: 10,
      snapshotFreshnessSec: 0,
      stale: false,
      notes: ["Cohorts below 10 suppressed."],
    },
  };

  const normalized = normalizeWatchRetentionOverview(apiFixture);
  assert.equal(normalized.range, "30d");
  assert.equal(normalized.northStar?.qualifiedWatchPolicy, "2m–10m · 25% runtime · min cohort 10");
  assert.equal(normalized.cohorts.installationCohorts[0].cohortStartDate, "2026-12-10");
  assert.equal(normalized.cohorts.installationCohorts[0].d1?.rate, 0.45);
  assert.equal(normalized.cohorts.installationCohorts[1].d1?.suppressed, true);
  assert.equal(normalized.watchFunnel?.stages.length, 8);
  assert.equal(normalized.watchFunnel?.stages[0].count, 200);
  assert.equal(normalized.watchFunnel?.stages[7].count, 14);
  assert.equal(normalized.watchFunnel?.byEntryPoint[0].entryPoint, "tonights_three");
  assert.equal(normalized.watchFunnel?.byEntryPoint[0].stages[0].count, 100);
  assert.equal(normalized.playbackQuality?.streamResolveMs?.p95Ms, 1100);
  assert.equal(normalized.playbackQuality?.playerPrepareMs?.p50Ms, 220);
  assert.equal(normalized.playbackQuality?.playerFirstFrameMs?.p50Ms, 910);
  assert.equal(normalized.playbackQuality?.fallbackStats?.successRate, 0.75);
  assert.equal(normalized.playbackQuality?.failedResumes, 2);
  assert.equal(normalized.playbackQuality?.coldVsWarm?.cold?.playerFirstFrameP50Ms, 1200);
  assert.equal(normalized.playbackQuality?.byApiLevel[0].label, "API 31");
  assert.equal(normalized.playbackQuality?.byApiLevel[0].successRate, 0.95);
  assert.equal(normalized.playbackQuality?.byApiLevel[1].suppressed, true);
  assert.equal(normalized.playbackQuality?.byAppVersion[0].label, "vCode 1096");
  assert.equal(normalized.recommendationQuality?.byStrategy[0].ctr, 0.4);
  assert.equal(normalized.recommendationQuality?.byRailPosition[0].railId, "tonights_three");
  assert.equal(normalized.experiments?.items[0].id, "nbw_v1");
  assert.equal(normalized.experiments?.items[0].guardrails[0].name, "abandonRate");
  assert.equal(normalized.experiments?.items[0].arms[0].primaryRate, 0.25);
  assert.equal(normalized.experiments?.items[0].arms[1].suppressed, true);
  assert.equal(normalized.dataQuality.storageBackendLabel, "SQLite WAL");
});

test("normalizeExperimentsResponse enforces per-arm minCohortSize separately from experiment minSampleSize", () => {
  const res = normalizeExperimentsResponse({
    items: [
      {
        id: "exp_privacy",
        minSampleSize: 200,
        arms: [
          { arm: "control", minCohortSize: 15, sampleSize: 14, rate: 0.2 },
          { arm: "treatment", minCohortSize: 15, sampleSize: 15, rate: 0.3 },
        ],
      },
    ],
  });
  assert.equal(res.items[0].arms[0].suppressed, true);
  assert.equal(res.items[0].arms[0].primaryRate, null);
  assert.equal(res.items[0].arms[1].suppressed, false);
  assert.equal(res.items[0].arms[1].primaryRate, 0.3);
});

test("experiment confidence badge distinguishes Insufficient sample, Directional, and Ready", () => {
  assert.deepEqual(getExperimentConfidenceBadge(45, 100), {
    label: "Insufficient sample",
    tone: "warning",
  });
  assert.deepEqual(getExperimentConfidenceBadge(120, 100), {
    label: "Directional",
    tone: "info",
  });
  assert.deepEqual(getExperimentConfidenceBadge(250, 100), {
    label: "Ready",
    tone: "success",
  });
  assert.deepEqual(getExperimentConfidenceBadge(110, 100, "ready"), {
    label: "Ready",
    tone: "success",
  });

  const exps = normalizeExperimentsResponse({ items: [] });
  assert.deepEqual(exps.items, []);
});

test("normalizeWatchRetentionOverview aligns with backend contract edge cases (E-01..E-06)", () => {
  assert.equal(watchRetentionRangeToDays("7d"), 7);
  assert.equal(watchRetentionRangeToDays("14d"), 14);
  assert.equal(watchRetentionRangeToDays("30d"), 30);
  assert.equal(watchRetentionRangeToDays("90d"), 90);

  const normalized = normalizeWatchRetentionOverview(
    {
      days: 14,
      cohorts: {
        installationCohorts: [
          {
            cohortDay: "2026-12-01",
            cohortSize: 42,
            suppressed: false,
            d1: { retained: 14, rate: 1 / 3, suppressed: false, mature: true, minCohortSize: 10 },
            d7: { retained: null, rate: null, suppressed: false, mature: false, minCohortSize: 10 },
          },
          {
            cohortDay: "2026-12-02",
            cohortSize: 5,
            suppressed: true,
            d1: { retained: 2, rate: 0.4, suppressed: true, mature: true, minCohortSize: 10 },
          },
        ],
      },
      playbackQuality: {
        coldVsWarm: {
          cold: { sampleCount: 25, suppressed: false, p50Ms: 850, successRate: 0.92 },
        },
      },
      recommendationQuality: {
        impressions: 200,
        repeatExposure: 50,
        reactionCounts: { like: 12, dislike: 3 },
        byRailPosition: [
          { railId: "tonights_three", positionBucket: "1-3", impressions: 40, opens: 10 },
        ],
      },
      experiments: {
        items: [
          {
            id: "exp_suppressed",
            minSampleSize: 20,
            arms: [
              { arm: "control", sampleSize: 4, suppressed: true, primaryRate: 0.5 },
              { arm: "treatment", sampleSize: 30, suppressed: false, primaryRate: 0.6 },
            ],
          },
        ],
      },
    },
    "30d"
  );

  assert.equal(normalized.range, "14d");
  assert.equal(normalized.cohorts.installationCohorts[0].d1?.count, 14);
  assert.equal(formatSuppressedCohortCell(normalized.cohorts.installationCohorts[0].d7), "Immature");
  assert.equal(normalized.cohorts.installationCohorts[1].cohortSize, null);
  assert.equal(normalized.playbackQuality?.coldVsWarm?.cold?.playerFirstFrameP50Ms, 850);
  assert.equal(normalized.playbackQuality?.coldVsWarm?.cold?.streamResolveP50Ms, null);
  assert.equal(normalized.recommendationQuality?.repeatExposureRate, 0.25);
  assert.deepEqual(normalized.recommendationQuality?.reactionCounts, {
    likes: 12,
    dislikes: 3,
    dismissals: 0,
    hides: null,
    total: 15,
  });
  assert.equal(normalized.recommendationQuality?.byRailPosition[0].position, "1-3");
  assert.equal(normalized.experiments?.items[0].arms[0].sampleSize, null);
  assert.equal(normalized.experiments?.items[0].arms[0].primaryRate, null);

  const emptyReactions = normalizeWatchRetentionOverview({
    recommendationQuality: { reactionCounts: { unexpectedKey: 5 } },
  });
  assert.equal(emptyReactions.recommendationQuality?.reactionCounts, null);
});

test("audit regressions: >100% ratios, authoritative experiment status, funnel anchor, watchlist rates, and derived deltaVsHoldout", () => {
  // Ratios > 1.0 must NOT be under-reported by 100x
  assert.equal(formatRateOrNA(1.5), "150.0%");
  assert.equal(formatRateOrNA(0.425), "42.5%");

  // Authoritative backend experiment status must not be overridden by 2x sampleSize heuristic
  assert.deepEqual(getExperimentConfidenceBadge(260, 100, "directional"), {
    label: "Directional",
    tone: "info",
  });
  assert.deepEqual(getExperimentConfidenceBadge(150, 100, "insufficient_sample"), {
    label: "Insufficient sample",
    tone: "warning",
  });

  // Entry points with impression=0 fall back to open/playbackStart as funnel anchor,
  // Watchlist and radar rates derive from counts. Experiment arms keep their own rates.
  const ov = normalizeWatchRetentionOverview({
    days: 30,
    watchFunnel: {
      impression: 0,
      open: 0,
      playbackStart: 40,
      firstFrame: 36,
      meaningfulWatch: 30,
      qualifiedWatch: 24,
      completion: 12,
    },
    watchlistAndFollowing: {
      adds: 50,
      watchlistToPlay: 20,
      releaseRadarOpens: 40,
      releaseRadarConversions: 10,
    },
    experiments: {
      experiments: [
        {
          id: "rank_test",
          name: "Rank Test",
          enabled: true,
          status: "ready",
          minSampleSize: 50,
          guardrails: ["abandonRate"],
          arms: [
            {
              arm: "control",
              sampleSize: 60,
              rate: 0.25,
              guardrails: { abandonRate: 0.08, abandonRateSuppressed: false },
            },
            {
              arm: "treatment",
              sampleSize: 65,
              rate: 0.33,
              guardrails: { abandonRate: 0.06, abandonRateSuppressed: false },
            },
          ],
        },
      ],
    },
  });

  const ffStage = ov.watchFunnel?.stages.find((s) => s.id === "firstFrame");
  assert.equal(ffStage?.conversionFromStart, 0.9);
  assert.equal(ov.watchlistAndFollowing?.watchlistToPlayRate, 0.4);
  assert.equal(ov.watchlistAndFollowing?.releaseRadarConversionRate, 0.25);
  assert.equal(ov.experiments?.items[0].arms[1].deltaVsHoldout, 0.08);
  assert.equal(ov.experiments?.items[0].guardrails[0].value, null);
  assert.deepEqual(ov.experiments?.items[0].arms.map((arm) => arm.abandonRate), [0.08, 0.06]);
});

test("notification byCategory numeric suppressed count does not trigger cohort privacy suppression", () => {
  const ov = normalizeWatchRetentionOverview({
    days: 30,
    notificationEffectiveness: {
      postedToOs: 144,
      opened: 4,
      suppressed: 1071,
      byCategory: [
        {
          category: "movies_resume",
          postedToOs: 52,
          opened: 2,
          dismissed: 38,
          suppressed: 228, // numeric count of held-back notifications, NOT privacy flag!
          openRate: 0.0385,
        },
        {
          category: "movies_new_season",
          postedToOs: 5,
          opened: 0,
          dismissed: 4,
          suppressed: 187,
          openRate: 0,
        },
        {
          category: "explicit_privacy_flag",
          postedToOs: 25,
          opened: 3,
          dismissed: 2,
          suppressed: true,
          openRate: 0.12,
        },
      ],
    },
  });

  const rows = ov.notificationEffectiveness?.byCategory ?? [];
  assert.equal(rows.length, 3);
  assert.equal(rows[0].category, "movies_resume");
  assert.equal(rows[0].suppressed, false);
  assert.equal(rows[0].openRate, 0.0385);
  assert.equal(rows[1].category, "movies_new_season");
  assert.equal(rows[1].suppressed, true);
  assert.equal(rows[1].openRate, null);
  assert.equal(rows[2].category, "explicit_privacy_flag");
  assert.equal(rows[2].suppressed, true);
  assert.equal(rows[2].openRate, null);
});

test("experiment abandonment is displayed per arm and respects guardrail privacy", () => {
  const { items: [experiment] } = normalizeExperimentsResponse({
    items: [{
      id: "ranking",
      guardrails: ["abandonRate"],
      arms: [
        { arm: "control", sampleSize: 1_000, guardrails: { abandonRate: 0.04 } },
        { arm: "treatment", sampleSize: 25, guardrails: { abandonRate: 0.48 } },
        { arm: "zero", sampleSize: 25, guardrails: { abandonRate: 0 } },
        { arm: "private_events", sampleSize: 200,
          guardrails: { abandonRate: 0.9, abandonRateSuppressed: true } },
        { arm: "private_arm", sampleSize: 2, guardrails: { abandonRate: 0.8 } },
        { arm: "missing", sampleSize: 200 },
      ],
    }],
  });
  assert.deepEqual(experiment.guardrails, [
    { name: "abandonRate", value: null, threshold: null, status: "tracked" },
  ]);
  assert.deepEqual(experiment.arms.map((arm) => arm.abandonRate), [0.04, 0.48, 0, null, null, null]);
  assert.deepEqual(experiment.arms.map(formatExperimentArmAbandonment),
    ["4.0%", "48.0%", "0.0%", "Suppressed", "Suppressed", "N/A"]);
});

test("Hides displays explicit zero and leaves unreported counts as N/A", () => {
  for (const [reactionCounts, hides, label] of [
    [{ likes: 1, hides: 0 }, 0, "0"],
    [{ likes: 1, hides: 3 }, 3, "3"],
    [{ likes: 1 }, null, "N/A"],
    [{ likes: 1, hides: null }, null, "N/A"],
    [{ likes: 1, hides: undefined }, null, "N/A"],
  ] as const) {
    const overview = normalizeWatchRetentionOverview({ recommendationQuality: { reactionCounts } });
    assert.equal(overview.recommendationQuality?.reactionCounts?.hides, hides);
    assert.equal(formatCountOrNA(overview.recommendationQuality?.reactionCounts?.hides), label);
  }
  assert.equal(formatCountOrNA(normalizeWatchRetentionOverview({}).recommendationQuality?.reactionCounts?.hides),
    "N/A");
});

test("suppressed API/app-version breakdown rows mask sampleCount to null and zero-posted notification categories yield N/A openRate", () => {
  const ov = normalizeWatchRetentionOverview({
    days: 30,
    playbackQuality: {
      byApiLevel: [
        { apiLevel: 33, suppressed: true },
        { apiLevel: 34, sampleCount: 5, suppressed: true, successRate: 0.8 },
        { apiLevel: 35, sampleCount: 42, suppressed: false, successRate: 0.95 },
      ],
      byAppVersion: [
        { versionCode: 232, suppressed: true },
        { versionCode: 233, sampleCount: 28, suppressed: false, successRate: 0.92 },
      ],
    },
    notificationEffectiveness: {
      byCategory: [
        {
          category: "inbox_helpful_tip",
          postedToOs: 0,
          opened: 0,
          actioned: 0,
          dismissed: 0,
          suppressed: 12,
          openRate: 0,
        },
        {
          category: "movies_resume",
          postedToOs: 50,
          opened: 5,
          actioned: 2,
          dismissed: 30,
          suppressed: 40,
          openRate: 0.1,
        },
      ],
    },
  });

  const apiRows = ov.playbackQuality?.byApiLevel ?? [];
  assert.equal(apiRows[0].suppressed, true);
  assert.equal(apiRows[0].sampleCount, null);
  assert.equal(apiRows[1].suppressed, true);
  assert.equal(apiRows[1].sampleCount, null);
  assert.equal(apiRows[1].successRate, null);
  assert.equal(apiRows[2].suppressed, false);
  assert.equal(apiRows[2].sampleCount, 42);

  const verRows = ov.playbackQuality?.byAppVersion ?? [];
  assert.equal(verRows[0].suppressed, true);
  assert.equal(verRows[0].sampleCount, null);
  // Single suppressed row triggers complementary suppression on the companion row.
  assert.equal(verRows[1].suppressed, false);
  assert.equal(verRows[1].complementarySuppressed, true);
  assert.equal(verRows[1].sampleCount, null);
  assert.equal(verRows[1].successRate, 0.92);

  const catRows = ov.notificationEffectiveness?.byCategory ?? [];
  assert.equal(catRows[0].category, "inbox_helpful_tip");
  assert.equal(catRows[0].postedToOs, 0);
  assert.equal(catRows[0].suppressed, false);
  assert.equal(catRows[0].openRate, null);
  assert.equal(formatRateOrNA(catRows[0].openRate, catRows[0].postedToOs), "N/A");
  assert.equal(formatRateOrNA(0, 0), "N/A");
  assert.equal(catRows[1].openRate, 0.1);
  assert.equal(formatRateOrNA(catRows[1].openRate, catRows[1].postedToOs), "10.0%");
});

test("complementary suppression prevents recovering a single suppressed breakdown row by subtraction", () => {
  // Single suppressed row (5 samples) among 3 API levels totaling 73 samples.
  const ov = normalizeWatchRetentionOverview({
    days: 30,
    playbackQuality: {
      firstFrame: { count: 73, p50Ms: 900, p95Ms: 2100 },
      byApiLevel: [
        { apiLevel: 32, sampleCount: 5, suppressed: false, successRate: 0.6 }, // auto-suppressed (<10)
        { apiLevel: 33, sampleCount: 18, suppressed: false, successRate: 0.89, firstFrameP50Ms: 980, firstFrameP95Ms: 2200, earlyExitRate: 0.11 },
        { apiLevel: 35, sampleCount: 50, suppressed: false, successRate: 0.96, firstFrameP50Ms: 850, firstFrameP95Ms: 1900, earlyExitRate: 0.04 },
      ],
      byAppVersion: [
        { versionCode: 232, suppressed: true },
        { versionCode: 233, sampleCount: 28, suppressed: false, successRate: 0.93 },
      ],
    },
  });

  const apiRows = ov.playbackQuality?.byApiLevel ?? [];
  assert.equal(apiRows[0].suppressed, true);
  assert.equal(apiRows[0].sampleCount, null);
  assert.equal(apiRows[1].suppressed, false);
  assert.equal(apiRows[1].complementarySuppressed, true);
  assert.equal(apiRows[1].sampleCount, null);
  // Non-identifying metrics stay visible on the complementary-suppressed row.
  assert.equal(apiRows[1].successRate, 0.89);
  assert.equal(apiRows[1].firstFrameP50Ms, 980);
  assert.equal(apiRows[1].firstFrameP95Ms, 2200);
  assert.equal(apiRows[1].earlyExitRate, 0.11);
  assert.equal(apiRows[2].suppressed, false);
  assert.equal(apiRows[2].complementarySuppressed, undefined);
  assert.equal(apiRows[2].sampleCount, 50);

  // Subtracting visible breakdown counts from total first-frame count does not reveal 5.
  const totalSamples = ov.playbackQuality?.playerFirstFrameMs?.sampleCount ?? 0;
  const visibleSum = apiRows.reduce((acc, r) => acc + (r.sampleCount ?? 0), 0);
  assert.equal(totalSamples - visibleSum, 23);
  assert.notEqual(totalSamples - visibleSum, 5);

  // Idempotent: re-applying does not mask an additional unsuppressed row.
  const reapplied = applyComplementarySuppression(apiRows);
  assert.equal(reapplied[2].sampleCount, 50);
  assert.equal(reapplied[2].complementarySuppressed, undefined);

  // Two-row breakdown with one suppressed row hides both counts so visibleSum is 0.
  const verRows = ov.playbackQuality?.byAppVersion ?? [];
  assert.equal(verRows[0].suppressed, true);
  assert.equal(verRows[1].complementarySuppressed, true);
  assert.equal(verRows[1].sampleCount, null);
  assert.equal(verRows.reduce((acc, r) => acc + (r.sampleCount ?? 0), 0), 0);

  // Zero suppressed rows leave all counts visible.
  const noneSuppressed = applyComplementarySuppression([
    { key: "33", label: "API 33", sampleCount: 15, suppressed: false, successRate: 0.9, firstFrameP50Ms: null, firstFrameP95Ms: null, earlyExitRate: null },
    { key: "35", label: "API 35", sampleCount: 40, suppressed: false, successRate: 0.95, firstFrameP50Ms: null, firstFrameP95Ms: null, earlyExitRate: null },
  ]);
  assert.deepEqual(noneSuppressed.map((r) => r.sampleCount), [15, 40]);

  // Prefers masking the smallest positive unsuppressed row over a 0-count row.
  const withZeroRow = applyComplementarySuppression([
    { key: "32", label: "API 32", sampleCount: null, suppressed: true, successRate: null, firstFrameP50Ms: null, firstFrameP95Ms: null, earlyExitRate: null },
    { key: "33", label: "API 33", sampleCount: 0, suppressed: false, successRate: null, firstFrameP50Ms: null, firstFrameP95Ms: null, earlyExitRate: null },
    { key: "35", label: "API 35", sampleCount: 40, suppressed: false, successRate: 0.95, firstFrameP50Ms: null, firstFrameP95Ms: null, earlyExitRate: null },
  ]);
  assert.equal(withZeroRow[1].complementarySuppressed, undefined);
  assert.equal(withZeroRow[1].sampleCount, 0);
  assert.equal(withZeroRow[2].complementarySuppressed, true);
  assert.equal(withZeroRow[2].sampleCount, null);
});
