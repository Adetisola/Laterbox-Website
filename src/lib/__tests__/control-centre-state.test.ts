import assert from "node:assert/strict";
import test from "node:test";
import {
  applyMaintenanceEnabledToggle,
  applyMaintenanceModeSelection,
  formatNoticeVersionRangeShort,
  formatNoticeVersionRangeSummary,
  validateMaintenanceInline,
} from "../control-centre/maintenance-state.ts";
import { summarizePendingConfigChanges } from "../control-centre/publish-summary.ts";
import {
  describeValidationIssue,
  normalizeAdminApiError,
  normalizeThrownError,
} from "../control-centre/error-normalization.ts";
import {
  assessFeatureCompatibility,
  assessUiComponentCompatibility,
  parseVersionCodeFromTag,
} from "../control-centre/compatibility.ts";
import type { FeatureSpec, MaintenanceConfig, UiComponentConfig } from "../control-centre/types.ts";

test("maintenance mode transitions keep enabled and mode consistent without erasing text", () => {
  const initial: MaintenanceConfig = {
    enabled: false,
    mode: "none",
    title: "Planned Upgrade",
    message: "Downloads remain available.",
    allowLocalOfflineAccess: true,
  };

  const partial = applyMaintenanceModeSelection(initial, "partial");
  assert.equal(partial.enabled, true);
  assert.equal(partial.mode, "partial");
  assert.equal(partial.title, "Planned Upgrade");
  assert.equal(partial.message, "Downloads remain available.");
  assert.equal(partial.allowLocalOfflineAccess, true);

  const full = applyMaintenanceModeSelection(partial, "full");
  assert.equal(full.enabled, true);
  assert.equal(full.mode, "full");
  assert.equal(full.title, "Planned Upgrade");

  const none = applyMaintenanceModeSelection(full, "none");
  assert.equal(none.enabled, false);
  assert.equal(none.mode, "none");
  assert.equal(none.title, "Planned Upgrade");

  const toggledOff = applyMaintenanceEnabledToggle(full, false);
  assert.equal(toggledOff.enabled, false);
  assert.equal(toggledOff.mode, "none");
});

test("validateMaintenanceInline catches missing message when active and enabled/mode mismatches", () => {
  const missingMsg: MaintenanceConfig = {
    enabled: true,
    mode: "partial",
    title: "",
    message: "   ",
    allowLocalOfflineAccess: true,
  };
  const errs1 = validateMaintenanceInline(missingMsg);
  assert.equal(errs1.length, 1);
  assert.equal(errs1[0].field, "maintenance.message");

  const normalBannerMissingMsg: MaintenanceConfig = {
    enabled: false,
    mode: "none",
    title: "",
    message: "",
    allowLocalOfflineAccess: true,
    showBannerInNormalMode: true,
  };
  const errsNormal = validateMaintenanceInline(normalBannerMissingMsg);
  assert.equal(errsNormal.length, 1);
  assert.equal(errsNormal[0].field, "maintenance.message");

  const mismatch: MaintenanceConfig = {
    enabled: false,
    mode: "full",
    title: "",
    message: "Maint",
    allowLocalOfflineAccess: true,
  };
  const errs2 = validateMaintenanceInline(mismatch);
  assert.equal(errs2.length, 1);
  assert.equal(errs2[0].field, "maintenance.mode");
});

test("normalizeAdminApiError handles object-valued FastAPI detail, Pydantic arrays, 409 conflicts, and never produces [object Object]", () => {
  const structured422 = normalizeAdminApiError(422, {
    detail: {
      code: "invalid_configuration",
      errors: [
        {
          field: "maintenance.mode",
          message: "maintenance.mode must be 'none' when maintenance.enabled is false.",
        },
      ],
    },
  });
  assert.equal(structured422.code, "invalid_configuration");
  assert.equal(structured422.validationErrors.length, 1);
  assert.ok(!structured422.message.includes("[object Object]"));
  assert.ok(structured422.message.includes("Service Status Mode"));

  const pydantic422 = normalizeAdminApiError(422, {
    detail: [
      {
        loc: ["body", "summary"],
        msg: "String should have at most 240 characters",
      },
    ],
  });
  assert.equal(pydantic422.validationErrors.length, 1);
  assert.equal(pydantic422.validationErrors[0].field, "summary");
  assert.ok(!pydantic422.message.includes("[object Object]"));

  const conflict409 = normalizeAdminApiError(409, { detail: "Revision conflict" });
  assert.equal(conflict409.isConflict, true);

  const objectError = normalizeThrownError({ weird: true });
  assert.ok(!objectError.message.includes("[object Object]"));
});

test("describeValidationIssue maps backend fields to human-readable sections and fix hints", () => {
  const issue = describeValidationIssue({
    field: "maintenance.message",
    message: "Status message is required.",
  });
  assert.equal(issue.section, "maintenance");
  assert.equal(issue.sectionLabel, "Maintenance & Notices");
  assert.equal(issue.fieldLabel, "Status Strip Message");
  assert.ok(issue.fixHint.length > 0);
});

