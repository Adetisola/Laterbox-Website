import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveAllowedAdminProxyPath,
  resolveUpstreamAdminPath,
} from "../control-centre/bff-helpers.ts";
import {
  TRAFFIC_POLL_INTERVAL_MS,
  buildTrafficOverviewPath,
  describeTrafficRange,
  formatLatencyMs,
  getTrafficFreshnessMeta,
  getTrafficServiceColor,
  summarizeTrafficErrors,
} from "../control-centre/traffic.ts";
import type { TrafficOverview } from "../control-centre/types.ts";

test("BFF allowlist permits traffic/overview only and maps to /config/v1/admin/traffic/overview", () => {
  assert.equal(resolveAllowedAdminProxyPath(["traffic", "overview"]), "traffic/overview");
  assert.equal(
    resolveUpstreamAdminPath("traffic/overview"),
    "/config/v1/admin/traffic/overview"
  );

  // Reject unrelated or nested traffic paths
  assert.equal(resolveAllowedAdminProxyPath(["traffic"]), null);
  assert.equal(resolveAllowedAdminProxyPath(["traffic", "overview", "extra"]), null);
  assert.equal(resolveAllowedAdminProxyPath(["traffic", "reset"]), null);
  assert.equal(resolveAllowedAdminProxyPath(["traffic", "export"]), null);
});

test("buildTrafficOverviewPath encodes range and environment cleanly", () => {
  assert.equal(
    buildTrafficOverviewPath("1h", "production"),
    "traffic/overview?range=1h&environment=production"
  );
  assert.equal(
    buildTrafficOverviewPath("30d", "staging"),
    "traffic/overview?range=30d&environment=staging"
  );
  assert.equal(TRAFFIC_POLL_INTERVAL_MS, 15_000);
  assert.equal(describeTrafficRange("7d"), "Last 7 days");
});

test("formatLatencyMs and getTrafficServiceColor handle edge values cleanly", () => {
  assert.equal(formatLatencyMs(null), "—");
  assert.equal(formatLatencyMs(undefined), "—");
  assert.equal(formatLatencyMs(42.4), "42 ms");
  assert.equal(formatLatencyMs(1250), "1.25s");
  assert.equal(getTrafficServiceColor("discovery_catalogue"), "#C85A32");
  assert.equal(getTrafficServiceColor("unknown_future_id"), "#9CA3AF");
});

test("getTrafficFreshnessMeta differentiates loading, stale, remote unavailable, idle, quiet, and live", () => {
  assert.equal(getTrafficFreshnessMeta(null).label, "Waiting for data");

  const base: TrafficOverview = {
    generatedAt: "2026-12-19T12:00:00Z",
    lastUpdatedAt: "2026-12-19T12:00:00Z",
    environment: "production",
    localEnvironment: "production",
    range: "24h",
    bucketSeconds: 300,
    windowStartAt: "2026-12-18T12:00:00Z",
    windowEndAt: "2026-12-19T12:00:00Z",
    trackingStartedAt: "2026-12-19T10:00:00Z",
    hasPreTrackingGap: true,
    isStale: false,
    dataAvailable: true,
    storageMode: "firestore_hybrid",
    retentionDays: 30,
    summary: {
      totalRequests: 120,
      requestsLastMinute: 5,
      avgRequestsPerMinute5m: 4.2,
      successfulRequests: 118,
      successRatePercent: 98.3,
      clientErrorRequests: 2,
      serverErrorRequests: 0,
      errorRequests: 2,
      errorRatePercent: 1.7,
      excludedInternalRequests: 14,
    },
    statusBreakdown: { "2xx": 118, "3xx": 0, "4xx": 2, "5xx": 0 },
    services: [],
    excludedBreakdown: [],
    trend: [],
    coverageNote: "",
    downloadsNote: "",
  };

  assert.equal(getTrafficFreshnessMeta(base).tone, "success");
  assert.equal(getTrafficFreshnessMeta({ ...base, isStale: true }).tone, "warning");
  assert.equal(
    getTrafficFreshnessMeta({ ...base, storageMode: "remote_unavailable" }).tone,
    "danger"
  );
  assert.equal(
    getTrafficFreshnessMeta({ ...base, dataAvailable: false, summary: { ...base.summary, totalRequests: 0 } }).label,
    "Tracking idle"
  );
  assert.equal(
    getTrafficFreshnessMeta({ ...base, summary: { ...base.summary, totalRequests: 0 } }).label,
    "Quiet window"
  );
});

