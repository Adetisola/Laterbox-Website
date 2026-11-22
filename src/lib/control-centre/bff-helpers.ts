export const ADMIN_SESSION_COOKIE_NAME = "laterbox_cc_session";

const ALLOWED_PROXY_PATHS: ReadonlyArray<RegExp> = [
  /^me$/,
  /^overview$/,
  /^releases$/,
  /^analytics\/overview$/,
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

export function isSameOriginMutationAllowed(headers: {
  origin?: string | null;
  host?: string | null;
  referer?: string | null;
}): boolean {
  const host = headers.host?.trim().toLowerCase();
  if (!host) return false;

  const checkUrlMatchesHost = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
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

export function getBackendApiBaseUrl(): string {
  const raw =
    process.env.LATERBOX_BACKEND_URL?.trim() ||
    "https://laterbox-moviebox-api.vercel.app";
  return raw.replace(/\/+$/, "");
}

export function buildSessionCookieHeader(
  sessionCookie: string,
  maxAgeSeconds: number,
  isProductionOrHttps: boolean
): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(sessionCookie)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(60, Math.floor(maxAgeSeconds))}`,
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
