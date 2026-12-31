/**
 * Shared client-side barrier coordinating sign-out (`DELETE /api/auth/session`)
 * with subsequent sign-in (`POST /api/auth/session` / `POST /api/auth/login`)
 * both within a single tab and across browser tabs.
 *
 * Uses the Web Locks API (`navigator.locks.request`) when available and falls
 * back to an IndexedDB `readwrite`-transaction atomic lease otherwise,
 * serialized together with an in-tab FIFO queue and pending sign-out tracker.
 * Every lock acquisition also allocates a strictly monotonic cross-tab auth
 * fence version sent via `X-Laterbox-Auth-Fence` so the server can reject stale
 * requests and order versioned session/sign-out cookies independent of tab
 * suspension.
 */

export const SIGN_OUT_REQUEST_TIMEOUT_MS = 20_000;
export const SIGN_IN_REQUEST_TIMEOUT_MS = 35_000;
export const IDB_OPEN_TIMEOUT_MS = 3_000;
export const IDB_TX_TIMEOUT_MS = 3_000;
export const SESSION_AUTH_LOCK_NAME = "laterbox_cc_session_auth";
export const SESSION_AUTH_LOCK_DB_NAME = "laterbox_cc_session_auth_db";
export const SESSION_AUTH_LOCK_DB_VERSION = 1;
export const SESSION_AUTH_LOCK_STORE_NAME = "locks";
export const SESSION_AUTH_LOCK_KEY = "laterbox_cc_session_auth_lock_v1";
export const SESSION_AUTH_FENCE_KEY = "laterbox_cc_session_auth_fence_v1";
const SESSION_AUTH_FENCE_STORAGE_KEY = "laterbox-cc-session-auth-fence-v1";
const SESSION_EVENT_STORAGE_KEY = "laterbox-cc-session-event-v1";
const SESSION_EVENT_CHANNEL_NAME = "laterbox_cc_session_events";
const ADMIN_AUTH_FENCE_REQUEST_HEADER = "X-Laterbox-Auth-Fence";
const TAB_INSTANCE_ID = createLockOwnerId();
const SESSION_AUTH_LOCK_TTL_BUFFER_MS = 5_000;
const SESSION_AUTH_LOCK_DEFAULT_TTL_MS =
  Math.max(SIGN_OUT_REQUEST_TIMEOUT_MS, SIGN_IN_REQUEST_TIMEOUT_MS) +
  SESSION_AUTH_LOCK_TTL_BUFFER_MS;
const SESSION_AUTH_LOCK_POLL_MS = 25;
const SESSION_AUTH_LOCK_MAX_WAIT_MS =
  Math.max(SIGN_OUT_REQUEST_TIMEOUT_MS, SIGN_IN_REQUEST_TIMEOUT_MS) + 10_000;
const CLEANUP_TIMEOUT_CAP_MS = 2_000;

export interface SessionAuthLockManager {
  request<T>(
    name: string,
    options: { mode: "exclusive"; signal?: AbortSignal },
    callback: () => Promise<T> | T
  ): Promise<T>;
}

export interface SessionAuthLeaseRecord {
  owner: string;
  expiresAt: number;
}

export type SessionAuthTryAcquireResult =
  | boolean
  | { acquired: boolean; fence?: number };

/**
 * Atomic cross-tab lease store adapter (backed by IndexedDB `readwrite`
 * transactions in browsers without Web Locks, or an injectable serialized store
 * in tests). Every operation must execute atomically against competing callers.
 */
export interface SessionAuthLeaseStore {
  tryAcquire(
    key: string,
    owner: string,
    expiresAt: number,
    now: number
  ): Promise<SessionAuthTryAcquireResult>;
  renew(key: string, owner: string, expiresAt: number): Promise<boolean>;
  release(key: string, owner: string): Promise<void>;
}

export interface SessionAuthLockOptions {
  locks?: SessionAuthLockManager | null;
  leaseStore?: SessionAuthLeaseStore | null;
  lockTtlMs?: number;
  pollIntervalMs?: number;
  maxWaitMs?: number;
  txTimeoutMs?: number;
  now?: () => number;
  signal?: AbortSignal;
}

export interface CrossTabSessionEvent {
  kind: "signed_in" | "signed_out";
  version: number;
  timestamp: number;
  sourceId?: string;
}

export interface PerformSignOutResult {
  response: Response;
  body: Record<string, unknown>;
  bodyReadInterrupted: boolean;
  authFence: number;
}

export interface PerformSignInResult {
  response: Response;
  data: unknown;
  authFence: number;
  bodyReadInterrupted: boolean;
}

export interface SessionScopedActionHandle {
  sessionGen: number;
  signal: AbortSignal;
  isCurrent: () => boolean;
}

export interface ExecuteHeroSlideImageUploadOptions {
  file: File;
  prepareFile?: (file: File) => Promise<File>;
  scope?: SessionScopedActionHandle | null;
  onBeginSessionScopedAction?: () => SessionScopedActionHandle;
  onEnsureSessionVerified?: () => Promise<boolean>;
  fetchImpl?: typeof fetch;
  onUploaded?: (result: {
    url: string;
    width?: number;
    height?: number;
    sizeBytes?: number;
  }) => void;
}

export type ExecuteHeroSlideImageUploadOutcome =
  | {
      status: "uploaded";
      url: string;
      width?: number;
      height?: number;
      sizeBytes?: number;
    }
  | { status: "stale" };

