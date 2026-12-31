import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { areConfigsEqual, getDirtySections } from "../control-centre/editing-state.ts";
import { summarizePendingConfigChanges } from "../control-centre/publish-summary.ts";
import {
  EI_ADVANCED_ROUTING_FIELDS,
  createInitialEiValidationUiState,
  createInitialMaintenanceDisclosureState,
  createInitialVersionMessageDisclosureState,
  reconcileVersionMessageDisclosureState,
  getEiErrorSignature,
  getEiTabForField,
  isMaintenanceAnnouncementDisclosureOpen,
  reconcileEiValidationUiState,
  reconcileMaintenanceDisclosureState,
  setEiAdvancedRoutingOpen,
  setEiValidationTab,
  setMaintenanceAnnouncementDisclosureOpen,
} from "../control-centre/validation-disclosure.ts";
import type { ConfigPayload } from "../control-centre/types.ts";

function makeBaseConfig(recommendLatestRelease?: boolean): ConfigPayload {
  const versionPolicy: ConfigPayload["versionPolicy"] = {
    enforcementEnabled: false,
    enforcementMode: "monitor",
    minimumSupportedVersionCode: 230,
    minimumSupportedTag: "v1.0.95",
    recommendedVersionCode: 236,
    recommendedTag: "v1.1.0",
    updateMessage: "",
  };
  if (recommendLatestRelease !== undefined) {
    versionPolicy.recommendLatestRelease = recommendLatestRelease;
  }
  return {
    general: { appName: "Laterbox", supportEmail: "support@laterbox.xyz" },
    versionPolicy,
    maintenance: {
      enabled: false,
      mode: "none",
      bannerTone: "info",
      title: "",
      message: "",
      ctaLabel: "",
      ctaDestination: "",
      dismissible: true,
      allowOfflineAccess: true,
    },
    analytics: { collectionEnabled: true, pausedReason: "" },
    notifications: {},
    intelligence: {},
    festiveExperience: {},
    announcements: [],
    seasonalCategoryRules: [],
    features: {},
    ui: { components: [] },
  } as unknown as ConfigPayload;
}

test("recommendLatestRelease undefined vs false is normalized in dirty-state and publish summary", () => {
  const published = makeBaseConfig(undefined);
  const draft = makeBaseConfig(false);

  assert.equal(areConfigsEqual(published, draft), true);
  assert.equal(getDirtySections(published, draft).has("version"), false);
  const summary = summarizePendingConfigChanges(published, draft, undefined);
  assert.equal(
    summary.some((item) => item.category === "App Version"),
    false
  );

  const autoDraft = makeBaseConfig(true);
  assert.equal(areConfigsEqual(published, autoDraft), false);
  assert.equal(getDirtySections(published, autoDraft).has("version"), true);
});

test("EI auto-selected Pipeline and Routing tabs persist after validation errors clear on edit", () => {
  // Starts on operations when there are no errors
  const initial = createInitialEiValidationUiState({});
  assert.equal(initial.tab, "operations");
  assert.equal(initial.advancedRoutingOpen, false);

  // Validation fails on a Pipeline field -> switches to pipeline
  const pipelineErrors = {
    "intelligence.catalogSweepPagesPerInvocation": "Must be between 1 and 60",
  };
  const onPipelineError = reconcileEiValidationUiState(initial, pipelineErrors);
  assert.equal(onPipelineError.tab, "pipeline");
  assert.equal(onPipelineError.advancedRoutingOpen, false);

  // First edit clears all validation errors -> MUST stay on pipeline (not snap back to operations)
  const afterPipelineEdit = reconcileEiValidationUiState(onPipelineError, {});
  assert.equal(afterPipelineEdit.tab, "pipeline");

  // User can still switch tabs manually after errors clear
  const switchedToOps = setEiValidationTab(afterPipelineEdit, "operations");
  assert.equal(switchedToOps.tab, "operations");

  // Validation fails on a Routing field -> switches to routing and persists after edit
  const routingErrors = {
    "intelligence.monthlyCostBudgetUsd": "Must be >= 0",
  };
  const onRoutingError = reconcileEiValidationUiState(switchedToOps, routingErrors);
  assert.equal(onRoutingError.tab, "routing");
  const afterRoutingEdit = reconcileEiValidationUiState(onRoutingError, {});
  assert.equal(afterRoutingEdit.tab, "routing");

  // Unrelated section errors do not change the EI error signature or switch tabs
  const unrelatedErrors = { "versionPolicy.updateMessage": "Required" };
  assert.equal(getEiErrorSignature(unrelatedErrors), "");
  assert.equal(reconcileEiValidationUiState(afterRoutingEdit, unrelatedErrors), afterRoutingEdit);
});

