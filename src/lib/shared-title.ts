import { createHash } from "node:crypto";
import type { Metadata } from "next";
import { computeOptimizedPosterDimensions } from "./share-poster-optimizer.ts";

export type SharedMediaKind = "movie" | "series";

export interface SharedTitleParams {
  kind: SharedMediaKind;
  provider: string;
  id: string;
}

export interface SharedTitleMetadata {
  kind: SharedMediaKind;
  provider: string;
  id: string;
  providerLabel: string;
  title: string;
  isFallbackTitle: boolean;
  overview: string | null;
  posterUrl: string | null;
  posterWidth: number | null;
  posterHeight: number | null;
  year: string | null;
  rating: string | null;
  genres: string[];
  canonicalUrl: string;
  androidIntentUrl: string;
}

const ALLOWED_PROVIDERS = new Set([
  "moviebox",
  "catalogue",
  "ia",
  "tmdb",
  "tvmaze",
  "canonical",
  "fixture",
]);

const RESERVED_PROVIDER_SEGMENTS = new Set([
  "moviebox",
  "catalogue",
  "ia",
  "tmdb",
  "tvmaze",
  "canonical",
  "fixture",
]);

const ID_REGEX = /^[A-Za-z0-9._:-]{1,120}$/;
const INVALID_LITERALS = new Set(["0", "null", "none", "undefined", ".", ".."]);

const PROVIDER_LABELS: Record<string, string> = {
  moviebox: "Laterbox Catalogue",
  catalogue: "Laterbox Catalogue",
  ia: "Internet Archive",
  tmdb: "TMDB",
  tvmaze: "TVmaze",
  canonical: "Laterbox Catalogue",
  fixture: "Sample Catalogue",
};

const HOTLINK_SENSITIVE_HOST_PATTERNS = [
  /(^|\.)aoneroom\.com$/i,
  /(^|\.)hakunaymatata\.com$/i,
  /(^|\.)moviebox\./i,
  /pbcdn/i,
];

function normalizeCanonicalProvider(rawProvider: string): string {
  const clean = rawProvider.trim().toLowerCase();
  if (clean === "catalogue") return "moviebox";
  return clean;
}

function validateIdSegment(rawId: string): string | null {
  let id = "";
  try {
    id = decodeURIComponent(rawId).trim();
  } catch {
    return null;
  }
  if (!id || INVALID_LITERALS.has(id.toLowerCase())) return null;
  if (id.includes("/") || id.includes("\\") || id.includes("..")) return null;
  if (!ID_REGEX.test(id)) return null;
  return id;
}

/**
 * Validates 2-segment neutral routes:
 * - /movie/{id}
 * - /series/{id}
 * Maps unambiguously to the primary Laterbox Catalogue (internal provider "moviebox").
 */
export function validateNeutralSharedTitleParams(
  kind: SharedMediaKind,
  rawId: string
): SharedTitleParams | null {
  const id = validateIdSegment(rawId);
  if (!id) return null;
  if (RESERVED_PROVIDER_SEGMENTS.has(id.toLowerCase())) return null;
  return { kind, provider: "moviebox", id };
}

/**
 * Validates 3-segment routes (legacy /movie/moviebox/{id}, neutral alias /movie/catalogue/{id},
 * and external providers such as /movie/ia/{id} or /series/tvmaze/{id}).
 */
export function validateSharedTitleParams(
  kind: SharedMediaKind,
  rawProvider: string,
  rawId: string
): SharedTitleParams | null {
  let provider = "";
  try {
    provider = decodeURIComponent(rawProvider).trim().toLowerCase();
  } catch {
    return null;
  }

  if (!ALLOWED_PROVIDERS.has(provider)) return null;
  const id = validateIdSegment(rawId);
  if (!id) return null;

  return {
    kind,
    provider: normalizeCanonicalProvider(provider),
    id,
  };
}

function buildPublicRelativePath(params: SharedTitleParams): string {
  const encodedId = encodeURIComponent(params.id);
  if (params.provider === "moviebox" || params.provider === "catalogue") {
    return `${params.kind}/${encodedId}`;
  }
  return `${params.kind}/${encodeURIComponent(params.provider)}/${encodedId}`;
}

