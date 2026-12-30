import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSessionCookieHeader,
  isSameOriginMutationAllowed,
  isUpstreamTimeoutError,
} from "../control-centre/bff-helpers.ts";
import { computePollBackoffDelayMs } from "../control-centre/error-normalization.ts";
import { summarizePendingConfigChanges } from "../control-centre/publish-summary.ts";
import type { ConfigPayload } from "../control-centre/types.ts";
import {
  normalizeExperimentsResponse,
  normalizeWatchRetentionOverview,
} from "../control-centre/watch-retention.ts";

function makeBaseConfig(overrides: Partial<ConfigPayload> = {}): ConfigPayload {
  return {
    schemaVersion: 1,
    expiresAt: null,
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "",
      allowLocalOfflineAccess: true,
    },
    features: {},
    announcements: [],
    versionPolicy: {
      minimumSupportedVersionCode: 0,
      recommendedVersionCode: 0,
      enforcementEnabled: false,
      enforcementMode: "disabled",
      recommendedTag: "",
      updateMessage: "",
    },
    ui: { components: [] },
    general: { minRefreshIntervalSeconds: 15, staleCacheMaxAgeSeconds: 604800 },
    analytics: { collectionEnabled: true, pausedReason: "" },
    ...overrides,
  };
}

test("isUpstreamTimeoutError detects timeout/abort errors across nested causes, codes, and cross-realm objects", () => {
  // Direct Error names
  const timeoutErr = new Error("timed out");
  timeoutErr.name = "TimeoutError";
  assert.equal(isUpstreamTimeoutError(timeoutErr), true);

  const abortErr = new Error("aborted");
  abortErr.name = "AbortError";
  assert.equal(isUpstreamTimeoutError(abortErr), true);

  // Cross-realm DOMException / plain error-like objects (not instanceof Error)
  assert.equal(isUpstreamTimeoutError({ name: "TimeoutError", message: "The operation timed out" }), true);
  assert.equal(isUpstreamTimeoutError({ code: "ETIMEDOUT" }), true);
  assert.equal(isUpstreamTimeoutError({ code: "ABORT_ERR" }), true);
  assert.equal(isUpstreamTimeoutError({ code: "UND_ERR_HEADERS_TIMEOUT" }), true);
  assert.equal(isUpstreamTimeoutError({ code: "UND_ERR_BODY_TIMEOUT" }), true);
  assert.equal(isUpstreamTimeoutError({ code: "UND_ERR_CONNECT_TIMEOUT" }), true);

  // Nested cause.cause chain
  const deepCause = new Error("fetch failed", {
    cause: {
      message: "socket wrapper",
      cause: { code: "ETIMEDOUT" },
    },
  });
  assert.equal(isUpstreamTimeoutError(deepCause), true);

  // Cycle-safe walk must terminate without throwing
  const cyclicA: Record<string, unknown> = { name: "Error", code: "ECONNRESET" };
  const cyclicB: Record<string, unknown> = { cause: cyclicA };
  cyclicA.cause = cyclicB;
  assert.equal(isUpstreamTimeoutError(cyclicA), false);

  // Non-timeout errors and primitives
  assert.equal(isUpstreamTimeoutError(new Error("ECONNREFUSED")), false);
  assert.equal(isUpstreamTimeoutError({ code: "ECONNREFUSED" }), false);
  assert.equal(isUpstreamTimeoutError(null), false);
  assert.equal(isUpstreamTimeoutError("timeout"), false);
});