test("compatibility model distinguishes v1.0.61 from v1.0.62+ and reports full hero_carousel support", () => {
  assert.equal(parseVersionCodeFromTag("v1.0.61"), 61);

  const spec: FeatureSpec = {
    key: "ai_assistant_enabled",
    default_enabled: true,
    description: "AI Assistant",
    min_supported_version_code: 62,
    safe_to_disable: true,
    fallback_behaviour: "Hidden",
  };
  const compat61 = assessFeatureCompatibility(spec, 61);
  assert.equal(compat61.tier, "requires_newer_client");

  const compat62 = assessFeatureCompatibility(spec, 62);
  assert.equal(compat62.tier, "supported_installed");

  const heroComp: UiComponentConfig = {
    id: "hero_1",
    type: "hero_carousel",
    surface: "movies",
    visible: true,
    order: 10,
    minVersionCode: 0,
    maxVersionCode: 0,
    railId: null,
    title: "",
    subtitle: "",
    severity: "info",
    dismissible: true,
    maxItems: 8,
    autoAdvanceMs: 6000,
    actionLabel: "",
    actionDestination: "",
  };
  const heroCompat = assessUiComponentCompatibility(heroComp, 62);
  assert.equal(heroCompat.tier, "supported_installed");
});

test("summarizePendingConfigChanges translates feature, maintenance, multi-surface notice, and version edits to plain English", async () => {
  const {
    buildAutoChangeSummaryText,
    formatPublishChangeHeadline,
    summarizePendingConfigChanges,
  } = await import("../control-centre/publish-summary.ts");
  const { MAINTENANCE_MODE_DESCRIPTIONS } = await import("../control-centre/maintenance-state.ts");

  assert.equal(MAINTENANCE_MODE_DESCRIPTIONS.none.label, "Normal Operation");
  assert.equal(MAINTENANCE_MODE_DESCRIPTIONS.partial.label, "Partial Maintenance");
  assert.equal(MAINTENANCE_MODE_DESCRIPTIONS.full.label, "Full Maintenance");

  const published: import("../control-centre/types.ts").ConfigPayload = {
    schemaVersion: 1,
    general: { minRefreshIntervalSeconds: 900, staleCacheMaxAgeSeconds: 86400 },
    features: { ai_assistant_enabled: true, movies_catalogue_enabled: true },
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "",
      allowLocalOfflineAccess: true,
      showBannerInNormalMode: false,
    },
    announcements: [],
    ui: { components: [] },
    versionPolicy: {
      minimumSupportedVersionCode: 62,
      recommendedVersionCode: 64,
      enforcementEnabled: false,
      recommendedTag: "v1.0.64",
      updateMessage: "",
    },
    expiresAt: null,
  };

  const draft: import("../control-centre/types.ts").ConfigPayload = {
    ...published,
    features: { ai_assistant_enabled: false, movies_catalogue_enabled: true },
    maintenance: {
      enabled: true,
      mode: "partial",
      title: "",
      message: "Local downloads remain available.",
      allowLocalOfflineAccess: true,
      showBannerInNormalMode: false,
    },
    announcements: [
      {
        id: "ann_1",
        title: "",
        message: "Streaming will resume at 8 PM.",
        severity: "info",
        surface: "collections",
        surfaces: ["collections", "downloads"],
        dismissible: true,
        actionLabel: "",
        actionDestination: "",
        minVersionCode: 0,
        maxVersionCode: 0,
        enabled: true,
      },
    ],
  };

  const changes = summarizePendingConfigChanges(published, draft);
  assert.equal(changes.length, 3);
  assert.equal(formatPublishChangeHeadline(changes.length), "You're about to publish 3 changes to Laterbox.");
  assert.ok(changes.some((c) => c.category === "Features" && !c.title.includes("ai_assistant_enabled")));
  assert.ok(changes.some((c) => c.category === "Maintenance" && c.title.includes("Partial Maintenance")));
  assert.ok(
    changes.some(
      (c) =>
        c.category === "Announcements" &&
        c.effect.includes("Collections, Downloads") &&
        !c.title.includes("ann_1")
    )
  );

  const summary = buildAutoChangeSummaryText(changes, 7);
  assert.ok(summary.length > 0 && summary.length <= 240);
});

test("areConfigsEqual ignores key ordering and returns true when edits are reverted back to published values", async () => {
  const { areConfigsEqual } = await import("../control-centre/editing-state.ts");
  const base: import("../control-centre/types.ts").ConfigPayload = {
    schemaVersion: 1,
    expiresAt: null,
    general: { minRefreshIntervalSeconds: 900, staleCacheMaxAgeSeconds: 86400 },
    versionPolicy: {
      minimumSupportedVersionCode: 0,
      recommendedVersionCode: 0,
      enforcementEnabled: false,
      recommendedTag: "",
      updateMessage: "",
    },
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "",
      allowLocalOfflineAccess: true,
    },
    announcements: [],
    features: { movies_tv_enabled: true, ai_assistant_enabled: true },
    ui: { components: [] },
  };

  const edited = {
    ...base,
    features: { ai_assistant_enabled: false, movies_tv_enabled: true },
  };
  assert.equal(areConfigsEqual(base, edited), false);

  const reverted = {
    ...edited,
    features: { ai_assistant_enabled: true, movies_tv_enabled: true },
  };
  assert.equal(areConfigsEqual(base, reverted), true);

  const structuredConflict = normalizeAdminApiError(409, {
    detail: {
      code: "revision_conflict",
      message: "Another administrator published newer live settings while you were editing.",
      currentRevision: 5,
    },
  });
  assert.equal(structuredConflict.isConflict, true);
  assert.equal(structuredConflict.code, "revision_conflict");
  assert.ok(structuredConflict.message.includes("Another administrator published newer live settings"));
});

