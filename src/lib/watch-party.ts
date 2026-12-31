import type { Metadata } from "next";
import {
  computePosterCacheVersion,
  isPublicHttpsImageUrl,
  safeImageUrl,
} from "./shared-title.ts";

export type WatchPartyState =
  | "SCHEDULED"
  | "LIVE"
  | "COMPLETED"
  | "CANCELLED"
  | "EXPIRED";

export type WatchPartyContentType = "movie" | "episode";

export interface WatchPartyPreview {
  invite_token: string;
  party_name: string;
  state: WatchPartyState;
  content_type: WatchPartyContentType;
  content_title: string;
  episode_title: string | null;
  season_number: number | null;
  episode_number: number | null;
  poster_url: string | null;
  scheduled_start_at_ms: number | null;
  requires_passcode: boolean;
  active_participant_count: number;
  server_time_ms: number;
}

const WATCH_PARTY_TOKEN_REGEX = /^[A-Za-z0-9_-]{16,64}$/;
const DEFAULT_SITE_ORIGIN = "https://laterbox.xyz";
const VALID_STATES = new Set<WatchPartyState>([
  "SCHEDULED",
  "LIVE",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
]);

const STATE_LABELS: Record<WatchPartyState, string> = {
  SCHEDULED: "Upcoming",
  LIVE: "Live now",
  COMPLETED: "Ended",
  CANCELLED: "Cancelled",
  EXPIRED: "Unavailable",
};

function normalizeOrigin(siteBaseUrl: string): string {
  const cleaned = siteBaseUrl.trim().replace(/\/+$/, "");
  if (cleaned.startsWith("https://") || cleaned.startsWith("http://")) {
    return cleaned;
  }
  return DEFAULT_SITE_ORIGIN;
}

function asTrimmedString(raw: unknown, maxLen = 200): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1).trimEnd()}…` : cleaned;
}

function asPositiveInt(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return null;
  }
  return Math.floor(raw);
}

function asNonNegativeInt(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) {
    return 0;
  }
  return Math.floor(raw);
}

const MAX_VALID_DATE_MS = 8_640_000_000_000_000;

function asTimestampMs(raw: unknown): number | null {
  if (
    typeof raw !== "number" ||
    !Number.isFinite(raw) ||
    raw <= 0 ||
    raw > MAX_VALID_DATE_MS
  ) {
    return null;
  }
  return Math.round(raw);
}

export function validateWatchPartyToken(raw: string): string | null {
  if (typeof raw !== "string" || !raw) return null;

  let decoded = "";
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }

  if (!decoded) return null;
  if (decoded.includes("/") || decoded.includes("\\") || decoded.includes("..")) {
    return null;
  }
  if (!WATCH_PARTY_TOKEN_REGEX.test(decoded)) {
    return null;
  }

  return decoded;
}

export function getWatchPartyStateLabel(state: WatchPartyState): string {
  return STATE_LABELS[state];
}

export function buildWatchPartyEpisodeLabel(
  preview: Pick<WatchPartyPreview, "content_type" | "season_number" | "episode_number">
): string | null {
  if (preview.content_type !== "episode") return null;
  const season = preview.season_number;
  const episode = preview.episode_number;
  if (season !== null && episode !== null) {
    return `S${season} · E${episode}`;
  }
  if (episode !== null) {
    return `Episode ${episode}`;
  }
  return null;
}

export function buildWatchPartyCanonicalUrl(
  token: string,
  siteBaseUrl = DEFAULT_SITE_ORIGIN
): string {
  const origin = normalizeOrigin(siteBaseUrl);
  return `${origin}/party/${encodeURIComponent(token)}`;
}

export function buildWatchPartyAndroidIntentUrl(
  token: string,
  siteBaseUrl = DEFAULT_SITE_ORIGIN
): string {
  const encodedToken = encodeURIComponent(token);
  const fallbackUrl = buildWatchPartyCanonicalUrl(token, siteBaseUrl);
  return `intent://laterbox.xyz/party/${encodedToken}#Intent;scheme=https;package=com.laterbox.app;S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end`;
}

export function buildWatchPartyDebugDeepLink(token: string): string {
  return `laterbox-debug://party/${encodeURIComponent(token)}`;
}

/**
 * Strictly whitelists public watch-party preview fields so private backend data
 * (passcodes, participant aliases, internal room IDs, stream URLs) can never pass through.
 */