test("EI error signature is order-insensitive and covers taskRoutes/disabledModels", () => {
  const sigA = getEiErrorSignature({
    "intelligence.monthlyCostBudgetUsd": "bad",
    "intelligence.catalogSweepPagesPerInvocation": "bad",
  });
  const sigB = getEiErrorSignature({
    "intelligence.catalogSweepPagesPerInvocation": "bad",
    "intelligence.monthlyCostBudgetUsd": "bad",
  });
  assert.equal(sigA, sigB);
  assert.equal(getEiTabForField("intelligence.taskRoutes.compose.primaryModel"), "routing");
  assert.equal(getEiTabForField("intelligence.disabledModels"), "routing");
});

test("EI advanced routing disclosure opens on error, persists after edit, and allows explicit close", () => {
  for (const field of EI_ADVANCED_ROUTING_FIELDS) {
    const initial = createInitialEiValidationUiState({});
    const withErr = reconcileEiValidationUiState(initial, { [field]: "Invalid" });
    assert.equal(withErr.tab, "routing", `expected routing tab for ${field}`);
    assert.equal(withErr.advancedRoutingOpen, true, `expected drawer open for ${field}`);

    // Clearing errors on first edit keeps the drawer open while typing
    const afterEdit = reconcileEiValidationUiState(withErr, {});
    assert.equal(afterEdit.tab, "routing");
    assert.equal(afterEdit.advancedRoutingOpen, true);

    // User can explicitly collapse the drawer afterward
    const manuallyClosed = setEiAdvancedRoutingOpen(afterEdit, false);
    assert.equal(manuallyClosed.advancedRoutingOpen, false);
    assert.equal(reconcileEiValidationUiState(manuallyClosed, {}), manuallyClosed);
  }

  // User can also close the drawer while the error is still present without fighting them
  const errState = createInitialEiValidationUiState({
    "intelligence.maxRetriesPerModel": "Must be 0-4",
  });
  assert.equal(errState.advancedRoutingOpen, true);
  const closedWithErr = setEiAdvancedRoutingOpen(errState, false);
  assert.equal(
    reconcileEiValidationUiState(closedWithErr, {
      "intelligence.maxRetriesPerModel": "Must be 0-4",
    }),
    closedWithErr
  );

  // Re-selecting the validation issue re-opens the drawer
  const reopenedByJump = reconcileEiValidationUiState(
    closedWithErr,
    { "intelligence.maxRetriesPerModel": "Must be 0-4" },
    { field: "intelligence.maxRetriesPerModel", seq: 1 }
  );
  assert.equal(reopenedByJump.tab, "routing");
  assert.equal(reopenedByJump.advancedRoutingOpen, true);
});

test("EI focusRequest selects the exact issue tab even when earlier tabs also have errors", () => {
  const bothErrors = {
    "intelligence.catalogSweepPagesPerInvocation": "Pipeline error",
    "intelligence.maxRetriesPerModel": "Routing advanced error",
  };

  // Mounting from another section with a Routing issue activates Routing immediately
  const mountedOnRouting = createInitialEiValidationUiState(bothErrors, {
    field: "intelligence.maxRetriesPerModel",
    seq: 1,
  });
  assert.equal(mountedOnRouting.tab, "routing");
  assert.equal(mountedOnRouting.advancedRoutingOpen, true);

  // Already mounted with both errors (auto-selected pipeline) -> jumping to Routing selects Routing
  const autoPipeline = createInitialEiValidationUiState(bothErrors);
  assert.equal(autoPipeline.tab, "pipeline");
  const jumpedToRouting = reconcileEiValidationUiState(autoPipeline, bothErrors, {
    field: "intelligence.maxRetriesPerModel",
    seq: 2,
  });
  assert.equal(jumpedToRouting.tab, "routing");
  assert.equal(jumpedToRouting.advancedRoutingOpen, true);

  // Editing clears errors and shell clears focusRequest -> remains on Routing with drawer open
  const afterEdit = reconcileEiValidationUiState(jumpedToRouting, {}, null);
  assert.equal(afterEdit.tab, "routing");
  assert.equal(afterEdit.advancedRoutingOpen, true);

  // Jumping back to Pipeline selects Pipeline
  const jumpedToPipeline = reconcileEiValidationUiState(jumpedToRouting, bothErrors, {
    field: "intelligence.catalogSweepPagesPerInvocation",
    seq: 3,
  });
  assert.equal(jumpedToPipeline.tab, "pipeline");
});

