/**
 * Shared client-side barrier coordinating sign-out (`DELETE /api/auth/session`)
 * with subsequent sign-in (`POST /api/auth/session` / `POST /api/auth/login`)
 * both within a single tab and across browser tabs.
 *
 * Uses the Web Locks API (`navigator.locks.request`) when available and falls
 * back to an IndexedDB `readwrite`-transaction atomic lease otherwise,
 * serialized together with an in-tab FIFO queue and pending sign-out tracker.
 * This ensures an in-flight sign-out response (whose `Set-Cookie` header clears
 * the shared session cookie) settles before any new sign-in request is issued
 * in the same tab or another tab.
 */

export const SIGN_OUT_REQUEST_TIMEOUT_MS = 20_000;
export const SIGN_IN_REQUEST_TIMEOUT_MS = 20_000;
export const SESSION_AUTH_LOCK_NAME = "laterbox_cc_session_auth";
export const SESSION_AUTH_LOCK_DB_NAME = "laterbox_cc_session_auth_db";
export const SESSION_AUTH_LOCK_DB_VERSION = 1;
export const SESSION_AUTH_LOCK_STORE_NAME = "locks";
export const SESSION_AUTH_LOCK_KEY = "laterbox_cc_session_auth_lock_v1";
const SESSION_AUTH_LOCK_TTL_BUFFER_MS = 5_000;
const SESSION_AUTH_LOCK_DEFAULT_TTL_MS =
  Math.max(SIGN_OUT_REQUEST_TIMEOUT_MS, SIGN_IN_REQUEST_TIMEOUT_MS) +
  SESSION_AUTH_LOCK_TTL_BUFFER_MS;
const SESSION_AUTH_LOCK_POLL_MS = 25;
const SESSION_AUTH_LOCK_MAX_WAIT_MS =
  Math.max(SIGN_OUT_REQUEST_TIMEOUT_MS, SIGN_IN_REQUEST_TIMEOUT_MS) + 10_000;

export interface SessionAuthLockManager {
  request<T>(
    name: string,
    options: { mode: "exclusive" },
    callback: () => Promise<T> | T
  ): Promise<T>;
}

export interface SessionAuthLeaseRecord {
  owner: string;
  expiresAt: number;
}

/**
 * Atomic cross-tab lease store adapter (backed by IndexedDB `readwrite`
 * transactions in browsers without Web Locks, or an injectable serialized store
 * in tests). Every operation must execute atomically against competing callers.
 */
export interface SessionAuthLeaseStore {
  tryAcquire(key: string, owner: string, expiresAt: number, now: number): Promise<boolean>;
  renew(key: string, owner: string, expiresAt: number): Promise<boolean>;
  release(key: string, owner: string): Promise<void>;
}

export interface SessionAuthLockOptions {
  locks?: SessionAuthLockManager | null;
  leaseStore?: SessionAuthLeaseStore | null;
  lockTtlMs?: number;
  pollIntervalMs?: number;
  maxWaitMs?: number;
  now?: () => number;
}

class IndexedDbUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IndexedDbUnavailableError";
  }
}

const pendingSignOuts = new Set<Promise<void>>();
let inTabLockQueue: Promise<void> = Promise.resolve();
let cachedLeaseDbPromise: Promise<IDBDatabase> | null = null;
let defaultIndexedDbLeaseStore: SessionAuthLeaseStore | null = null;

function createLockOwnerId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function resolveLockManager(
  override?: SessionAuthLockManager | null
): SessionAuthLockManager | null {
  if (override !== undefined) {
    return override;
  }
  if (
    typeof navigator !== "undefined" &&
    navigator.locks &&
    typeof navigator.locks.request === "function"
  ) {
    return navigator.locks;
  }
  return null;
}

function getIndexedDbFactory(): IDBFactory | null {
  try {
    if (typeof window !== "undefined" && window.indexedDB) {
      return window.indexedDB;
    }
    if (
      typeof globalThis !== "undefined" &&
      "indexedDB" in globalThis &&
      globalThis.indexedDB
    ) {
      return globalThis.indexedDB;
    }
  } catch {
    return null;
  }
  return null;
}

