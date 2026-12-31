import { resolveBannerTone } from "./maintenance-state.ts";
import type { ConfigPayload, MaintenanceConfig, VersionPolicy } from "./types.ts";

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

export function normalizeVersionPolicyForDiff(
  versionPolicy: VersionPolicy | undefined
): VersionPolicy | undefined {
  if (!versionPolicy) return versionPolicy;
  return {
    ...versionPolicy,
    recommendLatestRelease: Boolean(versionPolicy.recommendLatestRelease),
  };
}

export function areVersionPoliciesEqual(
  a: VersionPolicy | undefined,
  b: VersionPolicy | undefined
): boolean {
  return JSON.stringify(canonicalize(normalizeVersionPolicyForDiff(a))) ===
    JSON.stringify(canonicalize(normalizeVersionPolicyForDiff(b)));
}

function normalizeConfigForDiff(config: ConfigPayload): ConfigPayload {
  return {
    ...config,
    maintenance: normalizeMaintenanceForDiff(config.maintenance) ?? config.maintenance,
    versionPolicy: normalizeVersionPolicyForDiff(config.versionPolicy) ?? config.versionPolicy,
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
  if (
    !eq(
      normalizeVersionPolicyForDiff(published.versionPolicy),
      normalizeVersionPolicyForDiff(draft.versionPolicy)
    )
  ) {
    dirty.add("version");
  }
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
  hasPendingConflicts?: boolean;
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
  if (params.hasPendingConflicts) {
    return false;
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
const START_ANCHOR = Symbol("START_ANCHOR");
type GapAnchor = string | typeof START_ANCHOR;

export const ORDER_CONFLICT_SUFFIX = ".__order__";

export function isOrderConflictPath(path: string): boolean {
  return path === "__order__" || path.endsWith(ORDER_CONFLICT_SUFFIX);
}

export function stripOrderConflictSuffix(path: string): string {
  if (path === "__order__") return "";
  return path.endsWith(ORDER_CONFLICT_SUFFIX)
    ? path.slice(0, -ORDER_CONFLICT_SUFFIX.length)
    : path;
}

function getOrderConflictPath(arrayPath: string): string {
  return arrayPath ? `${arrayPath}${ORDER_CONFLICT_SUFFIX}` : "__order__";
}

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

function collectAnchoredGapItems(
  ids: string[],
  commonIds: Set<string>,
  allowedIds: Set<string>
): {
  buckets: Map<GapAnchor, string[]>;
  anchorOf: Map<string, GapAnchor>;
} {
  const buckets = new Map<GapAnchor, string[]>();
  const anchorOf = new Map<string, GapAnchor>();
  let currentAnchor: GapAnchor = START_ANCHOR;
  for (const id of ids) {
    if (commonIds.has(id)) {
      currentAnchor = id;
    } else if (allowedIds.has(id)) {
      const list = buckets.get(currentAnchor);
      if (list) {
        list.push(id);
      } else {
        buckets.set(currentAnchor, [id]);
      }
      anchorOf.set(id, currentAnchor);
    }
  }
  return { buckets, anchorOf };
}

function partitionGapBySharedIds(gap: string[], sharedIds: string[]): string[][] {
  const subGaps: string[][] = Array.from({ length: sharedIds.length + 1 }, () => []);
  let subIdx = 0;
  for (const id of gap) {
    if (subIdx < sharedIds.length && id === sharedIds[subIdx]) {
      subIdx += 1;
    } else {
      subGaps[subIdx].push(id);
    }
  }
  return subGaps;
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

  // Merge ordering of surviving items using anchored gap slots so non-overlapping
  // additions land in their intended positions and same-gap concurrent additions
  // preserve both items inside the gap while reporting an order-only conflict.
  const commonIds = new Set(
    baseIdx.ids.filter((id) => draftIdx.map.has(id) && liveIdx.map.has(id) && mergedMap.has(id))
  );
  const sharedBase = baseIdx.ids.filter((id) => commonIds.has(id));
  const sharedDraft = draftIdx.ids.filter((id) => commonIds.has(id));
  const sharedLive = liveIdx.ids.filter((id) => commonIds.has(id));

  const draftReordered = !valuesEqual(sharedBase, sharedDraft);
  const liveReordered = !valuesEqual(sharedBase, sharedLive);

  let hasOrderConflict = false;
  let backbone: string[];
  if (draftReordered && liveReordered) {
    if (!valuesEqual(sharedDraft, sharedLive)) {
      hasOrderConflict = true;
    }
    backbone = sharedDraft;
  } else if (draftReordered) {
    backbone = sharedDraft;
  } else if (liveReordered) {
    backbone = sharedLive;
  } else {
    backbone = sharedBase;
  }

  const mergedIdSet = new Set(mergedMap.keys());
  const draftGaps = collectAnchoredGapItems(draftIdx.ids, commonIds, mergedIdSet);
  const liveGaps = collectAnchoredGapItems(liveIdx.ids, commonIds, mergedIdSet);

  // Flag concurrent insertions of the same new ID into different anchor gaps
  for (const id of mergedIdSet) {
    if (baseIdx.map.has(id)) continue;
    const draftAnchor = draftGaps.anchorOf.get(id);
    const liveAnchor = liveGaps.anchorOf.get(id);
    if (draftAnchor !== undefined && liveAnchor !== undefined && draftAnchor !== liveAnchor) {
      hasOrderConflict = true;
    }
  }

  const anchors: GapAnchor[] = [START_ANCHOR, ...backbone];
  const orderedIds: string[] = [];
  const emitted = new Set<string>();
  const pushUnique = (id: string) => {
    if (emitted.has(id) || !mergedMap.has(id)) return;
    emitted.add(id);
    orderedIds.push(id);
  };

  for (const anchor of anchors) {
    if (anchor !== START_ANCHOR) {
      pushUnique(anchor);
    }
    const draftGap = draftGaps.buckets.get(anchor) ?? [];
    const liveGap = liveGaps.buckets.get(anchor) ?? [];
    const draftGapSet = new Set(draftGap);
    const liveGapSet = new Set(liveGap);
    const draftSharedInGap = draftGap.filter((id) => liveGapSet.has(id));
    const liveSharedInGap = liveGap.filter((id) => draftGapSet.has(id));
    const sharedOrderCompatible =
      draftSharedInGap.length <= 1 || valuesEqual(draftSharedInGap, liveSharedInGap);

    if (sharedOrderCompatible) {
      // Partition both gaps around the shared new IDs so compatible insertions
      // before/between/after shared items preserve their exact relative order.
      const dSubs = partitionGapBySharedIds(draftGap, draftSharedInGap);
      const lSubs = partitionGapBySharedIds(liveGap, draftSharedInGap);
      for (let j = 0; j <= draftSharedInGap.length; j += 1) {
        const dSub = dSubs[j];
        const lSub = lSubs[j];
        if (dSub.length > 0 && lSub.length > 0) {
          hasOrderConflict = true;
        }
        for (const id of dSub) pushUnique(id);
        for (const id of lSub) pushUnique(id);
        if (j < draftSharedInGap.length) {
          pushUnique(draftSharedInGap[j]);
        }
      }
    } else {
      hasOrderConflict = true;
      for (const id of draftGap) pushUnique(id);
      for (const id of liveGap) pushUnique(id);
    }
  }

  if (hasOrderConflict) {
    const orderConflictPath = getOrderConflictPath(path);
    if (!conflicts.includes(orderConflictPath)) {
      conflicts.push(orderConflictPath);
    }
  }

  const out: unknown[] = [];
  for (const id of orderedIds) {
    const item = mergedMap.get(id);
    if (item !== undefined) {
      out.push(item);
    }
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

function reorderMergedArrayToLiveOrder(
  draftArr: unknown[],
  liveArr: unknown[],
  baseArr?: unknown[]
): unknown[] | null {
  const idKey = findUniqueArrayIdKey(draftArr, liveArr, baseArr ?? []);
  if (!idKey) return null;

  const draftIdx = indexById(draftArr, idKey);
  const liveIdx = indexById(liveArr, idKey);

  if (baseArr) {
    const baseIdx = indexById(baseArr, idKey);
    const commonIds = new Set(
      baseIdx.ids.filter((id) => draftIdx.map.has(id) && liveIdx.map.has(id))
    );
    const backbone = liveIdx.ids.filter((id) => commonIds.has(id));
    const draftIdSet = new Set(draftIdx.ids);
    const liveIdSet = new Set(liveIdx.ids);
    const liveGaps = collectAnchoredGapItems(liveIdx.ids, commonIds, draftIdSet);
    const draftGaps = collectAnchoredGapItems(draftIdx.ids, commonIds, draftIdSet);

    const out: unknown[] = [];
    const emitted = new Set<string>();
    const pushUnique = (id: string) => {
      if (emitted.has(id)) return;
      const item = draftIdx.map.get(id);
      if (item === undefined) return;
      emitted.add(id);
      out.push(item);
    };

    const anchors: GapAnchor[] = [START_ANCHOR, ...backbone];
    for (const anchor of anchors) {
      if (anchor !== START_ANCHOR) {
        pushUnique(anchor);
      }
      // Emit live-anchored items first (retaining merged draft item contents), then
      // emit only draft-only IDs so any item present in live lands strictly at its
      // live anchor and order.
      for (const id of liveGaps.buckets.get(anchor) ?? []) pushUnique(id);
      for (const id of draftGaps.buckets.get(anchor) ?? []) {
        if (!liveIdSet.has(id)) {
          pushUnique(id);
        }
      }
    }
    for (const id of draftIdx.ids) pushUnique(id);
    return out;
  }

  // Fallback without base snapshot: emit live-ordered items using merged draft objects,
  // then retain any draft-only items at their relative gap positions (after preceding
  // live items when followed by one, or at the end when appended).
  const liveIdSet = new Set(liveIdx.ids);
  const liveOrderedDraftIds = liveIdx.ids.filter((id) => draftIdx.map.has(id));
  const outIds: string[] = [...liveOrderedDraftIds];

  // Collect runs of draft-only items anchored to the next following live item (or end)
  let pendingLocal: string[] = [];
  for (const id of draftIdx.ids) {
    if (liveIdSet.has(id)) {
      if (pendingLocal.length > 0) {
        const insertPos = outIds.indexOf(id);
        if (insertPos >= 0) {
          outIds.splice(insertPos, 0, ...pendingLocal);
        } else {
          outIds.push(...pendingLocal);
        }
        pendingLocal = [];
      }
    } else {
      pendingLocal.push(id);
    }
  }
  if (pendingLocal.length > 0) {
    outIds.push(...pendingLocal);
  }

  const out: unknown[] = [];
  const emitted = new Set<string>();
  for (const id of outIds) {
    if (emitted.has(id)) continue;
    const item = draftIdx.map.get(id);
    if (item === undefined) continue;
    emitted.add(id);
    out.push(item);
  }
  return out;
}

/**
 * Applies the live value at the specified rebase conflict path onto a draft config.
 * Supports dot-separated object keys, `[idKey=value]` keyed array items, item
 * restoration/removal, order-only `.__order__` resolutions (reordering merged items
 * without discarding unrelated local item edits), and whole-array replacements.
 */
export function applyRebaseChoiceAtPath(
  draft: ConfigPayload,
  live: ConfigPayload,
  path: string,
  base?: ConfigPayload
): ConfigPayload {
  if (isOrderConflictPath(path)) {
    const arrayPath = stripOrderConflictSuffix(path);
    const tokens = parseConflictPath(arrayPath);
    if (tokens.length === 0) return draft;
    const liveNorm = normalizeConfigForDiff(live);
    const baseNorm = base ? normalizeConfigForDiff(base) : undefined;
    const next = structuredClone(normalizeConfigForDiff(draft));

    const draftArr = getValueAtTokens(next, tokens);
    const liveArr = getValueAtTokens(liveNorm, tokens);
    const baseArr = baseNorm ? getValueAtTokens(baseNorm, tokens) : undefined;
    if (!Array.isArray(draftArr) || !Array.isArray(liveArr)) {
      return draft;
    }

    const reordered = reorderMergedArrayToLiveOrder(
      draftArr,
      liveArr,
      Array.isArray(baseArr) ? baseArr : undefined
    );
    if (!reordered) return draft;

    let parent: unknown = next;
    for (let i = 0; i < tokens.length - 1; i += 1) {
      const token = tokens[i];
      if (token.type === "key") {
        if (!isPlainRecord(parent) || !Object.prototype.hasOwnProperty.call(parent, token.key)) {
          return draft;
        }
        parent = parent[token.key];
      } else {
        if (!Array.isArray(parent)) return draft;
        const found = parent.find(
          (entry) => isPlainRecord(entry) && entry[token.idKey] === token.idValue
        );
        if (!found) return draft;
        parent = found;
      }
    }

    const last = tokens[tokens.length - 1];
    if (last.type === "key") {
      if (!isPlainRecord(parent)) return draft;
      parent[last.key] = reordered;
      return next;
    }
    return draft;
  }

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
  if (isOrderConflictPath(path)) {
    const arrayPath = stripOrderConflictSuffix(path);
    const val = getValueAtTokens(normalizeConfigForDiff(config), parseConflictPath(arrayPath));
    if (val === MISSING || val === undefined) return "(removed)";
    if (!Array.isArray(val)) return "(invalid)";
    if (val.length === 0) return "(empty order)";
    const idKey = findUniqueArrayIdKey(val, [], []);
    if (!idKey) {
      return `${val.length} item${val.length === 1 ? "" : "s"}`;
    }
    const orderText = val
      .map((entry) => String((entry as Record<string, unknown>)[idKey]))
      .join(" → ");
    return orderText.length > 80 ? `${orderText.slice(0, 77)}…` : orderText;
  }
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

