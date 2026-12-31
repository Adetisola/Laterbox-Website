import type { Metadata } from "next";

export const SIGNING_CERT_SHA256 =
  "67388d12f96d7b15179ef02354842faabfaff944a49c466ad3f539d2a2063e32";

export const SUPPORT_EMAIL = "laterboxapk@gmail.com";

export const ANDROID_MIN_VERSION_LABEL = "Android 8.0+ (API 26)";

export const CHANGELOG_PAGE_SIZE = 15;

const MAX_RELEASE_NOTES_CHARS = 65_536;
const MAX_SUMMARY_POINT_CHARS = 240;
const MAX_CHECKSUMS_BYTES = 64 * 1024;

export function isAllowedGitHubAssetUrl(rawUrl: string | null | undefined): boolean {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port !== "" && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
    return (
      host === "github.com" ||
      host.endsWith(".github.com") ||
      host === "githubusercontent.com" ||
      host.endsWith(".githubusercontent.com")
    );
  } catch {
    return false;
  }
}

export type ApkVariantKey = "universal" | "arm64" | "arm32";

export interface ReleaseApkAsset {
  key: ApkVariantKey;
  label: string;
  shortLabel: string;
  architectureNote: string;
  filename: string;
  downloadUrl: string;
  sizeBytes: number;
  sizeFormatted: string;
  sha256: string | null;
  recommended: boolean;
}

export interface LaterboxReleaseSummary {
  tagName: string;
  version: string;
  title: string;
  publishedAt: string;
  publishedDateFormatted: string;
  summaryPoints: string[];
  releaseUrl: string;
}

export interface LaterboxRelease extends LaterboxReleaseSummary {
  notesMarkdown: string;
  apks: ReleaseApkAsset[];
  primaryApk: ReleaseApkAsset | null;
  checksumsUrl: string | null;
}

export interface SitemapReleaseEntry {
  tagName: string;
  publishedAt: string;
}

export type ReleaseFetchErrorKind =
  | "rate_limited"
  | "network"
  | "not_found"
  | "invalid";

interface ReleaseFetchError {
  ok: false;
  repo: string;
  kind: ReleaseFetchErrorKind;
  message: string;
}

export type LatestReleaseResult =
  | {
      ok: true;
      repo: string;
      latest: LaterboxRelease | null;
    }
  | ReleaseFetchError;

export type ChangelogPageResult =
  | {
      ok: true;
      repo: string;
      page: number;
      pageSize: number;
      releases: LaterboxReleaseSummary[];
      hasNextPage: boolean;
      hasPrevPage: boolean;
      totalPages: number | null;
    }
  | ReleaseFetchError;

export type SingleReleaseResult =
  | {
      ok: true;
      repo: string;
      release: LaterboxRelease;
      latest: LaterboxRelease | null;
    }
  | ReleaseFetchError;

interface GitHubAssetRaw {
  id?: number;
  name?: string;
  size?: number;
  digest?: string | null;
  browser_download_url?: string;
}

interface GitHubReleaseRaw {
  id?: number;
  tag_name?: string;
  name?: string;
  body?: string | null;
  html_url?: string;
  published_at?: string | null;
  created_at?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubAssetRaw[];
}

export function getDistributionRepo(): string {
  const raw = (process.env.GITHUB_DISTRIBUTION_REPO || "Adetisola/Laterbox").trim();
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw)) {
    return raw;
  }
  return "Adetisola/Laterbox";
}

export function getPublicDistributionRepoUrl(): string {
  const raw = (
    process.env.NEXT_PUBLIC_DISTRIBUTION_REPO ||
    process.env.GITHUB_DISTRIBUTION_REPO ||
    "Adetisola/Laterbox"
  ).trim();
  const safe = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw)
    ? raw
    : "Adetisola/Laterbox";
  return `https://github.com/${safe}`;
}

export const DEFAULT_PUBLIC_SITE_URL = "https://laterbox.xyz";

