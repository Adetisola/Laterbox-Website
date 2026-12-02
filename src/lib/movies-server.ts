import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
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

export interface ProxyTokenPayload {
  url: string;
  headers?: Record<string, string>;
  filename?: string;
  kind?: "media" | "subtitle" | "image";
  exp: number;
}

const EPHEMERAL_FALLBACK_SECRET = randomBytes(32).toString("hex");

function getProxySecret(): string {
  const envSecret = (
    process.env.LATERBOX_PROXY_SECRET ||
    process.env.LATERBOX_WEB_API_KEY ||
    process.env.LATERBOX_MOVIEBOX_API_KEY ||
    ""
  ).trim();
  return envSecret || EPHEMERAL_FALLBACK_SECRET;
}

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
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }
    if (
      host === "::1" ||
      host.startsWith("[::1]") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      host.startsWith("0.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^fc|^fd|^fe80:/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function signProxyPayload(
  payload: Omit<ProxyTokenPayload, "exp">,
  ttlMs = 2 * 60 * 60 * 1000
): string {
  const full: ProxyTokenPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = createHmac("sha256", getProxySecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifyProxyToken(token: string): ProxyTokenPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expected = createHmac("sha256", getProxySecret())
    .update(body)
    .digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8")
    ) as ProxyTokenPayload;
    if (!parsed || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    if (!isSafePublicMediaUrl(parsed.url)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function buildSignedProxyUrl(
  payload: Omit<ProxyTokenPayload, "exp">,
  asDownload = false
): string {
  const token = signProxyPayload(payload);
  return `/api/movies/proxy?token=${encodeURIComponent(token)}${asDownload ? "&download=1" : ""}`;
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
  const norm = (rawType || "").trim().toLowerCase();
  if (norm === "tv_series" || norm === "tv" || norm === "series") {
    return "tv_series";
  }
  if (norm === "short_drama" || norm === "short_tv" || norm === "short") {
    return "short_drama";
  }
  if (subjectType === 2) return "tv_series";
  if (subjectType === 4 || subjectType === 5) return "short_drama";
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
    asString(obj.subjectId) || asString(obj.id);
  const title = asString(obj.title) || asString(obj.name);
  if (!id || id === "0" || !title) return null;

  const subjectType = asNumber(obj.subjectType);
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

  const durationSec = asNumber(obj.duration);
  const durationMinutes =
    durationSec && durationSec > 60
      ? Math.round(durationSec / 60)
      : asNumber(obj.durationMinutes) || (kind === "movie" ? 105 : 42);

  const rating = asNumber(obj.imdbRatingValue ?? obj.imdb_rating ?? obj.rating);
  const genreStr = asString(obj.genre) || "";
  const genres = Array.isArray(obj.genres)
    ? obj.genres.filter((g): g is string => typeof g === "string" && g.trim().length > 0)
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
    detailPath: asString(obj.detailPath ?? obj.detail_path),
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

export function parseMovieBoxStreamPayload(
  raw: Record<string, unknown>,
  titleId: string,
  seasonNumber = 1,
  episodeNumber = 1,
  wrapWithProxy = true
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

    const filenameSafe = `${titleId.replace(/[^A-Za-z0-9_-]/g, "_")}_${qualityLabel.replace(/[^A-Za-z0-9]/g, "")}.${format.toLowerCase()}`;
    const hasCustomHeaders = Object.keys(headersMap).length > 0;

    const playUrl =
      wrapWithProxy && hasCustomHeaders
        ? buildSignedProxyUrl({
            url: rawUrl,
            headers: headersMap,
            filename: filenameSafe,
            kind: "media",
          })
        : rawUrl;
    const downloadUrl = wrapWithProxy
      ? buildSignedProxyUrl(
          {
            url: rawUrl,
            headers: hasCustomHeaders ? headersMap : undefined,
            filename: filenameSafe,
            kind: "media",
          },
          true
        )
      : rawUrl;

    sources.push({
      id: `mb_${i}_${parsedHeight}_${format.toLowerCase()}`,
      url: playUrl,
      downloadUrl,
      format,
      qualityLabel,
      qualityHeight: parsedHeight,
      sizeMb: Math.round(asNumber(obj.size_mb) ?? 420),
      codec: asString(obj.codec),
      durationSeconds: Math.round(asNumber(obj.duration_sec) ?? 2880),
      providerName: asString(obj.source) || "Laterbox",
    });
  }

  sources.sort((a, b) => {
    if (b.qualityHeight !== a.qualityHeight) {
      return b.qualityHeight - a.qualityHeight;
    }
    const aIsAdaptive = a.format === "HLS" ? 1 : 0;
    const bIsAdaptive = b.format === "HLS" ? 1 : 0;
    return aIsAdaptive - bIsAdaptive;
  });

  if (sources.length === 0) return null;

  const isEpisodic = seasonNumber > 0 && episodeNumber > 0 && raw.subtitleHeading !== null;
  const subtitleHeading =
    asString(raw.subtitleHeading) ||
    (isEpisodic ? `Season ${seasonNumber} · Episode ${episodeNumber}` : null);

  return {
    available: true,
    title: asString(raw.title) || titleId,
    subtitleHeading,
    sources,
    subtitles: [],
    introWindow: parseMarkerWindow(raw, "intro"),
    recapWindow: parseMarkerWindow(raw, "recap"),
    dubs: [{ id: "orig", label: "Original" }],
    sourceBadge: "Laterbox",
  };
}

function getUpstreamConfig(): { baseUrl: string; headers: Record<string, string> } | null {
  const baseUrl = (process.env.LATERBOX_MOVIEBOX_API_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (!baseUrl.startsWith("https://") && !baseUrl.startsWith("http://")) {
    return null;
  }
  const headers: Record<string, string> = { Accept: "application/json" };
  const apiKey = (
    process.env.LATERBOX_WEB_API_KEY ||
    process.env.LATERBOX_MOVIEBOX_API_KEY ||
    process.env.LATERBOX_SHARE_METADATA_KEY ||
    ""
  ).trim();
  if (apiKey) {
    headers["X-Laterbox-Web-Key"] = apiKey;
    headers["X-Laterbox-Share-Key"] = apiKey;
  }
  return { baseUrl, headers };
}

async function fetchUpstreamJson(
  pathAndQuery: string
): Promise<Record<string, unknown> | null> {
  const cfg = getUpstreamConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.baseUrl}${pathAndQuery}`, {
      headers: cfg.headers,
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const parsed = (await res.json()) as Record<string, unknown>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export async function fetchMoviesHomeFeed(): Promise<MoviesHomeFeed> {
  const raw = await fetchUpstreamJson("/home");
  if (raw) {
    const parsed = parseMovieBoxHomePayload(raw);
    if (parsed) return parsed;
  }
  return getFallbackHomeFeed();
}

export async function fetchMoviesCatalogue(options: {
  kind?: MediaKind | "all";
  sort?: CatalogueSort;
  genre?: string;
  q?: string;
  page?: number;
}): Promise<{ items: MovieTitleSummary[]; sourceBadge: "Laterbox" | "Sample Catalogue" }> {
  const kind = options.kind ?? "all";
  const sort = options.sort ?? "popular";
  const q = (options.q ?? "").trim();
  const genre = (options.genre ?? "").trim();

  if (q) {
    const params = new URLSearchParams({ q });
    const raw = await fetchUpstreamJson(`/search?${params.toString()}`);
    const list = Array.isArray(raw?.items)
      ? (raw.items as Record<string, unknown>[])
      : Array.isArray(raw?.results)
      ? (raw.results as Record<string, unknown>[])
      : null;
    if (list) {
      const items = list
        .map((item) => parseSubjectSummary(item))
        .filter((x): x is MovieTitleSummary => Boolean(x));
      if (items.length > 0) {
        return { items, sourceBadge: "Laterbox" };
      }
    }
  } else if (kind === "movie" || kind === "tv_series") {
    const params = new URLSearchParams({
      sort,
      page: String(options.page ?? 1),
    });
    if (genre && genre !== "all") params.set("genre", genre);
    const endpoint = kind === "movie" ? "/movies" : "/tv-series";
    const raw = await fetchUpstreamJson(`${endpoint}?${params.toString()}`);
    const dataObj =
      raw?.data && typeof raw.data === "object"
        ? (raw.data as Record<string, unknown>)
        : raw;
    const list = Array.isArray(dataObj?.items)
      ? (dataObj.items as Record<string, unknown>[])
      : Array.isArray(dataObj?.subjectList)
      ? (dataObj.subjectList as Record<string, unknown>[])
      : null;
    if (list) {
      const items = list
        .map((item) => parseSubjectSummary(item))
        .filter((x): x is MovieTitleSummary => Boolean(x));
      if (items.length > 0) {
        return { items, sourceBadge: "Laterbox" };
      }
    }
  }

  return {
    items: getFallbackCatalogue({ kind, sort, genre, q }),
    sourceBadge: "Sample Catalogue",
  };
}

export async function fetchMovieSuggestions(
  q: string
): Promise<MovieTitleSummary[]> {
  const clean = q.trim();
  if (!clean) return [];
  const raw = await fetchUpstreamJson(
    `/search/suggest?q=${encodeURIComponent(clean)}`
  );
  const itemsRaw = Array.isArray(raw?.items)
    ? (raw.items as Record<string, unknown>[])
    : null;
  if (itemsRaw) {
    const parsed = itemsRaw
      .map((item) => parseSubjectSummary(item))
      .filter((x): x is MovieTitleSummary => Boolean(x));
    if (parsed.length > 0) return parsed.slice(0, 6);
  }
  return getFallbackSuggestions(clean);
}

export async function fetchMovieDetails(id: string): Promise<MediaDetails | null> {
  const raw = await fetchUpstreamJson(`/detail/${encodeURIComponent(id)}`);
  if (raw) {
    const subject =
      raw.subject && typeof raw.subject === "object"
        ? (raw.subject as Record<string, unknown>)
        : raw;
    const summary = parseSubjectSummary(subject);
    if (summary) {
      const seasonsCount = Math.max(1, summary.seasonsCount || 1);
      const seasons: SeasonSummary[] =
        summary.kind === "movie"
          ? []
          : Array.from({ length: seasonsCount }, (_, idx) => ({
              seasonNumber: idx + 1,
              episodeCount: Math.max(1, summary.episodesCount || 8),
              episodes: Array.from(
                { length: Math.min(12, Math.max(1, summary.episodesCount || 8)) },
                (__, epIdx) => ({
                  seasonNumber: idx + 1,
                  episodeNumber: epIdx + 1,
                  title: `Episode ${epIdx + 1}`,
                  durationMinutes: summary.durationMinutes ?? 42,
                  sizeMb: 340 + epIdx * 20,
                  synopsis: summary.summary,
                })
              ),
            }));
      return {
        ...summary,
        seasons,
        dubOptions: [{ id: "orig", label: "Original" }],
        introWindow: parseMarkerWindow(raw, "intro"),
        recapWindow: parseMarkerWindow(raw, "recap"),
      };
    }
  }
  return getFallbackDetail(id);
}

export async function resolveMoviePlayback(options: {
  id: string;
  kind?: MediaKind;
  season?: number;
  episode?: number;
  detailPath?: string | null;
}): Promise<PlaybackResolution | null> {
  const season = options.season ?? 1;
  const episode = options.episode ?? 1;
  const params = new URLSearchParams();
  if (options.kind && options.kind !== "movie") {
    params.set("se", String(season));
    params.set("ep", String(episode));
  }
  if (options.detailPath) {
    params.set("detail_path", options.detailPath);
  }
  const qs = params.toString() ? `?${params.toString()}` : "";
  const raw = await fetchUpstreamJson(
    `/api/stream/${encodeURIComponent(options.id)}${qs}`
  );
  if (raw) {
    const parsed = parseMovieBoxStreamPayload(
      raw,
      options.id,
      options.kind === "movie" ? 0 : season,
      options.kind === "movie" ? 0 : episode,
      true
    );
    if (parsed) {
      const captionsRaw = await fetchUpstreamJson(
        `/api/stream/${encodeURIComponent(options.id)}/captions${qs}`
      );
      const captionList = Array.isArray(captionsRaw?.captions)
        ? (captionsRaw.captions as Record<string, unknown>[])
        : [];
      const subtitles: SubtitleTrack[] = [];
      for (let i = 0; i < captionList.length; i += 1) {
        const cap = captionList[i];
        const capUrl = asString(cap.url);
        if (!capUrl || !isSafePublicMediaUrl(capUrl)) continue;
        const lang = (asString(cap.lan) || asString(cap.lang) || "EN").toUpperCase();
        subtitles.push({
          id: `sub-${i}-${lang.toLowerCase()}`,
          lang,
          label: asString(cap.lanName) || lang,
          url: buildSignedProxyUrl({
            url: capUrl,
            filename: `${options.id}_${lang}.vtt`,
            kind: "subtitle",
          }),
          cues: [] as SubtitleCue[],
        });
      }
      return { ...parsed, subtitles };
    }
  }
  const fallback = getFallbackPlayback(options.id, season, episode);
  if (!fallback) return null;
  const safeId = options.id.replace(/[^A-Za-z0-9_-]/g, "_");
  const epTag =
    options.kind && options.kind !== "movie"
      ? `_S${season}E${episode}`
      : "";
  return {
    ...fallback,
    sources: fallback.sources.map((src) => ({
      ...src,
      downloadUrl: buildSignedProxyUrl(
        {
          url: src.downloadUrl,
          filename: `${safeId}${epTag}_${src.qualityLabel}.${src.format.toLowerCase()}`,
          kind: "media",
        },
        true
      ),
    })),
  };
}
