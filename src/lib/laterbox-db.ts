import {
  getSeedCollections,
  getSeedInboxLinks,
  type CollectionRecord,
  type InboxViewMode,
  type SavedLinkRecord,
} from "./inbox-utils.ts";
import type { MovieTitleSummary, WatchProgressRecord } from "./movies-types.ts";

const DB_NAME = "laterbox_web_v1";
const DB_VERSION = 1;
const STORE_LINKS = "links";
const STORE_COLLECTIONS = "collections";
const STORE_WATCHLIST = "watchlist";
const STORE_HISTORY = "watchHistory";
const STORE_PREFS = "prefs";
const LS_FALLBACK_KEY = "laterbox_web_v1_fallback";

export interface WebPlayerPrefs {
  inboxViewMode: InboxViewMode;
  subtitleSize: "13px" | "15px" | "18px";
  subtitleOpacity: number;
  ambientGlow: boolean;
  playbackSpeed: number;
}

export const DEFAULT_PREFS: WebPlayerPrefs = {
  inboxViewMode: "hero",
  subtitleSize: "15px",
  subtitleOpacity: 68,
  ambientGlow: true,
  playbackSpeed: 1,
};

interface Stores {
  [STORE_LINKS]: SavedLinkRecord;
  [STORE_COLLECTIONS]: CollectionRecord;
  [STORE_WATCHLIST]: MovieTitleSummary;
  [STORE_HISTORY]: WatchProgressRecord;
  [STORE_PREFS]: { key: string; value: unknown };
}

type StoreName = keyof Stores;
type Row = Stores[StoreName];

interface Mutation {
  store: StoreName;
  key: string;
  // An absent row is a deletion, including when the row only exists in IndexedDB.
  row?: Row;
}

type LegacyFallback = {
  [Store in Exclude<StoreName, typeof STORE_PREFS>]?: Stores[Store][];
} & { prefs?: Record<string, unknown> };

const cachedRows = new Map<StoreName, Row[]>();
let memoryPending: Mutation[] | undefined;
let operationQueue: Promise<unknown> = Promise.resolve();

function runOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = operationQueue.then(async () => {
    // Web Locks also serialize the journal and IndexedDB writes across tabs.
    const locks = typeof window === "undefined" ? undefined : window.navigator?.locks;
    return locks ? locks.request(DB_NAME, operation) : operation();
  });
  operationQueue = result.catch(() => undefined);
  return result;
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise<IDBDatabase | null>((resolve) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      resolve(null);
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    let blocked = false;
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const store of [STORE_LINKS, STORE_COLLECTIONS, STORE_WATCHLIST, STORE_HISTORY, STORE_PREFS]) {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, { keyPath: store === STORE_PREFS ? "key" : "id" });
        }
      }
    };
    req.onblocked = () => {
      blocked = true;
      resolve(null);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
    req.onerror = () => resolve(null);
  }).catch(() => null);
}

function asPut(store: StoreName, row: Row): Mutation {
  return { store, key: "key" in row ? row.key : row.id, row };
}

function readPending(): Mutation[] {
  if (memoryPending) return memoryPending;
  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return [];
    const saved = JSON.parse(raw) as { pending: Mutation[] } | LegacyFallback;
    if ("pending" in saved) return saved.pending;

    const dataStores = [STORE_LINKS, STORE_COLLECTIONS, STORE_WATCHLIST, STORE_HISTORY] as const;
    const pending = dataStores.flatMap((store) =>
      (saved[store] ?? []).map((row) => asPut(store, row))
    );
    return pending.concat(Object.entries(saved.prefs ?? {}).map(
      ([key, value]) => asPut(STORE_PREFS, { key, value })
    ));
  } catch {
    return [];
  }
}

function savePending(pending: Mutation[]): void {
  if (typeof window === "undefined") return;
  memoryPending = pending;
  try {
    if (pending.length) window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify({ pending }));
    else window.localStorage.removeItem(LS_FALLBACK_KEY);
    memoryPending = undefined;
  } catch {
    // Keep serving the journal from memory if localStorage is unavailable or full.
  }
}

function overlay(store: StoreName, rows: Row[], pending: Mutation[]): Row[] {
  const changes = pending.filter((mutation) => mutation.store === store);
  if (!changes.length) return rows;
  const byKey = new Map(rows.map((row) => ["key" in row ? row.key : row.id, row]));
  for (const { key, row } of changes) {
    if (row === undefined) byKey.delete(key);
    else byKey.set(key, row);
  }
  return [...byKey.values()];
}

