/**
 * Server-only module for Firebase anonymous guest authentication on the
 * website. Verifies Firebase ID tokens, enforces rate limits, and builds
 * upstream headers (including HMAC signature via upstream-service-auth)
 * for calls to the MovieBox backend. Must only be imported from
 * server-side Next.js code.
 */
import { createPublicKey, createVerify } from "node:crypto";
import {
  canonicalizeQuery,
  getWebServiceHeaderName,
  signRequest,
} from "./upstream-service-auth.ts";

export type GuestEndpointCategory = "catalogue" | "stream" | "inbox";

export interface VerifiedGuestSession {
  uid: string;
  idToken: string;
  appCheckToken?: string;
  clientIp: string;
  issuedAt: number;
  expiresAt: number;
}

export class GuestAuthError extends Error {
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
    this.name = "GuestAuthError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export type PublicKeyResolver = (
  kid: string,
  forceRefresh?: boolean
) => Promise<string | null>;

const GOOGLE_SECURETOKEN_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

const CATEGORY_LIMITS: Record<
  GuestEndpointCategory,
  { maxPerUid: number; maxPerIp: number; windowMs: number }
> = {
  catalogue: { maxPerUid: 60, maxPerIp: 120, windowMs: 60_000 },
  stream: { maxPerUid: 20, maxPerIp: 40, windowMs: 60_000 },
  inbox: { maxPerUid: 30, maxPerIp: 60, windowMs: 60_000 },
};

const AUTH_FAILURE_MAX = 20;
const AUTH_FAILURE_WINDOW_MS = 300_000;
const MAX_BUCKET_KEYS = 5_000;

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAt = 0;
let lastCertRefreshAt = 0;

const rateBuckets = new Map<string, number[]>();
const failureBuckets = new Map<string, number[]>();

export function resetGuestAuthRateLimitsForTesting(): void {
  rateBuckets.clear();
  failureBuckets.clear();
}

export function getExpectedFirebaseProjectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    "gen-lang-client-0860665988"
  ).trim();
}

export function isFirebaseWebConfiguredServerSide(): boolean {
  return Boolean(
    (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "").trim() &&
      getExpectedFirebaseProjectId()
  );
}

function pruneBuckets(map: Map<string, number[]>, cutoff: number): void {
  if (map.size < MAX_BUCKET_KEYS) return;
  for (const [k, vals] of map.entries()) {
    if (vals.length === 0 || vals[vals.length - 1] <= cutoff) {
      map.delete(k);
    }
  }
  while (map.size >= MAX_BUCKET_KEYS) {
    const oldest = map.keys().next().value;
    if (!oldest) break;
    map.delete(oldest);
  }
}

export function extractClientIp(headers: Headers): string {
  if (process.env.VERCEL === "1") {
    const vercelFwd = (headers.get("x-vercel-forwarded-for") || "")
      .split(",")[0]
      .trim();
    if (vercelFwd) return vercelFwd;
  }
  const realIp = (headers.get("x-real-ip") || "").trim();
  if (realIp) return realIp;
  const xffParts = (headers.get("x-forwarded-for") || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (xffParts.length > 0) return xffParts[xffParts.length - 1];
  return "local";
}

export function checkAuthFailureLimit(ip: string, nowMs = Date.now()): void {
  const cutoff = nowMs - AUTH_FAILURE_WINDOW_MS;
  pruneBuckets(failureBuckets, cutoff);
  const recent = (failureBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  failureBuckets.set(ip, recent);
  if (recent.length >= AUTH_FAILURE_MAX) {
    const retrySec = Math.max(
      1,
      Math.ceil((AUTH_FAILURE_WINDOW_MS - (nowMs - recent[0])) / 1000)
    );
    throw new GuestAuthError(
      429,
      "auth_rate_limited",
      "Too many failed authentication attempts. Please try again later.",
      retrySec
    );
  }
}

export function recordAuthFailure(ip: string, nowMs = Date.now()): void {
  const cutoff = nowMs - AUTH_FAILURE_WINDOW_MS;
  pruneBuckets(failureBuckets, cutoff);
  const recent = (failureBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  recent.push(nowMs);
  failureBuckets.set(ip, recent);
}

export function enforceGuestRateLimit(
  uid: string,
  ip: string,
  category: GuestEndpointCategory,
  nowMs = Date.now()
): void {
  const cfg = CATEGORY_LIMITS[category];
  const cutoff = nowMs - cfg.windowMs;
  pruneBuckets(rateBuckets, cutoff);

  const uidKey = `uid:${category}:${uid}`;
  const ipKey = `ip:${category}:${ip}`;
  const uidHits = (rateBuckets.get(uidKey) ?? []).filter((ts) => ts > cutoff);
  const ipHits = (rateBuckets.get(ipKey) ?? []).filter((ts) => ts > cutoff);

  if (uidHits.length >= cfg.maxPerUid) {
    const retrySec = Math.max(
      1,
      Math.ceil((cfg.windowMs - (nowMs - uidHits[0])) / 1000)
    );
    throw new GuestAuthError(
      429,
      "guest_rate_limited",
      "Guest session rate limit reached. Please wait a moment and try again.",
      retrySec
    );
  }

  if (ipHits.length >= cfg.maxPerIp) {
    const retrySec = Math.max(
      1,
      Math.ceil((cfg.windowMs - (nowMs - ipHits[0])) / 1000)
    );
    throw new GuestAuthError(
      429,
      "guest_rate_limited",
      "Network rate limit reached. Please wait a moment and try again.",
      retrySec
    );
  }

  uidHits.push(nowMs);
  ipHits.push(nowMs);
  rateBuckets.set(uidKey, uidHits);
  rateBuckets.set(ipKey, ipHits);
}

const defaultGoogleKeyResolver: PublicKeyResolver = async (
  kid: string,
  forceRefresh = false
): Promise<string | null> => {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedCerts &&
    now < cachedCertsExpiresAt &&
    cachedCerts[kid]
  ) {
    return cachedCerts[kid] ?? null;
  }
  if (forceRefresh && cachedCerts && now - lastCertRefreshAt < 60_000) {
    return cachedCerts[kid] ?? null;
  }

  const res = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`Failed fetching SecureToken certs: HTTP ${res.status}`);
  }
  const json = (await res.json()) as Record<string, string>;
  const cc = res.headers.get("cache-control") || "";
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch
    ? Math.max(60_000, Number(maxAgeMatch[1]) * 1000)
    : 3_600_000;

  cachedCerts = json;
  cachedCertsExpiresAt = now + ttlMs;
  lastCertRefreshAt = now;
  return json[kid] ?? null;
};

