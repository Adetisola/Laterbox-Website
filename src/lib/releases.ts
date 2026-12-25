export const SIGNING_CERT_SHA256 =
  "67388d12f96d7b15179ef02354842faabfaff944a49c466ad3f539d2a2063e32";

export const SUPPORT_EMAIL = "adetisola.timilehin@gmail.com";

export const ANDROID_MIN_VERSION_LABEL = "Android 8.0+ (API 26)";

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

export interface LaterboxRelease {
  tagName: string;
  version: string;
  title: string;
  publishedAt: string;
  publishedDateFormatted: string;
  notesMarkdown: string;
  summaryPoints: string[];
  apks: ReleaseApkAsset[];
  primaryApk: ReleaseApkAsset | null;
  releaseUrl: string;
  checksumsUrl: string | null;
}

export type ReleaseFetchErrorKind =
  | "rate_limited"
  | "network"
  | "not_found"
  | "invalid";

export type ReleaseListResult =
  | {
      ok: true;
      repo: string;
      releases: LaterboxRelease[];
      latest: LaterboxRelease | null;
    }
  | {
      ok: false;
      repo: string;
      kind: ReleaseFetchErrorKind;
      message: string;
    };

export type SingleReleaseResult =
  | {
      ok: true;
      repo: string;
      release: LaterboxRelease;
      latest: LaterboxRelease | null;
    }
  | {
      ok: false;
      repo: string;
      kind: ReleaseFetchErrorKind;
      message: string;
    };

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