export function getSiteBaseUrl(): string {
  const explicit = (process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  if (explicit.startsWith("http://") || explicit.startsWith("https://")) {
    return explicit;
  }
  if (process.env.VERCEL_ENV === "production") {
    return DEFAULT_PUBLIC_SITE_URL;
  }
  const prodHost = (process.env.VERCEL_PROJECT_PRODUCTION_URL || "").trim();
  if (prodHost) {
    return `https://${prodHost}`;
  }
  const vercelHost = (process.env.VERCEL_URL || "").trim();
  if (vercelHost) {
    return `https://${vercelHost}`;
  }
  if (process.env.NODE_ENV === "production") {
    return DEFAULT_PUBLIC_SITE_URL;
  }
  return "http://localhost:3000";
}

export function cleanVersion(raw: string): string {
  return raw
    .trim()
    .replace(/^Laterbox\s+version\s+/i, "")
    .replace(/^Version\s+/i, "")
    .replace(/^v/i, "")
    .trim();
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  if (mb >= 10) {
    return `${mb.toFixed(1)} MB`;
  }
  return `${mb.toFixed(2)} MB`;
}

export function formatPublishedDate(iso: string | null | undefined): string {
  if (!iso) return "Unknown date";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

/**
 * Defense-in-depth sanitizer ensuring raw GitHub compare URLs, PR references,
 * or developer-only lines are stripped even if an un-migrated release is read,
 * while keeping markdown bounded for safe cache serialization.
 */
export function sanitizeReleaseNotes(rawBody: string | null | undefined, version: string): string {
  const text = (rawBody || "").trim();
  if (!text) {
    return `## Release v${version}\n- Official Laterbox Android build with stability and reliability improvements.`;
  }

  const lines = text.split(/\r?\n/);
  const kept: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (kept.length > 0 && kept[kept.length - 1] !== "") {
        kept.push("");
      }
      continue;
    }
    if (/^\*{0,2}Full Changelog\*{0,2}\s*:/i.test(trimmed)) continue;
    if (/^\*{0,2}What's Changed\*{0,2}$/i.test(trimmed)) continue;
    if (/https?:\/\/github\.com\/[^/\s]+\/[^/\s]+\/(pull|commit|compare)\//i.test(trimmed)) {
      continue;
    }
    if (/github\.com\/Adetisola\/Laterbox-(Android|MovieBox-API)/i.test(trimmed)) {
      continue;
    }
    kept.push(line);
  }

  const result = kept.join("\n").trim();
  if (!result) {
    return `## Release v${version}\n- Official Laterbox Android release build.`;
  }
  if (result.length > MAX_RELEASE_NOTES_CHARS) {
    return `${result.slice(0, MAX_RELEASE_NOTES_CHARS - 3).trimEnd()}\n\n…`;
  }
  return result;
}

function capSummaryPoint(text: string): string {
  if (text.length <= MAX_SUMMARY_POINT_CHARS) return text;
  return `${text.slice(0, MAX_SUMMARY_POINT_CHARS - 1).trimEnd()}…`;
}

export function extractSummaryPoints(markdown: string, maxPoints = 4): string[] {
  const points: string[] = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const clean = trimmed.slice(2).trim();
      if (clean) {
        points.push(capSummaryPoint(clean));
      }
    } else if (!trimmed.startsWith("#") && points.length === 0) {
      points.push(capSummaryPoint(trimmed));
    }
    if (points.length >= maxPoints) break;
  }
  return points;
}

function parseChecksumsText(text: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (m) {
      map[m[2].trim()] = m[1].toLowerCase();
    }
  }
  return map;
}

function classifyApkAsset(asset: GitHubAssetRaw, extraHashes: Record<string, string>): ReleaseApkAsset | null {
  const name = (asset.name || "").trim();
  const downloadUrl = (asset.browser_download_url || "").trim();
  const size = Number(asset.size || 0);
  if (
    !name ||
    !downloadUrl ||
    !isAllowedGitHubAssetUrl(downloadUrl) ||
    !name.toLowerCase().endsWith(".apk") ||
    size <= 0
  ) {
    return null;
  }

  const lower = name.toLowerCase();
  const rawDigest = (asset.digest || "").replace(/^sha256:/i, "").trim().toLowerCase();
  const sha256 = /^[a-f0-9]{64}$/.test(rawDigest)
    ? rawDigest
    : extraHashes[name] || null;

  const variant: Pick<ReleaseApkAsset, "key" | "label" | "shortLabel" | "architectureNote" | "recommended"> | null =
    lower.includes("arm64")
      ? {
          key: "arm64",
          label: "ARM64 APK",
          shortLabel: "ARM64",
          architectureNote: "arm64-v8a · Modern 64-bit Android devices",
          recommended: false,
        }
      : lower.includes("arm32") || lower.includes("armeabi")
        ? {
            key: "arm32",
            label: "ARM32 APK",
            shortLabel: "ARM32",
            architectureNote: "armeabi-v7a · 32-bit Android devices",
            recommended: false,
          }
        : lower.includes("universal") || lower === "app-release.apk"
          ? {
              key: "universal",
              label: "Universal APK",
              shortLabel: "Universal",
              architectureNote: "arm64-v8a + armeabi-v7a · Recommended for all devices",
              recommended: true,
            }
          : null;

  if (!variant) return null;

  return {
    ...variant,
    filename: name,
    downloadUrl,
    sizeBytes: size,
    sizeFormatted: formatBytes(size),
    sha256,
  };
}