test("formatUtcTimestamp formats timestamps in UTC and publish summaries cover monitor/enforce and analytics pause", async () => {
  const { formatUtcTimestamp } = await import("../control-centre/bff-helpers.ts");
  const { summarizePendingConfigChanges } = await import("../control-centre/publish-summary.ts");

  const formatted = formatUtcTimestamp("2026-11-22T18:30:00Z");
  assert.ok(formatted.includes("UTC"), `Expected UTC timezone in formatted date, got ${formatted}`);

  const base: import("../control-centre/types.ts").ConfigPayload = {
    schemaVersion: 1,
    expiresAt: null,
    general: { minRefreshIntervalSeconds: 900, staleCacheMaxAgeSeconds: 86400 },
    versionPolicy: {
      minimumSupportedVersionCode: 0,
      recommendedVersionCode: 205,
      enforcementEnabled: false,
      enforcementMode: "disabled",
      minimumSupportedTag: "",
      recommendedTag: "v1.0.67",
      updateMessage: "",
    },
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "",
      allowLocalOfflineAccess: true,
    },
    announcements: [],
    features: {},
    ui: { components: [] },
    analytics: { collectionEnabled: true, pausedReason: "" },
  };

  const nextEnforce: import("../control-centre/types.ts").ConfigPayload = {
    ...base,
    versionPolicy: {
      ...base.versionPolicy,
      minimumSupportedVersionCode: 200,
      minimumSupportedTag: "v1.0.66",
      enforcementMode: "enforce",
      enforcementEnabled: true,
    },
    analytics: {
      collectionEnabled: false,
      pausedReason: "Maintenance window",
    },
  };

  const changes = summarizePendingConfigChanges(base, nextEnforce);
  assert.ok(changes.some((c) => c.category === "App Version" && c.tone === "danger" && c.effect.includes("426")));
  assert.ok(changes.some((c) => c.category === "Analytics" && c.effect.includes("Maintenance window")));

  const vpErr = describeValidationIssue({
    field: "versionPolicy.enforcementMode",
    message: "Choose a minimum version.",
  });
  assert.equal(vpErr.section, "version");

  const analyticsErr = describeValidationIssue({
    field: "analytics.pausedReason",
    message: "Too long.",
  });
  assert.equal(analyticsErr.section, "analytics");
});

test("resolveAnalyticsControlPresentation separates published status from unpublished draft edits", async () => {
  const { resolveAnalyticsControlPresentation } = await import(
    "../control-centre/analytics-status.ts"
  );

  // Active live + local unpublished pause -> MUST stay Collecting live and NEVER say Paused globally
  const unpublishedPause = resolveAnalyticsControlPresentation({
    publishedCollectionEnabled: true,
    draftCollectionEnabled: false,
    publishedPausedReason: "",
    draftPausedReason: "Incident check",
  });
  assert.equal(unpublishedPause.liveBadge.label, "Live: Collecting by default");
  assert.equal(unpublishedPause.liveBadge.tone, "success");
  assert.ok(!unpublishedPause.liveBadge.label.includes("Paused globally"));
  assert.equal(unpublishedPause.draftBadge?.label, "Unpublished draft: Pause queued");
  assert.equal(unpublishedPause.isDirty, true);

  // Published pause -> shows Live: Paused globally and no draft badge when clean
  const publishedPause = resolveAnalyticsControlPresentation({
    publishedCollectionEnabled: false,
    draftCollectionEnabled: false,
    publishedPausedReason: "Incident check",
    draftPausedReason: "Incident check",
  });
  assert.equal(publishedPause.liveBadge.label, "Live: Paused globally");
  assert.equal(publishedPause.liveBadge.tone, "warning");
  assert.equal(publishedPause.draftBadge, null);
  assert.equal(publishedPause.isDirty, false);

  // Paused live + local unpublished resume -> still shows Live: Paused globally until published
  const unpublishedResume = resolveAnalyticsControlPresentation({
    publishedCollectionEnabled: false,
    draftCollectionEnabled: true,
    publishedPausedReason: "Incident check",
    draftPausedReason: "",
  });
  assert.equal(unpublishedResume.liveBadge.label, "Live: Paused globally");
  assert.equal(unpublishedResume.draftBadge?.label, "Unpublished draft: Resume queued");
});

