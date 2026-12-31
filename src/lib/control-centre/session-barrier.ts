/**
 * Shared client-side barrier coordinating sign-out (`DELETE /api/auth/session`)
 * with subsequent sign-in (`POST /api/auth/session` / `POST /api/auth/login`).
 *
 * Ensures an in-flight sign-out response (whose `Set-Cookie` header clears the
 * session cookie) settles before any new sign-in request is issued, preventing
 * a delayed sign-out from wiping a newly created session cookie even if another
 * error cleared the UI session while the sign-out was still pending.
 */

export const SIGN_OUT_REQUEST_TIMEOUT_MS = 20_000;

const pendingSignOuts = new Set<Promise<void>>();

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
 * Executes a sign-out `DELETE` fetch with a bounded timeout `AbortController`
 * and registers it with the shared sign-out barrier until settlement.
 */
export function performSignOutRequest(
  url: string,
  options?: {
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  }
): {
  promise: Promise<Response>;
  abort: () => void;
} {
  const timeoutMs = options?.timeoutMs ?? SIGN_OUT_REQUEST_TIMEOUT_MS;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new DOMException("Sign-out request timed out.", "TimeoutError"));
  }, timeoutMs);

  const rawPromise = (async () => {
    try {
      return await fetchImpl(url, {
        method: "DELETE",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  })();

  const promise = trackPendingSignOut(rawPromise);
  return {
    promise,
    abort: () => {
      clearTimeout(timeoutId);
      if (!controller.signal.aborted) {
        controller.abort(new DOMException("Sign-out request aborted.", "AbortError"));
      }
    },
  };
}
