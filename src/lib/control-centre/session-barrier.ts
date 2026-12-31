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
export const IDB_OPEN_TIMEOUT_MS = 3_000;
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
let cachedLeaseDbPromise: Promise<IDBDatabase | null> | null = null;
let defaultIndexedDbLeaseStore: SessionAuthLeaseStore | null = null;

/**
 * Links one or more `AbortSignal` instances into a single derived signal and
 * returns a `cleanup` callback to detach listeners after settlement.
 */
export function linkAbortSignals(signals: AbortSignal[]): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const linked = new AbortController();
  const cleanups: Array<() => void> = [];

  for (const src of signals) {
    if (src.aborted) {
      linked.abort(src.reason ?? new DOMException("Aborted", "AbortError"));
      return { signal: linked.signal, cleanup: () => {} };
    }
    const onAbort = () => {
      linked.abort(src.reason ?? new DOMException("Aborted", "AbortError"));
      for (const fn of cleanups) fn();
      cleanups.length = 0;
    };
    src.addEventListener("abort", onAbort, { once: true });
    cleanups.push(() => src.removeEventListener("abort", onAbort));
  }

  return {
    signal: linked.signal,
    cleanup: () => {
      for (const fn of cleanups) fn();
      cleanups.length = 0;
    },
  };
}

/**
 * Parses a `Response` JSON body while remaining cancellable by `signal`.
 * Re-throws abort/timeout errors instead of swallowing them into `{}`.
 */
export async function readJsonWithAbortSignal(
  response: Response,
  signal: AbortSignal
): Promise<unknown> {
  if (signal.aborted) {
    throw (
      signal.reason ??
      new DOMException("Sign-in request timed out. Please try again.", "TimeoutError")
    );
  }
  let onAbort: (() => void) | null = null;
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => {
      reject(
        signal.reason ??
          new DOMException("Sign-in request timed out. Please try again.", "TimeoutError")
      );
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
  abortPromise.catch(() => {});

  const jsonPromise = response.json().catch((err) => {
    if (signal.aborted) {
      throw (
        signal.reason ??
        (err instanceof Error
          ? err
          : new DOMException("Sign-in request timed out. Please try again.", "TimeoutError"))
      );
    }
    return {};
  });

  try {
    return await Promise.race([jsonPromise, abortPromise]);
  } finally {
    if (onAbort) {
      signal.removeEventListener("abort", onAbort);
    }
  }
}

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

export function openSessionAuthLeaseDb(options?: {
  factory?: IDBFactory | null;
  timeoutMs?: number;
}): Promise<IDBDatabase | null> {
  const useCache = options?.factory === undefined && options?.timeoutMs === undefined;
  if (useCache && cachedLeaseDbPromise) {
    return cachedLeaseDbPromise;
  }

  const factory =
    options?.factory !== undefined ? options.factory : getIndexedDbFactory();
  if (!factory) {
    return Promise.resolve(null);
  }

  const timeoutMs = options?.timeoutMs ?? IDB_OPEN_TIMEOUT_MS;

  const openPromise = new Promise<IDBDatabase | null>((resolve) => {
    let settled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const clearOpenTimer = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const settleNull = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearOpenTimer();
      if (useCache && cachedLeaseDbPromise === openPromise) {
        cachedLeaseDbPromise = null;
      }
      resolve(null);
    };

    timeoutId = setTimeout(() => {
      settleNull();
    }, timeoutMs);

    let request: IDBOpenDBRequest;
    try {
      request = factory.open(SESSION_AUTH_LOCK_DB_NAME, SESSION_AUTH_LOCK_DB_VERSION);
    } catch {
      settleNull();
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (settled) {
        try {
          request.transaction?.abort();
        } catch {
          // ignore abort errors after settling
        }
        try {
          db.close();
        } catch {
          // ignore close errors on late upgrade connection
        }
        return;
      }
      if (!db.objectStoreNames.contains(SESSION_AUTH_LOCK_STORE_NAME)) {
        db.createObjectStore(SESSION_AUTH_LOCK_STORE_NAME);
      }
    };

    request.onblocked = () => {
      settleNull();
    };

    request.onerror = () => {
      settleNull();
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        if (useCache && cachedLeaseDbPromise === openPromise) {
          cachedLeaseDbPromise = null;
        }
      };
      db.onclose = () => {
        if (useCache && cachedLeaseDbPromise === openPromise) {
          cachedLeaseDbPromise = null;
        }
      };
      if (settled) {
        try {
          db.close();
        } catch {
          // ignore close errors on late connection
        }
        return;
      }
      settled = true;
      clearOpenTimer();
      resolve(db);
    };
  });

  if (useCache) {
    cachedLeaseDbPromise = openPromise;
  }
  return openPromise;
}