function parseLeaseRecord(raw: unknown): SessionAuthLeaseRecord | null {
  if (
    raw &&
    typeof raw === "object" &&
    !Array.isArray(raw) &&
    typeof (raw as { owner?: unknown }).owner === "string" &&
    (raw as { owner: string }).owner.length > 0 &&
    typeof (raw as { expiresAt?: unknown }).expiresAt === "number" &&
    Number.isFinite((raw as { expiresAt: number }).expiresAt)
  ) {
    return {
      owner: (raw as { owner: string }).owner,
      expiresAt: (raw as { expiresAt: number }).expiresAt,
    };
  }
  return null;
}

function openSessionAuthLeaseDb(): Promise<IDBDatabase> {
  if (cachedLeaseDbPromise) {
    return cachedLeaseDbPromise;
  }

  const factory = getIndexedDbFactory();
  if (!factory) {
    return Promise.reject(new IndexedDbUnavailableError("IndexedDB is unavailable."));
  }

  const openPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(SESSION_AUTH_LOCK_DB_NAME, SESSION_AUTH_LOCK_DB_VERSION);
    } catch (err) {
      cachedLeaseDbPromise = null;
      reject(
        new IndexedDbUnavailableError(
          err instanceof Error ? err.message : "Failed to open IndexedDB."
        )
      );
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSION_AUTH_LOCK_STORE_NAME)) {
        db.createObjectStore(SESSION_AUTH_LOCK_STORE_NAME);
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        if (cachedLeaseDbPromise === openPromise) {
          cachedLeaseDbPromise = null;
        }
      };
      db.onclose = () => {
        if (cachedLeaseDbPromise === openPromise) {
          cachedLeaseDbPromise = null;
        }
      };
      resolve(db);
    };

    request.onerror = () => {
      if (cachedLeaseDbPromise === openPromise) {
        cachedLeaseDbPromise = null;
      }
      reject(
        new IndexedDbUnavailableError(
          request.error?.message || "Failed to open IndexedDB lock database."
        )
      );
    };
  });

  cachedLeaseDbPromise = openPromise;
  return openPromise;
}

function runIndexedDbReadWrite<T>(
  action: (store: IDBObjectStore, setResult: (value: T) => void) => void,
  initialResult: T
): Promise<T> {
  return openSessionAuthLeaseDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let result = initialResult;
        let tx: IDBTransaction;
        try {
          tx = db.transaction(SESSION_AUTH_LOCK_STORE_NAME, "readwrite");
        } catch (err) {
          if (err instanceof DOMException && err.name === "InvalidStateError") {
            cachedLeaseDbPromise = null;
          }
          reject(err);
          return;
        }

        tx.oncomplete = () => {
          resolve(result);
        };
        tx.onerror = () => {
          const err = tx.error ?? new Error("IndexedDB lock transaction failed.");
          if (err.name === "InvalidStateError") {
            cachedLeaseDbPromise = null;
          }
          reject(err);
        };
        tx.onabort = () => {
          const err = tx.error ?? new DOMException("IndexedDB lock transaction aborted.", "AbortError");
          if (err.name === "InvalidStateError") {
            cachedLeaseDbPromise = null;
          }
          reject(err);
        };

        const store = tx.objectStore(SESSION_AUTH_LOCK_STORE_NAME);
        try {
          action(store, (value) => {
            result = value;
          });
        } catch (err) {
          try {
            tx.abort();
          } catch {
            // ignore abort errors after callback failure
          }
          reject(err);
        }
      })
  );
}

function getDefaultIndexedDbLeaseStore(): SessionAuthLeaseStore {
  if (defaultIndexedDbLeaseStore) {
    return defaultIndexedDbLeaseStore;
  }

  defaultIndexedDbLeaseStore = {
    tryAcquire(key, owner, expiresAt, now) {
      return runIndexedDbReadWrite<boolean>((store, setResult) => {
        const getReq = store.get(key);
        getReq.onsuccess = () => {
          const existing = parseLeaseRecord(getReq.result);
          if (!existing || existing.expiresAt <= now) {
            store.put({ owner, expiresAt } satisfies SessionAuthLeaseRecord, key);
            setResult(true);
          } else {
            setResult(false);
          }
        };
      }, false);
    },

    renew(key, owner, expiresAt) {
      return runIndexedDbReadWrite<boolean>((store, setResult) => {
        const getReq = store.get(key);
        getReq.onsuccess = () => {
          const existing = parseLeaseRecord(getReq.result);
          if (existing && existing.owner === owner) {
            store.put({ owner, expiresAt } satisfies SessionAuthLeaseRecord, key);
            setResult(true);
          } else {
            setResult(false);
          }
        };
      }, false);
    },

    release(key, owner) {
      return runIndexedDbReadWrite<void>((store) => {
        const getReq = store.get(key);
        getReq.onsuccess = () => {
          const existing = parseLeaseRecord(getReq.result);
          if (existing && existing.owner === owner) {
            store.delete(key);
          }
        };
      }, undefined);
    },
  };

  return defaultIndexedDbLeaseStore;
}