test("computePollBackoffDelayMs handles 429/502/503/504, NaN failures, retryAfterSeconds, and caps", () => {
  assert.equal(computePollBackoffDelayMs({ status: 429, isQuotaError: true }, 0), 15_000);
  assert.equal(computePollBackoffDelayMs({ status: 502, isQuotaError: false }, 0), 15_000);
  assert.equal(computePollBackoffDelayMs({ status: 503, isQuotaError: false }, 1), 30_000);
  assert.equal(computePollBackoffDelayMs({ status: 504, isQuotaError: false }, 2), 60_000);

  // Exponential cap at step 4 (15_000 * 16 = 240_000 <= 300_000)
  assert.equal(computePollBackoffDelayMs({ status: 503, isQuotaError: false }, 99), 240_000);

  // Retry-After takes precedence when larger than exponential delay
  assert.equal(
    computePollBackoffDelayMs({ status: 429, isQuotaError: true, retryAfterSeconds: 180 }, 0),
    180_000
  );

  // Non-finite consecutiveFailures (NaN / Infinity) and negative values must not yield NaN
  assert.equal(computePollBackoffDelayMs({ status: 502, isQuotaError: false }, Number.NaN), 15_000);
  assert.equal(
    computePollBackoffDelayMs({ status: 504, isQuotaError: false }, Number.POSITIVE_INFINITY),
    15_000
  );
  assert.equal(computePollBackoffDelayMs({ status: 503, isQuotaError: false }, -5), 15_000);

  // Non-finite retryAfterSeconds is ignored cleanly
  assert.equal(
    computePollBackoffDelayMs({ status: 429, isQuotaError: true, retryAfterSeconds: Number.NaN }, 0),
    15_000
  );

  // Non-backoff statuses return 0
  assert.equal(computePollBackoffDelayMs({ status: 400, isQuotaError: false }, 0), 0);
  assert.equal(computePollBackoffDelayMs({ status: 500, isQuotaError: false }, 0), 0);
});

test("summarizePendingConfigChanges handles legacy undefined collectionEnabled and cleared pausedReason", () => {
  // Legacy config where analytics object omits collectionEnabled (defaults to true)
  const legacyPublished = makeBaseConfig({
    analytics: { pausedReason: "Old note" } as unknown as ConfigPayload["analytics"],
  });
  const nextUpdatedReason = makeBaseConfig({
    analytics: { collectionEnabled: true, pausedReason: "Updated note" },
  });

  const summaryReason = summarizePendingConfigChanges(legacyPublished, nextUpdatedReason);
  const analyticsItem = summaryReason.find((item) => item.category === "Analytics");
  assert.ok(analyticsItem);
  assert.equal(analyticsItem.title, "Updating analytics settings");
  assert.equal(analyticsItem.tone, "neutral");
  assert.ok(analyticsItem.effect.includes("Updated note"));

  // Clearing pausedReason while remaining enabled should not say resuming
  const nextCleared = makeBaseConfig({
    analytics: { collectionEnabled: true, pausedReason: "" },
  });
  const summaryCleared = summarizePendingConfigChanges(nextUpdatedReason, nextCleared);
  const clearedItem = summaryCleared.find((item) => item.category === "Analytics");
  assert.ok(clearedItem);
  assert.equal(clearedItem.title, "Updating analytics settings");
  assert.equal(clearedItem.tone, "neutral");
  assert.equal(clearedItem.effect, "Clears analytics pause reason.");
});

