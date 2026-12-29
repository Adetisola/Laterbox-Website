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

let idbFailed = false;

function hasIndexedDb(): boolean {
  return !idbFailed && typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

async function openDbSafe(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return null;
  try {
    return await openDb();
  } catch {
    idbFailed = true;
    return null;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_LINKS)) {
        db.createObjectStore(STORE_LINKS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_COLLECTIONS)) {
        db.createObjectStore(STORE_COLLECTIONS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_WATCHLIST)) {
        db.createObjectStore(STORE_WATCHLIST, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        db.createObjectStore(STORE_HISTORY, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PREFS)) {
        db.createObjectStore(STORE_PREFS, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

interface FallbackBlob {
  links: SavedLinkRecord[];
  collections: CollectionRecord[];
  watchlist: MovieTitleSummary[];
  watchHistory: WatchProgressRecord[];
  prefs: Record<string, unknown>;
}

function readLocalFallback(): FallbackBlob {
  if (typeof window === "undefined") {
    return {
      links: [],
      collections: [],
      watchlist: [],
      watchHistory: [],
      prefs: {},
    };
  }
  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) return JSON.parse(raw) as FallbackBlob;
  } catch {
    // ignore storage errors
  }
  return {
    links: [],
    collections: [],
    watchlist: [],
    watchHistory: [],
    prefs: {},
  };
}

function writeLocalFallback(blob: FallbackBlob): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(blob));
  } catch {
    // ignore quota errors
  }
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDbSafe();
  if (!db) {
    const fb = readLocalFallback();
    return (fb[storeName as keyof FallbackBlob] as T[] | undefined) ?? [];
  }
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    idbFailed = true;
    const fb = readLocalFallback();
    return (fb[storeName as keyof FallbackBlob] as T[] | undefined) ?? [];
  }
}

async function putInStore<T>(storeName: string, item: T): Promise<boolean> {
  const db = await openDbSafe();
  if (!db) return false;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    idbFailed = true;
    return false;
  }
}

async function deleteFromStore(storeName: string, id: string): Promise<boolean> {
  const db = await openDbSafe();
  if (!db) return false;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    idbFailed = true;
    return false;
  }
}

export async function getPref<T>(key: string, fallback: T): Promise<T> {
  const db = await openDbSafe();
  if (!db) {
    const fb = readLocalFallback();
    return key in fb.prefs ? (fb.prefs[key] as T) : fallback;
  }
  try {
    const row = await new Promise<{ key: string; value: T } | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_PREFS, "readonly");
        const req = tx.objectStore(STORE_PREFS).get(key);
        req.onsuccess = () =>
          resolve(req.result as { key: string; value: T } | undefined);
        req.onerror = () => reject(req.error);
      }
    );
    return row ? row.value : fallback;
  } catch {
    idbFailed = true;
    const fb = readLocalFallback();
    return key in fb.prefs ? (fb.prefs[key] as T) : fallback;
  }
}

export async function setPref<T>(key: string, value: T): Promise<void> {
  const wroteIdb = await putInStore(STORE_PREFS, { key, value });
  if (!wroteIdb) {
    const fb = readLocalFallback();
    fb.prefs[key] = value;
    writeLocalFallback(fb);
  }
}

export async function loadInboxState(): Promise<{
  links: SavedLinkRecord[];
  collections: CollectionRecord[];
  viewMode: InboxViewMode;
}> {
  const db = await openDbSafe();
  if (!db) {
    const fb = readLocalFallback();
    if (!fb.prefs.seededV1) {
      fb.links = getSeedInboxLinks();
      fb.collections = getSeedCollections();
      fb.prefs.seededV1 = true;
      writeLocalFallback(fb);
    }
    return {
      links: [...fb.links].sort((a, b) => b.savedAt - a.savedAt),
      collections: fb.collections,
      viewMode:
        (fb.prefs.inboxViewMode as InboxViewMode | undefined) ?? "hero",
    };
  }

  const seeded = await getPref<boolean>("seededV1", false);
  let links = await getAllFromStore<SavedLinkRecord>(STORE_LINKS);
  let collections = await getAllFromStore<CollectionRecord>(STORE_COLLECTIONS);

  if (!seeded && links.length === 0) {
    links = getSeedInboxLinks();
    collections = getSeedCollections();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          [STORE_LINKS, STORE_COLLECTIONS, STORE_PREFS],
          "readwrite"
        );
        const lStore = tx.objectStore(STORE_LINKS);
        const cStore = tx.objectStore(STORE_COLLECTIONS);
        const pStore = tx.objectStore(STORE_PREFS);
        links.forEach((l) => lStore.put(l));
        collections.forEach((c) => cStore.put(c));
        pStore.put({ key: "seededV1", value: true });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      idbFailed = true;
      const fb = readLocalFallback();
      fb.links = links;
      fb.collections = collections;
      fb.prefs.seededV1 = true;
      writeLocalFallback(fb);
    }
  } else if (!seeded) {
    await setPref("seededV1", true);
  }

  const viewMode = await getPref<InboxViewMode>("inboxViewMode", "hero");
  links.sort((a, b) => b.savedAt - a.savedAt);
  return { links, collections, viewMode };
}