function resolveLeaseStore(
  override?: SessionAuthLeaseStore | null
): SessionAuthLeaseStore | null {
  if (override !== undefined) {
    return override;
  }
  if (!getIndexedDbFactory()) {
    return null;
  }
  return getDefaultIndexedDbLeaseStore();
}

async function runInTabSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const prev = inTabLockQueue;
  let release!: () => void;
  inTabLockQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function acquireAtomicLease(
  leaseStore: SessionAuthLeaseStore,
  options: {
    ttlMs: number;
    pollIntervalMs: number;
    maxWaitMs: number;
    now: () => number;
  }
): Promise<string | null> {
  const owner = createLockOwnerId();
  const deadline = options.now() + options.maxWaitMs;
  let currentPollMs = Math.max(1, options.pollIntervalMs);
  const maxPollMs = Math.max(currentPollMs, 100);

  while (true) {
    const currentNow = options.now();
    let acquired: boolean;
    try {
      acquired = await leaseStore.tryAcquire(
        SESSION_AUTH_LOCK_KEY,
        owner,
        currentNow + options.ttlMs,
        currentNow
      );
    } catch (err) {
      if (err instanceof IndexedDbUnavailableError) {
        return null;
      }
      throw err;
    }

    if (acquired) {
      return owner;
    }

    if (options.now() >= deadline) {
      throw new DOMException(
        "Timed out waiting for the session authentication lock.",
        "TimeoutError"
      );
    }

    const remainingMs = Math.max(0, deadline - options.now());
    const waitMs = Math.min(currentPollMs, remainingMs);
    currentPollMs = Math.min(Math.ceil(currentPollMs * 1.5), maxPollMs);
    await new Promise<void>((resolve) => {
      setTimeout(resolve, waitMs);
    });
  }
}

/**
 * Runs an async session authentication operation under a cross-tab exclusive lock
 * (Web Locks API when available, IndexedDB `readwrite`-transaction atomic lease
 * with periodic heartbeat renewal otherwise), serialized with an in-tab FIFO queue.
 */
export async function withSessionAuthLock<T>(
  fn: () => Promise<T> | T,
  options?: SessionAuthLockOptions
): Promise<T> {
  return runInTabSerialized(async () => {
    const locks = resolveLockManager(options?.locks);
    if (locks) {
      return await locks.request(
        SESSION_AUTH_LOCK_NAME,
        { mode: "exclusive" },
        () => Promise.resolve(fn())
      );
    }

    const leaseStore = resolveLeaseStore(options?.leaseStore);
    if (!leaseStore) {
      return await fn();
    }

    const ttlMs = options?.lockTtlMs ?? SESSION_AUTH_LOCK_DEFAULT_TTL_MS;
    const pollIntervalMs = options?.pollIntervalMs ?? SESSION_AUTH_LOCK_POLL_MS;
    const maxWaitMs =
      options?.maxWaitMs ?? Math.max(SESSION_AUTH_LOCK_MAX_WAIT_MS, ttlMs + 5_000);
    const now = options?.now ?? Date.now;

    const owner = await acquireAtomicLease(leaseStore, {
      ttlMs,
      pollIntervalMs,
      maxWaitMs,
      now,
    });
    if (!owner) {
      return await fn();
    }

    const renewIntervalMs = Math.max(100, Math.floor(ttlMs / 3));
    let stopped = false;
    let activeRenew: Promise<void> | null = null;
    const renewTimer = setInterval(() => {
      if (stopped || activeRenew !== null) {
        return;
      }
      const nextExpiresAt = now() + ttlMs;
      const pending = leaseStore
        .renew(SESSION_AUTH_LOCK_KEY, owner, nextExpiresAt)
        .then(
          (renewed) => {
            if (!renewed) {
              stopped = true;
            }
          },
          () => {
            // Retry on the next heartbeat tick before the lease expires.
          }
        )
        .finally(() => {
          if (activeRenew === pending) {
            activeRenew = null;
          }
        });
      activeRenew = pending;
    }, renewIntervalMs);

    try {
      return await fn();
    } finally {
      stopped = true;
      clearInterval(renewTimer);
      if (activeRenew !== null) {
        await activeRenew;
      }
      try {
        await leaseStore.release(SESSION_AUTH_LOCK_KEY, owner);
      } catch {
        // ignore lease cleanup errors
      }
    }
  });
}