export function getSiteBaseUrl(): string {
  const explicit = (process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  if (explicit.startsWith("http://") || explicit.startsWith("https://")) {
    return explicit;
  }
  const prodHost = (process.env.VERCEL_PROJECT_PRODUCTION_URL || "").trim();
  if (prodHost) {
    return `https://${prodHost}`;
  }
  const vercelHost = (process.env.VERCEL_URL || "").trim();
  if (vercelHost) {
    return `https://${vercelHost}`;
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
 * or developer-only lines are stripped even if an un-migrated release is read.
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
  return result;
}

export function extractSummaryPoints(markdown: string, maxPoints = 4): string[] {
  const points: string[] = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const clean = trimmed.slice(2).trim();
      if (clean) {
        points.push(clean);
      }
    } else if (!trimmed.startsWith("#") && points.length === 0) {
      points.push(trimmed);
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
  if (!name || !downloadUrl || !name.toLowerCase().endsWith(".apk") || size <= 0) {
    return null;
  }

  const lower = name.toLowerCase();
  const rawDigest = (asset.digest || "").replace(/^sha256:/i, "").trim().toLowerCase();
  const sha256 = /^[a-f0-9]{64}$/.test(rawDigest)
    ? rawDigest
    : extraHashes[name] || null;

  if (lower.includes("arm64")) {
    return {
      key: "arm64",
      label: "ARM64 APK",
      shortLabel: "ARM64",
      architectureNote: "arm64-v8a · Modern 64-bit Android devices",
      filename: name,
      downloadUrl,
      sizeBytes: size,
      sizeFormatted: formatBytes(size),
      sha256,
      recommended: false,
    };
  }

  if (lower.includes("arm32") || lower.includes("armeabi")) {
    return {
      key: "arm32",
      label: "ARM32 APK",
      shortLabel: "ARM32",
      architectureNote: "armeabi-v7a · 32-bit Android devices",
      filename: name,
      downloadUrl,
      sizeBytes: size,
      sizeFormatted: formatBytes(size),
      sha256,
      recommended: false,
    };
  }

  if (lower.includes("universal") || lower === "app-release.apk") {
    return {
      key: "universal",
      label: "Universal APK",
      shortLabel: "Universal",
      architectureNote: "arm64-v8a + armeabi-v7a · Recommended for all devices",
      filename: name,
      downloadUrl,
      sizeBytes: size,
      sizeFormatted: formatBytes(size),
      sha256,
      recommended: true,
    };
  }

  return null;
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

export function normalizeGitHubRelease(
  raw: GitHubReleaseRaw,
  extraHashes: Record<string, string> = {}
): LaterboxRelease | null {
  if (!raw || raw.draft || raw.prerelease) return null;
  const tagName = (raw.tag_name || "").trim();
  if (!tagName) return null;

  const version = cleanVersion(tagName);
  const assets = Array.isArray(raw.assets) ? raw.assets : [];

  const apkOrder: Record<ApkVariantKey, number> = {
    universal: 0,
    arm64: 1,
    arm32: 2,
  };

  const apks = assets
    .map((asset) => classifyApkAsset(asset, extraHashes))
    .filter((item): item is ReleaseApkAsset => item !== null)
    .sort((a, b) => apkOrder[a.key] - apkOrder[b.key]);

  if (apks.length === 0) {
    return null;
  }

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
    tagName,
    version,
    title: (raw.name || `Laterbox ${tagName}`).trim(),
    publishedAt,
    publishedDateFormatted: formatPublishedDate(publishedAt),
    notesMarkdown,
    summaryPoints: extractSummaryPoints(notesMarkdown, 4),
    apks,
    primaryApk,
    releaseUrl: (raw.html_url || "").trim(),
    checksumsUrl: checksumsAsset?.browser_download_url || null,
  };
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

async function fetchChecksumsFallback(assets: GitHubAssetRaw[]): Promise<Record<string, string>> {
  const hasAllDigests = assets
    .filter((a) => (a.name || "").toLowerCase().endsWith(".apk"))
    .every((a) => /^[a-f0-9]{64}$/.test((a.digest || "").replace(/^sha256:/i, "").trim().toLowerCase()));
  if (hasAllDigests) return {};

  const checksumsAsset = assets.find(
    (a) => (a.name || "").trim().toLowerCase() === "checksums.sha256"
  );
  if (!checksumsAsset?.browser_download_url) return {};

  try {
    const resp = await fetch(checksumsAsset.browser_download_url, {
      next: { revalidate: 300 },
      headers: { "User-Agent": "Laterbox-Website/1.0" },
    });
    if (!resp.ok) return {};
    const text = await resp.text();
    return parseChecksumsText(text);
  } catch {
    return {};
  }
}

export async function fetchStableReleases(): Promise<ReleaseListResult> {
  const repo = getDistributionRepo();
  const url = `https://api.github.com/repos/${repo}/releases?per_page=100`;

  try {
    const resp = await fetch(url, {
      headers: buildGitHubHeaders(),
      next: { revalidate: 60 },
    });

    if (resp.status === 429 || (resp.status === 403 && resp.headers.get("x-ratelimit-remaining") === "0")) {
      return {
        ok: false,
        repo,
        kind: "rate_limited",
        message: "Release metadata is temporarily rate-limited by GitHub. Please refresh in a moment or visit GitHub Releases directly.",
      };
    }

    if (resp.status === 404) {
      return {
        ok: false,
        repo,
        kind: "not_found",
        message: "The release repository could not be found.",
      };
    }

    if (!resp.ok) {
      return {
        ok: false,
        repo,
        kind: "network",
        message: `Unable to load release information right now (HTTP ${resp.status}).`,
      };
    }

    const rawList = (await resp.json()) as unknown;
    if (!Array.isArray(rawList)) {
      return {
        ok: false,
        repo,
        kind: "invalid",
        message: "Release feed returned an unexpected format.",
      };
    }

    const normalized: LaterboxRelease[] = [];
    for (const item of rawList as GitHubReleaseRaw[]) {
      const rel = normalizeGitHubRelease(item);
      if (rel) normalized.push(rel);
    }

    normalized.sort((a, b) => compareSemverDesc(a.tagName, b.tagName));

    if (normalized.length > 0 && normalized[0].apks.some((a) => !a.sha256)) {
      const latestRaw = (rawList as GitHubReleaseRaw[]).find(
        (r) => r.tag_name === normalized[0].tagName
      );
      if (latestRaw?.assets) {
        const extra = await fetchChecksumsFallback(latestRaw.assets);
        const enriched = normalizeGitHubRelease(latestRaw, extra);
        if (enriched) normalized[0] = enriched;
      }
    }

    return {
      ok: true,
      repo,
      releases: normalized,
      latest: normalized[0] ?? null,
    };
  } catch {
    return {
      ok: false,
      repo,
      kind: "network",
      message: "Could not connect to retrieve the latest release details. Please check your connection and try again.",
    };
  }
}

export async function fetchLatestReleaseTagFallback(): Promise<{
  tagName: string;
  version: string;
  releaseUrl: string;
} | null> {
  const repo = getDistributionRepo();
  try {
    const resp = await fetch(`https://github.com/${repo}/releases/latest`, {
      method: "HEAD",
      redirect: "manual",
      cache: "no-store",
      headers: { "User-Agent": "Laterbox-Website/1.0" },
    });
    const location = resp.headers.get("location") || "";
    const match = /\/releases\/tag\/([^/?#]+)/i.exec(location);
    if (!match) return null;
    let tagName = "";
    try {
      tagName = decodeURIComponent(match[1]).trim();
    } catch {
      return null;
    }
    const version = cleanVersion(tagName);
    if (!tagName || !version) return null;
    return {
      tagName,
      version,
      releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(tagName)}`,
    };
  } catch {
    return null;
  }
}

export async function fetchReleaseByTag(rawTag: string): Promise<SingleReleaseResult> {
  const repo = getDistributionRepo();
  const normalizedTag = rawTag.startsWith("v") || rawTag.startsWith("V") ? rawTag : `v${rawTag}`;
  const listResult = await fetchStableReleases();

  if (listResult.ok) {
    const matched = listResult.releases.find(
      (r) => r.tagName.toLowerCase() === normalizedTag.toLowerCase()
    );
    if (matched) {
      if (matched.apks.some((a) => !a.sha256)) {
        try {
          const singleResp = await fetch(
            `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(matched.tagName)}`,
            { headers: buildGitHubHeaders(), next: { revalidate: 300 } }
          );
          if (singleResp.ok) {
            const raw = (await singleResp.json()) as GitHubReleaseRaw;
            const extra = await fetchChecksumsFallback(raw.assets || []);
            const enriched = normalizeGitHubRelease(raw, extra);
            if (enriched) {
              return { ok: true, repo, release: enriched, latest: listResult.latest };
            }
          }
        } catch {
          // Fall through with existing matched release
        }
      }
      return { ok: true, repo, release: matched, latest: listResult.latest };
    }
    return {
      ok: false,
      repo,
      kind: "not_found",
      message: `Release ${normalizedTag} was not found.`,
    };
  }

  return {
    ok: false,
    repo,
    kind: listResult.kind,
    message: listResult.message,
  };
}
