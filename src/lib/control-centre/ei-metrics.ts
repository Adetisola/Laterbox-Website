import type {
  EiCatalogStatusResponse,
  EiV3OperationalStats,
} from "./types.ts";

export interface NormalizedEiReactionCounts {
  likes: number;
  dislikes: number;
  titleLikes: number;
  titleDislikes: number;
  episodeLikes: number;
  episodeDislikes: number;
  dismissals: number;
  hides: number;
  total: number;
  scopesWithReactions: number;
}

export interface NormalizedEiV3Stats {
  totalCatalogRecords: number;
  embeddedRecords: number;
  enrichedRecords: number;
  playableVerifiedRecords: number;
  unavailableRecords: number;
  unknownStreamRecords: number;
  cachedUsers: number;
  cachedSnapshots: number;
  syncStatus: string;
  lastCompletedAtMs: number | null;
  lastError: string | null;
  telemetryScope: string | null;
  storageBackend: string | null;
  storageBackendLabel: string;
  reactionCounts: NormalizedEiReactionCounts | null;
}

export function formatStorageBackendLabel(raw: string | null | undefined): string {
  const key = (raw ?? "").trim().toLowerCase();
  if (!key) return "Unknown";
  if (key === "sqlite" || key === "sqlite_wal" || key === "sqlite_local") {
    return "SQLite WAL";
  }
  if (key === "firestore" || key === "firestore_remote" || key === "firestore_hybrid") {
    return "Firestore";
  }
  if (key === "in_memory" || key === "in-memory" || key === "memory") {
    return "In-Memory";
  }
  return (raw ?? "").trim();
}

export function normalizeEiReactionCounts(
  raw: Record<string, unknown> | null | undefined
): NormalizedEiReactionCounts | null {
  if (!raw || typeof raw !== "object") return null;
  const num = (v: unknown): number =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;

  const titleLikes = num(raw.titleLikes);
  const titleDislikes = num(raw.titleDislikes);
  const episodeLikes = num(raw.episodeLikes);
  const episodeDislikes = num(raw.episodeDislikes);
  const explicitLikes = typeof raw.likes === "number" && Number.isFinite(raw.likes) ? num(raw.likes) : null;
  const explicitDislikes = typeof raw.dislikes === "number" && Number.isFinite(raw.dislikes) ? num(raw.dislikes) : null;
  const likes = explicitLikes ?? titleLikes + episodeLikes;
  const dislikes = explicitDislikes ?? titleDislikes + episodeDislikes;
  const dismissals = num(raw.dismissals);
  const hides = num(raw.hides);
  const computedTotal = likes + dislikes + dismissals + hides;
  const total =
    typeof raw.total === "number" && Number.isFinite(raw.total) && raw.total >= 0
      ? Math.floor(raw.total)
      : computedTotal;
  const scopesWithReactions = num(raw.scopesWithReactions);

  return {
    likes,
    dislikes,
    titleLikes,
    titleDislikes,
    episodeLikes,
    episodeDislikes,
    dismissals,
    hides,
    total,
    scopesWithReactions,
  };
}

function firstFiniteNumber(...candidates: Array<number | null | undefined>): number {
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val)) {
      return val;
    }
  }
  return 0;
}

function firstPositiveTimestamp(...candidates: Array<number | null | undefined>): number | null {
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return val;
    }
  }
  return null;
}

/**
 * Normalizes Experience Intelligence 3.0 operational stats across both the
 * nested staging backend shape (`catalog`, `catalogSync`, `activeCachedUsers`)
 * and the legacy flat production shape (`catalogCount`, `profileCount`, etc.).
 */
