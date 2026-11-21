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
  overview: string | null;
  posterUrl: string | null;
  year: string | null;
  rating: string | null;
  genres: string[];
  canonicalUrl: string;
  androidIntentUrl: string;
}

const ALLOWED_PROVIDERS = new Set([
  "moviebox",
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
  ia: "Internet Archive",
  tmdb: "TMDB",
  tvmaze: "TVmaze",
  canonical: "Laterbox Catalogue",
  fixture: "Sample Catalogue",
};

export function validateSharedTitleParams(
  kind: SharedMediaKind,
  rawProvider: string,
  rawId: string
): SharedTitleParams | null {
  let provider = "";
  let id = "";
  try {
    provider = decodeURIComponent(rawProvider).trim().toLowerCase();
    id = decodeURIComponent(rawId).trim();
  } catch {
    return null;
  }

  if (!ALLOWED_PROVIDERS.has(provider)) return null;
  if (!id || INVALID_LITERALS.has(id.toLowerCase())) return null;
  if (id.includes("/") || id.includes("\\") || id.includes("..")) return null;
  if (!ID_REGEX.test(id)) return null;

  return { kind, provider, id };
}

export function buildCanonicalTitleUrl(
  siteBaseUrl: string,
  params: SharedTitleParams
): string {
  const origin = siteBaseUrl.replace(/\/+$/, "");
  return `${origin}/${params.kind}/${encodeURIComponent(params.provider)}/${encodeURIComponent(params.id)}`;
}

export function buildAndroidIntentUrl(params: SharedTitleParams): string {
  const path = `${params.kind}/${encodeURIComponent(params.provider)}/${encodeURIComponent(params.id)}`;
  return `intent://laterbox-website.vercel.app/${path}#Intent;scheme=https;package=com.laterbox.app;end`;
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
    overview: null,
    posterUrl: null,
    year: null,
    rating: null,
    genres: [],
    canonicalUrl: buildCanonicalTitleUrl(siteBaseUrl, params),
    androidIntentUrl: buildAndroidIntentUrl(params),
  };
}

function safeImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://")) return null;
  return trimmed;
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
    const premiered =
      typeof data.premiered === "string" && data.premiered.length >= 4
        ? data.premiered.slice(0, 4)
        : null;
    const genres = Array.isArray(data.genres)
      ? data.genres.filter((g): g is string => typeof g === "string").slice(0, 4)
      : [];

    return {
      ...base,
      title: name,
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

async function fetchBackendDetailMetadata(
  params: SharedTitleParams,
  base: SharedTitleMetadata
): Promise<SharedTitleMetadata | null> {
  if (params.provider !== "moviebox" && params.provider !== "canonical") return null;
  const apiBase = (process.env.LATERBOX_MOVIEBOX_API_URL || "").trim().replace(/\/+$/, "");
  if (!apiBase.startsWith("https://") && !apiBase.startsWith("http://")) return null;

  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    const apiKey = (process.env.LATERBOX_MOVIEBOX_API_KEY || "").trim();
    if (apiKey) {
      headers["X-Laterbox-Api-Key"] = apiKey;
    }
    const res = await fetch(
      `${apiBase}/detail/${encodeURIComponent(params.id)}`,
      {
        headers,
        next: { revalidate: 1800 },
        signal: AbortSignal.timeout(2500),
      }
    );
    if (!res.ok) return null;
    const raw = (await res.json()) as Record<string, unknown>;
    const subject = (raw.subject as Record<string, unknown> | undefined) ?? raw;
    const title = typeof subject.title === "string" ? subject.title.trim() : "";
    if (!title) return null;
    const coverObj = (subject.cover as Record<string, unknown> | undefined) ?? undefined;
    const posterUrl =
      safeImageUrl(coverObj?.url) ||
      safeImageUrl(subject.posterUrl) ||
      safeImageUrl(subject.poster);
    const releaseDate =
      typeof subject.releaseDate === "string" ? subject.releaseDate.slice(0, 4) : null;
    const ratingVal =
      typeof subject.imdbRatingValue === "string" && subject.imdbRatingValue.trim()
        ? subject.imdbRatingValue.trim()
        : null;
    const genreRaw = typeof subject.genre === "string" ? subject.genre : "";
    const genres = genreRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);

    return {
      ...base,
      title,
      overview:
        typeof subject.description === "string" && subject.description.trim()
          ? subject.description.trim()
          : null,
      posterUrl,
      year: releaseDate,
      rating: ratingVal,
      genres,
    };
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
  if (params.provider === "moviebox" || params.provider === "canonical") {
    return (await fetchBackendDetailMetadata(params, base)) ?? base;
  }
  return base;
}