export function compareSemverDesc(aTag: string, bTag: string): number {
  const aParts = cleanVersion(aTag)
    .split(".")
    .map((p) => Number.parseInt(p.replace(/\D/g, ""), 10) || 0);
  const bParts = cleanVersion(bTag)
    .split(".")
    .map((p) => Number.parseInt(p.replace(/\D/g, ""), 10) || 0);
  const maxLen = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < maxLen; i += 1) {
    const aVal = aParts[i] ?? 0;
    const bVal = bParts[i] ?? 0;
    if (bVal !== aVal) return bVal - aVal;
  }
  return 0;
}

const APK_ORDER: Record<ApkVariantKey, number> = {
  universal: 0,
  arm64: 1,
  arm32: 2,
};

function extractNormalizedCore(
  raw: GitHubReleaseRaw,
  extraHashes: Record<string, string> = {}
): {
  summary: LaterboxReleaseSummary;
  notesMarkdown: string;
  apks: ReleaseApkAsset[];
  primaryApk: ReleaseApkAsset | null;
  checksumsUrl: string | null;
} | null {
  if (!raw || raw.draft || raw.prerelease) return null;
  const tagName = (raw.tag_name || "").trim();
  if (!tagName) return null;

  const assets = Array.isArray(raw.assets) ? raw.assets : [];
  const apks = assets
    .map((asset) => classifyApkAsset(asset, extraHashes))
    .filter((item): item is ReleaseApkAsset => item !== null)
    .sort((a, b) => APK_ORDER[a.key] - APK_ORDER[b.key]);

  if (apks.length === 0) {
    return null;
  }

  const version = cleanVersion(tagName);
  const primaryApk =
    apks.find((a) => a.key === "universal") ||
    apks[0] ||
    null;

  const checksumsAsset = assets.find(
    (a) => (a.name || "").trim().toLowerCase() === "checksums.sha256"
  );

  const publishedAt = raw.published_at || raw.created_at || "";
  const notesMarkdown = sanitizeReleaseNotes(raw.body, version);

  return {
    summary: {
      tagName,
      version,
      title: (raw.name || `Laterbox ${tagName}`).trim(),
      publishedAt,
      publishedDateFormatted: formatPublishedDate(publishedAt),
      summaryPoints: extractSummaryPoints(notesMarkdown, 4),
      releaseUrl: (raw.html_url || "").trim(),
    },
    notesMarkdown,
    apks,
    primaryApk,
    checksumsUrl:
      checksumsAsset?.browser_download_url &&
      isAllowedGitHubAssetUrl(checksumsAsset.browser_download_url)
        ? checksumsAsset.browser_download_url.trim()
        : null,
  };
}

export function normalizeGitHubRelease(
  raw: GitHubReleaseRaw,
  extraHashes: Record<string, string> = {}
): LaterboxRelease | null {
  const core = extractNormalizedCore(raw, extraHashes);
  if (!core) return null;
  return {
    ...core.summary,
    notesMarkdown: core.notesMarkdown,
    apks: core.apks,
    primaryApk: core.primaryApk,
    checksumsUrl: core.checksumsUrl,
  };
}

/**
 * Normalizes a GitHub release into a strictly small summary DTO for changelog
 * pagination, omitting full release markdown and APK asset lists.
 */
export function normalizeGitHubReleaseSummary(
  raw: GitHubReleaseRaw
): LaterboxReleaseSummary | null {
  const core = extractNormalizedCore(raw);
  return core ? core.summary : null;
}

