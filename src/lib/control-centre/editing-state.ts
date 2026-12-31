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

const ARRAY_ID_KEYS = ["id", "key", "slideId", "componentId"] as const;
const MISSING = Symbol("MISSING");

function findUniqueArrayIdKey(
  base: unknown[],
  draft: unknown[],
  live: unknown[]
): string | null {
  const allArrays = [base, draft, live];
  if (allArrays.every((arr) => arr.length === 0)) {
    return null;
  }
  for (const idKey of ARRAY_ID_KEYS) {
    let valid = true;
    for (const arr of allArrays) {
      const seen = new Set<string>();
      for (const item of arr) {
        if (!isPlainRecord(item)) {
          valid = false;
          break;
        }
        const rawId = item[idKey];
        if (typeof rawId !== "string" || rawId.trim().length === 0) {
          valid = false;
          break;
        }
        if (seen.has(rawId)) {
          valid = false;
          break;
        }
        seen.add(rawId);
      }
      if (!valid) break;
    }
    if (valid) return idKey;
  }
  return null;
}

function indexById(arr: unknown[], idKey: string): {
  ids: string[];
  map: Map<string, Record<string, unknown>>;
} {
  const ids: string[] = [];
  const map = new Map<string, Record<string, unknown>>();
  for (const entry of arr) {
    const rec = entry as Record<string, unknown>;
    const id = rec[idKey] as string;
    ids.push(id);
    map.set(id, rec);
  }
  return { ids, map };
}

