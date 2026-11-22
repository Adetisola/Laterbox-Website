import assert from "node:assert/strict";
import test from "node:test";
import {
  applyMaintenanceEnabledToggle,
  applyMaintenanceModeSelection,
  validateMaintenanceInline,
} from "../control-centre/maintenance-state.ts";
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

test("validateMaintenanceInline catches missing title and enabled/mode mismatches", () => {
  const missingTitle: MaintenanceConfig = {
    enabled: true,
    mode: "partial",
    title: "   ",
    message: "",
    allowLocalOfflineAccess: true,
  };
  const errs1 = validateMaintenanceInline(missingTitle);
  assert.equal(errs1.length, 1);
  assert.equal(errs1[0].field, "maintenance.title");

  const mismatch: MaintenanceConfig = {
    enabled: false,
    mode: "full",
    title: "Maintenance",
    message: "",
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
  assert.ok(structured422.message.includes("Maintenance Mode"));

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
    field: "maintenance.title",
    message: "Maintenance title is required when enabled.",
  });
  assert.equal(issue.section, "maintenance");
  assert.equal(issue.sectionLabel, "Maintenance & Notices");
  assert.equal(issue.fieldLabel, "Maintenance Banner Title");
  assert.ok(issue.fixHint.length > 0);
});

test("compatibility model distinguishes v1.0.61 from v1.0.62+ and flags partial hero_carousel support", () => {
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
  assert.equal(heroCompat.tier, "partial_client_support");
});

test("summarizePendingConfigChanges translates feature, maintenance, announcement, and version edits to plain English", async () => {
  const {
    buildAutoChangeSummaryText,
    formatPublishChangeHeadline,
    summarizePendingConfigChanges,
  } = await import("../control-centre/publish-summary.ts");
  const { MAINTENANCE_MODE_DESCRIPTIONS } = await import("../control-centre/maintenance-state.ts");

  assert.equal(MAINTENANCE_MODE_DESCRIPTIONS.none.label, "Everything running");
  assert.equal(MAINTENANCE_MODE_DESCRIPTIONS.partial.label, "Pause selected online services");
  assert.equal(MAINTENANCE_MODE_DESCRIPTIONS.full.label, "Full maintenance mode");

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
      title: "Scheduled Streaming Maintenance",
      message: "Local downloads remain available.",
      allowLocalOfflineAccess: true,
    },
    announcements: [
      {
        id: "ann_1",
        title: "Weekend Maintenance",
        message: "Streaming will resume at 8 PM.",
        severity: "info",
        surface: "inbox",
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
  assert.ok(changes.some((c) => c.category === "Maintenance" && c.title.includes("Pause selected online services")));
  assert.ok(changes.some((c) => c.category === "Announcements" && c.title.includes("Weekend Maintenance") && !c.title.includes("ann_1")));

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