test("version-policy mode transitions clear stale fields in disabled, preserve independent monitor toggle, and lock enforce requirements", async () => {
  const {
    applyMonitorRecommendationToggle,
    applyVersionPolicyModeSelection,
    validateVersionPolicyInline,
  } = await import("../control-centre/version-policy-state.ts");

  const releases: import("../control-centre/types.ts").ReleaseCatalogueEntry[] = [
    {
      tagName: "v1.0.67",
      version: "1.0.67",
      versionCode: 205,
      supportsRemoteConfig: true,
      publishedAt: "2026-11-22T00:00:00Z",
      htmlUrl: "https://example.com/v1.0.67",
      isLatest: true,
    },
    {
      tagName: "v1.0.65",
      version: "1.0.65",
      versionCode: 198,
      supportsRemoteConfig: true,
      publishedAt: "2026-11-20T00:00:00Z",
      htmlUrl: "https://example.com/v1.0.65",
      isLatest: false,
    },
  ];
  const latest = { tagName: "v1.0.67", versionCode: 205 };

  const initial: import("../control-centre/types.ts").VersionPolicy = {
    minimumSupportedVersionCode: 0,
    recommendedVersionCode: 0,
    enforcementEnabled: false,
    enforcementMode: "disabled",
    minimumSupportedTag: "",
    recommendedTag: "",
    updateMessage: "Upgrade now",
  };

  // Switch to monitor: fills min, keeps optional rec off until enabled
  const monitor = applyVersionPolicyModeSelection(initial, "monitor", releases, latest);
  assert.equal(monitor.enforcementMode, "monitor");
  assert.equal(monitor.enforcementEnabled, false);
  assert.equal(monitor.minimumSupportedVersionCode, 205);
  assert.equal(monitor.recommendedVersionCode, 0);
  assert.equal(validateVersionPolicyInline(monitor, releases).length, 0);

  // Toggle monitor recommendation on -> populates published release & can toggle back off
  const monitorWithRec = applyMonitorRecommendationToggle(monitor, true, releases, latest);
  assert.equal(monitorWithRec.recommendedVersionCode, 205);
  assert.equal(monitorWithRec.recommendedTag, "v1.0.67");
  const monitorRecOff = applyMonitorRecommendationToggle(monitorWithRec, false, releases, latest);
  assert.equal(monitorRecOff.recommendedVersionCode, 0);
  assert.equal(monitorRecOff.recommendedTag, "");

  // Switch to enforce: requires min & rec; recommendation toggle cannot turn off
  const enforce = applyVersionPolicyModeSelection(monitorRecOff, "enforce", releases, latest);
  assert.equal(enforce.enforcementMode, "enforce");
  assert.equal(enforce.enforcementEnabled, true);
  assert.equal(enforce.minimumSupportedVersionCode, 205);
  assert.equal(enforce.recommendedVersionCode, 205);
  assert.equal(enforce.recommendedTag, "v1.0.67");
  const enforceToggleAttempt = applyMonitorRecommendationToggle(enforce, false, releases, latest);
  assert.equal(enforceToggleAttempt.recommendedVersionCode, 205);

  // Validate catches min > rec
  const invalidMinGtRec = {
    ...enforce,
    minimumSupportedVersionCode: 205,
    minimumSupportedTag: "v1.0.67",
    recommendedVersionCode: 198,
    recommendedTag: "v1.0.65",
  };
  assert.equal(validateVersionPolicyInline(invalidMinGtRec, releases).length, 1);

  // Switch to disabled -> clears stale min and rec version codes and tags cleanly
  const disabled = applyVersionPolicyModeSelection(enforce, "disabled", releases, latest);
  assert.equal(disabled.enforcementMode, "disabled");
  assert.equal(disabled.enforcementEnabled, false);
  assert.equal(disabled.minimumSupportedVersionCode, 0);
  assert.equal(disabled.minimumSupportedTag, "");
  assert.equal(disabled.recommendedVersionCode, 0);
  assert.equal(disabled.recommendedTag, "");
  assert.equal(validateVersionPolicyInline(disabled, releases).length, 0);
});

test("notice version range formatting clearly communicates inclusive Android versionCode limits", () => {
  assert.equal(formatNoticeVersionRangeShort(0, 0), "All builds");
  assert.equal(formatNoticeVersionRangeShort(65, 0), "Builds ≥ 65");
  assert.equal(formatNoticeVersionRangeShort(0, 67), "Builds ≤ 67");
  assert.equal(formatNoticeVersionRangeShort(65, 68), "Builds 65–68");

  assert.match(formatNoticeVersionRangeSummary(0, 67), /includes build 67.*excludes build 68\+/i);
  assert.match(formatNoticeVersionRangeSummary(65, 68), /includes 65 through 68.*excludes build 69\+/i);
  assert.match(formatNoticeVersionRangeSummary(0, 0), /All Android builds/i);
});

test("summarizePendingConfigChanges surfaces updated notice target range cleanly", () => {
  const baseConfig: import("../control-centre/types.ts").ConfigPayload = {
    schemaVersion: 1,
    expiresAt: null,
    general: { minRefreshIntervalSeconds: 300, staleCacheMaxAgeSeconds: 86400 },
    versionPolicy: {
      minimumSupportedVersionCode: 0,
      recommendedVersionCode: 0,
      enforcementEnabled: false,
      enforcementMode: "disabled",
      minimumSupportedTag: "",
      recommendedTag: "",
      updateMessage: "",
    },
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "",
      allowLocalOfflineAccess: true,
      showBannerInNormalMode: false,
    },
    announcements: [
      {
        id: "update-notice",
        title: "Update available",
        message: "Please update to build 68",
        severity: "warning",
        surface: "inbox",
        surfaces: ["inbox", "assistant"],
        dismissible: true,
        actionLabel: "",
        actionDestination: "",
        minVersionCode: 0,
        maxVersionCode: 67,
        enabled: true,
      },
    ],
    features: {},
    ui: { components: [] },
  };
  const updatedConfig: import("../control-centre/types.ts").ConfigPayload = {
    ...baseConfig,
    announcements: [
      {
        ...baseConfig.announcements[0],
        maxVersionCode: 68,
      },
    ],
  };

  const summary = summarizePendingConfigChanges(baseConfig, updatedConfig);
  assert.equal(summary.length, 1);
  assert.equal(summary[0].category, "Announcements");
  assert.match(summary[0].effect, /includes build 68.*excludes build 69\+/i);
});

