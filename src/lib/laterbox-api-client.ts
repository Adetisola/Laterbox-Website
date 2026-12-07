"use client";

import {
  ensureAnonymousGuestToken,
  getOptionalWebAppCheckToken,
  resetAnonymousSessionAndRefreshToken,
} from "./firebase-client";

export class LaterboxApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "LaterboxApiClientError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function buildWebAuthHeaders(
  tokenOverride?: string | null
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "X-Laterbox-Client": "web",
  };
  const token =
    tokenOverride !== undefined
      ? tokenOverride
      : await ensureAnonymousGuestToken(false);
  if (token) {
    headers["X-Firebase-Auth"] = token;
  }
  const appCheck = await getOptionalWebAppCheckToken();
  if (appCheck) {
    headers["X-Firebase-AppCheck"] = appCheck;
  }
  return headers;
}

export async function laterboxAuthenticatedFetch(
  input: string,
  init?: RequestInit
): Promise<Response> {
  const baseHeaders = new Headers(init?.headers);
  const authHeaders = await buildWebAuthHeaders();
  for (const [k, v] of Object.entries(authHeaders)) {
    baseHeaders.set(k, v);
  }

  let res = await fetch(input, { ...init, headers: baseHeaders });

  // Handle expired or revoked Firebase anonymous session transparently (max 2 recovery steps)
  if (res.status === 401) {
    const refreshed = await ensureAnonymousGuestToken(true);
    if (refreshed) {
      baseHeaders.set("X-Firebase-Auth", refreshed);
      res = await fetch(input, { ...init, headers: baseHeaders });
    }
    if (res.status === 401) {
      const recreated = await resetAnonymousSessionAndRefreshToken();
      if (recreated) {
        baseHeaders.set("X-Firebase-Auth", recreated);
        res = await fetch(input, { ...init, headers: baseHeaders });
      }
    }
  }

  if (res.status === 429) {
    const retryHdr = Number(res.headers.get("retry-after") || "0");
    let msg = "Guest rate limit reached. Please wait a moment and try again.";
    try {
      const errBody = (await res.clone().json()) as {
        error?: string;
        message?: string;
        detail?: { message?: string };
      };
      msg =
        errBody.detail?.message ||
        errBody.message ||
        errBody.error ||
        msg;
    } catch {
      // ignore non-json 429
    }
    throw new LaterboxApiClientError(
      429,
      "rate_limited",
      msg,
      Number.isFinite(retryHdr) && retryHdr > 0 ? retryHdr : undefined
    );
  }

  if (res.status === 426) {
    throw new LaterboxApiClientError(
      426,
      "version_gate_blocked",
      "The upstream API rejected X-Laterbox-Client: web with HTTP 426 (Android version policy applied to web client)."
    );
  }

  return res;
}
