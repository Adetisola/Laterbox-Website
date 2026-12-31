import assert from "node:assert/strict";
import test from "node:test";
import { areConfigsEqual, getDirtySections } from "../control-centre/editing-state.ts";
import { summarizePendingConfigChanges } from "../control-centre/publish-summary.ts";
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