export function normalizeEiV3Stats(
  v3Stats?: EiV3OperationalStats | null,
  catalogStatus?: EiCatalogStatusResponse | null
): NormalizedEiV3Stats {
  const cat = v3Stats?.catalog;
  const idx = catalogStatus?.indexStats;
  const syncNested = v3Stats?.catalogSync;
  const syncStatusObj = catalogStatus?.status;

  const totalCatalogRecords = firstFiniteNumber(
    cat?.totalRecords,
    idx?.totalRecords,
    v3Stats?.catalogCount
  );
  const embeddedRecords = firstFiniteNumber(
    cat?.embeddedRecords,
    idx?.embeddedRecords,
    v3Stats?.catalogEmbeddedCount
  );
  const enrichedRecords = firstFiniteNumber(
    cat?.enrichedRecords,
    idx?.enrichedRecords,
    v3Stats?.catalogEnrichedCount
  );
  const playableVerifiedRecords = firstFiniteNumber(
    cat?.playableVerifiedRecords,
    idx?.playableVerifiedRecords,
    idx?.streamAvailableRecords,
    idx?.streamVerifiedRecords,
    v3Stats?.catalogVerifiedCount
  );
  const unavailableRecords = firstFiniteNumber(
    cat?.unavailableRecords,
    idx?.unavailableRecords,
    idx?.streamUnavailableRecords
  );
  const unknownStreamRecords = firstFiniteNumber(
    cat?.unknownStreamRecords,
    idx?.unknownStreamRecords
  );
  const cachedUsers = firstFiniteNumber(
    v3Stats?.activeCachedUsers,
    v3Stats?.profileCount
  );
  const cachedSnapshots = firstFiniteNumber(
    v3Stats?.activeCachedSnapshots,
    v3Stats?.snapshotCount
  );

  const rawSyncStatus =
    syncNested?.status ||
    syncStatusObj?.status ||
    syncStatusObj?.lastStatus ||
    "idle";
  const lastCompletedAtMs = firstPositiveTimestamp(
    syncNested?.lastSuccessfulSyncAtMs,
    syncStatusObj?.lastSuccessfulSyncAtMs,
    syncStatusObj?.lastCompletedAtMs
  );
  const lastError =
    (typeof syncNested?.lastError === "string" && syncNested.lastError.trim()) ||
    (typeof syncStatusObj?.lastError === "string" && syncStatusObj.lastError.trim()) ||
    null;

  return {
    totalCatalogRecords,
    embeddedRecords,
    enrichedRecords,
    playableVerifiedRecords,
    unavailableRecords,
    unknownStreamRecords,
    cachedUsers,
    cachedSnapshots,
    syncStatus: rawSyncStatus,
    lastCompletedAtMs,
    lastError,
    telemetryScope: v3Stats?.telemetryScope ?? v3Stats?.statsScope ?? null,
    storageBackend: v3Stats?.storageBackend ?? null,
    storageBackendLabel: formatStorageBackendLabel(v3Stats?.storageBackend),
    reactionCounts: normalizeEiReactionCounts(
      v3Stats?.reactionCounts as Record<string, unknown> | null | undefined
    ),
  };
}

function asCount(val: unknown): number {
  return typeof val === "number" && Number.isFinite(val) ? val : 0;
}

/**
 * Formats an honest operator status message from either the V3 catalog sync
 * response (`alreadyRunning`, `titlesDiscovered`, `detailsHydrated`, etc.) or
 * the legacy `{ indexedCount }` response.
 */
export function formatCatalogSyncActionMessage(
  res: Record<string, unknown> | null | undefined
): string {
  if (!res) {
    return "Catalog sync completed.";
  }
  if (res.alreadyRunning === true) {
    return "Catalog sync is already running on another worker or request. Refresh status shortly to inspect progress.";
  }
  const hasV3Fields =
    "pagesProcessed" in res ||
    "titlesDiscovered" in res ||
    "titlesUpdated" in res ||
    "detailsHydrated" in res ||
    "enrichedCount" in res ||
    "embeddedCount" in res ||
    "streamsVerified" in res;

  if (hasV3Fields) {
    const parts: string[] = [];
    const pages = asCount(res.pagesProcessed);
    const discovered = asCount(res.titlesDiscovered);
    const updated = asCount(res.titlesUpdated);
    const hydrated = asCount(res.detailsHydrated);
    const enriched = asCount(res.enrichedCount);
    const embedded = asCount(res.embeddedCount);
    const verified = asCount(res.streamsVerified);
    if (pages > 0) parts.push(`${pages} page${pages === 1 ? "" : "s"}`);
    if (discovered > 0) parts.push(`${discovered} discovered`);
    if (updated > 0) parts.push(`${updated} updated`);
    if (hydrated > 0) parts.push(`${hydrated} hydrated`);
    if (enriched > 0) parts.push(`${enriched} enriched`);
    if (embedded > 0) parts.push(`${embedded} embedded`);
    if (verified > 0) parts.push(`${verified} stream-verified`);
    const summary =
      parts.length > 0 ? `Catalog sync completed (${parts.join(" · ")}).` : "Catalog sync finished with no new changes.";
    const stoppedEarly =
      typeof res.stoppedEarlyReason === "string" && res.stoppedEarlyReason.trim()
        ? ` Stopped early: ${res.stoppedEarlyReason.trim()}.`
        : "";
    return `${summary}${stoppedEarly}`;
  }

  if (typeof res.indexedCount === "number" && Number.isFinite(res.indexedCount)) {
    return `Catalog sync completed (${res.indexedCount} indexed).`;
  }
  return "Catalog sync completed.";
}

/**
 * Formats a ratio in [0, ∞) as a percentage with 1 decimal place without
 * clamping values above 100%, returning "—" when missing or zero-denominator.
 */
export function formatGatewayPercent(
  rate: number | null | undefined,
  denominator?: number | null
): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) {
    return "—";
  }
  if (denominator !== undefined && denominator !== null && denominator <= 0) {
    return "—";
  }
  return `${(rate * 100).toFixed(1)}%`;
}
