import {
  getFallbackCatalogue,
  getFallbackDetail,
  getFallbackHomeFeed,
  getFallbackPlayback,
  getFallbackSuggestions,
} from "./movies-catalogue-fallback.ts";
import type {
  BrowseSection,
  CatalogueSort,
  MarkerWindow,
  MediaDetails,
  MediaKind,
  MoviesHomeFeed,
  MovieTitleSummary,
  PlaybackResolution,
  PlaybackSource,
  SeasonSummary,
  StreamFormat,
  SubtitleCue,
  SubtitleTrack,
} from "./movies-types.ts";
import { isPrivateOrLocalIpLiteral } from "./shared-title.ts";
import {
  buildUpstreamGuestHeaders,
  GuestAuthError,
  type VerifiedGuestSession,
} from "./web-guest-auth.ts";

const DEFAULT_MOVIEBOX_API_URL = "https://api.laterbox.xyz";

const FALLBACK_GRADIENTS = [
  "linear-gradient(145deg,#4B281B 0%,#1E1B1A 55%,#111010 100%)",
  "linear-gradient(150deg,#2C3B3A 0%,#1B2120 60%,#121313 100%)",
  "linear-gradient(155deg,#8F4228 0%,#2F2422 52%,#161515 100%)",
  "linear-gradient(145deg,#352938 0%,#221D24 58%,#131214 100%)",
  "linear-gradient(145deg,#5A4A38 0%,#282521 55%,#141413 100%)",
];