async function applyMutations(db: IDBDatabase | null, changes: Mutation[] = []): Promise<void> {
  const pending = readPending();
  if (!pending.length && !changes.length) return;
  const mutations = [...new Map(
    [...pending, ...changes].map((mutation) => [`${mutation.store}:${mutation.key}`, mutation])
  ).values()];
  try {
    if (!db) {
      savePending(mutations);
      return;
    }
    const stores = [...new Set(mutations.map(({ store }) => store))];
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(stores, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      try {
        for (const { store, key, row } of mutations) {
          const objectStore = tx.objectStore(store);
          if (row === undefined) objectStore.delete(key);
          else objectStore.put(row);
        }
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
    for (const store of stores) {
      cachedRows.set(store, overlay(store, cachedRows.get(store) ?? [], mutations));
    }
    if (pending.length) savePending([]);
  } catch {
    savePending(mutations);
  }
}

async function readRows<S extends StoreName>(db: IDBDatabase | null, store: S) {
  let rows = cachedRows.get(store) ?? [];
  let available = false;
  if (db) {
    try {
      rows = await new Promise<Row[]>((resolve, reject) => {
        const tx = db.transaction(store, "readonly");
        const req = tx.objectStore(store).getAll();
        tx.oncomplete = () => resolve(req.result as Row[]);
        tx.onabort = () => reject(tx.error);
      });
      cachedRows.set(store, rows);
      available = true;
    } catch {
      // Use the last successful read when a read transaction is also unavailable.
    }
  }
  return { rows: overlay(store, rows, readPending()) as Stores[S][], available };
}

function withDb<T>(operation: (db: IDBDatabase | null) => Promise<T>): Promise<T> {
  return runOperation(async () => {
    const db = await openDb();
    try {
      return await operation(db);
    } finally {
      db?.close();
    }
  });
}

function getAllFromStore<S extends StoreName>(store: S): Promise<Stores[S][]> {
  return withDb(async (db) => {
    if (db) await applyMutations(db);
    return (await readRows(db, store)).rows;
  });
}

export async function getPref<T>(key: string, fallback: T): Promise<T> {
  const row = (await getAllFromStore(STORE_PREFS)).find((pref) => pref.key === key);
  return row ? row.value as T : fallback;
}

export function setPref<T>(key: string, value: T): Promise<void> {
  return withDb((db) => applyMutations(db, [asPut(STORE_PREFS, { key, value })]));
}

export function loadInboxState(): Promise<{
  links: SavedLinkRecord[];
  collections: CollectionRecord[];
  viewMode: InboxViewMode;
}> {
  return withDb(async (db) => {
    if (db) await applyMutations(db);
    const [linksResult, collectionsResult, prefsResult] = await Promise.all([
      readRows(db, STORE_LINKS),
      readRows(db, STORE_COLLECTIONS),
      readRows(db, STORE_PREFS),
    ]);
    let links = linksResult.rows;
    let collections = collectionsResult.rows;
    const prefs = new Map(prefsResult.rows.map(({ key, value }) => [key, value]));
    // An empty result during a temporary outage is not evidence of a new inbox.
    const canSeed = linksResult.available && collectionsResult.available && prefsResult.available
      || (typeof window !== "undefined" && !window.indexedDB);
    if (canSeed && !prefs.get("seededV1")) {
      const changes = [asPut(STORE_PREFS, { key: "seededV1", value: true })];
      if (!links.length) {
        links = getSeedInboxLinks();
        collections = getSeedCollections();
        changes.push(...links.map((link) => asPut(STORE_LINKS, link)));
        changes.push(...collections.map((collection) => asPut(STORE_COLLECTIONS, collection)));
      }
      await applyMutations(db, changes);
    }
    return {
      links: [...links].sort((a, b) => b.savedAt - a.savedAt),
      collections,
      viewMode: (prefs.get("inboxViewMode") as InboxViewMode | undefined) ?? "hero",
    };
  });
}

export function upsertInboxLink(link: SavedLinkRecord): Promise<void> {
  return bulkUpsertInboxLinks([link]);
}

export function bulkUpsertInboxLinks(items: SavedLinkRecord[]): Promise<void> {
  return withDb((db) => applyMutations(db, items.map((item) => asPut(STORE_LINKS, item))));
}

export async function deleteInboxLinks(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await withDb((db) => applyMutations(db, ids.map((key) => ({ store: STORE_LINKS, key }))));
}

export function upsertCollection(col: CollectionRecord): Promise<void> {
  return withDb((db) => applyMutations(db, [asPut(STORE_COLLECTIONS, col)]));
}

export function loadWatchlist(): Promise<MovieTitleSummary[]> {
  return getAllFromStore(STORE_WATCHLIST);
}

export function toggleWatchlistItem(
  item: MovieTitleSummary
): Promise<{ saved: boolean; items: MovieTitleSummary[] }> {
  return withDb(async (db) => {
    const { rows } = await readRows(db, STORE_WATCHLIST);
    const exists = rows.some((row) => row.id === item.id);
    const mutation = exists ? { store: STORE_WATCHLIST, key: item.id } as const
      : asPut(STORE_WATCHLIST, item);
    await applyMutations(db, [mutation]);
    return exists
      ? { saved: false, items: rows.filter((row) => row.id !== item.id) }
      : { saved: true, items: [item, ...rows] };
  });
}

export async function loadWatchHistory(): Promise<WatchProgressRecord[]> {
  const rows = await getAllFromStore(STORE_HISTORY);
  return [...rows].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveWatchProgress(record: WatchProgressRecord): Promise<void> {
  return withDb((db) => applyMutations(db, [asPut(STORE_HISTORY, record)]));
}
