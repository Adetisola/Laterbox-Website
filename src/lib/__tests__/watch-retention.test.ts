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
  formatSuppressedCohortCell,
  getExperimentConfidenceBadge,
  normalizeExperimentsResponse,
  normalizeWatchRetentionOverview,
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