export class SessionAuthCoordinationUnavailableError extends Error {
  constructor(
    message = "Cross-tab session coordination is unavailable in this browser. Enable browser storage or IndexedDB and try again."
  ) {
    super(message);
    this.name = "SessionAuthCoordinationUnavailableError";
  }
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
let inMemoryFenceFloor = 0;
let latestCrossTabEpoch = 0;

function parsePositiveSafeInt(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!/^[1-9]\d*$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    if (
      typeof globalThis !== "undefined" &&
      "localStorage" in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function readStoredFenceFloor(): number {
  const storage = getSafeLocalStorage();
  if (!storage) return 0;
  try {
    return parsePositiveSafeInt(storage.getItem(SESSION_AUTH_FENCE_STORAGE_KEY)) ?? 0;
  } catch {
    return 0;
  }
}

function writeStoredFenceFloor(value: number): void {
  const parsed = parsePositiveSafeInt(value);
  if (parsed === null) return;
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    const current = parsePositiveSafeInt(storage.getItem(SESSION_AUTH_FENCE_STORAGE_KEY)) ?? 0;
    if (parsed > current) {
      storage.setItem(SESSION_AUTH_FENCE_STORAGE_KEY, String(parsed));
    }
  } catch {
    // ignore storage quota/access errors
  }
}

function allocateLocalFence(nowMs: number = Date.now()): number {
  const storedFloor = readStoredFenceFloor();
  const clockFloor = Math.floor(nowMs * 100);
  const next = Math.max(
    inMemoryFenceFloor + 1,
    storedFloor + 1,
    Number.isSafeInteger(clockFloor) && clockFloor > 0 ? clockFloor : 1
  );
  inMemoryFenceFloor = next;
  writeStoredFenceFloor(next);
  return next;
}

function raceWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string
): Promise<T> {
  const safeTimeoutMs = Math.max(1, Math.floor(timeoutMs));
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new DOMException(message, "TimeoutError"));
    }, safeTimeoutMs);
  });
  promise.catch(() => {});
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  });
}

/**
 * Raises the client's monotonic auth fence floor (in-memory, storage floor, and
 * best-effort IndexedDB fence record) after observing a newer server version,
 * e.g. from a `409 stale_auth_fence` response.
 */
export function advanceAuthFenceFloor(minVersion: number): void {
  const parsed = parsePositiveSafeInt(minVersion);
  if (parsed === null) return;
  if (parsed > inMemoryFenceFloor) {
    inMemoryFenceFloor = parsed;
  }
  writeStoredFenceFloor(parsed);
  if (!getIndexedDbFactory()) {
    return;
  }
  void runIndexedDbReadWrite<void>(
    (store) => {
      const fenceReq = store.get(SESSION_AUTH_FENCE_KEY);
      fenceReq.onsuccess = () => {
        const existing = parsePositiveSafeInt(fenceReq.result) ?? 0;
        const target = Math.max(existing, parsed, inMemoryFenceFloor);
        if (target > existing) {
          store.put(target, SESSION_AUTH_FENCE_KEY);
        }
      };
    },
    undefined,
    IDB_TX_TIMEOUT_MS
  ).catch(() => {});
}

function parseCrossTabSessionEvent(raw: unknown): CrossTabSessionEvent | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const rec = raw as {
    kind?: unknown;
    version?: unknown;
    timestamp?: unknown;
    sourceId?: unknown;
  };
  if (rec.kind !== "signed_in" && rec.kind !== "signed_out") {
    return null;
  }
  const version = parsePositiveSafeInt(rec.version);
  if (version === null) {
    return null;
  }
  const timestamp =
    typeof rec.timestamp === "number" && Number.isFinite(rec.timestamp)
      ? rec.timestamp
      : Date.now();
  const sourceId =
    typeof rec.sourceId === "string" && rec.sourceId.length > 0
      ? rec.sourceId
      : undefined;
  return sourceId
    ? { kind: rec.kind, version, timestamp, sourceId }
    : { kind: rec.kind, version, timestamp };
}

function readStoredSessionEvent(): CrossTabSessionEvent | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SESSION_EVENT_STORAGE_KEY);
    if (!raw) return null;
    return parseCrossTabSessionEvent(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function getCrossTabSessionEpoch(): number {
  const stored = readStoredSessionEvent();
  if (stored && stored.version > latestCrossTabEpoch) {
    latestCrossTabEpoch = stored.version;
  }
  return latestCrossTabEpoch;
}

export function notifyCrossTabSessionChanged(
  kind: "signed_in" | "signed_out",
  version: number
): void {
  const safeVersion = parsePositiveSafeInt(version) ?? allocateLocalFence();
  if (safeVersion > latestCrossTabEpoch) {
    latestCrossTabEpoch = safeVersion;
  }
  advanceAuthFenceFloor(safeVersion);

  const event: CrossTabSessionEvent = {
    kind,
    version: safeVersion,
    timestamp: Date.now(),
    sourceId: TAB_INSTANCE_ID,
  };

  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      const existing = readStoredSessionEvent();
      if (!existing || safeVersion >= existing.version) {
        storage.setItem(SESSION_EVENT_STORAGE_KEY, JSON.stringify(event));
      }
    } catch {
      // ignore storage errors
    }
  }

  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(SESSION_EVENT_CHANNEL_NAME);
      channel.postMessage(event);
      channel.close();
    }
  } catch {
    // ignore BroadcastChannel errors
  }
}