function decodeJwtSegment(seg: string): Record<string, unknown> {
  const json = Buffer.from(seg, "base64url").toString("utf8");
  const parsed = JSON.parse(json) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid JWT segment");
  }
  return parsed as Record<string, unknown>;
}

export async function verifyFirebaseAnonymousIdToken(
  token: string,
  options?: {
    projectId?: string;
    nowMs?: number;
    keyResolver?: PublicKeyResolver;
  }
): Promise<{ uid: string; issuedAt: number; expiresAt: number }> {
  const clean = token.trim();
  if (!clean) {
    throw new GuestAuthError(
      401,
      "guest_token_missing",
      "Missing X-Firebase-Auth guest ID token."
    );
  }

  const parts = clean.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new GuestAuthError(
      401,
      "guest_token_malformed",
      "Malformed Firebase ID token."
    );
  }

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = decodeJwtSegment(parts[0]);
    payload = decodeJwtSegment(parts[1]);
  } catch {
    throw new GuestAuthError(
      401,
      "guest_token_malformed",
      "Malformed Firebase ID token JSON."
    );
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    throw new GuestAuthError(
      401,
      "guest_token_invalid_header",
      "Unsupported Firebase token signing header."
    );
  }

  const projectId = (options?.projectId || getExpectedFirebaseProjectId()).trim();
  const resolver = options?.keyResolver ?? defaultGoogleKeyResolver;

  let pem = await resolver(header.kid, false);
  if (!pem) {
    pem = await resolver(header.kid, true);
  }
  if (!pem) {
    throw new GuestAuthError(
      401,
      "guest_token_unknown_kid",
      "Unknown Firebase signing key."
    );
  }

  try {
    const pubKey = createPublicKey(pem);
    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const validSig = verifier.verify(
      pubKey,
      Buffer.from(parts[2], "base64url")
    );
    if (!validSig) {
      throw new GuestAuthError(
        401,
        "guest_token_bad_signature",
        "Firebase ID token signature verification failed."
      );
    }
  } catch (err) {
    if (err instanceof GuestAuthError) throw err;
    throw new GuestAuthError(
      401,
      "guest_token_bad_signature",
      "Invalid Firebase ID token signature."
    );
  }

  const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  const leewaySec = 30;
  const exp = typeof payload.exp === "number" ? payload.exp : NaN;
  const iat = typeof payload.iat === "number" ? payload.iat : NaN;
  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const aud = typeof payload.aud === "string" ? payload.aud.trim() : "";
  const iss = typeof payload.iss === "string" ? payload.iss.trim() : "";

  if (!Number.isFinite(exp) || exp <= nowSec - leewaySec) {
    throw new GuestAuthError(
      401,
      "guest_token_expired",
      "Firebase guest token has expired."
    );
  }
  if (!Number.isFinite(iat) || iat > nowSec + leewaySec) {
    throw new GuestAuthError(
      401,
      "guest_token_invalid_iat",
      "Firebase guest token issuance timestamp is invalid."
    );
  }
  if (aud !== projectId || iss !== `https://securetoken.google.com/${projectId}`) {
    throw new GuestAuthError(
      401,
      "guest_token_wrong_project",
      "Firebase token audience or issuer does not match Laterbox project."
    );
  }
  if (!sub || sub.length > 128) {
    throw new GuestAuthError(
      401,
      "guest_token_missing_sub",
      "Firebase token is missing a valid subject UID."
    );
  }

  const fbClaim =
    payload.firebase && typeof payload.firebase === "object"
      ? (payload.firebase as Record<string, unknown>)
      : null;
  const signInProvider =
    typeof fbClaim?.sign_in_provider === "string"
      ? fbClaim.sign_in_provider.trim().toLowerCase()
      : "";
  if (signInProvider !== "anonymous") {
    throw new GuestAuthError(
      401,
      "guest_provider_invalid",
      "Guest authentication header requires a Firebase anonymous session."
    );
  }

  return { uid: sub, issuedAt: iat, expiresAt: exp };
}

