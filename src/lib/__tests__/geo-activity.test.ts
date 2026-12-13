import assert from "node:assert/strict";
import test from "node:test";
import {
  GEO_ACCURACY_DISCLAIMER,
  GEO_WINDOW_OPTIONS,
  classifyGeoErrorSeverity,
  computeGeoMarkerRadius,
  getRankedStatesForView,
  resolveDefaultGeoWindow,
} from "../control-centre/geo-activity.ts";
import {
  NIGERIA_MAP_ATTRIBUTION,
  NIGERIA_MAP_VIEWBOX,
  NIGERIA_STATE_GEOMETRIES,
} from "../control-centre/nigeria-map-data.ts";
import type { GeoActivityPayload, GeoWindowSummary } from "../control-centre/types.ts";

test("Natural Earth Nigeria SVG dataset contains all 36 states + FCT (37 total) with valid ISO 3166-2 codes", () => {
  assert.equal(NIGERIA_STATE_GEOMETRIES.length, 37);
  assert.equal(NIGERIA_MAP_ATTRIBUTION, "Made with Natural Earth");
  assert.ok(NIGERIA_MAP_VIEWBOX.startsWith("0 0 "));

  const codes = new Set(NIGERIA_STATE_GEOMETRIES.map((g) => g.code));
  assert.equal(codes.size, 37);
  assert.ok(codes.has("NG-LA"));
  assert.ok(codes.has("NG-FC"));
  assert.ok(codes.has("NG-RI"));
  assert.ok(codes.has("NG-KN"));

  for (const state of NIGERIA_STATE_GEOMETRIES) {
    assert.match(state.code, /^NG-[A-Z]{2}$/);
    assert.ok(state.name.length > 0);
    assert.ok(state.path.startsWith("M") && state.path.endsWith("Z"));
    assert.ok(Number.isFinite(state.anchorX) && Number.isFinite(state.anchorY));
    assert.ok(Number.isFinite(state.markerX) && Number.isFinite(state.markerY));
  }
});

test("marker radius scaling stays bounded and monotonic without letting large states dominate", () => {
  assert.equal(computeGeoMarkerRadius(0, 100), 0);
  const rSmall = computeGeoMarkerRadius(1, 1000);
  const rMid = computeGeoMarkerRadius(50, 1000);
  const rMax = computeGeoMarkerRadius(1000, 1000);

  assert.ok(rSmall >= 4.5 && rSmall < rMid);
  assert.ok(rMid < rMax && rMax <= 15);
});

test("error severity classification guards tiny sample sizes and flags elevated/critical rates", () => {
  assert.equal(classifyGeoErrorSeverity(0, 0), "none");
  assert.equal(classifyGeoErrorSeverity(1, 100), "low");
  assert.equal(classifyGeoErrorSeverity(2, 50), "low");
  assert.equal(classifyGeoErrorSeverity(3, 5), "elevated");
  assert.equal(classifyGeoErrorSeverity(5, 15), "critical");
  assert.equal(classifyGeoErrorSeverity(20, 2), "critical");
});

test("default window prefers Active Now when fresh live sessions exist and falls back to 2h otherwise", () => {
  const emptyWin = (w: "live" | "2h" | "12h" | "24h"): GeoWindowSummary => ({
    window: w,
    windowStartIso: "2026-12-13T12:00:00Z",
    windowEndIso: "2026-12-13T14:00:00Z",
    totalActivityEvents: w === "live" ? null : 0,
    totalErrorEvents: 0,
    totalActiveSessions: w === "live" ? 0 : null,
    statesWithActivity: 0,
    statesWithErrors: 0,
    coverage: { mappedEvents: 0, unmappedEvents: 0, outsideNigeriaEvents: 0, coveragePercent: null },
    states: [],
  });

  const livePayload: GeoActivityPayload = {
    generatedAt: "2026-12-13T14:00:00Z",
    locationSource: "vercel_ip_country_region",
    liveWindowMinutes: 5,
    supportedStatesCount: 37,
    isStale: false,
    truncated: false,
    windows: {
      live: { ...emptyWin("live"), totalActiveSessions: 4 },
      "2h": emptyWin("2h"),
      "12h": emptyWin("12h"),
      "24h": emptyWin("24h"),
    },
  };

  assert.equal(resolveDefaultGeoWindow(livePayload).window, "live");
  assert.equal(resolveDefaultGeoWindow(livePayload).fellBackFromLive, false);

  const stalePayload: GeoActivityPayload = { ...livePayload, isStale: true };
  assert.equal(resolveDefaultGeoWindow(stalePayload).window, "2h");
  assert.equal(resolveDefaultGeoWindow(stalePayload).fellBackFromLive, true);

  const noLivePayload: GeoActivityPayload = {
    ...livePayload,
    windows: { ...livePayload.windows, live: emptyWin("live") },
  };
  assert.equal(resolveDefaultGeoWindow(noLivePayload).window, "2h");
  assert.equal(resolveDefaultGeoWindow(noLivePayload).fellBackFromLive, true);
});

test("ranked states sort by active view metric and preserve accuracy disclaimer and 4 window options", () => {
  assert.equal(GEO_WINDOW_OPTIONS.length, 4);
  assert.ok(GEO_ACCURACY_DISCLAIMER.includes("approximate network-based estimates"));

  const summary: GeoWindowSummary = {
    window: "24h",
    windowStartIso: "2026-12-12T14:00:00Z",
    windowEndIso: "2026-12-13T14:00:00Z",
    totalActivityEvents: 150,
    totalErrorEvents: 12,
    totalActiveSessions: null,
    statesWithActivity: 2,
    statesWithErrors: 2,
    coverage: { mappedEvents: 150, unmappedEvents: 0, outsideNigeriaEvents: 0, coveragePercent: 100 },
    states: [
      {
        code: "NG-FC",
        name: "Federal Capital Territory",
        activityEvents: 40,
        sessionsStarted: 10,
        screenViews: 20,
        featureUses: 10,
        errorEvents: 9,
        errorRatePercent: 22.5,
        activeSessions: null,
      },
      {
        code: "NG-LA",
        name: "Lagos",
        activityEvents: 110,
        sessionsStarted: 30,
        screenViews: 60,
        featureUses: 20,
        errorEvents: 3,
        errorRatePercent: 2.7,
        activeSessions: null,
      },
    ],
  };

  const byAct = getRankedStatesForView(summary, "24h", "activity");
  assert.equal(byAct[0].code, "NG-LA");
  assert.equal(byAct[1].code, "NG-FC");

  const byErr = getRankedStatesForView(summary, "24h", "errors");
  assert.equal(byErr[0].code, "NG-FC");
  assert.equal(byErr[1].code, "NG-LA");
});
