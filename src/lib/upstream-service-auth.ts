/**
 * Server-only module for website-to-backend HMAC request signing.
 * Must only be imported from server-side Next.js code (Route Handlers,
 * server functions). Never import from "use client" components or browser
 * bundles. The shared secret LATERBOX_WEB_SERVICE_KEY must never reach
 * the browser.
 */
import { createHmac, createHash, randomBytes } from "node:crypto";

const HEADER_NAME = "X-Laterbox-Web-Service";
const PROTOCOL_VERSION = "v1";
const MAX_CLOCK_SKEW_SECONDS = 60;

/**
 * Reads the shared HMAC secret from the server environment.
 * Throws if the secret is missing or empty. Never logs the value.
 */
export function getWebServiceSecret(): string {
  const raw = (process.env.LATERBOX_WEB_SERVICE_KEY || "").trim();
  if (!raw) {
    throw new Error(
      "LATERBOX_WEB_SERVICE_KEY is not configured on the website server."
    );
  }
  return raw;
}

/**
 * Builds the deterministic canonical request string used by both the
 * website signer and the backend verifier. Both sides must implement
 * this identically.
 *
 * Format (LF-joined):
 *   v1
 *   <METHOD>
 *   <PATH>
 *   <CANONICAL_QUERY>
 *   <TIMESTAMP>
 *   <NONCE>
 *   <BODY_HASH>
 *
 * - PATH is the actual request URL pathname (e.g. /detail/12345), NOT the
 *   route template (/detail/{subject_id}). Signing the actual pathname
 *   prevents signature reuse across different resource identifiers.
 * - CANONICAL_QUERY is sorted, percent-encoded key=value pairs joined by &.
 *   Empty string when there are no query parameters.
 * - TIMESTAMP is Unix seconds (integer).
 * - NONCE is a cryptographically random hex string.
 * - BODY_HASH is lowercase hex SHA-256 of the exact request body bytes.
 *   Empty string for GET or bodyless requests.
 */
export function buildCanonicalRequest(
  method: string,
  path: string,
  canonicalQuery: string,
  timestamp: number,
  nonce: string,
  bodyHash: string
): string {
  return [
    PROTOCOL_VERSION,
    method.toUpperCase(),
    path,
    canonicalQuery,
    String(timestamp),
    nonce,
    bodyHash,
  ].join("\n");
}

/**
 * Canonicalizes a query string for signing. Decoded key/value pairs are sorted
 * by key then value, percent-encoded (matching Python quote(safe="!'()*")),
 * and joined with &.
 */
export function canonicalizeQuery(query: string): string {
  if (!query || !query.trim()) return "";

  const params = new URLSearchParams(query);
  const entries: Array<[string, string]> = [];
  for (const [key, value] of params) {
    entries.push([key, value]);
  }
  entries.sort(([aKey, aVal], [bKey, bVal]) => {
    if (aKey !== bKey) return aKey < bKey ? -1 : 1;
    return aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
  });
  return entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

/**
 * Computes the lowercase hex SHA-256 hash of a request body string.
 * Returns empty string for null/undefined/empty bodies.
 */
export function hashBody(body: string | null | undefined): string {
  if (!body) return "";
  return createHash("sha256").update(body, "utf8").digest("hex");
}

/**
 * Generates a cryptographically secure random nonce as a hex string.
 */
export function generateNonce(): string {
  return randomBytes(16).toString("hex");
}

/**
 * Returns the current time in Unix seconds.
 */
export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Signs an outgoing MovieBox request and returns the value for the
 * X-Laterbox-Web-Service header.
 *
 * The website server calls this before forwarding to the backend. The
 * backend verifies the same canonical string to confirm the request
 * originated from the authorised website server.
 */
export function signRequest(options: {
  method: string;
  path: string;
  query?: string;
  body?: string | null;
  timestamp?: number;
  nonce?: string;
}): string {
  const secret = getWebServiceSecret();
  const timestamp = options.timestamp ?? nowSeconds();
  const nonce = options.nonce ?? generateNonce();
  const canonicalQuery = canonicalizeQuery(options.query ?? "");
  const bodyHash = hashBody(options.body ?? null);

  const canonical = buildCanonicalRequest(
    options.method,
    options.path,
    canonicalQuery,
    timestamp,
    nonce,
    bodyHash
  );

  const sig = createHmac("sha256", secret)
    .update(canonical, "utf8")
    .digest("hex");

  return `${PROTOCOL_VERSION}=${timestamp}.${nonce}.${sig}`;
}

/**
 * Parses and validates an incoming X-Laterbox-Web-Service header value.
 * Returns { timestamp, nonce, signature } or null if malformed.
 * Does not verify the signature itself — callers must compare with
 * crypto.timingSafeEqual.
 */
export function parseWebServiceHeader(
  headerValue: string | null
): { timestamp: number; nonce: string; signature: string } | null {
  if (!headerValue || !headerValue.startsWith(`${PROTOCOL_VERSION}=`)) {
    return null;
  }

  const payload = headerValue.slice(`${PROTOCOL_VERSION}=`.length);
  const parts = payload.split(".");
  if (parts.length !== 3) return null;

  const [timestampStr, nonce, signature] = parts;
  if (!timestampStr || !nonce || !signature) return null;

  const timestamp = Number(timestampStr);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;

  return { timestamp, nonce, signature };
}

/**
 * Returns the header name used for the website service signature.
 */
export function getWebServiceHeaderName(): string {
  return HEADER_NAME;
}

/**
 * Returns the maximum allowed clock skew in seconds.
 */
export function getMaxClockSkewSeconds(): number {
  return MAX_CLOCK_SKEW_SECONDS;
}