export async function upsertInboxLink(link: SavedLinkRecord): Promise<void> {
  const wrote = await putInStore(STORE_LINKS, link);
  if (!wrote) {
    const fb = readLocalFallback();
    const idx = fb.links.findIndex((x) => x.id === link.id);
    if (idx >= 0) fb.links[idx] = link;
    else fb.links.unshift(link);
    writeLocalFallback(fb);
  }
}

export async function bulkUpsertInboxLinks(
  items: SavedLinkRecord[]
): Promise<void> {
  const db = await openDbSafe();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_LINKS, "readwrite");
        const store = tx.objectStore(STORE_LINKS);
        items.forEach((x) => store.put(x));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      idbFailed = true;
    }
  }
  const fb = readLocalFallback();
  const map = new Map(fb.links.map((x) => [x.id, x]));
  items.forEach((x) => map.set(x.id, x));
  fb.links = Array.from(map.values());
  writeLocalFallback(fb);
}

export async function deleteInboxLinks(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openDbSafe();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_LINKS, "readwrite");
        const store = tx.objectStore(STORE_LINKS);
        ids.forEach((id) => store.delete(id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      idbFailed = true;
    }
  }
  const fb = readLocalFallback();
  const set = new Set(ids);
  fb.links = fb.links.filter((x) => !set.has(x.id));
  writeLocalFallback(fb);
}

export async function upsertCollection(col: CollectionRecord): Promise<void> {
  const wrote = await putInStore(STORE_COLLECTIONS, col);
  if (!wrote) {
    const fb = readLocalFallback();
    const idx = fb.collections.findIndex((c) => c.id === col.id);
    if (idx >= 0) fb.collections[idx] = col;
    else fb.collections.push(col);
    writeLocalFallback(fb);
  }
}

export async function loadWatchlist(): Promise<MovieTitleSummary[]> {
  return getAllFromStore<MovieTitleSummary>(STORE_WATCHLIST);
}

export async function toggleWatchlistItem(
  item: MovieTitleSummary
): Promise<{ saved: boolean; items: MovieTitleSummary[] }> {
  const current = await loadWatchlist();
  const exists = current.some((x) => x.id === item.id);
  const ok = exists
    ? await deleteFromStore(STORE_WATCHLIST, item.id)
    : await putInStore(STORE_WATCHLIST, item);
  if (!ok) {
    const fb = readLocalFallback();
    fb.watchlist = exists
      ? current.filter((x) => x.id !== item.id)
      : [item, ...current];
    writeLocalFallback(fb);
    return { saved: !exists, items: fb.watchlist };
  }
  return exists
    ? { saved: false, items: current.filter((x) => x.id !== item.id) }
    : { saved: true, items: [item, ...current] };
}

export async function loadWatchHistory(): Promise<WatchProgressRecord[]> {
  const rows = await getAllFromStore<WatchProgressRecord>(STORE_HISTORY);
  rows.sort((a, b) => b.updatedAt - a.updatedAt);
  return rows;
}

export async function saveWatchProgress(
  record: WatchProgressRecord
): Promise<void> {
  const wrote = await putInStore(STORE_HISTORY, record);
  if (!wrote) {
    const fb = readLocalFallback();
    const idx = fb.watchHistory.findIndex((x) => x.id === record.id);
    if (idx >= 0) fb.watchHistory[idx] = record;
    else fb.watchHistory.unshift(record);
    writeLocalFallback(fb);
  }
}
