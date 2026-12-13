import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveAllowedAdminProxyPath,
  resolveUpstreamAdminPath,
} from "../control-centre/bff-helpers.ts";
import {
  formatRelativeAge,
  formatUptimeSummary,
  getPlatformStatusMeta,
  getServiceStatusMeta,
  getStatusRangeLabels,
  getStatusTimelineMarkers,
  isTimestampStale,
  shouldAutoRefreshStatus,
} from "../control-centre/system-status.ts";
import type { SystemStatusOverview } from "../control-centre/types.ts";

test("BFF proxy allowlists status/overview and status/refresh and maps to /config/v1/admin/status/*", () => {
  assert.equal(resolveAllowedAdminProxyPath(["status", "overview"]), "status/overview");
  assert.equal(resolveAllowedAdminProxyPath(["status", "refresh"]), "status/refresh");
  assert.equal(resolveUpstreamAdminPath("status/overview"), "/config/v1/admin/status/overview");
  assert.equal(resolveUpstreamAdminPath("status/refresh"), "/config/v1/admin/status/refresh");
  assert.equal(resolveAllowedAdminProxyPath(["status", "delete"]), null);
});

test("getPlatformStatusMeta returns accurate labels and tones for all 6 platform states", () => {
  assert.equal(getPlatformStatusMeta("operational").tone, "success");
  assert.equal(getPlatformStatusMeta("degraded").tone, "warning");
  assert.equal(getPlatformStatusMeta("partial_outage").tone, "danger");
  assert.equal(getPlatformStatusMeta("major_outage").tone, "danger");
  assert.equal(getPlatformStatusMeta("maintenance").tone, "info");
  assert.equal(getPlatformStatusMeta("unknown").tone, "neutral");
  assert.equal(getPlatformStatusMeta(undefined).label, "Unknown");
});

test("getServiceStatusMeta maps every service state to its semantic color variable", () => {
  assert.equal(getServiceStatusMeta("operational").barColorVar, "var(--status-success)");
  assert.equal(getServiceStatusMeta("degraded").barColorVar, "var(--status-warning)");
  assert.equal(getServiceStatusMeta("outage").barColorVar, "var(--status-danger)");
  assert.equal(getServiceStatusMeta("maintenance").barColorVar, "var(--status-info)");
  assert.equal(getServiceStatusMeta("unknown").barColorVar, "var(--status-unknown)");
});

test("getStatusRangeLabels returns clear start/end labels for 24h, 7d, and 30d", () => {
  assert.deepEqual(getStatusRangeLabels("24h"), {
    startLabel: "24h ago",
    endLabel: "Now",
    periodLabel: "Last 24 hours",
  });
  assert.equal(getStatusRangeLabels("7d").startLabel, "7d ago");
  assert.equal(getStatusRangeLabels("30d").startLabel, "30d ago");
});

test("getStatusTimelineMarkers returns 4 proportionally placed markers for 24h, 7d, and 30d", () => {
  const m24 = getStatusTimelineMarkers("24h");
  assert.deepEqual(
    m24.map((m) => m.label),
    ["24h ago", "12h ago", "6h ago", "Now"]
  );
  assert.deepEqual(
    m24.map((m) => m.positionPct),
    [0, 50, 75, 100]
  );

  const m7 = getStatusTimelineMarkers("7d");
  assert.deepEqual(
    m7.map((m) => m.label),
    ["7d ago", "3d ago", "1d ago", "Now"]
  );
  assert.deepEqual(
    m7.map((m) => m.positionPct),
    [0, 57.1, 85.7, 100]
  );

  const m30 = getStatusTimelineMarkers("30d");
  assert.deepEqual(
    m30.map((m) => m.label),
    ["30d ago", "14d ago", "7d ago", "Now"]
  );
  assert.deepEqual(
    m30.map((m) => m.positionPct),
    [0, 53.3, 76.7, 100]
  );

  for (const list of [m24, m7, m30]) {
    assert.equal(list.length, 4);
    assert.equal(list[0].align, "start");
    assert.equal(list[1].align, "center");
    assert.equal(list[2].align, "center");
    assert.equal(list[3].align, "end");
    for (let i = 1; i < list.length; i++) {
      assert.ok(list[i].positionPct > list[i - 1].positionPct);
    }
  }
});

test("formatUptimeSummary never represents missing observations as 100% uptime", () => {
  assert.equal(formatUptimeSummary(null, 0), "No verified checks");
  assert.equal(formatUptimeSummary(undefined, 0), "No verified checks");
  assert.equal(formatUptimeSummary(100, 50), "100% uptime (50% coverage)");
  assert.equal(formatUptimeSummary(98.75, 83.3), "98.75% uptime (83% coverage)");
});

test("staleness and auto-refresh helpers detect stale checks accurately", () => {
  const now = Date.parse("2026-12-12T22:00:00Z");
  assert.equal(formatRelativeAge("2026-12-12T21:59:30Z", now), "Just now");
  assert.equal(formatRelativeAge("2026-12-12T21:52:00Z", now), "8m ago");
  assert.equal(formatRelativeAge(null, now), "Never");

  assert.equal(isTimestampStale("2026-12-12T21:57:00Z", 300_000, now), false);
  assert.equal(isTimestampStale("2026-12-12T21:50:00Z", 300_000, now), true);
  assert.equal(isTimestampStale(null, 300_000, now), true);

  const freshOverview = {
    isStale: false,
    monitoringIntervalSeconds: 300,
    lastCheckedAtIso: "2026-12-12T21:58:00Z",
  } as SystemStatusOverview;
  assert.equal(shouldAutoRefreshStatus(freshOverview, now), false);

  const staleOverview = {
    isStale: true,
    monitoringIntervalSeconds: 300,
    lastCheckedAtIso: "2026-12-12T21:40:00Z",
  } as SystemStatusOverview;
  assert.equal(shouldAutoRefreshStatus(staleOverview, now), true);
});


test("BFF proxy allowlists status/test-alert and filterIncidents filters cleanly", async () => {
  const { filterIncidents } = await import("../control-centre/system-status.ts");
  assert.equal(resolveAllowedAdminProxyPath(["status", "test-alert"]), "status/test-alert");
  assert.equal(resolveUpstreamAdminPath("status/test-alert"), "/config/v1/admin/status/test-alert");

  const sample = [
    { id: "1", status: "ongoing", serviceId: "streaming_playback" },
    { id: "2", status: "resolved", serviceId: "search" },
    { id: "3", status: "resolved", serviceId: "streaming_playback" },
  ];
  assert.equal(filterIncidents(sample, "all", "all").length, 3);
  assert.equal(filterIncidents(sample, "ongoing", "all").length, 1);
  assert.equal(filterIncidents(sample, "resolved", "streaming_playback").length, 1);
});