export function subscribeCrossTabSessionEvents(
  listener: (event: CrossTabSessionEvent) => void
): () => void {
  let lastDeliveredVersion = getCrossTabSessionEpoch();
  const deliver = (event: CrossTabSessionEvent | null) => {
    if (!event) return;
    if (event.version > latestCrossTabEpoch) {
      latestCrossTabEpoch = event.version;
    }
    if (event.version <= lastDeliveredVersion) {
      return;
    }
    lastDeliveredVersion = event.version;
    listener(event);
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key !== SESSION_EVENT_STORAGE_KEY || !e.newValue) {
      return;
    }
    try {
      deliver(parseCrossTabSessionEvent(JSON.parse(e.newValue)));
    } catch {
      // ignore corrupt storage payload
    }
  };

  const hasWindowEvents =
    typeof window !== "undefined" &&
    typeof window.addEventListener === "function" &&
    typeof window.removeEventListener === "function";

  if (hasWindowEvents) {
    window.addEventListener("storage", onStorage);
  }

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(SESSION_EVENT_CHANNEL_NAME);
      channel.onmessage = (msg: MessageEvent) => {
        const parsed = parseCrossTabSessionEvent(msg.data);
        if (parsed && parsed.sourceId === TAB_INSTANCE_ID) {
          return;
        }
        deliver(parsed);
      };
    }
  } catch {
    channel = null;
  }

  return () => {
    if (hasWindowEvents) {
      window.removeEventListener("storage", onStorage);
    }
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignore close errors
      }
      channel = null;
    }
  };
}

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
 * Reads a `Response` body as UTF-8 text while remaining cancellable by `signal`.
 * Cancels the underlying response body stream and re-throws abort/timeout errors.
 * Falls back to racing `response.text()` when `response.body` is null (e.g. mocks).
 */
export async function readTextWithAbortSignal(
  response: Response,
  signal: AbortSignal,
  timeoutMessage = "Request timed out."
): Promise<string> {
  if (signal.aborted) {
    void response.body?.cancel?.().catch(() => {});
    throw signal.reason ?? new DOMException(timeoutMessage, "TimeoutError");
  }
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let onAbort: (() => void) | null = null;
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => {
      if (reader) {
        void reader.cancel().catch(() => {});
      } else {
        void response.body?.cancel?.().catch(() => {});
      }
      reject(signal.reason ?? new DOMException(timeoutMessage, "TimeoutError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
  abortPromise.catch(() => {});

  const textPromise = (async () => {
    if (!response.body) {
      return await response.text();
    }
    const activeReader = response.body.getReader();
    reader = activeReader;
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await activeReader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(value);
          totalBytes += value.byteLength;
        }
      }
    } finally {
      reader = null;
      activeReader.releaseLock();
    }
    if (totalBytes === 0) return "";
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(merged);
  })();
  textPromise.catch(() => {});

  try {
    return await Promise.race([textPromise, abortPromise]);
  } finally {
    if (onAbort) {
      signal.removeEventListener("abort", onAbort);
    }
  }
}

/**
 * Parses a `Response` JSON body while remaining cancellable by `signal`.
 * Cancels the underlying response body stream and re-throws abort/timeout
 * errors instead of swallowing them into `{}`.
 */
export async function readJsonWithAbortSignal(
  response: Response,
  signal: AbortSignal,
  timeoutMessage = "Sign-in request timed out. Please try again."
): Promise<unknown> {
  try {
    const text = await readTextWithAbortSignal(response, signal, timeoutMessage);
    return text.trim() ? JSON.parse(text) : {};
  } catch (err) {
    if (signal.aborted) {
      throw (
        signal.reason ??
        (err instanceof Error
          ? err
          : new DOMException(timeoutMessage, "TimeoutError"))
      );
    }
    return {};
  }
}

export const SESSION_VERIFY_TIMEOUT_MS = 10_000;

export type CrossTabSessionSyncState = "verified" | "verifying" | "unverified";

export type SessionVerificationOutcome =
  | {
      status: "verified";
      principal: Record<string, unknown> & { uid: string };
      bumpSession: boolean;
    }
  | {
      status: "different_principal";
      principal: Record<string, unknown> & { uid: string };
    }
  | { status: "unauthorized" }
  | {
      status: "transient_error";
      reason: "invalid_response" | "server_error" | "network_or_timeout";
    }
  | { status: "stale" };

export interface VerifyControlCentreSessionOptions {
  expectedGen: number;
  getSessionGen: () => number;
  getSessionSignal?: () => AbortSignal | null | undefined;
  controller: AbortController;
  currentPrincipalUid: string | null;
  source: "user" | "background" | "cross_tab";
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxAttempts?: number;
  getEpoch?: () => number;
}

/**
 * Probes `/api/admin/me` with a per-attempt timeout kept armed strictly through
 * response body consumption, linked to both the probe `controller` and the
 * active session abort signal. Re-checks session generation and cross-tab
 * epoch after body consumption on every branch (200, 401/403, 5xx, and catch)
 * so stale responses are never applied.
 */