function mergeKeyedArrays(
  base: unknown[],
  draft: unknown[],
  live: unknown[],
  idKey: string,
  path: string,
  conflicts: string[]
): unknown[] {
  const baseIdx = indexById(base, idKey);
  const draftIdx = indexById(draft, idKey);
  const liveIdx = indexById(live, idKey);

  const allIds = new Set([...baseIdx.ids, ...draftIdx.ids, ...liveIdx.ids]);
  const mergedMap = new Map<string, unknown>();

  for (const id of allIds) {
    const inBase = baseIdx.map.has(id);
    const inDraft = draftIdx.map.has(id);
    const inLive = liveIdx.map.has(id);
    const itemPath = path ? `${path}[${idKey}=${id}]` : `[${idKey}=${id}]`;

    if (inBase && inDraft && inLive) {
      mergedMap.set(
        id,
        mergeThreeWay(
          baseIdx.map.get(id),
          draftIdx.map.get(id),
          liveIdx.map.get(id),
          itemPath,
          conflicts
        )
      );
    } else if (inBase && !inDraft && inLive) {
      // Draft deleted item; conflict if live also modified it
      if (!valuesEqual(baseIdx.map.get(id), liveIdx.map.get(id))) {
        conflicts.push(itemPath);
      }
    } else if (inBase && inDraft && !inLive) {
      // Live deleted item; conflict if draft also modified it
      if (!valuesEqual(baseIdx.map.get(id), draftIdx.map.get(id))) {
        conflicts.push(itemPath);
        mergedMap.set(id, structuredClone(draftIdx.map.get(id)));
      }
    } else if (!inBase && inDraft && !inLive) {
      mergedMap.set(id, structuredClone(draftIdx.map.get(id)));
    } else if (!inBase && !inDraft && inLive) {
      mergedMap.set(id, structuredClone(liveIdx.map.get(id)));
    } else if (!inBase && inDraft && inLive) {
      const draftItem = draftIdx.map.get(id);
      const liveItem = liveIdx.map.get(id);
      if (!valuesEqual(draftItem, liveItem)) {
        conflicts.push(itemPath);
      }
      mergedMap.set(id, structuredClone(draftItem));
    }
  }

  // Merge ordering of surviving items while preserving unrelated additions/reorders
  const draftExistingOrder = baseIdx.ids.filter((id) => draftIdx.map.has(id));
  const draftNewOrder = draftIdx.ids.filter((id) => baseIdx.map.has(id));
  const draftReorderedExisting = !valuesEqual(draftExistingOrder, draftNewOrder);

  const liveExistingOrder = baseIdx.ids.filter((id) => liveIdx.map.has(id));
  const liveNewOrder = liveIdx.ids.filter((id) => baseIdx.map.has(id));
  const liveReorderedExisting = !valuesEqual(liveExistingOrder, liveNewOrder);

  const draftAddedIds = draftIdx.ids.filter((id) => !baseIdx.map.has(id));
  const liveAddedIds = liveIdx.ids.filter((id) => !baseIdx.map.has(id));

  let orderedIds: string[];
  if (draftReorderedExisting && liveReorderedExisting) {
    const sharedDraft = draftIdx.ids.filter(
      (id) => baseIdx.map.has(id) && liveIdx.map.has(id)
    );
    const sharedLive = liveIdx.ids.filter(
      (id) => baseIdx.map.has(id) && draftIdx.map.has(id)
    );
    if (!valuesEqual(sharedDraft, sharedLive) && path && !conflicts.includes(path)) {
      conflicts.push(path);
    }
    orderedIds = [...draftIdx.ids, ...liveIdx.ids];
  } else if (draftReorderedExisting) {
    orderedIds = [...draftIdx.ids, ...liveIdx.ids];
  } else if (liveReorderedExisting) {
    orderedIds = [...liveIdx.ids, ...draftIdx.ids];
  } else if (liveAddedIds.length === 0 && draftAddedIds.length > 0) {
    orderedIds = [...draftIdx.ids, ...liveIdx.ids];
  } else {
    orderedIds = [...liveIdx.ids, ...draftIdx.ids];
  }

  const out: unknown[] = [];
  const emitted = new Set<string>();
  for (const id of orderedIds) {
    if (emitted.has(id) || !mergedMap.has(id)) continue;
    emitted.add(id);
    out.push(mergedMap.get(id));
  }
  return out;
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
  if (Array.isArray(base) && Array.isArray(draft) && Array.isArray(live)) {
    const idKey = findUniqueArrayIdKey(base, draft, live);
    if (idKey) {
      return mergeKeyedArrays(base, draft, live, idKey, path, conflicts);
    }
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

type ConflictPathToken =
  | { type: "key"; key: string }
  | { type: "item"; idKey: string; idValue: string };

function parseConflictPath(path: string): ConflictPathToken[] {
  const tokens: ConflictPathToken[] = [];
  let i = 0;
  while (i < path.length) {
    if (path[i] === ".") {
      i += 1;
      continue;
    }
    if (path[i] === "[") {
      const close = path.indexOf("]", i + 1);
      if (close < 0) break;
      const inner = path.slice(i + 1, close);
      const eq = inner.indexOf("=");
      if (eq > 0) {
        tokens.push({
          type: "item",
          idKey: inner.slice(0, eq),
          idValue: inner.slice(eq + 1),
        });
      }
      i = close + 1;
      continue;
    }
    let end = i;
    while (end < path.length && path[end] !== "." && path[end] !== "[") {
      end += 1;
    }
    const key = path.slice(i, end);
    if (key) tokens.push({ type: "key", key });
    i = end;
  }
  return tokens;
}

function getValueAtTokens(root: unknown, tokens: ConflictPathToken[]): unknown {
  let curr: unknown = root;
  for (const token of tokens) {
    if (token.type === "key") {
      if (!isPlainRecord(curr) || !Object.prototype.hasOwnProperty.call(curr, token.key)) {
        return MISSING;
      }
      curr = curr[token.key];
    } else {
      if (!Array.isArray(curr)) return MISSING;
      const found = curr.find(
        (entry) => isPlainRecord(entry) && entry[token.idKey] === token.idValue
      );
      if (found === undefined) return MISSING;
      curr = found;
    }
  }
  return curr;
}

function findInsertIndexFromSource(
  targetArr: unknown[],
  sourceArr: unknown,
  idKey: string,
  idValue: string
): number {
  if (!Array.isArray(sourceArr)) return targetArr.length;
  const sourceIdx = sourceArr.findIndex(
    (entry) => isPlainRecord(entry) && entry[idKey] === idValue
  );
  if (sourceIdx < 0) return targetArr.length;
  for (let i = sourceIdx + 1; i < sourceArr.length; i += 1) {
    const nextItem = sourceArr[i];
    if (!isPlainRecord(nextItem)) continue;
    const nextId = nextItem[idKey];
    const targetPos = targetArr.findIndex(
      (entry) => isPlainRecord(entry) && entry[idKey] === nextId
    );
    if (targetPos >= 0) return targetPos;
  }
  return targetArr.length;
}

/**
 * Applies the live value at the specified rebase conflict path onto a draft config.
 * Supports dot-separated object keys, `[idKey=value]` keyed array items, item
 * restoration/removal, and whole-array replacements.
 */
export function applyRebaseChoiceAtPath(
  draft: ConfigPayload,
  live: ConfigPayload,
  path: string
): ConfigPayload {
  const tokens = parseConflictPath(path);
  if (tokens.length === 0) return draft;
  const liveNorm = normalizeConfigForDiff(live);
  const liveValue = getValueAtTokens(liveNorm, tokens);
  const next = structuredClone(normalizeConfigForDiff(draft));

  let parent: unknown = next;
  let liveParent: unknown = liveNorm;
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const token = tokens[i];
    if (token.type === "key") {
      if (!isPlainRecord(parent)) return draft;
      if (!Object.prototype.hasOwnProperty.call(parent, token.key)) {
        return draft;
      }
      parent = parent[token.key];
      liveParent =
        isPlainRecord(liveParent) && Object.prototype.hasOwnProperty.call(liveParent, token.key)
          ? liveParent[token.key]
          : MISSING;
    } else {
      if (!Array.isArray(parent)) return draft;
      const found = parent.find(
        (entry) => isPlainRecord(entry) && entry[token.idKey] === token.idValue
      );
      if (!found) return draft;
      parent = found;
      liveParent = Array.isArray(liveParent)
        ? (liveParent.find(
            (entry) => isPlainRecord(entry) && entry[token.idKey] === token.idValue
          ) ?? MISSING)
        : MISSING;
    }
  }

  const last = tokens[tokens.length - 1];
  if (last.type === "key") {
    if (!isPlainRecord(parent)) return draft;
    if (liveValue === MISSING) {
      delete parent[last.key];
    } else {
      parent[last.key] = structuredClone(liveValue);
    }
    return next;
  }

  if (!Array.isArray(parent)) return draft;
  const existingIdx = parent.findIndex(
    (entry) => isPlainRecord(entry) && entry[last.idKey] === last.idValue
  );
  if (liveValue === MISSING) {
    if (existingIdx >= 0) {
      parent.splice(existingIdx, 1);
    }
    return next;
  }
  if (existingIdx >= 0) {
    parent[existingIdx] = structuredClone(liveValue);
  } else {
    const insertIdx = findInsertIndexFromSource(
      parent,
      liveParent,
      last.idKey,
      last.idValue
    );
    parent.splice(insertIdx, 0, structuredClone(liveValue));
  }
  return next;
}

/**
 * Formats a concise human-readable preview of a config value at a conflict path.
 */
export function formatConflictValuePreview(
  config: ConfigPayload | null | undefined,
  path: string
): string {
  if (!config) return "(unavailable)";
  const val = getValueAtTokens(normalizeConfigForDiff(config), parseConflictPath(path));
  if (val === MISSING || val === undefined) return "(removed)";
  if (val === null) return "null";
  if (typeof val === "string") return val.length > 60 ? `"${val.slice(0, 57)}…"` : `"${val}"`;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  if (Array.isArray(val)) return `${val.length} item${val.length === 1 ? "" : "s"}`;
  try {
    const serialized = JSON.stringify(val);
    return serialized.length > 60 ? `${serialized.slice(0, 57)}…` : serialized;
  } catch {
    return "(object)";
  }
}

/**
 * Three-way rebase of a local draft onto a newly published live revision.
 * Merges plain objects and uniquely keyed object arrays element-by-element to
 * preserve unrelated live edits made by other administrators.
 * Any overlapping field conflicts, incompatible array reorders, or non-keyed
 * array conflicts keep the local draft value and are returned for explicit resolution.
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
 * Auth failures always apply while the originating session generation is still
 * active (even if a workspace reload started while validation was in flight),
 * while non-auth errors from an older reload or draft generation are ignored.
 */
export function shouldApplyValidationCatchOutcome(params: {
  startSessionGeneration: number;
  currentSessionGeneration: number;
  startWorkspaceSeq: number;
  currentWorkspaceSeq: number;
  startDraftVersion: number;
  currentDraftVersion: number;
  isAuthError: boolean;
}): "auth_clear" | "show_banner" | "ignore" {
  if (params.currentSessionGeneration !== params.startSessionGeneration) {
    return "ignore";
  }
  if (params.isAuthError) {
    return "auth_clear";
  }
  if (
    params.currentWorkspaceSeq !== params.startWorkspaceSeq ||
    params.currentDraftVersion !== params.startDraftVersion
  ) {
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

