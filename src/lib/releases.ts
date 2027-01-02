import type { Metadata } from "next";
import { parseInlineMarkdown, type InlineToken } from "./inline-markdown.ts";
import { ANDROID_MIN_VERSION_LABEL } from "./release-constants.ts";

export { ANDROID_MIN_VERSION_LABEL, SIGNING_CERT_SHA256, SUPPORT_EMAIL } from "./release-constants.ts";

export const CHANGELOG_PAGE_SIZE = 15;

const MAX_RELEASE_NOTES_CHARS = 65_536;
const MAX_SUMMARY_POINT_CHARS = 240;
const MAX_CHECKSUMS_BYTES = 64 * 1024;
const MAX_EXPANDED_ASSETS_BYTES = 512 * 1024;
const MAX_RELEASE_PAGE_BYTES = 1024 * 1024;
const MAX_ATOM_FEED_BYTES = 1024 * 1024;
const MAX_API_CACHE_ENTRIES = 64;
const MAX_API_CACHE_GEN_ENTRIES = 256;
const MAX_STALE_LKG_AGE_MS = 60 * 60 * 1000;
export const SITEMAP_PRIMARY_CACHE_REVALIDATE_SEC = 1800;
const WEB_FALLBACK_CACHE_TTL_MS = 45_000;
const MAX_WEB_FALLBACK_CACHE_ENTRIES = 64;
const WEB_FALLBACK_TIMEOUT_MS = 5000;
const WEB_FALLBACK_USER_AGENT = "Laterbox-Website/1.0";

interface CachedGitHubApiEntry {
  etag: string | null;
  data: unknown;
  linkHeader: string | null;
  cachedAtMs: number;
}

interface CachedTimedEntry<T> {
  value: T;
  expiresAtMs: number;
}

type PrimaryCacheEntry<T> =
  | {
      status: "ok";
      fetchedAtMs: number;
      value: T;
    }
  | {
      status: "not_found";
      fetchedAtMs: number;
      message: string;
      httpNotFound: boolean;
    };

type CacheLoaderWrapper = <Args extends unknown[], Result>(
  fn: (...args: Args) => Promise<Result>,
  keyParts: string[],
  revalidateSeconds: number,
  tags: string[]
) => (...args: Args) => Promise<Result>;

const gitHubApiCache = new Map<string, CachedGitHubApiEntry>();
const gitHubApiCacheGen = new Map<string, number>();
let nextCacheGen = 0;
let globalInvalidationWatermark = 0;
const webFallbackCache = new Map<string, CachedTimedEntry<unknown>>();
const atomFeedCache = new Map<string, CachedTimedEntry<AtomReleaseEntry[]>>();
let cacheLoaderWrapperOverride: CacheLoaderWrapper | null = null;

export function __resetReleaseFallbackCachesForTest(): void {
  gitHubApiCache.clear();
  gitHubApiCacheGen.clear();
  nextCacheGen = 0;
  globalInvalidationWatermark = 0;
  webFallbackCache.clear();
  atomFeedCache.clear();
  cacheLoaderWrapperOverride = null;
}

export function __setCacheLoaderWrapperForTest(
  wrapper: CacheLoaderWrapper | null
): void {
  cacheLoaderWrapperOverride = wrapper;
}

function getTimedCacheEntry<T>(
  map: Map<string, CachedTimedEntry<T>>,
  key: string
): T | undefined {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAtMs) {
    map.delete(key);
    return undefined;
  }
  map.delete(key);
  map.set(key, entry);
  return entry.value;
}

function setTimedCacheEntry<T>(
  map: Map<string, CachedTimedEntry<T>>,
  key: string,
  value: T,
  ttlMs = WEB_FALLBACK_CACHE_TTL_MS
): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, {
    value,
    expiresAtMs: Date.now() + ttlMs,
  });
  while (map.size > MAX_WEB_FALLBACK_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

function getApiCacheKey(repo: string, url: string, authScope: string): string {
  let normalizedUrl = url;
  try {
    normalizedUrl = new URL(url).toString();
  } catch {
    // Keep original string if URL parsing fails
  }
  return `${repo.toLowerCase()}\n${authScope}\n${normalizedUrl}`;
}

function getCachedApiEntry(key: string): CachedGitHubApiEntry | undefined {
  const entry = gitHubApiCache.get(key);
  if (!entry) return undefined;
  // Refresh LRU insertion order
  gitHubApiCache.delete(key);
  gitHubApiCache.set(key, entry);
  return entry;
}

function getFreshStaleLkg(
  entry: CachedGitHubApiEntry | undefined,
  nowMs = Date.now()
): CachedGitHubApiEntry | undefined {
  if (!entry) return undefined;
  if (nowMs - entry.cachedAtMs > MAX_STALE_LKG_AGE_MS) {
    return undefined;
  }
  return entry;
}

function setCachedApiEntry(key: string, entry: CachedGitHubApiEntry): void {
  if (gitHubApiCache.has(key)) {
    gitHubApiCache.delete(key);
  }
  gitHubApiCache.set(key, entry);
  while (gitHubApiCache.size > MAX_API_CACHE_ENTRIES) {
    const oldestKey = gitHubApiCache.keys().next().value;
    if (oldestKey === undefined) break;
    gitHubApiCache.delete(oldestKey);
  }
}

function captureApiCacheGen(key: string): { startKeyGen: number; startSeq: number } {
  return {
    startKeyGen: gitHubApiCacheGen.get(key) ?? 0,
    startSeq: nextCacheGen,
  };
}

function canCommitCachedApiEntry(
  key: string,
  startKeyGen: number,
  startSeq: number
): boolean {
  const currentKeyGen = gitHubApiCacheGen.get(key) ?? 0;
  if (currentKeyGen !== startKeyGen) {
    return false;
  }
  if (startSeq < globalInvalidationWatermark) {
    return false;
  }
  return true;
}

function evictCachedApiEntry(key: string): void {
  gitHubApiCache.delete(key);
  const bumpedGen = ++nextCacheGen;
  if (gitHubApiCacheGen.has(key)) {
    gitHubApiCacheGen.delete(key);
  }
  gitHubApiCacheGen.set(key, bumpedGen);
  while (gitHubApiCacheGen.size > MAX_API_CACHE_GEN_ENTRIES) {
    const oldest = gitHubApiCacheGen.entries().next().value;
    if (!oldest) break;
    const [oldestKey, oldestGen] = oldest;
    gitHubApiCacheGen.delete(oldestKey);
    if (oldestGen > globalInvalidationWatermark) {
      globalInvalidationWatermark = oldestGen;
    }
  }
}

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
      latestStatus?: "ok" | "unavailable";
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

export function stripInlineMarkdown(text: string): string {
  const parts: string[] = [];
  let pendingSpace = false;
  const stack: Array<{ tokens: InlineToken[]; index: number }> = [
    { tokens: parseInlineMarkdown(text), index: 0 },
  ];

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.tokens.length) {
      stack.pop();
      continue;
    }
    const token = frame.tokens[frame.index++];
    if ("children" in token) {
      stack.push({ tokens: token.children, index: 0 });
    } else if (token.kind === "code") {
      if (pendingSpace && parts.length > 0) parts.push(" ");
      parts.push(token.value);
      pendingSpace = false;
    } else {
      const content = token.value.trim().replace(/\s+/g, " ");
      if (content) {
        if ((pendingSpace || /^\s/.test(token.value)) && parts.length > 0) parts.push(" ");
        parts.push(content);
        pendingSpace = /\s$/.test(token.value);
      } else if (token.value) {
        pendingSpace = true;
      }
    }
  }

  return parts.join("");
}

