import assert from "node:assert/strict";
import test from "node:test";
import {
  __resetReleaseFallbackCachesForTest,
  buildReleaseDetailMetadata,
  canDownloadReleaseApks,
  compareSemverDesc,
  DEFAULT_PUBLIC_SITE_URL,
  fetchChangelogPage,
  fetchLatestRelease,
  fetchReleaseByTag,
  fetchSitemapReleaseEntries,
  formatBytes,
  getSiteBaseUrl,
  isAllowedGitHubAssetUrl,
  normalizeGitHubRelease,
  normalizeGitHubReleaseSummary,
  parseGitHubPagination,
  sanitizeReleaseNotes,
} from "../releases.ts";

test("normalizeGitHubRelease filters drafts/prereleases, excludes patches, and orders APKs", () => {
  const draft = normalizeGitHubRelease({
    tag_name: "v1.0.99",
    draft: true,
    assets: [{ name: "Laterbox-Universal.apk", size: 1000, browser_download_url: "https://example.com/u.apk" }],
  });
  assert.equal(draft, null);

  const pre = normalizeGitHubRelease({
    tag_name: "v1.0.99",
    prerelease: true,
    assets: [{ name: "Laterbox-Universal.apk", size: 1000, browser_download_url: "https://example.com/u.apk" }],
  });
  assert.equal(pre, null);

  const valid = normalizeGitHubRelease({
    tag_name: "v1.0.61",
    name: "Laterbox v1.0.61",
    published_at: "2026-11-20T23:00:11Z",
    body: "## Bug Fixes\n- Improved player stability.\n\n**Full Changelog**: https://github.com/Adetisola/Laterbox/compare/v1.0.60...v1.0.61",
    assets: [
      {
        name: "Laterbox-ARM32.apk",
        size: 55763079,
        digest: "sha256:" + "a".repeat(64),
        browser_download_url: "https://github.com/Adetisola/Laterbox/releases/download/v1.0.61/Laterbox-ARM32.apk",
      },
      {
        name: "Laterbox-ARM64-1.0.60-to-1.0.61.patch",
        size: 400000,
        browser_download_url: "https://github.com/Adetisola/Laterbox/releases/download/v1.0.61/p.patch",
      },
      {
        name: "Laterbox-Universal.apk",
        size: 105918443,
        digest: "sha256:" + "b".repeat(64),
        browser_download_url: "https://github.com/Adetisola/Laterbox/releases/download/v1.0.61/Laterbox-Universal.apk",
      },
      {
        name: "Laterbox-ARM64.apk",
        size: 62416807,
        digest: "sha256:" + "c".repeat(64),
        browser_download_url: "https://github.com/Adetisola/Laterbox/releases/download/v1.0.61/Laterbox-ARM64.apk",
      },
      {
        name: "checksums.sha256",
        size: 512,
        browser_download_url: "https://github.com/Adetisola/Laterbox/releases/download/v1.0.61/checksums.sha256",
      },
    ],
  });

  assert.ok(valid);
  assert.equal(valid.version, "1.0.61");
  assert.deepEqual(
    valid.apks.map((a) => a.key),
    ["universal", "arm64", "arm32"]
  );
  assert.equal(valid.primaryApk?.filename, "Laterbox-Universal.apk");
  assert.equal(valid.primaryApk?.sha256, "b".repeat(64));
  assert.ok(valid.checksumsUrl?.endsWith("checksums.sha256"));
  assert.ok(!valid.notesMarkdown.includes("Full Changelog"));
  assert.ok(!valid.notesMarkdown.includes("/compare/"));
});

test("sanitizeReleaseNotes strips PR links and raw headers", () => {
  const cleaned = sanitizeReleaseNotes(
    "## What's Changed\n- Better reader\n* Fix bug by @user in https://github.com/Adetisola/Laterbox/pull/5\n**Full Changelog**: https://github.com/Adetisola/Laterbox/compare/v1.0.1...v1.0.2",
    "1.0.2"
  );
  assert.ok(cleaned.includes("Better reader"));
  assert.ok(!cleaned.includes("/pull/5"));
  assert.ok(!cleaned.includes("/compare/"));
});

test("compareSemverDesc and formatBytes work accurately", () => {
  const tags = ["v1.0.9", "v1.0.61", "v1.0.10", "v1.0.59"].sort(compareSemverDesc);
  assert.deepEqual(tags, ["v1.0.61", "v1.0.59", "v1.0.10", "v1.0.9"]);
  assert.equal(formatBytes(105918443), "101.0 MB");
});