export function buildCanonicalTitleUrl(
  siteBaseUrl: string,
  params: SharedTitleParams
): string {
  const origin = siteBaseUrl.replace(/\/+$/, "");
  return `${origin}/${buildPublicRelativePath(params)}`;
}

export function buildAndroidIntentUrl(params: SharedTitleParams): string {
  const path = buildPublicRelativePath(params);
  return `intent://laterbox-website.vercel.app/${path}#Intent;scheme=https;package=com.laterbox.app;end`;
}

export function computePosterCacheVersion(posterUrl: string): string {
  return createHash("sha256").update(posterUrl).digest("hex").slice(0, 8);
}

export function buildPosterProxyUrl(
  siteBaseUrl: string,
  params: SharedTitleParams,
  options?: { posterUrl?: string | null; fallback?: boolean }
): string {
  const origin = siteBaseUrl.replace(/\/+$/, "");
  const publicProvider =
    params.provider === "moviebox" ? "catalogue" : params.provider;
  const baseUrl = `${origin}/api/share-poster/${params.kind}/${encodeURIComponent(publicProvider)}/${encodeURIComponent(params.id)}`;
  const search = new URLSearchParams({ v: "2" });
  if (options?.fallback) {
    search.set("fallback", "1");
  } else if (options?.posterUrl) {
    search.set("p", computePosterCacheVersion(options.posterUrl));
  }
  return `${baseUrl}?${search.toString()}`;
}

export function stripHtmlTags(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

function defaultMetadata(
  params: SharedTitleParams,
  siteBaseUrl: string
): SharedTitleMetadata {
  const defaultTitle =
    params.kind === "series" ? "Shared Series on Laterbox" : "Shared Movie on Laterbox";
  return {
    kind: params.kind,
    provider: params.provider,
    id: params.id,
    providerLabel: PROVIDER_LABELS[params.provider] || params.provider.toUpperCase(),
    title: defaultTitle,
    isFallbackTitle: true,
    overview: null,
    posterUrl: null,
    posterWidth: null,
    posterHeight: null,
    year: null,
    rating: null,
    genres: [],
    canonicalUrl: buildCanonicalTitleUrl(siteBaseUrl, params),
    androidIntentUrl: buildAndroidIntentUrl(params),
  };
}

export function isPrivateOrLocalIpLiteral(hostOrIp: string): boolean {
  let clean = hostOrIp.trim().toLowerCase();
  if (clean.startsWith("[") && clean.endsWith("]")) {
    clean = clean.slice(1, -1);
  }
  const zoneIdx = clean.indexOf("%");
  if (zoneIdx !== -1) {
    clean = clean.slice(0, zoneIdx);
  }
  if (!clean) return true;

  if (
    clean === "localhost" ||
    clean.endsWith(".local") ||
    clean.endsWith(".internal") ||
    clean.endsWith(".localdomain")
  ) {
    return true;
  }

  // Obfuscated single integer / hex host literals (e.g., 2130706433 or 0x7f000001)
  if (/^\d+$/.test(clean) || /^0x[0-9a-f]+$/i.test(clean)) {
    return true;
  }

  // IPv4 literal checks
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64.0.0/10
      (a === 169 && b === 254) || // Link-local & cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return true;
    }
    return false;
  }

  // IPv6 literal checks (loopback ::1, unspecified ::, ULA fc00::/7, link-local fe80::/10, multicast ff00::/8, IPv4-mapped ::ffff:...)
  if (clean.includes(":")) {
    if (clean === "::" || clean === "::1" || clean === "0:0:0:0:0:0:0:1" || clean === "0:0:0:0:0:0:0:0") {
      return true;
    }
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true;
    if (/^fe[89ab][0-9a-f]?:/i.test(clean)) return true;
    if (clean.startsWith("ff")) return true;
    if (clean.includes("::ffff:") || clean.startsWith("::ffff:")) {
      const mapped = clean.split("::ffff:").pop() || "";
      return mapped.includes(".") ? isPrivateOrLocalIpLiteral(mapped) : true;
    }
    return false;
  }

  return false;
}

