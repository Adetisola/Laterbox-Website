import { getFeaturePresentation } from "./compatibility.ts";
import { normalizeVersionPolicyForDiff } from "./editing-state.ts";
import {
  formatNoticeVersionRangeSummary,
  formatSurfaceList,
  getBannerToneOption,
  resolveBannerTone,
} from "./maintenance-state.ts";
import type {
  CapabilitiesCatalog,
  ConfigPayload,
} from "./types.ts";

export interface FriendlyChangeItem {
  category:
    | "Features"
    | "Festive Experience"
    | "Maintenance"
    | "Announcements"
    | "Watch Tab Layout"
    | "App Version"
    | "Analytics"
    | "Intelligence"
    | "Notifications"
    | "Settings";
  title: string;
  effect: string;
  tone: "success" | "warning" | "danger" | "neutral";
}

export function formatPublishChangeHeadline(count: number): string {
  if (count <= 0) {
    return "Your settings match what is currently live on Laterbox.";
  }
  if (count === 1) {
    return "You're about to publish 1 change to Laterbox.";
  }
  return `You're about to publish ${count} changes to Laterbox.`;
}

function describeMaintenanceModeLabel(mode: ConfigPayload["maintenance"]["mode"]): string {
  switch (mode) {
    case "none":
      return "Normal Operation";
    case "partial":
      return "Partial Maintenance";
    case "full":
      return "Full Maintenance";
  }
}