export async function verifyControlCentreSession(
  options: VerifyControlCentreSessionOptions
): Promise<SessionVerificationOutcome> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? SESSION_VERIFY_TIMEOUT_MS;
  const maxAttempts = options.maxAttempts ?? 2;
  const getEpoch = options.getEpoch ?? getCrossTabSessionEpoch;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const sessionSignal = options.getSessionSignal?.() ?? null;
    if (
      options.getSessionGen() !== options.expectedGen ||
      options.controller.signal.aborted ||
      sessionSignal?.aborted
    ) {
      return { status: "stale" };
    }

    const epochBefore = getEpoch();
    const attemptController = new AbortController();
    const signalsToLink: AbortSignal[] = [
      attemptController.signal,
      options.controller.signal,
    ];
    if (sessionSignal) {
      signalsToLink.push(sessionSignal);
    }
    const { signal, cleanup } = linkAbortSignals(signalsToLink);
    const timer = setTimeout(() => {
      attemptController.abort(
        new DOMException("Session verification timed out.", "TimeoutError")
      );
    }, timeoutMs);

    try {
      const res = await fetchImpl("/api/admin/me", {
        method: "GET",
        cache: "no-store",
        signal,
      });
      const text = await readTextWithAbortSignal(
        res,
        signal,
        "Session verification timed out."
      );

      // Re-check generation and cross-tab epoch AFTER body consumption on EVERY branch.
      if (
        options.getSessionGen() !== options.expectedGen ||
        options.controller.signal.aborted ||
        sessionSignal?.aborted
      ) {
        return { status: "stale" };
      }
      const epochAfter = getEpoch();
      if (epochAfter > epochBefore) {
        if (attempt < maxAttempts - 1) {
          continue;
        }
        return { status: "stale" };
      }

      if (res.ok) {
        let parsed: unknown;
        try {
          parsed = text.trim() ? JSON.parse(text) : null;
        } catch {
          return { status: "transient_error", reason: "invalid_response" };
        }
        if (
          !parsed ||
          typeof parsed !== "object" ||
          Array.isArray(parsed) ||
          typeof (parsed as { uid?: unknown }).uid !== "string" ||
          !(parsed as { uid: string }).uid
        ) {
          return { status: "transient_error", reason: "invalid_response" };
        }
        const livePrincipal = parsed as Record<string, unknown> & { uid: string };
        if (
          options.currentPrincipalUid &&
          options.currentPrincipalUid !== livePrincipal.uid
        ) {
          return { status: "different_principal", principal: livePrincipal };
        }
        return {
          status: "verified",
          principal: livePrincipal,
          bumpSession: options.source !== "cross_tab",
        };
      }

      if (res.status === 401 || res.status === 403) {
        return { status: "unauthorized" };
      }

      return { status: "transient_error", reason: "server_error" };
    } catch {
      if (
        options.getSessionGen() !== options.expectedGen ||
        options.controller.signal.aborted ||
        sessionSignal?.aborted
      ) {
        return { status: "stale" };
      }
      const epochAfter = getEpoch();
      if (epochAfter > epochBefore) {
        if (attempt < maxAttempts - 1) {
          continue;
        }
        return { status: "stale" };
      }
      return { status: "transient_error", reason: "network_or_timeout" };
    } finally {
      clearTimeout(timer);
      cleanup();
    }
  }

  return { status: "stale" };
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

  // Declare before constructing the Promise so synchronous `factory.open()` throws
  // cannot hit TDZ or poison `cachedLeaseDbPromise`.
  let openPromise: Promise<IDBDatabase | null> | null = null;
  let settledAsNull = false;

  openPromise = new Promise<IDBDatabase | null>((resolve) => {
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
      settledAsNull = true;
      clearOpenTimer();
      if (useCache && openPromise !== null && cachedLeaseDbPromise === openPromise) {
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
        if (useCache && openPromise !== null && cachedLeaseDbPromise === openPromise) {
          cachedLeaseDbPromise = null;
        }
      };
      db.onclose = () => {
        if (useCache && openPromise !== null && cachedLeaseDbPromise === openPromise) {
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

  if (useCache && !settledAsNull) {
    cachedLeaseDbPromise = openPromise;
  }
  return openPromise;
}

function runIndexedDbReadWrite<T>(
  action: (store: IDBObjectStore, setResult: (value: T) => void) => void,
  initialResult: T,
  timeoutMs: number = IDB_TX_TIMEOUT_MS
): Promise<T> {
  return openSessionAuthLeaseDb().then((db) => {
    if (!db) {
      throw new IndexedDbUnavailableError("IndexedDB lock database is unavailable.");
    }
    return new Promise<T>((resolve, reject) => {
      let result = initialResult;
      let settled = false;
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

      const safeTimeoutMs = Math.max(1, Math.floor(timeoutMs));
      let txTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        if (settled) return;
        settled = true;
        cachedLeaseDbPromise = null;
        try {
          tx.abort();
        } catch {
          // ignore abort errors after timeout
        }
        reject(new DOMException("IndexedDB lock transaction timed out.", "TimeoutError"));
      }, safeTimeoutMs);

      const clearTxTimer = () => {
        if (txTimer !== null) {
          clearTimeout(txTimer);
          txTimer = null;
        }
      };

      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        clearTxTimer();
        resolve(result);
      };
      tx.onerror = () => {
        if (settled) return;
        settled = true;
        clearTxTimer();
        const err = tx.error ?? new Error("IndexedDB lock transaction failed.");
        if (err.name === "InvalidStateError") {
          cachedLeaseDbPromise = null;
        }
        reject(err);
      };
      tx.onabort = () => {
        if (settled) return;
        settled = true;
        clearTxTimer();
        const err =
          tx.error ?? new DOMException("IndexedDB lock transaction aborted.", "AbortError");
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
        if (!settled) {
          settled = true;
          clearTxTimer();
        }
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
      return runIndexedDbReadWrite<SessionAuthTryAcquireResult>(
        (store, setResult) => {
          const getReq = store.get(key);
          getReq.onsuccess = () => {
            const existing = parseLeaseRecord(getReq.result);
            if (!existing || existing.expiresAt <= now) {
              store.put({ owner, expiresAt } satisfies SessionAuthLeaseRecord, key);
              const fenceReq = store.get(SESSION_AUTH_FENCE_KEY);
              fenceReq.onsuccess = () => {
                const prevFence = parsePositiveSafeInt(fenceReq.result) ?? 0;
                const storedFloor = readStoredFenceFloor();
                const clockFloor = Math.floor(now * 100);
                const fence = Math.max(
                  prevFence + 1,
                  inMemoryFenceFloor + 1,
                  storedFloor + 1,
                  Number.isSafeInteger(clockFloor) && clockFloor > 0 ? clockFloor : 1
                );
                inMemoryFenceFloor = fence;
                writeStoredFenceFloor(fence);
                store.put(fence, SESSION_AUTH_FENCE_KEY);
                setResult({ acquired: true, fence });
              };
            } else {
              setResult({ acquired: false });
            }
          };
        },
        { acquired: false }
      );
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

async function runInTabSerialized<T>(
  fn: () => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) {
    throw (
      signal.reason ??
      new DOMException("Session auth lock request aborted.", "AbortError")
    );
  }
  const prev = inTabLockQueue;
  let release!: () => void;
  inTabLockQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  let released = false;
  const releaseOnce = () => {
    if (!released) {
      released = true;
      release();
    }
  };
  if (!signal) {
    await prev;
  } else {
    let onAbort: (() => void) | null = null;
    try {
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
          reject(
            signal.reason ??
              new DOMException("Session auth lock request aborted.", "AbortError")
          );
          return;
        }
        onAbort = () => {
          reject(
            signal.reason ??
              new DOMException("Session auth lock request aborted.", "AbortError")
          );
        };
        signal.addEventListener("abort", onAbort, { once: true });
        prev.then(resolve, resolve);
      });
    } catch (err) {
      // Release this slot only after prior active work finishes so FIFO ordering holds.
      prev.then(releaseOnce, releaseOnce);
      throw err;
    } finally {
      if (onAbort) {
        signal.removeEventListener("abort", onAbort);
        onAbort = null;
      }
    }
  }
  try {
    return await fn();
  } finally {
    releaseOnce();
  }
}

async function acquireAtomicLease(
  leaseStore: SessionAuthLeaseStore,
  options: {
    ttlMs: number;
    pollIntervalMs: number;
    maxWaitMs: number;
    txTimeoutMs: number;
    now: () => number;
    signal?: AbortSignal;
  }
): Promise<{ owner: string; expiresAt: number; authFence: number }> {
  const owner = createLockOwnerId();
  const deadline = options.now() + options.maxWaitMs;
  let currentPollMs = Math.max(1, options.pollIntervalMs);
  const maxPollMs = Math.max(currentPollMs, 100);

  while (true) {
    if (options.signal?.aborted) {
      throw (
        options.signal.reason ??
        new DOMException("Session auth lock request aborted.", "AbortError")
      );
    }
    const currentNow = options.now();
    const expiresAt = currentNow + options.ttlMs;
    const attemptBudgetMs = Math.min(
      options.txTimeoutMs,
      Math.max(1, deadline - currentNow)
    );
    let rawResult: SessionAuthTryAcquireResult;
    let attemptAbandoned = false;
    const tryAcquirePromise = Promise.resolve(
      leaseStore.tryAcquire(SESSION_AUTH_LOCK_KEY, owner, expiresAt, currentNow)
    );
    tryAcquirePromise.then(
      (lateResult) => {
        if (!attemptAbandoned) return;
        const lateAcquired =
          typeof lateResult === "boolean" ? lateResult : Boolean(lateResult?.acquired);
        if (lateAcquired) {
          void Promise.resolve(
            leaseStore.release(SESSION_AUTH_LOCK_KEY, owner)
          ).catch(() => {});
        }
      },
      () => {}
    );

    try {
      rawResult = await new Promise<SessionAuthTryAcquireResult>((resolve, reject) => {
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const cleanup = () => {
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
          if (options.signal) {
            options.signal.removeEventListener("abort", onAbort);
          }
        };
        const rejectAttempt = (err: unknown) => {
          if (settled) return;
          settled = true;
          attemptAbandoned = true;
          cleanup();
          reject(err);
        };
        const onAbort = () => {
          rejectAttempt(
            options.signal?.reason ??
              new DOMException("Session auth lock request aborted.", "AbortError")
          );
        };
        if (options.signal) {
          if (options.signal.aborted) {
            onAbort();
            return;
          }
          options.signal.addEventListener("abort", onAbort, { once: true });
        }
        timer = setTimeout(() => {
          rejectAttempt(
            new DOMException(
              "Timed out acquiring the session authentication lock.",
              "TimeoutError"
            )
          );
        }, Math.max(1, Math.floor(attemptBudgetMs)));
        tryAcquirePromise.then(
          (val) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(val);
          },
          (err) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(err);
          }
        );
      });
    } catch (err) {
      if (err instanceof IndexedDbUnavailableError) {
        throw new SessionAuthCoordinationUnavailableError();
      }
      throw err;
    }

    const acquired = typeof rawResult === "boolean" ? rawResult : Boolean(rawResult?.acquired);
    if (acquired) {
      if (options.signal?.aborted) {
        await Promise.resolve(
          leaseStore.release(SESSION_AUTH_LOCK_KEY, owner)
        ).catch(() => {});
        throw (
          options.signal.reason ??
          new DOMException("Session auth lock request aborted.", "AbortError")
        );
      }
      const providedFence =
        typeof rawResult === "object" && rawResult !== null
          ? parsePositiveSafeInt(rawResult.fence)
          : null;
      let authFence: number;
      if (providedFence !== null) {
        authFence = providedFence;
        if (authFence > inMemoryFenceFloor) {
          inMemoryFenceFloor = authFence;
        }
        writeStoredFenceFloor(authFence);
      } else {
        authFence = allocateLocalFence(currentNow);
      }
      return { owner, expiresAt, authFence };
    }

    if (options.signal?.aborted) {
      throw (
        options.signal.reason ??
        new DOMException("Session auth lock request aborted.", "AbortError")
      );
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
    await new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const onAbort = () => {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        reject(
          options.signal?.reason ??
            new DOMException("Session auth lock request aborted.", "AbortError")
        );
      };
      if (options.signal) {
        if (options.signal.aborted) {
          onAbort();
          return;
        }
        options.signal.addEventListener("abort", onAbort, { once: true });
      }
      timer = setTimeout(() => {
        timer = null;
        if (options.signal) {
          options.signal.removeEventListener("abort", onAbort);
        }
        resolve();
      }, waitMs);
    });
  }
}