test("63->72 and 194->206 blocking version policy transitions validate and normalize cleanly", async () => {
  const { normalizeAdminApiError } = await import("../control-centre/error-normalization.ts");
  const { applyVersionPolicyModeSelection, validateVersionPolicyInline } = await import(
    "../control-centre/version-policy-state.ts"
  );

  const releases: import("../control-centre/types.ts").ReleaseCatalogueEntry[] = [
    {
      tagName: "v1.0.72",
      version: "1.0.72",
      versionCode: 206,
      supportsRemoteConfig: true,
      publishedAt: "2026-11-23T00:00:00Z",
      htmlUrl: "https://example.com/v1.0.72",
      isLatest: true,
    },
    {
      tagName: "v1.0.63",
      version: "1.0.63",
      versionCode: 194,
      supportsRemoteConfig: true,
      publishedAt: "2026-11-18T00:00:00Z",
      htmlUrl: "https://example.com/v1.0.63",
      isLatest: false,
    },
  ];
  const latest = { tagName: "v1.0.72", versionCode: 206 };

  const monitorVp: import("../control-centre/types.ts").VersionPolicy = {
    minimumSupportedVersionCode: 194,
    recommendedVersionCode: 206,
    enforcementEnabled: false,
    enforcementMode: "monitor",
    minimumSupportedTag: "v1.0.63",
    recommendedTag: "v1.0.72",
    updateMessage: "",
  };
  const blockingVp = applyVersionPolicyModeSelection(monitorVp, "enforce", releases, latest);
  assert.equal(blockingVp.enforcementMode, "enforce");
  assert.equal(blockingVp.enforcementEnabled, true);
  assert.equal(blockingVp.minimumSupportedVersionCode, 194);
  assert.equal(blockingVp.recommendedVersionCode, 206);
  assert.equal(validateVersionPolicyInline(blockingVp, releases).length, 0);

  const raw63To72 = {
    ...blockingVp,
    minimumSupportedVersionCode: 63,
    recommendedVersionCode: 72,
  };
  assert.equal(validateVersionPolicyInline(raw63To72, []).length, 0);

  const baseConfig: import("../control-centre/types.ts").ConfigPayload = {
    schemaVersion: 1,
    expiresAt: null,
    general: { minRefreshIntervalSeconds: 60, staleCacheMaxAgeSeconds: 86400 },
    versionPolicy: monitorVp,
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "",
      allowLocalOfflineAccess: true,
      showBannerInNormalMode: true,
    },
    announcements: [],
    features: {},
    ui: { components: [] },
  };
  const blockingSummary = summarizePendingConfigChanges(baseConfig, {
    ...baseConfig,
    versionPolicy: blockingVp,
  });
  assert.ok(blockingSummary.length >= 1);

  const err500 = normalizeAdminApiError(500, { detail: "Internal Server Error" });
  assert.equal(err500.status, 500);
  assert.match(err500.message, /Live settings were not modified.*local draft is preserved/i);

  const err504 = normalizeAdminApiError(504, {
    detail: {
      code: "firestore_timeout",
      message: "Firestore publish_draft timed out before completing. No partial changes were committed.",
    },
  });
  assert.equal(err504.status, 504);
  assert.equal(err504.code, "firestore_timeout");
  assert.match(err504.message, /No partial changes were committed/i);
});

test("notice schedule helpers compute expires_at from duration_hours or ends_at and validate ordering", async () => {
  const {
    applyNoticeScheduleUpdate,
    validateMaintenanceInline,
  } = await import("../control-centre/maintenance-state.ts");

  const fixedNow = Date.parse("2026-11-26T10:00:00Z");
  const initial: import("../control-centre/types.ts").MaintenanceConfig = {
    enabled: true,
    mode: "partial",
    title: "",
    message: "Scheduled maintenance",
    allowLocalOfflineAccess: true,
    showBannerInNormalMode: false,
    duration_hours: 0,
    starts_at: null,
    ends_at: null,
    expires_at: null,
  };

  const withDuration = applyNoticeScheduleUpdate(initial, { duration_hours: 2 }, fixedNow);
  assert.equal(withDuration.duration_hours, 2);
  assert.equal(withDuration.expires_at, "2026-11-26T12:00:00Z");

  const withStartAndDuration = applyNoticeScheduleUpdate(
    withDuration,
    { starts_at: "2026-11-26T15:00:00Z" },
    fixedNow
  );
  assert.equal(withStartAndDuration.expires_at, "2026-11-26T17:00:00Z");

  const withInvalidEnds = applyNoticeScheduleUpdate(
    withStartAndDuration,
    { ends_at: "2026-11-26T14:00:00Z" },
    fixedNow
  );
  const errs = validateMaintenanceInline(withInvalidEnds);
  assert.ok(errs.some((e) => e.field === "maintenance.ends_at"));

  const cleared = applyNoticeScheduleUpdate(
    withStartAndDuration,
    { starts_at: null, ends_at: null, duration_hours: 0 },
    fixedNow
  );
  assert.equal(cleared.expires_at, null);
  assert.equal(cleared.duration_hours, 0);
});

