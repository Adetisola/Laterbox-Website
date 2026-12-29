import assert from "node:assert/strict";
import test from "node:test";
import { computePollBackoffDelayMs } from "../control-centre/error-normalization.ts";
import { summarizePendingConfigChanges } from "../control-centre/publish-summary.ts";
import type { ConfigPayload } from "../control-centre/types.ts";

test("computePollBackoffDelayMs applies exponential backoff on 502 and 504 gateway errors", () => {
  const delay502 = computePollBackoffDelayMs(
    { status: 502, isQuotaError: false },
    0
  );
  const delay504 = computePollBackoffDelayMs(
    { status: 504, isQuotaError: false },
    1
  );
  assert.ok(delay502 >= 15_000);
  assert.ok(delay504 >= 30_000);
  assert.equal(computePollBackoffDelayMs({ status: 400, isQuotaError: false }, 0), 0);
});

test("summarizePendingConfigChanges does not misreport pausedReason-only edits as resuming analytics", () => {
  const base = {
    maintenance: { enabled: false, mode: "none", message: "" },
    features: {},
    announcements: [],
    versionPolicy: {
      minimumSupportedVersionCode: 0,
      recommendedVersionCode: 0,
      enforcementEnabled: false,
      enforcementMode: "disabled",
      updateMessage: "",
      downloadUrl: "",
    },
    ui: { components: [] },
    general: { minRefreshIntervalSeconds: 15, staleCacheMaxAgeSeconds: 604800 },
    analytics: { collectionEnabled: true, pausedReason: "Old note" },
  } as unknown as ConfigPayload;

  const next = {
    ...base,
    analytics: { collectionEnabled: true, pausedReason: "Updated note" },
  } as unknown as ConfigPayload;

  const summary = summarizePendingConfigChanges(base, next);
  const analyticsItem = summary.find((item) => item.category === "Analytics");
  assert.ok(analyticsItem);
  assert.equal(analyticsItem.title, "Updating analytics settings");
  assert.equal(analyticsItem.tone, "neutral");
});