function formatDurationSecondsShort(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  if (safe < 3600) {
    const mins = Math.round(safe / 60);
    return `${mins}m`;
  }
  const hrs = Math.floor(safe / 3600);
  const remMins = Math.round((safe % 3600) / 60);
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function summarizePendingConfigChanges(
  published: ConfigPayload | null | undefined,
  draft: ConfigPayload | null | undefined,
  rawDiffLines: string[] = [],
  catalog?: CapabilitiesCatalog | null
): FriendlyChangeItem[] {
  if (!published || !draft) {
    return rawDiffLines.map((line) => ({
      category: "Settings",
      title: "Updated configuration",
      effect: line,
      tone: "neutral",
    }));
  }

  const items: FriendlyChangeItem[] = [];

  // 1. Feature enable/pause changes
  const featureKeys = new Set([
    ...Object.keys(published.features || {}),
    ...Object.keys(draft.features || {}),
  ]);
  for (const key of Array.from(featureKeys).sort()) {
    const prevVal = Boolean(published.features?.[key]);
    const nextVal = Boolean(draft.features?.[key]);
    if (prevVal !== nextVal) {
      const pres = getFeaturePresentation(key);
      const spec = catalog?.features.find((f) => f.key === key);
      items.push({
        category: "Features",
        title: pres.displayName,
        effect: nextVal
          ? "Will be active and available in Laterbox Android."
          : spec?.fallback_behaviour || "Will be paused for Android users.",
        tone: nextVal ? "success" : "warning",
      });
    }
  }

  // 2. Maintenance & status strip changes
  const prevMaint = published.maintenance;
  const nextMaint = draft.maintenance;
  const prevTone = resolveBannerTone(prevMaint.bannerTone);
  const nextTone = resolveBannerTone(nextMaint.bannerTone);
  const nextToneOpt = getBannerToneOption(nextTone);
  const toneChanged = prevTone !== nextTone;

  const scheduleOrMetaChanged =
    (prevMaint.title || "") !== (nextMaint.title || "") ||
    (prevMaint.starts_at || null) !== (nextMaint.starts_at || null) ||
    (prevMaint.ends_at || null) !== (nextMaint.ends_at || null) ||
    (prevMaint.expires_at || null) !== (nextMaint.expires_at || null) ||
    (Number(prevMaint.duration_hours) || 0) !== (Number(nextMaint.duration_hours) || 0);
  if (
    prevMaint.enabled !== nextMaint.enabled ||
    prevMaint.mode !== nextMaint.mode
  ) {
    const extraMaintParts = [
      toneChanged ? `Banner colour: ${nextToneOpt.label.toLowerCase()}.` : null,
      scheduleOrMetaChanged ? "Schedule or banner title updated." : null,
      prevMaint.message !== nextMaint.message && nextMaint.message.trim()
        ? `Message: "${nextMaint.message.trim().slice(0, 60)}${nextMaint.message.trim().length > 60 ? "…" : ""}".`
        : null,
    ].filter(Boolean);
    const baseEffect =
      nextMaint.mode === "none"
        ? nextMaint.showBannerInNormalMode
          ? `Restores online services and displays a ${nextToneOpt.label.toLowerCase()} (${nextToneOpt.semanticLabel}) announcement strip at the top.`
          : "Removes the maintenance strip and restores online streaming and AI."
        : nextMaint.mode === "partial"
        ? "Displays an orange maintenance strip and pauses online streaming & AI while keeping local library features active."
        : "Displays a red maintenance strip across every screen and pauses all online services.";
    items.push({
      category: "Maintenance",
      title: `Service status → ${describeMaintenanceModeLabel(nextMaint.mode)}`,
      effect: extraMaintParts.length > 0 ? `${baseEffect} ${extraMaintParts.join(" ")}` : baseEffect,
      tone: nextMaint.mode === "none" ? "success" : nextMaint.mode === "partial" ? "warning" : "danger",
    });
  } else if (
    Boolean(prevMaint.showBannerInNormalMode) !== Boolean(nextMaint.showBannerInNormalMode) ||
    prevMaint.message !== nextMaint.message ||
    prevMaint.allowLocalOfflineAccess !== nextMaint.allowLocalOfflineAccess ||
    toneChanged ||
    scheduleOrMetaChanged
  ) {
    const onlyToneChanged =
      toneChanged &&
      Boolean(prevMaint.showBannerInNormalMode) === Boolean(nextMaint.showBannerInNormalMode) &&
      prevMaint.message === nextMaint.message &&
      prevMaint.allowLocalOfflineAccess === nextMaint.allowLocalOfflineAccess &&
      !scheduleOrMetaChanged;

    items.push({
      category: "Maintenance",
      title: onlyToneChanged
        ? `Announcement banner colour → ${nextToneOpt.label} (${nextToneOpt.semanticLabel})`
        : "Top status strip updated",
      effect: onlyToneChanged
        ? "Visual emphasis updated only; service availability and maintenance mode remain unchanged."
        : [
            toneChanged
              ? `Banner colour set to ${nextToneOpt.label} (${nextToneOpt.semanticLabel}).`
              : null,
            (prevMaint.title || "") !== (nextMaint.title || "")
              ? `Title set to "${(nextMaint.title || "").trim() || "(cleared)"}".`
              : null,
            (prevMaint.starts_at || null) !== (nextMaint.starts_at || null) ||
            (prevMaint.ends_at || null) !== (nextMaint.ends_at || null) ||
            (prevMaint.expires_at || null) !== (nextMaint.expires_at || null) ||
            (Number(prevMaint.duration_hours) || 0) !== (Number(nextMaint.duration_hours) || 0)
              ? "Schedule window or expiry updated."
              : null,
            nextMaint.message.trim()
              ? `Strip message: "${nextMaint.message.trim().slice(0, 60)}${nextMaint.message.trim().length > 60 ? "…" : ""}".`
              : !scheduleOrMetaChanged
              ? "Updated top status banner display settings."
              : null,
          ]
            .filter(Boolean)
            .join(" "),
      tone: "neutral",
    });
  }

  // 3. Multi-surface notice changes
  const prevAnns = new Map(published.announcements.map((a) => [a.id, a]));
  const nextAnns = new Map(draft.announcements.map((a) => [a.id, a]));
  for (const [id, nextAnn] of nextAnns) {
    const label =
      nextAnn.title.trim() ||
      nextAnn.message.trim().slice(0, 44) ||
      "Untitled notice";
    const surfacesLabel = formatSurfaceList(
      nextAnn.surfaces && nextAnn.surfaces.length > 0 ? nextAnn.surfaces : [nextAnn.surface]
    );
    const prevAnn = prevAnns.get(id);
    const rangeSummary = formatNoticeVersionRangeSummary(
      nextAnn.minVersionCode,
      nextAnn.maxVersionCode
    );
    if (!prevAnn) {
      items.push({
        category: "Announcements",
        title: `New notice: ${label}`,
        effect: nextAnn.enabled
          ? `Will appear on: ${surfacesLabel} (${rangeSummary}).`
          : `Saved as paused (${rangeSummary}).`,
        tone: nextAnn.enabled ? "success" : "neutral",
      });
    } else if (JSON.stringify(prevAnn) !== JSON.stringify(nextAnn)) {
      if (prevAnn.enabled !== nextAnn.enabled) {
        items.push({
          category: "Announcements",
          title: `Notice "${label}"`,
          effect: nextAnn.enabled
            ? `Will now be displayed on: ${surfacesLabel} (${rangeSummary}).`
            : "Will be hidden from the app.",
          tone: nextAnn.enabled ? "success" : "warning",
        });
      } else {
        items.push({
          category: "Announcements",
          title: `Updated notice "${label}"`,
          effect: `Targeting ${surfacesLabel} • ${rangeSummary}.`,
          tone: "neutral",
        });
      }
    }
  }
  for (const [id, prevAnn] of prevAnns) {
    if (!nextAnns.has(id)) {
      const label =
        prevAnn.title.trim() ||
        prevAnn.message.trim().slice(0, 44) ||
        "Untitled notice";
      items.push({
        category: "Announcements",
        title: `Removed notice "${label}"`,
        effect: "This notice will no longer appear in Laterbox Android.",
        tone: "warning",
      });
    }
  }

  // 4. Watch Tab Layout changes
  if (JSON.stringify(published.ui) !== JSON.stringify(draft.ui)) {
    const heroComp = draft.ui.components.find((c) => c.type === "hero_carousel");
    const slideCount = heroComp?.slides?.filter((s) => s.enabled).length ?? 0;
    const hasFeatured = draft.ui.components.some(
      (c) => c.type === "featured_callout_card" && c.visible
    );
    items.push({
      category: "Watch Tab Layout",
      title: "Watch Tab Layout updated",
      effect: `Hero Carousel ${heroComp?.visible === false ? "hidden" : `active (default trending + ${slideCount} appended custom slide${slideCount === 1 ? "" : "s"})`}; Featured Card ${hasFeatured ? "visible" : "hidden"}.`,
      tone: "neutral",
    });
  }

  // 5. Version Policy changes
  if (
    JSON.stringify(normalizeVersionPolicyForDiff(published.versionPolicy)) !==
    JSON.stringify(normalizeVersionPolicyForDiff(draft.versionPolicy))
  ) {
    const vp = draft.versionPolicy;
    const mode = vp.enforcementMode || (vp.enforcementEnabled ? "enforce" : "disabled");
    const minLabel = vp.minimumSupportedTag
      ? `${vp.minimumSupportedTag} (Build ${vp.minimumSupportedVersionCode})`
      : `Build ${vp.minimumSupportedVersionCode}`;
    const auto = mode === "monitor" && vp.recommendLatestRelease;
    const recLabel = vp.recommendedTag
      ? `${vp.recommendedTag} (Build ${vp.recommendedVersionCode})`
      : `Build ${vp.recommendedVersionCode}`;

    if (mode === "enforce" && vp.minimumSupportedVersionCode > 0) {
      items.push({
        category: "App Version",
        title: `Enforcing minimum app version ${vp.minimumSupportedTag || `Build ${vp.minimumSupportedVersionCode}`}`,
        effect: `Android builds below ${minLabel} will immediately receive HTTP 426 Upgrade Required on API requests; builds below ${recLabel} will see a non-dismissible Update Required modal targeting ${recLabel}.`,
        tone: "danger",
      });
    } else if (mode === "monitor" && vp.minimumSupportedVersionCode > 0) {
      items.push({
        category: "App Version",
        title: `Monitoring minimum app version ${vp.minimumSupportedTag || `Build ${vp.minimumSupportedVersionCode}`}`,
        effect: `Logs compatibility telemetry against ${minLabel} without blocking older installs.${auto ? " Older builds see the standard Update Available prompt for the latest production release." : vp.recommendedVersionCode > 0 ? ` Older builds see a dismissible Update Available modal for ${recLabel}.` : " Update prompts are turned off."}`,
        tone: "warning",
      });
    } else {
      items.push({
        category: "App Version",
        title: "Version policy disabled",
        effect: "All app builds are allowed, stale version rules are cleared, and no policy update modal is active.",
        tone: "neutral",
      });
    }
  }

  // 6. Analytics & Data Collection settings
  const prevAnalytics = published.analytics ?? { collectionEnabled: true, pausedReason: "" };
  const nextAnalytics = draft.analytics ?? { collectionEnabled: true, pausedReason: "" };
  const prevCollectionEnabled = prevAnalytics.collectionEnabled ?? true;
  const nextCollectionEnabled = nextAnalytics.collectionEnabled ?? true;
  const analyticsToggleChanged = prevCollectionEnabled !== nextCollectionEnabled;
  const analyticsReasonChanged =
    (prevAnalytics.pausedReason || "") !== (nextAnalytics.pausedReason || "");
  if (analyticsToggleChanged || analyticsReasonChanged) {
    items.push({
      category: "Analytics",
      title: analyticsToggleChanged
        ? nextCollectionEnabled
          ? "Resuming built-in product analytics"
          : "Pausing built-in product analytics globally"
        : "Updating analytics settings",
      effect: analyticsToggleChanged
        ? nextCollectionEnabled
          ? "Android installations and the backend analytics ingestion endpoint will accept standard product and reliability signals."
          : `Pauses analytics ingestion on the backend${nextAnalytics.pausedReason ? ` (${nextAnalytics.pausedReason})` : ""} while keeping all app features running normally.`
        : nextAnalytics.pausedReason
          ? `Updates analytics pause reason (${nextAnalytics.pausedReason}).`
          : "Clears analytics pause reason.",
      tone: analyticsToggleChanged
        ? nextCollectionEnabled
          ? "success"
          : "warning"
        : "neutral",
    });
  }

  // 6b. Experience Intelligence 3.0 & Model Gateway settings
  if (JSON.stringify(published.intelligence ?? null) !== JSON.stringify(draft.intelligence ?? null)) {
    const prevIntel = published.intelligence;
    const nextIntel = draft.intelligence;
    if (Boolean(prevIntel?.globalPaused) !== Boolean(nextIntel?.globalPaused)) {
      const budgetOrModelChanged =
        nextIntel &&
        prevIntel &&
        (prevIntel.eiV3Enabled !== nextIntel.eiV3Enabled ||
          prevIntel.dailyTokenBudget !== nextIntel.dailyTokenBudget ||
          prevIntel.monthlyCostBudgetUsd !== nextIntel.monthlyCostBudgetUsd ||
          JSON.stringify(prevIntel.disabledModels ?? []) !== JSON.stringify(nextIntel.disabledModels ?? []));
      const baseIntelEffect = nextIntel?.globalPaused
        ? `Server-side AI & cloud EI 3.0 model calls will pause immediately${nextIntel.pausedReason ? ` (${nextIntel.pausedReason})` : ""}; Laterbox falls back to deterministic local intelligence.`
        : "Server-side Model Gateway resumes cloud Assistant, EI 3.0 composition, and catalog understanding.";
      items.push({
        category: "Intelligence",
        title: nextIntel?.globalPaused
          ? "Pausing Experience Intelligence 3.0 & Model Gateway"
          : "Resuming Experience Intelligence 3.0 & Model Gateway",
        effect:
          budgetOrModelChanged && nextIntel
            ? `${baseIntelEffect} Also updates policy (daily budget ${nextIntel.dailyTokenBudget.toLocaleString("en-US")} tokens, monthly cap $${nextIntel.monthlyCostBudgetUsd.toFixed(2)}, disabled models: ${nextIntel.disabledModels?.length ?? 0}).`
            : baseIntelEffect,
        tone: nextIntel?.globalPaused ? "danger" : "success",
      });
    } else if (nextIntel) {
      const disabledCount = nextIntel.disabledModels?.length ?? 0;
      const v3State = nextIntel.eiV3Enabled === false ? "EI 3.0 paused" : "EI 3.0 active";
      const catState = nextIntel.catalogIndexingEnabled === false ? "Catalog sync off" : "Catalog sync on";
      items.push({
        category: "Intelligence",
        title: "EI 3.0 & Model Gateway policy updated",
        effect: `${v3State} · ${catState} · Daily budget ${nextIntel.dailyTokenBudget.toLocaleString("en-US")} tokens · Monthly cap $${nextIntel.monthlyCostBudgetUsd.toFixed(2)} · Disabled models: ${disabledCount}.`,
        tone: nextIntel.eiV3Enabled === false ? "warning" : "neutral",
      });
    }
  }

  // 6c. Notification Intelligence policy
  if (JSON.stringify(published.notifications ?? null) !== JSON.stringify(draft.notifications ?? null)) {
    const prevN = published.notifications;
    const nextN = draft.notifications;
    if (nextN) {
      const pauseChanged = Boolean(prevN?.globalPaused) !== Boolean(nextN.globalPaused);
      if (pauseChanged) {
        items.push({
          category: "Notifications",
          title: nextN.globalPaused ? "Pausing proactive notifications" : "Resuming proactive notifications",
          effect: nextN.globalPaused
            ? `Proactive (Tier-3) notifications stop${nextN.pausedReason ? ` (${nextN.pausedReason})` : ""}; user-scheduled reminders and essential alerts are unaffected.`
            : "Proactive notifications resume under the configured relevance, timing, and fatigue limits.",
          tone: nextN.globalPaused ? "warning" : "success",
        });
      }
      const otherNotifChanged =
        !prevN ||
        prevN.defaultDailyTier3Cap !== nextN.defaultDailyTier3Cap ||
        prevN.minTier3SpacingSeconds !== nextN.minTier3SpacingSeconds ||
        prevN.dailyTier3Cap !== nextN.dailyTier3Cap ||
        prevN.dailyMoviesTvCap !== nextN.dailyMoviesTvCap ||
        prevN.dailyInboxCap !== nextN.dailyInboxCap ||
        prevN.minMoviesTvSpacingSeconds !== nextN.minMoviesTvSpacingSeconds ||
        prevN.minInboxSpacingSeconds !== nextN.minInboxSpacingSeconds ||
        prevN.globalAntiBurstSpacingSeconds !== nextN.globalAntiBurstSpacingSeconds ||
        prevN.moviesNudgeCooldownSeconds !== nextN.moviesNudgeCooldownSeconds ||
        prevN.fatigueCooldownMultiplier !== nextN.fatigueCooldownMultiplier ||
        prevN.minRelevanceThreshold !== nextN.minRelevanceThreshold ||
        prevN.maxPendingDeferredPerCategory !== nextN.maxPendingDeferredPerCategory ||
        prevN.timingPersonalizationEnabled !== nextN.timingPersonalizationEnabled ||
        prevN.moviesTvNotificationsEnabled !== nextN.moviesTvNotificationsEnabled ||
        (!pauseChanged && (prevN.pausedReason ?? "") !== (nextN.pausedReason ?? "")) ||
        JSON.stringify(prevN.categoryWeights) !== JSON.stringify(nextN.categoryWeights);
      if (otherNotifChanged) {
        const capLabel =
          nextN.dailyTier3Cap !== undefined ? `${nextN.dailyTier3Cap}` : `${nextN.defaultDailyTier3Cap}`;
        items.push({
          category: "Notifications",
          title: "Notification Intelligence policy updated",
          effect: `Daily proactive cap ${capLabel} · Min spacing ${formatDurationSecondsShort(nextN.minTier3SpacingSeconds)} · Relevance threshold ${nextN.minRelevanceThreshold.toFixed(2)} · Timing personalisation ${nextN.timingPersonalizationEnabled ? "on" : "off"}.`,
          tone: "neutral",
        });
      }
    }
  }

  // 6d. Festive Experience settings
  if (
    JSON.stringify(published.festiveExperience ?? null) !==
    JSON.stringify(draft.festiveExperience ?? null)
  ) {
    const prevFe = published.festiveExperience;
    const nextFe = draft.festiveExperience;
    if (nextFe) {
      if (Boolean(prevFe?.enabled) !== Boolean(nextFe.enabled)) {
        items.push({
          category: "Festive Experience",
          title: nextFe.enabled
            ? "Festive Experience enabled"
            : "Festive Experience disabled",
          effect: nextFe.enabled
            ? `Seasonal campaigns will activate in device-local time (Christmas: ${nextFe.christmas.enabled ? "on" : "off"}, New Year: ${nextFe.newYear.enabled ? "on" : "off"}, snow: ${nextFe.winterAtmosphere.snowIntensity}%).`
            : "All seasonal visuals, headers, and celebratory overlays are turned off globally.",
          tone: nextFe.enabled ? "success" : "warning",
        });
      } else {
        const parts: string[] = [];
        if (JSON.stringify(prevFe?.winterAtmosphere) !== JSON.stringify(nextFe.winterAtmosphere)) {
          parts.push(
            `Winter snow ${nextFe.winterAtmosphere.snowEnabled ? `${nextFe.winterAtmosphere.snowIntensity}%` : "off"} (${nextFe.winterAtmosphere.startMonthDay}–${nextFe.winterAtmosphere.endMonthDay})`
          );
        }
        if (JSON.stringify(prevFe?.christmas) !== JSON.stringify(nextFe.christmas)) {
          parts.push(
            `Christmas ${nextFe.christmas.enabled ? "enabled" : "disabled"} (hat ${nextFe.christmas.santaHatEnabled ? "on" : "off"}, modal ${nextFe.christmas.modal.enabled ? "on" : "off"})`
          );
        }
        if (JSON.stringify(prevFe?.newYear) !== JSON.stringify(nextFe.newYear)) {
          parts.push(
            `New Year ${nextFe.newYear.enabled ? "enabled" : "disabled"} (countdown -${nextFe.newYear.countdown.leadDays}d, fireworks ${nextFe.newYear.celebration.fireworksIntensity}%)`
          );
        }
        items.push({
          category: "Festive Experience",
          title: "Festive campaign settings updated",
          effect: parts.join(" · ") || "Updated seasonal campaign schedules or copy.",
          tone: "neutral",
        });
      }
    }
  }

  // 7. General / Timing settings
  if (
    published.general.minRefreshIntervalSeconds !== draft.general.minRefreshIntervalSeconds ||
    published.general.staleCacheMaxAgeSeconds !== draft.general.staleCacheMaxAgeSeconds ||
    (published.expiresAt || null) !== (draft.expiresAt || null)
  ) {
    const parts: string[] = [];
    if (published.general.minRefreshIntervalSeconds !== draft.general.minRefreshIntervalSeconds) {
      const sec = draft.general.minRefreshIntervalSeconds;
      parts.push(
        `App checks for updates every ${formatDurationSecondsShort(sec)} when online.`
      );
    }
    if (published.general.staleCacheMaxAgeSeconds !== draft.general.staleCacheMaxAgeSeconds) {
      parts.push(
        `Stale cache max age set to ${formatDurationSecondsShort(draft.general.staleCacheMaxAgeSeconds)}.`
      );
    }
    if ((published.expiresAt || null) !== (draft.expiresAt || null)) {
      parts.push(
        draft.expiresAt ? `Config expires at ${draft.expiresAt}.` : "Config expiry cleared."
      );
    }
    items.push({
      category: "Settings",
      title: "Refresh & cache timing updated",
      effect: parts.join(" "),
      tone: "neutral",
    });
  }

  return items;
}

export function buildAutoChangeSummaryText(items: FriendlyChangeItem[], revision: number): string {
  if (items.length === 0) {
    return `Publish revision #${revision}`;
  }
  return items
    .slice(0, 3)
    .map((item) => item.title)
    .join("; ")
    .slice(0, 240);
}
