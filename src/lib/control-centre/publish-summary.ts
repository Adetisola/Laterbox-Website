import { getFeaturePresentation } from "./compatibility.ts";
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
      return "Everything running";
    case "partial":
      return "Pause selected online services";
    case "full":
      return "Full maintenance mode";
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

  // 2. Maintenance changes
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
          ? "Removes the maintenance banner and restores online streaming and AI."
          : nextMaint.mode === "partial"
          ? "Shows a notice banner and pauses streaming & AI while keeping local reading and Downloads active."
          : "Displays an app-wide maintenance notice and pauses all remote streaming and AI services.",
      tone: nextMaint.mode === "none" ? "success" : nextMaint.mode === "partial" ? "warning" : "danger",
    });
  } else if (
    prevMaint.title !== nextMaint.title ||
    prevMaint.message !== nextMaint.message ||
    prevMaint.allowLocalOfflineAccess !== nextMaint.allowLocalOfflineAccess
  ) {
    items.push({
      category: "Maintenance",
      title: "Maintenance banner details updated",
      effect: nextMaint.title.trim()
        ? `Banner reads "${nextMaint.title.trim()}".`
        : "Updated maintenance message and offline preferences.",
      tone: "neutral",
    });
  }

  // 3. Announcements changes
  const prevAnns = new Map(published.announcements.map((a) => [a.id, a]));
  const nextAnns = new Map(draft.announcements.map((a) => [a.id, a]));
  for (const [id, nextAnn] of nextAnns) {
    const label = nextAnn.title.trim() || "Untitled notice";
    const prevAnn = prevAnns.get(id);
    if (!prevAnn) {
      items.push({
        category: "Announcements",
        title: `New announcement: ${label}`,
        effect: nextAnn.enabled
          ? `Will be shown in ${nextAnn.surface === "movies" ? "Movies & TV" : "Inbox"}.`
          : "Saved as paused (hidden until enabled).",
        tone: nextAnn.enabled ? "success" : "neutral",
      });
    } else if (JSON.stringify(prevAnn) !== JSON.stringify(nextAnn)) {
      if (prevAnn.enabled !== nextAnn.enabled) {
        items.push({
          category: "Announcements",
          title: `Announcement "${label}"`,
          effect: nextAnn.enabled
            ? `Will now be displayed in ${nextAnn.surface === "movies" ? "Movies & TV" : "Inbox"}.`
            : "Will be hidden from the app.",
          tone: nextAnn.enabled ? "success" : "warning",
        });
      } else {
        items.push({
          category: "Announcements",
          title: `Updated announcement "${label}"`,
          effect: `Message or display settings updated for ${nextAnn.surface === "movies" ? "Movies & TV" : "Inbox"}.`,
          tone: "neutral",
        });
      }
    }
  }
  for (const [id, prevAnn] of prevAnns) {
    if (!nextAnns.has(id)) {
      items.push({
        category: "Announcements",
        title: `Removed announcement "${prevAnn.title.trim() || "Untitled notice"}"`,
        effect: "This notice will no longer appear in Laterbox Android.",
        tone: "warning",
      });
    }
  }

  // 4. UI Components changes
  if (JSON.stringify(published.ui) !== JSON.stringify(draft.ui)) {
    const prevCount = published.ui.components.filter((c) => c.visible).length;
    const nextCount = draft.ui.components.filter((c) => c.visible).length;
    items.push({
      category: "Home Layout",
      title: "App layout and cards updated",
      effect:
        prevCount !== nextCount
          ? `Visible layout blocks changed from ${prevCount} to ${nextCount}.`
          : "Updated ordering, labels, or visibility for home screen blocks.",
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