export function extractSummaryPoints(markdown: string, maxPoints = 4): string[] {
  const points: string[] = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const clean = stripInlineMarkdown(trimmed.slice(2).trim());
      if (clean) {
        points.push(capSummaryPoint(clean));
      }
    } else if (!trimmed.startsWith("#") && points.length === 0) {
      const clean = stripInlineMarkdown(trimmed);
      if (clean) {
        points.push(capSummaryPoint(clean));
      }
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

interface NormalizeReleaseOptions {
  allowUnknownSize?: boolean;
}

function classifyApkAsset(
  asset: GitHubAssetRaw,
  extraHashes: Record<string, string>,
  options?: NormalizeReleaseOptions
): ReleaseApkAsset | null {
  const name = (asset.name || "").trim();
  const downloadUrl = (asset.browser_download_url || "").trim();
  const rawSize = Number(asset.size || 0);
  const hasKnownSize = Number.isFinite(rawSize) && rawSize > 0;
  const allowUnknownSize = Boolean(options?.allowUnknownSize);
  if (
    !name ||
    !downloadUrl ||
    !isAllowedGitHubAssetUrl(downloadUrl) ||
    !name.toLowerCase().endsWith(".apk") ||
    (!hasKnownSize && !allowUnknownSize)
  ) {
    return null;
  }
  const size = hasKnownSize ? rawSize : 0;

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
    sizeFormatted: hasKnownSize ? formatBytes(size) : "Unknown size",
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
  extraHashes: Record<string, string> = {},
  options?: NormalizeReleaseOptions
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
    .map((asset) => classifyApkAsset(asset, extraHashes, options))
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
  extraHashes: Record<string, string> = {},
  options?: NormalizeReleaseOptions
): LaterboxRelease | null {
  const core = extractNormalizedCore(raw, extraHashes, options);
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

async function hashCredentialScope(token: string): Promise<string> {
  if (!token) return "anon";
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(token).digest("hex").slice(0, 12);
}

async function buildGitHubHeaders(): Promise<{
  headers: Record<string, string>;
  authScope: string;
}> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": WEB_FALLBACK_USER_AGENT,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = (
    process.env.GITHUB_RELEASE_READ_TOKEN ||
    process.env.GITHUB_TOKEN ||
    ""
  ).trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const authScope = await hashCredentialScope(token);
  return { headers, authScope };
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

function isFallbackEligibleFailure(err: unknown): err is ReleaseFetchFailure {
  return (
    err instanceof ReleaseFetchFailure &&
    (err.kind === "rate_limited" || err.kind === "network")
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isGitHubAssetObject(data: unknown): data is GitHubAssetRaw {
  if (!isPlainObject(data)) return false;
  if (data.name !== undefined && typeof data.name !== "string") return false;
  if (
    data.browser_download_url !== undefined &&
    typeof data.browser_download_url !== "string"
  ) {
    return false;
  }
  if (
    data.size !== undefined &&
    (typeof data.size !== "number" || !Number.isFinite(data.size))
  ) {
    return false;
  }
  if (
    data.digest !== undefined &&
    data.digest !== null &&
    typeof data.digest !== "string"
  ) {
    return false;
  }
  return true;
}

function isOptionalNullableString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === "boolean";
}

function isGitHubReleaseObject(data: unknown): data is GitHubReleaseRaw {
  if (!isPlainObject(data)) return false;
  if (typeof data.tag_name !== "string" || !data.tag_name.trim()) return false;
  if (
    !isOptionalNullableString(data.name) ||
    !isOptionalNullableString(data.body) ||
    !isOptionalNullableString(data.html_url) ||
    !isOptionalNullableString(data.published_at) ||
    !isOptionalNullableString(data.created_at)
  ) {
    return false;
  }
  if (!isOptionalBoolean(data.draft) || !isOptionalBoolean(data.prerelease)) {
    return false;
  }
  if (data.assets !== undefined) {
    if (!Array.isArray(data.assets)) return false;
    if (!data.assets.every(isGitHubAssetObject)) return false;
  }
  return true;
}

function isGitHubReleaseList(data: unknown): data is GitHubReleaseRaw[] {
  return Array.isArray(data) && data.every(isGitHubReleaseObject);
}

function invalidateTagEntriesOnNotFound(
  repo: string,
  tag: string,
  authScope: string
): void {
  const repoLower = repo.toLowerCase();
  webFallbackCache.delete(`release:${repoLower}:${tag}`);

  const latestWebKey = `latest:${repoLower}`;
  const latestWebEntry = webFallbackCache.get(latestWebKey)?.value as
    | LaterboxRelease
    | undefined;
  if (latestWebEntry?.tagName?.trim() === tag) {
    webFallbackCache.delete(latestWebKey);
  }

  const changelogPrefix = `changelog:${repoLower}:p1:`;
  const sitemapPrefix = `sitemap:${repoLower}:`;
  const webKeysToDelete: string[] = [];
  for (const [key, entry] of webFallbackCache.entries()) {
    if (key.startsWith(changelogPrefix)) {
      const val = entry.value as
        | { releases?: Array<{ tagName?: string }> }
        | undefined;
      if (
        Array.isArray(val?.releases) &&
        val.releases.some((item) => item?.tagName?.trim() === tag)
      ) {
        webKeysToDelete.push(key);
      }
      continue;
    }
    if (key.startsWith(sitemapPrefix)) {
      const val = entry.value as SitemapReleaseEntry[] | undefined;
      if (
        Array.isArray(val) &&
        val.some((item) => item?.tagName?.trim() === tag)
      ) {
        webKeysToDelete.push(key);
      }
    }
  }
  for (const key of webKeysToDelete) {
    webFallbackCache.delete(key);
  }

  const cachedAtom = atomFeedCache.get(repoLower)?.value;
  if (
    Array.isArray(cachedAtom) &&
    cachedAtom.some((entry) => entry?.tagName?.trim() === tag)
  ) {
    atomFeedCache.delete(repoLower);
  }

  const prefix = `${repoLower}\n${authScope}\n`;
  const latestPath = `/repos/${repoLower}/releases/latest`;
  const listPath = `/repos/${repoLower}/releases`;
  const keysToEvict: string[] = [];

  for (const [key, entry] of gitHubApiCache.entries()) {
    if (!key.startsWith(prefix)) continue;
    const urlPart = key.slice(prefix.length);
    let parsed: URL;
    try {
      parsed = new URL(urlPart);
    } catch {
      continue;
    }
    const pathnameLower = parsed.pathname.toLowerCase();
    if (pathnameLower === latestPath) {
      if (
        isGitHubReleaseObject(entry.data) &&
        entry.data.tag_name?.trim() === tag
      ) {
        keysToEvict.push(key);
      }
      continue;
    }
    if (pathnameLower === listPath && parsed.searchParams.has("per_page")) {
      if (
        Array.isArray(entry.data) &&
        entry.data.some(
          (item) =>
            isGitHubReleaseObject(item) && item.tag_name?.trim() === tag
        )
      ) {
        keysToEvict.push(key);
      }
    }
  }

  for (const key of keysToEvict) {
    evictCachedApiEntry(key);
  }
}

async function readStaleGitHubJson<T>(
  url: string,
  repo: string
): Promise<{ data: T; linkHeader: string | null } | undefined> {
  const { authScope } = await buildGitHubHeaders();
  const cacheKey = getApiCacheKey(repo, url, authScope);
  const entry = getFreshStaleLkg(getCachedApiEntry(cacheKey));
  if (!entry) return undefined;
  return {
    data: entry.data as T,
    linkHeader: entry.linkHeader,
  };
}

interface FetchGitHubJsonOptions<T> {
  validate?: (data: T) => boolean;
  onNotFound?: (authScope: string) => void;
}

async function fetchGitHubJson<T>(
  url: string,
  repo: string,
  notFoundMessage: string,
  options?: FetchGitHubJsonOptions<T>
): Promise<{ data: T; linkHeader: string | null }> {
  const { headers, authScope } = await buildGitHubHeaders();
  const cacheKey = getApiCacheKey(repo, url, authScope);
  const { startKeyGen, startSeq } = captureApiCacheGen(cacheKey);
  const cached = getCachedApiEntry(cacheKey);
  if (cached?.etag) {
    headers["If-None-Match"] = cached.etag;
  }

  let resp: Response;
  try {
    resp = await fetch(url, {
      headers,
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

  if (resp.status === 304) {
    await resp.body?.cancel().catch(() => {});
    if (cached) {
      const refreshed: CachedGitHubApiEntry = {
        etag: resp.headers.get("etag")?.trim() || cached.etag,
        data: cached.data,
        linkHeader: resp.headers.get("link") ?? cached.linkHeader,
        cachedAtMs: Date.now(),
      };
      if (canCommitCachedApiEntry(cacheKey, startKeyGen, startSeq)) {
        setCachedApiEntry(cacheKey, refreshed);
      }
      return {
        data: refreshed.data as T,
        linkHeader: refreshed.linkHeader,
      };
    }
    throw new ReleaseFetchFailure(
      repo,
      "invalid",
      "Release feed returned an unexpected format."
    );
  }

  const isRateLimited =
    resp.status === 429 ||
    (resp.status === 403 && resp.headers.get("x-ratelimit-remaining") === "0");

  if (isRateLimited) {
    await resp.body?.cancel().catch(() => {});
    throw new ReleaseFetchFailure(
      repo,
      "rate_limited",
      "Release details are temporarily busy. Please refresh in a moment."
    );
  }

  if (resp.status === 404) {
    await resp.body?.cancel().catch(() => {});
    evictCachedApiEntry(cacheKey);
    options?.onNotFound?.(authScope);
    throw new ReleaseFetchFailure(repo, "not_found", notFoundMessage, true);
  }

  if (!resp.ok) {
    await resp.body?.cancel().catch(() => {});
    throw new ReleaseFetchFailure(
      repo,
      "network",
      `Unable to load release information right now (HTTP ${resp.status}).`
    );
  }

  let rawText: string;
  try {
    rawText = await resp.text();
  } catch {
    throw new ReleaseFetchFailure(
      repo,
      "network",
      "Could not connect to retrieve the latest release details. Please check your connection and try again."
    );
  }

  let data: T;
  try {
    data = JSON.parse(rawText) as T;
  } catch {
    throw new ReleaseFetchFailure(
      repo,
      "invalid",
      "Release feed returned an unexpected format."
    );
  }

  if (options?.validate && !options.validate(data)) {
    throw new ReleaseFetchFailure(
      repo,
      "invalid",
      "Release feed returned an unexpected format."
    );
  }

  const linkHeader = resp.headers.get("link");
  if (canCommitCachedApiEntry(cacheKey, startKeyGen, startSeq)) {
    setCachedApiEntry(cacheKey, {
      etag: resp.headers.get("etag")?.trim() || null,
      data,
      linkHeader,
      cachedAtMs: Date.now(),
    });
  }
  return { data, linkHeader };
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(input: string): string {
  return input.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g,
    (match, entity: string) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const code = Number.parseInt(entity.slice(2), 16);
        if (Number.isFinite(code) && code >= 0 && code <= 0x10ffff) {
          try {
            return String.fromCodePoint(code);
          } catch {
            return match;
          }
        }
        return match;
      }
      if (entity.startsWith("#")) {
        const code = Number.parseInt(entity.slice(1), 10);
        if (Number.isFinite(code) && code >= 0 && code <= 0x10ffff) {
          try {
            return String.fromCodePoint(code);
          } catch {
            return match;
          }
        }
        return match;
      }
      return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    }
  );
}

export function isValidReleaseTag(tag: string): boolean {
  const trimmed = tag.trim();
  return Boolean(trimmed) && trimmed.length <= 128 && !/[\\/\s]|\.\./.test(trimmed);
}

export function buildReleaseDetailPath(tagName: string): string | null {
  return isValidReleaseTag(tagName) ? `/releases/${encodeURIComponent(tagName.trim())}` : null;
}

function isLikelyPrereleaseOrDebugTag(tagName: string): boolean {
  const lower = tagName.trim().toLowerCase();
  if (!lower) return true;
  return /(?:^|[-_.])(alpha|beta|rc|pre|prerelease|preview|nightly|canary|snapshot|dev|debug)(?:$|[-_.\d])/i.test(
    lower
  );
}

function parseHumanByteSize(text: string): number {
  const match = text.trim().match(/^(\d+(?:\.\d+)?)\s*(B|KB|KiB|MB|MiB|GB|GiB)$/i);
  if (!match) return 0;
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const unit = match[2].toLowerCase();
  if (unit === "b") return Math.round(value);
  if (unit === "kb" || unit === "kib") return Math.round(value * 1024);
  if (unit === "mb" || unit === "mib") return Math.round(value * 1024 * 1024);
  if (unit === "gb" || unit === "gib") return Math.round(value * 1024 * 1024 * 1024);
  return 0;
}

function extractTagFromReleasePageUrl(
  rawHref: string,
  repo: string,
  baseUrl: string
): { tagName: string; releaseUrl: string } | null {
  let resolved: URL;
  try {
    resolved = new URL(rawHref, baseUrl);
  } catch {
    return null;
  }

  if (
    resolved.protocol !== "https:" ||
    resolved.hostname.toLowerCase() !== "github.com" ||
    (resolved.port !== "" && resolved.port !== "443") ||
    resolved.username ||
    resolved.password
  ) {
    return null;
  }

  if (!resolved.pathname.startsWith("/")) {
    return null;
  }
  const parts = resolved.pathname.slice(1).split("/");
  if (parts.length !== 5) {
    return null;
  }
  const [owner, name, releasesSeg, tagSeg, rawTagPart] = parts;
  const [expectedOwner, expectedName] = repo.split("/");
  if (
    !expectedOwner ||
    !expectedName ||
    owner.toLowerCase() !== expectedOwner.toLowerCase() ||
    name.toLowerCase() !== expectedName.toLowerCase() ||
    releasesSeg !== "releases" ||
    tagSeg !== "tag" ||
    !rawTagPart ||
    rawTagPart.includes("\\")
  ) {
    return null;
  }

  let tagName: string;
  try {
    tagName = decodeURIComponent(rawTagPart).trim();
  } catch {
    return null;
  }

  if (!isValidReleaseTag(tagName)) {
    return null;
  }

  return {
    tagName,
    releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(tagName)}`,
  };
}

function matchRepoReleaseDownloadFilename(
  pathname: string,
  repo: string,
  tagName: string
): string | null {
  if (!pathname.startsWith("/")) return null;
  const parts = pathname.slice(1).split("/");
  if (parts.length !== 6) return null;
  const [owner, name, releasesSeg, downloadSeg, rawTag, rawFilename] = parts;
  const [expectedOwner, expectedName] = repo.split("/");
  if (
    !expectedOwner ||
    !expectedName ||
    owner.toLowerCase() !== expectedOwner.toLowerCase() ||
    name.toLowerCase() !== expectedName.toLowerCase() ||
    releasesSeg !== "releases" ||
    downloadSeg !== "download"
  ) {
    return null;
  }

  let decodedTag: string;
  let decodedFilename: string;
  try {
    decodedTag = decodeURIComponent(rawTag);
    decodedFilename = decodeURIComponent(rawFilename).trim();
  } catch {
    return null;
  }

  // Preserve strictly case-sensitive exact tag matching.
  if (decodedTag !== tagName || !decodedFilename || decodedFilename.includes("\\")) {
    return null;
  }
  return decodedFilename;
}

function parseExpandedAssetsHtml(
  html: string,
  repo: string,
  tagName: string
): GitHubAssetRaw[] {
  const assets: GitHubAssetRaw[] = [];
  const seenUrls = new Set<string>();

  // Split strictly on <li> boundaries and truncate each slice at </li> so
  // digests and sizes can never bleed across asset rows.
  const segments = html.split(/<li\b[^>]*>/i).slice(1);
  for (const rawSegment of segments) {
    const closeIdx = rawSegment.search(/<\/li>/i);
    const row = closeIdx >= 0 ? rawSegment.slice(0, closeIdx) : rawSegment;

    const hrefMatch = row.match(/<a\b[^>]*\bhref=["']([^"']+)["']/i);
    if (!hrefMatch) continue;

    const rawHref = decodeEntities(hrefMatch[1]).trim();
    let resolved: URL;
    try {
      resolved = new URL(rawHref, "https://github.com");
    } catch {
      continue;
    }

    const absoluteUrl = resolved.toString();
    if (
      !isAllowedGitHubAssetUrl(absoluteUrl) ||
      resolved.hostname.toLowerCase() !== "github.com"
    ) {
      continue;
    }

    const filename = matchRepoReleaseDownloadFilename(
      resolved.pathname,
      repo,
      tagName
    );
    if (!filename || seenUrls.has(absoluteUrl)) continue;
    seenUrls.add(absoluteUrl);

    const digestMatch = row.match(/\bsha256:([a-fA-F0-9]{64})\b/i);
    const digest = digestMatch ? `sha256:${digestMatch[1].toLowerCase()}` : null;

    let size = 0;
    const spanMatches = row.matchAll(/<span\b[^>]*>\s*([^<]+?)\s*<\/span>/gi);
    for (const sm of spanMatches) {
      const parsedSize = parseHumanByteSize(decodeEntities(sm[1]));
      if (parsedSize > 0) {
        size = parsedSize;
        break;
      }
    }

    assets.push({
      name: filename,
      size,
      digest,
      browser_download_url: absoluteUrl,
    });
  }

  return assets;
}

function atomHtmlToMarkdown(rawHtml: string): string {
  const cleaned = rawHtml
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n")
    .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n")
    .replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n")
    .replace(/<h[4-6]\b[^>]*>([\s\S]*?)<\/h[4-6]>/gi, "\n### $1\n")
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1")
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**")
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*")
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|ul|ol|blockquote|pre)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");

  return decodeEntities(cleaned)
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+$/g, "").replace(/^- [ \t]+/, "- "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface AtomReleaseEntry {
  tagName: string;
  title: string;
  publishedAt: string;
  releaseUrl: string;
  bodyMarkdown: string;
}

function extractBalancedDivInnerHtml(
  html: string,
  startAfterOpenTagIndex: number
): string {
  const tagRe = /<\/?div\b[^>]*>/gi;
  tagRe.lastIndex = startAfterOpenTagIndex;
  let depth = 1;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(html)) !== null) {
    const token = match[0];
    if (/^<\/div/i.test(token)) {
      depth -= 1;
      if (depth === 0) {
        return html.slice(startAfterOpenTagIndex, match.index);
      }
    } else if (!/\/>\s*$/.test(token)) {
      depth += 1;
    }
  }
  return html.slice(startAfterOpenTagIndex);
}

interface ParsedReleaseTagPage {
  isPrerelease: boolean;
  isDraft: boolean;
  title: string | null;
  publishedAt: string | null;
  bodyMarkdown: string | null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseReleaseTagPageHtml(
  html: string,
  repo: string,
  tagName: string
): ParsedReleaseTagPage | null {
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const scopeHtml = mainMatch ? mainMatch[1] : html;

  let bodyMarkdown: string | null = null;
  let headerHtml = scopeHtml;
  const mdOpenMatch = scopeHtml.match(
    /<div\b[^>]*\bclass=["'][^"']*\bmarkdown-body\b[^"']*["'][^>]*>/i
  );
  if (mdOpenMatch && mdOpenMatch.index !== undefined) {
    const innerStart = mdOpenMatch.index + mdOpenMatch[0].length;
    const innerHtml = extractBalancedDivInnerHtml(scopeHtml, innerStart);
    const mdEnd = innerStart + innerHtml.length;
    const afterCloseMatch = scopeHtml.slice(mdEnd).match(/^\s*<\/div>/i);
    const removeEnd = mdEnd + (afterCloseMatch ? afterCloseMatch[0].length : 0);
    headerHtml = scopeHtml.slice(0, mdOpenMatch.index) + scopeHtml.slice(removeEnd);
    const converted = atomHtmlToMarkdown(innerHtml);
    if (converted) {
      bodyMarkdown = converted;
    }
  }

  // Only inspect release header markup (excluding markdown-body prose) so
  // mentions of "pre-release" or "draft" inside release notes cannot reject a
  // stable release.
  const isPrerelease =
    /<span\b[^>]*\bclass=["'][^"']*\bLabel\b[^"']*["'][^>]*>\s*Pre-release\s*<\/span>/i.test(
      headerHtml
    ) ||
    /<span\b[^>]*\btitle=["']Label:\s*Pre-release["'][^>]*>/i.test(headerHtml);

  const isDraft =
    /<span\b[^>]*\bclass=["'][^"']*\bLabel\b[^"']*["'][^>]*>\s*Draft\s*<\/span>/i.test(
      headerHtml
    ) ||
    /<span\b[^>]*\btitle=["']Label:\s*Draft["'][^>]*>/i.test(headerHtml);

  let title: string | null = null;
  const h1Match =
    headerHtml.match(
      /<h1\b[^>]*\bdata-view-component=["']true["'][^>]*>([\s\S]*?)<\/h1>/i
    ) || headerHtml.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match) {
    const cleaned = decodeEntities(h1Match[1].replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
    if (cleaned) title = cleaned;
  }
  const ogMatch = html.match(
    /<meta\b[^>]*\bproperty=["']og:title["'][^>]*\bcontent=["']([^"']+)["']/i
  );
  const ogTitle = ogMatch ? decodeEntities(ogMatch[1]).trim() : "";
  const releaseTitle = ogTitle.match(
    new RegExp(`^Release\\s+(.+?)\\s*·\\s*${escapeRegExp(repo)}$`, "i")
  )?.[1];

  let publishedAt: string | null = null;
  const timeMatch = headerHtml.match(
    /<relative-time\b[^>]*\bdatetime=["']([^"']+)["']/i
  );
  if (timeMatch) {
    const candidate = decodeEntities(timeMatch[1]).trim();
    if (candidate && !Number.isNaN(Date.parse(candidate))) {
      publishedAt = candidate;
    }
  }

  const tagHeading = title && new RegExp(
    `(?:^|\\W)${escapeRegExp(tagName)}(?:$|\\W)`, "i"
  ).test(title);
  if (!isPrerelease && !isDraft &&
      !(mainMatch && (tagHeading || releaseTitle || publishedAt || bodyMarkdown))) {
    return null;
  }

  return {
    isPrerelease,
    isDraft,
    title: title || releaseTitle || null,
    publishedAt,
    bodyMarkdown,
  };
}

function parseReleasesAtomXml(xml: string, repo: string): AtomReleaseEntry[] | null {
  const trimmed = xml.replace(/^\uFEFF/, "").trimStart();
  if (
    !/^(?:<\?xml\b[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<feed\b/i.test(trimmed) ||
    !/<\/feed>\s*$/i.test(trimmed.trimEnd())
  ) {
    return null;
  }

  const entries: AtomReleaseEntry[] = [];
  const seenTags = new Set<string>();
  const feedUrl = `https://github.com/${repo}/releases.atom`;

  const blocks = trimmed.split(/<entry\b[^>]*>/i).slice(1);
  for (const rawBlock of blocks) {
    const closeIdx = rawBlock.search(/<\/entry>/i);
    const block = closeIdx >= 0 ? rawBlock.slice(0, closeIdx) : rawBlock;

    let releaseInfo: { tagName: string; releaseUrl: string } | null = null;
    const linkMatches = block.matchAll(/<link\b([^>]*)\/?>/gi);
    for (const lm of linkMatches) {
      const attrs = lm[1];
      const relMatch = attrs.match(/\brel=["']([^"']+)["']/i);
      const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
      if (!hrefMatch) continue;
      if (relMatch && relMatch[1].toLowerCase() !== "alternate") continue;
      const decodedHref = decodeEntities(hrefMatch[1]).trim();
      const parsed = extractTagFromReleasePageUrl(decodedHref, repo, feedUrl);
      if (parsed) {
        releaseInfo = parsed;
        break;
      }
    }

    if (!releaseInfo || seenTags.has(releaseInfo.tagName)) continue;
    seenTags.add(releaseInfo.tagName);

    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch
      ? decodeEntities(titleMatch[1]).trim()
      : `Laterbox ${releaseInfo.tagName}`;

    const updatedMatch = block.match(/<updated\b[^>]*>([\s\S]*?)<\/updated>/i);
    const rawPublishedAt = updatedMatch ? decodeEntities(updatedMatch[1]).trim() : "";
    const publishedAt =
      rawPublishedAt && !Number.isNaN(Date.parse(rawPublishedAt)) ? rawPublishedAt : "";

    let bodyMarkdown = "";
    const contentMatch = block.match(/<content\b([^>]*)>([\s\S]*?)<\/content>/i);
    if (contentMatch) {
      const attrs = contentMatch[1];
      const decodedXmlContent = decodeEntities(contentMatch[2]);
      const isHtml = /\btype=["']html["']/i.test(attrs);
      bodyMarkdown = isHtml
        ? atomHtmlToMarkdown(decodedXmlContent)
        : decodedXmlContent.trim();
    }

    entries.push({
      tagName: releaseInfo.tagName,
      title: title || `Laterbox ${releaseInfo.tagName}`,
      publishedAt,
      releaseUrl: releaseInfo.releaseUrl,
      bodyMarkdown,
    });
  }

  if (blocks.length > 0 && entries.length === 0) {
    return null;
  }

  return entries;
}

function atomEntryToSummary(entry: AtomReleaseEntry): LaterboxReleaseSummary {
  const version = cleanVersion(entry.tagName);
  const notesMarkdown = sanitizeReleaseNotes(entry.bodyMarkdown, version);
  return {
    tagName: entry.tagName,
    version,
    title: entry.title || `Laterbox ${entry.tagName}`,
    publishedAt: entry.publishedAt,
    publishedDateFormatted: formatPublishedDate(entry.publishedAt),
    summaryPoints: extractSummaryPoints(notesMarkdown, 4),
    releaseUrl: entry.releaseUrl,
  };
}

async function resolveLatestTagViaWeb(repo: string): Promise<string | null> {
  const latestUrl = `https://github.com/${repo}/releases/latest`;
  let resp: Response;
  try {
    resp = await fetch(latestUrl, {
      cache: "no-store",
      redirect: "manual",
      headers: {
        "User-Agent": WEB_FALLBACK_USER_AGENT,
        Accept: "text/html",
      },
      signal: AbortSignal.timeout(WEB_FALLBACK_TIMEOUT_MS),
    });
  } catch {
    return null;
  }

  const location = resp.headers.get("location")?.trim();
  await resp.body?.cancel().catch(() => {});

  if (resp.status < 300 || resp.status >= 400 || !location) {
    return null;
  }

  const parsed = extractTagFromReleasePageUrl(location, repo, latestUrl);
  return parsed ? parsed.tagName : null;
}

type ExpandedAssetsResult =
  | { status: "ok"; assets: GitHubAssetRaw[] }
  | { status: "not_found" }
  | { status: "error" };

async function fetchExpandedAssetsViaWeb(
  repo: string,
  tagName: string
): Promise<ExpandedAssetsResult> {
  const url = `https://github.com/${repo}/releases/expanded_assets/${encodeURIComponent(tagName)}`;
  let resp: Response;
  try {
    resp = await fetch(url, {
      cache: "no-store",
      redirect: "manual",
      headers: {
        "User-Agent": WEB_FALLBACK_USER_AGENT,
        Accept: "text/html",
      },
      signal: AbortSignal.timeout(WEB_FALLBACK_TIMEOUT_MS),
    });
  } catch {
    return { status: "error" };
  }

  if (resp.status === 404) {
    await resp.body?.cancel().catch(() => {});
    return { status: "not_found" };
  }

  if (!resp.ok) {
    await resp.body?.cancel().catch(() => {});
    return { status: "error" };
  }

  try {
    const html = await readResponseTextCapped(resp, MAX_EXPANDED_ASSETS_BYTES);
    if (!html) return { status: "error" };
    return { status: "ok", assets: parseExpandedAssetsHtml(html, repo, tagName) };
  } catch {
    return { status: "error" };
  }
}

type ReleaseTagPageResult =
  | ({ status: "ok" } & ParsedReleaseTagPage)
  | { status: "not_found" }
  | { status: "error" };

async function fetchReleaseTagPageViaWeb(
  repo: string,
  tagName: string
): Promise<ReleaseTagPageResult> {
  const url = `https://github.com/${repo}/releases/tag/${encodeURIComponent(tagName)}`;
  let resp: Response;
  try {
    resp = await fetch(url, {
      cache: "no-store",
      redirect: "manual",
      headers: {
        "User-Agent": WEB_FALLBACK_USER_AGENT,
        Accept: "text/html",
      },
      signal: AbortSignal.timeout(WEB_FALLBACK_TIMEOUT_MS),
    });
  } catch {
    return { status: "error" };
  }

  if (resp.status === 404) {
    await resp.body?.cancel().catch(() => {});
    return { status: "not_found" };
  }

  if (resp.status < 200 || resp.status >= 300) {
    await resp.body?.cancel().catch(() => {});
    return { status: "error" };
  }

  try {
    const html = await readResponseTextCapped(resp, MAX_RELEASE_PAGE_BYTES);
    if (!html) return { status: "error" };
    const parsed = parseReleaseTagPageHtml(html, repo, tagName);
    return parsed ? { status: "ok", ...parsed } : { status: "error" };
  } catch {
    return { status: "error" };
  }
}

async function fetchReleasesAtomEntries(
  repo: string
): Promise<AtomReleaseEntry[] | null> {
  const cacheKey = repo.toLowerCase();
  const cached = getTimedCacheEntry(atomFeedCache, cacheKey);
  if (cached) {
    return cached;
  }

  const url = `https://github.com/${repo}/releases.atom`;
  let resp: Response;
  try {
    resp = await fetch(url, {
      cache: "no-store",
      redirect: "manual",
      headers: {
        "User-Agent": WEB_FALLBACK_USER_AGENT,
        Accept: "application/atom+xml,application/xml,text/xml",
      },
      signal: AbortSignal.timeout(WEB_FALLBACK_TIMEOUT_MS),
    });
  } catch {
    return null;
  }

  if (!resp.ok) {
    await resp.body?.cancel().catch(() => {});
    return null;
  }

  try {
    const xml = await readResponseTextCapped(resp, MAX_ATOM_FEED_BYTES);
    if (!xml) return null;
    const parsed = parseReleasesAtomXml(xml, repo);
    if (!parsed) return null;
    setTimedCacheEntry(atomFeedCache, cacheKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

type WebFallbackReleaseResult =
  | { status: "ok"; release: LaterboxRelease }
  | { status: "excluded" }
  | { status: "error" };

async function buildWebFallbackRelease(
  repo: string,
  tagName: string,
  assets: GitHubAssetRaw[],
  options: { requireStableEligibility: boolean }
): Promise<WebFallbackReleaseResult> {
  let title: string | null = null;
  let publishedAt: string | null = null;
  let bodyMarkdown: string | null = null;
  let releaseUrl = `https://github.com/${repo}/releases/tag/${encodeURIComponent(tagName)}`;

  if (options.requireStableEligibility) {
    const tagPage = await fetchReleaseTagPageViaWeb(repo, tagName);
    if (tagPage.status !== "ok") {
      return { status: "error" };
    }
    if (tagPage.isPrerelease || tagPage.isDraft) {
      return { status: "excluded" };
    }
    title = tagPage.title;
    publishedAt = tagPage.publishedAt;
    bodyMarkdown = tagPage.bodyMarkdown;

    if (!title || !publishedAt || !bodyMarkdown) {
      const atomEntries = await fetchReleasesAtomEntries(repo);
      const atomEntry = atomEntries?.find((entry) => entry.tagName === tagName) ?? null;
      if (atomEntry) {
        title = title || atomEntry.title || null;
        publishedAt = publishedAt || atomEntry.publishedAt || null;
        bodyMarkdown = bodyMarkdown || atomEntry.bodyMarkdown || null;
        releaseUrl = atomEntry.releaseUrl || releaseUrl;
      }
    }
  } else {
    const atomEntries = await fetchReleasesAtomEntries(repo);
    const atomEntry = atomEntries?.find((entry) => entry.tagName === tagName) ?? null;
    if (atomEntry) {
      title = atomEntry.title || null;
      publishedAt = atomEntry.publishedAt || null;
      bodyMarkdown = atomEntry.bodyMarkdown || null;
      releaseUrl = atomEntry.releaseUrl || releaseUrl;
    }

    if (!atomEntry || !publishedAt || !bodyMarkdown) {
      const tagPage = await fetchReleaseTagPageViaWeb(repo, tagName);
      if (tagPage.status === "ok" && !tagPage.isPrerelease && !tagPage.isDraft) {
        title = title || tagPage.title;
        publishedAt = publishedAt || tagPage.publishedAt;
        bodyMarkdown = bodyMarkdown || tagPage.bodyMarkdown;
      }
    }
  }

  const raw: GitHubReleaseRaw = {
    tag_name: tagName,
    name: title || `Laterbox ${tagName}`,
    published_at: publishedAt || "",
    html_url: releaseUrl,
    body: bodyMarkdown || "",
    assets,
  };

  const normalizeOptions: NormalizeReleaseOptions = { allowUnknownSize: true };
  const normalized = normalizeGitHubRelease(raw, {}, normalizeOptions);
  if (!normalized) {
    return { status: "error" };
  }

  const enriched = await enrichReleaseIfMissingHashes(raw, normalized, normalizeOptions);
  return { status: "ok", release: enriched };
}

async function fetchLatestReleaseViaWeb(repo: string): Promise<LaterboxRelease | null> {
  const tagName = await resolveLatestTagViaWeb(repo);
  if (!tagName) return null;

  const expanded = await fetchExpandedAssetsViaWeb(repo, tagName);
  if (expanded.status !== "ok" || expanded.assets.length === 0) {
    return null;
  }

  const built = await buildWebFallbackRelease(repo, tagName, expanded.assets, {
    requireStableEligibility: false,
  });
  return built.status === "ok" ? built.release : null;
}

async function enrichReleaseIfMissingHashes(
  raw: GitHubReleaseRaw,
  release: LaterboxRelease,
  options?: NormalizeReleaseOptions
): Promise<LaterboxRelease> {
  if (!release.apks.some((a) => !a.sha256) || !raw.assets) {
    return release;
  }
  const extra = await fetchChecksumsFallback(raw.assets);
  return normalizeGitHubRelease(raw, extra, options) ?? release;
}

function createCachedLoader<Args extends unknown[], Result>(
  fn: (...args: Args) => Promise<Result>,
  keyParts: string[],
  revalidateSeconds: number,
  tags: string[]
): (...args: Args) => Promise<Result> {
  let cachedFn: ((...args: Args) => Promise<Result>) | null | undefined;
  let lastOverride: CacheLoaderWrapper | null = null;
  let overrideCachedFn: ((...args: Args) => Promise<Result>) | null = null;

  return async (...args: Args): Promise<Result> => {
    if (cacheLoaderWrapperOverride) {
      if (cacheLoaderWrapperOverride !== lastOverride || !overrideCachedFn) {
        lastOverride = cacheLoaderWrapperOverride;
        overrideCachedFn = cacheLoaderWrapperOverride(
          fn,
          keyParts,
          revalidateSeconds,
          tags
        );
      }
      return overrideCachedFn(...args);
    }
    lastOverride = null;
    overrideCachedFn = null;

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

async function pickLatestFromReleaseList(
  rawList: GitHubReleaseRaw[]
): Promise<LaterboxRelease | null> {
  const candidates: Array<{ raw: GitHubReleaseRaw; release: LaterboxRelease }> = [];
  for (const item of rawList) {
    const rel = normalizeGitHubRelease(item);
    if (rel) candidates.push({ raw: item, release: rel });
  }
  candidates.sort((a, b) => compareSemverDesc(a.release.tagName, b.release.tagName));
  if (candidates.length === 0) {
    return null;
  }
  const winner = candidates[0];
  return enrichReleaseIfMissingHashes(winner.raw, winner.release);
}

function getLatestReleaseListUrl(repo: string): string {
  return `https://api.github.com/repos/${repo}/releases?per_page=10&page=1`;
}

function isFreshPrimaryCacheEntry<T>(
  entry: unknown
): entry is PrimaryCacheEntry<T> {
  if (!isPlainObject(entry)) return false;
  if (typeof entry.fetchedAtMs !== "number" || !Number.isFinite(entry.fetchedAtMs)) {
    return false;
  }
  if (Date.now() - entry.fetchedAtMs > MAX_STALE_LKG_AGE_MS) {
    return false;
  }
  if (entry.status === "ok") {
    return "value" in entry;
  }
  if (entry.status === "not_found") {
    return (
      typeof entry.message === "string" &&
      typeof entry.httpNotFound === "boolean"
    );
  }
  return false;
}

function unwrapPrimaryCacheEntry<T>(
  repo: string,
  entry: PrimaryCacheEntry<T>
): T {
  if (entry.status === "not_found") {
    throw new ReleaseFetchFailure(
      repo,
      "not_found",
      entry.message,
      entry.httpNotFound
    );
  }
  return entry.value;
}

async function resolvePrimaryCacheEntry<Args extends unknown[], T>(
  repo: string,
  cachedLoader: (...args: Args) => Promise<PrimaryCacheEntry<T>>,
  uncachedLoader: (...args: Args) => Promise<PrimaryCacheEntry<T>>,
  ...args: Args
): Promise<T> {
  const cached = await cachedLoader(...args);
  if (isFreshPrimaryCacheEntry<T>(cached)) {
    return unwrapPrimaryCacheEntry(repo, cached);
  }
  const fresh = await uncachedLoader(...args);
  return unwrapPrimaryCacheEntry(repo, fresh);
}

async function fetchLatestReleasePrimaryUncached(
  repo: string
): Promise<PrimaryCacheEntry<Extract<LatestReleaseResult, { ok: true }>>> {
  let latestRaw: GitHubReleaseRaw;
  try {
    const res = await fetchGitHubJson<GitHubReleaseRaw>(
      `https://api.github.com/repos/${repo}/releases/latest`,
      repo,
      "No published stable release was found.",
      {
        validate: isGitHubReleaseObject,
        onNotFound: (authScope) => {
          webFallbackCache.delete(`latest:${repo.toLowerCase()}`);
          evictCachedApiEntry(
            getApiCacheKey(repo, getLatestReleaseListUrl(repo), authScope)
          );
        },
      }
    );
    latestRaw = res.data;
  } catch (err) {
    if (err instanceof ReleaseFetchFailure && err.kind === "not_found") {
      return {
        status: "ok",
        fetchedAtMs: Date.now(),
        value: { ok: true, repo, latest: null },
      };
    }
    throw err;
  }

  const normalized = normalizeGitHubRelease(latestRaw);
  if (normalized) {
    return {
      status: "ok",
      fetchedAtMs: Date.now(),
      value: {
        ok: true,
        repo,
        latest: await enrichReleaseIfMissingHashes(latestRaw, normalized),
      },
    };
  }

  // Fallback when /releases/latest points to a release without valid APK assets
  try {
    const listRes = await fetchGitHubJson<GitHubReleaseRaw[]>(
      getLatestReleaseListUrl(repo),
      repo,
      "The release repository could not be found.",
      { validate: isGitHubReleaseList }
    );

    return {
      status: "ok",
      fetchedAtMs: Date.now(),
      value: {
        ok: true,
        repo,
        latest: await pickLatestFromReleaseList(listRes.data),
      },
    };
  } catch (err) {
    if (err instanceof ReleaseFetchFailure && err.kind === "not_found") {
      return {
        status: "not_found",
        fetchedAtMs: Date.now(),
        message: err.message,
        httpNotFound: err.httpNotFound,
      };
    }
    throw err;
  }
}

const getCachedLatestRelease = createCachedLoader(
  fetchLatestReleasePrimaryUncached,
  ["laterbox-latest-release-v1"],
  300,
  ["laterbox-releases", "laterbox-latest-release"]
);

export async function fetchLatestRelease(): Promise<LatestReleaseResult> {
  const repo = getDistributionRepo();
  try {
    return await resolvePrimaryCacheEntry(
      repo,
      getCachedLatestRelease,
      fetchLatestReleasePrimaryUncached,
      repo
    );
  } catch (err) {
    if (!isFallbackEligibleFailure(err)) {
      return toFailureResult(repo, err);
    }

    const latestLkg = await readStaleGitHubJson<GitHubReleaseRaw>(
      `https://api.github.com/repos/${repo}/releases/latest`,
      repo
    );
    if (latestLkg && isGitHubReleaseObject(latestLkg.data)) {
      const normalized = normalizeGitHubRelease(latestLkg.data);
      if (normalized) {
        return {
          ok: true,
          repo,
          latest: await enrichReleaseIfMissingHashes(latestLkg.data, normalized),
        };
      }
    }

    const listLkg = await readStaleGitHubJson<GitHubReleaseRaw[]>(
      getLatestReleaseListUrl(repo),
      repo
    );
    if (listLkg && isGitHubReleaseList(listLkg.data)) {
      const candidate = await pickLatestFromReleaseList(listLkg.data);
      if (candidate) {
        return { ok: true, repo, latest: candidate };
      }
    }

    const webCacheKey = `latest:${repo.toLowerCase()}`;
    const cachedWeb = getTimedCacheEntry(webFallbackCache, webCacheKey) as
      | LaterboxRelease
      | undefined;
    if (cachedWeb) {
      return { ok: true, repo, latest: cachedWeb };
    }

    const webLatest = await fetchLatestReleaseViaWeb(repo);
    if (webLatest) {
      setTimedCacheEntry(webFallbackCache, webCacheKey, webLatest);
      return { ok: true, repo, latest: webLatest };
    }

    return toFailureResult(repo, err);
  }
}

async function fetchSingleReleasePrimaryUncached(
  repo: string,
  tag: string
): Promise<PrimaryCacheEntry<LaterboxRelease>> {
  let res: { data: GitHubReleaseRaw; linkHeader: string | null };
  try {
    res = await fetchGitHubJson<GitHubReleaseRaw>(
      `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`,
      repo,
      `Release ${tag} was not found.`,
      {
        validate: isGitHubReleaseObject,
        onNotFound: (authScope) => invalidateTagEntriesOnNotFound(repo, tag, authScope),
      }
    );
  } catch (err) {
    if (err instanceof ReleaseFetchFailure && err.kind === "not_found") {
      return {
        status: "not_found",
        fetchedAtMs: Date.now(),
        message: err.message,
        httpNotFound: err.httpNotFound,
      };
    }
    throw err;
  }

  const normalized = normalizeGitHubRelease(res.data);
  if (!normalized) {
    return {
      status: "not_found",
      fetchedAtMs: Date.now(),
      message: `Release ${tag} was not found.`,
      httpNotFound: false,
    };
  }

  return {
    status: "ok",
    fetchedAtMs: Date.now(),
    value: await enrichReleaseIfMissingHashes(res.data, normalized),
  };
}

const getCachedSingleRelease = createCachedLoader(
  fetchSingleReleasePrimaryUncached,
  ["laterbox-release-by-tag-v1"],
  300,
  ["laterbox-releases"]
);

async function loadSingleReleaseWithFallback(
  repo: string,
  tag: string
): Promise<LaterboxRelease> {
  try {
    return await resolvePrimaryCacheEntry(
      repo,
      getCachedSingleRelease,
      fetchSingleReleasePrimaryUncached,
      repo,
      tag
    );
  } catch (err) {
    if (!isFallbackEligibleFailure(err)) {
      throw err;
    }

    const tagUrl = `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`;
    const lkg = await readStaleGitHubJson<GitHubReleaseRaw>(tagUrl, repo);
    if (lkg && isGitHubReleaseObject(lkg.data)) {
      const normalized = normalizeGitHubRelease(lkg.data);
      if (!normalized) {
        throw new ReleaseFetchFailure(
          repo,
          "not_found",
          `Release ${tag} was not found.`,
          false
        );
      }
      return enrichReleaseIfMissingHashes(lkg.data, normalized);
    }

    const webCacheKey = `release:${repo.toLowerCase()}:${tag}`;
    const cachedWeb = getTimedCacheEntry(webFallbackCache, webCacheKey) as
      | LaterboxRelease
      | undefined;
    if (cachedWeb) {
      return cachedWeb;
    }

    const expanded = await fetchExpandedAssetsViaWeb(repo, tag);
    if (expanded.status === "not_found") {
      if (err.kind === "rate_limited") {
        throw new ReleaseFetchFailure(
          repo,
          "not_found",
          `Release ${tag} was not found.`,
          true
        );
      }
      throw err;
    }
    if (expanded.status !== "ok" || expanded.assets.length === 0) {
      throw err;
    }

    const built = await buildWebFallbackRelease(repo, tag, expanded.assets, {
      requireStableEligibility: true,
    });
    if (built.status === "excluded") {
      throw new ReleaseFetchFailure(
        repo,
        "not_found",
        `Release ${tag} was not found.`,
        false
      );
    }
    if (built.status !== "ok") {
      throw err;
    }

    setTimedCacheEntry(webFallbackCache, webCacheKey, built.release);
    return built.release;
  }
}

async function loadReleaseWithFallback(
  repo: string,
  exactTag: string,
  fallbackTag: string | null
): Promise<LaterboxRelease> {
  try {
    return await loadSingleReleaseWithFallback(repo, exactTag);
  } catch (err) {
    if (
      fallbackTag &&
      err instanceof ReleaseFetchFailure &&
      err.kind === "not_found" &&
      err.httpNotFound
    ) {
      return loadSingleReleaseWithFallback(repo, fallbackTag);
    }
    throw err;
  }
}

export async function fetchReleaseByTag(rawTag: string): Promise<SingleReleaseResult> {
  const repo = getDistributionRepo();
  const trimmed = rawTag.trim();
  if (!isValidReleaseTag(trimmed)) {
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
  const fallbackTag = trimmed !== normalizedTag && isValidReleaseTag(normalizedTag)
    ? normalizedTag
    : null;

  try {
    const [release, latestResult] = await Promise.all([
      loadReleaseWithFallback(repo, trimmed, fallbackTag),
      fetchLatestRelease(),
    ]);
    return {
      ok: true,
      repo,
      release,
      latest: latestResult.ok ? latestResult.latest : null,
      latestStatus: latestResult.ok ? "ok" : "unavailable",
    };
  } catch (err) {
    return toFailureResult(repo, err);
  }
}

function buildChangelogPageFromRawList(
  repo: string,
  page: number,
  pageSize: number,
  rawList: GitHubReleaseRaw[],
  linkHeader: string | null
): Extract<ChangelogPageResult, { ok: true }> {
  const releases: LaterboxReleaseSummary[] = [];
  for (const item of rawList) {
    const summary = normalizeGitHubReleaseSummary(item);
    if (summary && isValidReleaseTag(summary.tagName)) releases.push(summary);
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

async function fetchChangelogPagePrimaryUncached(
  repo: string,
  page: number,
  pageSize: number
): Promise<PrimaryCacheEntry<Extract<ChangelogPageResult, { ok: true }>>> {
  try {
    const res = await fetchGitHubJson<GitHubReleaseRaw[]>(
      `https://api.github.com/repos/${repo}/releases?per_page=${pageSize}&page=${page}`,
      repo,
      "The release repository could not be found.",
      { validate: isGitHubReleaseList }
    );
    return {
      status: "ok",
      fetchedAtMs: Date.now(),
      value: buildChangelogPageFromRawList(repo, page, pageSize, res.data, res.linkHeader),
    };
  } catch (err) {
    if (err instanceof ReleaseFetchFailure && err.kind === "not_found") {
      return {
        status: "not_found",
        fetchedAtMs: Date.now(),
        message: err.message,
        httpNotFound: err.httpNotFound,
      };
    }
    throw err;
  }
}

const getCachedChangelogPage = createCachedLoader(
  fetchChangelogPagePrimaryUncached,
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
    return await resolvePrimaryCacheEntry(
      repo,
      getCachedChangelogPage,
      fetchChangelogPagePrimaryUncached,
      repo,
      safePage,
      safePageSize
    );
  } catch (err) {
    if (!isFallbackEligibleFailure(err)) {
      return toFailureResult(repo, err);
    }

    const listUrl = `https://api.github.com/repos/${repo}/releases?per_page=${safePageSize}&page=${safePage}`;
    const lkg = await readStaleGitHubJson<GitHubReleaseRaw[]>(listUrl, repo);
    if (lkg && isGitHubReleaseList(lkg.data)) {
      return buildChangelogPageFromRawList(
        repo,
        safePage,
        safePageSize,
        lkg.data,
        lkg.linkHeader
      );
    }

    // Atom only contains the ~10 most recent entries; never fabricate page > 1
    // or claim a known full-archive totalPages count.
    if (safePage > 1) {
      return toFailureResult(repo, err);
    }

    const webCacheKey = `changelog:${repo.toLowerCase()}:p1:${safePageSize}`;
    const cachedWeb = getTimedCacheEntry(webFallbackCache, webCacheKey) as
      | Extract<ChangelogPageResult, { ok: true }>
      | undefined;
    if (cachedWeb) {
      return cachedWeb;
    }

    const atomEntries = await fetchReleasesAtomEntries(repo);
    if (atomEntries === null) {
      return toFailureResult(repo, err);
    }

    const releases = atomEntries
      .filter((entry) => isValidReleaseTag(entry.tagName) && !isLikelyPrereleaseOrDebugTag(entry.tagName))
      .map(atomEntryToSummary)
      .sort((a, b) => compareSemverDesc(a.tagName, b.tagName))
      .slice(0, safePageSize);

    const result: Extract<ChangelogPageResult, { ok: true }> = {
      ok: true,
      repo,
      page: 1,
      pageSize: safePageSize,
      releases,
      hasNextPage: false,
      hasPrevPage: false,
      totalPages: null,
    };
    setTimedCacheEntry(webFallbackCache, webCacheKey, result);
    return result;
  }
}

function buildSitemapEntriesFromRawList(
  rawList: GitHubReleaseRaw[]
): SitemapReleaseEntry[] {
  const entries: SitemapReleaseEntry[] = [];
  for (const item of rawList) {
    const summary = normalizeGitHubReleaseSummary(item);
    if (summary && isValidReleaseTag(summary.tagName)) {
      entries.push({
        tagName: summary.tagName,
        publishedAt: summary.publishedAt,
      });
    }
  }
  return entries.sort((a, b) => compareSemverDesc(a.tagName, b.tagName));
}

async function fetchSitemapReleaseEntriesPrimaryUncached(
  repo: string,
  limit: number
): Promise<PrimaryCacheEntry<SitemapReleaseEntry[]>> {
  try {
    const res = await fetchGitHubJson<GitHubReleaseRaw[]>(
      `https://api.github.com/repos/${repo}/releases?per_page=${limit}&page=1`,
      repo,
      "The release repository could not be found.",
      { validate: isGitHubReleaseList }
    );
    return {
      status: "ok",
      fetchedAtMs: Date.now(),
      value: buildSitemapEntriesFromRawList(res.data),
    };
  } catch (err) {
    if (err instanceof ReleaseFetchFailure && err.kind === "not_found") {
      return {
        status: "not_found",
        fetchedAtMs: Date.now(),
        message: err.message,
        httpNotFound: err.httpNotFound,
      };
    }
    throw err;
  }
}

const getCachedSitemapEntries = createCachedLoader(
  fetchSitemapReleaseEntriesPrimaryUncached,
  ["laterbox-sitemap-releases-v1"],
  SITEMAP_PRIMARY_CACHE_REVALIDATE_SEC,
  ["laterbox-releases"]
);

export async function fetchSitemapReleaseEntries(
  limit = 50
): Promise<SitemapReleaseEntry[]> {
  const repo = getDistributionRepo();
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 50));

  try {
    return await resolvePrimaryCacheEntry(
      repo,
      getCachedSitemapEntries,
      fetchSitemapReleaseEntriesPrimaryUncached,
      repo,
      safeLimit
    );
  } catch (err) {
    if (!isFallbackEligibleFailure(err)) {
      return [];
    }

    const listUrl = `https://api.github.com/repos/${repo}/releases?per_page=${safeLimit}&page=1`;
    const lkg = await readStaleGitHubJson<GitHubReleaseRaw[]>(listUrl, repo);
    if (lkg && isGitHubReleaseList(lkg.data)) {
      return buildSitemapEntriesFromRawList(lkg.data);
    }

    const webCacheKey = `sitemap:${repo.toLowerCase()}:${safeLimit}`;
    const cachedWeb = getTimedCacheEntry(webFallbackCache, webCacheKey) as
      | SitemapReleaseEntry[]
      | undefined;
    if (cachedWeb) {
      return cachedWeb;
    }

    const atomEntries = await fetchReleasesAtomEntries(repo);
    if (atomEntries === null) {
      return [];
    }

    const entries = atomEntries
      .filter((entry) => !isLikelyPrereleaseOrDebugTag(entry.tagName))
      .map((entry) => ({
        tagName: entry.tagName,
        publishedAt: entry.publishedAt,
      }))
      .sort((a, b) => compareSemverDesc(a.tagName, b.tagName))
      .slice(0, safeLimit);

    setTimedCacheEntry(webFallbackCache, webCacheKey, entries);
    return entries;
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

  const latestUnavailable = result.latestStatus === "unavailable";
  const isConfirmedArchived = !latestUnavailable && result.latest !== null;
  const allowDownload =
    !latestUnavailable &&
    canDownloadReleaseApks(result.release.tagName, result.latest?.tagName);
  return {
    title: allowDownload
      ? `${result.release.title} — APK Download & Checksums`
      : `${result.release.title} — Release Notes & Checksums`,
    description: allowDownload
      ? `Download ${result.release.title} for Android (${ANDROID_MIN_VERSION_LABEL}), read release notes, and verify SHA-256 checksums.`
      : isConfirmedArchived
        ? `View release notes, build metadata, and SHA-256 checksums for archived ${result.release.title} (${ANDROID_MIN_VERSION_LABEL}).`
        : `View release notes, build metadata, and SHA-256 checksums for ${result.release.title} (${ANDROID_MIN_VERSION_LABEL}).`,
  };
}
