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
