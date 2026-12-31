import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { resolveInitialChartPageIndex } from "../control-centre/analytics-status.ts";
import {
  isPlainJsonRecord,
  parseAdminClientJsonResponse,
  parseUpstreamAdminJsonResponse,
  readStreamBytesWithLimit,
} from "../control-centre/bff-helpers.ts";
import {
  rebaseConfigDraft,
  resolveDiscardBackDelta,
  resolvePublishExpectedBaseRevision,
  shouldApplyValidationCatchOutcome,
  shouldReplaceDraftOnWorkspaceLoad,
} from "../control-centre/editing-state.ts";
import { resolveActiveTimelineSegment } from "../control-centre/system-status.ts";
import { resolveEffectiveFocusedServiceId } from "../control-centre/traffic.ts";
import { applyMonitorRecommendationToggle } from "../control-centre/version-policy-state.ts";
import type { ConfigPayload, VersionPolicy } from "../control-centre/types.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

function makeConfig(overrides?: Partial<ConfigPayload>): ConfigPayload {
  return {
    schemaVersion: 1,
    expiresAt: null,
    general: {
      minRefreshIntervalSeconds: 300,
      staleCacheMaxAgeSeconds: 3600,
    },
    versionPolicy: {
      minimumSupportedVersionCode: 200,
      recommendedVersionCode: 210,
      enforcementEnabled: false,
      enforcementMode: "monitor",
      minimumSupportedTag: "v1.0.55",
      recommendedTag: "v1.0.65",
      updateMessage: "Update available",
    },
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "Normal service",
      allowLocalOfflineAccess: true,
      bannerTone: "info",
    },
    announcements: [],
    features: {
      search: true,
      downloads: true,
    },
    ui: {
      components: [],
    },
    ...overrides,
  };
}