test("canDownloadReleaseApks permits only latest stable release and blocks archived versions", () => {
  assert.equal(canDownloadReleaseApks("v1.0.65", "v1.0.65"), true);
  assert.equal(canDownloadReleaseApks("V1.0.65", "v1.0.65"), false);
  assert.equal(canDownloadReleaseApks("V1.2.3", "v1.2.3"), false);
  assert.equal(canDownloadReleaseApks("v1.0.64", "v1.0.65"), false);
  assert.equal(canDownloadReleaseApks("v1.0.0", "v1.0.65"), false);
  assert.equal(canDownloadReleaseApks("v1.0.65", null), false);
});

test("normalizeGitHubReleaseSummary returns slim bounded summary without notesMarkdown or apks", () => {
  const longBullet = "- " + "x".repeat(320);
  const summary = normalizeGitHubReleaseSummary({
    tag_name: "v1.2.0",
    name: "Laterbox v1.2.0",
    published_at: "2026-11-21T10:00:00Z",
    html_url: "https://github.com/Adetisola/Laterbox/releases/tag/v1.2.0",
    body: `${longBullet}\n- Two\n- Three\n- Four\n- Five`,
    assets: [
      {
        name: "Laterbox-Universal.apk",
        size: 1234567,
        digest: "sha256:" + "d".repeat(64),
        browser_download_url: "https://github.com/Adetisola/Laterbox/releases/download/v1.2.0/Laterbox-Universal.apk",
      },
    ],
  });

  assert.ok(summary);
  assert.equal(summary.tagName, "v1.2.0");
  assert.equal(summary.summaryPoints.length, 4);
  assert.ok(summary.summaryPoints[0].length <= 240);
  assert.ok(!("notesMarkdown" in summary));
  assert.ok(!("apks" in summary));

  const patchOnly = normalizeGitHubReleaseSummary({
    tag_name: "v1.2.1",
    assets: [{ name: "Laterbox-1.2.0-to-1.2.1.patch", size: 1000, browser_download_url: "https://example.com/p.patch" }],
  });
  assert.equal(patchOnly, null);
});

test("sanitizeReleaseNotes bounds oversized release markdown to 64 KB", () => {
  const hugeBody = "## Changes\n" + "- Release line item\n".repeat(5000);
  const sanitized = sanitizeReleaseNotes(hugeBody, "1.3.0");
  assert.ok(sanitized.length <= 65_536);
  assert.ok(sanitized.endsWith("…"));
});

test("parseGitHubPagination parses next, last, and terminal pages accurately", () => {
  const mid = parseGitHubPagination(
    '<https://api.github.com/repos/a/b/releases?per_page=15&page=3>; rel="next", <https://api.github.com/repos/a/b/releases?per_page=15&page=6>; rel="last"',
    2
  );
  assert.deepEqual(mid, { hasNextPage: true, totalPages: 6 });

  const end = parseGitHubPagination(
    '<https://api.github.com/repos/a/b/releases?per_page=15&page=5>; rel="prev", <https://api.github.com/repos/a/b/releases?per_page=15&page=1>; rel="first"',
    6
  );
  assert.deepEqual(end, { hasNextPage: false, totalPages: 6 });

  const single = parseGitHubPagination(null, 1);
  assert.deepEqual(single, { hasNextPage: false, totalPages: 1 });
});

function makeMockRawRelease(tag: string, includeApk = true) {
  return {
    tag_name: tag,
    name: `Laterbox ${tag}`,
    published_at: "2026-11-22T12:00:00Z",
    html_url: `https://github.com/Adetisola/Laterbox/releases/tag/${tag}`,
    body: `## Highlights\n- Build ${tag} improvements.`,
    assets: includeApk
      ? [
          {
            name: "Laterbox-Universal.apk",
            size: 100_000_000,
            digest: "sha256:" + "e".repeat(64),
            browser_download_url: `https://github.com/Adetisola/Laterbox/releases/download/${tag}/Laterbox-Universal.apk`,
          },
        ]
      : [
          {
            name: "checksums.sha256",
            size: 128,
            browser_download_url: `https://github.com/Adetisola/Laterbox/releases/download/${tag}/checksums.sha256`,
          },
        ],
  };
}