/**
 * Runs an async session authentication operation under a cross-tab exclusive lock
 * (Web Locks API when available, IndexedDB `readwrite`-transaction atomic lease
 * with periodic heartbeat renewal otherwise), serialized with an in-tab FIFO queue.
 *
 * Fails closed with `SessionAuthCoordinationUnavailableError` if no cross-tab
 * coordination mechanism is available.
 */
export async function withSessionAuthLock<T>(
  fn: (leaseSignal: AbortSignal, authFence: number) => Promise<T> | T,
  options?: SessionAuthLockOptions
): Promise<T> {
  const now = options?.now ?? Date.now;
  const ttlMs = options?.lockTtlMs ?? SESSION_AUTH_LOCK_DEFAULT_TTL_MS;
  const pollIntervalMs = options?.pollIntervalMs ?? SESSION_AUTH_LOCK_POLL_MS;
  const maxWaitMs =
    options?.maxWaitMs ?? Math.max(SESSION_AUTH_LOCK_MAX_WAIT_MS, ttlMs + 5_000);
  const txTimeoutMs = options?.txTimeoutMs ?? IDB_TX_TIMEOUT_MS;

  const acquireTimeoutController = new AbortController();
  let acquireTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    acquireTimeoutController.abort(
      new DOMException(
        "Timed out waiting for the session authentication lock.",
        "TimeoutError"
      )
    );
  }, Math.max(1, Math.floor(maxWaitMs)));
  const linkedAcquire = linkAbortSignals([
    acquireTimeoutController.signal,
    ...(options?.signal ? [options.signal] : []),
  ]);
  const acquireSignal = linkedAcquire.signal;
  const clearAcquireWait = () => {
    if (acquireTimer !== null) {
      clearTimeout(acquireTimer);
      acquireTimer = null;
    }
    linkedAcquire.cleanup();
  };

  try {
    return await runInTabSerialized(async () => {
      const locks = resolveLockManager(options?.locks);
      if (locks) {
        if (acquireSignal.aborted) {
          throw (
            options?.signal?.reason ??
            acquireSignal.reason ??
            new DOMException("Session auth lock request aborted.", "AbortError")
          );
        }
        let lockGranted = false;
        let acquireAborted = false;
        let disarmAcquireAbort = () => {};
        const acquireAbortPromise = new Promise<never>((_, reject) => {
          const onAcquireAbort = () => {
            if (lockGranted) {
              return;
            }
            acquireAborted = true;
            reject(
              options?.signal?.reason ??
                acquireSignal.reason ??
                new DOMException("Session auth lock request aborted.", "AbortError")
            );
          };
          if (acquireSignal.aborted) {
            onAcquireAbort();
            return;
          }
          acquireSignal.addEventListener("abort", onAcquireAbort, { once: true });
          disarmAcquireAbort = () => {
            acquireSignal.removeEventListener("abort", onAcquireAbort);
          };
        });
        acquireAbortPromise.catch(() => {});

        try {
          const lockPromise = Promise.resolve().then(() =>
            locks.request(
              SESSION_AUTH_LOCK_NAME,
              { mode: "exclusive", signal: acquireSignal },
              () => {
                if (acquireAborted || acquireSignal.aborted) {
                  throw (
                    options?.signal?.reason ??
                    acquireSignal.reason ??
                    new DOMException("Session auth lock request aborted.", "AbortError")
                  );
                }
                lockGranted = true;
                disarmAcquireAbort();
                clearAcquireWait();
                const authFence = allocateLocalFence(now());
                return Promise.resolve(fn(new AbortController().signal, authFence));
              }
            )
          );
          lockPromise.catch(() => {});
          return await Promise.race([lockPromise, acquireAbortPromise]);
        } finally {
          disarmAcquireAbort();
          clearAcquireWait();
        }
      }

      const leaseStore = resolveLeaseStore(options?.leaseStore);
      if (!leaseStore) {
        throw new SessionAuthCoordinationUnavailableError();
      }

      let acquired: { owner: string; expiresAt: number; authFence: number };
      try {
        acquired = await acquireAtomicLease(leaseStore, {
          ttlMs,
          pollIntervalMs,
          maxWaitMs,
          txTimeoutMs,
          now,
          signal: acquireSignal,
        });
      } finally {
        clearAcquireWait();
      }

    const { owner, authFence } = acquired;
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
      if (stopped) {
        return;
      }
      // Enforce lease expiry even while a previous renewal call is stalled.
      if (checkLeaseExpiry()) {
        return;
      }
      if (activeRenew !== null) {
        return;
      }
      const nextExpiresAt = now() + ttlMs;
      const renewBudgetMs = Math.min(txTimeoutMs, Math.max(50, leaseExpiresAt - now()));
      let renewCall: Promise<boolean>;
      try {
        renewCall = raceWithTimeout(
          Promise.resolve(leaseStore.renew(SESSION_AUTH_LOCK_KEY, owner, nextExpiresAt)),
          renewBudgetMs,
          "Session auth lock lease renewal timed out."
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
      const callbackPromise = Promise.resolve(fn(leaseAbortController.signal, authFence));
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
      const cleanupTimeoutMs = Math.min(
        txTimeoutMs,
        Math.max(50, ttlMs),
        CLEANUP_TIMEOUT_CAP_MS
      );
      if (activeRenew !== null) {
        await raceWithTimeout(
          activeRenew,
          cleanupTimeoutMs,
          "Session auth lock renewal cleanup timed out."
        ).catch(() => {});
      }
      try {
        await raceWithTimeout(
          Promise.resolve(leaseStore.release(SESSION_AUTH_LOCK_KEY, owner)),
          cleanupTimeoutMs,
          "Session auth lock release timed out."
        );
      } catch {
        // ignore lease cleanup errors/timeouts
      }
    }
    }, acquireSignal);
  } finally {
    clearAcquireWait();
  }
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
  fn: (leaseSignal: AbortSignal, authFence: number) => Promise<T> | T,
  options?: SessionAuthLockOptions
): Promise<T> {
  // Snapshot already-tracked sign-outs BEFORE entering `withSessionAuthLock` so
  // a sign-out queued behind this sign-in can never deadlock the in-tab queue.
  const priorSignOuts = Array.from(pendingSignOuts);
  if (priorSignOuts.length > 0) {
    await Promise.all(priorSignOuts);
  }
  return withSessionAuthLock((leaseSignal, authFence) => fn(leaseSignal, authFence), options);
}