describe("Control Centre deep audit regressions", () => {
  it("applyMonitorRecommendationToggle never sets recommendedVersionCode below minimumSupportedVersionCode", () => {
    const prev: VersionPolicy = {
      minimumSupportedVersionCode: 210,
      minimumSupportedTag: "v1.0.65",
      recommendedVersionCode: 0,
      recommendedTag: "",
      enforcementMode: "monitor",
      enforcementEnabled: false,
      updateMessage: "",
    };
    const next = applyMonitorRecommendationToggle(
      prev,
      true,
      [],
      { tagName: "v1.0.61", versionCode: 206 }
    );
    assert.equal(next.recommendedVersionCode, 210);
    assert.equal(next.recommendedTag, "v1.0.65");
  });

  // Finding 1
  it("shouldReplaceDraftOnWorkspaceLoad preserves edits made during reload and dirty drafts", () => {
    assert.equal(
      shouldReplaceDraftOnWorkspaceLoad({
        startDraftVersion: 3,
        currentDraftVersion: 4,
        hasExistingDraft: true,
        wasDirtyAtStart: false,
        discardLocalDraft: true,
      }),
      false
    );
    assert.equal(
      shouldReplaceDraftOnWorkspaceLoad({
        startDraftVersion: 3,
        currentDraftVersion: 3,
        hasExistingDraft: true,
        wasDirtyAtStart: true,
        discardLocalDraft: false,
      }),
      false
    );
    assert.equal(
      shouldReplaceDraftOnWorkspaceLoad({
        startDraftVersion: 3,
        currentDraftVersion: 3,
        hasExistingDraft: true,
        wasDirtyAtStart: true,
        discardLocalDraft: true,
      }),
      true
    );
    assert.equal(
      shouldReplaceDraftOnWorkspaceLoad({
        startDraftVersion: 3,
        currentDraftVersion: 3,
        hasExistingDraft: true,
        wasDirtyAtStart: false,
      }),
      true
    );
    assert.equal(
      shouldReplaceDraftOnWorkspaceLoad({
        startDraftVersion: 0,
        currentDraftVersion: 0,
        hasExistingDraft: false,
        wasDirtyAtStart: false,
      }),
      true
    );
  });

  // Finding 2
  it("resolvePublishExpectedBaseRevision keeps original draft base revision across conflicts", () => {
    assert.equal(
      resolvePublishExpectedBaseRevision({
        draftBaseRevision: 12,
        publishedRevision: 15,
      }),
      12
    );
    assert.equal(
      resolvePublishExpectedBaseRevision({
        draftBaseRevision: null,
        publishedRevision: 15,
      }),
      15
    );
  });

  it("rebaseConfigDraft merges unrelated live edits and reports overlapping conflicts", () => {
    const base = makeConfig();
    const draft = makeConfig({
      features: { search: false, downloads: true },
      maintenance: { ...base.maintenance, message: "Draft maintenance" },
    });
    const live = makeConfig({
      features: { search: true, downloads: false },
      maintenance: { ...base.maintenance, message: "Other admin maintenance" },
      general: { minRefreshIntervalSeconds: 600, staleCacheMaxAgeSeconds: 3600 },
    });

    const { rebased, conflicts } = rebaseConfigDraft(base, draft, live);
    assert.equal(rebased.features.search, false); // kept local edit
    assert.equal(rebased.features.downloads, false); // preserved unrelated live edit
    assert.equal(rebased.general.minRefreshIntervalSeconds, 600); // preserved unrelated live edit
    assert.equal(rebased.maintenance.message, "Draft maintenance"); // local wins on conflict
    assert.deepEqual(conflicts, ["maintenance.message"]);
  });

  // Finding 3
  it("parseUpstreamAdminJsonResponse and parseAdminClientJsonResponse reject empty/null 200 records", () => {
    assert.equal(isPlainJsonRecord({}), true);
    assert.equal(isPlainJsonRecord(null), false);
    assert.equal(isPlainJsonRecord([]), false);
    assert.equal(isPlainJsonRecord("text"), false);

    assert.equal(parseUpstreamAdminJsonResponse(200, "").ok, false);
    assert.equal(parseUpstreamAdminJsonResponse(200, "null").ok, false);
    assert.equal(parseUpstreamAdminJsonResponse(200, "[]").ok, false);
    assert.equal(parseUpstreamAdminJsonResponse(200, '"ok"').ok, false);
    const upOk = parseUpstreamAdminJsonResponse(200, '{"valid":true,"errors":[]}');
    assert.equal(upOk.ok, true);
    if (upOk.ok) {
      assert.deepEqual(upOk.body, { valid: true, errors: [] });
    }
    const upErr = parseUpstreamAdminJsonResponse(422, "");
    assert.equal(upErr.ok, true);
    if (upErr.ok) {
      assert.deepEqual(upErr.body, {});
    }

    assert.equal(parseAdminClientJsonResponse(200, "").ok, false);
    assert.equal(parseAdminClientJsonResponse(200, "null").ok, false);
    assert.equal(parseAdminClientJsonResponse(204, "").ok, false);
    assert.equal(parseAdminClientJsonResponse(205, "").ok, false);
    const allowEmpty204 = parseAdminClientJsonResponse(204, "", { allowEmpty: true });
    assert.equal(allowEmpty204.ok, true);
    if (allowEmpty204.ok) {
      assert.equal(allowEmpty204.data, undefined);
    }
    const allowEmpty200 = parseAdminClientJsonResponse(200, "", { allowEmpty: true });
    assert.equal(allowEmpty200.ok, false);
  });

  // Finding 4
  it("resolveDiscardBackDelta avoids out-of-bounds traversals on single-entry tabs", () => {
    assert.equal(resolveDiscardBackDelta({ isGuarded: true, historyLength: 1 }), 0);
    assert.equal(resolveDiscardBackDelta({ isGuarded: true, historyLength: 2 }), -1);
    assert.equal(resolveDiscardBackDelta({ isGuarded: true, historyLength: 3 }), -2);
    assert.equal(resolveDiscardBackDelta({ isGuarded: false, historyLength: 1 }), 0);
    assert.equal(resolveDiscardBackDelta({ isGuarded: false, historyLength: 2 }), -1);
    assert.equal(
      resolveDiscardBackDelta({ isGuarded: true, historyLength: 5, navigationCurrentIndex: 1 }),
      -1
    );
    assert.equal(
      resolveDiscardBackDelta({ isGuarded: true, historyLength: 5, navigationCurrentIndex: 0 }),
      0
    );
    assert.equal(
      resolveDiscardBackDelta({ isGuarded: true, historyLength: 5, navigationCurrentIndex: 2 }),
      -2
    );
  });

  // Finding 5
  it("resolveEffectiveFocusedServiceId clears services that aged out of the active set", () => {
    assert.equal(resolveEffectiveFocusedServiceId(["a", "b"], "a"), "a");
    assert.equal(resolveEffectiveFocusedServiceId(["a", "b"], "gone"), null);
    assert.equal(resolveEffectiveFocusedServiceId([], "a"), null);
    assert.equal(resolveEffectiveFocusedServiceId(["a", "b"], null), null);
  });

  // Finding 6
  it("resolveActiveTimelineSegment pins by startMs across shifts and clears when interval expires", () => {
    const segsV1 = [
      { startMs: 1000, label: "t1" },
      { startMs: 2000, label: "t2" },
      { startMs: 3000, label: "t3" },
    ];
    const segsV2Shifted = [
      { startMs: 2000, label: "t2" },
      { startMs: 3000, label: "t3" },
      { startMs: 4000, label: "t4" },
    ];
    const segsV3Expired = [
      { startMs: 3000, label: "t3" },
      { startMs: 4000, label: "t4" },
      { startMs: 5000, label: "t5" },
    ];

    const pinned = { range: "24h" as const, startMs: 2000 };
    const r1 = resolveActiveTimelineSegment(segsV1, "24h", pinned, null);
    assert.equal(r1.segment?.label, "t2");
    assert.equal(r1.pinnedValid, true);

    const r2 = resolveActiveTimelineSegment(segsV2Shifted, "24h", pinned, null);
    assert.equal(r2.segment?.label, "t2");
    assert.equal(r2.activeStartMs, 2000);
    assert.equal(r2.pinnedValid, true);

    const r3 = resolveActiveTimelineSegment(segsV3Expired, "24h", pinned, null);
    assert.equal(r3.segment, null);
    assert.equal(r3.activeStartMs, null);
    assert.equal(r3.pinnedValid, false);

    const rWrongRange = resolveActiveTimelineSegment(segsV1, "7d", pinned, null);
    assert.equal(rWrongRange.segment, null);
    assert.equal(rWrongRange.pinnedValid, false);
  });

  // Finding 7
  it("resolveInitialChartPageIndex binds pending step-back to its requested range", () => {
    const applied = resolveInitialChartPageIndex({
      range: "30d",
      totalPages: 5,
      pendingStepBackRange: "30d",
    });
    assert.deepEqual(applied, {
      targetIndex: 3,
      shouldStepBack: true,
      nextPendingStepBackRange: null,
    });

    const abandoned = resolveInitialChartPageIndex({
      range: "90d",
      totalPages: 10,
      pendingStepBackRange: "30d",
    });
    assert.deepEqual(abandoned, {
      targetIndex: 9,
      shouldStepBack: false,
      nextPendingStepBackRange: null,
    });

    const waitingFor30d = resolveInitialChartPageIndex({
      range: "30d",
      totalPages: 0,
      pendingStepBackRange: "30d",
    });
    assert.deepEqual(waitingFor30d, {
      targetIndex: 0,
      shouldStepBack: false,
      nextPendingStepBackRange: "30d",
    });
  });

  // Finding 8
  it("readStreamBytesWithLimit distinguishes interrupted streams from oversized payloads", async () => {
    const interrupted = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new TypeError("client reset"));
      },
    });
    const readErr = await readStreamBytesWithLimit(null, interrupted, 1024);
    assert.deepEqual(readErr, { ok: false, reason: "read_error" });

    const tooLargeByHeader = await readStreamBytesWithLimit("2048", null, 1024);
    assert.deepEqual(tooLargeByHeader, { ok: false, reason: "too_large" });

    const tooLargeStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(600));
        controller.enqueue(new Uint8Array(600));
        controller.close();
      },
    });
    const tooLargeErr = await readStreamBytesWithLimit(null, tooLargeStream, 1024);
    assert.deepEqual(tooLargeErr, { ok: false, reason: "too_large" });
  });

  // Finding 9
  it("shouldApplyValidationCatchOutcome suppresses stale non-auth errors while preserving auth handling", () => {
    assert.equal(
      shouldApplyValidationCatchOutcome({
        startWorkspaceSeq: 1,
        currentWorkspaceSeq: 1,
        startDraftVersion: 2,
        currentDraftVersion: 3,
        isAuthError: false,
      }),
      "ignore"
    );
    assert.equal(
      shouldApplyValidationCatchOutcome({
        startWorkspaceSeq: 1,
        currentWorkspaceSeq: 1,
        startDraftVersion: 2,
        currentDraftVersion: 3,
        isAuthError: true,
      }),
      "auth_clear"
    );
    assert.equal(
      shouldApplyValidationCatchOutcome({
        startWorkspaceSeq: 1,
        currentWorkspaceSeq: 2,
        startDraftVersion: 2,
        currentDraftVersion: 2,
        isAuthError: true,
      }),
      "ignore"
    );
    assert.equal(
      shouldApplyValidationCatchOutcome({
        startWorkspaceSeq: 1,
        currentWorkspaceSeq: 1,
        startDraftVersion: 2,
        currentDraftVersion: 2,
        isAuthError: false,
      }),
      "show_banner"
    );
  });

  // Findings 10 & 11 (component wiring regressions)
  it("wires accessible focus targets, error descriptions, and tooltip click isolation", () => {
    const uiSrc = readRepoFile("src/components/control-centre/sections/UiConfigurationSection.tsx");
    assert.equal(uiSrc.includes("tabIndex={-1}"), false);
    assert.ok(uiSrc.includes("asGroup"));
    assert.ok(uiSrc.includes("ariaDescribedBy"));
    assert.ok(uiSrc.includes("aria-describedby"));
    assert.ok(uiSrc.includes("aria-invalid"));

    const vpSrc = readRepoFile("src/components/control-centre/sections/VersionPolicySection.tsx");
    assert.equal(vpSrc.includes("tabIndex={-1}"), false);
    assert.ok(vpSrc.includes("asGroup"));
    assert.ok(vpSrc.includes("aria-pressed={selected}"));
    assert.ok(vpSrc.includes("focus-visible:ring-2"));

    const primitivesSrc = readRepoFile("src/components/control-centre/ui/AdminPrimitives.tsx");
    const tooltipIdx = primitivesSrc.indexOf("export function InfoTooltip");
    assert.ok(tooltipIdx >= 0);
    const toggleIdx = primitivesSrc.indexOf("export function ToggleSwitch");
    const tooltipSlice = primitivesSrc.slice(tooltipIdx, toggleIdx);
    assert.equal(
      tooltipSlice.match(/onClick=\{\(e\) => e\.stopPropagation\(\)\}/g)?.length,
      2
    );
    assert.ok(primitivesSrc.includes('role={asGroup ? "group" : undefined}'));
  });

  it("wires hardened BFF and client state helpers across routes and components", () => {
    const proxySrc = readRepoFile("src/app/api/admin/[...path]/route.ts");
    assert.ok(proxySrc.includes("parseUpstreamAdminJsonResponse"));
    assert.ok(proxySrc.includes("readStreamBytesWithLimit"));
    assert.ok(proxySrc.includes('readResult.reason === "too_large"'));

    const heroSrc = readRepoFile("src/app/api/admin/hero-assets/route.ts");
    assert.ok(heroSrc.includes("readStreamBytesWithLimit"));
    assert.ok(heroSrc.includes("parseUpstreamAdminJsonResponse"));
    assert.ok(heroSrc.includes('uploadReadResult.reason === "too_large"'));
    assert.ok(heroSrc.includes("status: 413"));

    const trafficSrc = readRepoFile("src/components/control-centre/sections/TrafficSection.tsx");
    assert.ok(trafficSrc.includes("resolveEffectiveFocusedServiceId"));
    assert.equal(trafficSrc.includes("focusedServiceId ? ("), false);

    const statusBarSrc = readRepoFile("src/components/control-centre/ui/StatusTimelineBar.tsx");
    assert.ok(statusBarSrc.includes("resolveActiveTimelineSegment"));
    assert.equal(statusBarSrc.includes("pinnedIdx"), false);

    const installsSrc = readRepoFile("src/components/control-centre/ui/DailyInstallsChart.tsx");
    assert.ok(installsSrc.includes("resolveInitialChartPageIndex"));
    assert.ok(installsSrc.includes('pendingStepBackRef.current = "30d"'));

    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
    assert.ok(shellSrc.includes("shouldReplaceDraftOnWorkspaceLoad"));
    assert.ok(shellSrc.includes("resolvePublishExpectedBaseRevision"));
    assert.ok(shellSrc.includes("rebaseConfigDraft"));
    assert.ok(shellSrc.includes("parseAdminClientJsonResponse"));
    assert.ok(shellSrc.includes("resolveDiscardBackDelta"));
    assert.ok(shellSrc.includes("shouldApplyValidationCatchOutcome"));
  });
});
