import assert from "node:assert/strict";
import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { resolveInitialChartPageIndex } from "../control-centre/analytics-status.ts";
import {
  ADMIN_AUTH_FENCE_HEADER,
  ADMIN_SESSION_COOKIE_NAME,
  ADMIN_SESSION_VERSION_COOKIE_PREFIX,
  ADMIN_SIGNOUT_TOMBSTONE_MAX_AGE_SECONDS,
  ADMIN_SIGNOUT_VERSION_COOKIE_PREFIX,
  buildClearNamedCookieHeader,
  extractSessionCookie,
  isPlainJsonRecord,
  parseAdminClientJsonResponse,
  parseAuthFenceHeader,
  parseSessionCookieState,
  parseUpstreamAdminJsonResponse,
  readStreamBytesWithLimit,
} from "../control-centre/bff-helpers.ts";
import {
  applyRebaseChoiceAtPath,
  formatConflictValuePreview,
  isOrderConflictPath,
  rebaseConfigDraft,
  resolveDiscardBackDelta,
  resolvePublishExpectedBaseRevision,
  shouldApplyValidationCatchOutcome,
  shouldReplaceDraftOnWorkspaceLoad,
  stripOrderConflictSuffix,
} from "../control-centre/editing-state.ts";
import {
  IDB_OPEN_TIMEOUT_MS,
  IDB_TX_TIMEOUT_MS,
  SESSION_AUTH_LOCK_DB_NAME,
  SESSION_AUTH_LOCK_KEY,
  SESSION_AUTH_LOCK_NAME,
  SESSION_AUTH_LOCK_STORE_NAME,
  SIGN_IN_REQUEST_TIMEOUT_MS,
  SessionAuthCoordinationUnavailableError,
  advanceAuthFenceFloor,
  executeHeroSlideImageUpload,
  getCrossTabSessionEpoch,
  hasPendingSignOut,
  notifyCrossTabSessionChanged,
  openSessionAuthLeaseDb,
  performSignInRequest,
  performSignOutRequest,
  readJsonWithAbortSignal,
  readTextWithAbortSignal,
  linkAbortSignals,
  runSignInWithSessionBarrier,
  subscribeCrossTabSessionEvents,
  trackPendingSignOut,
  verifyControlCentreSession,
  waitForPendingSignOut,
  withSessionAuthLock,
  type SessionAuthLeaseRecord,
  type SessionAuthLeaseStore,
  type SessionAuthLockManager,
} from "../control-centre/session-barrier.ts";
import { resolveActiveTimelineSegment } from "../control-centre/system-status.ts";
import {
  resolveEffectiveFocusedServiceId,
  resolvePersistedFocusedServiceId,
} from "../control-centre/traffic.ts";
import { applyMonitorRecommendationToggle } from "../control-centre/version-policy-state.ts";
import type {
  ConfigPayload,
  TrafficOverview,
  TrafficServiceStats,
  VersionPolicy,
} from "../control-centre/types.ts";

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

  // Finding 9 + Pass 2 Finding 3
  it("shouldApplyValidationCatchOutcome suppresses stale non-auth errors while preserving active-session auth handling during reload", () => {
    assert.equal(
      shouldApplyValidationCatchOutcome({
        startSessionGeneration: 1,
        currentSessionGeneration: 1,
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
        startSessionGeneration: 1,
        currentSessionGeneration: 1,
        startWorkspaceSeq: 1,
        currentWorkspaceSeq: 1,
        startDraftVersion: 2,
        currentDraftVersion: 3,
        isAuthError: true,
      }),
      "auth_clear"
    );
    // Active session + concurrent workspace reload: auth failure must still clear session
    assert.equal(
      shouldApplyValidationCatchOutcome({
        startSessionGeneration: 1,
        currentSessionGeneration: 1,
        startWorkspaceSeq: 1,
        currentWorkspaceSeq: 2,
        startDraftVersion: 2,
        currentDraftVersion: 2,
        isAuthError: true,
      }),
      "auth_clear"
    );
    // Active session + concurrent workspace reload: non-auth error stays ignored
    assert.equal(
      shouldApplyValidationCatchOutcome({
        startSessionGeneration: 1,
        currentSessionGeneration: 1,
        startWorkspaceSeq: 1,
        currentWorkspaceSeq: 2,
        startDraftVersion: 2,
        currentDraftVersion: 2,
        isAuthError: false,
      }),
      "ignore"
    );
    // Different session generation: even auth failures from prior session are ignored
    assert.equal(
      shouldApplyValidationCatchOutcome({
        startSessionGeneration: 1,
        currentSessionGeneration: 2,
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
        startSessionGeneration: 1,
        currentSessionGeneration: 1,
        startWorkspaceSeq: 1,
        currentWorkspaceSeq: 1,
        startDraftVersion: 2,
        currentDraftVersion: 2,
        isAuthError: false,
      }),
      "show_banner"
    );
  });

  // Pass 2 Finding 1: Element-wise array 3-way merge & explicit conflict resolution
  it("rebaseConfigDraft merges uniquely keyed arrays element-by-element without losing unrelated live edits", () => {
    const heroBase = {
      id: "movies_hero_carousel",
      type: "hero_carousel" as const,
      surface: "movies" as const,
      visible: true,
      order: 10,
      minVersionCode: 62,
      maxVersionCode: 0,
      railId: null,
      title: "",
      subtitle: "",
      severity: "info" as const,
      dismissible: false,
      maxItems: 8,
      autoAdvanceMs: 6000,
      actionLabel: "",
      actionDestination: "",
      slides: [
        {
          id: "slide_1",
          imageUrl: "/config/v1/assets/hero_1111111111111111",
          heading: "Initial Slide",
          subtitle: "Initial Subtitle",
          actionLabel: "Open",
          actionDestination: "movies",
          enabled: true,
          order: 10,
        },
      ],
    };
    const featuredBase = {
      id: "home_featured_card",
      type: "featured_callout_card" as const,
      surface: "movies" as const,
      visible: true,
      order: 20,
      minVersionCode: 0,
      maxVersionCode: 0,
      railId: null,
      title: "Base Featured",
      subtitle: "Sub",
      severity: "info" as const,
      dismissible: false,
      maxItems: 1,
      autoAdvanceMs: 6000,
      actionLabel: "Browse",
      actionDestination: "collections",
    };

    const base = makeConfig({ ui: { components: [heroBase, featuredBase] } });

    // Draft edits hero slide heading and adds slide_2
    const draft = makeConfig({
      ui: {
        components: [
          {
            ...heroBase,
            slides: [
              { ...heroBase.slides[0], heading: "Draft Slide 1" },
              {
                id: "slide_2",
                imageUrl: "",
                heading: "Draft Slide 2",
                subtitle: "",
                actionLabel: "Watch",
                actionDestination: "movies",
                enabled: true,
                order: 20,
              },
            ],
          },
          featuredBase,
        ],
      },
    });

    // Live edits hero slide subtitle and featured card title
    const live = makeConfig({
      ui: {
        components: [
          {
            ...heroBase,
            slides: [{ ...heroBase.slides[0], subtitle: "Live Subtitle 1" }],
          },
          { ...featuredBase, title: "Live Featured" },
        ],
      },
    });

    const { rebased, conflicts } = rebaseConfigDraft(base, draft, live);
    assert.deepEqual(conflicts, []);
    const mergedHero = rebased.ui.components.find((c) => c.id === "movies_hero_carousel");
    const mergedFeatured = rebased.ui.components.find((c) => c.id === "home_featured_card");
    assert.equal(mergedFeatured?.title, "Live Featured");
    assert.equal(mergedHero?.slides?.length, 2);
    assert.equal(mergedHero?.slides?.[0].heading, "Draft Slide 1");
    assert.equal(mergedHero?.slides?.[0].subtitle, "Live Subtitle 1");
    assert.equal(mergedHero?.slides?.[1].id, "slide_2");
  });

  it("rebaseConfigDraft flags conflicting item edits, delete-vs-modify, incompatible reorders, and non-keyed arrays", () => {
    const heroBase = {
      id: "movies_hero_carousel",
      type: "hero_carousel" as const,
      surface: "movies" as const,
      visible: true,
      order: 10,
      minVersionCode: 62,
      maxVersionCode: 0,
      railId: null,
      title: "",
      subtitle: "",
      severity: "info" as const,
      dismissible: false,
      maxItems: 8,
      autoAdvanceMs: 6000,
      actionLabel: "",
      actionDestination: "",
      slides: [
        {
          id: "s1",
          imageUrl: "",
          heading: "One",
          subtitle: "",
          actionLabel: "",
          actionDestination: "movies",
          enabled: true,
          order: 10,
        },
        {
          id: "s2",
          imageUrl: "",
          heading: "Two",
          subtitle: "",
          actionLabel: "",
          actionDestination: "movies",
          enabled: true,
          order: 20,
        },
      ],
    };
    const ann1 = {
      id: "ann_1",
      title: "Notice 1",
      message: "Original",
      severity: "info" as const,
      surface: "movies" as const,
      dismissible: true,
      actionLabel: "",
      actionDestination: "",
      minVersionCode: 0,
      maxVersionCode: 0,
      enabled: true,
    };

    const base = makeConfig({
      ui: { components: [heroBase] },
      announcements: [ann1],
      intelligence: {
        globalPaused: false,
        pausedReason: "",
        disabledModels: ["model-a"],
        dailyTokenBudget: 1000,
        monthlyCostBudgetUsd: 10,
        maxRetriesPerModel: 2,
        circuitFailureThreshold: 5,
        circuitCooldownSec: 60,
        projectQuotaCooldownSec: 60,
        taskRoutes: {},
        decision1FitConfidenceMin: 0.7,
        decision1ClassificationConfidenceMin: 0.7,
      },
    });
    const draft = makeConfig({
      ui: {
        components: [
          {
            ...heroBase,
            slides: [
              { ...heroBase.slides[1], heading: "Two Draft" },
              heroBase.slides[0],
            ],
          },
        ],
      },
      announcements: [],
      intelligence: {
        ...base.intelligence!,
        disabledModels: ["model-a", "model-b"],
      },
    });
    const live = makeConfig({
      ui: {
        components: [
          {
            ...heroBase,
            slides: [
              { ...heroBase.slides[0], heading: "One Live" },
              { ...heroBase.slides[1], heading: "Two Live" },
            ],
          },
        ],
      },
      announcements: [{ ...ann1, message: "Live Modified" }],
      intelligence: {
        ...base.intelligence!,
        disabledModels: ["model-a", "model-c"],
      },
    });

    const { rebased, conflicts } = rebaseConfigDraft(base, draft, live);
    assert.ok(conflicts.includes("announcements[id=ann_1]"));
    assert.ok(conflicts.includes("ui.components[id=movies_hero_carousel].slides[id=s2].heading"));
    assert.ok(conflicts.includes("intelligence.disabledModels"));

    // Resolve each conflict using live values
    const restoredAnn = applyRebaseChoiceAtPath(rebased, live, "announcements[id=ann_1]");
    assert.equal(restoredAnn.announcements.length, 1);
    assert.equal(restoredAnn.announcements[0].message, "Live Modified");

    const usedLiveSlide = applyRebaseChoiceAtPath(
      restoredAnn,
      live,
      "ui.components[id=movies_hero_carousel].slides[id=s2].heading"
    );
    const s2 = usedLiveSlide.ui.components[0].slides?.find((s) => s.id === "s2");
    assert.equal(s2?.heading, "Two Live");
    // Unrelated live edit to s1.heading stayed preserved from merge
    const s1 = usedLiveSlide.ui.components[0].slides?.find((s) => s.id === "s1");
    assert.equal(s1?.heading, "One Live");

    const usedLiveModels = applyRebaseChoiceAtPath(
      usedLiveSlide,
      live,
      "intelligence.disabledModels"
    );
    assert.deepEqual(usedLiveModels.intelligence?.disabledModels, ["model-a", "model-c"]);
    assert.equal(
      formatConflictValuePreview(live, "announcements[id=ann_1]").includes("Live Modified"),
      true
    );

    // Incompatible reorder conflict
    const baseThree = makeConfig({
      ui: {
        components: [
          {
            ...heroBase,
            slides: [
              heroBase.slides[0],
              heroBase.slides[1],
              { ...heroBase.slides[0], id: "s3", heading: "Three", order: 30 },
            ],
          },
        ],
      },
    });
    const draftOrder = makeConfig({
      ui: {
        components: [
          {
            ...heroBase,
            slides: [
              baseThree.ui.components[0].slides![1],
              baseThree.ui.components[0].slides![0],
              baseThree.ui.components[0].slides![2],
            ],
          },
        ],
      },
    });
    const liveOrder = makeConfig({
      ui: {
        components: [
          {
            ...heroBase,
            slides: [
              baseThree.ui.components[0].slides![2],
              baseThree.ui.components[0].slides![1],
              baseThree.ui.components[0].slides![0],
            ],
          },
        ],
      },
    });
    const reorderResult = rebaseConfigDraft(baseThree, draftOrder, liveOrder);
    assert.ok(
      reorderResult.conflicts.includes("ui.components[id=movies_hero_carousel].slides.__order__")
    );
    assert.equal(
      reorderResult.conflicts.includes("ui.components[id=movies_hero_carousel].slides"),
      false
    );

    // Duplicate IDs fall back to whole-array conflict
    const dupLive = makeConfig({
      ui: {
        components: [
          {
            ...heroBase,
            slides: [{ ...heroBase.slides[0], heading: "One Live" }, heroBase.slides[1]],
          },
        ],
      },
    });
    const dupDraft = makeConfig({
      ui: {
        components: [
          {
            ...heroBase,
            slides: [
              { ...heroBase.slides[0], id: "dup", heading: "A" },
              { ...heroBase.slides[0], id: "dup", heading: "B" },
            ],
          },
        ],
      },
    });
    const dupResult = rebaseConfigDraft(base, dupDraft, dupLive);
    assert.ok(dupResult.conflicts.includes("ui.components[id=movies_hero_carousel].slides"));
  });

  // Pass 2 Finding 2: Session clearing resets in-flight flags including validating
  it("clearSessionAndWorkspace resets validating and other in-flight flags", () => {
    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
    const resetStart = shellSrc.indexOf("const resetInFlightOperationState = useCallback");
    assert.ok(resetStart >= 0);
    const resetEnd = shellSrc.indexOf("}, []);", resetStart);
    assert.ok(resetEnd > resetStart);
    const resetBlock = shellSrc.slice(resetStart, resetEnd);

    assert.ok(resetBlock.includes("statusAutoRefreshInFlightRef.current = false;"));
    assert.ok(resetBlock.includes("setValidating(false);"));
    assert.ok(resetBlock.includes("setPublishing(false);"));
    assert.ok(resetBlock.includes("setRollingBackRev(null);"));
    assert.ok(resetBlock.includes("setStatusRefreshing(false);"));
    assert.ok(resetBlock.includes("setSendingTestAlert(false);"));
    assert.ok(resetBlock.includes("setCatalogSyncing(false);"));
    assert.ok(resetBlock.includes("setSigningOut(false);"));
    assert.ok(resetBlock.includes("setCheckingAuth(false);"));

    const start = shellSrc.indexOf("const clearSessionAndWorkspace = useCallback");
    assert.ok(start >= 0);
    const end = shellSrc.indexOf("}, [resetInFlightOperationState, setCrossTabSyncState]);", start);
    assert.ok(end > start);
    const clearBlock = shellSrc.slice(start, end);

    assert.ok(clearBlock.includes("sessionGenerationRef.current += 1;"));
    assert.ok(clearBlock.includes("resetInFlightOperationState();"));
    assert.ok(clearBlock.includes("setUnresolvedRebaseConflicts([]);"));
  });

  // Findings 10 & 11 (component wiring regressions)
  it("wires accessible focus targets, error descriptions, and tooltip click isolation", () => {
    const uiSrc = readRepoFile("src/components/control-centre/sections/UiConfigurationSection.tsx");
    assert.equal(uiSrc.includes("tabIndex={-1}"), false);
    assert.ok(uiSrc.includes("asGroup"));
    assert.ok(uiSrc.includes("ariaDescribedBy"));
    assert.ok(uiSrc.includes("aria-describedby"));
    assert.ok(uiSrc.includes("aria-invalid"));
    // Pass 2 Finding 4: slide imageUrl focus target + heading/featured/sibling error associations
    assert.ok(uiSrc.includes("id={slidePrefix ? `field-${slidePrefix}.imageUrl` : undefined}"));
    assert.ok(uiSrc.includes("fileInputRefs.current[slide.id]?.click()"));
    assert.ok(uiSrc.includes("errorId={slidePrefix ? `field-${slidePrefix}.heading-error` : undefined}"));
    assert.ok(uiSrc.includes("`field-${slidePrefix}.heading-error`"));
    assert.ok(uiSrc.includes("errorId={slidePrefix ? `field-${slidePrefix}.actionLabel-error` : undefined}"));
    assert.ok(uiSrc.includes("errorId={slidePrefix ? `field-${slidePrefix}.subtitle-error` : undefined}"));
    assert.ok(uiSrc.includes("errorId={featuredPrefix ? `field-${featuredPrefix}.title-error` : undefined}"));
    assert.ok(uiSrc.includes("`field-${featuredPrefix}.title-error`"));
    assert.ok(uiSrc.includes("errorId={featuredPrefix ? `field-${featuredPrefix}.actionLabel-error` : undefined}"));
    assert.ok(uiSrc.includes("errorId={featuredPrefix ? `field-${featuredPrefix}.subtitle-error` : undefined}"));
    assert.ok(uiSrc.includes('role="alert"'));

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
    assert.ok(shellSrc.includes("applyRebaseChoiceAtPath"));
    assert.ok(shellSrc.includes("unresolvedRebaseConflicts"));
    assert.ok(shellSrc.includes("Keep Mine"));
    assert.ok(shellSrc.includes("Use Live"));
    assert.ok(shellSrc.includes("sessionGenerationRef"));
    assert.ok(shellSrc.includes("parseAdminClientJsonResponse"));
    assert.ok(shellSrc.includes("resolveDiscardBackDelta"));
    assert.ok(shellSrc.includes("shouldApplyValidationCatchOutcome"));
    // Confirm loadWorkspace reads (never bumps/mutates) sessionGenerationRef
    const lwStart = shellSrc.indexOf("const loadWorkspace = useCallback(");
    const lwEnd = shellSrc.indexOf(
      "[clearSessionAndWorkspace, handleVerifiedAuthError, getSessionAbortSignal, ensureSessionVerified, verifiedAdminFetch, triggerCrossTabReverify]",
      lwStart
    );
    assert.ok(lwStart >= 0 && lwEnd > lwStart);
    const lwBody = shellSrc.slice(lwStart, lwEnd);
    assert.ok(lwBody.includes("const reqSessionGen = sessionGenerationRef.current;"));
    assert.equal(
      /sessionGenerationRef\.current\s*(\+=|-=|\+\+|--|=(?!=))/.test(lwBody),
      false
    );
    // Confirm auth gate sign-in bumps sessionGenerationRef
    const onAuthIdx = shellSrc.indexOf("onAuthenticated={async () => {");
    assert.ok(onAuthIdx >= 0);
    assert.ok(
      shellSrc
        .slice(onAuthIdx, onAuthIdx + 200)
        .includes("sessionGenerationRef.current += 1;")
    );
    // Confirm conflicting rebase banner does not falsely claim unrelated live changes were preserved
    const rebaseFnStart = shellSrc.indexOf("function handleRebaseDraftOntoLive()");
    const rebaseFnEnd = shellSrc.indexOf("function handleResolveRebaseConflict", rebaseFnStart);
    assert.ok(rebaseFnStart >= 0 && rebaseFnEnd > rebaseFnStart);
    const rebaseFnSlice = shellSrc.slice(rebaseFnStart, rebaseFnEnd);
    const conflictBranch = rebaseFnSlice.slice(
      rebaseFnSlice.indexOf("if (conflicts.length > 0)"),
      rebaseFnSlice.indexOf("} else {")
    );
    assert.equal(conflictBranch.includes("Unrelated live changes were preserved"), false);
  });

  // Pass 3 Finding 1: Second rebase blocked while conflicts remain & refresh preserves pending conflicts
  it("blocks a second rebase while unresolved conflicts remain and preserves pending conflicts on refresh", () => {
    assert.equal(
      shouldReplaceDraftOnWorkspaceLoad({
        startDraftVersion: 2,
        currentDraftVersion: 2,
        hasExistingDraft: true,
        wasDirtyAtStart: false,
        discardLocalDraft: false,
        hasPendingConflicts: true,
      }),
      false
    );
    assert.equal(
      shouldReplaceDraftOnWorkspaceLoad({
        startDraftVersion: 2,
        currentDraftVersion: 2,
        hasExistingDraft: true,
        wasDirtyAtStart: false,
        discardLocalDraft: true,
        hasPendingConflicts: true,
      }),
      true
    );

    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
    const rebaseFnStart = shellSrc.indexOf("function handleRebaseDraftOntoLive()");
    const rebaseFnEnd = shellSrc.indexOf("function handleResolveRebaseConflict", rebaseFnStart);
    assert.ok(rebaseFnStart >= 0 && rebaseFnEnd > rebaseFnStart);
    const rebaseFnSlice = shellSrc.slice(rebaseFnStart, rebaseFnEnd);
    assert.ok(rebaseFnSlice.includes("if (unresolvedRebaseConflictsRef.current.length > 0)"));

    const rebaseBtnIdx = shellSrc.indexOf("onClick={handleRebaseDraftOntoLive}");
    assert.ok(rebaseBtnIdx >= 0);
    const rebaseBtnSlice = shellSrc.slice(rebaseBtnIdx, rebaseBtnIdx + 400);
    assert.ok(rebaseBtnSlice.includes("disabled={unresolvedRebaseConflicts.length > 0}"));

    const lwStart = shellSrc.indexOf("const loadWorkspace = useCallback(");
    const lwEnd = shellSrc.indexOf(
      "[clearSessionAndWorkspace, handleVerifiedAuthError, getSessionAbortSignal, ensureSessionVerified, verifiedAdminFetch, triggerCrossTabReverify]",
      lwStart
    );
    assert.ok(lwStart >= 0 && lwEnd > lwStart);
    const lwBody = shellSrc.slice(lwStart, lwEnd);
    assert.ok(lwBody.includes("hasPendingConflicts"));
    assert.ok(lwBody.includes("unresolvedRebaseConflictsRef.current.length > 0"));
  });

  // Pass 3 Finding 2: Order-only live resolution preserves unrelated local edits and additions
  it("resolves keyed-array order conflicts with live ordering without discarding local item edits", () => {
    const makeSlide = (id: string, heading: string, order: number, subtitle = "") => ({
      id,
      imageUrl: "",
      heading,
      subtitle,
      actionLabel: "Open",
      actionDestination: "movies",
      enabled: true,
      order,
    });
    const makeHero = (slides: ReturnType<typeof makeSlide>[]) => ({
      id: "movies_hero_carousel",
      type: "hero_carousel" as const,
      surface: "movies" as const,
      visible: true,
      order: 10,
      minVersionCode: 62,
      maxVersionCode: 0,
      railId: null,
      title: "",
      subtitle: "",
      severity: "info" as const,
      dismissible: false,
      maxItems: 8,
      autoAdvanceMs: 6000,
      actionLabel: "",
      actionDestination: "",
      slides,
    });

    const base = makeConfig({
      ui: {
        components: [
          makeHero([
            makeSlide("s1", "One", 10, "Sub 1"),
            makeSlide("s2", "Two", 20, "Sub 2"),
            makeSlide("s3", "Three", 30, "Sub 3"),
          ]),
        ],
      },
    });
    // Draft reorders [s2, s1, s3], edits s1 heading (non-conflicting), and adds s4
    const draft = makeConfig({
      ui: {
        components: [
          makeHero([
            makeSlide("s2", "Two", 20, "Sub 2"),
            makeSlide("s1", "One Local Heading", 10, "Sub 1"),
            makeSlide("s3", "Three", 30, "Sub 3"),
            makeSlide("s4", "Draft Added", 40, "Sub 4"),
          ]),
        ],
      },
    });
    // Live reorders [s3, s2, s1] and edits s3 subtitle (non-conflicting)
    const live = makeConfig({
      ui: {
        components: [
          makeHero([
            makeSlide("s3", "Three", 30, "Sub 3 Live"),
            makeSlide("s2", "Two", 20, "Sub 2"),
            makeSlide("s1", "One", 10, "Sub 1"),
          ]),
        ],
      },
    });

    const orderPath = "ui.components[id=movies_hero_carousel].slides.__order__";
    assert.equal(isOrderConflictPath(orderPath), true);
    assert.equal(
      stripOrderConflictSuffix(orderPath),
      "ui.components[id=movies_hero_carousel].slides"
    );

    const { rebased, conflicts } = rebaseConfigDraft(base, draft, live);
    assert.deepEqual(conflicts, [orderPath]);
    assert.equal(formatConflictValuePreview(draft, orderPath), "s2 → s1 → s3 → s4");
    assert.equal(formatConflictValuePreview(live, orderPath), "s3 → s2 → s1");

    // Apply live ordering WITHOUT discarding s1's local heading edit, s3's live subtitle edit, or s4.
    // With base snapshot, s4 stays anchored in its preceding base anchor's gap (after s3).
    const resolvedWithBase = applyRebaseChoiceAtPath(rebased, live, orderPath, base);
    const slidesWithBase = resolvedWithBase.ui.components[0].slides!;
    assert.deepEqual(
      slidesWithBase.map((s) => s.id),
      ["s3", "s4", "s2", "s1"]
    );
    assert.equal(slidesWithBase.find((s) => s.id === "s1")?.heading, "One Local Heading");
    assert.equal(slidesWithBase.find((s) => s.id === "s3")?.subtitle, "Sub 3 Live");
    assert.equal(slidesWithBase.find((s) => s.id === "s4")?.heading, "Draft Added");

    // Also works without optional base snapshot
    const resolvedNoBase = applyRebaseChoiceAtPath(rebased, live, orderPath);
    const slidesNoBase = resolvedNoBase.ui.components[0].slides!;
    assert.deepEqual(
      slidesNoBase.map((s) => s.id),
      ["s3", "s2", "s1", "s4"]
    );
    assert.equal(slidesNoBase.find((s) => s.id === "s1")?.heading, "One Local Heading");
    assert.equal(slidesNoBase.find((s) => s.id === "s3")?.subtitle, "Sub 3 Live");
    assert.equal(slidesNoBase.find((s) => s.id === "s4")?.heading, "Draft Added");

    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
    assert.ok(shellSrc.includes("isOrderConflictPath(conflictPath)"));
    assert.ok(shellSrc.includes("stripOrderConflictSuffix(conflictPath)"));
    assert.ok(shellSrc.includes("rebaseBaseSnapshotRef.current"));
  });

  // Pass 3 Finding 3: Stale-session guards & AbortController across async handlers
  it("guards async handlers and aborts sessionAbortRef on clearSessionAndWorkspace", () => {
    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");

    // clearSessionAndWorkspace aborts sessionAbortRef and resets conflict refs
    const clearStart = shellSrc.indexOf("const clearSessionAndWorkspace = useCallback");
    const clearEnd = shellSrc.indexOf("}, [resetInFlightOperationState, setCrossTabSyncState]);", clearStart);
    assert.ok(clearStart >= 0 && clearEnd > clearStart);
    const clearBlock = shellSrc.slice(clearStart, clearEnd);
    assert.ok(clearBlock.includes("sessionAbortRef.current?.abort();"));
    assert.ok(clearBlock.includes("sessionAbortRef.current = new AbortController();"));
    assert.ok(clearBlock.includes("unresolvedRebaseConflictsRef.current = [];"));
    assert.ok(clearBlock.includes("rebaseLiveSnapshotRef.current = null;"));
    assert.ok(clearBlock.includes("rebaseBaseSnapshotRef.current = null;"));

    // handleConfirmPublish gates pre-publish -> POST -> response writes -> catch -> finally
    const pubStart = shellSrc.indexOf("async function handleConfirmPublish(");
    const pubEnd = shellSrc.indexOf("async function handleRollback(", pubStart);
    assert.ok(pubStart >= 0 && pubEnd > pubStart);
    const pubSlice = shellSrc.slice(pubStart, pubEnd);
    assert.ok(pubSlice.includes("const reqSessionGen = sessionGenerationRef.current;"));
    assert.ok(pubSlice.includes("const sessionSignal = getSessionAbortSignal();"));
    const publishPostIdx = pubSlice.indexOf('verifiedAdminFetch<PublishedConfigRecord>("publish"');
    assert.ok(publishPostIdx > 0);
    const beforePost = pubSlice.slice(0, publishPostIdx);
    const afterPost = pubSlice.slice(publishPostIdx);
    assert.ok(
      beforePost.includes("sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted")
    );
    assert.ok(
      afterPost.includes("sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted")
    );
    const pubCatchIdx = pubSlice.indexOf("} catch (err) {");
    const pubFinallyIdx = pubSlice.indexOf("} finally {");
    assert.ok(pubCatchIdx > 0 && pubFinallyIdx > pubCatchIdx);
    const pubCatchSlice = pubSlice.slice(pubCatchIdx, pubFinallyIdx);
    assert.ok(
      pubCatchSlice.includes("sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted")
    );
    assert.ok(
      pubCatchSlice.indexOf("sessionGenerationRef.current !== reqSessionGen") <
        pubCatchSlice.indexOf("handleVerifiedAuthError")
    );
    assert.ok(pubCatchSlice.includes("handleVerifiedAuthError(normalized.message, reqSessionGen"));
    const pubFinallySlice = pubSlice.slice(pubFinallyIdx);
    assert.ok(pubFinallySlice.includes("if (sessionGenerationRef.current === reqSessionGen)"));
    assert.ok(pubFinallySlice.includes("setPublishing(false);"));

    // Status refresh auth error verifies live session and cannot clear a newer session
    const srStart = shellSrc.indexOf("const triggerStatusRefresh = useCallback(");
    const srEnd = shellSrc.indexOf("const handleSendTestWhatsAppAlert = useCallback(", srStart);
    assert.ok(srStart >= 0 && srEnd > srStart);
    const srSlice = shellSrc.slice(srStart, srEnd);
    assert.ok(srSlice.includes("const reqSessionGen = sessionGenerationRef.current;"));
    assert.ok(srSlice.includes("const sessionSignal = getSessionAbortSignal();"));
    const srCatchIdx = srSlice.indexOf("} catch (err) {");
    assert.ok(
      srSlice.slice(srCatchIdx).includes("sessionGenerationRef.current !== reqSessionGen")
    );
    assert.ok(
      srSlice.slice(srCatchIdx).indexOf("sessionGenerationRef.current !== reqSessionGen") <
        srSlice.slice(srCatchIdx).indexOf("handleVerifiedAuthError")
    );
    assert.ok(
      srSlice.slice(srCatchIdx).includes("handleVerifiedAuthError(normalized.message, reqSessionGen")
    );
    assert.ok(
      srSlice.slice(srSlice.indexOf("} finally {")).includes(
        "if (sessionGenerationRef.current === reqSessionGen)"
      )
    );

    // Other async handlers capture reqSessionGen
    for (const fnMarker of [
      "const handleSendTestWhatsAppAlert = useCallback(",
      "const loadSystemStatus = useCallback(",
      "const loadAnalytics = useCallback(",
      "const loadAnalyticsInstalls = useCallback(",
      "const loadTraffic = useCallback(",
      "const loadNotifications = useCallback(",
      "const loadWatchRetention = useCallback(",
      "const loadEiOverview = useCallback(",
      "const handleTriggerCatalogSync = useCallback(",
      "const handleMigrateCatalog = useCallback(",
      "async function handleOpenPublishModal(",
      "async function handleRollback(",
      "async function handleSignOut(",
    ]) {
      const idx = shellSrc.indexOf(fnMarker);
      assert.ok(idx >= 0, `Missing ${fnMarker}`);
      assert.ok(
        shellSrc.slice(idx, idx + 700).includes("const reqSessionGen = sessionGenerationRef.current;"),
        `${fnMarker} must capture reqSessionGen`
      );
    }
  });

  // Pass 3 Finding 4: Anchored gap insertions
  it("anchors concurrent keyed-array insertions to neighbor gaps instead of concatenating sides", () => {
    const ann = (id: string, title = id) => ({
      id,
      title,
      message: `${title} msg`,
      severity: "info" as const,
      surface: "movies" as const,
      dismissible: true,
      actionLabel: "",
      actionDestination: "",
      minVersionCode: 0,
      maxVersionCode: 0,
      enabled: true,
    });

    // Non-overlapping gaps: base [A, B], draft [A, X, B], live [A, B, Y] -> [A, X, B, Y], no conflict
    const baseAB = makeConfig({ announcements: [ann("A"), ann("B")] });
    const diffGapDraft = makeConfig({ announcements: [ann("A"), ann("X"), ann("B")] });
    const diffGapLive = makeConfig({ announcements: [ann("A"), ann("B"), ann("Y")] });
    const diffGapMerged = rebaseConfigDraft(baseAB, diffGapDraft, diffGapLive);
    assert.deepEqual(diffGapMerged.conflicts, []);
    assert.deepEqual(
      diffGapMerged.rebased.announcements.map((a) => a.id),
      ["A", "X", "B", "Y"]
    );

    // Non-overlapping start & end gaps: draft [X, A, B], live [A, B, Y] -> [X, A, B, Y], no conflict
    const startEndMerged = rebaseConfigDraft(
      baseAB,
      makeConfig({ announcements: [ann("X"), ann("A"), ann("B")] }),
      makeConfig({ announcements: [ann("A"), ann("B"), ann("Y")] })
    );
    assert.deepEqual(startEndMerged.conflicts, []);
    assert.deepEqual(
      startEndMerged.rebased.announcements.map((a) => a.id),
      ["X", "A", "B", "Y"]
    );

    // Same-gap concurrent insert: base [A, B], draft [A, X, B], live [A, Y, B]
    // Must keep BOTH X and Y between A and B AND record announcements.__order__ conflict
    const sameGapDraft = makeConfig({ announcements: [ann("A"), ann("X", "X local"), ann("B")] });
    const sameGapLive = makeConfig({ announcements: [ann("A"), ann("Y", "Y live"), ann("B")] });
    const sameGapMerged = rebaseConfigDraft(baseAB, sameGapDraft, sameGapLive);
    assert.deepEqual(sameGapMerged.conflicts, ["announcements.__order__"]);
    assert.deepEqual(
      sameGapMerged.rebased.announcements.map((a) => a.id),
      ["A", "X", "Y", "B"]
    );
    // Resolving with live prefers live order inside the gap while preserving both items & edits
    const sameGapResolvedLive = applyRebaseChoiceAtPath(
      sameGapMerged.rebased,
      sameGapLive,
      "announcements.__order__",
      baseAB
    );
    assert.deepEqual(
      sameGapResolvedLive.announcements.map((a) => a.id),
      ["A", "Y", "X", "B"]
    );
    assert.equal(
      sameGapResolvedLive.announcements.find((a) => a.id === "X")?.title,
      "X local"
    );
    assert.equal(
      sameGapResolvedLive.announcements.find((a) => a.id === "Y")?.title,
      "Y live"
    );

    // Same-gap concurrent prepend before A: base [A, B], draft [X, A, B], live [Y, A, B]
    const prependMerged = rebaseConfigDraft(
      baseAB,
      makeConfig({ announcements: [ann("X"), ann("A"), ann("B")] }),
      makeConfig({ announcements: [ann("Y"), ann("A"), ann("B")] })
    );
    assert.deepEqual(prependMerged.conflicts, ["announcements.__order__"]);
    assert.deepEqual(
      prependMerged.rebased.announcements.map((a) => a.id),
      ["X", "Y", "A", "B"]
    );

    // Concurrent inserts into empty array: base [], draft [X], live [Y]
    const emptyMerged = rebaseConfigDraft(
      makeConfig({ announcements: [] }),
      makeConfig({ announcements: [ann("X")] }),
      makeConfig({ announcements: [ann("Y")] })
    );
    assert.deepEqual(emptyMerged.conflicts, ["announcements.__order__"]);
    assert.deepEqual(
      emptyMerged.rebased.announcements.map((a) => a.id),
      ["X", "Y"]
    );

    // Same new ID inserted in different gaps: flags order conflict without duplication
    const sameNewDiffGap = rebaseConfigDraft(
      baseAB,
      makeConfig({ announcements: [ann("A"), ann("X"), ann("B")] }),
      makeConfig({ announcements: [ann("A"), ann("B"), ann("X")] })
    );
    assert.deepEqual(sameNewDiffGap.conflicts, ["announcements.__order__"]);
    assert.deepEqual(
      sameNewDiffGap.rebased.announcements.map((a) => a.id),
      ["A", "X", "B"]
    );
  });

  // Pass 4 Finding 1: "Use Live" places items present in live strictly at their live anchor/order
  it("moves shared items out of draft gaps into their live anchor/order on Use Live", () => {
    const ann = (id: string, title = id) => ({
      id,
      title,
      message: `${title} msg`,
      severity: "info" as const,
      surface: "movies" as const,
      dismissible: true,
      actionLabel: "",
      actionDestination: "",
      minVersionCode: 0,
      maxVersionCode: 0,
      enabled: true,
    });

    const baseAB = makeConfig({ announcements: [ann("A"), ann("B")] });
    const draft = makeConfig({
      announcements: [ann("X", "X merged title"), ann("A"), ann("B")],
    });
    const live = makeConfig({
      announcements: [ann("A"), ann("X", "X merged title"), ann("B")],
    });

    const merged = rebaseConfigDraft(baseAB, draft, live);
    assert.deepEqual(merged.conflicts, ["announcements.__order__"]);

    const resolvedLive = applyRebaseChoiceAtPath(
      merged.rebased,
      live,
      "announcements.__order__",
      baseAB
    );
    assert.deepEqual(
      resolvedLive.announcements.map((a) => a.id),
      ["A", "X", "B"]
    );
    assert.equal(
      resolvedLive.announcements.find((a) => a.id === "X")?.title,
      "X merged title"
    );

    // Draft-only item Z stays in draft's gap while shared item X moves strictly to live's gap
    const draftWithLocal = makeConfig({
      announcements: [ann("X", "X edited"), ann("Z", "Z local only"), ann("A"), ann("B")],
    });
    const liveForLocal = makeConfig({
      announcements: [ann("A"), ann("X", "X edited"), ann("B")],
    });
    const mergedWithLocal = rebaseConfigDraft(baseAB, draftWithLocal, liveForLocal);
    assert.ok(mergedWithLocal.conflicts.includes("announcements.__order__"));
    const resolvedWithLocal = applyRebaseChoiceAtPath(
      mergedWithLocal.rebased,
      liveForLocal,
      "announcements.__order__",
      baseAB
    );
    assert.deepEqual(
      resolvedWithLocal.announcements.map((a) => a.id),
      ["Z", "A", "X", "B"]
    );
    assert.equal(
      resolvedWithLocal.announcements.find((a) => a.id === "X")?.title,
      "X edited"
    );
    assert.equal(
      resolvedWithLocal.announcements.find((a) => a.id === "Z")?.title,
      "Z local only"
    );
  });

  // Pass 4 Finding 2: Opposing orders of shared new items inside a gap report an order conflict
  it("flags an order conflict when shared new items appear in opposing orders within the same gap", () => {
    const ann = (id: string, title = id) => ({
      id,
      title,
      message: `${title} msg`,
      severity: "info" as const,
      surface: "movies" as const,
      dismissible: true,
      actionLabel: "",
      actionDestination: "",
      minVersionCode: 0,
      maxVersionCode: 0,
      enabled: true,
    });

    const baseAB = makeConfig({ announcements: [ann("A"), ann("B")] });
    const draftOpposing = makeConfig({
      announcements: [ann("A"), ann("X"), ann("Y"), ann("B")],
    });
    const liveOpposing = makeConfig({
      announcements: [ann("A"), ann("Y"), ann("X"), ann("B")],
    });

    const merged = rebaseConfigDraft(baseAB, draftOpposing, liveOpposing);
    assert.deepEqual(merged.conflicts, ["announcements.__order__"]);
    assert.deepEqual(
      merged.rebased.announcements.map((a) => a.id),
      ["A", "X", "Y", "B"]
    );

    // Resolving with live reorders to [A, Y, X, B] without duplicates
    const resolvedLive = applyRebaseChoiceAtPath(
      merged.rebased,
      liveOpposing,
      "announcements.__order__",
      baseAB
    );
    assert.deepEqual(
      resolvedLive.announcements.map((a) => a.id),
      ["A", "Y", "X", "B"]
    );

    // Shared new items in the same relative order (even with an extra item added on one side) do not conflict
    const mergedCompatible = rebaseConfigDraft(
      baseAB,
      makeConfig({ announcements: [ann("A"), ann("X"), ann("Z"), ann("Y"), ann("B")] }),
      makeConfig({ announcements: [ann("A"), ann("X"), ann("Y"), ann("B")] })
    );
    assert.deepEqual(mergedCompatible.conflicts, []);
    assert.deepEqual(
      mergedCompatible.rebased.announcements.map((a) => a.id),
      ["A", "X", "Z", "Y", "B"]
    );
  });

  // Pass 4 Finding 3: Sign-out/sign-in barrier prevents delayed DELETE from clearing a newer session cookie
  it("serializes sign-in behind in-flight sign-out requests with bounded timeout and abort cleanup", async () => {
    const events: string[] = [];
    let releaseFirstSignOut!: () => void;
    const firstSignOut = new Promise<void>((resolve) => {
      releaseFirstSignOut = resolve;
    });

    // Simulate a revoke sign-out still in flight even after another error clears the UI session
    assert.equal(hasPendingSignOut(), false);
    void trackPendingSignOut(firstSignOut);
    assert.equal(hasPendingSignOut(), true);

    const signInFlow = (async () => {
      events.push("sign-in-waiting");
      await waitForPendingSignOut();
      events.push("sign-in-post-sent");
    })();

    // Give microtasks a chance to run; sign-in must still be blocked
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(events, ["sign-in-waiting"]);

    // Overlapping second sign-out started before first settles must also be awaited
    let releaseSecondSignOut!: () => void;
    const secondSignOut = new Promise<void>((_, reject) => {
      releaseSecondSignOut = () => reject(new Error("network failure"));
    });
    void trackPendingSignOut(secondSignOut).catch(() => {});

    events.push("first-delete-settled");
    releaseFirstSignOut();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(events, ["sign-in-waiting", "first-delete-settled"]);

    events.push("second-delete-rejected");
    releaseSecondSignOut();
    await signInFlow;
    assert.equal(hasPendingSignOut(), false);
    assert.deepEqual(events, [
      "sign-in-waiting",
      "first-delete-settled",
      "second-delete-rejected",
      "sign-in-post-sent",
    ]);

    const makeInProcessLocks = (): SessionAuthLockManager => {
      let queue: Promise<void> = Promise.resolve();
      return {
        async request<T>(
          _name: string,
          _options: { mode: "exclusive" },
          callback: () => Promise<T> | T
        ): Promise<T> {
          const prev = queue;
          let release!: () => void;
          queue = new Promise<void>((resolve) => {
            release = resolve;
          });
          await prev;
          try {
            return await callback();
          } finally {
            release();
          }
        },
      };
    };
    const inProcessLocks = makeInProcessLocks();

    // Bounded timeout aborts a hung sign-out DELETE and releases the barrier
    let capturedSignal: AbortSignal | undefined;
    const timedOut = performSignOutRequest("/api/auth/session?revoke=1", {
      locks: inProcessLocks,
      timeoutMs: 25,
      fetchImpl: (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          capturedSignal = init?.signal ?? undefined;
          capturedSignal?.addEventListener("abort", () => {
            reject(capturedSignal?.reason ?? new DOMException("Aborted", "AbortError"));
          });
        }),
    });
    assert.equal(hasPendingSignOut(), true);
    await assert.rejects(() => timedOut.promise);
    assert.equal(capturedSignal?.aborted, true);
    await waitForPendingSignOut();
    assert.equal(hasPendingSignOut(), false);

    // Explicit abort (cleanup) cancels a pending in-flight sign-out DELETE and releases the barrier
    let abortedSignal: AbortSignal | undefined;
    let markFetchStarted!: () => void;
    const fetchStarted = new Promise<void>((resolve) => {
      markFetchStarted = resolve;
    });
    const manualAbort = performSignOutRequest("/api/auth/session", {
      locks: inProcessLocks,
      timeoutMs: 10_000,
      fetchImpl: (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          abortedSignal = init?.signal ?? undefined;
          abortedSignal?.addEventListener("abort", () => {
            reject(abortedSignal?.reason ?? new DOMException("Aborted", "AbortError"));
          });
          markFetchStarted();
        }),
    });
    assert.equal(hasPendingSignOut(), true);
    await fetchStarted;
    manualAbort.abort();
    await assert.rejects(() => manualAbort.promise);
    assert.equal(abortedSignal?.aborted, true);
    await waitForPendingSignOut();
    assert.equal(hasPendingSignOut(), false);

    // Verify aborting before the lock is acquired skips issuing the DELETE request
    let skippedFetchCalled = false;
    let releaseBlocker!: () => void;
    let markBlockerStarted!: () => void;
    const blockerStarted = new Promise<void>((resolve) => {
      markBlockerStarted = resolve;
    });
    const blockerSignOut = performSignOutRequest("/api/auth/session?revoke=1", {
      locks: inProcessLocks,
      timeoutMs: 10_000,
      fetchImpl: () =>
        new Promise<Response>((resolve) => {
          releaseBlocker = () => resolve(new Response("{}", { status: 200 }));
          markBlockerStarted();
        }),
    });
    await blockerStarted;
    const queuedSignOut = performSignOutRequest("/api/auth/session", {
      locks: inProcessLocks,
      timeoutMs: 10_000,
      fetchImpl: async () => {
        skippedFetchCalled = true;
        return new Response("{}", { status: 200 });
      },
    });
    queuedSignOut.abort();
    releaseBlocker();
    await blockerSignOut.promise;
    await assert.rejects(() => queuedSignOut.promise);
    assert.equal(skippedFetchCalled, false);
    await waitForPendingSignOut();
    assert.equal(hasPendingSignOut(), false);

    // Verify component wiring in ControlCentreShell.tsx and ControlCentreAuthGate.tsx
    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
    const soStart = shellSrc.indexOf("async function handleSignOut(");
    const soEnd = shellSrc.indexOf("const effectiveLatestAndroidRelease", soStart);
    assert.ok(soStart >= 0 && soEnd > soStart);
    const soSlice = shellSrc.slice(soStart, soEnd);
    assert.ok(soSlice.includes("performSignOutRequest("));
    assert.ok(soSlice.includes("SIGN_OUT_REQUEST_TIMEOUT_MS"));
    assert.equal(shellSrc.includes("signOutAbortsRef"), false);
    assert.equal(soSlice.includes("abort("), false);

    const clearStart = shellSrc.indexOf("const clearSessionAndWorkspace = useCallback");
    const clearEnd = shellSrc.indexOf("}, [resetInFlightOperationState, setCrossTabSyncState]);", clearStart);
    assert.ok(clearStart >= 0 && clearEnd > clearStart);
    const clearBlock = shellSrc.slice(clearStart, clearEnd);
    assert.equal(clearBlock.includes("signOutAbortsRef"), false);

    const authGateSrc = readRepoFile("src/components/control-centre/ControlCentreAuthGate.tsx");
    assert.ok(authGateSrc.includes("performSignInRequest"));
    const exchangeStart = authGateSrc.indexOf("async function exchangeTokenForSession(");
    const sessionCallIdx = authGateSrc.indexOf('"/api/auth/session"', exchangeStart);
    assert.ok(exchangeStart >= 0 && sessionCallIdx > exchangeStart);
    assert.ok(
      authGateSrc
        .slice(exchangeStart, sessionCallIdx)
        .includes("performSignInRequest(")
    );
    const loginStart = authGateSrc.indexOf("async function handleEmailSignIn(");
    const loginCallIdx = authGateSrc.indexOf('"/api/auth/login"', loginStart);
    assert.ok(loginStart >= 0 && loginCallIdx > loginStart);
    assert.ok(
      authGateSrc
        .slice(loginStart, loginCallIdx)
        .includes("performSignInRequest(")
    );
    const barrierSrc = readRepoFile("src/lib/control-centre/session-barrier.ts");
    const signInHelperStart = barrierSrc.indexOf("export async function performSignInRequest(");
    assert.ok(signInHelperStart >= 0);
    assert.ok(barrierSrc.slice(signInHelperStart).includes("runSignInWithSessionBarrier("));
  });

  // Pass 5 Finding 1: Sub-gap partitioning preserves compatible insertion order around shared new IDs
  it("preserves exact insertion order for compatible sub-gaps and flags conflicts in shared sub-gaps", () => {
    const ann = (id: string, title = id) => ({
      id,
      title,
      message: `${title} msg`,
      severity: "info" as const,
      surface: "movies" as const,
      dismissible: true,
      actionLabel: "",
      actionDestination: "",
      minVersionCode: 0,
      maxVersionCode: 0,
      enabled: true,
    });

    const baseAB = makeConfig({ announcements: [ann("A"), ann("B")] });

    // Base [A, B], draft [A, X, B], live [A, Z, X, B] -> [A, Z, X, B], 0 conflicts
    const singleBefore = rebaseConfigDraft(
      baseAB,
      makeConfig({ announcements: [ann("A"), ann("X"), ann("B")] }),
      makeConfig({ announcements: [ann("A"), ann("Z"), ann("X"), ann("B")] })
    );
    assert.deepEqual(singleBefore.conflicts, []);
    assert.deepEqual(
      singleBefore.rebased.announcements.map((a) => a.id),
      ["A", "Z", "X", "B"]
    );

    // Base [A, B], draft [A, X, W, Y, B], live [A, Z, X, Y, Q, B] -> [A, Z, X, W, Y, Q, B], 0 conflicts
    const interleaved = rebaseConfigDraft(
      baseAB,
      makeConfig({ announcements: [ann("A"), ann("X"), ann("W"), ann("Y"), ann("B")] }),
      makeConfig({
        announcements: [ann("A"), ann("Z"), ann("X"), ann("Y"), ann("Q"), ann("B")],
      })
    );
    assert.deepEqual(interleaved.conflicts, []);
    assert.deepEqual(
      interleaved.rebased.announcements.map((a) => a.id),
      ["A", "Z", "X", "W", "Y", "Q", "B"]
    );

    // Base [A, B], draft [A, D, X, B], live [A, L, X, B] -> flags .__order__ conflict, keeps all items cleanly
    const sameSubGap = rebaseConfigDraft(
      baseAB,
      makeConfig({ announcements: [ann("A"), ann("D"), ann("X"), ann("B")] }),
      makeConfig({ announcements: [ann("A"), ann("L"), ann("X"), ann("B")] })
    );
    assert.deepEqual(sameSubGap.conflicts, ["announcements.__order__"]);
    assert.deepEqual(
      sameSubGap.rebased.announcements.map((a) => a.id),
      ["A", "D", "L", "X", "B"]
    );
    // Resolving with live keeps both items cleanly while ordering live's items first
    const resolvedSameSubGap = applyRebaseChoiceAtPath(
      sameSubGap.rebased,
      makeConfig({ announcements: [ann("A"), ann("L"), ann("X"), ann("B")] }),
      "announcements.__order__",
      baseAB
    );
    assert.deepEqual(
      resolvedSameSubGap.announcements.map((a) => a.id),
      ["A", "L", "X", "D", "B"]
    );
  });

  // Pass 5 Finding 2: Cross-tab session-auth barrier via Web Locks and atomic IndexedDB lease fallback
  it("coordinates sign-out and sign-in across tabs using navigator.locks and atomic lease fallback", async () => {
    // 1. Mock Web Locks API shared across two tabs
    let lockQueue: Promise<void> = Promise.resolve();
    const lockRequests: Array<{ name: string; mode: string }> = [];
    const sharedLocks: SessionAuthLockManager = {
      async request<T>(
        name: string,
        options: { mode: "exclusive" },
        callback: () => Promise<T> | T
      ): Promise<T> {
        lockRequests.push({ name, mode: options.mode });
        const prev = lockQueue;
        let release!: () => void;
        lockQueue = new Promise<void>((resolve) => {
          release = resolve;
        });
        await prev;
        try {
          return await callback();
        } finally {
          release();
        }
      },
    };

    const webLockEvents: string[] = [];
    let releaseTabASignOut!: () => void;
    let markTabASignOutStarted!: () => void;
    const tabASignOutStarted = new Promise<void>((resolve) => {
      markTabASignOutStarted = resolve;
    });

    const tabASignOut = performSignOutRequest("/api/auth/session?revoke=1", {
      locks: sharedLocks,
      timeoutMs: 5_000,
      fetchImpl: () =>
        new Promise<Response>((resolve) => {
          webLockEvents.push("tab-a-delete-started");
          markTabASignOutStarted();
          releaseTabASignOut = () => {
            webLockEvents.push("tab-a-delete-settled");
            resolve(new Response("{}", { status: 200 }));
          };
        }),
    });
    await tabASignOutStarted;

    // Tab B starts sign-in while Tab A's delayed sign-out DELETE still holds the Web Lock
    const tabBSignIn = runSignInWithSessionBarrier(
      async () => {
        webLockEvents.push("tab-b-signin-post-sent");
        return new Response("{}", { status: 200 });
      },
      { locks: sharedLocks }
    );

    await new Promise<void>((resolve) => setTimeout(resolve, 25));
    assert.deepEqual(webLockEvents, ["tab-a-delete-started"]);

    releaseTabASignOut();
    await Promise.all([tabASignOut.promise, tabBSignIn]);
    assert.deepEqual(webLockEvents, [
      "tab-a-delete-started",
      "tab-a-delete-settled",
      "tab-b-signin-post-sent",
    ]);
    assert.deepEqual(lockRequests, [
      { name: SESSION_AUTH_LOCK_NAME, mode: "exclusive" },
      { name: SESSION_AUTH_LOCK_NAME, mode: "exclusive" },
    ]);

    // Also verify when an EXTERNAL tab already holds the Web Lock before Tab B invokes sign-in
    let releaseExternalLock!: () => void;
    const externalEvents: string[] = [];
    const externalHold = sharedLocks.request(
      SESSION_AUTH_LOCK_NAME,
      { mode: "exclusive" },
      () =>
        new Promise<void>((resolve) => {
          externalEvents.push("external-tab-a-holding-lock");
          releaseExternalLock = () => {
            externalEvents.push("external-tab-a-released");
            resolve();
          };
        })
    );
    const tabBExternalSignIn = runSignInWithSessionBarrier(
      async () => {
        externalEvents.push("tab-b-signin-after-external");
      },
      { locks: sharedLocks }
    );
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
    assert.deepEqual(externalEvents, ["external-tab-a-holding-lock"]);
    releaseExternalLock();
    await Promise.all([externalHold, tabBExternalSignIn]);
    assert.deepEqual(externalEvents, [
      "external-tab-a-holding-lock",
      "external-tab-a-released",
      "tab-b-signin-after-external",
    ]);

    // 2. Atomic lease store fallback (IndexedDB readwrite contract) when navigator.locks is unavailable
    const leaseRecords = new Map<string, SessionAuthLeaseRecord>();
    let txQueue: Promise<void> = Promise.resolve();
    const runSerializedTx = <T,>(op: () => Promise<T> | T): Promise<T> => {
      const prev = txQueue;
      let done!: () => void;
      txQueue = new Promise<void>((resolve) => {
        done = resolve;
      });
      return prev.then(async () => {
        try {
          return await op();
        } finally {
          done();
        }
      });
    };
    const fakeLeaseStore: SessionAuthLeaseStore = {
      tryAcquire: (key, owner, expiresAt, now) =>
        runSerializedTx(async () => {
          await Promise.resolve();
          const existing = leaseRecords.get(key) ?? null;
          if (!existing || existing.expiresAt <= now) {
            leaseRecords.set(key, { owner, expiresAt });
            return true;
          }
          return false;
        }),
      renew: (key, owner, expiresAt) =>
        runSerializedTx(async () => {
          await Promise.resolve();
          const existing = leaseRecords.get(key) ?? null;
          if (existing && existing.owner === owner) {
            leaseRecords.set(key, { owner, expiresAt });
            return true;
          }
          return false;
        }),
      release: (key, owner) =>
        runSerializedTx(async () => {
          await Promise.resolve();
          const existing = leaseRecords.get(key) ?? null;
          if (existing && existing.owner === owner) {
            leaseRecords.delete(key);
          }
        }),
    };

    // Simulate Tab A already holding a valid unexpired lease
    const fakeNow = 1_000;
    leaseRecords.set(SESSION_AUTH_LOCK_KEY, {
      owner: "tab-a-owner",
      expiresAt: fakeNow + 10_000,
    });

    const leaseEvents: string[] = [];
    const tabBLeaseSignIn = runSignInWithSessionBarrier(
      async () => {
        leaseEvents.push("tab-b-lease-signin-sent");
        // Verify Tab B acquired the lease while executing
        const held = leaseRecords.get(SESSION_AUTH_LOCK_KEY) ?? null;
        assert.ok(held && held.owner && held.owner !== "tab-a-owner");
      },
      {
        locks: null,
        leaseStore: fakeLeaseStore,
        pollIntervalMs: 10,
        lockTtlMs: 25_000,
        maxWaitMs: 5_000,
        now: () => fakeNow,
      }
    );

    await new Promise<void>((resolve) => setTimeout(resolve, 35));
    assert.deepEqual(leaseEvents, []);

    // Tab A finishes and releases its lease -> Tab B proceeds and cleans up in finally
    leaseRecords.delete(SESSION_AUTH_LOCK_KEY);
    await tabBLeaseSignIn;
    assert.deepEqual(leaseEvents, ["tab-b-lease-signin-sent"]);
    assert.equal(leaseRecords.get(SESSION_AUTH_LOCK_KEY), undefined);

    // Expired lease from a crashed tab is taken over cleanly and cleaned up on failure
    leaseRecords.set(SESSION_AUTH_LOCK_KEY, {
      owner: "crashed-tab",
      expiresAt: fakeNow - 1,
    });
    await assert.rejects(() =>
      runSignInWithSessionBarrier(
        async () => {
          throw new Error("sign-in HTTP 500");
        },
        {
          locks: null,
          leaseStore: fakeLeaseStore,
          pollIntervalMs: 10,
          lockTtlMs: 25_000,
          maxWaitMs: 5_000,
          now: () => fakeNow,
        }
      )
    );
    assert.equal(leaseRecords.get(SESSION_AUTH_LOCK_KEY), undefined);

    // Verify performSignOutRequest acquires & releases atomic lease across async DELETE
    let leaseSeenDuringDelete: SessionAuthLeaseRecord | null = null;
    const leaseSignOut = performSignOutRequest("/api/auth/session", {
      locks: null,
      leaseStore: fakeLeaseStore,
      timeoutMs: 200,
      pollIntervalMs: 10,
      now: () => fakeNow,
      fetchImpl: async () => {
        leaseSeenDuringDelete = leaseRecords.get(SESSION_AUTH_LOCK_KEY) ?? null;
        return new Response("{}", { status: 200 });
      },
    });
    await leaseSignOut.promise;
    assert.ok(leaseSeenDuringDelete !== null);
    assert.ok(
      ((leaseSeenDuringDelete as SessionAuthLeaseRecord).expiresAt ?? 0) >= fakeNow + 200
    );
    assert.equal(leaseRecords.get(SESSION_AUTH_LOCK_KEY), undefined);
  });

  // Pass 6 Finding 1: Sign-in and sign-out must never deadlock the in-tab queue
  it("runs queued sign-in and sign-out in FIFO order without deadlocking in either order", async () => {
    const withTimeout = async <T,>(promise: Promise<T>, label: string): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        return await Promise.race([
          promise,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`Timed out (possible deadlock): ${label}`)), 1_000);
          }),
        ]);
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    };

    const makeFifoLocks = (): SessionAuthLockManager => {
      let q: Promise<void> = Promise.resolve();
      return {
        async request<T>(
          _name: string,
          _options: { mode: "exclusive" },
          callback: () => Promise<T> | T
        ): Promise<T> {
          const prev = q;
          let unlock!: () => void;
          q = new Promise<void>((resolve) => {
            unlock = resolve;
          });
          await prev;
          try {
            return await callback();
          } finally {
            unlock();
          }
        },
      };
    };
    const fifoLocks = makeFifoLocks();

    // Order 1: sign-in queued FIRST, then performSignOutRequest called before sign-in runs
    const order1Events: string[] = [];
    let releaseBlocker1!: () => void;
    let markBlocker1Started!: () => void;
    const blocker1Started = new Promise<void>((resolve) => {
      markBlocker1Started = resolve;
    });
    const blocker1 = withSessionAuthLock(
      () =>
        new Promise<void>((resolve) => {
          order1Events.push("blocker-1-start");
          markBlocker1Started();
          releaseBlocker1 = () => {
            order1Events.push("blocker-1-end");
            resolve();
          };
        }),
      { locks: fifoLocks }
    );
    await blocker1Started;

    const signInFirst = runSignInWithSessionBarrier(
      async () => {
        order1Events.push("sign-in-1");
      },
      { locks: fifoLocks }
    );
    const signOutSecond = performSignOutRequest("/api/auth/session", {
      locks: fifoLocks,
      timeoutMs: 2_000,
      fetchImpl: async () => {
        order1Events.push("sign-out-2");
        return new Response("{}", { status: 200 });
      },
    });

    releaseBlocker1();
    await withTimeout(
      Promise.all([blocker1, signInFirst, signOutSecond.promise]),
      "sign-in queued before performSignOutRequest"
    );
    assert.deepEqual(order1Events, [
      "blocker-1-start",
      "blocker-1-end",
      "sign-in-1",
      "sign-out-2",
    ]);
    await waitForPendingSignOut();
    assert.equal(hasPendingSignOut(), false);

    // Order 2: performSignOutRequest queued FIRST, then sign-in called before sign-out runs
    const order2Events: string[] = [];
    let releaseBlocker2!: () => void;
    let markBlocker2Started!: () => void;
    const blocker2Started = new Promise<void>((resolve) => {
      markBlocker2Started = resolve;
    });
    const blocker2 = withSessionAuthLock(
      () =>
        new Promise<void>((resolve) => {
          order2Events.push("blocker-2-start");
          markBlocker2Started();
          releaseBlocker2 = () => {
            order2Events.push("blocker-2-end");
            resolve();
          };
        }),
      { locks: fifoLocks }
    );
    await blocker2Started;

    const signOutFirst = performSignOutRequest("/api/auth/session?revoke=1", {
      locks: fifoLocks,
      timeoutMs: 2_000,
      fetchImpl: async () => {
        order2Events.push("sign-out-1");
        return new Response("{}", { status: 200 });
      },
    });
    const signInSecond = runSignInWithSessionBarrier(
      async () => {
        order2Events.push("sign-in-2");
      },
      { locks: fifoLocks }
    );

    releaseBlocker2();
    await withTimeout(
      Promise.all([blocker2, signOutFirst.promise, signInSecond]),
      "performSignOutRequest queued before sign-in"
    );
    assert.deepEqual(order2Events, [
      "blocker-2-start",
      "blocker-2-end",
      "sign-out-1",
      "sign-in-2",
    ]);
    assert.equal(hasPendingSignOut(), false);

    // External tracked sign-out started prior to sign-in is still awaited before sign-in runs
    const extEvents: string[] = [];
    let releaseExt!: () => void;
    const extSignOut = new Promise<void>((resolve) => {
      releaseExt = resolve;
    });
    void trackPendingSignOut(extSignOut);
    const signInAfterExt = runSignInWithSessionBarrier(
      async () => {
        extEvents.push("sign-in-after-ext");
      },
      { locks: fifoLocks }
    );
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(extEvents.length, 0);
    extEvents.push("ext-sign-out-settled");
    releaseExt();
    await withTimeout(signInAfterExt, "sign-in after external tracked sign-out");
    assert.deepEqual(extEvents, ["ext-sign-out-settled", "sign-in-after-ext"]);
    assert.equal(hasPendingSignOut(), false);
  });

  // Pass 6 Finding 2: Atomic IndexedDB fallback enforces strict mutual exclusion across tabs
  it("enforces strict mutual exclusion across concurrent tabs with the atomic lease fallback", async () => {
    // Load independent module instances to simulate distinct browser tabs (separate inTabLockQueue)
    const loadBarrierTab = (tag: string) =>
      import(
        new URL(`../control-centre/session-barrier.ts?${tag}`, import.meta.url).href
      ) as Promise<typeof import("../control-centre/session-barrier.ts")>;
    const [tabAMod, tabBMod, tabCMod] = await Promise.all([
      loadBarrierTab("pass6-mutex=tab-a"),
      loadBarrierTab("pass6-mutex=tab-b"),
      loadBarrierTab("pass6-mutex=tab-c"),
    ]);

    const records = new Map<string, SessionAuthLeaseRecord>();
    let txChain: Promise<void> = Promise.resolve();
    const runTx = <T,>(op: () => Promise<T> | T): Promise<T> => {
      const prev = txChain;
      let finish!: () => void;
      txChain = new Promise<void>((resolve) => {
        finish = resolve;
      });
      return prev.then(async () => {
        try {
          return await op();
        } finally {
          finish();
        }
      });
    };

    const sharedStore: SessionAuthLeaseStore = {
      tryAcquire: (key, owner, expiresAt, now) =>
        runTx(async () => {
          // Interleave microtasks inside the exclusive transaction to ensure contenders
          // cannot both observe an empty lease and overwrite each other.
          const existing = records.get(key) ?? null;
          await Promise.resolve();
          await Promise.resolve();
          if (!existing || existing.expiresAt <= now) {
            records.set(key, { owner, expiresAt });
            return true;
          }
          return false;
        }),
      renew: (key, owner, expiresAt) =>
        runTx(async () => {
          const existing = records.get(key) ?? null;
          await Promise.resolve();
          if (existing && existing.owner === owner) {
            records.set(key, { owner, expiresAt });
            return true;
          }
          return false;
        }),
      release: (key, owner) =>
        runTx(async () => {
          const existing = records.get(key) ?? null;
          await Promise.resolve();
          if (existing && existing.owner === owner) {
            records.delete(key);
          }
        }),
    };

    let activeInCriticalSection = 0;
    let maxConcurrency = 0;
    const completed: string[] = [];

    const runTab = (
      mod: typeof tabAMod,
      label: string
    ) =>
      mod.runSignInWithSessionBarrier(
        async () => {
          activeInCriticalSection += 1;
          maxConcurrency = Math.max(maxConcurrency, activeInCriticalSection);
          await new Promise<void>((resolve) => setTimeout(resolve, 30));
          completed.push(label);
          activeInCriticalSection -= 1;
        },
        {
          locks: null,
          leaseStore: sharedStore,
          lockTtlMs: 5_000,
          pollIntervalMs: 5,
          maxWaitMs: 5_000,
        }
      );

    await Promise.all([
      runTab(tabAMod, "tab-a"),
      runTab(tabBMod, "tab-b"),
      runTab(tabCMod, "tab-c"),
    ]);

    assert.equal(maxConcurrency, 1);
    assert.equal(completed.length, 3);
    assert.equal(records.get(SESSION_AUTH_LOCK_KEY), undefined);

    // Confirm release never deletes another owner's lease
    records.set(SESSION_AUTH_LOCK_KEY, { owner: "owner-new", expiresAt: Date.now() + 10_000 });
    await sharedStore.release(SESSION_AUTH_LOCK_KEY, "owner-stale");
    assert.equal(records.get(SESSION_AUTH_LOCK_KEY)?.owner, "owner-new");

    // Confirm IndexedDB readwrite store (not localStorage) is used for the lock fallback
    const barrierSrc = readRepoFile("src/lib/control-centre/session-barrier.ts");
    const idbStoreStart = barrierSrc.indexOf("function getDefaultIndexedDbLeaseStore()");
    const idbStoreEnd = barrierSrc.indexOf("function resolveLeaseStore(", idbStoreStart);
    assert.ok(idbStoreStart >= 0 && idbStoreEnd > idbStoreStart);
    const idbStoreSlice = barrierSrc.slice(idbStoreStart, idbStoreEnd);
    assert.equal(idbStoreSlice.includes("localStorage"), false);
    assert.ok(idbStoreSlice.includes("SESSION_AUTH_FENCE_KEY"));
    assert.ok(barrierSrc.includes(SESSION_AUTH_LOCK_DB_NAME));
    assert.ok(barrierSrc.includes(`"${SESSION_AUTH_LOCK_STORE_NAME}"`));
    assert.ok(barrierSrc.includes('"readwrite"'));
  });

  // Pass 6 Finding 3: Heartbeat lease renewal protects slow sign-in and auth gate bounds fetches
  it("renews the fallback lease for slow sign-in and bounds both auth gate sign-in fetches", async () => {
    const loadBarrierTab = (tag: string) =>
      import(
        new URL(`../control-centre/session-barrier.ts?${tag}`, import.meta.url).href
      ) as Promise<typeof import("../control-centre/session-barrier.ts")>;
    const [tabAMod, tabBMod] = await Promise.all([
      loadBarrierTab("pass6-renew=tab-a"),
      loadBarrierTab("pass6-renew=tab-b"),
    ]);

    const records = new Map<string, SessionAuthLeaseRecord>();
    let txChain: Promise<void> = Promise.resolve();
    let renewCount = 0;
    let initialExpiresAt = 0;
    let maxExpiresAt = 0;
    const runTx = <T,>(op: () => Promise<T> | T): Promise<T> => {
      const prev = txChain;
      let finish!: () => void;
      txChain = new Promise<void>((resolve) => {
        finish = resolve;
      });
      return prev.then(async () => {
        try {
          return await op();
        } finally {
          finish();
        }
      });
    };

    const sharedStore: SessionAuthLeaseStore = {
      tryAcquire: (key, owner, expiresAt, now) =>
        runTx(async () => {
          const existing = records.get(key) ?? null;
          if (!existing || existing.expiresAt <= now) {
            records.set(key, { owner, expiresAt });
            if (initialExpiresAt === 0) initialExpiresAt = expiresAt;
            maxExpiresAt = Math.max(maxExpiresAt, expiresAt);
            return true;
          }
          return false;
        }),
      renew: (key, owner, expiresAt) =>
        runTx(async () => {
          const existing = records.get(key) ?? null;
          if (existing && existing.owner === owner) {
            renewCount += 1;
            records.set(key, { owner, expiresAt });
            maxExpiresAt = Math.max(maxExpiresAt, expiresAt);
            return true;
          }
          return false;
        }),
      release: (key, owner) =>
        runTx(async () => {
          const existing = records.get(key) ?? null;
          if (existing && existing.owner === owner) {
            records.delete(key);
          }
        }),
    };

    const events: string[] = [];
    const slowTtlMs = 240;
    let releaseSlowSignIn!: () => void;
    let markSlowStarted!: () => void;
    const slowStarted = new Promise<void>((resolve) => {
      markSlowStarted = resolve;
    });

    const tabASlowSignIn = tabAMod.runSignInWithSessionBarrier(
      async () => {
        events.push("tab-a-signin-start");
        markSlowStarted();
        await new Promise<void>((resolve) => {
          releaseSlowSignIn = resolve;
        });
        events.push("tab-a-signin-end");
      },
      {
        locks: null,
        leaseStore: sharedStore,
        lockTtlMs: slowTtlMs,
        pollIntervalMs: 10,
        maxWaitMs: 5_000,
      }
    );

    await slowStarted;

    // Wait well past the initial 240ms TTL while Tab A is still executing.
    await new Promise<void>((resolve) => setTimeout(resolve, 360));
    assert.ok(renewCount >= 2, `Expected at least 2 lease renewals, got ${renewCount}`);
    assert.ok(maxExpiresAt > initialExpiresAt, "Lease expiresAt must be extended by renewal");

    // Start Tab B AFTER Tab A's initial TTL has elapsed; Tab B must stay blocked until Tab A finishes.
    const tabBSignOut = tabBMod.performSignOutRequest("/api/auth/session", {
      locks: null,
      leaseStore: sharedStore,
      timeoutMs: 2_000,
      lockTtlMs: slowTtlMs,
      pollIntervalMs: 15,
      maxWaitMs: 5_000,
      fetchImpl: async () => {
        events.push("tab-b-signout-start");
        return new Response("{}", { status: 200 });
      },
    });

    await new Promise<void>((resolve) => setTimeout(resolve, 120));
    assert.deepEqual(events, ["tab-a-signin-start"]);

    releaseSlowSignIn();
    await Promise.all([tabASlowSignIn, tabBSignOut.promise]);
    assert.deepEqual(events, [
      "tab-a-signin-start",
      "tab-a-signin-end",
      "tab-b-signout-start",
    ]);
    assert.equal(records.get(SESSION_AUTH_LOCK_KEY), undefined);

    const renewCountAfterSettlement = renewCount;
    await new Promise<void>((resolve) => setTimeout(resolve, 160));
    assert.equal(
      renewCount,
      renewCountAfterSettlement,
      "Renewal timer must be stopped in finally"
    );

    // Verify ControlCentreAuthGate bounds both sign-in POST fetches with SIGN_IN_REQUEST_TIMEOUT_MS
    // (35s gives headroom above POST /api/auth/login's two sequential 15s upstream timeouts).
    assert.equal(SIGN_IN_REQUEST_TIMEOUT_MS, 35_000);
    const authGateSrc = readRepoFile("src/components/control-centre/ControlCentreAuthGate.tsx");
    assert.ok(authGateSrc.includes("SIGN_IN_REQUEST_TIMEOUT_MS"));

    const exchangeStart = authGateSrc.indexOf("async function exchangeTokenForSession(");
    const loginStart = authGateSrc.indexOf("async function handleEmailSignIn(");
    const googleStart = authGateSrc.indexOf("async function handleGoogleSignIn(");
    assert.ok(exchangeStart >= 0 && loginStart > exchangeStart && googleStart > loginStart);

    const exchangeSlice = authGateSrc.slice(exchangeStart, loginStart);
    assert.ok(exchangeSlice.includes("performSignInRequest("));
    assert.ok(exchangeSlice.includes('"/api/auth/session"'));
    assert.ok(exchangeSlice.includes("timeoutMs: SIGN_IN_REQUEST_TIMEOUT_MS"));

    const loginSlice = authGateSrc.slice(loginStart, googleStart);
    assert.ok(loginSlice.includes("performSignInRequest("));
    assert.ok(loginSlice.includes('"/api/auth/login"'));
    assert.ok(loginSlice.includes("timeoutMs: SIGN_IN_REQUEST_TIMEOUT_MS"));

    const barrierSrc = readRepoFile("src/lib/control-centre/session-barrier.ts");
    const signInStart = barrierSrc.indexOf("export async function performSignInRequest(");
    const signInEnd = barrierSrc.indexOf("export async function executeHeroSlideImageUpload(", signInStart);
    assert.ok(signInStart >= 0 && signInEnd > signInStart);
    const signInSlice = barrierSrc.slice(signInStart, signInEnd);
    assert.ok(signInSlice.includes("new AbortController()"));
    assert.ok(signInSlice.includes("SIGN_IN_REQUEST_TIMEOUT_MS"));
    assert.ok(signInSlice.includes("linkAbortSignals([controller.signal, leaseSignal])"));
    assert.ok(signInSlice.includes("readJsonWithAbortSignal("));
    assert.ok(signInSlice.includes("clearTimeout(timeoutId)"));
    assert.ok(signInSlice.includes("runSignInWithSessionBarrier("));
  });

  // Pass 7 Finding 1: Admin proxy routes must never clear the shared session cookie on upstream 401
  it("keeps admin proxy routes from emitting Set-Cookie on upstream 401", () => {
    const adminRouteFiles = [
      "src/app/api/admin/[...path]/route.ts",
      "src/app/api/admin/hero-assets/route.ts",
    ];
    for (const relPath of adminRouteFiles) {
      const src = readRepoFile(relPath);
      assert.equal(
        src.includes("buildClearSessionCookieHeader"),
        false,
        `${relPath} must not reference buildClearSessionCookieHeader`
      );
      assert.equal(
        src.includes("Set-Cookie"),
        false,
        `${relPath} must not emit Set-Cookie headers`
      );
    }

    // Confirm explicit DELETE /api/auth/session still clears the session cookie
    const sessionRouteSrc = readRepoFile("src/app/api/auth/session/route.ts");
    const deleteStart = sessionRouteSrc.indexOf("export async function DELETE(");
    assert.ok(deleteStart >= 0);
    assert.ok(sessionRouteSrc.slice(deleteStart).includes("buildClearSessionCookieHeader"));
  });

  // Pass 7 Finding 2: Fallback lease fails closed on renewal failure or clock jump past leaseExpiresAt
  it("aborts leaseSignal and fails closed when fallback lease is lost or expires", async () => {
    const makeStore = (overrides?: Partial<SessionAuthLeaseStore>): {
      store: SessionAuthLeaseStore;
      records: Map<string, SessionAuthLeaseRecord>;
      getRenewCalls: () => number;
    } => {
      const records = new Map<string, SessionAuthLeaseRecord>();
      let renewCalls = 0;
      const store: SessionAuthLeaseStore = {
        tryAcquire: async (key, owner, expiresAt, now) => {
          const existing = records.get(key) ?? null;
          if (!existing || existing.expiresAt <= now) {
            records.set(key, { owner, expiresAt });
            return true;
          }
          return false;
        },
        renew: async (key, owner, expiresAt) => {
          renewCalls += 1;
          const existing = records.get(key) ?? null;
          if (existing && existing.owner === owner) {
            records.set(key, { owner, expiresAt });
            return true;
          }
          return false;
        },
        release: async (key, owner) => {
          const existing = records.get(key) ?? null;
          if (existing && existing.owner === owner) {
            records.delete(key);
          }
        },
        ...overrides,
      };
      return { store, records, getRenewCalls: () => renewCalls };
    };

    // Case 1: renew() returns false -> aborts leaseSignal and rejects immediately
    let lostSignal: AbortSignal | undefined;
    const lostCase = makeStore({ renew: async () => false });
    await assert.rejects(
      () =>
        withSessionAuthLock(
          async (leaseSignal) => {
            lostSignal = leaseSignal;
            await new Promise<void>((_resolve, reject) => {
              leaseSignal.addEventListener("abort", () => reject(leaseSignal.reason), {
                once: true,
              });
            });
            return "should-not-return";
          },
          {
            locks: null,
            leaseStore: lostCase.store,
            lockTtlMs: 240,
            pollIntervalMs: 10,
            maxWaitMs: 2_000,
          }
        ),
      (err: unknown) => err instanceof DOMException && err.name === "AbortError"
    );
    assert.equal(lostSignal?.aborted, true);
    assert.equal(lostCase.records.get(SESSION_AUTH_LOCK_KEY), undefined);

    // Case 2: renew() rejects/throws -> aborts leaseSignal and fails closed
    let throwSignal: AbortSignal | undefined;
    const throwCase = makeStore({
      renew: async () => {
        throw new Error("IDB transaction aborted");
      },
    });
    await assert.rejects(
      () =>
        withSessionAuthLock(
          async (leaseSignal) => {
            throwSignal = leaseSignal;
            await new Promise<void>((_resolve, reject) => {
              leaseSignal.addEventListener("abort", () => reject(leaseSignal.reason), {
                once: true,
              });
            });
            return "should-not-return";
          },
          {
            locks: null,
            leaseStore: throwCase.store,
            lockTtlMs: 240,
            pollIntervalMs: 10,
            maxWaitMs: 2_000,
          }
        ),
      (err: unknown) => err instanceof DOMException && err.name === "AbortError"
    );
    assert.equal(throwSignal?.aborted, true);
    assert.equal(throwCase.records.get(SESSION_AUTH_LOCK_KEY), undefined);

    // Case 3: Clock jumps past leaseExpiresAt before callback finishes -> post-settlement check fails closed
    let clockPost = 10_000;
    let postSignal: AbortSignal | undefined;
    const postCase = makeStore();
    await assert.rejects(
      () =>
        runSignInWithSessionBarrier(
          async (leaseSignal) => {
            postSignal = leaseSignal;
            clockPost += 30_000; // jump past 25_000ms TTL while suspended
            return "unguarded-result";
          },
          {
            locks: null,
            leaseStore: postCase.store,
            lockTtlMs: 25_000,
            pollIntervalMs: 10,
            maxWaitMs: 2_000,
            now: () => clockPost,
          }
        ),
      (err: unknown) => err instanceof DOMException && err.name === "AbortError"
    );
    assert.equal(postSignal?.aborted, true);
    assert.equal(postCase.records.get(SESSION_AUTH_LOCK_KEY), undefined);

    // Case 4: Clock jumps past leaseExpiresAt before heartbeat timer wakes -> never calls renew, aborts immediately
    let clockWake = 10_000;
    let wakeSignal: AbortSignal | undefined;
    const wakeCase = makeStore();
    await assert.rejects(
      () =>
        withSessionAuthLock(
          async (leaseSignal) => {
            wakeSignal = leaseSignal;
            clockWake += 1_000; // jump past 240ms TTL
            await new Promise<void>((resolve) => setTimeout(resolve, 400));
            return "should-not-resolve";
          },
          {
            locks: null,
            leaseStore: wakeCase.store,
            lockTtlMs: 240,
            pollIntervalMs: 10,
            maxWaitMs: 2_000,
            now: () => clockWake,
          }
        ),
      (err: unknown) => err instanceof DOMException && err.name === "AbortError"
    );
    assert.equal(wakeSignal?.aborted, true);
    assert.equal(wakeCase.getRenewCalls(), 0);

    // Case 5: Default TTL exceeds client timeout (20s) + buffer (>= 25_000ms)
    const defaultNow = 50_000;
    const ttlCase = makeStore();
    let seenExpiresAt = 0;
    const ttlSignOut = performSignOutRequest("/api/auth/session", {
      locks: null,
      leaseStore: ttlCase.store,
      now: () => defaultNow,
      fetchImpl: async () => {
        seenExpiresAt = ttlCase.records.get(SESSION_AUTH_LOCK_KEY)?.expiresAt ?? 0;
        return new Response("{}", { status: 200 });
      },
    });
    await ttlSignOut.promise;
    assert.ok(seenExpiresAt - defaultNow >= 25_000);

    // Case 6: Clock jumps past leaseExpiresAt between tryAcquire and callback -> callback is skipped
    let clockPre = 1_000;
    let callbackRan = false;
    const preCase = makeStore({
      tryAcquire: async (key, owner, expiresAt) => {
        preCase.records.set(key, { owner, expiresAt });
        clockPre += 30_000;
        return true;
      },
    });
    await assert.rejects(
      () =>
        withSessionAuthLock(
          async () => {
            callbackRan = true;
            return "nope";
          },
          {
            locks: null,
            leaseStore: preCase.store,
            lockTtlMs: 25_000,
            pollIntervalMs: 10,
            maxWaitMs: 2_000,
            now: () => clockPre,
          }
        ),
      (err: unknown) => err instanceof DOMException && err.name === "AbortError"
    );
    assert.equal(callbackRan, false);
    assert.equal(preCase.records.get(SESSION_AUTH_LOCK_KEY), undefined);
  });

  // Pass 7 Finding 3: Blocked or timed-out IndexedDB open settles cleanly and closes late connections
  it("settles blocked or timed-out IndexedDB open to null and closes late connections", async () => {
    assert.equal(IDB_OPEN_TIMEOUT_MS, 3_000);

    const createFakeFactory = () => {
      let req!: {
        result: {
          onversionchange: ((ev: unknown) => void) | null;
          onclose: ((ev: unknown) => void) | null;
          close: () => void;
          objectStoreNames: { contains: () => boolean };
          createObjectStore: () => void;
        };
        onupgradeneeded: (() => void) | null;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
        onblocked: (() => void) | null;
      };
      let closedCount = 0;
      const fakeDb = {
        onversionchange: null as ((ev: unknown) => void) | null,
        onclose: null as ((ev: unknown) => void) | null,
        close: () => {
          closedCount += 1;
        },
        objectStoreNames: { contains: () => true },
        createObjectStore: () => {},
      };
      const factory = {
        open: () => {
          req = {
            result: fakeDb,
            onupgradeneeded: null,
            onsuccess: null,
            onerror: null,
            onblocked: null,
          };
          return req as unknown as IDBOpenDBRequest;
        },
      } as unknown as IDBFactory;
      return {
        factory,
        getReq: () => req,
        getDb: () => fakeDb,
        getClosedCount: () => closedCount,
      };
    };

    // 1. onblocked settles immediately to null and closes a late-opening connection
    const blocked = createFakeFactory();
    const blockedPromise = openSessionAuthLeaseDb({
      factory: blocked.factory,
      timeoutMs: 5_000,
    });
    assert.equal(typeof blocked.getReq().onblocked, "function");
    blocked.getReq().onblocked?.();
    assert.equal(await blockedPromise, null);
    blocked.getReq().onsuccess?.();
    assert.equal(typeof blocked.getDb().onversionchange, "function");
    assert.equal(blocked.getClosedCount(), 1);

    // 2. Hung open times out within timeoutMs, resolves to null, and closes late connection
    const hung = createFakeFactory();
    const start = Date.now();
    const hungResult = await openSessionAuthLeaseDb({
      factory: hung.factory,
      timeoutMs: 40,
    });
    const elapsed = Date.now() - start;
    assert.equal(hungResult, null);
    assert.ok(elapsed < 1_000, `Expected bounded timeout, waited ${elapsed}ms`);
    hung.getReq().onsuccess?.();
    assert.equal(typeof hung.getDb().onversionchange, "function");
    assert.equal(hung.getClosedCount(), 1);

    // 3. Successful open registers onversionchange that closes the connection
    const ok = createFakeFactory();
    const okPromise = openSessionAuthLeaseDb({
      factory: ok.factory,
      timeoutMs: 5_000,
    });
    ok.getReq().onsuccess?.();
    const db = await okPromise;
    assert.ok(db !== null);
    assert.equal(typeof ok.getDb().onversionchange, "function");
    assert.equal(ok.getClosedCount(), 0);
    ok.getDb().onversionchange?.({});
    assert.equal(ok.getClosedCount(), 1);
  });

  // Pass 7 Finding 4: Sign-in timeouts and leaseSignal stay armed across response body parsing
  it("keeps timeout and leaseSignal armed through response JSON parsing in ControlCentreAuthGate", async () => {
    // Valid JSON parses normally
    const okRes = new Response(JSON.stringify({ ok: true }), { status: 200 });
    const okController = new AbortController();
    assert.deepEqual(await readJsonWithAbortSignal(okRes, okController.signal), { ok: true });

    // Non-JSON body returns {} when not aborted
    const badRes = new Response("not-json", { status: 200 });
    assert.deepEqual(await readJsonWithAbortSignal(badRes, okController.signal), {});

    // Stalled body rejects with TimeoutError once timeout controller fires
    const stalledStream = new ReadableStream<Uint8Array>({
      start() {
        // Intentionally never enqueue or close to simulate headers-received / body-stalled
      },
    });
    const stalledRes = new Response(stalledStream, { status: 200 });
    const timeoutController = new AbortController();
    const leaseController = new AbortController();
    const { signal: linkedTimeoutSignal, cleanup: cleanupTimeout } = linkAbortSignals([
      timeoutController.signal,
      leaseController.signal,
    ]);
    const timer = setTimeout(() => {
      timeoutController.abort(
        new DOMException("Sign-in request timed out. Please try again.", "TimeoutError")
      );
    }, 30);
    try {
      await assert.rejects(
        () => readJsonWithAbortSignal(stalledRes, linkedTimeoutSignal),
        (err: unknown) => err instanceof DOMException && err.name === "TimeoutError"
      );
    } finally {
      cleanupTimeout();
      clearTimeout(timer);
    }

    // Linked leaseSignal aborting mid-body rejects with AbortError
    const stalledRes2 = new Response(
      new ReadableStream<Uint8Array>({ start() {} }),
      { status: 200 }
    );
    const timeoutController2 = new AbortController();
    const leaseController2 = new AbortController();
    const { signal: linkedLeaseSignal, cleanup: cleanupLease } = linkAbortSignals([
      timeoutController2.signal,
      leaseController2.signal,
    ]);
    const leaseAbortTimer = setTimeout(() => {
      leaseController2.abort(new DOMException("Session auth lock lease lost.", "AbortError"));
    }, 25);
    try {
      await assert.rejects(
        () => readJsonWithAbortSignal(stalledRes2, linkedLeaseSignal),
        (err: unknown) => err instanceof DOMException && err.name === "AbortError"
      );
    } finally {
      cleanupLease();
      clearTimeout(leaseAbortTimer);
    }

    // Verify ControlCentreAuthGate clears timeout ONLY in finally AFTER readJsonWithAbortSignal on both paths
    const authGateSrc = readRepoFile("src/components/control-centre/ControlCentreAuthGate.tsx");
    assert.ok(authGateSrc.includes("formatSignInError("));

    const exchangeStart = authGateSrc.indexOf("async function exchangeTokenForSession(");
    const loginStart = authGateSrc.indexOf("async function handleEmailSignIn(");
    const googleStart = authGateSrc.indexOf("async function handleGoogleSignIn(");
    assert.ok(exchangeStart >= 0 && loginStart > exchangeStart && googleStart > loginStart);

    for (const [label, slice] of [
      ["exchangeTokenForSession", authGateSrc.slice(exchangeStart, loginStart)],
      ["handleEmailSignIn", authGateSrc.slice(loginStart, googleStart)],
    ] as const) {
      assert.ok(
        slice.includes("await performSignInRequest("),
        `${label} must delegate to performSignInRequest`
      );
      assert.ok(
        slice.includes("timeoutMs: SIGN_IN_REQUEST_TIMEOUT_MS"),
        `${label} must pass SIGN_IN_REQUEST_TIMEOUT_MS`
      );
    }

    const barrierSrc = readRepoFile("src/lib/control-centre/session-barrier.ts");
    const signInStart = barrierSrc.indexOf("export async function performSignInRequest(");
    const signInEnd = barrierSrc.indexOf("export async function executeHeroSlideImageUpload(", signInStart);
    assert.ok(signInStart >= 0 && signInEnd > signInStart);
    const signInSlice = barrierSrc.slice(signInStart, signInEnd);
    const fetchIdx = signInSlice.indexOf("await fetchImpl(");
    const notifyIdx = signInSlice.indexOf('notifyCrossTabSessionChanged("signed_in", authFence)');
    const readJsonIdx = signInSlice.indexOf("await readJsonWithAbortSignal(");
    const finallyIdx = signInSlice.indexOf("} finally {");
    const clearIdx = signInSlice.indexOf("clearTimeout(timeoutId)");
    const cleanupIdx = signInSlice.indexOf("cleanup()", finallyIdx);
    assert.ok(fetchIdx >= 0, "performSignInRequest must await fetchImpl");
    assert.ok(notifyIdx > fetchIdx && notifyIdx < readJsonIdx, "performSignInRequest must notify signed_in before body read");
    assert.ok(readJsonIdx > fetchIdx, "performSignInRequest must parse JSON after fetch");
    assert.ok(finallyIdx > readJsonIdx, "performSignInRequest must keep finally after body parsing");
    assert.ok(clearIdx > finallyIdx, "performSignInRequest must clear timeout inside finally");
    assert.ok(cleanupIdx > finallyIdx, "performSignInRequest must cleanup linked signals inside finally");
    assert.ok(
      signInSlice.includes("linkAbortSignals([controller.signal, leaseSignal])"),
      "performSignInRequest must link timeout and leaseSignal"
    );
  });

  // Pass 8 Finding 1: Server-side session fencing & versioned cookies across suspended tabs
  it("fences stale sign-out and sign-in requests and resolves versioned cookies with tombstones", async () => {
    // Unit checks on helpers & cookie-name injection defense
    assert.equal(ADMIN_SIGNOUT_TOMBSTONE_MAX_AGE_SECONDS, 48 * 3600);
    assert.ok(ADMIN_SIGNOUT_TOMBSTONE_MAX_AGE_SECONDS > 24 * 3600);
    assert.equal(parseAuthFenceHeader("1"), 1);
    assert.equal(parseAuthFenceHeader(" 999 "), 999);
    assert.equal(parseAuthFenceHeader("0"), null);
    assert.equal(parseAuthFenceHeader("-5"), null);
    assert.equal(parseAuthFenceHeader("12abc"), null);
    assert.equal(parseAuthFenceHeader(""), null);
    assert.equal(parseAuthFenceHeader(null), null);
    assert.throws(() => buildClearNamedCookieHeader("evil; Path=/", true));
    assert.throws(() => buildClearNamedCookieHeader("laterbox_cc_session_v_0", true));
    assert.throws(() => buildClearNamedCookieHeader("other_cookie", true));

    const bffSrc = readRepoFile("src/lib/control-centre/bff-helpers.ts");
    assert.equal(bffSrc.includes("allocateFallbackAuthVersion"), false);
    assert.equal(bffSrc.includes("lastServerAuthVersion"), false);

    const injectedState = parseSessionCookieState(
      "laterbox_cc_session_v_5=tok5; laterbox_cc_session_v_99;x=evil; laterbox_cc_signout_v_3=1; laterbox_cc_session=legacyTok"
    );
    assert.equal(injectedState.sessionCookie, "tok5");
    assert.equal(injectedState.activeVersion, 5);
    assert.equal(injectedState.highestObservedVersion, 5);
    assert.equal(injectedState.maxSignoutVersion, 3);
    assert.equal(injectedState.hasLegacySession, true);
    assert.deepEqual(
      injectedState.allVersionedCookieNames.map((e) => e.name),
      ["laterbox_cc_session_v_5", "laterbox_cc_signout_v_3"]
    );
    assert.equal(
      extractSessionCookie(
        "laterbox_cc_session_v_5=tok5; laterbox_cc_signout_v_5=1; laterbox_cc_session=legacyTok"
      ),
      null
    );
    assert.equal(
      extractSessionCookie("laterbox_cc_session=legacyTok"),
      "legacyTok"
    );

    // Register Node module hook to import the real Next.js App Router route handlers
    type ResolveContext = Record<string, unknown>;
    type NextResolve = (specifier: string, context: ResolveContext) => unknown;
    const moduleWithRegisterHooks = module as unknown as {
      registerHooks: (hooks: {
        resolve: (specifier: string, context: ResolveContext, nextResolve: NextResolve) => unknown;
      }) => { deregister(): void };
    };
    const hooks = moduleWithRegisterHooks.registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === "next/server") {
          return nextResolve(
            pathToFileURL(path.join(REPO_ROOT, "node_modules/next/server.js")).href,
            context
          );
        }
        if (specifier.startsWith("@/")) {
          const targetBase = path.join(REPO_ROOT, "src", specifier.slice(2));
          for (const candidate of [targetBase, `${targetBase}.ts`, path.join(targetBase, "index.ts")]) {
            if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
              return nextResolve(pathToFileURL(candidate).href, context);
            }
          }
        }
        return nextResolve(specifier, context);
      },
    });

    const origFetch = globalThis.fetch;
    const origApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    const revokedTokens: string[] = [];
    let sessionMintSeq = 0;

    // Tiny browser cookie jar applying Set-Cookie headers in arrival order
    const createCookieJar = () => {
      const jar = new Map<string, string>();
      return {
        apply(headers: Headers) {
          const setCookies =
            typeof headers.getSetCookie === "function"
              ? headers.getSetCookie()
              : headers.get("set-cookie")
                ? [headers.get("set-cookie")!]
                : [];
          for (const raw of setCookies) {
            const [nameVal, ...attrs] = raw.split(";").map((s) => s.trim());
            const eq = nameVal.indexOf("=");
            if (eq <= 0) continue;
            const name = nameVal.slice(0, eq);
            const val = nameVal.slice(eq + 1);
            const maxAgeAttr = attrs.find((a) => a.toLowerCase().startsWith("max-age="));
            const maxAge = maxAgeAttr ? Number(maxAgeAttr.slice("max-age=".length)) : null;
            if (maxAge !== null && maxAge <= 0) {
              jar.delete(name);
            } else {
              jar.set(name, val);
            }
          }
        },
        header() {
          return Array.from(jar.entries())
            .map(([k, v]) => `${k}=${v}`)
            .join("; ");
        },
        get(name: string) {
          return jar.get(name);
        },
      };
    };

    try {
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY = "test-firebase-api-key";
      const { NextRequest } = await import(
        pathToFileURL(path.join(REPO_ROOT, "node_modules/next/server.js")).href
      );
      const sessionRoute = (await import(
        pathToFileURL(path.join(REPO_ROOT, "src/app/api/auth/session/route.ts")).href
      )) as typeof import("../../app/api/auth/session/route.ts");
      const loginRoute = (await import(
        pathToFileURL(path.join(REPO_ROOT, "src/app/api/auth/login/route.ts")).href
      )) as typeof import("../../app/api/auth/login/route.ts");

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("identitytoolkit.googleapis.com")) {
          return new Response(JSON.stringify({ idToken: "fake-firebase-id-token-1234567890" }), {
            status: 200,
          });
        }
        if (url.endsWith("/config/v1/admin/session")) {
          sessionMintSeq += 1;
          return new Response(
            JSON.stringify({
              sessionCookie: `session_tok_${sessionMintSeq}`,
              expiresInSeconds: 3600,
              admin: { uid: `admin_${sessionMintSeq}`, email: `admin${sessionMintSeq}@laterbox.xyz` },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith("/config/v1/admin/session/revoke")) {
          const headers = new Headers(init?.headers);
          const tok = headers.get("X-Firebase-Session");
          if (tok) revokedTokens.push(tok);
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        throw new Error(`Unexpected upstream fetch in test: ${url}`);
      }) as typeof fetch;

      const makeReq = (
        url: string,
        method: string,
        opts: { cookie?: string; fence?: string; body?: unknown }
      ) => {
        const headers = new Headers({
          origin: "https://admin.laterbox.xyz",
          host: "admin.laterbox.xyz",
          "x-forwarded-proto": "https",
        });
        if (opts.cookie) headers.set("cookie", opts.cookie);
        if (opts.fence !== undefined) headers.set(ADMIN_AUTH_FENCE_HEADER, opts.fence);
        if (opts.body !== undefined) headers.set("content-type", "application/json");
        return new NextRequest(url, {
          method,
          headers,
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        });
      };

      // Missing or invalid fence header returns 400 missing_auth_fence on POST/DELETE without calling upstream or emitting Set-Cookie
      let upstreamCallCount = 0;
      const countingFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        upstreamCallCount += 1;
        const url = String(input);
        if (url.includes("identitytoolkit.googleapis.com")) {
          return new Response(JSON.stringify({ idToken: "fake-firebase-id-token-1234567890" }), {
            status: 200,
          });
        }
        if (url.endsWith("/config/v1/admin/session")) {
          sessionMintSeq += 1;
          return new Response(
            JSON.stringify({
              sessionCookie: `session_tok_${sessionMintSeq}`,
              expiresInSeconds: 3600,
              admin: { uid: `admin_${sessionMintSeq}`, email: `admin${sessionMintSeq}@laterbox.xyz` },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith("/config/v1/admin/session/revoke")) {
          const headers = new Headers(init?.headers);
          const tok = headers.get("X-Firebase-Session");
          if (tok) revokedTokens.push(tok);
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        throw new Error(`Unexpected upstream fetch in test: ${url}`);
      }) as typeof fetch;
      globalThis.fetch = countingFetch;

      for (const fenceVal of [undefined, "", "0", "-1", "abc"]) {
        const resPost = await sessionRoute.POST(
          makeReq("https://admin.laterbox.xyz/api/auth/session", "POST", {
            fence: fenceVal,
            body: { idToken: "x".repeat(30), expiresHours: 8 },
          })
        );
        assert.equal(resPost.status, 400);
        assert.equal(resPost.headers.get("cache-control"), "no-store");
        assert.equal(resPost.headers.getSetCookie().length, 0);
        assert.equal(((await resPost.json()) as { code?: string }).code, "missing_auth_fence");

        const resLogin = await loginRoute.POST(
          makeReq("https://admin.laterbox.xyz/api/auth/login", "POST", {
            fence: fenceVal,
            body: { email: "a@b.com", password: "secret" },
          })
        );
        assert.equal(resLogin.status, 400);
        assert.equal(resLogin.headers.get("cache-control"), "no-store");
        assert.equal(resLogin.headers.getSetCookie().length, 0);
        assert.equal(((await resLogin.json()) as { code?: string }).code, "missing_auth_fence");

        const resDelete = await sessionRoute.DELETE(
          makeReq("https://admin.laterbox.xyz/api/auth/session?revoke=1", "DELETE", {
            cookie: `${ADMIN_SESSION_VERSION_COOKIE_PREFIX}10=existing_tok`,
            fence: fenceVal,
          })
        );
        assert.equal(resDelete.status, 400);
        assert.equal(resDelete.headers.get("cache-control"), "no-store");
        assert.equal(resDelete.headers.getSetCookie().length, 0);
        assert.equal(((await resDelete.json()) as { code?: string }).code, "missing_auth_fence");
      }
      assert.equal(upstreamCallCount, 0);
      assert.deepEqual(revokedTokens, []);

      // (a) Suspended Tab A sign-out (fence 100) leaves server BEFORE Tab B signs in (fence 200),
      //     and Tab A's Set-Cookie arrives in browser AFTER Tab B's Set-Cookie.
      const jarA = createCookieJar();
      const seedRes = await sessionRoute.POST(
        makeReq("https://admin.laterbox.xyz/api/auth/session", "POST", {
          fence: "50",
          body: { idToken: "x".repeat(30), expiresHours: 8 },
        })
      );
      assert.equal(seedRes.status, 200);
      jarA.apply(seedRes.headers);
      assert.equal(extractSessionCookie(jarA.header()), "session_tok_1");

      // Server computes Tab A's sign-out response first (headers held in transit)
      const tabASignOutRes = await sessionRoute.DELETE(
        makeReq("https://admin.laterbox.xyz/api/auth/session?revoke=1", "DELETE", {
          cookie: jarA.header(),
          fence: "100",
        })
      );
      assert.equal(tabASignOutRes.status, 200);
      const tabASignOutJson = (await tabASignOutRes.json()) as { sessionVersion: number };
      assert.equal(tabASignOutJson.sessionVersion, 100);
      assert.deepEqual(revokedTokens, ["session_tok_1"]);
      const tabATombstoneCookie = tabASignOutRes.headers
        .getSetCookie()
        .find((c) => c.startsWith(`${ADMIN_SIGNOUT_VERSION_COOKIE_PREFIX}100=1`));
      assert.ok(tabATombstoneCookie?.includes(`Max-Age=${ADMIN_SIGNOUT_TOMBSTONE_MAX_AGE_SECONDS}`));

      // Tab B signs in via POST /api/auth/login with fence 200 and applies its cookie FIRST
      const tabBLoginRes = await loginRoute.POST(
        makeReq("https://admin.laterbox.xyz/api/auth/login", "POST", {
          cookie: jarA.header(),
          fence: "200",
          body: { email: "admin2@laterbox.xyz", password: "secret" },
        })
      );
      assert.equal(tabBLoginRes.status, 200);
      const tabBLoginJson = (await tabBLoginRes.json()) as { sessionVersion: number };
      assert.equal(tabBLoginJson.sessionVersion, 200);
      jarA.apply(tabBLoginRes.headers);
      assert.equal(extractSessionCookie(jarA.header()), "session_tok_2");

      // Now Tab A's delayed sign-out Set-Cookie arrives AFTER Tab B's sign-in!
      jarA.apply(tabASignOutRes.headers);
      assert.equal(extractSessionCookie(jarA.header()), "session_tok_2");
      assert.equal(jarA.get(`${ADMIN_SESSION_VERSION_COOKIE_PREFIX}200`), "session_tok_2");
      assert.equal(jarA.get(ADMIN_SESSION_COOKIE_NAME), undefined);

      // (b) Suspended Tab A sign-out (fence 150) arrives at server AFTER Tab B signed in (v_200)
      revokedTokens.length = 0;
      const staleSignOutRes = await sessionRoute.DELETE(
        makeReq("https://admin.laterbox.xyz/api/auth/session?revoke=1", "DELETE", {
          cookie: jarA.header(),
          fence: "150",
        })
      );
      assert.equal(staleSignOutRes.status, 409);
      const staleSignOutJson = (await staleSignOutRes.json()) as {
        code: string;
        currentVersion: number;
      };
      assert.equal(staleSignOutJson.code, "stale_auth_fence");
      assert.equal(staleSignOutJson.currentVersion, 200);
      assert.equal(staleSignOutRes.headers.getSetCookie().length, 0);
      assert.deepEqual(revokedTokens, []);
      assert.equal(extractSessionCookie(jarA.header()), "session_tok_2");

      // (c1) Delayed Tab A sign-in (fence 180) arriving at server AFTER Tab B signed in (v_200) -> 409
      const staleLoginRes = await loginRoute.POST(
        makeReq("https://admin.laterbox.xyz/api/auth/login", "POST", {
          cookie: jarA.header(),
          fence: "180",
          body: { email: "admin1@laterbox.xyz", password: "secret" },
        })
      );
      assert.equal(staleLoginRes.status, 409);
      assert.equal(staleLoginRes.headers.getSetCookie().length, 0);

      // (c2) Delayed Tab A sign-in (fence 220) whose Set-Cookie arrives AFTER Tab B signs out (fence 300)
      const tabASlowSignInRes = await sessionRoute.POST(
        makeReq("https://admin.laterbox.xyz/api/auth/session", "POST", {
          cookie: jarA.header(),
          fence: "220",
          body: { idToken: "x".repeat(30), expiresHours: 8 },
        })
      );
      assert.equal(tabASlowSignInRes.status, 200);

      const tabBSignOutRes = await sessionRoute.DELETE(
        makeReq("https://admin.laterbox.xyz/api/auth/session?revoke=1", "DELETE", {
          cookie: jarA.header(),
          fence: "300",
        })
      );
      assert.equal(tabBSignOutRes.status, 200);
      jarA.apply(tabBSignOutRes.headers);
      assert.equal(extractSessionCookie(jarA.header()), null);

      // Delayed lower-version sign-in cookie arrives AFTER tombstone 300 -> stays signed out!
      jarA.apply(tabASlowSignInRes.headers);
      assert.equal(extractSessionCookie(jarA.header()), null);
      const afterLateSignIn = parseSessionCookieState(jarA.header());
      assert.equal(afterLateSignIn.maxSignoutVersion, 300);
      assert.equal(afterLateSignIn.sessionCookie, null);
    } finally {
      globalThis.fetch = origFetch;
      if (origApiKey === undefined) {
        delete process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
      } else {
        process.env.NEXT_PUBLIC_FIREBASE_API_KEY = origApiKey;
      }
      hooks.deregister();
    }
  });

  // Pass 8 Finding 2: Fail closed when no cross-tab coordination mechanism is available
  it("fails closed with SessionAuthCoordinationUnavailableError when Web Locks and IndexedDB are unavailable", async () => {
    let callbackRan = false;
    let fetchRan = false;

    // 1. Missing both Web Locks and leaseStore
    await assert.rejects(
      () =>
        withSessionAuthLock(
          async () => {
            callbackRan = true;
            return "nope";
          },
          { locks: null, leaseStore: null }
        ),
      (err: unknown) => err instanceof SessionAuthCoordinationUnavailableError
    );
    assert.equal(callbackRan, false);

    const signOutRes = performSignOutRequest("/api/auth/session", {
      locks: null,
      leaseStore: null,
      fetchImpl: async () => {
        fetchRan = true;
        return new Response("{}", { status: 200 });
      },
    });
    await assert.rejects(
      () => signOutRes.promise,
      (err: unknown) => err instanceof SessionAuthCoordinationUnavailableError
    );
    assert.equal(fetchRan, false);

    // 2. IndexedDB exists on globalThis but is blocked/errored/timed out
    const globalWithIdb = globalThis as unknown as { indexedDB?: IDBFactory };
    const prevIdb = globalWithIdb.indexedDB;
    try {
      globalWithIdb.indexedDB = {
        open: () => {
          const req = {
            result: undefined,
            onupgradeneeded: null as (() => void) | null,
            onsuccess: null as (() => void) | null,
            onerror: null as (() => void) | null,
            onblocked: null as (() => void) | null,
          };
          queueMicrotask(() => req.onblocked?.());
          return req as unknown as IDBOpenDBRequest;
        },
      } as unknown as IDBFactory;

      // Fresh module instance so default cache starts clean
      const blockedTab = (await import(
        new URL("../control-centre/session-barrier.ts?pass8-blocked=1", import.meta.url).href
      )) as typeof import("../control-centre/session-barrier.ts");

      let blockedCallbackRan = false;
      await assert.rejects(
        () =>
          blockedTab.withSessionAuthLock(
            async () => {
              blockedCallbackRan = true;
            },
            { locks: null }
          ),
        (err: unknown) => err instanceof blockedTab.SessionAuthCoordinationUnavailableError
      );
      assert.equal(blockedCallbackRan, false);
    } finally {
      if (prevIdb === undefined) {
        delete globalWithIdb.indexedDB;
      } else {
        globalWithIdb.indexedDB = prevIdb;
      }
    }
  });

  // Pass 8 Finding 3: Synchronous factory.open() throw avoids TDZ and cache poisoning
  it("handles synchronous factory.open() throw cleanly without poisoning cache and retries successfully", async () => {
    const freshMod = (await import(
      new URL("../control-centre/session-barrier.ts?pass8-tdz=1", import.meta.url).href
    )) as typeof import("../control-centre/session-barrier.ts");

    const globalWithIdb = globalThis as unknown as { indexedDB?: IDBFactory };
    const prevIdb = globalWithIdb.indexedDB;
    let shouldThrow = true;
    let openCalls = 0;

    try {
      globalWithIdb.indexedDB = {
        open: () => {
          openCalls += 1;
          if (shouldThrow) {
            throw new DOMException("SecurityError: IndexedDB denied", "SecurityError");
          }
          const fakeDb = {
            onversionchange: null as ((ev: unknown) => void) | null,
            onclose: null as ((ev: unknown) => void) | null,
            close: () => {},
            objectStoreNames: { contains: () => true },
            createObjectStore: () => {},
          };
          const req = {
            result: fakeDb,
            onupgradeneeded: null as (() => void) | null,
            onsuccess: null as (() => void) | null,
            onerror: null as (() => void) | null,
            onblocked: null as (() => void) | null,
          };
          queueMicrotask(() => req.onsuccess?.());
          return req as unknown as IDBOpenDBRequest;
        },
      } as unknown as IDBFactory;

      // Default cached options: must resolve to null (NOT reject with ReferenceError)
      const first = await freshMod.openSessionAuthLeaseDb();
      assert.equal(first, null);
      assert.equal(openCalls, 1);

      // Recovery: next call must retry instead of returning a poisoned cached null promise
      shouldThrow = false;
      const second = await freshMod.openSessionAuthLeaseDb();
      assert.ok(second !== null);
      assert.equal(openCalls, 2);
    } finally {
      if (prevIdb === undefined) {
        delete globalWithIdb.indexedDB;
      } else {
        globalWithIdb.indexedDB = prevIdb;
      }
    }
  });

  // Pass 8 Finding 4: Bound stalled tryAcquire, renew (without blocking expiry), and cleanup release
  it("enforces expiry during stalled renewals and bounds acquisition and cleanup waits", async () => {
    assert.equal(IDB_TX_TIMEOUT_MS, 3_000);

    // 1. Stalled tryAcquire times out within txTimeoutMs
    const startAcq = Date.now();
    await assert.rejects(
      () =>
        withSessionAuthLock(async () => "never", {
          locks: null,
          txTimeoutMs: 50,
          maxWaitMs: 5_000,
          leaseStore: {
            tryAcquire: () => new Promise(() => {}),
            renew: async () => true,
            release: async () => {},
          },
        }),
      (err: unknown) => err instanceof DOMException && err.name === "TimeoutError"
    );
    assert.ok(Date.now() - startAcq < 1_000);

    // 2. Stalled renew does NOT suppress lease expiry or hang the in-tab FIFO queue on cleanup
    let renewStarted = false;
    let clock = 10_000;
    let leaseSignalRef: AbortSignal | undefined;
    const stallStart = Date.now();

    await assert.rejects(
      () =>
        withSessionAuthLock(
          async (leaseSignal) => {
            leaseSignalRef = leaseSignal;
            await new Promise<void>((_resolve, reject) => {
              leaseSignal.addEventListener("abort", () => reject(leaseSignal.reason), {
                once: true,
              });
              // Jump clock past TTL shortly after first renew starts hanging
              setTimeout(() => {
                clock += 500;
              }, 130);
            });
          },
          {
            locks: null,
            lockTtlMs: 240,
            txTimeoutMs: 2_000,
            pollIntervalMs: 10,
            now: () => clock,
            leaseStore: {
              tryAcquire: async () => ({ acquired: true, fence: 500 }),
              renew: () => {
                renewStarted = true;
                return new Promise(() => {}); // hangs forever
              },
              release: () => new Promise(() => {}), // hangs forever
            },
          }
        ),
      (err: unknown) => err instanceof DOMException && err.name === "AbortError"
    );
    const stallElapsed = Date.now() - stallStart;
    assert.equal(renewStarted, true);
    assert.equal(leaseSignalRef?.aborted, true);
    assert.ok(stallElapsed < 1_500, `Expected bounded exit & cleanup, took ${stallElapsed}ms`);

    // Next item in the in-tab FIFO queue must execute immediately (queue not wedged)
    let queuedRan = false;
    await withSessionAuthLock(
      async () => {
        queuedRan = true;
      },
      {
        locks: null,
        leaseStore: {
          tryAcquire: async () => ({ acquired: true, fence: 501 }),
          renew: async () => true,
          release: async () => {},
        },
      }
    );
    assert.equal(queuedRan, true);
  });

  // Pass 8 Finding 5: Sign-out body read stall stays bounded and cancels stream
  it("bounds sign-out response body reading and reports interrupted 2xx cleanly", async () => {
    let bodyCancelled = false;
    const stalledBody = new ReadableStream<Uint8Array>({
      start() {},
      cancel() {
        bodyCancelled = true;
      },
    });
    const fakeLocks: SessionAuthLockManager = {
      request: async (_name, _opts, cb) => cb(),
    };

    const start = Date.now();
    const { promise } = performSignOutRequest("/api/auth/session", {
      locks: fakeLocks,
      timeoutMs: 40,
      fetchImpl: async (_input, init) => {
        const hdrs = new Headers(init?.headers);
        assert.ok(parseAuthFenceHeader(hdrs.get(ADMIN_AUTH_FENCE_HEADER)) !== null);
        return new Response(stalledBody, { status: 200 });
      },
    });
    const result = await promise;
    const elapsed = Date.now() - start;
    assert.equal(result.response.status, 200);
    assert.equal(result.bodyReadInterrupted, true);
    assert.ok(result.authFence > 0);
    assert.equal(bodyCancelled, true);
    assert.ok(elapsed < 1_000, `Expected bounded body timeout, took ${elapsed}ms`);

    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
    const soStart = shellSrc.indexOf("async function handleSignOut(");
    const soEnd = shellSrc.indexOf("const effectiveLatestAndroidRelease", soStart);
    assert.ok(soStart >= 0 && soEnd > soStart);
    const soSlice = shellSrc.slice(soStart, soEnd);
    assert.equal(soSlice.includes(".json("), false);
    assert.ok(soSlice.includes("bodyReadInterrupted"));
    assert.ok(soSlice.includes('body.code === "stale_auth_fence"'));
    assert.ok(soSlice.includes("advanceAuthFenceFloor"));
    assert.ok(soSlice.includes("SessionAuthCoordinationUnavailableError"));
    assert.ok(soSlice.includes('notifyCrossTabSessionChanged("signed_out"'));
  });

  // Pass 8 Finding 6: Cross-tab session events & verified auth error handling
  it("coordinates cross-tab session events and verifies /api/admin/me before clearing workspace", () => {
    const received: Array<{ kind: string; version: number }> = [];
    const unsubscribe = subscribeCrossTabSessionEvents((event) => {
      received.push({ kind: event.kind, version: event.version });
    });

    const baseEpoch = getCrossTabSessionEpoch();
    const vNew1 = Math.max(baseEpoch + 10, Date.now() * 100 + 10);
    const vNew2 = vNew1 + 5;

    // Older versions ignored, duplicate versions delivered only once, newer advances epoch
    notifyCrossTabSessionChanged("signed_in", vNew1);
    assert.equal(getCrossTabSessionEpoch(), vNew1);
    notifyCrossTabSessionChanged("signed_out", vNew1); // same version
    notifyCrossTabSessionChanged("signed_out", vNew2);
    assert.equal(getCrossTabSessionEpoch(), vNew2);
    advanceAuthFenceFloor(vNew2 + 100);
    unsubscribe();

    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
    const barrierSrc = readRepoFile("src/lib/control-centre/session-barrier.ts");
    assert.ok(shellSrc.includes("subscribeCrossTabSessionEvents"));
    assert.ok(shellSrc.includes('event.kind === "signed_in" || event.kind === "signed_out"'));
    assert.ok(shellSrc.includes("const handleVerifiedAuthError = useCallback("));
    assert.ok(shellSrc.includes("verifyControlCentreSession("));
    assert.ok(barrierSrc.includes('fetchImpl("/api/admin/me"'));
    assert.ok(shellSrc.includes("authVerifyInFlightRef"));
    assert.ok(shellSrc.includes("crossTabSessionSyncStateRef"));
    assert.ok(shellSrc.includes("verifiedAdminFetch"));
    assert.ok(shellSrc.includes("ensureSessionVerified"));
    assert.ok(barrierSrc.includes("options.currentPrincipalUid !== livePrincipal.uid"));
    assert.ok(shellSrc.includes("Signed in as a different administrator in another tab."));
    assert.ok(shellSrc.includes("Session refreshed in another tab"));
    assert.ok(barrierSrc.includes("epochAfter > epochBefore"));
    assert.ok(shellSrc.includes("options?.silentAuthProbe && !principalRef.current"));

    // Verify AuthGate uses performSignInRequest (sending X-Laterbox-Auth-Fence and notifying signed_in) and handles 409 stale_auth_fence
    const authGateSrc = readRepoFile("src/components/control-centre/ControlCentreAuthGate.tsx");
    assert.ok(authGateSrc.includes("performSignInRequest"));
    assert.ok(authGateSrc.includes("handleStaleAuthFenceResponse"));
    assert.ok(authGateSrc.includes("advanceAuthFenceFloor"));
    assert.ok(authGateSrc.includes("SessionAuthCoordinationUnavailableError"));
    assert.ok(barrierSrc.includes("ADMIN_AUTH_FENCE_REQUEST_HEADER"));
    assert.ok(barrierSrc.includes('notifyCrossTabSessionChanged("signed_in"'));
  });

  // Pass 9 Findings 1-3: Cross-tab verification gating, body timeout cancellation, post-body gen/epoch re-checks
  it("gates cross-tab session changes, cancels stalled /api/admin/me bodies, and rejects stale post-body responses", async () => {
    // 1. readTextWithAbortSignal cancels stalled body on abort and supports null-body mocks
    let stalledCancelled = false;
    const stalledStream = new ReadableStream<Uint8Array>({
      start() {},
      cancel() {
        stalledCancelled = true;
      },
    });
    const stalledController = new AbortController();
    const abortTimer = setTimeout(() => {
      stalledController.abort(new DOMException("Session verification timed out.", "TimeoutError"));
    }, 30);
    try {
      await assert.rejects(
        () =>
          readTextWithAbortSignal(
            new Response(stalledStream, { status: 200 }),
            stalledController.signal,
            "Session verification timed out."
          ),
        (err: unknown) => err instanceof DOMException && err.name === "TimeoutError"
      );
      assert.equal(stalledCancelled, true);
    } finally {
      clearTimeout(abortTimer);
    }

    // Null-body fallback still races abort signal
    const nullBodyController = new AbortController();
    const nullBodyTimer = setTimeout(() => {
      nullBodyController.abort(new DOMException("Session verification timed out.", "TimeoutError"));
    }, 30);
    try {
      const fakeNullBodyRes = {
        body: null,
        text: () => new Promise<string>(() => {}),
      } as unknown as Response;
      await assert.rejects(
        () =>
          readTextWithAbortSignal(
            fakeNullBodyRes,
            nullBodyController.signal,
            "Session verification timed out."
          ),
        (err: unknown) => err instanceof DOMException && err.name === "TimeoutError"
      );
    } finally {
      clearTimeout(nullBodyTimer);
    }

    // 2. Stalled /api/admin/me body after 200 headers times out via verifyControlCentreSession
    let meBodyCancelled = false;
    const startStall = Date.now();
    const stallOutcome = await verifyControlCentreSession({
      expectedGen: 1,
      getSessionGen: () => 1,
      controller: new AbortController(),
      currentPrincipalUid: "admin-a",
      source: "cross_tab",
      timeoutMs: 40,
      fetchImpl: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start() {},
            cancel() {
              meBodyCancelled = true;
            },
          }),
          { status: 200 }
        ),
    });
    assert.deepEqual(stallOutcome, {
      status: "transient_error",
      reason: "network_or_timeout",
    });
    assert.equal(meBodyCancelled, true);
    assert.ok(Date.now() - startStall < 1_000);

    // Subsequent verification succeeds immediately (nothing wedged)
    const diffOutcome = await verifyControlCentreSession({
      expectedGen: 1,
      getSessionGen: () => 1,
      controller: new AbortController(),
      currentPrincipalUid: "admin-a",
      source: "cross_tab",
      fetchImpl: async () =>
        new Response(JSON.stringify({ uid: "admin-b", email: "b@laterbox.xyz" }), { status: 200 }),
    });
    assert.equal(diffOutcome.status, "different_principal");
    if (diffOutcome.status === "different_principal") {
      assert.equal(diffOutcome.principal.uid, "admin-b");
    }

    const sameOutcome = await verifyControlCentreSession({
      expectedGen: 1,
      getSessionGen: () => 1,
      controller: new AbortController(),
      currentPrincipalUid: "admin-a",
      source: "cross_tab",
      fetchImpl: async () =>
        new Response(JSON.stringify({ uid: "admin-a", email: "a@laterbox.xyz" }), { status: 200 }),
    });
    assert.equal(sameOutcome.status, "verified");
    if (sameOutcome.status === "verified") {
      assert.equal(sameOutcome.principal.uid, "admin-a");
      assert.equal(sameOutcome.bumpSession, false);
    }

    // 3. Generation changing mid-body returns stale on 200, 401, 5xx, and catch
    for (const status of [200, 401, 500, "throw"] as const) {
      let gen = 5;
      const bodyOutcome = await verifyControlCentreSession({
        expectedGen: 5,
        getSessionGen: () => gen,
        controller: new AbortController(),
        currentPrincipalUid: "admin-a",
        source: "cross_tab",
        fetchImpl: async () => {
          if (status === "throw") {
            gen = 6;
            throw new TypeError("network reset");
          }
          const encoder = new TextEncoder();
          return new Response(
            new ReadableStream<Uint8Array>({
              start(ctrl) {
                ctrl.enqueue(encoder.encode('{"uid":"admin-b"}'));
                gen = 6;
                ctrl.close();
              },
            }),
            { status }
          );
        },
      });
      assert.deepEqual(
        bodyOutcome,
        { status: "stale" },
        `Expected stale outcome for status=${String(status)} when generation changed mid-body`
      );
    }

    // 4. Epoch advancing mid-body triggers re-probe on 200/401/5xx/catch instead of applying stale body
    for (const firstStatus of [200, 401, 500, "throw"] as const) {
      let epoch = 100;
      let calls = 0;
      const reprobeOutcome = await verifyControlCentreSession({
        expectedGen: 2,
        getSessionGen: () => 2,
        controller: new AbortController(),
        currentPrincipalUid: "admin-a",
        source: "cross_tab",
        getEpoch: () => epoch,
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) {
            if (firstStatus === "throw") {
              epoch = 101;
              throw new TypeError("interrupted");
            }
            const encoder = new TextEncoder();
            return new Response(
              new ReadableStream<Uint8Array>({
                start(ctrl) {
                  ctrl.enqueue(encoder.encode('{"uid":"stale-admin"}'));
                  epoch = 101;
                  ctrl.close();
                },
              }),
              { status: firstStatus }
            );
          }
          return new Response(JSON.stringify({ uid: "admin-a", email: "a@laterbox.xyz" }), {
            status: 200,
          });
        },
      });
      assert.equal(calls, 2, `Expected re-probe after epoch advance for ${String(firstStatus)}`);
      assert.equal(reprobeOutcome.status, "verified");
      if (reprobeOutcome.status === "verified") {
        assert.equal(reprobeOutcome.principal.uid, "admin-a");
      }
    }

    // 5. Exhausted retries while epoch keeps advancing return stale without applying old body
    let advancingEpoch = 200;
    let advancingCalls = 0;
    const exhaustedOutcome = await verifyControlCentreSession({
      expectedGen: 3,
      getSessionGen: () => 3,
      controller: new AbortController(),
      currentPrincipalUid: "admin-a",
      source: "cross_tab",
      maxAttempts: 2,
      getEpoch: () => advancingEpoch,
      fetchImpl: async () => {
        advancingCalls += 1;
        const encoder = new TextEncoder();
        return new Response(
          new ReadableStream<Uint8Array>({
            start(ctrl) {
              ctrl.enqueue(encoder.encode('{"uid":"admin-stale"}'));
              advancingEpoch += 1;
              ctrl.close();
            },
          }),
          { status: 401 }
        );
      },
    });
    assert.equal(advancingCalls, 2);
    assert.deepEqual(exhaustedOutcome, { status: "stale" });

    // 6. Verify shell and hero-asset upload wiring gate all admin actions/mutations
    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
    assert.ok(shellSrc.includes("onEnsureSessionVerified={ensureSessionVerified}"));
    assert.equal(shellSrc.includes("await adminFetch<"), false);
    assert.ok(shellSrc.includes('setCrossTabSyncState("verifying")'));
    assert.ok(shellSrc.includes('setCrossTabSyncState("unverified")'));
    assert.ok(shellSrc.includes("authVerifyInFlightRef.current?.promise === probePromise"));
    assert.ok(shellSrc.includes("existing.gen > reqSessionGen"));
    assert.ok(shellSrc.includes("existing.controller.abort("));

    const uiSrc = readRepoFile("src/components/control-centre/sections/UiConfigurationSection.tsx");
    const uploadStart = uiSrc.indexOf("async function handleSlideImageUpload(");
    const uploadEnd = uiSrc.indexOf("function addFeaturedCard()", uploadStart);
    assert.ok(uploadStart >= 0 && uploadEnd > uploadStart);
    const uploadSlice = uiSrc.slice(uploadStart, uploadEnd);
    assert.ok(uploadSlice.includes("executeHeroSlideImageUpload("));
    assert.ok(uploadSlice.includes("onBeginSessionScopedAction?.()"));
    assert.ok(uploadSlice.includes("onEnsureSessionVerified"));

    const barrierSrc = readRepoFile("src/lib/control-centre/session-barrier.ts");
    const helperStart = barrierSrc.indexOf("export async function executeHeroSlideImageUpload(");
    assert.ok(helperStart >= 0);
    const helperSlice = barrierSrc.slice(helperStart);
    const verifyIdx = helperSlice.indexOf("await options.onEnsureSessionVerified()");
    const fetchIdx = helperSlice.indexOf('fetchImpl("/api/admin/hero-assets"');
    assert.ok(verifyIdx >= 0 && fetchIdx > verifyIdx);
  });

  // Pass 10 Finding 1: Pre-body-read header notification parity & same-tab BroadcastChannel echo suppression
  it("notifies sibling tabs immediately on 2xx headers before body read and suppresses same-tab BroadcastChannel echoes", async () => {
    const fakeLocks: SessionAuthLockManager = {
      request: async (_name, _opts, cb) => cb(),
    };

    type BroadcastHandler = ((ev: MessageEvent) => void) | null;
    const instances = new Set<{
      name: string;
      onmessage: BroadcastHandler;
      closed: boolean;
    }>();
    const postedPayloads: unknown[] = [];
    let onBroadcastPost: ((data: unknown) => void) | null = null;

    class MockBroadcastChannel {
      name: string;
      onmessage: BroadcastHandler = null;
      closed = false;
      constructor(name: string) {
        this.name = name;
        instances.add(this);
      }
      postMessage(data: unknown) {
        postedPayloads.push(data);
        onBroadcastPost?.(data);
        // Simulate BroadcastChannel echo to all open instances (including same-tab subscribers)
        for (const inst of Array.from(instances)) {
          if (!inst.closed && inst.name === this.name && inst !== this) {
            inst.onmessage?.({ data } as MessageEvent);
          }
        }
      }
      close() {
        this.closed = true;
        instances.delete(this);
      }
    }

    const globalAny = globalThis as unknown as { BroadcastChannel?: typeof BroadcastChannel };
    const prevBc = globalAny.BroadcastChannel;
    globalAny.BroadcastChannel = MockBroadcastChannel as unknown as typeof BroadcastChannel;

    const received: Array<{ kind: string; version: number; sourceId?: string }> = [];
    const unsubscribe = subscribeCrossTabSessionEvents((event) => {
      received.push({ kind: event.kind, version: event.version, sourceId: event.sourceId });
    });

    try {
      // 1. Same-tab notifyCrossTabSessionChanged must NOT echo back to same-tab subscriber
      const baseEpoch = getCrossTabSessionEpoch();
      const sameTabVersion = Math.max(baseEpoch + 100, Date.now() * 100 + 100);
      notifyCrossTabSessionChanged("signed_in", sameTabVersion);
      assert.equal(received.length, 0, "Expected same-tab BroadcastChannel echo to be suppressed");
      const lastPosted = postedPayloads.at(-1) as { sourceId?: string; version?: number };
      assert.equal(typeof lastPosted?.sourceId, "string");
      assert.ok((lastPosted?.sourceId ?? "").length > 0);
      assert.equal(lastPosted?.version, sameTabVersion);

      // 2. External BroadcastChannel messages (different sourceId & untagged) DO deliver
      const externalVersion = sameTabVersion + 10;
      const untaggedVersion = externalVersion + 10;
      for (const inst of instances) {
        inst.onmessage?.({
          data: {
            kind: "signed_out",
            version: externalVersion,
            timestamp: Date.now(),
            sourceId: "other-tab-id",
          },
        } as MessageEvent);
        inst.onmessage?.({
          data: {
            kind: "signed_in",
            version: untaggedVersion,
            timestamp: Date.now(),
          },
        } as MessageEvent);
      }
      assert.equal(received.length, 2);
      assert.deepEqual(received[0], {
        kind: "signed_out",
        version: externalVersion,
        sourceId: "other-tab-id",
      });
      assert.deepEqual(received[1], {
        kind: "signed_in",
        version: untaggedVersion,
        sourceId: undefined,
      });

      // 3. performSignInRequest emits signed_in IMMEDIATELY on 2xx headers BEFORE stalled body times out
      postedPayloads.length = 0;
      let signInBodyCancelled = false;
      let signInBodyReadStarted = false;
      let sawNotificationBeforeBodyTimeout = false;
      onBroadcastPost = (data) => {
        const ev = data as { kind?: string } | undefined;
        if (ev?.kind === "signed_in" && !signInBodyReadStarted && !signInBodyCancelled) {
          sawNotificationBeforeBodyTimeout = true;
        }
      };
      const stalledSignInBody = new ReadableStream<Uint8Array>({
        start() {},
        cancel() {
          signInBodyCancelled = true;
        },
      });
      const origSignInGetReader = stalledSignInBody.getReader.bind(stalledSignInBody);
      stalledSignInBody.getReader = (() => {
        signInBodyReadStarted = true;
        return origSignInGetReader();
      }) as typeof stalledSignInBody.getReader;
      const signInRes = await performSignInRequest(
        "/api/auth/session",
        { idToken: "tok", expiresHours: 8 },
        {
          locks: fakeLocks,
          timeoutMs: 40,
          fetchImpl: async (_input, init) => {
            const hdrs = new Headers(init?.headers);
            assert.ok(parseAuthFenceHeader(hdrs.get(ADMIN_AUTH_FENCE_HEADER)) !== null);
            return new Response(stalledSignInBody, { status: 200 });
          },
        }
      );
      onBroadcastPost = null;
      assert.equal(signInRes.response.status, 200);
      assert.equal(signInRes.bodyReadInterrupted, true);
      assert.equal(signInBodyCancelled, true);
      assert.equal(sawNotificationBeforeBodyTimeout, true);
      assert.equal(postedPayloads.length, 1);
      assert.equal((postedPayloads[0] as { kind?: string; version?: number }).kind, "signed_in");
      assert.equal(
        (postedPayloads[0] as { kind?: string; version?: number }).version,
        signInRes.authFence
      );

      // 4. performSignInRequest emits follow-up ONLY when sessionVersion > authFence
      postedPayloads.length = 0;
      let capturedHigherFence = 0;
      const sameVerRes = await performSignInRequest(
        "/api/auth/login",
        { email: "a@b.com", password: "pw", expiresHours: 8 },
        {
          locks: fakeLocks,
          timeoutMs: 500,
          fetchImpl: async (_input, init) => {
            const hdrs = new Headers(init?.headers);
            const f = parseAuthFenceHeader(hdrs.get(ADMIN_AUTH_FENCE_HEADER))!;
            return new Response(JSON.stringify({ sessionVersion: f }), { status: 200 });
          },
        }
      );
      assert.equal(sameVerRes.response.ok, true);
      assert.equal(sameVerRes.bodyReadInterrupted, false);
      assert.equal(postedPayloads.length, 1, "Must not double-broadcast identical sessionVersion");

      postedPayloads.length = 0;
      const higherVerRes = await performSignInRequest(
        "/api/auth/login",
        { email: "a@b.com", password: "pw", expiresHours: 8 },
        {
          locks: fakeLocks,
          timeoutMs: 500,
          fetchImpl: async (_input, init) => {
            const hdrs = new Headers(init?.headers);
            capturedHigherFence = parseAuthFenceHeader(hdrs.get(ADMIN_AUTH_FENCE_HEADER))!;
            return new Response(JSON.stringify({ sessionVersion: capturedHigherFence + 25 }), {
              status: 200,
            });
          },
        }
      );
      assert.equal(higherVerRes.response.ok, true);
      assert.equal(postedPayloads.length, 2);
      assert.equal((postedPayloads[0] as { version?: number }).version, capturedHigherFence);
      assert.equal((postedPayloads[1] as { version?: number }).version, capturedHigherFence + 25);

      // 5. Non-2xx (e.g. 409 stale_auth_fence) does NOT emit signed_in
      postedPayloads.length = 0;
      const staleRes = await performSignInRequest(
        "/api/auth/session",
        { idToken: "tok", expiresHours: 8 },
        {
          locks: fakeLocks,
          timeoutMs: 500,
          fetchImpl: async () =>
            new Response(
              JSON.stringify({ code: "stale_auth_fence", currentVersion: capturedHigherFence + 50 }),
              { status: 409 }
            ),
        }
      );
      assert.equal(staleRes.response.status, 409);
      assert.equal(staleRes.bodyReadInterrupted, false);
      assert.equal((staleRes.data as { code?: string }).code, "stale_auth_fence");
      assert.equal(postedPayloads.length, 0, "Non-2xx sign-in must not emit signed_in");

      // 6. performSignOutRequest emits signed_out IMMEDIATELY on 2xx headers before stalled body times out
      postedPayloads.length = 0;
      let signOutBodyCancelled = false;
      let signOutBodyReadStarted = false;
      let sawSignOutBeforeBodyTimeout = false;
      onBroadcastPost = (data) => {
        const ev = data as { kind?: string } | undefined;
        if (ev?.kind === "signed_out" && !signOutBodyReadStarted && !signOutBodyCancelled) {
          sawSignOutBeforeBodyTimeout = true;
        }
      };
      const stalledSignOutBody = new ReadableStream<Uint8Array>({
        start() {},
        cancel() {
          signOutBodyCancelled = true;
        },
      });
      const origSignOutGetReader = stalledSignOutBody.getReader.bind(stalledSignOutBody);
      stalledSignOutBody.getReader = (() => {
        signOutBodyReadStarted = true;
        return origSignOutGetReader();
      }) as typeof stalledSignOutBody.getReader;
      const { promise: signOutPromise } = performSignOutRequest("/api/auth/session", {
        locks: fakeLocks,
        timeoutMs: 40,
        fetchImpl: async () => new Response(stalledSignOutBody, { status: 200 }),
      });
      const signOutRes = await signOutPromise;
      onBroadcastPost = null;
      assert.equal(signOutRes.response.status, 200);
      assert.equal(signOutRes.bodyReadInterrupted, true);
      assert.equal(signOutBodyCancelled, true);
      assert.equal(sawSignOutBeforeBodyTimeout, true);
      assert.equal(postedPayloads.length, 1);
      assert.equal((postedPayloads[0] as { kind?: string; version?: number }).kind, "signed_out");
      assert.equal(
        (postedPayloads[0] as { kind?: string; version?: number }).version,
        signOutRes.authFence
      );

      // 7. handleSignOut avoids redundant signed_out broadcast when sessionVersion <= authFence
      const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
      const soStart = shellSrc.indexOf("async function handleSignOut(");
      const soEnd = shellSrc.indexOf("const effectiveLatestAndroidRelease", soStart);
      assert.ok(soStart >= 0 && soEnd > soStart);
      const soSlice = shellSrc.slice(soStart, soEnd);
      assert.ok(soSlice.includes("if (sessionVersion > authFence)"));
      const bodyIntBlockStart = soSlice.indexOf("if (resp.ok && bodyReadInterrupted)");
      const bodyIntBlockEnd = soSlice.indexOf("if (!resp.ok)", bodyIntBlockStart);
      assert.equal(
        soSlice.slice(bodyIntBlockStart, bodyIntBlockEnd).includes("notifyCrossTabSessionChanged"),
        false
      );
    } finally {
      unsubscribe();
      if (prevBc === undefined) {
        delete globalAny.BroadcastChannel;
      } else {
        globalAny.BroadcastChannel = prevBc;
      }
    }
  });

  // Pass 10 Finding 2: Cross-tab session events during initial workspace load (principalRef.current === null)
  it("handles cross-tab session events when principalRef.current is null and guards loadWorkspace epochs/UIDs", () => {
    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");

    // 1. Subscription is NOT gated on principalRef.current and clears all partial workspace state before restarting
    const subStart = shellSrc.indexOf("return subscribeCrossTabSessionEvents((event) => {");
    const subEnd = shellSrc.indexOf("const triggerStatusRefresh = useCallback(", subStart);
    assert.ok(subStart >= 0 && subEnd > subStart);
    const subSlice = shellSrc.slice(subStart, subEnd);
    assert.equal(subSlice.includes('&&\n        principalRef.current'), false);
    assert.ok(subSlice.includes("const interruptedLoad = workspaceLoadInFlightRef.current;"));
    assert.ok(subSlice.includes("workspaceLoadInFlightRef.current = null;"));
    assert.ok(subSlice.includes("clearSessionAndWorkspace(null);"));
    assert.ok(subSlice.includes("if (loadToRestart !== null)"));
    assert.ok(subSlice.includes("loadWorkspaceRef.current(loadToRestart.withSpinner"));
    assert.ok(subSlice.includes("reverifyAttempt: 0"));
    assert.ok(
      subSlice.indexOf("clearSessionAndWorkspace(null);") <
        subSlice.indexOf("loadWorkspaceRef.current(loadToRestart.withSpinner")
    );

    const clearStart = shellSrc.indexOf("const clearSessionAndWorkspace = useCallback(");
    const clearEnd = shellSrc.indexOf("const verifySessionPrincipal = useCallback(", clearStart);
    assert.ok(clearStart >= 0 && clearEnd > clearStart);
    const clearSlice = shellSrc.slice(clearStart, clearEnd);
    assert.ok(clearSlice.includes("staleWorkspaceKeyRef.current = null;"));
    assert.ok(clearSlice.includes("setCatalog(null);"));
    assert.ok(clearSlice.includes("setReleases([]);"));

    // 2. loadWorkspace tracks in-flight load, guards epochAtStart across /me, Wave 1, Wave 2, catch,
    //    clears partial workspace state before restarting on Wave 1/Wave 2 mismatch without publishedRef,
    //    guards UID mismatch, sets principalRef.current synchronously, and avoids premature finally clear
    const lwStart = shellSrc.indexOf("const loadWorkspace = useCallback(");
    const lwEnd = shellSrc.indexOf("loadWorkspaceRef.current = loadWorkspace;", lwStart);
    assert.ok(lwStart >= 0 && lwEnd > lwStart);
    const lwSlice = shellSrc.slice(lwStart, lwEnd);
    assert.ok(lwSlice.includes("workspaceLoadInFlightRef.current = {"));
    assert.ok(lwSlice.includes("const epochAtStart = getCrossTabSessionEpoch();"));
    assert.ok(
      (lwSlice.match(/getCrossTabSessionEpoch\(\) !== epochAtStart/g)?.length ?? 0) >= 4,
      "Expected epochAtStart guard after /me, Wave 1, Wave 2, and auth error catch"
    );
    assert.ok(
      (lwSlice.match(/clearSessionAndWorkspace\(null\);\s*restarted = true;/g)?.length ?? 0) >= 2,
      "Expected clearSessionAndWorkspace(null) before restart on Wave 1 and Wave 2 epoch mismatch"
    );
    assert.ok(lwSlice.includes("reverifyAttempt < 3"));
    assert.ok(lwSlice.includes("restarted = true;"));
    assert.ok(lwSlice.includes("principalRef.current && principalRef.current.uid !== me.uid"));
    assert.ok(lwSlice.includes("Signed in as a different administrator in another tab."));
    assert.ok(lwSlice.includes("principalRef.current = me;"));
    assert.ok(lwSlice.indexOf("principalRef.current = me;") < lwSlice.indexOf("setPrincipal(me);"));
    assert.ok(lwSlice.includes("!restarted &&"));
    assert.ok(lwSlice.includes("if (workspaceLoadInFlightRef.current?.seq === seq)"));

    // 3. Pass 12/13: pendingWorkspaceResumeRef persists across superseding cross-tab events and
    //    transient verification failures (resuming on manual Retry Verification), loadWorkspace guards
    //    post-await retries with workspaceLoadStartCountRef + lastVerifiedSessionGenRef, and retry
    //    exhaustion always shows an actionable banner regardless of publishedRef.current.
    const tcrStart = shellSrc.indexOf("const triggerCrossTabReverify = useCallback(");
    const tcrEnd = shellSrc.indexOf("return subscribeCrossTabSessionEvents(", tcrStart);
    assert.ok(tcrStart >= 0 && tcrEnd > tcrStart);
    const tcrSlice = shellSrc.slice(tcrStart, tcrEnd);
    assert.ok(tcrSlice.includes("resumeLoad?:"));
    assert.ok(tcrSlice.includes("if (resumeLoad) {\n        pendingWorkspaceResumeRef.current = resumeLoad;"));
    assert.ok(subSlice.includes("withSpinner: interruptedLoad.withSpinner"));
    assert.ok(subSlice.includes("const loadToRestart = interruptedLoad ?? pendingWorkspaceResumeRef.current;"));
    assert.ok(clearSlice.includes("pendingWorkspaceResumeRef.current = null;"));

    const resetStart = shellSrc.indexOf("const resetInFlightOperationState = useCallback(");
    const resetEnd = shellSrc.indexOf("const setCrossTabSyncState = useCallback(", resetStart);
    assert.ok(resetStart >= 0 && resetEnd > resetStart);
    assert.equal(shellSrc.slice(resetStart, resetEnd).includes("pendingWorkspaceResumeRef"), false);

    const vspStart = shellSrc.indexOf("const verifySessionPrincipal = useCallback(");
    const vspEnd = shellSrc.indexOf("const handleVerifiedAuthError = useCallback(", vspStart);
    assert.ok(vspStart >= 0 && vspEnd > vspStart);
    const vspSlice = shellSrc.slice(vspStart, vspEnd);
    assert.ok(vspSlice.includes("const pendingResume = pendingWorkspaceResumeRef.current;"));
    assert.ok(vspSlice.includes("pendingWorkspaceResumeRef.current = null;"));
    assert.ok(vspSlice.includes("nextAttempt <= 3"));
    assert.ok(vspSlice.includes("loadWorkspaceRef.current(pendingResume.withSpinner"));
    assert.ok(vspSlice.includes("Unable to complete Control Centre reload"));

    assert.ok(
      shellSrc.includes(
        "const handleVerifiedAuthError = useCallback("
      ) &&
        shellSrc.includes("): Promise<boolean> => {\n      return await verifySessionPrincipal(")
    );
    assert.ok(
      (lwSlice.match(/callerLoadId: loadId/g)?.length ?? 0) >= 3,
      "Expected callerLoadId: loadId in all 3 loadWorkspace auth-error branches"
    );
    assert.ok(
      (lwSlice.match(/loadId === workspaceLoadStartCountRef\.current/g)?.length ?? 0) >= 3,
      "Expected post-await loadId ownership check in all 3 loadWorkspace auth-error branches"
    );
    assert.ok(
      (lwSlice.match(/sessionGenerationRef\.current === lastVerifiedSessionGenRef\.current/g)?.length ?? 0) >= 3,
      "Expected post-await session generation check in all 3 loadWorkspace auth-error branches"
    );
    assert.equal(
      lwSlice.includes("} else if (!publishedRef.current) {"),
      false,
      "Exhaustion banners must not be suppressed when publishedRef.current exists"
    );

    // 4. Pass 14: retry-exhaustion and sign-out stale-fence banners offer a draft-preserving
    //    showSafeReload action instead of forcing discardLocalDraft: true.
    assert.ok(vspSlice.includes("showSafeReload: true"));
    assert.equal(vspSlice.includes("showReload: true"), false);
    assert.ok(
      (lwSlice.match(/showSafeReload: true/g)?.length ?? 0) >= 3,
      "Expected showSafeReload: true on all 3 loadWorkspace retry-exhaustion banners"
    );
    assert.ok(lwSlice.includes("prev?.showSafeReload ? null : prev"));
    const bannerActionStart = shellSrc.indexOf(") : bannerMessage.showSafeReload ? (");
    const bannerActionEnd = shellSrc.indexOf(") : bannerMessage.showReload ? (", bannerActionStart);
    assert.ok(bannerActionStart >= 0 && bannerActionEnd > bannerActionStart);
    const safeReloadSlice = shellSrc.slice(bannerActionStart, bannerActionEnd);
    assert.ok(safeReloadSlice.includes("void loadWorkspace(true)"));
    assert.equal(safeReloadSlice.includes("discardLocalDraft"), false);
    assert.ok(safeReloadSlice.includes("Reload (Keep My Edits)"));
    const staleFenceStart = shellSrc.indexOf('title: "Session changed in another tab"');
    assert.ok(staleFenceStart >= 0);
    assert.ok(shellSrc.slice(staleFenceStart, staleFenceStart + 350).includes("showSafeReload: true"));

    // 5. Pass 15: loadWorkspace returns typed WorkspaceLoadOutcome, and handleRollback reloads
    //    without discardLocalDraft: true and gates the success banner on reloadOutcome === "loaded".
    assert.ok(
      shellSrc.includes('type WorkspaceLoadOutcome = "loaded" | "conflict" | "partial" | "failed" | "aborted";')
    );
    assert.ok(lwSlice.includes("): Promise<WorkspaceLoadOutcome> => {"));
    assert.ok(lwSlice.includes('loadOutcome = "partial";'));
    assert.ok(lwSlice.includes('loadOutcome = "conflict";'));
    assert.ok(lwSlice.includes("return loadOutcome;"));
    const rbStart = shellSrc.indexOf("async function handleRollback(");
    const rbEnd = shellSrc.indexOf("async function handleSignOut(", rbStart);
    assert.ok(rbStart >= 0 && rbEnd > rbStart);
    const rbSlice = shellSrc.slice(rbStart, rbEnd);
    assert.ok(rbSlice.includes("const reloadOutcome = await loadWorkspace(false);"));
    assert.equal(rbSlice.includes("discardLocalDraft"), false);
    assert.ok(rbSlice.includes('if (reloadOutcome === "loaded") {'));
    assert.ok(
      rbSlice.indexOf('if (reloadOutcome === "loaded") {') <
        rbSlice.indexOf('title: "Previous settings restored"')
    );

    // 6. Pass 16: handleRollback retains rolledBackPub and compares its revision with publishedRef.current.
    assert.ok(rbSlice.includes('const rolledBackPub = await verifiedAdminFetch<PublishedConfigRecord>("rollback"'));
    assert.ok(rbSlice.includes("currentLive.revision !== rolledBackPub.revision"));
    assert.ok(rbSlice.includes('title: "Live settings changed again after restore"'));
    assert.ok(
      rbSlice.indexOf('title: "Live settings changed again after restore"') <
        rbSlice.indexOf('title: "Previous settings restored"')
    );
  });

  // Pass 10 Finding 3: End-to-end session-scoped hero image upload binding
  it("binds hero slide image upload to initiating session generation and abort signal across all async stages", async () => {
    const makeScope = () => {
      let currentGen = 1;
      const controller = new AbortController();
      return {
        rotate() {
          currentGen += 1;
          controller.abort(new DOMException("Session rotated", "AbortError"));
        },
        rotateOnly() {
          currentGen += 1;
        },
        handle: {
          sessionGen: 1,
          signal: controller.signal,
          isCurrent: () => currentGen === 1 && !controller.signal.aborted,
        },
      };
    };
    const file = new File(["img"], "banner.png", { type: "image/png" });

    // 1. Session rotates during prepareFile -> skips verify, fetch, and onUploaded
    {
      const scope = makeScope();
      let verifyCalled = false;
      let fetchCalled = false;
      let uploadedCalled = false;
      const outcome = await executeHeroSlideImageUpload({
        file,
        onBeginSessionScopedAction: () => scope.handle,
        prepareFile: async (f) => {
          scope.rotate();
          return f;
        },
        onEnsureSessionVerified: async () => {
          verifyCalled = true;
          return true;
        },
        fetchImpl: async () => {
          fetchCalled = true;
          return new Response("{}", { status: 200 });
        },
        onUploaded: () => {
          uploadedCalled = true;
        },
      });
      assert.deepEqual(outcome, { status: "stale" });
      assert.equal(verifyCalled, false);
      assert.equal(fetchCalled, false);
      assert.equal(uploadedCalled, false);
    }

    // 2. Session rotates during onEnsureSessionVerified even when verify returns true for NEW session
    {
      const scope = makeScope();
      let fetchCalled = false;
      let uploadedCalled = false;
      const outcome = await executeHeroSlideImageUpload({
        file,
        onBeginSessionScopedAction: () => scope.handle,
        onEnsureSessionVerified: async () => {
          scope.rotateOnly();
          return true;
        },
        fetchImpl: async () => {
          fetchCalled = true;
          return new Response("{}", { status: 200 });
        },
        onUploaded: () => {
          uploadedCalled = true;
        },
      });
      assert.deepEqual(outcome, { status: "stale" });
      assert.equal(fetchCalled, false);
      assert.equal(uploadedCalled, false);
    }

    // 3. Session aborts during fetch -> signal is passed & forwarded, returns stale, no onUploaded
    {
      const scope = makeScope();
      let uploadedCalled = false;
      let sawSignal = false;
      const outcome = await executeHeroSlideImageUpload({
        file,
        onBeginSessionScopedAction: () => scope.handle,
        fetchImpl: async (_input, init) => {
          sawSignal = init?.signal === scope.handle.signal;
          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(init.signal?.reason ?? new DOMException("Aborted", "AbortError"));
            });
            queueMicrotask(() => scope.rotate());
          });
        },
        onUploaded: () => {
          uploadedCalled = true;
        },
      });
      assert.equal(sawSignal, true);
      assert.deepEqual(outcome, { status: "stale" });
      assert.equal(uploadedCalled, false);
    }

    // 4. Session aborts during stalled response body read -> body cancelled, returns stale, no onUploaded
    {
      const scope = makeScope();
      let bodyCancelled = false;
      let uploadedCalled = false;
      const stalledBody = new ReadableStream<Uint8Array>({
        start() {},
        cancel() {
          bodyCancelled = true;
        },
      });
      const outcome = await executeHeroSlideImageUpload({
        file,
        onBeginSessionScopedAction: () => scope.handle,
        fetchImpl: async () => {
          queueMicrotask(() => scope.rotate());
          return new Response(stalledBody, { status: 200 });
        },
        onUploaded: () => {
          uploadedCalled = true;
        },
      });
      assert.deepEqual(outcome, { status: "stale" });
      assert.equal(bodyCancelled, true);
      assert.equal(uploadedCalled, false);
    }

    // 5. Happy path delivers uploaded metadata and invokes onUploaded
    {
      const scope = makeScope();
      let uploaded: { url: string; width?: number; height?: number; sizeBytes?: number } | null =
        null;
      const outcome = await executeHeroSlideImageUpload({
        file,
        onBeginSessionScopedAction: () => scope.handle,
        onEnsureSessionVerified: async () => true,
        fetchImpl: async (_input, init) => {
          assert.equal(init?.signal, scope.handle.signal);
          return new Response(
            JSON.stringify({
              url: "/config/v1/assets/hero_abcdef0123456789",
              width: 1280,
              height: 720,
              sizeBytes: 123456,
            }),
            { status: 200 }
          );
        },
        onUploaded: (meta) => {
          uploaded = meta;
        },
      });
      assert.deepEqual(outcome, {
        status: "uploaded",
        url: "/config/v1/assets/hero_abcdef0123456789",
        width: 1280,
        height: 720,
        sizeBytes: 123456,
      });
      assert.deepEqual(uploaded, {
        url: "/config/v1/assets/hero_abcdef0123456789",
        width: 1280,
        height: 720,
        sizeBytes: 123456,
      });
    }

    // 6. ControlCentreShell passes beginSessionScopedAction to UiConfigurationSection
    const shellSrc = readRepoFile("src/components/control-centre/ControlCentreShell.tsx");
    assert.ok(shellSrc.includes("const beginSessionScopedAction = useCallback("));
    assert.ok(shellSrc.includes("onBeginSessionScopedAction={beginSessionScopedAction}"));
  });

  it("Pass 17: TrafficSection clears persisted focusedServiceId when loaded dataset drops service, without clearing while loading/errored/unavailable", () => {
    function makeService(serviceId: string, requests: number): TrafficServiceStats {
      return {
        serviceId,
        label: serviceId,
        description: `${serviceId} traffic`,
        requests,
        sharePercent: requests > 0 ? 50 : 0,
        successCount: requests,
        errorCount: 0,
        clientErrorCount: 0,
        serverErrorCount: 0,
        errorRatePercent: 0,
        avgLatencyMs: requests > 0 ? 42 : null,
        p95LatencyMs: requests > 0 ? 90 : null,
      };
    }

    function makeOverview(
      services: TrafficServiceStats[],
      overrides?: Partial<TrafficOverview>
    ): TrafficOverview {
      const totalRequests = services.reduce((sum, s) => sum + s.requests, 0);
      return {
        generatedAt: "2026-12-31T15:00:00.000Z",
        lastUpdatedAt: "2026-12-31T15:00:00.000Z",
        environment: "production",
        localEnvironment: "production",
        range: "1h",
        bucketSeconds: 60,
        windowStartAt: "2026-12-31T14:00:00.000Z",
        windowEndAt: "2026-12-31T15:00:00.000Z",
        trackingStartedAt: "2026-12-30T00:00:00.000Z",
        hasPreTrackingGap: false,
        isStale: false,
        dataAvailable: true,
        storageMode: "firestore_hybrid",
        retentionDays: 30,
        summary: {
          totalRequests,
          requestsLastMinute: 1,
          avgRequestsPerMinute5m: 1,
          successfulRequests: totalRequests,
          successRatePercent: 100,
          clientErrorRequests: 0,
          serverErrorRequests: 0,
          errorRequests: 0,
          errorRatePercent: 0,
          excludedInternalRequests: 0,
        },
        statusBreakdown: { "2xx": totalRequests, "3xx": 0, "4xx": 0, "5xx": 0 },
        services,
        excludedBreakdown: [],
        trend: [],
        coverageNote: "",
        downloadsNote: "",
        ...overrides,
      };
    }

    const withAssistant = makeOverview([
      makeService("discovery_catalogue", 12),
      makeService("assistant_ai", 4),
    ]);
    const assistantZeroRequests = makeOverview([
      makeService("discovery_catalogue", 12),
      makeService("assistant_ai", 0),
    ]);
    const assistantRemoved = makeOverview([makeService("discovery_catalogue", 12)]);
    const remoteUnavailable = makeOverview([makeService("discovery_catalogue", 12)], {
      storageMode: "remote_unavailable",
      dataAvailable: false,
    });

    // 1. Focus preserved while service still has requests > 0 in loaded dataset
    assert.equal(
      resolvePersistedFocusedServiceId({
        data: withAssistant,
        loading: false,
        error: null,
        focusedServiceId: "assistant_ai",
      }),
      "assistant_ai"
    );

    // 2. Focus cleared when successfully loaded dataset drops service (0 requests or removed)
    const afterZero = resolvePersistedFocusedServiceId({
      data: assistantZeroRequests,
      loading: false,
      error: null,
      focusedServiceId: "assistant_ai",
    });
    assert.equal(afterZero, null);
    assert.equal(
      resolvePersistedFocusedServiceId({
        data: assistantRemoved,
        loading: false,
        error: null,
        focusedServiceId: "assistant_ai",
      }),
      null
    );
    // Once cleared, a later dataset bringing the service back does not silently re-enable the filter
    assert.equal(
      resolvePersistedFocusedServiceId({
        data: withAssistant,
        loading: false,
        error: null,
        focusedServiceId: afterZero,
      }),
      null
    );

    // 3. Focus preserved while loading, missing data, errored, or remote_unavailable
    assert.equal(
      resolvePersistedFocusedServiceId({
        data: null,
        loading: true,
        error: null,
        focusedServiceId: "assistant_ai",
      }),
      "assistant_ai"
    );
    assert.equal(
      resolvePersistedFocusedServiceId({
        data: assistantRemoved,
        loading: true,
        error: null,
        focusedServiceId: "assistant_ai",
      }),
      "assistant_ai"
    );
    assert.equal(
      resolvePersistedFocusedServiceId({
        data: null,
        loading: false,
        error: null,
        focusedServiceId: "assistant_ai",
      }),
      "assistant_ai"
    );
    assert.equal(
      resolvePersistedFocusedServiceId({
        data: assistantRemoved,
        loading: false,
        error: "Network timeout",
        focusedServiceId: "assistant_ai",
      }),
      "assistant_ai"
    );
    assert.equal(
      resolvePersistedFocusedServiceId({
        data: remoteUnavailable,
        loading: false,
        error: null,
        focusedServiceId: "assistant_ai",
      }),
      "assistant_ai"
    );

    // 4. Wiring check in TrafficSection.tsx
    const trafficSectionSrc = readRepoFile("src/components/control-centre/sections/TrafficSection.tsx");
    assert.ok(
      trafficSectionSrc.includes(
        `const nextPersistedFocusedServiceId = resolvePersistedFocusedServiceId({
    data,
    loading,
    error,
    focusedServiceId,
  });`
      )
    );
    assert.ok(
      trafficSectionSrc.includes(
        `if (nextPersistedFocusedServiceId !== focusedServiceId) {
    setFocusedServiceId(nextPersistedFocusedServiceId);
  }`
      )
    );
  });

  it("Pass 18: bounds Web Lock acquisition, aborts pending sign-out lock waits without blocking sign-in, and aligns SIGN_IN_REQUEST_TIMEOUT_MS with login upstream budget", async () => {
    // 1. SIGN_IN_REQUEST_TIMEOUT_MS exceeds POST /api/auth/login's combined sequential upstream budget (15s + 15s)
    const loginRouteSrc = readRepoFile("src/app/api/auth/login/route.ts");
    const timeoutMatches = Array.from(
      loginRouteSrc.matchAll(/AbortSignal\.timeout\((\d[\d_]*)\)/g),
      (m) => Number(m[1].replaceAll("_", ""))
    );
    assert.equal(timeoutMatches.length, 2, "Expected two sequential upstream timeouts in login route");
    const combinedUpstreamBudgetMs = timeoutMatches.reduce((sum, n) => sum + n, 0);
    assert.equal(combinedUpstreamBudgetMs, 30_000);
    assert.ok(
      SIGN_IN_REQUEST_TIMEOUT_MS > combinedUpstreamBudgetMs,
      `SIGN_IN_REQUEST_TIMEOUT_MS (${SIGN_IN_REQUEST_TIMEOUT_MS}) must exceed ${combinedUpstreamBudgetMs}ms`
    );

    // 2a. Spec-compliant Web Locks mock: signal is passed and aborts with TimeoutError after maxWaitMs
    let seenMode = "";
    let seenSignalAborted = false;
    const specCompliantLocks: SessionAuthLockManager = {
      request(_name, options) {
        seenMode = options.mode;
        return new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => {
              seenSignalAborted = true;
              reject(options.signal?.reason ?? new DOMException("Aborted", "AbortError"));
            },
            { once: true }
          );
        });
      },
    };
    await assert.rejects(
      withSessionAuthLock(async () => "never", {
        locks: specCompliantLocks,
        maxWaitMs: 30,
      }),
      (err: unknown) => err instanceof DOMException && err.name === "TimeoutError"
    );
    assert.equal(seenMode, "exclusive");
    assert.equal(seenSignalAborted, true);

    // 2b. Non-compliant Web Locks mock that ignores signal: still times out promptly and never runs callback
    let stubbornCallbackRan = false;
    let releaseStubbornLock: (() => void) | undefined;
    const stubbornLocks: SessionAuthLockManager = {
      request(_name, _options, cb) {
        return new Promise((resolve, reject) => {
          releaseStubbornLock = () => {
            Promise.resolve()
              .then(() => cb())
              .then(resolve, reject);
          };
        });
      },
    };
    await assert.rejects(
      withSessionAuthLock(
        async () => {
          stubbornCallbackRan = true;
          return "never";
        },
        { locks: stubbornLocks, maxWaitMs: 30 }
      ),
      (err: unknown) => err instanceof DOMException && err.name === "TimeoutError"
    );
    (releaseStubbornLock as (() => void) | undefined)?.();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    assert.equal(stubbornCallbackRan, false, "Timed-out lock request must never invoke its callback");

    // 2c. Acquisition timer is cleared once the lock is granted so longer callbacks complete normally
    const acquiredLocks: SessionAuthLockManager = {
      request(_name, _options, cb) {
        return Promise.resolve(cb());
      },
    };
    const longResult = await withSessionAuthLock(
      async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 80));
        return "ok";
      },
      { locks: acquiredLocks, maxWaitMs: 25 }
    );
    assert.equal(longResult, "ok");

    // 3. performSignOutRequest aborts pending Web Lock wait on manual abort and timeout without blocking subsequent sign-in
    let blockNextLock = true;
    const gatingLocks: SessionAuthLockManager = {
      request(_name, options, cb) {
        if (!blockNextLock) {
          return Promise.resolve(cb());
        }
        return new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(options.signal?.reason ?? new DOMException("Aborted", "AbortError")),
            { once: true }
          );
        });
      },
    };
    const manualSignOut = performSignOutRequest("/api/auth/session", {
      locks: gatingLocks,
      timeoutMs: 5_000,
      maxWaitMs: 5_000,
      fetchImpl: async () => {
        throw new Error("fetch must not run before lock is acquired");
      },
    });
    manualSignOut.abort();
    await assert.rejects(
      manualSignOut.promise,
      (err: unknown) => err instanceof DOMException && err.name === "AbortError"
    );
    assert.equal(hasPendingSignOut(), false);

    const timedSignOut = performSignOutRequest("/api/auth/session", {
      locks: gatingLocks,
      timeoutMs: 30,
      maxWaitMs: 5_000,
      fetchImpl: async () => {
        throw new Error("fetch must not run before lock is acquired");
      },
    });
    await assert.rejects(
      timedSignOut.promise,
      (err: unknown) => err instanceof DOMException && err.name === "TimeoutError"
    );
    assert.equal(hasPendingSignOut(), false);

    blockNextLock = false;
    const signInRes = await performSignInRequest(
      "/api/auth/login",
      { email: "admin@laterbox.test", password: "secret" },
      {
        locks: gatingLocks,
        timeoutMs: 1_000,
        fetchImpl: async () =>
          new Response(JSON.stringify({ ok: true, sessionVersion: 99 }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      }
    );
    assert.equal(signInRes.response.status, 200);
    assert.equal(signInRes.bodyReadInterrupted, false);
  });

  it("aborts stalled IndexedDB tryAcquire promptly, skips callback, and releases late-acquired lease", async () => {
    let resolveLateAcquire: ((v: boolean) => void) | null = null;
    const releasedOwners: string[] = [];
    let callbackRan = false;
    const stallingStore: SessionAuthLeaseStore = {
      tryAcquire: () =>
        new Promise<boolean>((resolve) => {
          resolveLateAcquire = resolve;
        }),
      renew: async () => true,
      release: async (_key, owner) => {
        releasedOwners.push(owner);
      },
    };

    const controller = new AbortController();
    const lockPromise = withSessionAuthLock(
      async () => {
        callbackRan = true;
        return "must-not-run";
      },
      {
        locks: null,
        leaseStore: stallingStore,
        signal: controller.signal,
        maxWaitMs: 5_000,
        txTimeoutMs: 5_000,
      }
    );

    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    controller.abort(new DOMException("Caller aborted", "AbortError"));
    await assert.rejects(
      lockPromise,
      (err: unknown) => err instanceof DOMException && err.name === "AbortError"
    );
    assert.equal(callbackRan, false);
    assert.equal(releasedOwners.length, 0);

    // Late tryAcquire completion must release the orphaned lease without running the callback
    assert.ok(resolveLateAcquire);
    (resolveLateAcquire as (v: boolean) => void)(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    assert.equal(callbackRan, false);
    assert.equal(releasedOwners.length, 1);
    assert.ok(releasedOwners[0].length > 0);
  });
});
