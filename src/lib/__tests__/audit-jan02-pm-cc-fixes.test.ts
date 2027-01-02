import assert from "node:assert/strict";
import test from "node:test";
import {
  formatNotificationDomainLabel,
  formatNotificationSuppressionReasonLabel,
} from "../control-centre/notifications.ts";
import {
  formatFallbackSubtext,
  normalizeWatchRetentionOverview,
} from "../control-centre/watch-retention.ts";

test("formatNotificationDomainLabel maps raw wire domain slugs and respects dynamic backend labels", () => {
  assert.equal(formatNotificationDomainLabel("movies_tv"), "Watch Tab");
  assert.equal(formatNotificationDomainLabel("inbox"), "Inbox & Links");
  assert.equal(formatNotificationDomainLabel("inbox_digest"), "Inbox & Digest");
  assert.equal(formatNotificationDomainLabel("collections"), "Collections");
  assert.equal(formatNotificationDomainLabel("system"), "System & Alerts");
  assert.equal(formatNotificationDomainLabel("custom_tv_alerts"), "Custom TV Alerts");
  assert.equal(
    formatNotificationDomainLabel("inbox", new Map([["inbox", "   "]])),
    "Inbox & Links"
  );
  assert.equal(
    formatNotificationDomainLabel("movies_tv", new Map([["movies_tv", "Watch & Movies"]])),
    "Watch & Movies"
  );
});

test("formatNotificationSuppressionReasonLabel maps known reasons and humanizes unknown snake_case reasons", () => {
  assert.equal(formatNotificationSuppressionReasonLabel("daily_cap"), "Daily cap reached");
  assert.equal(formatNotificationSuppressionReasonLabel("os_permission_denied"), "OS permission denied");
  assert.equal(
    formatNotificationSuppressionReasonLabel("custom_os_api_throttle"),
    "Custom OS API Throttle"
  );
});

test("formatFallbackSubtext avoids garbled N/A / N text when fallback telemetry is partial or invalid", () => {
  assert.equal(
    formatFallbackSubtext({ attempts: 2, successes: null }),
    "2 attempts · success telemetry unavailable"
  );
  assert.equal(
    formatFallbackSubtext({ attempts: 1, successes: null }),
    "1 attempt · success telemetry unavailable"
  );
  assert.equal(
    formatFallbackSubtext({ attempts: 1.4, successes: null }),
    "1 attempt · success telemetry unavailable"
  );
  assert.equal(
    formatFallbackSubtext({ attempts: 0, successes: null }),
    "0 fallback attempts"
  );
  assert.equal(
    formatFallbackSubtext({ attempts: null, successes: 3 }),
    "3 succeeded · attempt telemetry unavailable"
  );
  assert.equal(
    formatFallbackSubtext({ attempts: 8, successes: 6 }),
    "6 / 8 succeeded"
  );
  assert.equal(
    formatFallbackSubtext({ attempts: 0, successes: 0 }),
    "0 / 0 succeeded"
  );
  assert.equal(formatFallbackSubtext({ attempts: -1, successes: null }), undefined);
  assert.equal(formatFallbackSubtext({ attempts: Number.NaN, successes: null }), undefined);
  assert.equal(formatFallbackSubtext({ attempts: null, successes: null }), undefined);
});

test("normalizeWatchRetentionOverview omits cross-unit conversion ratios on Return Day funnel stage", () => {
  const normalized = normalizeWatchRetentionOverview({
    range: "30d",
    watchFunnel: {
      impression: 200,
      open: 80,
      playbackStart: 50,
      firstFrame: 46,
      meaningfulWatch: 38,
      qualifiedWatch: 30,
      completion: 15,
      returnDay: 14,
      returnDaySuppressed: false,
    },
  });
  const stages = normalized.watchFunnel?.stages ?? [];
  const completion = stages.find((s) => s.id === "completion");
  const returnDay = stages.find((s) => s.id === "returnDay");
  assert.ok(completion);
  assert.equal(completion.conversionFromPrevious, 15 / 30);
  assert.equal(completion.conversionFromStart, 15 / 200);
  assert.ok(returnDay);
  assert.equal(returnDay.count, 14);
  assert.equal(returnDay.conversionFromPrevious, null);
  assert.equal(returnDay.conversionFromStart, null);
});