export function parseGitHubPagination(
  linkHeader: string | null,
  currentPage: number
): { hasNextPage: boolean; totalPages: number | null } {
  let hasNextPage = false;
  let hasPrevLink = false;
  let lastPage: number | null = null;

  if (linkHeader) {
    for (const part of linkHeader.split(",")) {
      const urlMatch = part.match(/<([^>]+)>/);
      const relMatch = part.match(/rel="([^"]+)"/);
      if (!urlMatch || !relMatch) continue;

      const rels = relMatch[1].split(/\s+/);
      if (rels.includes("next")) {
        hasNextPage = true;
      }
      if (rels.includes("prev")) {
        hasPrevLink = true;
      }
      if (rels.includes("last")) {
        try {
          const parsedUrl = new URL(urlMatch[1]);
          const pageParam = Number.parseInt(parsedUrl.searchParams.get("page") || "", 10);
          if (Number.isFinite(pageParam) && pageParam >= 1) {
            lastPage = pageParam;
          }
        } catch {
          // Ignore malformed Link URL
        }
      }
    }
  }

  let totalPages: number | null = null;
  if (lastPage !== null) {
    totalPages = lastPage;
  } else if (!hasNextPage && hasPrevLink) {
    totalPages = currentPage;
  } else if (!hasNextPage && currentPage === 1) {
    totalPages = 1;
  }

  return { hasNextPage, totalPages };
}

function buildGitHubHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Laterbox-Website/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = (process.env.GITHUB_RELEASE_READ_TOKEN || "").trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function readResponseTextCapped(
  resp: Response,
  maxBytes: number
): Promise<string | null> {
  const rawLen = resp.headers.get("content-length");
  if (rawLen) {
    const parsed = Number(rawLen);
    if (Number.isFinite(parsed) && parsed > maxBytes) {
      return null;
    }
  }
  if (!resp.body) {
    const text = await resp.text();
    return Buffer.byteLength(text, "utf8") <= maxBytes ? text : null;
  }
  const reader = resp.body.getReader();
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
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, totalBytes).toString("utf8");
}

const MAX_CHECKSUMS_REDIRECTS = 5;

async function fetchChecksumsFallback(assets: GitHubAssetRaw[]): Promise<Record<string, string>> {
  const hasAllDigests = assets
    .filter((a) => (a.name || "").toLowerCase().endsWith(".apk"))
    .every((a) => /^[a-f0-9]{64}$/.test((a.digest || "").replace(/^sha256:/i, "").trim().toLowerCase()));
  if (hasAllDigests) return {};

  const checksumsAsset = assets.find(
    (a) => (a.name || "").trim().toLowerCase() === "checksums.sha256"
  );
  const initialUrl = checksumsAsset?.browser_download_url?.trim();
  if (!initialUrl || !isAllowedGitHubAssetUrl(initialUrl)) return {};

  let currentUrl = initialUrl;
  const deadlineMs = Date.now() + 5000;
  try {
    for (let hop = 0; hop <= MAX_CHECKSUMS_REDIRECTS; hop += 1) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs <= 0) return {};

      const resp = await fetch(currentUrl, {
        cache: "no-store",
        redirect: "manual",
        headers: { "User-Agent": "Laterbox-Website/1.0" },
        signal: AbortSignal.timeout(remainingMs),
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get("location")?.trim();
        await resp.body?.cancel().catch(() => {});
        if (!location || hop === MAX_CHECKSUMS_REDIRECTS) return {};
        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return {};
        }
        if (!isAllowedGitHubAssetUrl(nextUrl)) return {};
        currentUrl = nextUrl;
        continue;
      }

      if (!resp.ok) return {};
      const text = await readResponseTextCapped(resp, MAX_CHECKSUMS_BYTES);
      if (!text) return {};
      return parseChecksumsText(text);
    }
    return {};
  } catch {
    return {};
  }
}

class ReleaseFetchFailure extends Error {
  readonly repo: string;
  readonly kind: ReleaseFetchErrorKind;
  readonly httpNotFound: boolean;

  constructor(
    repo: string,
    kind: ReleaseFetchErrorKind,
    message: string,
    httpNotFound = false
  ) {
    super(message);
    this.name = "ReleaseFetchFailure";
    this.repo = repo;
    this.kind = kind;
    this.httpNotFound = httpNotFound;
  }
}

