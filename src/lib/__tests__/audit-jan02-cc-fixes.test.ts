import test from "node:test";
import assert from "node:assert/strict";
import {
  humanizeWatchRetentionSlug,
  normalizeWatchRetentionOverview,
} from "../control-centre/watch-retention.ts";

test("humanizeWatchRetentionSlug formats ALL_CAPS and snake_case labels cleanly while preserving acronyms", () => {
  assert.equal(humanizeWatchRetentionSlug("NETWORK_OR_IO_ERROR"), "Network or IO Error");
  assert.equal(humanizeWatchRetentionSlug("HTTP_403_OR_EXPIRED_URL"), "HTTP 403 or Expired URL");
  assert.equal(humanizeWatchRetentionSlug("os_permission_denied"), "OS Permission Denied");
  assert.equal(humanizeWatchRetentionSlug("quiet_hours_deferred"), "Quiet Hours Deferred");
});

test("normalizeWatchRetentionOverview preserves coldVsWarm p95Ms and strategy/rail dismissals", () => {
  const overview = normalizeWatchRetentionOverview({
    playbackQuality: {
      coldVsWarm: {
        cold: { count: 42, p50Ms: 1120, p95Ms: 3950 },
        warm: { count: 120, p50Ms: 490, p95Ms: 1650 },
      },
      failureCategories: [
        { category: "NETWORK_OR_IO_ERROR", count: 9 },
      ],
    },
    recommendationQuality: {
      impressions: 200,
      opens: 40,
      byStrategy: [
        { strategy: "tonights_three", impressions: 80, opens: 20, dismissals: 3 },
      ],
      byRailPosition: [
        { rail: "tonights_three", positionBucket: 1, impressions: 50, opens: 15, dismissals: 2 },
      ],
    },
  });

  assert.equal(overview.playbackQuality?.coldVsWarm?.cold?.playerFirstFrameP50Ms, 1120);
  assert.equal(overview.playbackQuality?.coldVsWarm?.cold?.playerFirstFrameP95Ms, 3950);
  assert.equal(overview.playbackQuality?.coldVsWarm?.warm?.playerFirstFrameP95Ms, 1650);
  assert.equal(overview.playbackQuality?.failureCategories[0]?.label, "Network or IO Error");
  assert.equal(overview.recommendationQuality?.byStrategy[0]?.dismissals, 3);
  assert.equal(overview.recommendationQuality?.byRailPosition[0]?.dismissals, 2);
});

