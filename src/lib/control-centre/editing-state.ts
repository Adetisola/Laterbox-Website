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

/**
 * Determines whether a completed workspace reload should replace the local draft.
 * Preserves edits made while the reload was in flight (and dirty drafts unless
 * the caller explicitly requested discarding local changes).
 */
export function shouldReplaceDraftOnWorkspaceLoad(params: {
  startDraftVersion: number;
  currentDraftVersion: number;
  hasExistingDraft: boolean;
  wasDirtyAtStart: boolean;
  discardLocalDraft?: boolean;
}): boolean {
  if (params.currentDraftVersion !== params.startDraftVersion) {
    return false;
  }
  if (!params.hasExistingDraft) {
    return true;
  }
  if (params.discardLocalDraft) {
    return true;
  }
  return !params.wasDirtyAtStart;
}

/**
 * Returns the expected base revision for publishing. Never advances a draft's
 * base revision to a newly fetched live revision without an explicit rebase or discard.
 */
export function resolvePublishExpectedBaseRevision(params: {
  draftBaseRevision: number | null;
  publishedRevision: number;
}): number {
  return params.draftBaseRevision !== null
    ? params.draftBaseRevision
    : params.publishedRevision;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function valuesEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonicalize(a)) === JSON.stringify(canonicalize(b));
}

function mergeThreeWay(
  base: unknown,
  draft: unknown,
  live: unknown,
  path: string,
  conflicts: string[]
): unknown {
  if (valuesEqual(base, draft)) {
    return structuredClone(live);
  }
  if (valuesEqual(base, live) || valuesEqual(draft, live)) {
    return structuredClone(draft);
  }
  if (isPlainRecord(base) && isPlainRecord(draft) && isPlainRecord(live)) {
    const out: Record<string, unknown> = {};
    const keys = new Set([
      ...Object.keys(base),
      ...Object.keys(draft),
      ...Object.keys(live),
    ]);
    for (const key of keys) {
      const hasBase = Object.prototype.hasOwnProperty.call(base, key);
      const hasDraft = Object.prototype.hasOwnProperty.call(draft, key);
      const hasLive = Object.prototype.hasOwnProperty.call(live, key);
      const nextPath = path ? `${path}.${key}` : key;
      const merged = mergeThreeWay(
        hasBase ? base[key] : undefined,
        hasDraft ? draft[key] : undefined,
        hasLive ? live[key] : undefined,
        nextPath,
        conflicts
      );
      if (merged !== undefined) {
        out[key] = merged;
      }
    }
    return out;
  }
  if (path) {
    conflicts.push(path);
  }
  return structuredClone(draft);
}

/**
 * Three-way rebase of a local draft onto a newly published live revision.
 * Preserves unrelated live edits made by other administrators while keeping local edits.
 * Any overlapping field conflicts keep the local draft value and are returned for review.
 */
export function rebaseConfigDraft(
  base: ConfigPayload,
  draft: ConfigPayload,
  live: ConfigPayload
): { rebased: ConfigPayload; conflicts: string[] } {
  const conflicts: string[] = [];
  const rebased = mergeThreeWay(
    normalizeConfigForDiff(base),
    normalizeConfigForDiff(draft),
    normalizeConfigForDiff(live),
    "",
    conflicts
  ) as ConfigPayload;
  return { rebased, conflicts };
}

/**
 * Decides how a rejected validation request should be handled.
 * Auth failures always apply to the current workspace session, while non-auth
 * errors from an older draft generation are ignored.
 */
export function shouldApplyValidationCatchOutcome(params: {
  startWorkspaceSeq: number;
  currentWorkspaceSeq: number;
  startDraftVersion: number;
  currentDraftVersion: number;
  isAuthError: boolean;
}): "auth_clear" | "show_banner" | "ignore" {
  if (params.currentWorkspaceSeq !== params.startWorkspaceSeq) {
    return "ignore";
  }
  if (params.isAuthError) {
    return "auth_clear";
  }
  if (params.currentDraftVersion !== params.startDraftVersion) {
    return "ignore";
  }
  return "show_banner";
}

/**
 * Computes the safe history.go() delta when discarding unsaved changes after Back.
 * Avoids out-of-bounds -2 traversals on directly opened single-entry tabs.
 */
export function resolveDiscardBackDelta(params: {
  isGuarded: boolean;
  historyLength: number;
  navigationCurrentIndex?: number | null;
}): number {
  const { isGuarded, historyLength, navigationCurrentIndex } = params;
  if (typeof navigationCurrentIndex === "number" && Number.isFinite(navigationCurrentIndex)) {
    if (isGuarded) {
      if (navigationCurrentIndex >= 2) return -2;
      if (navigationCurrentIndex === 1) return -1;
      return 0;
    }
    return navigationCurrentIndex >= 1 ? -1 : 0;
  }
  if (isGuarded) {
    if (historyLength >= 3) return -2;
    if (historyLength === 2) return -1;
    return 0;
  }
  return historyLength >= 2 ? -1 : 0;
}