export function isPublicHttpsImageUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://")) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (isPrivateOrLocalIpLiteral(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function safeImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (
    trimmed.startsWith("http://api.tvmaze.com/") ||
    trimmed.startsWith("http://static.tvmaze.com/") ||
    trimmed.startsWith("http://image.tmdb.org/")
  ) {
    const upgraded = `https://${trimmed.slice("http://".length)}`;
    return isPublicHttpsImageUrl(upgraded) ? upgraded : null;
  }
  return isPublicHttpsImageUrl(trimmed) ? trimmed : null;
}

export function isHotlinkSensitivePosterHost(posterUrl: string): boolean {
  try {
    const host = new URL(posterUrl).hostname.toLowerCase();
    return HOTLINK_SENSITIVE_HOST_PATTERNS.some((pattern) => pattern.test(host));
  } catch {
    return false;
  }
}

export function resolveSocialImageUrl(
  meta: SharedTitleMetadata,
  siteBaseUrl: string
): string {
  const origin = siteBaseUrl.replace(/\/+$/, "");
  const hasUsableOrigin = origin.startsWith("https://") || origin.startsWith("http://");
  const safeOrigin = hasUsableOrigin ? origin : "https://laterbox-website.vercel.app";

  if (meta.posterUrl && isPublicHttpsImageUrl(meta.posterUrl)) {
    return buildPosterProxyUrl(
      safeOrigin,
      {
        kind: meta.kind,
        provider: meta.provider,
        id: meta.id,
      },
      { posterUrl: meta.posterUrl }
    );
  }

  return buildPosterProxyUrl(
    safeOrigin,
    {
      kind: meta.kind,
      provider: meta.provider,
      id: meta.id,
    },
    { fallback: true }
  );
}