/**
 * Registers an in-flight sign-out promise with the barrier until it settles
 * (resolves, rejects, or aborts). Clearing UI session state never removes an
 * entry here; only settlement does.
 */
export function trackPendingSignOut<T>(promise: Promise<T>): Promise<T> {
  const entry: Promise<void> = new Promise((resolve) => {
    promise.then(
      () => {
        pendingSignOuts.delete(entry);
        resolve();
      },
      () => {
        pendingSignOuts.delete(entry);
        resolve();
      }
    );
  });
  pendingSignOuts.add(entry);
  return promise;
}

/**
 * Waits for every currently tracked sign-out request to settle (including any
 * new sign-out started while waiting). Never rejects.
 */
export async function waitForPendingSignOut(): Promise<void> {
  while (pendingSignOuts.size > 0) {
    await Promise.all(Array.from(pendingSignOuts));
  }
}

/**
 * Returns whether at least one sign-out request is currently in flight.
 */
export function hasPendingSignOut(): boolean {
  return pendingSignOuts.size > 0;
}

/**
 * Runs a sign-in request (`POST /api/auth/session` or `POST /api/auth/login`)
 * inside the cross-tab exclusive session-auth lock after draining any sign-outs
 * that were already tracked before this call.
 */
export async function runSignInWithSessionBarrier<T>(
  fn: () => Promise<T> | T,
  options?: SessionAuthLockOptions
): Promise<T> {
  // Snapshot already-tracked sign-outs BEFORE entering `withSessionAuthLock` so
  // a sign-out queued behind this sign-in can never deadlock the in-tab queue.
  const priorSignOuts = Array.from(pendingSignOuts);
  if (priorSignOuts.length > 0) {
    await Promise.all(priorSignOuts);
  }
  return withSessionAuthLock(() => fn(), options);
}

/**
 * Executes a sign-out `DELETE` fetch with a bounded timeout `AbortController`,
 * holding the cross-tab exclusive session-auth lock and registering it with the
 * shared in-tab sign-out barrier until settlement.
 */
export function performSignOutRequest(
  url: string,
  options?: {
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  } & SessionAuthLockOptions
): {
  promise: Promise<Response>;
  abort: () => void;
} {
  const timeoutMs = options?.timeoutMs ?? SIGN_OUT_REQUEST_TIMEOUT_MS;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    controller.abort(new DOMException("Sign-out request timed out.", "TimeoutError"));
  }, timeoutMs);

  const lockTtlMs = Math.max(
    options?.lockTtlMs ?? 0,
    timeoutMs + SESSION_AUTH_LOCK_TTL_BUFFER_MS
  );
  const maxWaitMs =
    options?.maxWaitMs ?? Math.max(SESSION_AUTH_LOCK_MAX_WAIT_MS, lockTtlMs + 5_000);

  const rawPromise = withSessionAuthLock(
    async () => {
      if (controller.signal.aborted) {
        throw controller.signal.reason ?? new DOMException("Sign-out request aborted.", "AbortError");
      }
      return await fetchImpl(url, {
        method: "DELETE",
        signal: controller.signal,
      });
    },
    {
      locks: options?.locks,
      leaseStore: options?.leaseStore,
      lockTtlMs,
      pollIntervalMs: options?.pollIntervalMs,
      maxWaitMs,
      now: options?.now,
    }
  ).finally(() => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  });

  const promise = trackPendingSignOut(rawPromise);
  return {
    promise,
    abort: () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (!controller.signal.aborted) {
        controller.abort(new DOMException("Sign-out request aborted.", "AbortError"));
      }
    },
  };
}