test("fetchLatestRelease uses /releases/latest and falls back when latest has no APK", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];

  try {
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);
      if (url.endsWith("/releases/latest")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.4.2")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const direct = await fetchLatestRelease();
    assert.equal(direct.ok, true);
    if (direct.ok) {
      assert.equal(direct.latest?.tagName, "v1.4.2");
    }
    assert.equal(requestedUrls.length, 1);
    assert.ok(requestedUrls[0].endsWith("/releases/latest"));

    requestedUrls.length = 0;
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);
      if (url.endsWith("/releases/latest")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.4.3", false)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/releases?per_page=10&page=1")) {
        return new Response(
          JSON.stringify([makeMockRawRelease("v1.4.3", false), makeMockRawRelease("v1.4.2", true)]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const fallback = await fetchLatestRelease();
    assert.equal(fallback.ok, true);
    if (fallback.ok) {
      assert.equal(fallback.latest?.tagName, "v1.4.2");
    }
    assert.equal(requestedUrls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchReleaseByTag fetches single tag endpoint and rejects unsafe tags", async () => {
  const originalFetch = globalThis.fetch;

  try {
    const invalid = await fetchReleaseByTag("../etc/passwd");
    assert.equal(invalid.ok, false);
    if (!invalid.ok) {
      assert.equal(invalid.kind, "not_found");
    }

    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/releases/tags/v1.0.5")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.0.5")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/releases/latest")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.4.2")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const found = await fetchReleaseByTag("1.0.5");
    assert.equal(found.ok, true);
    if (found.ok) {
      assert.equal(found.release.tagName, "v1.0.5");
      assert.equal(found.latest?.tagName, "v1.4.2");
    }

    const missing = await fetchReleaseByTag("v9.9.9");
    assert.equal(missing.ok, false);
    if (!missing.ok) {
      assert.equal(missing.kind, "not_found");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchReleaseByTag tries exact uppercase tag before falling back to lowercase only on 404", async () => {
  const originalFetch = globalThis.fetch;

  try {
    // 1. Uppercase tag exists -> returns exact tag without requesting lowercase
    const exactUrls: string[] = [];
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      exactUrls.push(url);
      if (url.endsWith("/releases/tags/V1.2.3")) {
        return new Response(JSON.stringify(makeMockRawRelease("V1.2.3")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/releases/latest")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.4.2")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const exact = await fetchReleaseByTag("V1.2.3");
    assert.equal(exact.ok, true);
    if (exact.ok) {
      assert.equal(exact.release.tagName, "V1.2.3");
    }
    assert.ok(exactUrls.some((u) => u.endsWith("/releases/tags/V1.2.3")));
    assert.equal(
      exactUrls.some((u) => u.endsWith("/releases/tags/v1.2.3")),
      false
    );

    // 2. Uppercase tag returns 404 -> falls back to lowercase v1.2.3
    const fallbackUrls: string[] = [];
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      fallbackUrls.push(url);
      if (url.endsWith("/releases/tags/v1.2.3")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.2.3")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/releases/latest")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.4.2")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const fallback = await fetchReleaseByTag("V1.2.3");
    assert.equal(fallback.ok, true);
    if (fallback.ok) {
      assert.equal(fallback.release.tagName, "v1.2.3");
    }
    assert.deepEqual(
      fallbackUrls.filter((u) => u.includes("/releases/tags/")).map((u) => u.split("/").pop()),
      ["V1.2.3", "v1.2.3"]
    );

    // 3. Uppercase tag returns non-404 (e.g. 500) -> does NOT fall back to lowercase
    const errorUrls: string[] = [];
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      errorUrls.push(url);
      if (url.endsWith("/releases/tags/V1.2.4")) {
        return new Response("Server Error", { status: 500 });
      }
      if (url.endsWith("/releases/latest")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.4.2")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const errRes = await fetchReleaseByTag("V1.2.4");
    assert.equal(errRes.ok, false);
    if (!errRes.ok) {
      assert.equal(errRes.kind, "network");
    }
    assert.equal(
      errorUrls.some((u) => u.endsWith("/releases/tags/v1.2.4")),
      false
    );

    // 4. Uppercase tag returns HTTP 200 without usable APK -> does NOT fall back to lowercase
    const noApkUrls: string[] = [];
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      noApkUrls.push(url);
      if (url.endsWith("/releases/tags/V1.2.5")) {
        return new Response(JSON.stringify(makeMockRawRelease("V1.2.5", false)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/releases/tags/v1.2.5")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.2.5", true)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/releases/latest")) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.4.2")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const noApkRes = await fetchReleaseByTag("V1.2.5");
    assert.equal(noApkRes.ok, false);
    if (!noApkRes.ok) {
      assert.equal(noApkRes.kind, "not_found");
    }
    assert.equal(
      noApkUrls.some((u) => u.endsWith("/releases/tags/v1.2.5")),
      false
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchChangelogPage requests bounded page and strips full notes and APKs", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      assert.ok(url.includes("per_page=15&page=2"));
      return new Response(
        JSON.stringify([makeMockRawRelease("v1.1.0"), makeMockRawRelease("v1.2.0")]),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            Link: '<https://api.github.com/repos/Adetisola/Laterbox/releases?per_page=15&page=3>; rel="next", <https://api.github.com/repos/Adetisola/Laterbox/releases?per_page=15&page=4>; rel="last"',
          },
        }
      );
    }) as typeof fetch;

    const pageRes = await fetchChangelogPage(2, 15);
    assert.equal(pageRes.ok, true);
    if (pageRes.ok) {
      assert.equal(pageRes.page, 2);
      assert.equal(pageRes.hasPrevPage, true);
      assert.equal(pageRes.hasNextPage, true);
      assert.equal(pageRes.totalPages, 4);
      assert.deepEqual(
        pageRes.releases.map((r) => r.tagName),
        ["v1.2.0", "v1.1.0"]
      );
      assert.ok(!("notesMarkdown" in pageRes.releases[0]));
      assert.ok(!("apks" in pageRes.releases[0]));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("getSiteBaseUrl falls back to production domain when NODE_ENV=production without Vercel env", () => {
  const keys = [
    "NEXT_PUBLIC_SITE_URL",
    "VERCEL_ENV",
    "VERCEL_PROJECT_PRODUCTION_URL",
    "VERCEL_URL",
    "NODE_ENV",
  ] as const;
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    for (const k of keys) delete process.env[k];
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    assert.equal(getSiteBaseUrl(), DEFAULT_PUBLIC_SITE_URL);

    process.env.VERCEL_URL = "preview-123.vercel.app";
    assert.equal(getSiteBaseUrl(), "https://preview-123.vercel.app");

    process.env.NEXT_PUBLIC_SITE_URL = "https://staging.laterbox.xyz/";
    assert.equal(getSiteBaseUrl(), "https://staging.laterbox.xyz");
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else (process.env as Record<string, string | undefined>)[k] = saved[k];
    }
  }
});

test("isAllowedGitHubAssetUrl and normalizeGitHubRelease reject non-GitHub asset and checksum URLs", () => {
  assert.equal(
    isAllowedGitHubAssetUrl(
      "https://github.com/Adetisola/Laterbox/releases/download/v1.0.61/Laterbox-Universal.apk"
    ),
    true
  );
  assert.equal(
    isAllowedGitHubAssetUrl("https://objects.githubusercontent.com/github-production-release-asset/foo"),
    true
  );
  assert.equal(isAllowedGitHubAssetUrl("http://github.com/Adetisola/Laterbox/releases/u.apk"), false);
  assert.equal(isAllowedGitHubAssetUrl("https://evil.example.com/Laterbox-Universal.apk"), false);
  assert.equal(isAllowedGitHubAssetUrl("https://github.com.evil.com/Laterbox-Universal.apk"), false);
  assert.equal(isAllowedGitHubAssetUrl("https://github.com:8443/Laterbox-Universal.apk"), false);
  assert.equal(isAllowedGitHubAssetUrl("https://user:pass@github.com/Laterbox-Universal.apk"), false);

  const untrustedApkOnly = normalizeGitHubRelease({
    tag_name: "v1.0.70",
    assets: [
      {
        name: "Laterbox-Universal.apk",
        size: 100_000_000,
        browser_download_url: "https://evil.example.com/Laterbox-Universal.apk",
      },
    ],
  });
  assert.equal(untrustedApkOnly, null);

  const withUntrustedChecksums = normalizeGitHubRelease({
    tag_name: "v1.0.70",
    assets: [
      {
        name: "Laterbox-Universal.apk",
        size: 100_000_000,
        browser_download_url: "https://github.com/Adetisola/Laterbox/releases/download/v1.0.70/Laterbox-Universal.apk",
      },
      {
        name: "checksums.sha256",
        size: 512,
        browser_download_url: "https://evil.example.com/checksums.sha256",
      },
    ],
  });
  assert.ok(withUntrustedChecksums);
  assert.equal(withUntrustedChecksums.checksumsUrl, null);
});

test("fetchLatestRelease validates checksums.sha256 redirects manually and bounds redirect hops", async () => {
  const validHash = "a".repeat(64);
  const origFetch = globalThis.fetch;

  const makeReleaseJson = () => ({
    tag_name: "v1.0.80",
    name: "Laterbox v1.0.80",
    published_at: "2026-12-30T00:00:00Z",
    body: "- Security improvements",
    assets: [
      {
        name: "Laterbox-Universal.apk",
        size: 100_000_000,
        browser_download_url:
          "https://github.com/Adetisola/Laterbox/releases/download/v1.0.80/Laterbox-Universal.apk",
      },
      {
        name: "checksums.sha256",
        size: 128,
        browser_download_url:
          "https://github.com/Adetisola/Laterbox/releases/download/v1.0.80/checksums.sha256",
      },
    ],
  });

  try {
    // 1. Valid GitHub -> objects.githubusercontent.com redirect follows manually and parses checksum
    const seenValid: Array<{ url: string; redirect?: RequestRedirect }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      seenValid.push({ url, redirect: init?.redirect });
      if (url.startsWith("https://api.github.com/")) {
        return new Response(JSON.stringify(makeReleaseJson()), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/releases/download/")) {
        return new Response(null, {
          status: 302,
          headers: {
            Location: "https://objects.githubusercontent.com/github-production-release-asset/checksums.sha256",
          },
        });
      }
      return new Response(`${validHash}  Laterbox-Universal.apk\n`, { status: 200 });
    }) as typeof fetch;

    const okRes = await fetchLatestRelease();
    assert.equal(okRes.ok, true);
    if (okRes.ok && okRes.latest) {
      assert.equal(okRes.latest.apks[0].sha256, validHash);
    }
    const checksumCalls = seenValid.filter((c) => !c.url.startsWith("https://api.github.com/"));
    assert.equal(checksumCalls.length, 2);
    assert.equal(checksumCalls[0].redirect, "manual");
    assert.equal(checksumCalls[1].redirect, "manual");

    // 2. Redirect to disallowed host is blocked before fetching it
    const seenBlocked: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      seenBlocked.push(url);
      if (url.startsWith("https://api.github.com/")) {
        return new Response(JSON.stringify(makeReleaseJson()), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, {
        status: 302,
        headers: { Location: "https://evil.example.com/checksums.sha256" },
      });
    }) as typeof fetch;

    const blockedRes = await fetchLatestRelease();
    assert.equal(blockedRes.ok, true);
    if (blockedRes.ok && blockedRes.latest) {
      assert.equal(blockedRes.latest.apks[0].sha256, null);
    }
    assert.equal(seenBlocked.some((u) => u.includes("evil.example.com")), false);

    // 3. Redirect loop exceeding max 5 hops stops cleanly
    let hopCount = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://api.github.com/")) {
        return new Response(JSON.stringify(makeReleaseJson()), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      hopCount += 1;
      return new Response(null, {
        status: 302,
        headers: {
          Location: `https://objects.githubusercontent.com/hop-${hopCount}`,
        },
      });
    }) as typeof fetch;

    const loopRes = await fetchLatestRelease();
    assert.equal(loopRes.ok, true);
    if (loopRes.ok && loopRes.latest) {
      assert.equal(loopRes.latest.apks[0].sha256, null);
    }
    assert.equal(hopCount, 6);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("buildReleaseDetailMetadata reserves noindex strictly for confirmed not_found releases", () => {
  const latest = normalizeGitHubRelease(makeMockRawRelease("v1.5.0"));
  const archived = normalizeGitHubRelease(makeMockRawRelease("v1.4.0"));
  assert.ok(latest && archived);

  const latestMeta = buildReleaseDetailMetadata("v1.5.0", {
    ok: true,
    repo: "Adetisola/Laterbox",
    release: latest,
    latest,
  });
  assert.equal(latestMeta.robots, undefined);
  assert.match(String(latestMeta.title), /APK Download & Checksums/);

  const archivedMeta = buildReleaseDetailMetadata("v1.4.0", {
    ok: true,
    repo: "Adetisola/Laterbox",
    release: archived,
    latest,
  });
  assert.equal(archivedMeta.robots, undefined);
  assert.match(String(archivedMeta.title), /Release Notes & Checksums/);

  const notFoundMeta = buildReleaseDetailMetadata("v9.9.9", {
    ok: false,
    repo: "Adetisola/Laterbox",
    kind: "not_found",
    message: "Release v9.9.9 was not found.",
  });
  assert.deepEqual(notFoundMeta.robots, { index: false, follow: false });
  assert.equal(notFoundMeta.title, "Release Not Found");

  for (const kind of ["network", "rate_limited", "invalid"] as const) {
    const transientMeta = buildReleaseDetailMetadata(" v1.5.0 ", {
      ok: false,
      repo: "Adetisola/Laterbox",
      kind,
      message: "Temporary upstream failure.",
    });
    assert.equal(transientMeta.robots, undefined, `expected no robots noindex for ${kind}`);
    assert.equal(transientMeta.title, "Release v1.5.0");
  }

  const blankTagMeta = buildReleaseDetailMetadata("   ", {
    ok: false,
    repo: "Adetisola/Laterbox",
    kind: "network",
    message: "Temporary upstream failure.",
  });
  assert.equal(blankTagMeta.robots, undefined);
  assert.equal(blankTagMeta.title, "Release Unavailable");
});

const SAMPLE_EXPANDED_ASSETS_HTML = `
<div class="Box Box--condensed">
  <ul>
    <li class="Box-row">
      <a href="/Adetisola/Laterbox/releases/download/v1.1.0/Laterbox-ARM64.apk" rel="nofollow">
        <span class="text-bold">Laterbox-ARM64.apk</span>
      </a>
      <span class="color-fg-muted">58.2 MB</span>
    </li>
    <li class="Box-row">
      <a href="/Adetisola/Laterbox/releases/download/v1.1.0/Laterbox-Universal.apk" rel="nofollow">
        <span class="text-bold">Laterbox-Universal.apk</span>
      </a>
      <span class="Truncate-text">sha256:${"1".repeat(64)}</span>
      <span class="color-fg-muted">101.0 MB</span>
    </li>
    <li class="Box-row">
      <a href="/Adetisola/Laterbox/releases/download/v1.1.0/Laterbox-ARM32.apk" rel="nofollow">
        <span class="text-bold">Laterbox-ARM32.apk</span>
      </a>
      <span class="Truncate-text">sha256:${"2".repeat(64)}</span>
      <span class="color-fg-muted">53.1 MB</span>
    </li>
    <li class="Box-row">
      <a href="/Adetisola/Laterbox/releases/download/v1.1.0/Laterbox-ARM32-1.0.9-to-1.1.0.patch" rel="nofollow">
        <span class="text-bold">Laterbox-ARM32-1.0.9-to-1.1.0.patch</span>
      </a>
      <span class="Truncate-text">sha256:${"3".repeat(64)}</span>
      <span class="color-fg-muted">7.54 MB</span>
    </li>
    <li class="Box-row">
      <a href="https://evil.example.com/Adetisola/Laterbox/releases/download/v1.1.0/Laterbox-Evil.apk">
        <span class="text-bold">Laterbox-Evil.apk</span>
      </a>
      <span class="Truncate-text">sha256:${"4".repeat(64)}</span>
      <span class="color-fg-muted">99 MB</span>
    </li>
  </ul>
</div>
`;

const SAMPLE_RELEASES_ATOM_XML = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Release notes from Laterbox</title>
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.0.9</id>
    <updated>2026-12-10T10:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Adetisola/Laterbox/releases/tag/v1.0.9"/>
    <title>Laterbox v1.0.9</title>
    <content type="html">&lt;h2&gt;Highlights&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Older release fix.&lt;/li&gt;&lt;/ul&gt;</content>
  </entry>
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.1.0</id>
    <updated>2026-12-26T00:52:03Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0"/>
    <title>Laterbox v1.1.0</title>
    <content type="html">&lt;h2&gt;Highlights&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;&lt;strong&gt;Watch Party&lt;/strong&gt;: Sync &amp;amp; react with friends&#39; rooms.&lt;/li&gt;&lt;li&gt;Faster startup &amp;amp; playback.&lt;/li&gt;&lt;/ul&gt;&lt;script&gt;alert(1)&lt;/script&gt;</content>
  </entry>
  <entry>
    <id>tag:github.com,2008:Repository/1/invalid</id>
    <updated>2026-12-27T00:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Adetisola/Laterbox/releases/tag/bad..tag"/>
    <title>Invalid Tag</title>
  </entry>
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.0.8</id>
    <updated>2026-12-01T10:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Adetisola/Laterbox/releases/tag/v1.0.8"/>
    <title>Laterbox v1.0.8</title>
    <content type="text">Plain text notes for v1.0.8</content>
  </entry>
</feed>
`;

test("fetchLatestRelease sends If-None-Match and reuses cached response on 304 Not Modified", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  const seenIfNoneMatch: Array<string | null> = [];
  let callCount = 0;

  try {
    globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
      callCount += 1;
      const headers = new Headers(init?.headers);
      seenIfNoneMatch.push(headers.get("if-none-match"));
      if (callCount === 1) {
        return new Response(JSON.stringify(makeMockRawRelease("v1.6.0")), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            ETag: 'W/"rel-1-6-0"',
          },
        });
      }
      return new Response(null, { status: 304 });
    }) as typeof fetch;

    const first = await fetchLatestRelease();
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.latest?.tagName, "v1.6.0");
    }

    const second = await fetchLatestRelease();
    assert.equal(second.ok, true);
    if (second.ok) {
      assert.equal(second.latest?.tagName, "v1.6.0");
    }

    assert.deepEqual(seenIfNoneMatch, [null, 'W/"rel-1-6-0"']);
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("fetchLatestRelease serves LKG stale cache on 403 rate limit and 429", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  let phase: "ok" | "403" | "429" | "503" | "network" = "ok";

  try {
    globalThis.fetch = (async () => {
      if (phase === "ok") {
        return new Response(JSON.stringify(makeMockRawRelease("v1.7.0")), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            ETag: '"etag-1-7-0"',
          },
        });
      }
      if (phase === "403") {
        return new Response("API rate limit exceeded", {
          status: 403,
          headers: { "x-ratelimit-remaining": "0" },
        });
      }
      if (phase === "429") {
        return new Response("Too many requests", { status: 429 });
      }
      if (phase === "503") {
        return new Response("Service unavailable", { status: 503 });
      }
      throw new TypeError("fetch failed");
    }) as typeof fetch;

    const seeded = await fetchLatestRelease();
    assert.equal(seeded.ok, true);
    if (seeded.ok) assert.equal(seeded.latest?.tagName, "v1.7.0");

    for (const nextPhase of ["403", "429", "503", "network"] as const) {
      phase = nextPhase;
      const res = await fetchLatestRelease();
      assert.equal(res.ok, true, `expected LKG cache on ${nextPhase}`);
      if (res.ok) {
        assert.equal(res.latest?.tagName, "v1.7.0");
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("cold-start rate limit falls back to GitHub web redirect, expanded_assets, and Atom without digest bleed", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  const seenUrls: string[] = [];
  const seenApiIfNoneMatch: Array<string | null> = [];
  let apiRecovered = false;

  try {
    globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      seenUrls.push(url);
      if (url.startsWith("https://api.github.com/")) {
        seenApiIfNoneMatch.push(new Headers(init?.headers).get("if-none-match"));
        if (!apiRecovered) {
          return new Response("rate limited", {
            status: 403,
            headers: { "x-ratelimit-remaining": "0" },
          });
        }
        return new Response(JSON.stringify(makeMockRawRelease("v1.1.0")), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"api-1-1-0"' },
        });
      }
      if (url === "https://github.com/Adetisola/Laterbox/releases/latest") {
        assert.equal(init?.redirect, "manual");
        return new Response(null, {
          status: 302,
          headers: {
            Location: "https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0",
          },
        });
      }
      if (url === "https://github.com/Adetisola/Laterbox/releases/expanded_assets/v1.1.0") {
        return new Response(SAMPLE_EXPANDED_ASSETS_HTML, {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      if (url === "https://github.com/Adetisola/Laterbox/releases.atom") {
        return new Response(SAMPLE_RELEASES_ATOM_XML, {
          status: 200,
          headers: { "Content-Type": "application/atom+xml" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const fallback = await fetchLatestRelease();
    assert.equal(fallback.ok, true);
    if (fallback.ok) {
      assert.ok(fallback.latest);
      assert.equal(fallback.latest.tagName, "v1.1.0");
      assert.equal(fallback.latest.version, "1.1.0");
      assert.equal(fallback.latest.title, "Laterbox v1.1.0");
      assert.equal(fallback.latest.publishedAt, "2026-12-26T00:52:03Z");
      assert.ok(fallback.latest.notesMarkdown.includes("Watch Party"));
      assert.ok(fallback.latest.notesMarkdown.includes("Sync & react with friends' rooms."));
      assert.ok(!fallback.latest.notesMarkdown.includes("<script"));
      assert.ok(!fallback.latest.notesMarkdown.includes("alert(1)"));
      assert.deepEqual(
        fallback.latest.apks.map((a) => a.key),
        ["universal", "arm64", "arm32"]
      );
      const universal = fallback.latest.apks.find((a) => a.key === "universal");
      const arm64 = fallback.latest.apks.find((a) => a.key === "arm64");
      const arm32 = fallback.latest.apks.find((a) => a.key === "arm32");
      assert.equal(universal?.sha256, "1".repeat(64));
      assert.equal(universal?.sizeBytes, Math.round(101.0 * 1024 * 1024));
      // ARM64 row has no digest in fixture; must stay null and never bleed from Universal
      assert.equal(arm64?.sha256, null);
      assert.equal(arm64?.sizeBytes, Math.round(58.2 * 1024 * 1024));
      assert.equal(arm32?.sha256, "2".repeat(64));
    }

    // Fallback must NOT poison the api.github.com ETag cache
    apiRecovered = true;
    const recovered = await fetchLatestRelease();
    assert.equal(recovered.ok, true);
    assert.deepEqual(seenApiIfNoneMatch, [null, null]);
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("fetchReleaseByTag rate-limited fallback handles expanded_assets 404 (uppercase->lowercase) and 200", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    const requestedTags: string[] = [];
    globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", {
          status: 403,
          headers: { "x-ratelimit-remaining": "0" },
        });
      }
      if (url === "https://github.com/Adetisola/Laterbox/releases/latest") {
        assert.equal(init?.redirect, "manual");
        return new Response(null, {
          status: 302,
          headers: {
            Location: "https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0",
          },
        });
      }
      if (url.includes("/releases/expanded_assets/")) {
        const tag = url.split("/").pop() || "";
        requestedTags.push(tag);
        if (tag === "v1.1.0") {
          return new Response(SAMPLE_EXPANDED_ASSETS_HTML, { status: 200 });
        }
        return new Response("Not Found", { status: 404 });
      }
      if (url === "https://github.com/Adetisola/Laterbox/releases.atom") {
        return new Response(SAMPLE_RELEASES_ATOM_XML, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    // Uppercase V1.1.0 -> expanded_assets 404 -> falls back to lowercase v1.1.0 -> 200
    const found = await fetchReleaseByTag("V1.1.0");
    assert.equal(found.ok, true);
    if (found.ok) {
      assert.equal(found.release.tagName, "v1.1.0");
      assert.equal(found.latest?.tagName, "v1.1.0");
      assert.equal(canDownloadReleaseApks(found.release.tagName, found.latest?.tagName), true);
    }
    assert.ok(requestedTags.includes("V1.1.0"));
    assert.ok(requestedTags.includes("v1.1.0"));

    // Truly missing tag -> returns not_found
    const missing = await fetchReleaseByTag("v9.9.9");
    assert.equal(missing.ok, false);
    if (!missing.ok) {
      assert.equal(missing.kind, "not_found");
    }
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("fetchChangelogPage and fetchSitemapReleaseEntries fall back to releases.atom when rate limited", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", {
          status: 429,
        });
      }
      if (url === "https://github.com/Adetisola/Laterbox/releases.atom") {
        return new Response(SAMPLE_RELEASES_ATOM_XML, {
          status: 200,
          headers: { "Content-Type": "application/atom+xml" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const page1 = await fetchChangelogPage(1, 2);
    assert.equal(page1.ok, true);
    if (page1.ok) {
      assert.deepEqual(
        page1.releases.map((r) => r.tagName),
        ["v1.1.0", "v1.0.9"]
      );
      assert.equal(page1.hasNextPage, true);
      assert.equal(page1.hasPrevPage, false);
      assert.equal(page1.totalPages, 2);
    }

    const page2 = await fetchChangelogPage(2, 2);
    assert.equal(page2.ok, true);
    if (page2.ok) {
      assert.deepEqual(
        page2.releases.map((r) => r.tagName),
        ["v1.0.8"]
      );
      assert.equal(page2.hasNextPage, false);
      assert.equal(page2.hasPrevPage, true);
      assert.equal(page2.totalPages, 2);
    }

    const sitemap = await fetchSitemapReleaseEntries(2);
    assert.deepEqual(sitemap, [
      { tagName: "v1.1.0", publishedAt: "2026-12-26T00:52:03Z" },
      { tagName: "v1.0.9", publishedAt: "2026-12-10T10:00:00Z" },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("buildGitHubHeaders falls back to GITHUB_TOKEN when GITHUB_RELEASE_READ_TOKEN is unset", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  const savedReadToken = process.env.GITHUB_RELEASE_READ_TOKEN;
  const savedGitHubToken = process.env.GITHUB_TOKEN;
  const seenAuth: Array<string | null> = [];

  try {
    delete process.env.GITHUB_RELEASE_READ_TOKEN;
    process.env.GITHUB_TOKEN = "ghp_fallback_token";

    globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
      seenAuth.push(new Headers(init?.headers).get("authorization"));
      return new Response(JSON.stringify(makeMockRawRelease("v1.8.0")), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const res1 = await fetchLatestRelease();
    assert.equal(res1.ok, true);

    process.env.GITHUB_RELEASE_READ_TOKEN = "ghp_primary_token";
    const res2 = await fetchLatestRelease();
    assert.equal(res2.ok, true);

    assert.deepEqual(seenAuth, [
      "Bearer ghp_fallback_token",
      "Bearer ghp_primary_token",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (savedReadToken === undefined) delete process.env.GITHUB_RELEASE_READ_TOKEN;
    else process.env.GITHUB_RELEASE_READ_TOKEN = savedReadToken;
    if (savedGitHubToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = savedGitHubToken;
    __resetReleaseFallbackCachesForTest();
  }
});