export function parseWatchPartyPreview(
  raw: unknown,
  expectedToken: string
): WatchPartyPreview | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;

  const rawState = typeof data.state === "string" ? data.state.trim().toUpperCase() : "";
  if (!VALID_STATES.has(rawState as WatchPartyState)) return null;
  const state = rawState as WatchPartyState;

  const rawContentType =
    typeof data.content_type === "string" ? data.content_type.trim().toLowerCase() : "";
  if (rawContentType !== "movie" && rawContentType !== "episode") return null;
  const contentType = rawContentType as WatchPartyContentType;

  const partyName = asTrimmedString(data.party_name, 140);
  const contentTitle = asTrimmedString(data.content_title, 180);
  if (!partyName || !contentTitle) return null;

  let inviteToken = expectedToken;
  if (data.invite_token !== undefined && data.invite_token !== null) {
    const parsedToken =
      typeof data.invite_token === "string"
        ? validateWatchPartyToken(data.invite_token)
        : null;
    if (!parsedToken || parsedToken !== expectedToken) return null;
    inviteToken = parsedToken;
  }

  return {
    invite_token: inviteToken,
    party_name: partyName,
    state,
    content_type: contentType,
    content_title: contentTitle,
    episode_title: asTrimmedString(data.episode_title, 160),
    season_number: asPositiveInt(data.season_number),
    episode_number: asPositiveInt(data.episode_number),
    poster_url: safeImageUrl(data.poster_url),
    scheduled_start_at_ms: asTimestampMs(data.scheduled_start_at_ms),
    requires_passcode: data.requires_passcode === true,
    active_participant_count: asNonNegativeInt(data.active_participant_count),
    server_time_ms: asTimestampMs(data.server_time_ms) ?? Date.now(),
  };
}

export type WatchPartyPreviewFetchResult =
  | {
      status: "ok";
      preview: WatchPartyPreview;
      sourceEnv: "production" | "staging";
      fetchedAtMs: number;
    }
  | { status: "not_found" }
  | { status: "expired" }
  | { status: "error" };

/**
 * Advances an API-supplied server timestamp by the elapsed wall-clock time
 * since the preview payload was received so slow sibling SSR fetches do not
 * make countdown anchors stale while preserving any API-to-web clock offset.
 */
export function resolveCurrentServerTimeMs(
  previewServerTimeMs: number,
  fetchedAtMs: number,
  currentMs = Date.now()
): number {
  if (
    !Number.isFinite(previewServerTimeMs) ||
    !Number.isFinite(fetchedAtMs) ||
    !Number.isFinite(currentMs)
  ) {
    return previewServerTimeMs;
  }
  const elapsedMs = Math.max(0, currentMs - fetchedAtMs);
  return Math.round(previewServerTimeMs + elapsedMs);
}

export function buildWatchPartyPosterProxyUrl(
  siteBaseUrl: string,
  token: string,
  options?: { posterUrl?: string | null; fallback?: boolean }
): string {
  const origin = normalizeOrigin(siteBaseUrl);
  const baseUrl = `${origin}/api/share-poster/watch-party/${encodeURIComponent(token)}`;
  const search = new URLSearchParams({ v: "2" });
  if (options?.fallback || !options?.posterUrl || !isPublicHttpsImageUrl(options.posterUrl)) {
    search.set("fallback", "1");
  } else {
    search.set("p", computePosterCacheVersion(options.posterUrl));
  }
  return `${baseUrl}?${search.toString()}`;
}

function normalizeApiBase(raw: string | undefined): string | null {
  const cleaned = (raw || "").trim().replace(/\/+$/, "");
  if (cleaned.startsWith("https://") || cleaned.startsWith("http://")) {
    return cleaned;
  }
  return null;
}

async function fetchWatchPartyFromOrigin(
  apiBase: string,
  validToken: string,
  headers: Record<string, string>,
  sourceEnv: "production" | "staging"
): Promise<WatchPartyPreviewFetchResult> {
  try {
    const res = await fetch(
      `${apiBase}/share/v1/watch-party/${encodeURIComponent(validToken)}`,
      {
        headers,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(4500),
      }
    );
    if (res.status === 404) return { status: "not_found" };
    if (res.status === 410) return { status: "expired" };
    if (!res.ok) return { status: "error" };

    const raw = (await res.json()) as unknown;
    const fetchedAtMs = Date.now();
    const parsed = parseWatchPartyPreview(raw, validToken);
    if (!parsed) return { status: "error" };
    if (parsed.state === "EXPIRED") return { status: "expired" };
    return { status: "ok", preview: parsed, sourceEnv, fetchedAtMs };
  } catch {
    return { status: "error" };
  }
}

export async function fetchWatchPartyPreviewResult(
  token: string
): Promise<WatchPartyPreviewFetchResult> {
  const validToken = validateWatchPartyToken(token);
  if (!validToken) return { status: "not_found" };

  const primaryBase =
    normalizeApiBase(process.env.LATERBOX_MOVIEBOX_API_URL) ??
    (process.env.NODE_ENV === "production" ? "https://api.laterbox.xyz" : null);
  if (!primaryBase) {
    return { status: "error" };
  }

  const primaryHeaders: Record<string, string> = { Accept: "application/json" };
  const shareKey = (process.env.LATERBOX_SHARE_METADATA_KEY || "").trim();
  if (shareKey) {
    primaryHeaders["X-Laterbox-Share-Key"] = shareKey;
  }

  const primaryResult = await fetchWatchPartyFromOrigin(
    primaryBase,
    validToken,
    primaryHeaders,
    "production"
  );
  if (primaryResult.status !== "not_found") {
    return primaryResult;
  }

  const stagingBase = normalizeApiBase(process.env.LATERBOX_STAGING_API_URL);
  if (!stagingBase || stagingBase === primaryBase) {
    return { status: "not_found" };
  }

  const stagingHeaders: Record<string, string> = { Accept: "application/json" };
  const stagingShareKey = (process.env.LATERBOX_STAGING_SHARE_METADATA_KEY || "").trim();
  if (stagingShareKey) {
    stagingHeaders["X-Laterbox-Share-Key"] = stagingShareKey;
  }

  return fetchWatchPartyFromOrigin(stagingBase, validToken, stagingHeaders, "staging");
}