function truncateDescription(text: string, maxLen = 190): string {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(" ");
  const trimmed = lastSpace > maxLen * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${trimmed.trimEnd()}…`;
}

export function buildSharedTitleMetadataDescription(meta: SharedTitleMetadata): string {
  const kindLabel = meta.kind === "series" ? "series" : "movie";
  if (meta.isFallbackTitle) {
    return `Open this shared ${kindLabel} in Laterbox Movies & TV on Android, or download the latest Laterbox APK.`;
  }

  const yearSuffix = meta.year ? ` (${meta.year})` : "";
  const suffix = `Open in Laterbox Movies & TV on Android.`;
  if (meta.overview) {
    const cleanedOverview = meta.overview.replace(/\s+/g, " ").trim();
    const maxOverviewLen = 185 - suffix.length;
    if (maxOverviewLen >= 60) {
      return `${truncateDescription(cleanedOverview, maxOverviewLen)} ${suffix}`;
    }
    return truncateDescription(cleanedOverview, 185);
  }

  return `Discover ${meta.title}${yearSuffix} on Laterbox Movies & TV. Explore its details and open it in the Laterbox Android app.`;
}

export function buildSharedTitlePageTitle(meta: SharedTitleMetadata): string {
  if (meta.isFallbackTitle) {
    return meta.kind === "series"
      ? "Shared Series | Laterbox"
      : "Shared Movie | Laterbox";
  }
  const yearSuffix = meta.year ? ` (${meta.year})` : "";
  return `${meta.title}${yearSuffix} | Laterbox Movies & TV`;
}

export function buildSharedTitleNextMetadata(
  meta: SharedTitleMetadata,
  siteBaseUrl: string
): Metadata {
  const pageTitle = buildSharedTitlePageTitle(meta);
  const description = buildSharedTitleMetadataDescription(meta);
  const imageUrl = resolveSocialImageUrl(meta, siteBaseUrl);
  const imageAlt = meta.isFallbackTitle
    ? "Laterbox Movies & TV on Android"
    : `${meta.title} poster`;
  const hasPoster = Boolean(meta.posterUrl && isPublicHttpsImageUrl(meta.posterUrl));

  const ogImageDescriptor: {
    url: string;
    secureUrl: string;
    type: string;
    alt: string;
    width?: number;
    height?: number;
  } = {
    url: imageUrl,
    secureUrl: imageUrl,
    type: "image/jpeg",
    alt: imageAlt,
  };
  if (hasPoster && meta.posterWidth && meta.posterHeight) {
    const scaled = computeOptimizedPosterDimensions(meta.posterWidth, meta.posterHeight);
    if (scaled) {
      ogImageDescriptor.width = scaled.width;
      ogImageDescriptor.height = scaled.height;
    }
  }

  return {
    title: { absolute: pageTitle },
    description,
    alternates: { canonical: meta.canonicalUrl },
    openGraph: {
      title: pageTitle,
      description,
      type: meta.kind === "movie" ? "video.movie" : "video.tv_show",
      url: meta.canonicalUrl,
      siteName: "Laterbox",
      images: [ogImageDescriptor],
    },
    twitter: {
      card: hasPoster ? "summary_large_image" : "summary",
      title: pageTitle,
      description,
      images: [{ url: imageUrl, alt: imageAlt }],
    },
  };
}

export function buildNotFoundTitleMetadata(kind: SharedMediaKind): Metadata {
  const label = kind === "series" ? "Series Not Found" : "Title Not Found";
  return {
    title: label,
    description: "This shared Laterbox link is invalid or no longer available.",
  };
}

function asPositiveInt(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  return null;
}

function extractYear(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(/^(\d{4})/);
  return match ? match[1] : null;
}

async function fetchTvMazeFallback(
  params: SharedTitleParams,
  base: SharedTitleMetadata
): Promise<SharedTitleMetadata | null> {
  if (params.provider !== "tvmaze" || !/^\d+$/.test(params.id)) return null;
  try {
    const res = await fetch(`https://api.tvmaze.com/shows/${params.id}`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (!name) return null;
    const imageObj = (data.image as Record<string, unknown> | undefined) ?? undefined;
    const ratingObj = (data.rating as Record<string, unknown> | undefined) ?? undefined;
    const avg = typeof ratingObj?.average === "number" ? ratingObj.average.toFixed(1) : null;
    const premiered = extractYear(data.premiered);
    const genres = Array.isArray(data.genres)
      ? data.genres.filter((g): g is string => typeof g === "string").slice(0, 4)
      : [];

    return {
      ...base,
      title: name,
      isFallbackTitle: false,
      overview: stripHtmlTags(typeof data.summary === "string" ? data.summary : null),
      posterUrl: safeImageUrl(imageObj?.original) || safeImageUrl(imageObj?.medium),
      year: premiered,
      rating: avg,
      genres,
    };
  } catch {
    return null;
  }
}

async function fetchInternetArchiveFallback(
  params: SharedTitleParams,
  base: SharedTitleMetadata
): Promise<SharedTitleMetadata | null> {
  if (params.provider !== "ia") return null;
  try {
    const res = await fetch(
      `https://archive.org/metadata/${encodeURIComponent(params.id)}`,
      {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(2500),
      }
    );
    if (!res.ok) return null;
    const raw = (await res.json()) as Record<string, unknown>;
    const meta = (raw.metadata as Record<string, unknown> | undefined) ?? undefined;
    if (!meta) return null;
    const rawTitle = Array.isArray(meta.title) ? meta.title[0] : meta.title;
    const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
    if (!title) return null;
    const rawDesc = Array.isArray(meta.description) ? meta.description.join(" ") : meta.description;
    const rawYear = Array.isArray(meta.year) ? meta.year[0] : (meta.year ?? meta.date);
    const year = extractYear(rawYear !== undefined && rawYear !== null ? String(rawYear) : null);

    return {
      ...base,
      title,
      isFallbackTitle: false,
      overview: stripHtmlTags(typeof rawDesc === "string" ? rawDesc : null),
      posterUrl: safeImageUrl(`https://archive.org/services/img/${encodeURIComponent(params.id)}`),
      year,
    };
  } catch {
    return null;
  }
}