async function fetchGitHubJson<T>(
  url: string,
  repo: string,
  notFoundMessage: string
): Promise<{ data: T; linkHeader: string | null }> {
  let resp: Response;
  try {
    resp = await fetch(url, {
      headers: buildGitHubHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new ReleaseFetchFailure(
      repo,
      "network",
      "Could not connect to retrieve the latest release details. Please check your connection and try again."
    );
  }

  if (resp.status === 429 || (resp.status === 403 && resp.headers.get("x-ratelimit-remaining") === "0")) {
    throw new ReleaseFetchFailure(
      repo,
      "rate_limited",
      "Release details are temporarily busy. Please refresh in a moment."
    );
  }

  if (resp.status === 404) {
    throw new ReleaseFetchFailure(repo, "not_found", notFoundMessage, true);
  }

  if (!resp.ok) {
    throw new ReleaseFetchFailure(
      repo,
      "network",
      `Unable to load release information right now (HTTP ${resp.status}).`
    );
  }

  try {
    const data = (await resp.json()) as T;
    return { data, linkHeader: resp.headers.get("link") };
  } catch {
    throw new ReleaseFetchFailure(
      repo,
      "invalid",
      "Release feed returned an unexpected format."
    );
  }
}

async function enrichReleaseIfMissingHashes(
  raw: GitHubReleaseRaw,
  release: LaterboxRelease
): Promise<LaterboxRelease> {
  if (!release.apks.some((a) => !a.sha256) || !raw.assets) {
    return release;
  }
  const extra = await fetchChecksumsFallback(raw.assets);
  return normalizeGitHubRelease(raw, extra) ?? release;
}

function createCachedLoader<Args extends unknown[], Result>(
  fn: (...args: Args) => Promise<Result>,
  keyParts: string[],
  revalidateSeconds: number,
  tags: string[]
): (...args: Args) => Promise<Result> {
  let cachedFn: ((...args: Args) => Promise<Result>) | null | undefined;

  return async (...args: Args): Promise<Result> => {
    if (cachedFn === undefined) {
      try {
        const { unstable_cache } = await import("next/cache");
        cachedFn = unstable_cache(fn, keyParts, {
          revalidate: revalidateSeconds,
          tags,
        });
      } catch {
        cachedFn = null;
      }
    }

    if (cachedFn) {
      try {
        return await cachedFn(...args);
      } catch (err) {
        if (err instanceof ReleaseFetchFailure) {
          throw err;
        }
        // Fallback if invoked outside a Next.js incrementalCache context (e.g., standalone scripts/tests)
        return fn(...args);
      }
    }

    return fn(...args);
  };
}

function toFailureResult(repo: string, err: unknown): {
  ok: false;
  repo: string;
  kind: ReleaseFetchErrorKind;
  message: string;
} {
  if (err instanceof ReleaseFetchFailure) {
    return {
      ok: false,
      repo: err.repo,
      kind: err.kind,
      message: err.message,
    };
  }
  return {
    ok: false,
    repo,
    kind: "network",
    message:
      "Could not connect to retrieve the latest release details. Please check your connection and try again.",
  };
}

async function fetchLatestReleaseUncached(
  repo: string
): Promise<Extract<LatestReleaseResult, { ok: true }>> {
  let latestRaw: GitHubReleaseRaw | null = null;
  try {
    const res = await fetchGitHubJson<GitHubReleaseRaw>(
      `https://api.github.com/repos/${repo}/releases/latest`,
      repo,
      "No published stable release was found."
    );
    latestRaw = res.data;
  } catch (err) {
    if (err instanceof ReleaseFetchFailure && err.kind === "not_found") {
      return { ok: true, repo, latest: null };
    }
    throw err;
  }

  if (latestRaw) {
    const normalized = normalizeGitHubRelease(latestRaw);
    if (normalized) {
      return {
        ok: true,
        repo,
        latest: await enrichReleaseIfMissingHashes(latestRaw, normalized),
      };
    }
  }

  // Fallback when /releases/latest points to a release without valid APK assets
  const listRes = await fetchGitHubJson<unknown>(
    `https://api.github.com/repos/${repo}/releases?per_page=10&page=1`,
    repo,
    "The release repository could not be found."
  );

  if (!Array.isArray(listRes.data)) {
    throw new ReleaseFetchFailure(repo, "invalid", "Release feed returned an unexpected format.");
  }

  const candidates: Array<{ raw: GitHubReleaseRaw; release: LaterboxRelease }> = [];
  for (const item of listRes.data as GitHubReleaseRaw[]) {
    const rel = normalizeGitHubRelease(item);
    if (rel) candidates.push({ raw: item, release: rel });
  }
  candidates.sort((a, b) => compareSemverDesc(a.release.tagName, b.release.tagName));

  if (candidates.length === 0) {
    return { ok: true, repo, latest: null };
  }

  const winner = candidates[0];
  return {
    ok: true,
    repo,
    latest: await enrichReleaseIfMissingHashes(winner.raw, winner.release),
  };
}

const getCachedLatestRelease = createCachedLoader(
  fetchLatestReleaseUncached,
  ["laterbox-latest-release-v1"],
  300,
  ["laterbox-releases", "laterbox-latest-release"]
);

export async function fetchLatestRelease(): Promise<LatestReleaseResult> {
  const repo = getDistributionRepo();
  try {
    return await getCachedLatestRelease(repo);
  } catch (err) {
    return toFailureResult(repo, err);
  }
}

async function fetchSingleReleaseUncached(
  repo: string,
  tag: string
): Promise<LaterboxRelease> {
  const { data: raw } = await fetchGitHubJson<GitHubReleaseRaw>(
    `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`,
    repo,
    `Release ${tag} was not found.`
  );

  const normalized = normalizeGitHubRelease(raw);
  if (!normalized) {
    throw new ReleaseFetchFailure(
      repo,
      "not_found",
      `Release ${tag} was not found.`,
      false
    );
  }

  return enrichReleaseIfMissingHashes(raw, normalized);
}

const getCachedSingleRelease = createCachedLoader(
  fetchSingleReleaseUncached,
  ["laterbox-release-by-tag-v1"],
  300,
  ["laterbox-releases"]
);

async function loadReleaseWithFallback(
  repo: string,
  exactTag: string,
  fallbackTag: string | null
): Promise<LaterboxRelease> {
  try {
    return await getCachedSingleRelease(repo, exactTag);
  } catch (err) {
    if (
      fallbackTag &&
      err instanceof ReleaseFetchFailure &&
      err.kind === "not_found" &&
      err.httpNotFound
    ) {
      return getCachedSingleRelease(repo, fallbackTag);
    }
    throw err;
  }
}

export async function fetchReleaseByTag(rawTag: string): Promise<SingleReleaseResult> {
  const repo = getDistributionRepo();
  const trimmed = rawTag.trim();
  if (!trimmed || trimmed.length > 128 || /[\\/\s]|\.\./.test(trimmed)) {
    return {
      ok: false,
      repo,
      kind: "not_found",
      message: `Release ${rawTag} was not found.`,
    };
  }

  const normalizedTag = trimmed.startsWith("V")
    ? `v${trimmed.slice(1)}`
    : trimmed.startsWith("v")
      ? trimmed
      : `v${trimmed}`;
  const exactTag = trimmed.startsWith("V") ? trimmed : normalizedTag;
  const fallbackTag = exactTag !== normalizedTag ? normalizedTag : null;

  try {
    const [release, latestResult] = await Promise.all([
      loadReleaseWithFallback(repo, exactTag, fallbackTag),
      fetchLatestRelease(),
    ]);
    return {
      ok: true,
      repo,
      release,
      latest: latestResult.ok ? latestResult.latest : null,
    };
  } catch (err) {
    return toFailureResult(repo, err);
  }
}

async function fetchChangelogPageUncached(
  repo: string,
  page: number,
  pageSize: number
): Promise<Extract<ChangelogPageResult, { ok: true }>> {
  const { data: rawList, linkHeader } = await fetchGitHubJson<unknown>(
    `https://api.github.com/repos/${repo}/releases?per_page=${pageSize}&page=${page}`,
    repo,
    "The release repository could not be found."
  );

  if (!Array.isArray(rawList)) {
    throw new ReleaseFetchFailure(repo, "invalid", "Release feed returned an unexpected format.");
  }

  const releases: LaterboxReleaseSummary[] = [];
  for (const item of rawList as GitHubReleaseRaw[]) {
    const summary = normalizeGitHubReleaseSummary(item);
    if (summary) releases.push(summary);
  }
  releases.sort((a, b) => compareSemverDesc(a.tagName, b.tagName));

  const { hasNextPage, totalPages } = parseGitHubPagination(linkHeader, page);

  return {
    ok: true,
    repo,
    page,
    pageSize,
    releases,
    hasNextPage,
    hasPrevPage: page > 1,
    totalPages,
  };
}

const getCachedChangelogPage = createCachedLoader(
  fetchChangelogPageUncached,
  ["laterbox-changelog-page-v1"],
  300,
  ["laterbox-releases"]
);

export async function fetchChangelogPage(
  page = 1,
  pageSize = CHANGELOG_PAGE_SIZE
): Promise<ChangelogPageResult> {
  const repo = getDistributionRepo();
  const safePage = Math.max(1, Math.min(1000, Math.floor(page) || 1));
  const safePageSize = Math.max(1, Math.min(50, Math.floor(pageSize) || CHANGELOG_PAGE_SIZE));

  try {
    return await getCachedChangelogPage(repo, safePage, safePageSize);
  } catch (err) {
    return toFailureResult(repo, err);
  }
}

async function fetchSitemapReleaseEntriesUncached(
  repo: string,
  limit: number
): Promise<SitemapReleaseEntry[]> {
  const { data: rawList } = await fetchGitHubJson<unknown>(
    `https://api.github.com/repos/${repo}/releases?per_page=${limit}&page=1`,
    repo,
    "The release repository could not be found."
  );

  if (!Array.isArray(rawList)) {
    return [];
  }

  const entries: SitemapReleaseEntry[] = [];
  for (const item of rawList as GitHubReleaseRaw[]) {
    const summary = normalizeGitHubReleaseSummary(item);
    if (summary) {
      entries.push({
        tagName: summary.tagName,
        publishedAt: summary.publishedAt,
      });
    }
  }
  return entries.sort((a, b) => compareSemverDesc(a.tagName, b.tagName));
}

const getCachedSitemapEntries = createCachedLoader(
  fetchSitemapReleaseEntriesUncached,
  ["laterbox-sitemap-releases-v1"],
  3600,
  ["laterbox-releases"]
);

export async function fetchSitemapReleaseEntries(
  limit = 50
): Promise<SitemapReleaseEntry[]> {
  const repo = getDistributionRepo();
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 50));

  try {
    return await getCachedSitemapEntries(repo, safeLimit);
  } catch {
    return [];
  }
}

