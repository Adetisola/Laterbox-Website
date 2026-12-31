/**
 * Shared client-side barrier coordinating sign-out (`DELETE /api/auth/session`)
 * with subsequent sign-in (`POST /api/auth/session` / `POST /api/auth/login`)
 * both within a single tab and across browser tabs.
 *
 * Uses the Web Locks API (`navigator.locks.request`) when available and falls
 * back to a bounded-TTL `localStorage` lease otherwise, serialized together with
 * an in-tab queue and pending sign-out tracker. This ensures an in-flight
 * sign-out response (whose `Set-Cookie` header clears the shared session cookie)
 * settles before any new sign-in request is issued in the same tab or another tab.
 */

export const SIGN_OUT_REQUEST_TIMEOUT_MS = 20_000;
export const SESSION_AUTH_LOCK_NAME = "laterbox_cc_session_auth";
export const SESSION_AUTH_LOCK_STORAGE_KEY = "laterbox_cc_session_auth_lock_v1";
const SESSION_AUTH_LOCK_TTL_BUFFER_MS = 5_000;
const SESSION_AUTH_LOCK_DEFAULT_TTL_MS =
  SIGN_OUT_REQUEST_TIMEOUT_MS + SESSION_AUTH_LOCK_TTL_BUFFER_MS;
const SESSION_AUTH_LOCK_POLL_MS = 25;
const SESSION_AUTH_LOCK_MAX_WAIT_MS = SIGN_OUT_REQUEST_TIMEOUT_MS + 10_000;

export interface SessionAuthLockManager {
  request<T>(
    name: string,
    options: { mode: "exclusive" },
    callback: () => Promise<T> | T
  ): Promise<T>;
}

export interface SessionAuthStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SessionAuthLockOptions {
  locks?: SessionAuthLockManager | null;
  storage?: SessionAuthStorageLike | null;
  lockTtlMs?: number;
  pollIntervalMs?: number;
  maxWaitMs?: number;
  now?: () => number;
}

interface StorageLease {
  owner: string;
  expiresAt: number;
}

const pendingSignOuts = new Set<Promise<void>>();
let inTabLockQueue: Promise<void> = Promise.resolve();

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

function resolveStorage(
  override?: SessionAuthStorageLike | null
): SessionAuthStorageLike | null {
  if (override !== undefined) {
    return override;
  }
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function parseStorageLease(raw: string | null): StorageLease | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      typeof (parsed as { owner?: unknown }).owner === "string" &&
      (parsed as { owner: string }).owner.length > 0 &&
      typeof (parsed as { expiresAt?: unknown }).expiresAt === "number" &&
      Number.isFinite((parsed as { expiresAt: number }).expiresAt)
    ) {
      return {
        owner: (parsed as { owner: string }).owner,
        expiresAt: (parsed as { expiresAt: number }).expiresAt,
      };
    }
  } catch {
    return null;
  }
  return null;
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

async function acquireStorageLease(
  storage: SessionAuthStorageLike,
  options: {
    ttlMs: number;
    pollIntervalMs: number;
    maxWaitMs: number;
    now: () => number;
  }
): Promise<(() => void) | null> {
  const owner = createLockOwnerId();
  const deadline = options.now() + options.maxWaitMs;

  while (true) {
    const currentNow = options.now();
    let raw: string | null;
    try {
      raw = storage.getItem(SESSION_AUTH_LOCK_STORAGE_KEY);
    } catch {
      return null;
    }

    const existing = parseStorageLease(raw);
    if (!existing || existing.expiresAt <= currentNow) {
      const nextLease: StorageLease = {
        owner,
        expiresAt: currentNow + options.ttlMs,
      };
      try {
        storage.setItem(SESSION_AUTH_LOCK_STORAGE_KEY, JSON.stringify(nextLease));
        const verify = parseStorageLease(storage.getItem(SESSION_AUTH_LOCK_STORAGE_KEY));
        if (verify && verify.owner === owner) {
          return () => {
            try {
              const held = parseStorageLease(storage.getItem(SESSION_AUTH_LOCK_STORAGE_KEY));
              if (held && held.owner === owner) {
                storage.removeItem(SESSION_AUTH_LOCK_STORAGE_KEY);
              }
            } catch {
              // ignore storage cleanup errors
            }
          };
        }
      } catch {
        return null;
      }
    }

    if (options.now() >= deadline) {
      throw new DOMException(
        "Timed out waiting for the session authentication lock.",
        "TimeoutError"
      );
    }

    const remainingMs = Math.max(0, deadline - options.now());
    const waitMs = Math.min(options.pollIntervalMs, remainingMs);
    await new Promise<void>((resolve) => {
      setTimeout(resolve, waitMs);
    });
  }
}

/**
 * Runs an async session authentication operation under a cross-tab exclusive lock
 * (Web Locks API when available, bounded-TTL `localStorage` lease otherwise),
 * serialized with an in-tab FIFO queue.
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

    const storage = resolveStorage(options?.storage);
    if (!storage) {
      return await fn();
    }

    const ttlMs = options?.lockTtlMs ?? SESSION_AUTH_LOCK_DEFAULT_TTL_MS;
    const pollIntervalMs = options?.pollIntervalMs ?? SESSION_AUTH_LOCK_POLL_MS;
    const maxWaitMs =
      options?.maxWaitMs ?? Math.max(SESSION_AUTH_LOCK_MAX_WAIT_MS, ttlMs + 5_000);
    const now = options?.now ?? Date.now;

    const release = await acquireStorageLease(storage, {
      ttlMs,
      pollIntervalMs,
      maxWaitMs,
      now,
    });
    try {
      return await fn();
    } finally {
      release?.();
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
 * inside the cross-tab exclusive session-auth lock after draining any in-tab
 * tracked sign-outs.
 */
export async function runSignInWithSessionBarrier<T>(
  fn: () => Promise<T> | T,
  options?: SessionAuthLockOptions
): Promise<T> {
  return withSessionAuthLock(async () => {
    await waitForPendingSignOut();
    return await fn();
  }, options);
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
      storage: options?.storage,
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