function pickGradient(seed: string): string {
  let acc = 0;
  for (let i = 0; i < seed.length; i += 1) {
    acc = (acc * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_GRADIENTS[acc % FALLBACK_GRADIENTS.length];
}

export function isSafePublicMediaUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  let trimmed = raw.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith("http://api.tvmaze.com/") ||
    trimmed.startsWith("http://static.tvmaze.com/") ||
    trimmed.startsWith("http://image.tmdb.org/")
  ) {
    trimmed = `https://${trimmed.slice("http://".length)}`;
  }
  if (!trimmed.startsWith("https://")) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || isPrivateOrLocalIpLiteral(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function asString(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function asNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim()) {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function parseMediaKindWire(
  subjectType: number | null,
  rawType: string | null
): MediaKind {
  const norm = (rawType || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (
    ["short_drama", "short_tv", "short"].includes(norm) ||
    subjectType === 4 || subjectType === 5 || subjectType === 7
  ) {
    return "short_drama";
  }
  if (norm === "tv_series" || norm === "tv" || norm === "series" || subjectType === 2) {
    return "tv_series";
  }
  return "movie";
}

function parseYear(raw: unknown): number | null {
  if (typeof raw === "number" && raw > 1900 && raw < 2100) return Math.round(raw);
  if (typeof raw === "string") {
    const m = raw.trim().match(/^(\d{4})/);
    if (m) return Number(m[1]);
  }
  return null;
}

export function parseSubjectSummary(
  obj: Record<string, unknown>,
  backdropOverride?: string | null
): MovieTitleSummary | null {
  const id =
    asString(obj.subjectId) || asString(obj.subject_id) || asString(obj.id);
  const title = asString(obj.title) || asString(obj.name);
  if (!id || id === "0" || !title) return null;

  const subjectType = asNumber(obj.subjectType ?? obj.subject_type ?? obj.type);
  const kind = parseMediaKindWire(subjectType, asString(obj.type));

  const coverObj =
    obj.cover && typeof obj.cover === "object"
      ? (obj.cover as Record<string, unknown>)
      : null;
  const rawPoster =
    asString(coverObj?.url) ||
    asString(obj.cover) ||
    asString(obj.posterUrl) ||
    asString(obj.poster_url) ||
    null;
  const posterUrl =
    rawPoster && isSafePublicMediaUrl(rawPoster) ? rawPoster : null;

  const rawBackdrop =
    backdropOverride ||
    asString(
      obj.stills && typeof obj.stills === "object"
        ? (obj.stills as Record<string, unknown>).url
        : null
    ) ||
    posterUrl;
  const backdropUrl =
    rawBackdrop && isSafePublicMediaUrl(rawBackdrop) ? rawBackdrop : posterUrl;

  const durationSec = asNumber(obj.duration_sec ?? obj.duration);
  const runtimeMin = asNumber(obj.runtime_minutes ?? obj.durationMinutes);
  const durationMinutes =
    runtimeMin && runtimeMin > 0
      ? Math.round(runtimeMin)
      : durationSec && durationSec > 60
      ? Math.round(durationSec / 60)
      : kind === "movie"
      ? 105
      : 42;

  const rating = asNumber(obj.imdbRatingValue ?? obj.imdb_rating ?? obj.rating);
  const genreStr = asString(obj.genre) || "";
  const genres = Array.isArray(obj.genres)
    ? obj.genres.filter(
        (g): g is string => typeof g === "string" && g.trim().length > 0
      )
    : genreStr
        .split(",")
        .map((g) => g.trim())
        .filter(Boolean);

  return {
    id,
    providerId: "moviebox",
    kind,
    title,
    releaseYear: parseYear(obj.releaseDate ?? obj.release_date ?? obj.year),
    rating: rating !== null ? Number(rating.toFixed(1)) : null,
    durationMinutes,
    runtimeLabel:
      kind === "movie" ? `${durationMinutes}m` : `${durationMinutes}m/ep`,
    posterUrl,
    backdropUrl,
    accentGradient: pickGradient(id + title),
    genres: genres.slice(0, 4),
    summary: asString(obj.description) || asString(obj.overview) || "",
    country: asString(obj.countryName ?? obj.country),
    detailPath: asString(obj.detailPath ?? obj.detail_path ?? obj.slug),
    sourceBadge: "Laterbox",
    seasonsCount: asNumber(obj.seasonsCount) ?? (kind === "movie" ? 0 : 1),
    episodesCount: asNumber(obj.episodesCount) ?? (kind === "movie" ? 0 : 8),
    cast: [],
  };
}

export function parseMovieBoxHomePayload(
  raw: Record<string, unknown>
): MoviesHomeFeed | null {
  const data =
    raw.data && typeof raw.data === "object"
      ? (raw.data as Record<string, unknown>)
      : raw;
  const operatingList = Array.isArray(data.operatingList)
    ? (data.operatingList as Record<string, unknown>[])
    : null;
  if (!operatingList) return null;

  const featuredBanners: MovieTitleSummary[] = [];
  const sections: BrowseSection[] = [];
  const genreSet = new Set<string>();

  for (let i = 0; i < operatingList.length; i += 1) {
    const op = operatingList[i];
    if (!op || typeof op !== "object") continue;
    const opType = (asString(op.type) || "").toUpperCase();
    const opTitle = asString(op.title) || `Collection ${i + 1}`;

    if (opType === "BANNER" || (op.banner && typeof op.banner === "object")) {
      const bannerObj = op.banner as Record<string, unknown> | undefined;
      const items = Array.isArray(bannerObj?.items)
        ? (bannerObj.items as Record<string, unknown>[])
        : [];
      for (const entry of items) {
        if (asString(entry.url)) continue;
        const bannerImage = asString(
          entry.image && typeof entry.image === "object"
            ? (entry.image as Record<string, unknown>).url
            : null
        );
        const sub =
          entry.subject && typeof entry.subject === "object"
            ? (entry.subject as Record<string, unknown>)
            : entry;
        const parsed = parseSubjectSummary(sub, bannerImage);
        if (parsed) {
          featuredBanners.push(parsed);
          parsed.genres.forEach((g) => genreSet.add(g));
        }
      }
      continue;
    }

    const listCandidates = Array.isArray(op.subjects)
      ? (op.subjects as Record<string, unknown>[])
      : Array.isArray(op.items)
      ? (op.items as Record<string, unknown>[])
      : [];

    const items: MovieTitleSummary[] = [];
    for (const candidate of listCandidates) {
      const sub =
        candidate.subject && typeof candidate.subject === "object"
          ? (candidate.subject as Record<string, unknown>)
          : candidate;
      const parsed = parseSubjectSummary(sub);
      if (parsed) {
        items.push(parsed);
        parsed.genres.forEach((g) => genreSet.add(g));
      }
    }

    if (items.length > 0) {
      sections.push({
        id: asString(op.id) || `section-${i}`,
        title: opTitle,
        jumpCategory: items[0]?.kind ?? "all",
        items,
      });
    }
  }

  if (featuredBanners.length === 0 && sections.length === 0) return null;

  return {
    featuredBanners:
      featuredBanners.length > 0
        ? featuredBanners
        : sections[0]?.items.slice(0, 3) ?? [],
    sections,
    genres: Array.from(genreSet),
    sourceBadge: "Laterbox",
  };
}

function parseMarkerWindow(
  obj: Record<string, unknown>,
  key: "intro" | "recap"
): MarkerWindow | null {
  const startMsDirect = asNumber(obj[`${key}_start_ms`] ?? obj[`${key}StartMs`]);
  const endMsDirect = asNumber(obj[`${key}_end_ms`] ?? obj[`${key}EndMs`]);
  if (
    startMsDirect !== null &&
    endMsDirect !== null &&
    endMsDirect > startMsDirect &&
    startMsDirect >= 0
  ) {
    return {
      startSec: Math.round(startMsDirect / 1000),
      endSec: Math.round(endMsDirect / 1000),
    };
  }

  const win = obj[key];
  if (!win || typeof win !== "object") return null;
  const w = win as Record<string, unknown>;
  const startSec = asNumber(w.start_sec ?? w.start ?? w.startSec);
  const endSec = asNumber(w.end_sec ?? w.end ?? w.endSec);
  if (
    startSec !== null &&
    endSec !== null &&
    endSec > startSec &&
    startSec >= 0
  ) {
    return { startSec, endSec };
  }
  return null;
}

function detectBrowserForbiddenHeaders(
  headersMap: Record<string, string>
): { requiresCustomHeaders: boolean; requiredHeaderKeys: string[] } {
  const nonBrowserKeys: string[] = [];
  for (const [rawKey, rawVal] of Object.entries(headersMap)) {
    const lower = rawKey.toLowerCase();
    const val = rawVal.trim().toLowerCase();
    if (lower === "accept") continue;
    if (lower === "user-agent") {
      if (val.includes("okhttp") || val.includes("com.community.mbox") || val.includes("cronet")) {
        nonBrowserKeys.push("User-Agent");
      }
      continue;
    }
    if (
      lower === "cookie" ||
      lower === "referer" ||
      lower === "origin" ||
      lower.startsWith("x-")
    ) {
      nonBrowserKeys.push(rawKey);
    }
  }
  return {
    requiresCustomHeaders: nonBrowserKeys.length > 0,
    requiredHeaderKeys: nonBrowserKeys,
  };
}

/**
 * Parses `/api/stream/{subject_id}` responses directly without wrapping or relaying
 * video bytes through Vercel. Prioritizes direct browser-playable H.264 MP4 URLs first.
 */
export function parseMovieBoxStreamPayload(
  raw: Record<string, unknown>,
  titleId: string,
  seasonNumber = 1,
  episodeNumber = 1
): PlaybackResolution | null {
  const streamsArray = Array.isArray(raw.streams)
    ? (raw.streams as Record<string, unknown>[])
    : null;
  if (!streamsArray) return null;

  const sources: PlaybackSource[] = [];
  for (let i = 0; i < streamsArray.length; i += 1) {
    const obj = streamsArray[i];
    if (!obj || typeof obj !== "object") continue;
    const rawUrl = asString(obj.url);
    if (!rawUrl || !isSafePublicMediaUrl(rawUrl)) continue;

    const rawFmt = (asString(obj.format) || "").toUpperCase();
    const format: StreamFormat =
      rawFmt === "HLS" || rawUrl.includes(".m3u8")
        ? "HLS"
        : rawFmt === "DASH" || rawUrl.includes(".mpd")
        ? "DASH"
        : rawFmt === "WEBM"
        ? "WEBM"
        : "MP4";

    const qualityLabel =
      asString(obj.quality) || asString(obj.resolution_tag) || "HD";
    const parsedHeight =
      asNumber(obj.quality_value) ||
      Number((qualityLabel.match(/(\d{3,4})/) || [])[1] || 720);

    const headersMap: Record<string, string> = {};
    if (obj.headers && typeof obj.headers === "object") {
      for (const [k, v] of Object.entries(obj.headers)) {
        if (typeof v === "string" && v.trim()) {
          headersMap[k] = v.trim();
        }
      }
    }
    const topCookie = asString(obj.cookie);
    if (topCookie && !headersMap.Cookie) {
      headersMap.Cookie = topCookie;
    }

    const hdrMeta = detectBrowserForbiddenHeaders(headersMap);
    const codec = asString(obj.codec);

    sources.push({
      id: `mb_${i}_${parsedHeight}_${format.toLowerCase()}`,
      url: rawUrl,
      downloadUrl: rawUrl,
      format,
      qualityLabel,
      qualityHeight: parsedHeight,
      sizeMb: Math.round(asNumber(obj.size_mb) ?? 0),
      codec,
      durationSeconds: Math.round(asNumber(obj.duration_sec) ?? 0),
      providerName: asString(obj.source) || "Laterbox",
      requiresCustomHeaders: hdrMeta.requiresCustomHeaders,
      requiredHeaderKeys: hdrMeta.requiredHeaderKeys,
    });
  }

  sources.sort((a, b) => {
    const aDirect = !a.requiresCustomHeaders && a.format === "MP4" ? 1 : 0;
    const bDirect = !b.requiresCustomHeaders && b.format === "MP4" ? 1 : 0;
    if (bDirect !== aDirect) return bDirect - aDirect;

    const aH264 = (a.codec || "").toLowerCase().includes("h264") ? 1 : 0;
    const bH264 = (b.codec || "").toLowerCase().includes("h264") ? 1 : 0;
    if (bH264 !== aH264) return bH264 - aH264;

    if (b.qualityHeight !== a.qualityHeight) {
      return b.qualityHeight - a.qualityHeight;
    }
    const aIsAdaptive = a.format === "HLS" || a.format === "DASH" ? 1 : 0;
    const bIsAdaptive = b.format === "HLS" || b.format === "DASH" ? 1 : 0;
    return aIsAdaptive - bIsAdaptive;
  });

  if (sources.length === 0) return null;

  const isEpisodic =
    seasonNumber > 0 && episodeNumber > 0 && raw.subtitleHeading !== null;
  const subtitleHeading =
    asString(raw.subtitleHeading) ||
    (isEpisodic ? `Season ${seasonNumber} · Episode ${episodeNumber}` : null);

  const fallbackDubSubjectId = asString(raw.fallback_dub_subject_id);
  const fallbackLabel = asString(raw.fallback_dub);
  const resolvedSubjectId = fallbackDubSubjectId ?? asString(raw.subject_id) ?? titleId;

  return {
    available: true,
    title: asString(raw.title) || titleId,
    subtitleHeading,
    sources,
    subtitles: [],
    introWindow: parseMarkerWindow(raw, "intro"),
    recapWindow: parseMarkerWindow(raw, "recap"),
    dubs: [{ id: resolvedSubjectId, label: fallbackLabel ?? (fallbackDubSubjectId ? "Alternate audio" : "Original") }],
    fallbackDubSubjectId: fallbackDubSubjectId ?? undefined,
    resolvedAudio: { subjectId: resolvedSubjectId, label: fallbackLabel },
    sourceBadge: "Laterbox",
  };
}

export function getUpstreamMovieBoxBaseUrl(): string {
  const configured = (process.env.LATERBOX_MOVIEBOX_API_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (configured.startsWith("https://") || configured.startsWith("http://")) {
    return configured;
  }
  return DEFAULT_MOVIEBOX_API_URL;
}

interface UpstreamSigningOptions {
  method: string;
  path: string;
  query?: string;
  body?: string | null;
}

async function fetchUpstreamWithGuestSession(
  pathAndQuery: string,
  guestSession: VerifiedGuestSession | null,
  signing?: UpstreamSigningOptions
): Promise<Record<string, unknown> | null> {
  if (!guestSession) return null;
  const baseUrl = getUpstreamMovieBoxBaseUrl();
  const headers = buildUpstreamGuestHeaders(guestSession, signing);

  let res: Response;
  try {
    res = await fetch(`${baseUrl}${pathAndQuery}`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return null;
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
      "Upstream guest rate limit reached.",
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
  if (!res.ok) return null;

  try {
    const parsed = (await res.json()) as Record<string, unknown>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export async function fetchMoviesHomeFeed(
  guestSession: VerifiedGuestSession | null = null
): Promise<MoviesHomeFeed> {
  const raw = await fetchUpstreamWithGuestSession("/home", guestSession, {
    method: "GET",
    path: "/home",
  });
  if (raw) {
    const parsed = parseMovieBoxHomePayload(raw);
    if (parsed) return parsed;
  }
  return getFallbackHomeFeed();
}

export async function fetchMoviesCatalogue(
  options: {
    kind?: MediaKind | "all";
    sort?: CatalogueSort;
    genre?: string;
    q?: string;
    page?: number;
  },
  guestSession: VerifiedGuestSession | null = null
): Promise<{
  items: MovieTitleSummary[];
  sourceBadge: "Laterbox" | "Sample Catalogue";
}> {
  const kind = options.kind ?? "all";
  const sort = options.sort ?? "popular";
  const q = (options.q ?? "").trim();
  const genre = (options.genre ?? "").trim();

  const parseItems = (list: Record<string, unknown>[]) => list
    .map((item) => parseSubjectSummary(item))
    .filter((item): item is MovieTitleSummary =>
      item !== null && (kind === "all" || item.kind === kind)
    );

  if (guestSession) {
    const sortWire =
      sort === "top_rated"
        ? "Rating"
        : sort === "newest"
        ? "Latest"
        : "Hottest";

    const fetchListing = async (endpoint: "/movies" | "/tv-series") => {
      const params = new URLSearchParams({
        sort: sortWire,
        page: String(options.page ?? 1),
      });
      if (genre && genre !== "all") params.set("genre", genre);
      const raw = await fetchUpstreamWithGuestSession(
        `${endpoint}?${params.toString()}`,
        guestSession,
        {
          method: "GET",
          path: endpoint,
          query: params.toString(),
        }
      );
      if (!raw) return null;
      const dataObj =
        raw.data && typeof raw.data === "object"
          ? (raw.data as Record<string, unknown>)
          : raw;
      const list = Array.isArray(dataObj?.items)
        ? (dataObj.items as Record<string, unknown>[])
        : Array.isArray(dataObj?.subjectList)
        ? (dataObj.subjectList as Record<string, unknown>[])
        : null;
      if (!list) return null;
      return parseItems(list);
    };

    if (q) {
      const params = new URLSearchParams({
        q,
        page: String(options.page ?? 1),
      });
      const raw = await fetchUpstreamWithGuestSession(
        `/search?${params.toString()}`,
        guestSession,
        {
          method: "GET",
          path: "/search",
          query: params.toString(),
        }
      );
      const list = Array.isArray(raw?.items)
        ? (raw.items as Record<string, unknown>[])
        : Array.isArray(raw?.results)
        ? (raw.results as Record<string, unknown>[])
        : null;
      if (list) {
        let items = parseItems(list);
        if (genre && genre !== "all") {
          const gLower = genre.toLowerCase();
          items = items.filter((item) =>
            item.genres.some((g) => g.toLowerCase() === gLower)
          );
        }
        return { items, sourceBadge: "Laterbox" };
      }
    } else if (kind !== "all") {
      const items = await fetchListing(kind === "movie" ? "/movies" : "/tv-series");
      if (items !== null) {
        return { items, sourceBadge: "Laterbox" };
      }
    } else {
      const [movies, series] = await Promise.all([
        fetchListing("/movies"),
        fetchListing("/tv-series"),
      ]);
      if (movies !== null || series !== null) {
        const mList = movies ?? [];
        const sList = series ?? [];
        const merged: MovieTitleSummary[] = [];
        const seen = new Set<string>();
        const maxLen = Math.max(mList.length, sList.length);
        for (let i = 0; i < maxLen; i += 1) {
          for (const candidate of [mList[i], sList[i]]) {
            if (candidate && !seen.has(candidate.id)) {
              seen.add(candidate.id);
              merged.push(candidate);
            }
          }
        }
        return { items: merged, sourceBadge: "Laterbox" };
      }
    }
  }

  return {
    items: getFallbackCatalogue({ kind, sort, genre, q }),
    sourceBadge: "Sample Catalogue",
  };
}

export async function fetchMovieSuggestions(
  q: string,
  guestSession: VerifiedGuestSession | null = null
): Promise<MovieTitleSummary[]> {
  const clean = q.trim();
  if (!clean) return [];
  if (guestSession) {
    const raw = await fetchUpstreamWithGuestSession(
      `/search/suggest?q=${encodeURIComponent(clean)}`,
      guestSession,
      {
        method: "GET",
        path: "/search/suggest",
        query: `q=${encodeURIComponent(clean)}`,
      }
    );
    // Laterbox-API GET /search/suggest returns {"suggestions": [{"title", "slug", "subject_id"}]}.
    const suggestionsRaw = Array.isArray(raw?.suggestions)
      ? (raw.suggestions as Record<string, unknown>[])
      : Array.isArray(raw?.items)
        ? (raw.items as Record<string, unknown>[])
        : null;
    if (suggestionsRaw) {
      const parsed: MovieTitleSummary[] = [];
      for (const item of suggestionsRaw) {
        if (!item || typeof item !== "object") continue;
        const asSummary = parseSubjectSummary(item);
        if (asSummary) {
          parsed.push(asSummary);
          continue;
        }
        const title = typeof item.title === "string" ? item.title.trim() : "";
        if (!title) continue;
        const subjectId =
          typeof item.subject_id === "string" ? item.subject_id.trim() : "";
        const slug = typeof item.slug === "string" ? item.slug.trim() : "";
        const id = subjectId || `kw:${slug || title.toLowerCase().replace(/\s+/g, "-")}`;
        parsed.push({
          id,
          providerId: "moviebox",
          kind: "movie",
          title,
          releaseYear: null,
          rating: null,
          durationMinutes: null,
          runtimeLabel: "",
          posterUrl: null,
          backdropUrl: null,
          accentGradient: pickGradient(id + title),
          genres: [],
          summary: "",
          country: null,
          detailPath: slug || null,
          sourceBadge: "Laterbox",
          seasonsCount: 0,
          episodesCount: 0,
          cast: [],
        });
      }
      if (parsed.length > 0) return parsed.slice(0, 6);
    }
  }
  return getFallbackSuggestions(clean);
}

export function parseMovieBoxDetailPayload(
  raw: Record<string, unknown>
): MediaDetails | null {
  const subject =
    raw.subject && typeof raw.subject === "object"
      ? (raw.subject as Record<string, unknown>)
      : raw;
  const summary = parseSubjectSummary(subject);
  if (!summary) return null;

  // Parse real cast list from Laterbox-API `stars` array
  const rawStars = Array.isArray(raw.stars)
    ? raw.stars
    : Array.isArray(subject.stars)
    ? subject.stars
    : [];
  const castSeen = new Set<string>();
  const cast: string[] = [];
  for (const star of rawStars) {
    if (!star || typeof star !== "object") continue;
    const name = asString((star as Record<string, unknown>).name);
    if (name && !castSeen.has(name.toLowerCase())) {
      castSeen.add(name.toLowerCase());
      cast.push(name);
      if (cast.length >= 16) break;
    }
  }

  // Parse real audio dubs from Laterbox-API `dubs` array
  const rawDubs = Array.isArray(raw.dubs)
    ? raw.dubs
    : Array.isArray(subject.dubs)
    ? subject.dubs
    : [];
  const dubSeen = new Set<string>();
  const dubOptions: { id: string; label: string; detailPath?: string | null }[] = [];
  for (const entry of rawDubs) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const dubId = asString(rec.subject_id ?? rec.subjectId);
    const label = asString(rec.lang_name ?? rec.lanName ?? rec.language);
    if (!dubId || !label || dubSeen.has(dubId)) continue;
    dubSeen.add(dubId);
    dubOptions.push({
      id: dubId,
      label,
      detailPath: asString(rec.detail_path ?? rec.detailPath),
    });
  }
  if (dubOptions.length === 0) {
    dubOptions.push({
      id: summary.id,
      label: "Original",
      detailPath: summary.detailPath,
    });
  } else if (!dubSeen.has(summary.id)) {
    const baseLang =
      asString(subject.original_language ?? subject.audio_language ?? subject.language) ||
      "Original";
    dubOptions.unshift({
      id: summary.id,
      label: baseLang,
      detailPath: summary.detailPath,
    });
  }

  // Parse real seasons & episode numbers from Laterbox-API `seasons` array
  const rawSeasons = Array.isArray(raw.seasons)
    ? raw.seasons
    : Array.isArray(subject.seasons)
    ? subject.seasons
    : null;
  const parsedSeasons: SeasonSummary[] = [];
  if (summary.kind !== "movie") {
    for (const sEntry of rawSeasons ?? []) {
      if (!sEntry || typeof sEntry !== "object") continue;
      const rec = sEntry as Record<string, unknown>;
      const seasonNumber = asNumber(rec.season ?? rec.se);
      if (!seasonNumber || seasonNumber <= 0) continue;

      const episodes = Array.isArray(rec.all_ep)
        ? rec.all_ep
        : Array.isArray(rec.episodes) ? rec.episodes : null;
      const explicitCount = asNumber(rec.episode_count ?? rec.maxEp) ?? 0;
      const epNumbers = episodes
        ? [...new Set(episodes.map((episode: unknown) => {
            if (episode && typeof episode === "object") {
              const row = episode as Record<string, unknown>;
              return asNumber(row.episodeNumber ?? row.episode_number ?? row.episode ?? row.ep);
            }
            return asNumber(episode);
          }).filter((number): number is number =>
            number !== null && Number.isInteger(number) && number > 0
          ))].sort((a, b) => a - b)
        : Array.from({ length: Math.min(500, explicitCount) }, (_, i) => i + 1);
      if (epNumbers.length === 0) continue;

      parsedSeasons.push({
        seasonNumber: Math.floor(seasonNumber),
        episodeCount: epNumbers.length,
        episodes: epNumbers.map((epNum) => ({
          seasonNumber: Math.floor(seasonNumber),
          episodeNumber: epNum,
          title: `Episode ${epNum}`,
          durationMinutes: summary.durationMinutes ?? 42,
          sizeMb: 0,
          synopsis: summary.summary,
        })),
      });
    }
    parsedSeasons.sort((a, b) => a.seasonNumber - b.seasonNumber);
  }

  const seasons: SeasonSummary[] =
    summary.kind === "movie"
      ? []
      : rawSeasons
      ? parsedSeasons
      : Array.from({ length: Math.max(1, summary.seasonsCount || 1) }, (_, idx) => {
          const epCount = Math.max(1, summary.episodesCount || 8);
          return {
            seasonNumber: idx + 1,
            episodeCount: epCount,
            episodes: Array.from({ length: epCount }, (__, epIdx) => ({
              seasonNumber: idx + 1,
              episodeNumber: epIdx + 1,
              title: `Episode ${epIdx + 1}`,
              durationMinutes: summary.durationMinutes ?? 42,
              sizeMb: 0,
              synopsis: summary.summary,
            })),
          };
        });

  const totalEpisodes = seasons.reduce((acc, s) => acc + s.episodeCount, 0);

  return {
    ...summary,
    cast: cast.length > 0 ? cast : summary.cast,
    seasonsCount: summary.kind === "movie" ? 0 : seasons.length,
    episodesCount: summary.kind === "movie" ? 0 : totalEpisodes,
    seasons,
    dubOptions,
    introWindow: parseMarkerWindow(raw, "intro"),
    recapWindow: parseMarkerWindow(raw, "recap"),
  };
}

export async function fetchMovieDetails(
  id: string,
  guestSession: VerifiedGuestSession | null = null
): Promise<MediaDetails | null> {
  const raw = await fetchUpstreamWithGuestSession(
    `/detail/${encodeURIComponent(id)}`,
    guestSession,
    {
      method: "GET",
      path: `/detail/${encodeURIComponent(id)}`,
    }
  );
  if (raw) {
    const parsed = parseMovieBoxDetailPayload(raw);
    if (parsed) return parsed;
  }
  return getFallbackDetail(id);
}

export async function resolveMoviePlayback(
  options: {
    id: string;
    kind?: MediaKind;
    season?: number;
    episode?: number;
    detailPath?: string | null;
  },
  guestSession: VerifiedGuestSession | null = null
): Promise<PlaybackResolution | null> {
  const season = options.season ?? 1;
  const episode = options.episode ?? 1;

  if (guestSession) {
    const params = new URLSearchParams();
    if (options.kind && options.kind !== "movie") {
      params.set("se", String(season));
      params.set("ep", String(episode));
    }
    if (options.detailPath) {
      params.set("detail_path", options.detailPath);
    }
    const qs = params.toString() ? `?${params.toString()}` : "";
    const raw = await fetchUpstreamWithGuestSession(
      `/api/stream/${encodeURIComponent(options.id)}${qs}`,
      guestSession,
      {
        method: "GET",
        path: `/api/stream/${encodeURIComponent(options.id)}`,
        query: qs ? qs.slice(1) : "",
      }
    );
    if (raw) {
      const parsed = parseMovieBoxStreamPayload(
        raw,
        options.id,
        options.kind === "movie" ? 0 : season,
        options.kind === "movie" ? 0 : episode
      );
      if (parsed) {
        const captionsParams = new URLSearchParams(params);
        if (parsed.fallbackDubSubjectId) {
          captionsParams.set("dub_subject_id", parsed.fallbackDubSubjectId);
        }
        const captionsQuery = captionsParams.toString();
        const captionsPath = `/api/stream/${encodeURIComponent(options.id)}/captions`;
        const captionsRaw = await fetchUpstreamWithGuestSession(
          captionsQuery ? `${captionsPath}?${captionsQuery}` : captionsPath,
          guestSession,
          {
            method: "GET",
            path: captionsPath,
            query: captionsQuery,
          }
        );
        const captionList = Array.isArray(captionsRaw?.captions)
          ? (captionsRaw.captions as Record<string, unknown>[])
          : [];
        const subtitles: SubtitleTrack[] = [];
        for (let i = 0; i < captionList.length; i += 1) {
          const cap = captionList[i];
          const capUrl = asString(cap.url);
          if (!capUrl || !isSafePublicMediaUrl(capUrl)) continue;
          const lang = (
            asString(cap.code) ||
            asString(cap.lan) ||
            asString(cap.lang) ||
            "EN"
          ).toUpperCase();
          subtitles.push({
            id: `sub-${i}-${lang.toLowerCase()}`,
            lang,
            label: asString(cap.language) || asString(cap.lanName) || lang,
            url: capUrl,
            cues: [] as SubtitleCue[],
          });
        }
        return { ...parsed, subtitles };
      }
    }
  }

  return getFallbackPlayback(options.id, season, episode);
}