test("Maintenance notice disclosure opens on error, persists after edit, respects user close, and follows focusRequest", () => {
  const announcements = [
    { id: "notice-1", minVersionCode: 0, maxVersionCode: 0 },
    { id: "notice-2", minVersionCode: 200, maxVersionCode: 0 },
  ];

  // notice-1 starts closed; notice-2 starts open due to minVersionCode > 0
  let state = createInitialMaintenanceDisclosureState(announcements, {});
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, announcements[0], false), false);
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, announcements[1], false), true);

  // User explicitly closes notice-2 even though minVersionCode > 0
  state = setMaintenanceAnnouncementDisclosureOpen(state, "notice-2", false);
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, announcements[1], false), false);

  // Validation error on notice-1 title opens notice-1 without re-opening notice-2
  const titleError = { "announcements[0].title": "Title is too long" };
  state = reconcileMaintenanceDisclosureState(state, announcements, titleError);
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, announcements[0], true), true);
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, announcements[1], false), false);

  // First edit clears validation errors -> notice-1 MUST stay open while typing
  state = reconcileMaintenanceDisclosureState(state, announcements, {}, null);
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, announcements[0], false), true);

  // User explicitly closes notice-1 -> stays closed
  state = setMaintenanceAnnouncementDisclosureOpen(state, "notice-1", false);
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, announcements[0], false), false);

  // Validation jump request for announcements[1].actionDestination opens notice-2
  state = reconcileMaintenanceDisclosureState(
    state,
    announcements,
    { "announcements[1].actionDestination": "Invalid URL" },
    { field: "announcements[1].actionDestination", seq: 1 }
  );
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, announcements[1], true), true);

  // Re-closing and re-jumping with a higher seq re-opens the exact notice again
  state = setMaintenanceAnnouncementDisclosureOpen(state, "notice-2", false);
  state = reconcileMaintenanceDisclosureState(
    state,
    announcements,
    { "announcements[1].actionDestination": "Invalid URL" },
    { field: "announcements[1].actionDestination", seq: 2 }
  );
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, announcements[1], true), true);

  // Open state is keyed by announcement id, not array index (survives deleting notice-1)
  const shifted = [announcements[1]];
  assert.equal(isMaintenanceAnnouncementDisclosureOpen(state, shifted[0], false), true);
});


test("version summary ignores property insertion order after normalization", () => {
  const published = makeBaseConfig();
  const draft = makeBaseConfig();
  const { updateMessage, ...rest } = draft.versionPolicy;
  draft.versionPolicy = { ...rest, recommendLatestRelease: false, updateMessage };
  assert.equal(summarizePendingConfigChanges(published, draft, undefined).some((item) => item.category === "App Version"), false);
});

test("version message disclosure persists through validation clearing and reopens for a jump", () => {
  let state = createInitialVersionMessageDisclosureState({});
  assert.equal(state.open, false);
  state = reconcileVersionMessageDisclosureState(state, { "versionPolicy.updateMessage": "Invalid" });
  assert.equal(state.open, true);
  state = reconcileVersionMessageDisclosureState(state, {});
  assert.equal(state.open, true);
  state = { ...state, open: false };
  state = reconcileVersionMessageDisclosureState(state, {}, { field: "versionPolicy.updateMessage", seq: 1 });
  assert.equal(state.open, true);
  assert.equal(createInitialVersionMessageDisclosureState({}).open, false);
});

test("whole announcement errors and focus requests open the correct disclosure", () => {
  const notices = [{ id: "notice", minVersionCode: 0, maxVersionCode: 0 }];
  let state = createInitialMaintenanceDisclosureState(notices, {});
  state = reconcileMaintenanceDisclosureState(state, notices, { "announcements[0]": "Invalid notice" });
  assert.equal(state.openById.notice, true);
  state = setMaintenanceAnnouncementDisclosureOpen(state, "notice", false);
  state = reconcileMaintenanceDisclosureState(state, notices, {}, { field: "announcements[0]", seq: 1 });
  assert.equal(state.openById.notice, true);
});

test("validation controls and focus timer are wired in the rendered sections", () => {
  const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const maintenance = read("components/control-centre/sections/MaintenanceSection.tsx");
  for (const field of ["actionLabel", "dismissible"]) {
    assert.ok(maintenance.includes(`id={\`field-announcements[\${idx}].${field}\`}`));
    assert.ok(maintenance.includes(`htmlFor={\`field-announcements[\${idx}].${field}\`}`));
    assert.ok(maintenance.includes(`field-announcements[\${idx}].${field}-error`));
    assert.ok(maintenance.includes(`inputClassName(Boolean(${field}Err))`));
  }
  assert.ok(maintenance.includes("id={`field-announcements[${idx}]`}"));
  assert.ok(maintenance.includes("{itemErr && <p role=\"alert\""));
  const festive = read("components/control-centre/sections/FestiveExperienceSection.tsx");
  for (const field of ["christmas.greetingStartMonthDay", "christmas.greetingEndMonthDay", "newYear.countdown.leadDays", "newYear.countdown.headerRotationIntervalSeconds"]) {
    assert.ok(festive.includes(`hasError={Boolean(fieldErrors["festiveExperience.${field}"])}`));
  }
  const version = read("components/control-centre/sections/VersionPolicySection.tsx");
  assert.ok(version.includes("|| disclosure.open)"));
  assert.ok(version.includes("if (isAuto) {\n                          closeMessageDisclosure();\n                        }"));
  const shell = read("components/control-centre/ControlCentreShell.tsx");
  assert.ok(shell.includes("focusRequest={validationFocusTarget}"));
  assert.ok(shell.includes("jumpFocusTimerRef.current = window.setTimeout"));
  assert.equal((shell.match(/window.clearTimeout\(jumpFocusTimerRef.current\)/g) ?? []).length, 2);
});