export async function fetchWatchPartyPreview(
  token: string
): Promise<WatchPartyPreview | null> {
  const result = await fetchWatchPartyPreviewResult(token);
  return result.status === "ok" ? result.preview : null;
}

export function buildWatchPartyNextMetadata(
  preview: WatchPartyPreview | null,
  token: string | null,
  siteBaseUrl = DEFAULT_SITE_ORIGIN,
  fetchStatus?: WatchPartyPreviewFetchResult["status"]
): Metadata {
  const validToken = token ? validateWatchPartyToken(token) : null;
  const origin = normalizeOrigin(siteBaseUrl);
  const canonicalUrl = validToken
    ? buildWatchPartyCanonicalUrl(validToken, origin)
    : undefined;

  if (!preview) {
    const resolvedStatus = fetchStatus ?? "not_found";
    const fallbackImageUrl = validToken
      ? buildWatchPartyPosterProxyUrl(origin, validToken, { fallback: true })
      : `${origin}/api/share-poster/movie/catalogue/laterbox?v=2&fallback=1`;
    const fallbackImage = {
      url: fallbackImageUrl,
      secureUrl: fallbackImageUrl,
      type: "image/jpeg",
      alt: "Laterbox Watch Party",
    };

    if (resolvedStatus === "error") {
      const title = "Watch Party | Laterbox";
      const description =
        "Open this invite in Laterbox on Android to check and join this Watch Party.";
      return {
        title: { absolute: title },
        description,
        robots: { index: false, follow: false },
        alternates: canonicalUrl ? { canonical: canonicalUrl } : undefined,
        openGraph: {
          title,
          description,
          type: "website",
          url: canonicalUrl,
          siteName: "Laterbox",
          images: [fallbackImage],
        },
        twitter: {
          card: "summary",
          title,
          description,
          images: [fallbackImage],
        },
      };
    }

    if (resolvedStatus === "expired") {
      const title = "Watch Party Expired | Laterbox";
      const description =
        "This Laterbox Watch Party invitation has expired. Ask the host for a new link or start your own screening in Laterbox.";
      return {
        title: { absolute: title },
        description,
        robots: { index: false, follow: false },
        alternates: canonicalUrl ? { canonical: canonicalUrl } : undefined,
        openGraph: {
          title,
          description,
          type: "website",
          url: canonicalUrl,
          siteName: "Laterbox",
          images: [fallbackImage],
        },
        twitter: {
          card: "summary",
          title,
          description,
          images: [fallbackImage],
        },
      };
    }

    const title = "Watch Party Unavailable | Laterbox";
    const description =
      "This Laterbox Watch Party invite is invalid, expired, or no longer available.";
    return {
      title: { absolute: title },
      description,
      robots: { index: false, follow: false },
      alternates: canonicalUrl ? { canonical: canonicalUrl } : undefined,
      openGraph: {
        title,
        description,
        type: "website",
        url: canonicalUrl,
        siteName: "Laterbox",
        images: [fallbackImage],
      },
      twitter: {
        card: "summary",
        title,
        description,
        images: [fallbackImage],
      },
    };
  }

  const stateLabel = getWatchPartyStateLabel(preview.state);
  const episodeLabel = buildWatchPartyEpisodeLabel(preview);
  const contentDescriptor = episodeLabel
    ? `${preview.content_title} (${episodeLabel})`
    : preview.content_title;
  const title = `${preview.party_name} — ${stateLabel} | Laterbox Watch Party`;
  const description = `${stateLabel} · Watching ${contentDescriptor}. Open this invite in Laterbox on Android to join.`;

  const hasPoster = Boolean(
    preview.poster_url && isPublicHttpsImageUrl(preview.poster_url)
  );
  const imageToken = validToken ?? preview.invite_token;
  const socialImageUrl = buildWatchPartyPosterProxyUrl(origin, imageToken, {
    posterUrl: preview.poster_url,
    fallback: !hasPoster,
  });
  const ogImage = {
    url: socialImageUrl,
    secureUrl: socialImageUrl,
    type: "image/jpeg",
    alt: hasPoster ? `${preview.content_title} poster` : "Laterbox Watch Party",
  };

  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    alternates: canonicalUrl ? { canonical: canonicalUrl } : undefined,
    openGraph: {
      title,
      description,
      type: "website",
      url: canonicalUrl,
      siteName: "Laterbox",
      images: [ogImage],
    },
    twitter: {
      card: hasPoster ? "summary_large_image" : "summary",
      title,
      description,
      images: [ogImage],
    },
  };
}