export async function authenticateWebGuestRequest(
  headers: Headers,
  category: GuestEndpointCategory,
  options?: {
    projectId?: string;
    nowMs?: number;
    keyResolver?: PublicKeyResolver;
    requireTokenWhenConfigured?: boolean;
  }
): Promise<VerifiedGuestSession | null> {
  const clientHeader = (headers.get("x-laterbox-client") || "").trim().toLowerCase();
  const rawToken = (headers.get("x-firebase-auth") || "").trim();
  const rawAppCheck = (headers.get("x-firebase-appcheck") || "").trim();
  const clientIp = extractClientIp(headers);
  const nowMs = options?.nowMs ?? Date.now();

  // Never accept or allow spoofed Android version headers on web routes
  if (headers.get("x-laterbox-version-code")) {
    throw new GuestAuthError(
      400,
      "forbidden_android_version_header",
      "Web clients must identify with X-Laterbox-Client: web and must not send X-Laterbox-Version-Code."
    );
  }

  const mustRequire =
    options?.requireTokenWhenConfigured ?? isFirebaseWebConfiguredServerSide();

  if (!rawToken) {
    if (mustRequire) {
      if (clientHeader !== "web") {
        throw new GuestAuthError(
          400,
          "invalid_client_header",
          "Expected X-Laterbox-Client: web header."
        );
      }
      throw new GuestAuthError(
        401,
        "guest_token_missing",
        "Missing X-Firebase-Auth guest authentication token."
      );
    }
    return null;
  }

  if (clientHeader !== "web") {
    throw new GuestAuthError(
      400,
      "invalid_client_header",
      "Expected X-Laterbox-Client: web header alongside X-Firebase-Auth."
    );
  }

  checkAuthFailureLimit(clientIp, nowMs);

  try {
    const verified = await verifyFirebaseAnonymousIdToken(rawToken, {
      projectId: options?.projectId,
      nowMs,
      keyResolver: options?.keyResolver,
    });
    enforceGuestRateLimit(verified.uid, clientIp, category, nowMs);
    return {
      uid: verified.uid,
      idToken: rawToken,
      appCheckToken: rawAppCheck || undefined,
      clientIp,
      issuedAt: verified.issuedAt,
      expiresAt: verified.expiresAt,
    };
  } catch (err) {
    if (err instanceof GuestAuthError && err.status === 401) {
      recordAuthFailure(clientIp, nowMs);
    }
    throw err;
  }
}

export interface BuildUpstreamGuestHeadersOptions {
  method?: string;
  path?: string;
  query?: string;
  body?: string | null;
}

export function buildUpstreamGuestHeaders(
  session: VerifiedGuestSession,
  options: BuildUpstreamGuestHeadersOptions = {}
): Record<string, string> {
  const out: Record<string, string> = {
    Accept: "application/json",
    "X-Firebase-Auth": session.idToken,
    "X-Laterbox-Client": "web",
  };
  if (session.appCheckToken) {
    out["X-Firebase-AppCheck"] = session.appCheckToken;
  }

  // Attach website-server HMAC signature when route information is provided.
  // The backend verifies this to exempt verified website requests from Android
  // version enforcement. X-Laterbox-Client alone is never trusted for this.
  if (options.method && options.path !== undefined) {
    const signature = signRequest({
      method: options.method,
      path: options.path,
      query: options.query,
      body: options.body ?? null,
    });
    out[getWebServiceHeaderName()] = signature;
  }

  return out;
}