test("summarizeTrafficErrors separates 5xx, 4xx, and unclassified probes with server fields or fallback", () => {
  const base: TrafficOverview = {
    generatedAt: "2026-12-20T12:00:00Z",
    lastUpdatedAt: "2026-12-20T12:00:00Z",
    environment: "production",
    localEnvironment: "production",
    range: "24h",
    bucketSeconds: 300,
    windowStartAt: "2026-12-19T12:00:00Z",
    windowEndAt: "2026-12-20T12:00:00Z",
    trackingStartedAt: "2026-12-19T23:50:39Z",
    hasPreTrackingGap: true,
    isStale: false,
    dataAvailable: true,
    storageMode: "firestore_hybrid",
    retentionDays: 30,
    summary: {
      totalRequests: 1793,
      requestsLastMinute: 1,
      avgRequestsPerMinute5m: 2.59,
      successfulRequests: 851,
      successRatePercent: 47.46,
      clientErrorRequests: 750,
      serverErrorRequests: 192,
      errorRequests: 942,
      errorRatePercent: 52.54,
      excludedInternalRequests: 3506,
    },
    statusBreakdown: { "2xx": 758, "3xx": 93, "4xx": 750, "5xx": 192 },
    services: [
      {
        serviceId: "experience_intelligence",
        label: "Experience Intelligence",
        description: "",
        requests: 544,
        sharePercent: 30.3,
        successCount: 224,
        errorCount: 320,
        clientErrorCount: 128,
        serverErrorCount: 192,
        errorRatePercent: 58.82,
        avgLatencyMs: 1946.9,
        p95LatencyMs: 10000,
      },
      {
        serviceId: "other_unclassified",
        label: "Other / Unclassified",
        description: "",
        requests: 446,
        sharePercent: 24.9,
        successCount: 0,
        errorCount: 446,
        clientErrorCount: 446,
        serverErrorCount: 0,
        errorRatePercent: 100,
        avgLatencyMs: 7.5,
        p95LatencyMs: 25,
      },
    ],
    excludedBreakdown: [],
    trend: [],
    coverageNote: "",
    downloadsNote: "",
  };

  // Fallback derivation when server additive fields are omitted
  const derived = summarizeTrafficErrors(base);
  assert.equal(derived.totalErrorRatePercent, 52.54);
  assert.equal(derived.serverErrorRatePercent, 10.71);
  assert.equal(derived.clientErrorRatePercent, 41.83);
  assert.equal(derived.unclassifiedErrorRequests, 446);
  assert.equal(derived.knownServiceRequests, 1347);
  assert.equal(derived.knownServiceErrorRequests, 496);
  assert.equal(derived.knownServiceErrorRatePercent, 36.82);
  assert.equal(derived.knownServiceServerErrorRatePercent, 14.25);
  assert.equal(derived.hasUnclassifiedNoise, true);

  // Server-provided values take precedence
  const withServerFields = summarizeTrafficErrors({
    ...base,
    summary: {
      ...base.summary,
      serverErrorRatePercent: 9.5,
      knownServiceErrorRatePercent: 31.2,
    },
  });
  assert.equal(withServerFields.serverErrorRatePercent, 9.5);
  assert.equal(withServerFields.knownServiceErrorRatePercent, 31.2);
});