/**
 * Executes a sign-out `DELETE` fetch with a bounded timeout `AbortController`,
 * holding the cross-tab exclusive session-auth lock and registering it with the
 * shared in-tab sign-out barrier until settlement (including JSON body reading).
 */
export function performSignOutRequest(
  url: string,
  options?: {
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  } & SessionAuthLockOptions
): {
  promise: Promise<PerformSignOutResult>;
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
    async (leaseSignal, authFence): Promise<PerformSignOutResult> => {
      const { signal, cleanup } = linkAbortSignals([controller.signal, leaseSignal]);
      try {
        if (signal.aborted) {
          throw (
            signal.reason ??
            new DOMException("Sign-out request aborted.", "AbortError")
          );
        }
        const response = await fetchImpl(url, {
          method: "DELETE",
          headers: {
            [ADMIN_AUTH_FENCE_REQUEST_HEADER]: String(authFence),
          },
          signal,
        });
        if (response.ok) {
          notifyCrossTabSessionChanged("signed_out", authFence);
        }
        let rawBody: unknown;
        let bodyReadInterrupted = false;
        try {
          rawBody = await readJsonWithAbortSignal(
            response,
            signal,
            "Sign-out request timed out."
          );
        } catch {
          bodyReadInterrupted = true;
          rawBody = {};
        }
        const body =
          rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
            ? (rawBody as Record<string, unknown>)
            : {};
        return { response, body, bodyReadInterrupted, authFence };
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
      txTimeoutMs: options?.txTimeoutMs,
      now: options?.now,
      signal: controller.signal,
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

/**
 * Executes a sign-in `POST` request inside the shared cross-tab session-auth
 * barrier with a bounded timeout. Immediately notifies other tabs as soon as
 * `2xx` headers arrive (before reading the response body), then reads JSON with
 * `readJsonWithAbortSignal`. If the body parses cleanly with a higher
 * `sessionVersion > authFence`, emits a follow-up notification with that version.
 */
export async function performSignInRequest(
  url: string,
  payload: unknown,
  options?: {
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  } & SessionAuthLockOptions
): Promise<PerformSignInResult> {
  const timeoutMs = options?.timeoutMs ?? SIGN_IN_REQUEST_TIMEOUT_MS;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const lockTtlMs = Math.max(
    options?.lockTtlMs ?? 0,
    timeoutMs + SESSION_AUTH_LOCK_TTL_BUFFER_MS
  );
  const maxWaitMs =
    options?.maxWaitMs ?? Math.max(SESSION_AUTH_LOCK_MAX_WAIT_MS, lockTtlMs + 5_000);

  return runSignInWithSessionBarrier(
    async (leaseSignal, authFence): Promise<PerformSignInResult> => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort(
          new DOMException("Sign-in request timed out. Please try again.", "TimeoutError")
        );
      }, timeoutMs);
      const { signal, cleanup } = linkAbortSignals([controller.signal, leaseSignal]);
      try {
        if (signal.aborted) {
          throw (
            signal.reason ??
            new DOMException(
              "Sign-in request was interrupted. Please try again.",
              "AbortError"
            )
          );
        }
        const response = await fetchImpl(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            [ADMIN_AUTH_FENCE_REQUEST_HEADER]: String(authFence),
          },
          body: JSON.stringify(payload),
          signal,
        });
        // Notify sibling tabs immediately once 2xx headers arrive (Set-Cookie is already applied).
        if (response.ok) {
          notifyCrossTabSessionChanged("signed_in", authFence);
        }
        let data: unknown = {};
        let bodyReadInterrupted = false;
        try {
          data = await readJsonWithAbortSignal(
            response,
            signal,
            "Sign-in request timed out. Please try again."
          );
        } catch {
          bodyReadInterrupted = true;
          data = {};
        }
        if (response.ok && !bodyReadInterrupted) {
          const parsedVersion =
            data && typeof data === "object" && !Array.isArray(data)
              ? (data as { sessionVersion?: unknown }).sessionVersion
              : undefined;
          if (
            typeof parsedVersion === "number" &&
            Number.isSafeInteger(parsedVersion) &&
            parsedVersion > authFence
          ) {
            notifyCrossTabSessionChanged("signed_in", parsedVersion);
          }
        }
        return { response, data, authFence, bodyReadInterrupted };
      } finally {
        cleanup();
        clearTimeout(timeoutId);
      }
    },
    {
      locks: options?.locks,
      leaseStore: options?.leaseStore,
      lockTtlMs,
      pollIntervalMs: options?.pollIntervalMs,
      maxWaitMs,
      txTimeoutMs: options?.txTimeoutMs,
      now: options?.now,
      signal: options?.signal,
    }
  );
}

