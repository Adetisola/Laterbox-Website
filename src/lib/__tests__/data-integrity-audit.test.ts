import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessUiComponentCompatibility } from "../control-centre/compatibility.ts";
import {
  formatCatalogSyncActionMessage,
  formatGatewayPercent,
  normalizeEiV3Stats,
} from "../control-centre/ei-metrics.ts";
import {
  describeValidationIssue,
  normalizeAdminApiError,
} from "../control-centre/error-normalization.ts";
import {
  computeFestiveScheduleStatus,
  defaultFestiveExperienceConfig,
  resolveFestiveExperienceConfig,
} from "../control-centre/festive-state.ts";
import { formatWatShortDate } from "../control-centre/format-datetime.ts";
import {
  applyMaintenanceEnabledToggle,
  applyMaintenanceModeSelection,
} from "../control-centre/maintenance-state.ts";
import { summarizePendingConfigChanges } from "../control-centre/publish-summary.ts";
import {
  buildTrafficOverviewPath,
  formatTrafficAxisTick,
  formatTrafficBucketTooltipLabel,
} from "../control-centre/traffic.ts";
import type { ConfigPayload, UiComponentConfig } from "../control-centre/types.ts";

function makeBaseConfig(): ConfigPayload {
  return {
    schemaVersion: 1,
    expiresAt: null,
    general: { minRefreshIntervalSeconds: 900, staleCacheMaxAgeSeconds: 86400 },
    features: { movies_tv_enabled: true },
    maintenance: {
      enabled: false,
      mode: "none",
      title: "",
      message: "",
      allowLocalOfflineAccess: true,
      showBannerInNormalMode: false,
      duration_hours: 0,
      starts_at: null,
      ends_at: null,
      expires_at: null,
    },
    announcements: [],
    versionPolicy: {
      minimumSupportedVersionCode: 0,
      recommendedVersionCode: 0,
      enforcementEnabled: false,
      enforcementMode: "disabled",
      minimumSupportedTag: "",
      recommendedTag: "",
      updateMessage: "",
    },
    ui: { components: [] },
    analytics: { collectionEnabled: true, pausedReason: "" },
    notifications: {
      globalPaused: false,
      pausedReason: "",
      timingPersonalizationEnabled: true,
      moviesTvNotificationsEnabled: true,
      defaultDailyTier3Cap: 2,
      minTier3SpacingSeconds: 21600,
      moviesNudgeCooldownSeconds: 64800,
      fatigueCooldownMultiplier: 1.5,
      minRelevanceThreshold: 0.45,
      maxPendingDeferredPerCategory: 2,
      categoryWeights: {
        movies_tv: 1,
        inbox_digest: 1,
        collections: 1,
        downloads: 1,
        reminders: 1,
        system: 1,
      },
    },
    festiveExperience: defaultFestiveExperienceConfig(),
  };
}