test("format-datetime helpers render WAT + browser-local round-trip and isNoticeActiveNow checks schedule windows", async () => {
  const {
    formatDate,
    formatDateTime,
    formatTime,
    getBrowserTimeZoneLabel,
    isoToLagosDateTimeInput,
    lagosDateTimeInputToIso,
  } = await import("../control-centre/format-datetime.ts");
  const {
    formatScheduleSummary,
    isNoticeActiveNow,
    isoToLocalDateTimeInput,
    localDateTimeInputToIso,
  } = await import("../control-centre/maintenance-state.ts");

  // 14:45 UTC = 15:45 WAT (3:45 PM)
  const sampleUtc = "2026-11-26T14:45:00Z";
  const dt = formatDateTime(sampleUtc);
  const tm = formatTime(sampleUtc);
  const d = formatDate(sampleUtc);
  assert.match(dt, /26\s+Nov\s+2026.*3:45/i);
  assert.match(dt, /pm/i);
  assert.match(tm, /3:45.*pm/i);
  assert.match(d, /26\s+Nov\s+2026/);

  // Explicit Lagos helper still round-trips UTC+1, while *Local* round-trips browser local timezone
  assert.equal(isoToLagosDateTimeInput(sampleUtc), "2026-11-26T15:45");
  assert.equal(lagosDateTimeInputToIso("2026-11-26T15:45"), sampleUtc);

  const localInput = isoToLocalDateTimeInput(sampleUtc);
  assert.match(localInput, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.equal(localDateTimeInputToIso(localInput), sampleUtc);

  const summary = formatScheduleSummary({
    starts_at: "2026-11-26T14:45:00Z",
    ends_at: "2026-11-26T16:00:00Z",
    duration_hours: 0,
  });
  assert.ok(summary.includes(getBrowserTimeZoneLabel()));
  assert.ok(summary.startsWith("Starts "));
  assert.ok(summary.includes("Ends "));

  const baseMs = Date.parse("2026-11-27T12:00:00Z");
  assert.equal(
    isNoticeActiveNow(
      { starts_at: "2026-11-27T12:15:00Z", ends_at: "2026-11-27T13:00:00Z" },
      baseMs
    ),
    false
  );
  assert.equal(
    isNoticeActiveNow(
      { starts_at: "2026-11-27T11:45:00Z", expires_at: "2026-11-27T13:00:00Z" },
      baseMs
    ),
    true
  );
  assert.equal(
    isNoticeActiveNow(
      { starts_at: "2026-11-27T10:00:00Z", expires_at: "2026-11-27T11:30:00Z" },
      baseMs
    ),
    false
  );
});

test("getFeaturePresentation and assessFeatureCompatibility handle Experience Intelligence kill-switches", async () => {
  const { getFeaturePresentation, assessFeatureCompatibility } = await import("../control-centre/compatibility.ts");
  const exp = getFeaturePresentation("experience_intelligence_enabled");
  assert.equal(exp.displayName, "Experience Intelligence (On-Device)");
  assert.equal(exp.category, "Discovery & Personalization");

  const gov = getFeaturePresentation("contextual_notification_governor_enabled");
  assert.equal(gov.displayName, "Contextual Notification Governor (Tier-3)");
  assert.equal(gov.category, "Reminders");

  const compat84 = assessFeatureCompatibility(
    {
      key: "experience_intelligence_enabled",
      default_enabled: true,
      description: "On-device intelligence",
      min_supported_version_code: 84,
      safe_to_disable: true,
      fallback_behaviour: "Disables personalized ranking",
    },
    84
  );
  assert.equal(compat84.tier, "supported_installed");
});

test("describeValidationIssue and summarizePendingConfigChanges handle EI 3.0 & Model Gateway policy changes", () => {
  const issue = describeValidationIssue({
    field: "intelligence.dailyTokenBudget",
    message: "Daily token budget exceeds limit.",
  });
  assert.equal(issue.section, "intelligence");
  assert.equal(issue.sectionLabel, "EI 3.0 & Model Gateway");
  assert.equal(issue.fieldLabel, "Daily Token Budget");

  const v3Issue = describeValidationIssue({
    field: "intelligence.catalogSweepPagesPerInvocation",
    message: "Value must be <= 20.",
  });
  assert.equal(v3Issue.fieldLabel, "Catalog Sweep Pages / Sync");

  const baseIntel: import("../control-centre/types.ts").IntelligenceGatewayControlConfig = {
    globalPaused: false,
    pausedReason: "",
    disabledModels: [],
    dailyTokenBudget: 2_000_000,
    monthlyCostBudgetUsd: 50,
    maxRetriesPerModel: 1,
    circuitFailureThreshold: 4,
    circuitCooldownSec: 45,
    projectQuotaCooldownSec: 20,
    taskRoutes: {},
    decision1FitConfidenceMin: 0.55,
    decision1ClassificationConfidenceMin: 0.6,
    eiV3Enabled: true,
    catalogIndexingEnabled: true,
  };

  const published: import("../control-centre/types.ts").ConfigPayload = {
    schemaVersion: 1,
    expiresAt: null,
    general: { minRefreshIntervalSeconds: 900, staleCacheMaxAgeSeconds: 86400 },
    versionPolicy: {
      minimumSupportedVersionCode: 62,
      recommendedVersionCode: 86,
      enforcementEnabled: false,
      recommendedTag: "v1.0.86",
      updateMessage: "",
    },
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "",
      allowLocalOfflineAccess: true,
    },
    announcements: [],
    features: {},
    ui: { components: [] },
    intelligence: baseIntel,
  };

  const pausedDraft: import("../control-centre/types.ts").ConfigPayload = {
    ...published,
    intelligence: {
      ...baseIntel,
      globalPaused: true,
      pausedReason: "Maintenance window",
    },
  };

  const pauseDiff = summarizePendingConfigChanges(published, pausedDraft);
  assert.equal(pauseDiff.length, 1);
  assert.equal(pauseDiff[0].category, "Intelligence");
  assert.equal(pauseDiff[0].tone, "danger");
  assert.ok(pauseDiff[0].effect.includes("Maintenance window"));

  const budgetDraft: import("../control-centre/types.ts").ConfigPayload = {
    ...published,
    intelligence: {
      ...baseIntel,
      dailyTokenBudget: 1_500_000,
      disabledModels: ["gemini-3.5-pro"],
    },
  };
  const budgetDiff = summarizePendingConfigChanges(published, budgetDraft);
  assert.equal(budgetDiff.length, 1);
  assert.equal(budgetDiff[0].category, "Intelligence");
  assert.ok(budgetDiff[0].effect.includes("1,500,000"));
  assert.ok(budgetDiff[0].effect.includes("Disabled models: 1"));

  const v3PausedDraft: import("../control-centre/types.ts").ConfigPayload = {
    ...published,
    intelligence: {
      ...baseIntel,
      eiV3Enabled: false,
    },
  };
  const v3Diff = summarizePendingConfigChanges(published, v3PausedDraft);
  assert.equal(v3Diff.length, 1);
  assert.equal(v3Diff[0].tone, "warning");
  assert.ok(v3Diff[0].effect.includes("EI 3.0 paused"));
});