test("normalizeWatchRetentionOverview masks dismissals on suppressed cohorts and clamps/floors valid counts", () => {
  const overview = normalizeWatchRetentionOverview({
    recommendationQuality: {
      byStrategy: [
        {
          strategy: "small_cohort",
          impressions: 5,
          opens: 2,
          dismissals: 1,
          playbackStarts: 2,
          qualifiedWatches: 1,
          completions: 1,
        },
        { strategy: "zero_imp_dismiss", impressions: 0, opens: 0, dismissals: 1 },
        { strategy: "zero_imp_open", impressions: 0, opens: 2, dismissals: 0 },
        { strategy: "all_zero", impressions: 0, opens: 0, dismissals: 0 },
        {
          strategy: "negative_count",
          impressions: 25,
          opens: 4,
          dismissals: -3,
          playbackStarts: -2,
          qualifiedWatches: -1,
          completions: -4,
        },
        {
          strategy: "fractional_count",
          impressions: 25,
          opens: 4,
          dismissals: 2.9,
          playbackStarts: 5.8,
          qualifiedWatches: 3.4,
          completions: 1.9,
        },
      ],
      byRailPosition: [
        {
          rail: "small_rail",
          positionBucket: 1,
          impressions: 5,
          opens: 2,
          dismissals: 1,
          playbackStarts: 2,
          qualifiedWatches: 1,
        },
        { rail: "zero_imp_dismiss_rail", positionBucket: 2, impressions: 0, opens: 0, dismissals: 1 },
        { rail: "zero_imp_open_rail", positionBucket: 3, impressions: 0, opens: 2, dismissals: 0 },
        { rail: "all_zero_rail", positionBucket: 4, impressions: 0, opens: 0, dismissals: 0 },
        {
          rail: "negative_rail",
          positionBucket: 5,
          impressions: 25,
          opens: 5,
          dismissals: -2,
          playbackStarts: -3,
          qualifiedWatches: -1,
        },
        {
          rail: "fractional_rail",
          positionBucket: 6,
          impressions: 25,
          opens: 5,
          dismissals: 3.7,
          playbackStarts: 4.9,
          qualifiedWatches: 2.2,
        },
      ],
    },
  });

  const smallStrategy = overview.recommendationQuality?.byStrategy.find((r) => r.strategy === "small_cohort");
  assert.equal(smallStrategy?.suppressed, true);
  assert.equal(smallStrategy?.impressions, null);
  assert.equal(smallStrategy?.opens, null);
  assert.equal(smallStrategy?.dismissals, null);
  assert.equal(smallStrategy?.playbackStarts, null);
  assert.equal(smallStrategy?.qualifiedWatches, null);
  assert.equal(smallStrategy?.completions, null);
  assert.equal(smallStrategy?.ctr, null);

  const zeroImpDismiss = overview.recommendationQuality?.byStrategy.find((r) => r.strategy === "zero_imp_dismiss");
  assert.equal(zeroImpDismiss?.suppressed, true);
  assert.equal(zeroImpDismiss?.impressions, null);
  assert.equal(zeroImpDismiss?.opens, null);
  assert.equal(zeroImpDismiss?.dismissals, null);

  const zeroImpOpen = overview.recommendationQuality?.byStrategy.find((r) => r.strategy === "zero_imp_open");
  assert.equal(zeroImpOpen?.suppressed, true);
  assert.equal(zeroImpOpen?.impressions, null);
  assert.equal(zeroImpOpen?.opens, null);
  assert.equal(zeroImpOpen?.dismissals, null);

  const allZero = overview.recommendationQuality?.byStrategy.find((r) => r.strategy === "all_zero");
  assert.equal(allZero?.suppressed, false);
  assert.equal(allZero?.impressions, 0);
  assert.equal(allZero?.opens, 0);
  assert.equal(allZero?.dismissals, 0);

  const negativeStrategy = overview.recommendationQuality?.byStrategy.find((r) => r.strategy === "negative_count");
  assert.equal(negativeStrategy?.dismissals, 0);
  assert.equal(negativeStrategy?.playbackStarts, 0);
  assert.equal(negativeStrategy?.qualifiedWatches, 0);
  assert.equal(negativeStrategy?.completions, 0);

  const fractionalStrategy = overview.recommendationQuality?.byStrategy.find((r) => r.strategy === "fractional_count");
  assert.equal(fractionalStrategy?.dismissals, 2);
  assert.equal(fractionalStrategy?.playbackStarts, 5);
  assert.equal(fractionalStrategy?.qualifiedWatches, 3);
  assert.equal(fractionalStrategy?.completions, 1);

  const smallRail = overview.recommendationQuality?.byRailPosition.find((r) => r.railId === "small_rail");
  assert.equal(smallRail?.suppressed, true);
  assert.equal(smallRail?.impressions, null);
  assert.equal(smallRail?.opens, null);
  assert.equal(smallRail?.dismissals, null);
  assert.equal(smallRail?.playbackStarts, null);
  assert.equal(smallRail?.qualifiedWatches, null);
  assert.equal(smallRail?.ctr, null);

  const zeroImpDismissRail = overview.recommendationQuality?.byRailPosition.find((r) => r.railId === "zero_imp_dismiss_rail");
  assert.equal(zeroImpDismissRail?.suppressed, true);
  assert.equal(zeroImpDismissRail?.impressions, null);
  assert.equal(zeroImpDismissRail?.opens, null);
  assert.equal(zeroImpDismissRail?.dismissals, null);

  const zeroImpOpenRail = overview.recommendationQuality?.byRailPosition.find((r) => r.railId === "zero_imp_open_rail");
  assert.equal(zeroImpOpenRail?.suppressed, true);
  assert.equal(zeroImpOpenRail?.impressions, null);
  assert.equal(zeroImpOpenRail?.opens, null);
  assert.equal(zeroImpOpenRail?.dismissals, null);

  const allZeroRail = overview.recommendationQuality?.byRailPosition.find((r) => r.railId === "all_zero_rail");
  assert.equal(allZeroRail?.suppressed, false);
  assert.equal(allZeroRail?.impressions, 0);
  assert.equal(allZeroRail?.opens, 0);
  assert.equal(allZeroRail?.dismissals, 0);

  const negativeRail = overview.recommendationQuality?.byRailPosition.find((r) => r.railId === "negative_rail");
  assert.equal(negativeRail?.dismissals, 0);
  assert.equal(negativeRail?.playbackStarts, 0);
  assert.equal(negativeRail?.qualifiedWatches, 0);

  const fractionalRail = overview.recommendationQuality?.byRailPosition.find((r) => r.railId === "fractional_rail");
  assert.equal(fractionalRail?.dismissals, 3);
  assert.equal(fractionalRail?.playbackStarts, 4);
  assert.equal(fractionalRail?.qualifiedWatches, 2);
});
