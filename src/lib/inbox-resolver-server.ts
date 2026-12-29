import {
  pickInboxGradient,
  validatePublicWebUrl,
  type ExtractedLinkPreview,
  type InboxContentType,
} from "./inbox-utils.ts";
import { getUpstreamMovieBoxBaseUrl } from "./movies-server.ts";
import {
  buildUpstreamGuestHeaders,
  GuestAuthError,
  type VerifiedGuestSession,
} from "./web-guest-auth.ts";

export type InboxResolverPlatform = "twitter" | "instagram" | "spotify";

const TWITTER_HOSTS = new Set([
  "x.com",
  "www.x.com",
  "mobile.x.com",
  "twitter.com",
  "www.twitter.com",
  "mobile.twitter.com",
  "fxtwitter.com",
  "www.fxtwitter.com",
  "vxtwitter.com",
  "www.vxtwitter.com",
  "fixupx.com",
  "www.fixupx.com",
]);

const INSTAGRAM_HOSTS = new Set([
  "instagram.com",
  "www.instagram.com",
  "m.instagram.com",
  "ddinstagram.com",
  "www.ddinstagram.com",
  "instagr.am",
  "www.instagr.am",
]);

const SPOTIFY_HOSTS = new Set([
  "open.spotify.com",
  "spotify.link",
  "play.spotify.com",
]);

export function routeInboxPlatformForUrl(
  rawUrl: string
): InboxResolverPlatform | null {
  const parsed = validatePublicWebUrl(rawUrl);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (TWITTER_HOSTS.has(host)) return "twitter";
  if (INSTAGRAM_HOSTS.has(host)) return "instagram";
  if (SPOTIFY_HOSTS.has(host)) return "spotify";
  return null;
}

export function validateUrlMatchesPlatform(
  rawUrl: string,
  platform: InboxResolverPlatform
): URL | null {
  const parsed = validatePublicWebUrl(rawUrl);
  if (!parsed || rawUrl.trim().length > 2048) return null;
  const matched = routeInboxPlatformForUrl(parsed.toString());
  return matched === platform ? parsed : null;
}

export function mapResolvedInboxPayloadToPreview(
  platform: InboxResolverPlatform,
  pageUrl: URL,
  payload: Record<string, unknown>
): ExtractedLinkPreview {
  const domain = pageUrl.hostname.replace(/^www\./i, "").toLowerCase();

  if (platform === "twitter") {
    const variants = Array.isArray(payload.variants)
      ? (payload.variants as Record<string, unknown>[])
      : [];
    const best = variants[0];
    const bestQuality =
      typeof best?.quality === "string" ? best.quality : "HD";
    const thumb =
      typeof payload.thumbnail === "string" &&
      payload.thumbnail.startsWith("https://")
        ? payload.thumbnail
        : null;

    return {
      url: pageUrl.toString(),
      domain,
      platform: "X",
      title: `X Post Video (${bestQuality})`,
      description:
        variants.length > 0
          ? `Resolved ${variants.length} direct video variant(s) via Laterbox Inbox Resolver.`
          : `Saved post from ${domain}.`,
      thumbnailUrl: thumb,
      contentType: variants.length > 0 ? "VIDEO" : "DISCUSSION",
      mediaReady: variants.length > 0,
      articleParagraphs: [
        variants.length > 0
          ? `Media Ready: ${variants.length} MP4 video variant(s) resolved (${bestQuality}).`
          : `Saved X discussion from ${pageUrl.toString()}.`,
      ],
      readMinutes: 1,
    };
  }

  if (platform === "instagram") {
    const mediaType = String(payload.type || "post").toLowerCase();
    const thumb =
      typeof payload.thumbnail === "string" &&
      payload.thumbnail.startsWith("https://")
        ? payload.thumbnail
        : null;
    const isMediaReady =
      mediaType === "video" || mediaType === "image" || mediaType === "carousel";
    const contentType: InboxContentType =
      mediaType === "video" ? "VIDEO" : "DISCUSSION";

    return {
      url: pageUrl.toString(),
      domain,
      platform: "Instagram",
      title: `Instagram ${mediaType.charAt(0).toUpperCase() + mediaType.slice(1)}`,
      description: isMediaReady
        ? "Resolved Instagram media preview via Laterbox Inbox Resolver."
        : pageUrl.toString(),
      thumbnailUrl: thumb,
      contentType,
      mediaReady: isMediaReady,
      articleParagraphs: [
        `Saved Instagram ${mediaType} (${pageUrl.toString()}).`,
        pickInboxGradient(pageUrl.toString()) ? "Ready in your local Inbox." : "",
      ].filter(Boolean),
      readMinutes: 1,
    };
  }

  // Spotify
  const spotifyObj =
    payload.spotify && typeof payload.spotify === "object"
      ? (payload.spotify as Record<string, unknown>)
      : null;
  const ytObj =
    payload.youtube && typeof payload.youtube === "object"
      ? (payload.youtube as Record<string, unknown>)
      : null;

  const trackTitle =
    typeof spotifyObj?.title === "string" && spotifyObj.title.trim()
      ? spotifyObj.title.trim()
      : "Spotify Track";
  const artist =
    typeof spotifyObj?.artist === "string" && spotifyObj.artist.trim()
      ? spotifyObj.artist.trim()
      : "";
  const cover =
    typeof spotifyObj?.cover_url === "string" &&
    spotifyObj.cover_url.startsWith("https://")
      ? spotifyObj.cover_url
      : null;
  const hasAudio = Boolean(ytObj && typeof ytObj.audio_url === "string");

  return {
    url: pageUrl.toString(),
    domain,
    platform: "Spotify",
    title: artist ? `${trackTitle} — ${artist}` : trackTitle,
    description: hasAudio
      ? `Matched playable audio stream (${String(ytObj?.confidence || "matched")}).`
      : `Saved Spotify track metadata${artist ? ` by ${artist}` : ""}.`,
    thumbnailUrl: cover,
    contentType: "VIDEO",
    mediaReady: hasAudio,
    articleParagraphs: [
      artist ? `${trackTitle} by ${artist}.` : trackTitle,
      `Source link: ${pageUrl.toString()}`,
    ],
    readMinutes: 1,
  };
}

