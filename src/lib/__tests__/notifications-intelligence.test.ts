import assert from "node:assert/strict";
import test from "node:test";
import {
  formatNotificationCategoryLabel,
  getNotificationCategoryStatus,
  getNotificationDomainStatus,
  groupNotificationSuppressions,
} from "../control-centre/notifications.ts";

test("formatNotificationCategoryLabel maps known wire categories and humanizes unknown ones", () => {
  assert.equal(formatNotificationCategoryLabel("inbox_helpful_tip"), "Helpful tip");
  assert.equal(formatNotificationCategoryLabel("movies_new_season"), "New season & episodes");
  assert.equal(formatNotificationCategoryLabel("extraction_failure"), "Extraction failure (Tier 2)");
  assert.equal(formatNotificationCategoryLabel("custom_future_alert"), "Custom Future Alert");
});

test("groupNotificationSuppressions separates policy, toggles, deferrals, and OS blockers with exact totals", () => {
  const breakdown = [
    { reason: "quiet_hours", count: 423 },
    { reason: "feature_disabled", count: 193 },
    { reason: "category_spacing_cooldown", count: 133 },
    { reason: "user_toggle_disabled", count: 119 },
    { reason: "timing_deferred", count: 116 },
    { reason: "os_permission_denied", count: 33 },
    { reason: "low_relevance", count: 15 },
    { reason: "unspecified", count: 2 },
  ];

  const groups = groupNotificationSuppressions(breakdown);
  const byId = new Map(groups.map((g) => [g.group, g]));

  assert.equal(byId.get("policy_suppression")?.count, 423 + 133 + 15);
  assert.equal(byId.get("preference_or_flag")?.count, 193 + 119);
  assert.equal(byId.get("timing_deferral")?.count, 116);
  assert.equal(byId.get("delivery_blocker")?.count, 33);
  assert.equal(byId.get("other")?.count, 2);

  const groupedTotal = groups.reduce((acc, g) => acc + g.count, 0);
  const rawTotal = breakdown.reduce((acc, r) => acc + r.count, 0);
  assert.equal(groupedTotal, rawTotal);

  // Server-provided groups take precedence when present
  const serverGroups = [
    { group: "timing_deferral", label: "Timing deferrals", count: 5, reasons: [{ reason: "timing_deferred", count: 5 }] },
  ];
  assert.deepEqual(groupNotificationSuppressions(breakdown, serverGroups), serverGroups);
});

test("domain and category capability badges mark unimplemented, default-off, and Tier-1 local scopes", () => {
  assert.deepEqual(getNotificationDomainStatus("collections"), { label: "Not implemented", tone: "neutral" });
  assert.deepEqual(getNotificationDomainStatus("reminders"), { label: "Tier-1 local", tone: "info" });
  assert.equal(getNotificationDomainStatus("movies_tv"), null);

  assert.deepEqual(getNotificationCategoryStatus("inbox_helpful_tip"), { label: "Off by default", tone: "info" });
  assert.deepEqual(getNotificationCategoryStatus("manual_link_reminder"), { label: "Tier-1 local", tone: "info" });
  assert.equal(getNotificationCategoryStatus("movies_resume"), null);
});