test("getDirtySections identifies only modified Control Centre sections cleanly", async () => {
  const { getDirtySections } = await import("../control-centre/editing-state.ts");
  const base: import("../control-centre/types.ts").ConfigPayload = {
    schemaVersion: 1,
    expiresAt: null,
    general: { minRefreshIntervalSeconds: 60, staleCacheMaxAgeSeconds: 604800 },
    versionPolicy: {
      minimumSupportedVersionCode: 0,
      recommendedVersionCode: 0,
      enforcementEnabled: false,
      enforcementMode: "disabled",
      recommendedTag: "",
      updateMessage: "",
    },
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "",
      allowLocalOfflineAccess: true,
    },
    announcements: [],
    features: { movies_tv_enabled: true },
    ui: { components: [] },
    analytics: { collectionEnabled: true, pausedReason: "" },
  };

  assert.equal(getDirtySections(base, base).size, 0);

  const modified: import("../control-centre/types.ts").ConfigPayload = {
    ...base,
    features: { movies_tv_enabled: false },
    analytics: { collectionEnabled: false, pausedReason: "Maintenance" },
  };
  const dirty = getDirtySections(base, modified);
  assert.equal(dirty.size, 2);
  assert.ok(dirty.has("features"));
  assert.ok(dirty.has("analytics"));
  assert.ok(!dirty.has("maintenance"));
});