export function isUnsupportedInboxResolverPayload(
  platform: InboxResolverPlatform,
  payload: Record<string, unknown>
): boolean {
  if (payload.type === "unsupported") return true;
  if (platform === "spotify") {
    const spotifyObj =
      payload.spotify && typeof payload.spotify === "object"
        ? (payload.spotify as Record<string, unknown>)
        : null;
    if (!spotifyObj || typeof spotifyObj.title !== "string" || !spotifyObj.title.trim()) {
      return true;
    }
  }
  return false;
}

export async function callUpstreamInboxResolver(
  platform: InboxResolverPlatform,
  targetUrl: URL,
  guestSession: VerifiedGuestSession
): Promise<
  | {
      status: 200;
      payload: Record<string, unknown>;
      preview: ExtractedLinkPreview;
      cacheable: boolean;
    }
  | {
      status: 404;
      detail: string;
      unsupportedPayload?: Record<string, unknown>;
    }
> {
  const baseUrl = getUpstreamMovieBoxBaseUrl();
  const body = JSON.stringify({ url: targetUrl.toString() });
  const headers = {
    ...buildUpstreamGuestHeaders(guestSession, {
      method: "POST",
      path: `/api/inbox/resolve/${platform}`,
      body,
    }),
    "Content-Type": "application/json",
  };

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/inbox/resolve/${platform}`, {
      method: "POST",
      headers,
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new GuestAuthError(
      502,
      "inbox_upstream_unreachable",
      "Upstream inbox resolver timed out or is temporarily unreachable."
    );
  }

  if (res.status === 401) {
    throw new GuestAuthError(
      401,
      "upstream_unauthorized",
      "Upstream API rejected guest session token."
    );
  }
  if (res.status === 429) {
    const retrySec = Number(res.headers.get("retry-after") || "0");
    throw new GuestAuthError(
      429,
      "upstream_rate_limited",
      "Inbox resolver rate limit reached.",
      Number.isFinite(retrySec) && retrySec > 0 ? retrySec : undefined
    );
  }
  if (res.status === 426) {
    throw new GuestAuthError(
      426,
      "upstream_version_gate",
      "Upstream API applied Android version enforcement (HTTP 426) to X-Laterbox-Client: web."
    );
  }
  if (res.status === 404 || res.status === 400) {
    return { status: 404, detail: "no_media" };
  }
  if (!res.ok) {
    throw new GuestAuthError(
      502,
      "inbox_upstream_error",
      "Upstream inbox media resolution failed."
    );
  }

  const payload = (await res.json()) as Record<string, unknown>;
  if (isUnsupportedInboxResolverPayload(platform, payload)) {
    const reason =
      typeof payload.reason === "string" && payload.reason.trim()
        ? payload.reason.trim()
        : "unsupported";
    return { status: 404, detail: reason, unsupportedPayload: payload };
  }
  const upstreamCacheControl = (res.headers.get("cache-control") || "").toLowerCase();
  const cacheable = !upstreamCacheControl.includes("no-store");
  const preview = mapResolvedInboxPayloadToPreview(platform, targetUrl, payload);
  return { status: 200, payload, preview, cacheable };
}