/**
 * Executes a hero slide image upload bound end-to-end to the initiating session
 * generation and abort signal: captures scope before file preparation, re-checks
 * currency after preparation and after session verification, passes the session
 * signal to `fetch` and `readTextWithAbortSignal`, and skips callbacks/throws if
 * the session rotated or aborted mid-flight.
 */
export async function executeHeroSlideImageUpload(
  options: ExecuteHeroSlideImageUploadOptions
): Promise<ExecuteHeroSlideImageUploadOutcome> {
  const scope = options.scope ?? options.onBeginSessionScopedAction?.() ?? null;
  if (scope && !scope.isCurrent()) {
    return { status: "stale" };
  }
  try {
    const preparedFile = options.prepareFile
      ? await options.prepareFile(options.file)
      : options.file;
    if (scope && !scope.isCurrent()) {
      return { status: "stale" };
    }
    if (options.onEnsureSessionVerified) {
      const verified = await options.onEnsureSessionVerified();
      if (scope && !scope.isCurrent()) {
        return { status: "stale" };
      }
      if (!verified) {
        throw new Error(
          "Another tab changed your session. Actions are paused until session verification succeeds."
        );
      }
    }
    const fetchImpl = options.fetchImpl ?? fetch;
    const formData = new FormData();
    formData.append("file", preparedFile);
    const res = await fetchImpl("/api/admin/hero-assets", {
      method: "POST",
      body: formData,
      signal: scope?.signal,
    });
    const rawText = scope
      ? await readTextWithAbortSignal(res, scope.signal, "Image upload was interrupted.")
      : await res.text();
    if (scope && !scope.isCurrent()) {
      return { status: "stale" };
    }
    let json: Record<string, unknown> | null = null;
    try {
      json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const detail = json?.detail;
      const msg =
        typeof detail === "string"
          ? detail
          : detail &&
            typeof detail === "object" &&
            typeof (detail as { message?: unknown }).message === "string"
          ? String((detail as { message: string }).message)
          : res.status === 401
          ? "Your administrator session expired. Please refresh and sign in again."
          : res.status === 413
          ? "Image file size exceeds the 650 KB limit."
          : "Could not upload image.";
      throw new Error(msg);
    }
    const meta = json as {
      url?: unknown;
      width?: unknown;
      height?: unknown;
      sizeBytes?: unknown;
    } | null;
    if (!meta || typeof meta.url !== "string" || !meta.url.trim()) {
      throw new Error("Server did not return a valid uploaded image URL.");
    }
    if (scope && !scope.isCurrent()) {
      return { status: "stale" };
    }
    const uploadedUrl = meta.url.trim();
    const width = typeof meta.width === "number" ? meta.width : undefined;
    const height = typeof meta.height === "number" ? meta.height : undefined;
    const sizeBytes = typeof meta.sizeBytes === "number" ? meta.sizeBytes : undefined;
    options.onUploaded?.({ url: uploadedUrl, width, height, sizeBytes });
    return { status: "uploaded", url: uploadedUrl, width, height, sizeBytes };
  } catch (err) {
    if (scope && !scope.isCurrent()) {
      return { status: "stale" };
    }
    throw err;
  }
}