describe("data integrity audit regressions", () => {
  it("normalizes EI V3 nested stats with legacy flat fallbacks", () => {
    const nested = normalizeEiV3Stats(
      {
        storageBackend: "firestore",
        statsScope: "worker_process",
        catalog: {
          totalRecords: 120,
          embeddedRecords: 90,
          enrichedRecords: 80,
          playableVerifiedRecords: 60,
          unavailableRecords: 5,
        },
        catalogSync: {
          status: "completed",
          lastSuccessfulSyncAtMs: 1_765_000_000_000,
        },
        activeCachedUsers: 14,
        activeCachedSnapshots: 22,
      },
      null
    );
    assert.equal(nested.totalCatalogRecords, 120);
    assert.equal(nested.embeddedRecords, 90);
    assert.equal(nested.enrichedRecords, 80);
    assert.equal(nested.playableVerifiedRecords, 60);
    assert.equal(nested.unavailableRecords, 5);
    assert.equal(nested.cachedUsers, 14);
    assert.equal(nested.cachedSnapshots, 22);
    assert.equal(nested.syncStatus, "completed");
    assert.equal(nested.lastCompletedAtMs, 1_765_000_000_000);
    assert.equal(nested.telemetryScope, "worker_process");

    const legacy = normalizeEiV3Stats(
      {
        storageBackend: "in_memory",
        catalogCount: 40,
        catalogEmbeddedCount: 30,
        catalogEnrichedCount: 25,
        catalogVerifiedCount: 15,
        profileCount: 7,
        snapshotCount: 9,
      },
      {
        status: { lastStatus: "ok", lastCompletedAtMs: 1_765_000_123_000 },
        indexStats: { streamUnavailableRecords: 2 },
      }
    );
    assert.equal(legacy.totalCatalogRecords, 40);
    assert.equal(legacy.embeddedRecords, 30);
    assert.equal(legacy.enrichedRecords, 25);
    assert.equal(legacy.playableVerifiedRecords, 15);
    assert.equal(legacy.unavailableRecords, 2);
    assert.equal(legacy.cachedUsers, 7);
    assert.equal(legacy.cachedSnapshots, 9);
    assert.equal(legacy.syncStatus, "ok");
    assert.equal(legacy.lastCompletedAtMs, 1_765_000_123_000);
  });

  it("formats V3 catalog sync responses and gateway percentages honestly", () => {
    assert.match(
      formatCatalogSyncActionMessage({ alreadyRunning: true }),
      /already running/i
    );
    assert.equal(
      formatCatalogSyncActionMessage({
        pagesProcessed: 2,
        titlesDiscovered: 10,
        detailsHydrated: 4,
        enrichedCount: 3,
        embeddedCount: 5,
        streamsVerified: 2,
        stoppedEarlyReason: "budget_reached",
      }),
      "Catalog sync completed (2 pages · 10 discovered · 4 hydrated · 3 enriched · 5 embedded · 2 stream-verified). Stopped early: budget_reached."
    );
    assert.equal(formatCatalogSyncActionMessage({ indexedCount: 8 }), "Catalog sync completed (8 indexed).");

    assert.equal(formatGatewayPercent(0, 0), "—");
    assert.equal(formatGatewayPercent(null, 10), "—");
    assert.equal(formatGatewayPercent(0.5, 10), "50.0%");
    assert.equal(formatGatewayPercent(1.423, 100), "142.3%");
  });

  it("uses WAT calendar date consistently across 23:00Z boundary for multi-day traffic charts", () => {
    const boundaryIso = "2026-12-17T23:00:00Z"; // 2026-12-18 00:00 WAT
    assert.equal(formatWatShortDate(boundaryIso), "Fri, 18 Dec");
    assert.equal(formatTrafficAxisTick(boundaryIso, "7d"), "Fri, 18 Dec");
    assert.equal(formatTrafficBucketTooltipLabel(boundaryIso, "7d"), "Fri, 18 Dec · 12:00 AM WAT");
    assert.equal(buildTrafficOverviewPath("24h", "production", true), "traffic/overview?range=24h&environment=production&refresh=1");
    assert.equal(buildTrafficOverviewPath("24h", "staging", false), "traffic/overview?range=24h&environment=staging");
  });

  it("reports accurate hero_carousel badgeLabel while preserving supported_installed tier at vCode 62", () => {
    const comp: UiComponentConfig = {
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
    const compat62 = assessUiComponentCompatibility(comp, 62);
    assert.equal(compat62.tier, "supported_installed");
    assert.equal(compat62.badgeLabel, "Supported (vCode 62+)");

    const compat61 = assessUiComponentCompatibility(comp, 61);
    assert.equal(compat61.tier, "requires_newer_client");
    assert.equal(compat61.badgeLabel, "Requires vCode 62+");
  });

  it("summarizes maintenance schedule/title diffs, combined notification changes, and sub-minute intervals", () => {
    const pub = makeBaseConfig();
    const draft = structuredClone(pub);

    draft.maintenance.title = "Scheduled Upgrade";
    draft.maintenance.starts_at = "2026-12-20T01:00:00Z";
    draft.notifications!.globalPaused = true;
    draft.notifications!.pausedReason = "Audit pause";
    draft.notifications!.minTier3SpacingSeconds = 1800;
    draft.general.minRefreshIntervalSeconds = 30;
    draft.general.staleCacheMaxAgeSeconds = 172800;

    const summary = summarizePendingConfigChanges(pub, draft);
    const maint = summary.find((s) => s.category === "Maintenance");
    assert.ok(maint);
    assert.match(maint.effect, /Scheduled Upgrade/);
    assert.match(maint.effect, /Schedule window/);

    const notifItems = summary.filter((s) => s.category === "Notifications");
    assert.equal(notifItems.length, 2);
    assert.match(notifItems[0].title, /Pausing proactive notifications/);
    assert.match(notifItems[1].effect, /Min spacing 30m/);

    const settings = summary.find((s) => s.category === "Settings");
    assert.ok(settings);
    assert.match(settings.effect, /every 30s/);
    assert.match(settings.effect, /Stale cache max age/);
  });

  it("handles festive master kill switch, dynamic winter end date, and expired maintenance window cleanup", () => {
    const disabled = computeFestiveScheduleStatus(defaultFestiveExperienceConfig(), new Date(2026, 11, 25));
    assert.equal(disabled.nextEventLabel, "Master kill switch is off");

    const customWinter = resolveFestiveExperienceConfig({
      enabled: true,
      winterAtmosphere: {
        ...defaultFestiveExperienceConfig().winterAtmosphere,
        enabled: true,
        startMonthDay: "12-10",
        endMonthDay: "01-05",
      },
      christmas: { ...defaultFestiveExperienceConfig().christmas, enabled: false },
      newYear: { ...defaultFestiveExperienceConfig().newYear, enabled: true },
    });
    const jan1 = computeFestiveScheduleStatus(customWinter, new Date(2027, 0, 1, 9, 0, 0));
    assert.equal(jan1.nextEventLabel, "Winter ends after 01-05");

    const expiredMaint = {
      ...makeBaseConfig().maintenance,
      enabled: true,
      mode: "partial" as const,
      starts_at: "2020-01-01T00:00:00Z",
      ends_at: "2020-01-02T00:00:00Z",
      expires_at: "2020-01-02T00:00:00Z",
      duration_hours: 24,
    };
    const clearedByMode = applyMaintenanceModeSelection(expiredMaint, "none");
    assert.equal(clearedByMode.starts_at, null);
    assert.equal(clearedByMode.ends_at, null);
    assert.equal(clearedByMode.expires_at, null);
    assert.equal(clearedByMode.duration_hours, 0);

    const clearedByToggle = applyMaintenanceEnabledToggle(expiredMaint, false);
    assert.equal(clearedByToggle.ends_at, null);
    assert.equal(clearedByToggle.enabled, false);
    assert.equal(clearedByToggle.mode, "none");
  });

  it("normalizes dot-indexed Pydantic validation paths to bracket notation", () => {
    const normalized = normalizeAdminApiError(422, {
      detail: [
        { loc: ["body", "announcements", 0, "message"], msg: "Field required" },
        { loc: ["body", "ui", "components", 0, "slides", 1, "heading"], msg: "Too long" },
      ],
    });
    assert.equal(normalized.validationErrors[0].field, "announcements[0].message");
    assert.equal(normalized.validationErrors[1].field, "ui.components[0].slides[1].heading");

    const described = describeValidationIssue({ field: "announcements.0.starts_at", message: "Bad time" });
    assert.equal(described.field, "announcements[0].starts_at");
    assert.equal(described.fieldLabel, "Notice #1 → Start Time");

    const refreshHint = describeValidationIssue({ field: "general.minRefreshIntervalSeconds", message: "Too low" });
    assert.match(refreshHint.fixHint, /15–86400s/);
  });
});