export function parseBackendDetailPayload(
  raw: Record<string, unknown>,
  base: SharedTitleMetadata
): SharedTitleMetadata | null {
  const subject = (raw.subject as Record<string, unknown> | undefined) ?? raw;
  const title = typeof subject.title === "string" ? subject.title.trim() : "";
  if (!title) return null;

  const coverObj =
    subject.cover && typeof subject.cover === "object"
      ? (subject.cover as Record<string, unknown>)
      : undefined;
  const stillsObj =
    subject.stills && typeof subject.stills === "object"
      ? (subject.stills as Record<string, unknown>)
      : undefined;

  const posterUrl =
    safeImageUrl(subject.cover) ||
    safeImageUrl(coverObj?.url) ||
    safeImageUrl(subject.posterUrl) ||
    safeImageUrl(subject.poster_url) ||
    safeImageUrl(subject.poster) ||
    safeImageUrl(stillsObj?.url);

  const posterWidth =
    asPositiveInt(subject.cover_width) ||
    asPositiveInt(coverObj?.width) ||
    null;
  const posterHeight =
    asPositiveInt(subject.cover_height) ||
    asPositiveInt(coverObj?.height) ||
    null;

  const year =
    extractYear(subject.release_date) ||
    extractYear(subject.releaseDate) ||
    extractYear(subject.year);

  const rawRating = subject.imdb_rating ?? subject.imdbRatingValue ?? subject.rating;
  const ratingVal =
    typeof rawRating === "string" && rawRating.trim()
      ? rawRating.trim()
      : typeof rawRating === "number" && Number.isFinite(rawRating) && rawRating > 0
      ? rawRating.toFixed(1)
      : null;

  const genreRaw = typeof subject.genre === "string" ? subject.genre : "";
  const genres = genreRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  const rawOverview =
    typeof subject.description === "string" && subject.description.trim()
      ? subject.description.trim()
      : typeof subject.overview === "string" && subject.overview.trim()
      ? subject.overview.trim()
      : null;

  return {
    ...base,
    title,
    isFallbackTitle: false,
    overview: stripHtmlTags(rawOverview),
    posterUrl,
    posterWidth,
    posterHeight,
    year,
    rating: ratingVal,
    genres,
  };
}

async function fetchBackendDetailMetadata(
  params: SharedTitleParams,
  base: SharedTitleMetadata
): Promise<SharedTitleMetadata | null> {
  if (
    params.provider !== "moviebox" &&
    params.provider !== "canonical" &&
    params.provider !== "tmdb"
  ) {
    return null;
  }
  const apiBase = (process.env.LATERBOX_MOVIEBOX_API_URL || "").trim().replace(/\/+$/, "");
  if (!apiBase.startsWith("https://") && !apiBase.startsWith("http://")) return null;

  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    const shareKey = (
      process.env.LATERBOX_SHARE_METADATA_KEY ||
      process.env.LATERBOX_MOVIEBOX_API_KEY ||
      ""
    ).trim();
    if (shareKey) {
      headers["X-Laterbox-Share-Key"] = shareKey;
    }
    const query = new URLSearchParams();
    if (params.provider === "tmdb" || params.provider === "canonical") {
      query.set("provider", params.provider);
      query.set("kind", params.kind);
    }
    const qs = query.toString();
    const res = await fetch(
      `${apiBase}/share/v1/title/${encodeURIComponent(params.id)}${qs ? `?${qs}` : ""}`,
      {
        headers,
        next: { revalidate: 1800 },
        signal: AbortSignal.timeout(5500),
      }
    );
    if (!res.ok) return null;
    const raw = (await res.json()) as Record<string, unknown>;
    return parseBackendDetailPayload(raw, base);
  } catch {
    return null;
  }
}

export async function resolveSharedTitleMetadata(
  params: SharedTitleParams,
  siteBaseUrl: string
): Promise<SharedTitleMetadata> {
  const base = defaultMetadata(params, siteBaseUrl);
  if (params.provider === "tvmaze") {
    return (await fetchTvMazeFallback(params, base)) ?? base;
  }
  if (params.provider === "ia") {
    return (await fetchInternetArchiveFallback(params, base)) ?? base;
  }
  if (
    params.provider === "moviebox" ||
    params.provider === "canonical" ||
    params.provider === "tmdb"
  ) {
    return (await fetchBackendDetailMetadata(params, base)) ?? base;
  }
  return base;
}