/**
 * Direct APK downloads on the public website are restricted to the latest
 * published stable release. Archived versions retain notes and verification
 * metadata but must not expose APK download buttons.
 */
export function canDownloadReleaseApks(
  releaseTag: string,
  latestTag: string | null | undefined
): boolean {
  if (!releaseTag || !latestTag) return false;
  return releaseTag.trim() === latestTag.trim();
}

/**
 * Builds Next.js metadata for `/releases/[tag]`.
 * Reserves `noindex, nofollow` strictly for confirmed missing releases; transient
 * upstream failures omit `robots` so search engines do not de-index valid URLs
 * during GitHub outages or rate limits.
 */
export function buildReleaseDetailMetadata(
  rawTag: string,
  result: SingleReleaseResult
): Metadata {
  if (!result.ok) {
    if (result.kind === "not_found") {
      return {
        title: "Release Not Found",
        robots: { index: false, follow: false },
      };
    }
    const safeTag = rawTag.trim();
    return {
      title: safeTag ? `Release ${safeTag}` : "Release Unavailable",
    };
  }

  const allowDownload = canDownloadReleaseApks(
    result.release.tagName,
    result.latest?.tagName
  );
  return {
    title: allowDownload
      ? `${result.release.title} — APK Download & Checksums`
      : `${result.release.title} — Release Notes & Checksums`,
    description: allowDownload
      ? `Download ${result.release.title} for Android (${ANDROID_MIN_VERSION_LABEL}), read release notes, and verify SHA-256 checksums.`
      : `View release notes, build metadata, and SHA-256 checksums for archived ${result.release.title} (${ANDROID_MIN_VERSION_LABEL}).`,
  };
}