test("maintenance bannerTone is independent of service maintenance mode, defaults safely, and surfaces in publish diff", async () => {
  const {
    BANNER_TONE_OPTIONS,
    applyMaintenanceModeSelection,
    getBannerToneOption,
    resolveBannerTone,
  } = await import("../control-centre/maintenance-state.ts");
  const { areConfigsEqual, getDirtySections } = await import(
    "../control-centre/editing-state.ts"
  );

  // 1. All 4 tones supported; absent/invalid defaults safely to 'success' (Green)
  assert.deepEqual(
    BANNER_TONE_OPTIONS.map((o) => o.id),
    ["success", "info", "warning", "critical"]
  );
  assert.equal(resolveBannerTone(undefined), "success");
  assert.equal(resolveBannerTone(null), "success");
  assert.equal(resolveBannerTone("invalid"), "success");
  assert.equal(resolveBannerTone("WARNING"), "warning");
  assert.equal(getBannerToneOption("critical").label, "Red");
  assert.equal(getBannerToneOption("info").label, "Blue");

  // 2. Switching maintenance mode preserves the saved bannerTone
  const baseMaint: import("../control-centre/types.ts").MaintenanceConfig = {
    enabled: false,
    mode: "none",
    title: "",
    message: "CDN check tonight",
    allowLocalOfflineAccess: true,
    showBannerInNormalMode: true,
    bannerTone: "warning",
  };
  const partialMaint = applyMaintenanceModeSelection(baseMaint, "partial");
  assert.equal(partialMaint.enabled, true);
  assert.equal(partialMaint.mode, "partial");
  assert.equal(partialMaint.bannerTone, "warning");
  const backToNormal = applyMaintenanceModeSelection(partialMaint, "none");
  assert.equal(backToNormal.enabled, false);
  assert.equal(backToNormal.mode, "none");
  assert.equal(backToNormal.bannerTone, "warning");

  // 3. Changing bannerTone alone marks maintenance dirty without enabling maintenance,
  //    and surfaces explicitly in summarizePendingConfigChanges
  const published: import("../control-centre/types.ts").ConfigPayload = {
    schemaVersion: 1,
    expiresAt: null,
    general: { minRefreshIntervalSeconds: 900, staleCacheMaxAgeSeconds: 86400 },
    versionPolicy: {
      minimumSupportedVersionCode: 62,
      recommendedVersionCode: 97,
      enforcementEnabled: false,
      recommendedTag: "v1.0.97",
      updateMessage: "",
    },
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "All streaming providers online.",
      allowLocalOfflineAccess: true,
      showBannerInNormalMode: true,
    },
    announcements: [],
    features: {},
    ui: { components: [] },
  };

  // Explicit 'success' equals omitted bannerTone (no phantom diff)
  const explicitSuccess: import("../control-centre/types.ts").ConfigPayload = {
    ...published,
    maintenance: { ...published.maintenance, bannerTone: "success" },
  };
  assert.equal(areConfigsEqual(published, explicitSuccess), true);

  // Changing to 'critical' stays in Normal Operation (enabled: false, mode: 'none')
  const criticalDraft: import("../control-centre/types.ts").ConfigPayload = {
    ...published,
    maintenance: { ...published.maintenance, bannerTone: "critical" },
  };
  assert.equal(criticalDraft.maintenance.enabled, false);
  assert.equal(criticalDraft.maintenance.mode, "none");
  assert.equal(areConfigsEqual(published, criticalDraft), false);
  assert.ok(getDirtySections(published, criticalDraft).has("maintenance"));

  const diff = summarizePendingConfigChanges(published, criticalDraft);
  assert.equal(diff.length, 1);
  assert.ok(diff[0].title.includes("Red"));
  assert.ok(diff[0].effect.includes("service availability"));
});

test("buildPublishConfirmationBanner verifies readback revision and explains backend vs Android propagation", async () => {
  const { buildPublishConfirmationBanner } = await import("../control-centre/publish-summary.ts");
  const baseRecord: import("../control-centre/types.ts").PublishedConfigRecord = {
    schemaVersion: 1,
    revision: 42,
    publishedAt: "2026-12-15T12:00:00Z",
    publishedByUid: "admin-1",
    publishedByEmail: "admin@laterbox.xyz",
    summary: "Enforce build 98",
    etag: "\"rev-42\"",
    rollbackFromRevision: null,
    config: {
      schemaVersion: 1,
      expiresAt: null,
      general: { minRefreshIntervalSeconds: 60, staleCacheMaxAgeSeconds: 604800 },
      versionPolicy: {
        minimumSupportedVersionCode: 90,
        recommendedVersionCode: 98,
        enforcementEnabled: true,
        enforcementMode: "enforce",
        minimumSupportedTag: "v1.0.90",
        recommendedTag: "v1.0.98",
        updateMessage: "Update required",
      },
      maintenance: {
        enabled: false,
        mode: "none",
        title: "",
        message: "",
        allowLocalOfflineAccess: true,
        showBannerInNormalMode: false,
      },
      announcements: [],
      features: {},
      ui: { components: [] },
    },
  };

  // Verified readback matching published revision -> success banner with propagation window
  const verified = buildPublishConfirmationBanner(baseRecord, baseRecord, {
    publicCacheTtlSec: 45,
    policyCacheTtlSec: 30,
  });
  assert.equal(verified.kind, "success");
  assert.ok(verified.title.includes("#42"));
  assert.ok(verified.text.includes("Enforce (min #90, rec #98)"));
  assert.ok(verified.text.includes("~45s API cache"));
  assert.ok(verified.text.includes("60s foreground refresh"));

  // Missing readback -> warning banner, never falsely claims confirmed live
  const missingReadback = buildPublishConfirmationBanner(baseRecord, null, { publicCacheTtlSec: 45 });
  assert.equal(missingReadback.kind, "warning");
  assert.ok(missingReadback.title.includes("#42"));
  assert.ok(missingReadback.text.includes("could not be reached"));

  // Stale readback returning older revision -> warning banner
  const staleReadback = buildPublishConfirmationBanner(
    baseRecord,
    { ...baseRecord, revision: 41 },
    { publicCacheTtlSec: 45 }
  );
  assert.equal(staleReadback.kind, "warning");
  assert.ok(staleReadback.text.includes("revision #41 instead of #42"));
});




