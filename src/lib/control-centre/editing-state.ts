import { resolveBannerTone } from "./maintenance-state.ts";
import type { ConfigPayload, MaintenanceConfig } from "./types.ts";

/**
 * Deterministic deep-equality check for normalized Control Centre configurations.
 * Ensures reverting edits back to the live published values returns hasLocalChanges = false.
 */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const entry = record[key];
      if (entry !== undefined) {
        out[key] = canonicalize(entry);
      }
    }
    return out;
  }
  return value;
}

function normalizeMaintenanceForDiff(
  maintenance: MaintenanceConfig | undefined
): MaintenanceConfig | undefined {
  if (!maintenance) return maintenance;
  return {
    ...maintenance,
    bannerTone: resolveBannerTone(maintenance.bannerTone),
  };
}

function normalizeConfigForDiff(config: ConfigPayload): ConfigPayload {
  return {
    ...config,
    maintenance: normalizeMaintenanceForDiff(config.maintenance) ?? config.maintenance,
  };
}

export function areConfigsEqual(
  a: ConfigPayload | null | undefined,
  b: ConfigPayload | null | undefined
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    JSON.stringify(canonicalize(normalizeConfigForDiff(a))) ===
    JSON.stringify(canonicalize(normalizeConfigForDiff(b)))
  );
}

export function getDirtySections(
  published: ConfigPayload | null | undefined,
  draft: ConfigPayload | null | undefined
): Set<string> {
  const dirty = new Set<string>();
  if (!published || !draft) return dirty;
  const eq = (x: unknown, y: unknown) =>
    JSON.stringify(canonicalize(x)) === JSON.stringify(canonicalize(y));

  if (!eq(published.features, draft.features)) dirty.add("features");
  if (
    !eq(
      normalizeMaintenanceForDiff(published.maintenance),
      normalizeMaintenanceForDiff(draft.maintenance)
    ) ||
    !eq(published.announcements, draft.announcements)
  ) {
    dirty.add("maintenance");
  }
  if (!eq(published.ui, draft.ui)) dirty.add("ui");
  if (!eq(published.versionPolicy, draft.versionPolicy)) dirty.add("version");
  if (!eq(published.analytics, draft.analytics)) dirty.add("analytics");
  if (!eq(published.intelligence, draft.intelligence)) dirty.add("intelligence");
  if (!eq(published.notifications, draft.notifications)) dirty.add("notifications");
  if (!eq(published.festiveExperience, draft.festiveExperience)) dirty.add("festive");
  if (!eq(published.general, draft.general) || !eq(published.expiresAt, draft.expiresAt)) {
    dirty.add("application");
  }
  return dirty;
}

