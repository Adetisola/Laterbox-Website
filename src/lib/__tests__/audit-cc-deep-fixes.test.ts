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
  applyRebaseChoiceAtPath,
  formatConflictValuePreview,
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
    assert.ok(reorderResult.conflicts.includes("ui.components[id=movies_hero_carousel].slides"));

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
    const start = shellSrc.indexOf("const clearSessionAndWorkspace = useCallback");
    assert.ok(start >= 0);
    const end = shellSrc.indexOf("}, []);", start);
    assert.ok(end > start);
    const clearBlock = shellSrc.slice(start, end);

    assert.ok(clearBlock.includes("sessionGenerationRef.current += 1;"));
    assert.ok(clearBlock.includes("statusAutoRefreshInFlightRef.current = false;"));
    assert.ok(clearBlock.includes("setValidating(false);"));
    assert.ok(clearBlock.includes("setPublishing(false);"));
    assert.ok(clearBlock.includes("setRollingBackRev(null);"));
    assert.ok(clearBlock.includes("setStatusRefreshing(false);"));
    assert.ok(clearBlock.includes("setSendingTestAlert(false);"));
    assert.ok(clearBlock.includes("setCatalogSyncing(false);"));
    assert.ok(clearBlock.includes("setSigningOut(false);"));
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
    // Confirm loadWorkspace never bumps sessionGenerationRef
    const lwStart = shellSrc.indexOf("const loadWorkspace = useCallback(");
    const lwEnd = shellSrc.indexOf("[clearSessionAndWorkspace]", lwStart);
    assert.ok(lwStart >= 0 && lwEnd > lwStart);
    assert.equal(shellSrc.slice(lwStart, lwEnd).includes("sessionGenerationRef"), false);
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
});
