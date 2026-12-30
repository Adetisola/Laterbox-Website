export const ADMIN_SESSION_COOKIE_NAME = "laterbox_cc_session";

const ALLOWED_PROXY_PATHS: ReadonlyArray<RegExp> = [
  /^me$/,
  /^overview$/,
  /^releases$/,
  /^analytics\/overview$/,
  /^analytics\/installs$/,
  /^analytics\/watch-retention$/,
  /^analytics\/experiments$/,
  /^traffic\/overview$/,
  /^status\/overview$/,
  /^status\/refresh$/,
  /^status\/test-alert$/,
  /^ei\/overview$/,
  /^notifications\/overview$/,
  /^ei\/catalog\/status$/,
  /^ei\/catalog\/sync$/,
  /^ei\/catalog\/migrate$/,
  /^capabilities$/,
  /^published$/,
  /^draft$/,
  /^draft\/validate$/,
  /^publish$/,
  /^revisions$/,
  /^revisions\/\d+$/,
  /^rollback$/,
  /^audit$/,
  /^session\/revoke$/,
];

export function resolveAllowedAdminProxyPath(segments: string[] | undefined): string | null {
  if (!segments || segments.length === 0) return null;
  for (const seg of segments) {
    if (!seg || seg === "." || seg === ".." || seg.includes("/") || seg.includes("\\")) {
      return null;
    }
  }
  const joined = segments.join("/");
  const isAllowed = ALLOWED_PROXY_PATHS.some((pattern) => pattern.test(joined));
  return isAllowed ? joined : null;
}

export function resolveUpstreamAdminPath(targetPath: string): string {
  if (targetPath.startsWith("ei/catalog/")) {
    return `/ei/v3/admin/catalog/${targetPath.slice("ei/catalog/".length)}`;
  }
  return `/config/v1/admin/${targetPath}`;
}

export function isSameOriginMutationAllowed(headers: {
  origin?: string | null;
  host?: string | null;
  referer?: string | null;
  protocol?: string | null;
  forwardedProto?: string | null;
}): boolean {
  const host = headers.host?.trim().toLowerCase();
  if (!host) return false;

  const rawProto = (headers.forwardedProto || headers.protocol || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:$/, "");
  const expectedProtocol =
    rawProto === "http" || rawProto === "https" ? `${rawProto}:` : null;

  const checkUrlMatchesHost = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return false;
      }
      if (expectedProtocol && parsed.protocol !== expectedProtocol) {
        return false;
      }
      return parsed.host.toLowerCase() === host;
    } catch {
      return false;
    }
  };

  if (headers.origin) {
    return checkUrlMatchesHost(headers.origin);
  }
  if (headers.referer) {
    return checkUrlMatchesHost(headers.referer);
  }
  return false;
}

const UPSTREAM_TIMEOUT_NAMES = new Set(["TimeoutError", "AbortError"]);
const UPSTREAM_TIMEOUT_CODES = new Set([
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "ETIMEDOUT",
  "ABORT_ERR",
]);

export function isUpstreamTimeoutError(err: unknown): boolean {
  const visited = new Set<unknown>();
  let current: unknown = err;
  for (let depth = 0; depth <= 5 && current !== null && current !== undefined; depth += 1) {
    if (typeof current !== "object" || visited.has(current)) break;
    visited.add(current);
    const rec = current as { name?: unknown; code?: unknown; cause?: unknown };
    if (typeof rec.name === "string" && UPSTREAM_TIMEOUT_NAMES.has(rec.name)) {
      return true;
    }
    if (typeof rec.code === "string" && UPSTREAM_TIMEOUT_CODES.has(rec.code)) {
      return true;
    }
    current = rec.cause;
  }
  return false;
}

export function getBackendApiBaseUrl(): string {
  const raw =
    process.env.LATERBOX_BACKEND_URL?.trim() ||
    "https://api.laterbox.xyz";
  return raw.replace(/\/+$/, "");
}

export function buildSessionCookieHeader(
  sessionCookie: string,
  maxAgeSeconds: number,
  isProductionOrHttps: boolean
): string {
  const safeMaxAge =
    Number.isFinite(maxAgeSeconds) && maxAgeSeconds > 0
      ? Math.max(60, Math.floor(maxAgeSeconds))
      : 60;
  const parts = [
    `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(sessionCookie)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${safeMaxAge}`,
  ];
  if (isProductionOrHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(isProductionOrHttps: boolean): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isProductionOrHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function extractSessionCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = pair.slice(0, eqIndex).trim();
    if (key === ADMIN_SESSION_COOKIE_NAME) {
      const value = pair.slice(eqIndex + 1).trim();
      if (!value) return null;
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

export function mapFirebaseSignInRestError(rawErrorMessage?: string): {
  status: number;
  message: string;
} {
  const code = (rawErrorMessage || "").trim().toUpperCase().split(":")[0].trim();
  if (
    code === "INVALID_LOGIN_CREDENTIALS" ||
    code === "EMAIL_NOT_FOUND" ||
    code === "INVALID_PASSWORD" ||
    code === "INVALID_EMAIL"
  ) {
    return { status: 401, message: "Invalid email address or password." };
  }
  if (code === "USER_DISABLED") {
    return { status: 403, message: "This administrator account has been disabled." };
  }
  if (code === "TOO_MANY_ATTEMPTS_TRY_LATER" || code.startsWith("TOO_MANY_ATTEMPTS")) {
    return { status: 429, message: "Too many sign-in attempts. Please wait a few minutes and try again." };
  }
  return { status: 401, message: "Authentication failed. Verify your credentials and try again." };
}

export function isFirebaseNetworkAuthError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code?: unknown }).code || "") : "";
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code.includes("auth/network-request-failed") ||
    msg.includes("auth/network-request-failed") ||
    msg.includes("ERR_CONNECTION") ||
    msg.includes("ERR_NAME_NOT_RESOLVED")
  );
}

export async function readRequestTextWithByteLimit(
  req: Request,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false }> {
  const rawContentLen = req.headers.get("content-length");
  if (rawContentLen) {
    const contentLen = Number(rawContentLen);
    if (Number.isFinite(contentLen) && contentLen > maxBytes) {
      return { ok: false };
    }
  }

  if (!req.body) {
    return { ok: true, text: "" };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return { ok: true, text: Buffer.concat(chunks, totalBytes).toString("utf8") };
}
