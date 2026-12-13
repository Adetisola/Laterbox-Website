import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildPublishSafeConfigPayload,
  computeFestiveScheduleStatus,
  defaultFestiveExperienceConfig,
  describeSnowIntensityTier,
  isDateInMonthDayWindow,
  isFestiveBackendSupported,
  isValidMonthDay,
  resolveFestiveExperienceConfig,
} from "../control-centre/festive-state.ts";
import { areConfigsEqual, getDirtySections } from "../control-centre/editing-state.ts";
import { summarizePendingConfigChanges } from "../control-centre/publish-summary.ts";
import type { CapabilitiesCatalog, ConfigPayload } from "../control-centre/types.ts";

function makeBaseConfig(): ConfigPayload {
  return {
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
      showBannerInNormalMode: false,
      bannerTone: "success",
    },
    announcements: [],
    features: {},
    ui: { components: [] },
    festiveExperience: defaultFestiveExperienceConfig(),
  };
}

describe("Festive Experience Control Centre helpers", () => {
  it("defaults to disabled with sensible Christmas and New Year defaults", () => {
    const fe = defaultFestiveExperienceConfig();
    assert.equal(fe.enabled, false);
    assert.equal(fe.christmas.enabled, false);
    assert.equal(fe.newYear.enabled, false);
    assert.equal(fe.winterAtmosphere.snowIntensity, 35);
    assert.equal(fe.winterAtmosphere.startMonthDay, "12-18");
    assert.equal(fe.winterAtmosphere.endMonthDay, "01-01");
    assert.equal(fe.newYear.countdown.leadDays, 7);
    assert.equal(fe.newYear.countdown.headerRotationIntervalSeconds, 8);
    assert.equal(fe.newYear.celebration.headlineLine1, "HAPPY");
    assert.equal(fe.newYear.celebration.headlineLine2, "NEW YEAR");
  });

  it("gates festiveExperience safely when connected to an older backend", () => {
    const legacyCatalog: CapabilitiesCatalog = {
      schemaVersion: 1,
      features: [],
      uiComponentTypes: [],
      railIds: [],
      destinations: [],
    };
    const legacyPublished = makeBaseConfig();
    delete legacyPublished.festiveExperience;

    assert.equal(isFestiveBackendSupported(legacyCatalog, legacyPublished), false);

    const draft = makeBaseConfig();
    const safeForLegacy = buildPublishSafeConfigPayload(draft, false);
    assert.equal("festiveExperience" in safeForLegacy, false);

    const stagingCatalog: CapabilitiesCatalog = {
      ...legacyCatalog,
      festiveExperience: { supported: true, campaigns: ["christmas", "newYear"] },
    };
    assert.equal(isFestiveBackendSupported(stagingCatalog, legacyPublished), true);
    const safeForStaging = buildPublishSafeConfigPayload(draft, true);
    assert.equal(safeForStaging.festiveExperience?.enabled, false);
  });

  it("validates MM-DD calendar dates and year-wrapping date windows", () => {
    assert.equal(isValidMonthDay("12-18"), true);
    assert.equal(isValidMonthDay("01-01"), true);
    assert.equal(isValidMonthDay("02-29"), true);
    assert.equal(isValidMonthDay("02-30"), false);
    assert.equal(isValidMonthDay("13-01"), false);
    assert.equal(isValidMonthDay("2026-12-25"), false);

    assert.equal(isDateInMonthDayWindow(12, 18, "12-18", "01-01"), true);
    assert.equal(isDateInMonthDayWindow(12, 31, "12-18", "01-01"), true);
    assert.equal(isDateInMonthDayWindow(1, 1, "12-18", "01-01"), true);
    assert.equal(isDateInMonthDayWindow(1, 2, "12-18", "01-01"), false);
    assert.equal(isDateInMonthDayWindow(12, 17, "12-18", "01-01"), false);
  });

  it("computes overview schedule status for disabled, scheduled, and active dates", () => {
    const disabled = computeFestiveScheduleStatus(defaultFestiveExperienceConfig(), new Date(2026, 11, 25));
    assert.equal(disabled.state, "disabled");

    const enabled = resolveFestiveExperienceConfig({
      enabled: true,
      christmas: { ...defaultFestiveExperienceConfig().christmas, enabled: true },
      newYear: { ...defaultFestiveExperienceConfig().newYear, enabled: true },
    });

    const scheduled = computeFestiveScheduleStatus(enabled, new Date(2026, 10, 10));
    assert.equal(scheduled.state, "scheduled");

    const overlap = computeFestiveScheduleStatus(enabled, new Date(2026, 11, 25, 12, 0, 0));
    assert.equal(overlap.state, "active");
    assert.match(overlap.activeCampaignLabel, /Christmas/);
    assert.match(overlap.activeCampaignLabel, /New Year Countdown/);

    const jan1 = computeFestiveScheduleStatus(enabled, new Date(2027, 0, 1, 9, 0, 0));
    assert.equal(jan1.state, "active");
    assert.equal(jan1.activeCampaignLabel, "New Year Celebration");
  });

  it("tracks dirty sections and produces plain-English publish summaries", () => {
    const pub = makeBaseConfig();
    const draft = structuredClone(pub);
    assert.equal(areConfigsEqual(pub, draft), true);
    assert.equal(getDirtySections(pub, draft).has("festive"), false);

    draft.festiveExperience!.enabled = true;
    draft.festiveExperience!.winterAtmosphere.snowIntensity = 70;
    draft.festiveExperience!.christmas.enabled = true;

    assert.equal(areConfigsEqual(pub, draft), false);
    assert.equal(getDirtySections(pub, draft).has("festive"), true);

    const summary = summarizePendingConfigChanges(pub, draft);
    const festiveItem = summary.find((s) => s.category === "Festive Experience");
    assert.ok(festiveItem);
    assert.match(festiveItem.title, /enabled/i);
    assert.equal(describeSnowIntensityTier(0), "Off (no falling snow)");
    assert.equal(describeSnowIntensityTier(70), "Dense");
  });
});
