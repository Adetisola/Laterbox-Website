import { getFeaturePresentation } from "./compatibility.ts";
import { formatSurfaceList } from "./maintenance-state.ts";
import type {
  CapabilitiesCatalog,
  ConfigPayload,
} from "./types.ts";

export interface FriendlyChangeItem {
  category: "Features" | "Maintenance" | "Announcements" | "Home Layout" | "App Version" | "Settings";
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
  if (
    prevMaint.enabled !== nextMaint.enabled ||
    prevMaint.mode !== nextMaint.mode
  ) {
    items.push({
      category: "Maintenance",
      title: `Service status → ${describeMaintenanceModeLabel(nextMaint.mode)}`,
      effect:
        nextMaint.mode === "none"
          ? nextMaint.showBannerInNormalMode
            ? "Restores online services and displays a green announcement strip at the top."
            : "Removes the maintenance strip and restores online streaming and AI."
          : nextMaint.mode === "partial"
          ? "Displays an orange maintenance strip and pauses online streaming & AI while keeping local library features active."
          : "Displays a red maintenance strip across every screen and pauses all online services.",
      tone: nextMaint.mode === "none" ? "success" : nextMaint.mode === "partial" ? "warning" : "danger",
    });
  } else if (
    Boolean(prevMaint.showBannerInNormalMode) !== Boolean(nextMaint.showBannerInNormalMode) ||
    prevMaint.message !== nextMaint.message ||
    prevMaint.allowLocalOfflineAccess !== nextMaint.allowLocalOfflineAccess
  ) {
    items.push({
      category: "Maintenance",
      title: "Top status strip updated",
      effect: nextMaint.message.trim()
        ? `Strip message updated: "${nextMaint.message.trim().slice(0, 60)}${nextMaint.message.trim().length > 60 ? "…" : ""}".`
        : "Updated top status banner display settings.",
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
    if (!prevAnn) {
      items.push({
        category: "Announcements",
        title: `New notice: ${label}`,
        effect: nextAnn.enabled
          ? `Will appear on: ${surfacesLabel}.`
          : "Saved as paused (hidden until enabled).",
        tone: nextAnn.enabled ? "success" : "neutral",
      });
    } else if (JSON.stringify(prevAnn) !== JSON.stringify(nextAnn)) {
      if (prevAnn.enabled !== nextAnn.enabled) {
        items.push({
          category: "Announcements",
          title: `Notice "${label}"`,
          effect: nextAnn.enabled
            ? `Will now be displayed on: ${surfacesLabel}.`
            : "Will be hidden from the app.",
          tone: nextAnn.enabled ? "success" : "warning",
        });
      } else {
        items.push({
          category: "Announcements",
          title: `Updated notice "${label}"`,
          effect: `Notice message or screen targeting updated for: ${surfacesLabel}.`,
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

  // 4. Home Layout changes
  if (JSON.stringify(published.ui) !== JSON.stringify(draft.ui)) {
    const heroComp = draft.ui.components.find((c) => c.type === "hero_carousel");
    const slideCount = heroComp?.slides?.filter((s) => s.enabled).length ?? 0;
    const hasFeatured = draft.ui.components.some(
      (c) => c.type === "featured_callout_card" && c.visible
    );
    items.push({
      category: "Home Layout",
      title: "Movies & TV Home Layout updated",
      effect: `Hero Carousel ${heroComp?.visible === false ? "hidden" : `active (${slideCount} custom slide${slideCount === 1 ? "" : "s"})`}; Featured Card ${hasFeatured ? "visible" : "hidden"}.`,
      tone: "neutral",
    });
  }

  // 5. Version Policy changes
  if (JSON.stringify(published.versionPolicy) !== JSON.stringify(draft.versionPolicy)) {
    const vp = draft.versionPolicy;
    items.push({
      category: "App Version",
      title: vp.enforcementEnabled ? "Required minimum app version updated" : "Update prompt settings updated",
      effect:
        vp.minimumSupportedVersionCode > 0
          ? `Minimum supported build is vCode ${vp.minimumSupportedVersionCode}; recommended is vCode ${vp.recommendedVersionCode}.`
          : `Recommended app build is vCode ${vp.recommendedVersionCode}.`,
      tone: vp.enforcementEnabled ? "warning" : "neutral",
    });
  }

  // 6. General / Timing settings
  if (
    published.general.minRefreshIntervalSeconds !== draft.general.minRefreshIntervalSeconds ||
    published.general.staleCacheMaxAgeSeconds !== draft.general.staleCacheMaxAgeSeconds ||
    (published.expiresAt || null) !== (draft.expiresAt || null)
  ) {
    items.push({
      category: "Settings",
      title: "Refresh & cache timing updated",
      effect: `App checks for updates every ${Math.round(draft.general.minRefreshIntervalSeconds / 60)} min(s) when online.`,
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