test("normalizeWatchRetentionOverview maps rebufferCount to rebufferEvents, propagates minCohortSize, and masks suppressed cells", () => {
  const ov = normalizeWatchRetentionOverview({
    days: 30,
    dataQuality: { minCohortSize: 25 },
    northStar: {
      weeklyQualifiedReturnWatchers: 4,
      eligibleInstallations: 12,
      returnWatcherRate: 0.33,
      suppressed: true,
      minCohortSize: 25,
      trend: [
        {
          date: "2026-12-20",
          weeklyQualifiedReturnWatchers: 3,
          eligibleInstallations: 9,
          returnWatcherRate: 0.33,
          suppressed: true,
        },
      ],
    },
    cohorts: {
      installationCohorts: [
        {
          cohortDay: "2026-12-01",
          cohortSize: 8,
          suppressed: true,
          d1: { retained: 3, rate: 0.375, suppressed: true, mature: true },
        },
      ],
    },
    playbackQuality: {
      rebufferCount: 19,
      rebufferMs: { avgMs: 640 },
    },
    experiments: {
      items: [
        {
          id: "exp_min_cohort",
          minSampleSize: 200,
          arms: [
            { arm: "control", sampleSize: 20, rate: 0.2 },
            { arm: "treatment", sampleSize: 30, rate: 0.28 },
          ],
        },
      ],
    },
  });

  // Flat rebufferCount maps to rebufferEvents, NOT sessionsWithRebuffer
  assert.equal(ov.playbackQuality?.rebuffering?.rebufferEvents, 19);
  assert.equal(ov.playbackQuality?.rebuffering?.sessionsWithRebuffer, null);
  assert.equal(ov.playbackQuality?.rebuffering?.avgRebufferDurationMs, 640);

  // Suppressed northStar and cohort cell counts are masked to null
  assert.equal(ov.northStar?.suppressed, true);
  assert.equal(ov.northStar?.weeklyQualifiedReturnWatchers, null);
  assert.equal(ov.northStar?.eligibleInstallations, null);
  assert.equal(ov.northStar?.returnWatcherRate, null);
  assert.equal(ov.northStar?.trend[0].weeklyQualifiedReturnWatchers, null);
  assert.equal(ov.northStar?.trend[0].eligibleInstallations, null);
  assert.equal(ov.cohorts.installationCohorts[0].d1?.count, null);
  assert.equal(ov.cohorts.installationCohorts[0].d1?.rate, null);
  assert.equal(ov.cohorts.installationCohorts[0].d1?.minCohortSize, 25);

  // minCohortSize (25) propagated into experiment arm privacy floor
  const arms = ov.experiments?.items[0].arms ?? [];
  assert.equal(arms[0].suppressed, true);
  assert.equal(arms[0].sampleSize, null);
  assert.equal(arms[0].minCohortSize, 25);
  assert.equal(arms[1].suppressed, false);
  assert.equal(arms[1].sampleSize, 30);
  assert.equal(arms[1].minCohortSize, 25);

  // Direct normalizeExperimentsResponse also accepts explicit minCohortSize
  const standalone = normalizeExperimentsResponse(
    {
      items: [
        {
          id: "standalone",
          arms: [{ arm: "a", sampleSize: 15, rate: 0.5 }],
        },
      ],
    },
    20
  );
  assert.equal(standalone.items[0].arms[0].suppressed, true);
  assert.equal(standalone.items[0].arms[0].minCohortSize, 20);
});

test("isSameOriginMutationAllowed validates scheme via forwardedProto/protocol and buildSessionCookieHeader guards Max-Age", () => {
  // Matching scheme & host passes
  assert.equal(
    isSameOriginMutationAllowed({
      origin: "https://admin.laterbox.xyz",
      host: "admin.laterbox.xyz",
      forwardedProto: "https",
    }),
    true
  );

  // Downgraded http Origin against https forwardedProto is rejected
  assert.equal(
    isSameOriginMutationAllowed({
      origin: "http://admin.laterbox.xyz",
      host: "admin.laterbox.xyz",
      forwardedProto: "https",
    }),
    false
  );

  // Multi-hop x-forwarded-proto uses the client-facing first value
  assert.equal(
    isSameOriginMutationAllowed({
      origin: "https://admin.laterbox.xyz",
      host: "admin.laterbox.xyz",
      forwardedProto: "https, http",
    }),
    true
  );

  // Falls back to req.nextUrl.protocol when forwardedProto is absent
  assert.equal(
    isSameOriginMutationAllowed({
      referer: "http://localhost:3000/control-centre",
      host: "localhost:3000",
      protocol: "http:",
    }),
    true
  );
  assert.equal(
    isSameOriginMutationAllowed({
      referer: "https://localhost:3000/control-centre",
      host: "localhost:3000",
      protocol: "http:",
    }),
    false
  );

  // Non-http(s) schemes are always rejected
  assert.equal(
    isSameOriginMutationAllowed({
      origin: "ftp://admin.laterbox.xyz",
      host: "admin.laterbox.xyz",
    }),
    false
  );

  // buildSessionCookieHeader clamps invalid/non-finite Max-Age cleanly
  const nanCookie = buildSessionCookieHeader("tok", Number.NaN, true);
  assert.ok(nanCookie.includes("Max-Age=60"));
  assert.ok(!nanCookie.includes("Max-Age=NaN"));

  const negCookie = buildSessionCookieHeader("tok", -100, false);
  assert.ok(negCookie.includes("Max-Age=60"));
});
