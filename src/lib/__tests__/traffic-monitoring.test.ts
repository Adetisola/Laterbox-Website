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
