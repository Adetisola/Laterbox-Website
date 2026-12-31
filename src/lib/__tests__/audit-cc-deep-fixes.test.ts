import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyMonitorRecommendationToggle } from "../control-centre/version-policy-state.ts";
import type { VersionPolicy } from "../control-centre/types.ts";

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
});