function runIndexedDbReadWrite<T>(
  action: (store: IDBObjectStore, setResult: (value: T) => void) => void,
  initialResult: T
): Promise<T> {
  return openSessionAuthLeaseDb().then((db) => {
    if (!db) {
      throw new IndexedDbUnavailableError("IndexedDB lock database is unavailable.");
    }
    return new Promise<T>((resolve, reject) => {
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
      });
  });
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
): Promise<{ owner: string; expiresAt: number } | null> {
  const owner = createLockOwnerId();
  const deadline = options.now() + options.maxWaitMs;
  let currentPollMs = Math.max(1, options.pollIntervalMs);
  const maxPollMs = Math.max(currentPollMs, 100);

  while (true) {
    const currentNow = options.now();
    const expiresAt = currentNow + options.ttlMs;
    let acquired: boolean;
    try {
      acquired = await leaseStore.tryAcquire(
        SESSION_AUTH_LOCK_KEY,
        owner,
        expiresAt,
        currentNow
      );
    } catch (err) {
      if (err instanceof IndexedDbUnavailableError) {
        return null;
      }
      throw err;
    }

    if (acquired) {
      return { owner, expiresAt };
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
  fn: (leaseSignal: AbortSignal) => Promise<T> | T,
  options?: SessionAuthLockOptions
): Promise<T> {
  return runInTabSerialized(async () => {
    const locks = resolveLockManager(options?.locks);
    if (locks) {
      return await locks.request(
        SESSION_AUTH_LOCK_NAME,
        { mode: "exclusive" },
        () => Promise.resolve(fn(new AbortController().signal))
      );
    }

    const leaseStore = resolveLeaseStore(options?.leaseStore);
    if (!leaseStore) {
      return await fn(new AbortController().signal);
    }

    const ttlMs = options?.lockTtlMs ?? SESSION_AUTH_LOCK_DEFAULT_TTL_MS;
    const pollIntervalMs = options?.pollIntervalMs ?? SESSION_AUTH_LOCK_POLL_MS;
    const maxWaitMs =
      options?.maxWaitMs ?? Math.max(SESSION_AUTH_LOCK_MAX_WAIT_MS, ttlMs + 5_000);
    const now = options?.now ?? Date.now;

    const acquired = await acquireAtomicLease(leaseStore, {
      ttlMs,
      pollIntervalMs,
      maxWaitMs,
      now,
    });
    if (!acquired) {
      return await fn(new AbortController().signal);
    }

    const { owner } = acquired;
    let leaseExpiresAt = acquired.expiresAt;
    let leaseLost = false;
    let leaseLostError: DOMException | null = null;
    let stopped = false;
    let activeRenew: Promise<void> | null = null;

    const leaseAbortController = new AbortController();
    let rejectLeaseLost!: (err: DOMException) => void;
    const leaseLostPromise = new Promise<never>((_, reject) => {
      rejectLeaseLost = reject;
    });
    leaseLostPromise.catch(() => {});

    const markLeaseLost = (message = "Session auth lock lease lost."): DOMException => {
      if (!leaseLost) {
        leaseLost = true;
        leaseLostError = new DOMException(message, "AbortError");
        stopped = true;
        if (!leaseAbortController.signal.aborted) {
          leaseAbortController.abort(leaseLostError);
        }
        rejectLeaseLost(leaseLostError);
      }
      return leaseLostError!;
    };

    const checkLeaseExpiry = (): DOMException | null => {
      if (leaseLost) {
        return leaseLostError!;
      }
      if (now() >= leaseExpiresAt) {
        return markLeaseLost();
      }
      return null;
    };

    const renewIntervalMs = Math.max(100, Math.floor(ttlMs / 3));
    const renewTimer = setInterval(() => {
      if (stopped || activeRenew !== null) {
        return;
      }
      if (checkLeaseExpiry()) {
        return;
      }
      const nextExpiresAt = now() + ttlMs;
      let renewCall: Promise<boolean>;
      try {
        renewCall = Promise.resolve(
          leaseStore.renew(SESSION_AUTH_LOCK_KEY, owner, nextExpiresAt)
        );
      } catch {
        markLeaseLost("Session auth lock lease renewal failed.");
        return;
      }
      const pending = renewCall
        .then(
          (renewed) => {
            if (!renewed || now() >= nextExpiresAt) {
              markLeaseLost();
              return;
            }
            if (nextExpiresAt > leaseExpiresAt) {
              leaseExpiresAt = nextExpiresAt;
            }
          },
          () => {
            markLeaseLost("Session auth lock lease renewal failed.");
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
      const preErr = checkLeaseExpiry();
      if (preErr) {
        throw preErr;
      }
      const callbackPromise = Promise.resolve(fn(leaseAbortController.signal));
      callbackPromise.catch(() => {});
      const result = await Promise.race([callbackPromise, leaseLostPromise]);
      const postErr = checkLeaseExpiry();
      if (postErr) {
        throw postErr;
      }
      return result;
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
  fn: (leaseSignal: AbortSignal) => Promise<T> | T,
  options?: SessionAuthLockOptions
): Promise<T> {
  // Snapshot already-tracked sign-outs BEFORE entering `withSessionAuthLock` so
  // a sign-out queued behind this sign-in can never deadlock the in-tab queue.
  const priorSignOuts = Array.from(pendingSignOuts);
  if (priorSignOuts.length > 0) {
    await Promise.all(priorSignOuts);
  }
  return withSessionAuthLock((leaseSignal) => fn(leaseSignal), options);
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
    async (leaseSignal) => {
      const { signal, cleanup } = linkAbortSignals([controller.signal, leaseSignal]);
      try {
        if (signal.aborted) {
          throw (
            signal.reason ??
            new DOMException("Sign-out request aborted.", "AbortError")
          );
        }
        return await fetchImpl(url, {
          method: "DELETE",
          signal,
        });
      } finally {
        cleanup();
      }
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
