import assert from "node:assert/strict";
import test from "node:test";
import {
  __resetReleaseFallbackCachesForTest,
  __setCacheLoaderWrapperForTest,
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

const SAMPLE_RELEASE_TAG_PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta property="og:title" content="Release Laterbox v1.1.0 · Adetisola/Laterbox" />
</head>
<body>
  <main>
    <div class="Box-body">
      <div class="d-flex flex-items-center">
        <h1 data-view-component="true" class="d-inline mr-3">Laterbox v1.1.0</h1>
        <span class="Label Label--success Label--large">Latest</span>
      </div>
      <relative-time datetime="2026-12-26T00:52:03Z">Dec 26, 2026</relative-time>
      <div class="markdown-body my-3">
        <h2>Highlights</h2>
        <div><ul><li><strong>Watch Party</strong>: Sync &amp; react with friends.</li><li>Fixed pre-release crash banner wording (<span class="Label">Pre-release</span>).</li></ul></div>
      </div>
    </div>
  </main>
</body>
</html>`;

const SAMPLE_PRERELEASE_TAG_PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<body>
  <main>
    <div class="Box-body">
      <h1 data-view-component="true">Laterbox v2.0.0-beta.1</h1>
      <span class="Label Label--warning Label--large">Pre-release</span>
      <relative-time datetime="2026-12-30T10:00:00Z">Dec 30, 2026</relative-time>
      <div class="markdown-body my-3"><p>Beta test build.</p></div>
    </div>
  </main>
</body>
</html>`;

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
      if (url === "https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0") {
        assert.equal(init?.redirect, "manual");
        return new Response(SAMPLE_RELEASE_TAG_PAGE_HTML, { status: 200 });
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
      // Mentioning Pre-release inside markdown-body must NOT reject a stable release
      assert.ok(found.release.notesMarkdown.includes("Fixed pre-release crash banner wording"));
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
      assert.equal(page1.hasNextPage, false);
      assert.equal(page1.hasPrevPage, false);
      assert.equal(page1.totalPages, null);
    }

    // Page > 1 has no Atom equivalent and no LKG -> cleanly returns rate_limited error
    const page2 = await fetchChangelogPage(2, 2);
    assert.equal(page2.ok, false);
    if (!page2.ok) {
      assert.equal(page2.kind, "rate_limited");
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

test("expanded_assets HTTP 200 unrecognized HTML preserves rate_limited error (never not_found) and missing size markup still loads APK", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    // 1. Unrecognized 200 HTML -> preserves rate_limited and omits robots noindex
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", { status: 429 });
      }
      if (url.includes("/releases/expanded_assets/")) {
        return new Response("<html><body>Challenge or layout change</body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const unrecognized = await fetchReleaseByTag("v1.1.0");
    assert.equal(unrecognized.ok, false);
    if (!unrecognized.ok) {
      assert.equal(unrecognized.kind, "rate_limited");
    }
    const meta = buildReleaseDetailMetadata("v1.1.0", unrecognized);
    assert.equal(meta.robots, undefined);

    // 2. Valid APK download row without size span -> still loads on web fallback with Unknown size
    __resetReleaseFallbackCachesForTest();
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", { status: 429 });
      }
      if (url.includes("/releases/expanded_assets/v1.1.0")) {
        return new Response(
          `<ul><li><a href="/Adetisola/Laterbox/releases/download/v1.1.0/Laterbox-Universal.apk">Laterbox-Universal.apk</a><span>sha256:${"a".repeat(64)}</span></li></ul>`,
          { status: 200 }
        );
      }
      if (url === "https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0") {
        return new Response(SAMPLE_RELEASE_TAG_PAGE_HTML, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const noSize = await fetchReleaseByTag("v1.1.0");
    assert.equal(noSize.ok, true);
    if (noSize.ok) {
      assert.equal(noSize.release.apks.length, 1);
      assert.equal(noSize.release.apks[0].sizeBytes, 0);
      assert.equal(noSize.release.apks[0].sizeFormatted, "Unknown size");
      assert.equal(noSize.release.apks[0].sha256, "a".repeat(64));
    }
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("release tag page HTTP 200 login HTML preserves the upstream rate limit", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async (input) => {
      const url = input.toString();
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", { status: 429 });
      }
      if (url.endsWith("/releases/expanded_assets/v1.1.0")) {
        return new Response(SAMPLE_EXPANDED_ASSETS_HTML);
      }
      if (url.endsWith("/releases/tag/v1.1.0")) {
        return new Response(
          '<html><head><meta property="og:title" content="Sign in to GitHub"></head>' +
            '<body><main><h1 data-view-component="true">Sign in to GitHub</h1></main></body></html>',
          { status: 200, headers: { "Content-Type": "text/html" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await fetchReleaseByTag("v1.1.0");
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.kind, "rate_limited");
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("HTTP 404 evicts tag and latest web fallback releases before the next 429", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    let apiStatus = 429;
    let webReleaseExists = true;
    globalThis.fetch = async (input) => {
      const url = input.toString();
      if (url.startsWith("https://api.github.com/")) {
        return new Response(null, { status: apiStatus });
      }
      if (!webReleaseExists) return new Response(null, { status: 503 });
      if (url.endsWith("/releases/latest")) {
        return new Response(null, {
          status: 302,
          headers: { Location: "https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0" },
        });
      }
      if (url.endsWith("/releases/expanded_assets/v1.1.0")) {
        return new Response(SAMPLE_EXPANDED_ASSETS_HTML);
      }
      if (url.endsWith("/releases/tag/v1.1.0")) {
        return new Response(SAMPLE_RELEASE_TAG_PAGE_HTML);
      }
      return new Response(null, { status: 404 });
    };

    const seeded = await fetchReleaseByTag("v1.1.0");
    assert.equal(seeded.ok && seeded.release.tagName, "v1.1.0");
    assert.equal(seeded.ok && seeded.latest?.tagName, "v1.1.0");

    apiStatus = 404;
    webReleaseExists = false;
    const removed = await fetchReleaseByTag("v1.1.0");
    assert.equal(!removed.ok && removed.kind, "not_found");
    const noLatest = await fetchLatestRelease();
    assert.equal(noLatest.ok && noLatest.latest, null);

    apiStatus = 429;
    const tagAfterDelete = await fetchReleaseByTag("v1.1.0");
    assert.equal(!tagAfterDelete.ok && tagAfterDelete.kind, "rate_limited");
    const latestAfterDelete = await fetchLatestRelease();
    assert.equal(!latestAfterDelete.ok && latestAfterDelete.kind, "rate_limited");
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("latest HTTP 404 evicts the API release list used by rate-limit fallback", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    let latestStatus = 200;
    globalThis.fetch = async (input) => {
      const url = input.toString();
      if (url.startsWith("https://api.github.com/") && url.endsWith("/releases/latest")) {
        return latestStatus === 200
          ? Response.json(makeMockRawRelease("v1.2.0", false))
          : new Response(null, { status: latestStatus });
      }
      if (url.endsWith("/releases?per_page=10&page=1")) {
        return Response.json([makeMockRawRelease("v1.1.0")]);
      }
      return new Response(null, { status: 404 });
    };

    const seeded = await fetchLatestRelease();
    assert.equal(seeded.ok && seeded.latest?.tagName, "v1.1.0");

    latestStatus = 404;
    const removed = await fetchLatestRelease();
    assert.equal(removed.ok && removed.latest, null);

    latestStatus = 429;
    const afterDelete = await fetchLatestRelease();
    assert.equal(!afterDelete.ok && afterDelete.kind, "rate_limited");
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("HTTP 404 evicts LKG cache (200 -> 404 -> 429) and stale LKG expires after 1 hour", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  let nowMs = Date.parse("2026-12-31T12:00:00Z");
  Date.now = () => nowMs;

  try {
    let phase: "200" | "404" | "429" = "200";
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/releases/tags/v1.9.0")) {
        if (phase === "200") {
          return new Response(JSON.stringify(makeMockRawRelease("v1.9.0")), {
            status: 200,
            headers: { "Content-Type": "application/json", ETag: '"etag-1-9-0"' },
          });
        }
        if (phase === "404") {
          return new Response("Not Found", { status: 404 });
        }
        return new Response("rate limited", { status: 429 });
      }
      if (url.endsWith("/releases/latest")) {
        return new Response("rate limited", { status: 429 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    // 200 -> seeds LKG
    const seeded = await fetchReleaseByTag("v1.9.0");
    assert.equal(seeded.ok, true);

    // 404 -> evicts LKG
    phase = "404";
    const removed = await fetchReleaseByTag("v1.9.0");
    assert.equal(removed.ok, false);
    if (!removed.ok) assert.equal(removed.kind, "not_found");

    // 429 -> must NOT resurrect v1.9.0 from LKG
    phase = "429";
    const afterDelete = await fetchReleaseByTag("v1.9.0");
    assert.equal(afterDelete.ok, false);
    if (!afterDelete.ok) assert.equal(afterDelete.kind, "not_found");

    // Stale LKG expiration (> 1h)
    __resetReleaseFallbackCachesForTest();
    let latestPhase: "200" | "429" = "200";
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/releases/latest")) {
        if (latestPhase === "200") {
          return new Response(JSON.stringify(makeMockRawRelease("v1.9.1")), {
            status: 200,
            headers: { "Content-Type": "application/json", ETag: '"etag-1-9-1"' },
          });
        }
        return new Response("rate limited", { status: 429 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    assert.equal((await fetchLatestRelease()).ok, true);
    latestPhase = "429";
    // Within 1 hour -> LKG served
    nowMs += 59 * 60 * 1000;
    const withinHour = await fetchLatestRelease();
    assert.equal(withinHour.ok, true);
    if (withinHour.ok) assert.equal(withinHour.latest?.tagName, "v1.9.1");

    // Past 1 hour -> LKG expired and NOT served
    nowMs += 2 * 60 * 1000;
    const expired = await fetchLatestRelease();
    assert.equal(expired.ok, false);
    if (!expired.ok) assert.equal(expired.kind, "rate_limited");
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    __resetReleaseFallbackCachesForTest();
  }
});

test("lowercase GITHUB_DISTRIBUTION_REPO matches canonical Adetisola/Laterbox links while keeping tag case strict", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  const savedRepo = process.env.GITHUB_DISTRIBUTION_REPO;

  try {
    process.env.GITHUB_DISTRIBUTION_REPO = "adetisola/laterbox";

    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", { status: 429 });
      }
      if (url === "https://github.com/adetisola/laterbox/releases/latest") {
        return new Response(null, {
          status: 302,
          headers: {
            Location: "https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0",
          },
        });
      }
      if (url === "https://github.com/adetisola/laterbox/releases/expanded_assets/v1.1.0") {
        return new Response(SAMPLE_EXPANDED_ASSETS_HTML, { status: 200 });
      }
      if (url === "https://github.com/adetisola/laterbox/releases/expanded_assets/V1.2.3") {
        // Contains only lowercase v1.2.3 download link -> must NOT match uppercase V1.2.3
        return new Response(
          `<ul><li><a href="/Adetisola/Laterbox/releases/download/v1.2.3/Laterbox-Universal.apk">Laterbox-Universal.apk</a><span>100 MB</span></li></ul>`,
          { status: 200 }
        );
      }
      if (url === "https://github.com/adetisola/laterbox/releases.atom") {
        return new Response(SAMPLE_RELEASES_ATOM_XML, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const latest = await fetchLatestRelease();
    assert.equal(latest.ok, true);
    if (latest.ok) {
      assert.equal(latest.latest?.tagName, "v1.1.0");
      assert.equal(latest.latest?.apks.length, 3);
      assert.ok(latest.latest?.notesMarkdown.includes("Watch Party"));
    }

    // Strict tag casing: requesting V1.2.3 must NOT accept v1.2.3 asset links
    const mismatch = await fetchReleaseByTag("V1.2.3");
    assert.equal(mismatch.ok, false);
    if (!mismatch.ok) {
      assert.equal(mismatch.kind, "rate_limited");
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (savedRepo === undefined) delete process.env.GITHUB_DISTRIBUTION_REPO;
    else process.env.GITHUB_DISTRIBUTION_REPO = savedRepo;
    __resetReleaseFallbackCachesForTest();
  }
});

test("fetchChangelogPage prefers fresh LKG API listing over Atom on 429 and rejects HTML 200 Atom bodies", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    let rateLimited = false;
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.github.com/")) {
        if (rateLimited) {
          return new Response("rate limited", { status: 429 });
        }
        return new Response(
          JSON.stringify([makeMockRawRelease("v1.3.0"), makeMockRawRelease("v1.2.0")]),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              Link: '<https://api.github.com/repos/Adetisola/Laterbox/releases?per_page=15&page=2>; rel="next", <https://api.github.com/repos/Adetisola/Laterbox/releases?per_page=15&page=5>; rel="last"',
            },
          }
        );
      }
      if (url.endsWith("/releases.atom")) {
        return new Response("<!DOCTYPE html><html><body>Not Atom</body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const healthy = await fetchChangelogPage(1, 15);
    assert.equal(healthy.ok, true);
    if (healthy.ok) assert.equal(healthy.totalPages, 5);

    // On 429, complete LKG API listing (totalPages: 5) wins over Atom
    rateLimited = true;
    const fromLkg = await fetchChangelogPage(1, 15);
    assert.equal(fromLkg.ok, true);
    if (fromLkg.ok) {
      assert.equal(fromLkg.totalPages, 5);
      assert.equal(fromLkg.hasNextPage, true);
      assert.deepEqual(fromLkg.releases.map((r) => r.tagName), ["v1.3.0", "v1.2.0"]);
    }

    // Cold 429 + unrecognized HTML 200 on releases.atom -> rejected cleanly (not cached as [])
    __resetReleaseFallbackCachesForTest();
    const htmlAtomChangelog = await fetchChangelogPage(1, 15);
    assert.equal(htmlAtomChangelog.ok, false);
    if (!htmlAtomChangelog.ok) assert.equal(htmlAtomChangelog.kind, "rate_limited");

    const htmlAtomSitemap = await fetchSitemapReleaseEntries(50);
    assert.deepEqual(htmlAtomSitemap, []);
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("unstable_cache wrapper never caches degraded fallback results and recovers immediately when API returns 200", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  const store = new Map<string, unknown>();
  __setCacheLoaderWrapperForTest(<Args extends unknown[], Result>(
    fn: (...args: Args) => Promise<Result>,
    keyParts: string[]
  ) => {
    return async (...args: Args): Promise<Result> => {
      const key = JSON.stringify({ keyParts, args });
      if (store.has(key)) {
        return store.get(key) as Result;
      }
      const value = await fn(...args);
      store.set(key, value);
      return value;
    };
  });

  try {
    let apiHealthy = false;
    let expandedCalls = 0;
    let atomCalls = 0;

    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.github.com/")) {
        if (!apiHealthy) {
          return new Response("rate limited", { status: 429 });
        }
        if (url.includes("/releases/latest")) {
          return new Response(JSON.stringify(makeMockRawRelease("v1.2.0")), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify([makeMockRawRelease("v1.2.0"), makeMockRawRelease("v1.1.0")]),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              Link: '<https://api.github.com/repos/Adetisola/Laterbox/releases?per_page=15&page=3>; rel="last"',
            },
          }
        );
      }
      if (url === "https://github.com/Adetisola/Laterbox/releases/latest") {
        return new Response(null, {
          status: 302,
          headers: {
            Location: "https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0",
          },
        });
      }
      if (url.includes("/releases/expanded_assets/v1.1.0")) {
        expandedCalls += 1;
        return new Response(SAMPLE_EXPANDED_ASSETS_HTML, { status: 200 });
      }
      if (url.endsWith("/releases.atom")) {
        atomCalls += 1;
        return new Response(SAMPLE_RELEASES_ATOM_XML, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    // During outage, fallbacks succeed and are cached in short-lived webFallbackCache
    const fb1 = await fetchLatestRelease();
    const fb2 = await fetchLatestRelease();
    assert.equal(fb1.ok && fb1.latest?.tagName, "v1.1.0");
    assert.equal(fb2.ok && fb2.latest?.tagName, "v1.1.0");
    assert.equal(expandedCalls, 1);

    const clFb = await fetchChangelogPage(1, 15);
    assert.equal(clFb.ok && clFb.totalPages, null);
    const smFb = await fetchSitemapReleaseEntries(50);
    assert.ok(smFb.length > 0);
    assert.equal(atomCalls, 1);
    // Nothing degraded was stored inside simulated unstable_cache
    assert.equal(store.size, 0);

    // Once API recovers, next call immediately returns healthy v1.2.0 and caches it
    apiHealthy = true;
    const recoveredLatest = await fetchLatestRelease();
    assert.equal(recoveredLatest.ok && recoveredLatest.latest?.tagName, "v1.2.0");
    const recoveredChangelog = await fetchChangelogPage(1, 15);
    assert.equal(recoveredChangelog.ok && recoveredChangelog.totalPages, 3);
    const recoveredSitemap = await fetchSitemapReleaseEntries(50);
    assert.deepEqual(
      recoveredSitemap.map((e) => e.tagName),
      ["v1.2.0", "v1.1.0"]
    );
    assert.equal(store.size, 3);
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("malformed 200 JSON ({} or non-array) never overwrites valid LKG entry or ETag", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  const seenIfNoneMatch: Array<string | null> = [];

  try {
    let phase: "valid" | "malformed" | "429" = "valid";
    globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
      seenIfNoneMatch.push(new Headers(init?.headers).get("if-none-match"));
      if (phase === "valid") {
        return new Response(JSON.stringify(makeMockRawRelease("v1.8.5")), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"good-etag"' },
        });
      }
      if (phase === "malformed") {
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"bad-etag"' },
        });
      }
      return new Response("rate limited", { status: 429 });
    }) as typeof fetch;

    const first = await fetchLatestRelease();
    assert.equal(first.ok && first.latest?.tagName, "v1.8.5");

    phase = "malformed";
    const bad = await fetchLatestRelease();
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.equal(bad.kind, "invalid");

    phase = "429";
    const after429 = await fetchLatestRelease();
    assert.equal(after429.ok && after429.latest?.tagName, "v1.8.5");
    // The 429 call must still have sent the original valid ETag, never "bad-etag"
    assert.deepEqual(seenIfNoneMatch, [null, '"good-etag"', '"good-etag"']);

    // Also verify list endpoint rejects non-array 200 without overwriting valid LKG
    __resetReleaseFallbackCachesForTest();
    let listPhase: "valid" | "malformed" | "429" = "valid";
    globalThis.fetch = (async () => {
      if (listPhase === "valid") {
        return new Response(JSON.stringify([makeMockRawRelease("v1.8.6")]), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"list-etag"' },
        });
      }
      if (listPhase === "malformed") {
        return new Response(JSON.stringify({ message: "unexpected object" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("rate limited", { status: 429 });
    }) as typeof fetch;

    const listOk = await fetchChangelogPage(1, 15);
    assert.equal(listOk.ok && listOk.releases[0]?.tagName, "v1.8.6");
    listPhase = "malformed";
    const listBad = await fetchChangelogPage(1, 15);
    assert.equal(listBad.ok, false);
    if (!listBad.ok) assert.equal(listBad.kind, "invalid");
    listPhase = "429";
    const listRecovered = await fetchChangelogPage(1, 15);
    assert.equal(listRecovered.ok && listRecovered.releases[0]?.tagName, "v1.8.6");
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("release tag page fallback rejects prereleases, fails closed when unavailable, and enriches older tags missing from Atom", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", { status: 429 });
      }
      // Prerelease tag
      if (url.includes("/releases/expanded_assets/V2.0.0-beta.1")) {
        return new Response(
          `<ul><li><a href="/Adetisola/Laterbox/releases/download/V2.0.0-beta.1/Laterbox-Universal.apk">Laterbox-Universal.apk</a><span>90 MB</span></li></ul>`,
          { status: 200 }
        );
      }
      if (url.endsWith("/releases/tag/V2.0.0-beta.1")) {
        return new Response(SAMPLE_PRERELEASE_TAG_PAGE_HTML, { status: 200 });
      }
      // Lowercase version exists as stable — must NOT be fallen back to for prerelease V2.0.0-beta.1
      if (url.includes("/releases/expanded_assets/v2.0.0-beta.1")) {
        throw new Error("Should not fall back to lowercase for a confirmed prerelease");
      }
      // Older stable release v1.0.87 absent from Atom
      if (url.includes("/releases/expanded_assets/v1.0.87")) {
        return new Response(
          `<ul><li><a href="/Adetisola/Laterbox/releases/download/v1.0.87/Laterbox-Universal.apk">Laterbox-Universal.apk</a><span>95.5 MB</span></li></ul>`,
          { status: 200 }
        );
      }
      if (url.endsWith("/releases/tag/v1.0.87")) {
        return new Response(
          `<!DOCTYPE html><html><body><main>
            <h1 data-view-component="true">Laterbox v1.0.87 — Offline Stability</h1>
            <relative-time datetime="2026-10-15T08:30:00Z">Oct 15, 2026</relative-time>
            <div class="markdown-body"><h2>Fixes</h2><ul><li>Restored background downloads.</li></ul></div>
          </main></body></html>`,
          { status: 200 }
        );
      }
      // Tag page unavailable for v1.0.86
      if (url.includes("/releases/expanded_assets/v1.0.86")) {
        return new Response(
          `<ul><li><a href="/Adetisola/Laterbox/releases/download/v1.0.86/Laterbox-Universal.apk">Laterbox-Universal.apk</a><span>94.0 MB</span></li></ul>`,
          { status: 200 }
        );
      }
      if (url.endsWith("/releases/tag/v1.0.86")) {
        return new Response("Internal Error", { status: 500 });
      }
      if (url.endsWith("/releases.atom")) {
        return new Response(SAMPLE_RELEASES_ATOM_XML, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const pre = await fetchReleaseByTag("V2.0.0-beta.1");
    assert.equal(pre.ok, false);
    if (!pre.ok) assert.equal(pre.kind, "not_found");

    const older = await fetchReleaseByTag("v1.0.87");
    assert.equal(older.ok, true);
    if (older.ok) {
      assert.equal(older.release.title, "Laterbox v1.0.87 — Offline Stability");
      assert.equal(older.release.publishedAt, "2026-10-15T08:30:00Z");
      assert.ok(older.release.notesMarkdown.includes("Restored background downloads."));
    }

    const unverified = await fetchReleaseByTag("v1.0.86");
    assert.equal(unverified.ok, false);
    if (!unverified.ok) assert.equal(unverified.kind, "rate_limited");
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("Atom fallback filters out prerelease and debug tags in changelog and sitemap", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  const mixedAtom = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Release notes</title>
  <entry>
    <updated>2026-12-30T00:00:00Z</updated>
    <link rel="alternate" href="https://github.com/Adetisola/Laterbox/releases/tag/v1.2.0-beta.1"/>
    <title>Beta</title>
  </entry>
  <entry>
    <updated>2026-12-29T00:00:00Z</updated>
    <link rel="alternate" href="https://github.com/Adetisola/Laterbox/releases/tag/v1.2.0-alpha"/>
    <title>Alpha</title>
  </entry>
  <entry>
    <updated>2026-12-28T00:00:00Z</updated>
    <link rel="alternate" href="https://github.com/Adetisola/Laterbox/releases/tag/v1.2.0-rc.1"/>
    <title>RC</title>
  </entry>
  <entry>
    <updated>2026-12-27T00:00:00Z</updated>
    <link rel="alternate" href="https://github.com/Adetisola/Laterbox/releases/tag/debug-20261227"/>
    <title>Debug</title>
  </entry>
  <entry>
    <updated>2026-12-26T00:00:00Z</updated>
    <link rel="alternate" href="https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0-debug"/>
    <title>Debug 2</title>
  </entry>
  <entry>
    <updated>2026-12-25T00:00:00Z</updated>
    <link rel="alternate" href="https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0"/>
    <title>Laterbox v1.1.0</title>
  </entry>
</feed>`;

  try {
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", { status: 429 });
      }
      if (url.endsWith("/releases.atom")) {
        return new Response(mixedAtom, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const cl = await fetchChangelogPage(1, 15);
    assert.equal(cl.ok, true);
    if (cl.ok) {
      assert.deepEqual(cl.releases.map((r) => r.tagName), ["v1.1.0"]);
    }
    const sm = await fetchSitemapReleaseEntries(50);
    assert.deepEqual(sm.map((e) => e.tagName), ["v1.1.0"]);
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("gitHubApiCache key is scoped by token SHA-256 hash prefix so token rotation isolates ETag and LKG", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  const savedReadToken = process.env.GITHUB_RELEASE_READ_TOKEN;
  const savedGitHubToken = process.env.GITHUB_TOKEN;
  const calls: Array<{ auth: string | null; ifNoneMatch: string | null }> = [];

  try {
    delete process.env.GITHUB_RELEASE_READ_TOKEN;
    process.env.GITHUB_TOKEN = "token_one_secret";

    let phase: "seed" | "rotated_429" = "seed";
    globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (!url.startsWith("https://api.github.com/")) {
        return new Response("Not Found", { status: 404 });
      }
      const headers = new Headers(init?.headers);
      calls.push({
        auth: headers.get("authorization"),
        ifNoneMatch: headers.get("if-none-match"),
      });
      if (phase === "seed") {
        return new Response(JSON.stringify(makeMockRawRelease("v1.8.0")), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"token-one-etag"' },
        });
      }
      return new Response("rate limited", { status: 429 });
    }) as typeof fetch;

    const first = await fetchLatestRelease();
    assert.equal(first.ok && first.latest?.tagName, "v1.8.0");

    // Rotate token in-process -> must NOT send token_one's ETag or reuse its LKG
    process.env.GITHUB_TOKEN = "token_two_secret";
    phase = "rotated_429";
    const rotated = await fetchLatestRelease();
    assert.equal(rotated.ok, false);
    if (!rotated.ok) assert.equal(rotated.kind, "rate_limited");

    assert.deepEqual(calls, [
      { auth: "Bearer token_one_secret", ifNoneMatch: null },
      { auth: "Bearer token_two_secret", ifNoneMatch: null },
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

test("primary cache stores confirmed not_found without throwing and enforces 1h max age across all loaders", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const nowMs = Date.parse("2026-12-31T12:00:00Z");
  Date.now = () => nowMs;

  const store = new Map<string, unknown>();
  const thrownKeys: string[] = [];
  __setCacheLoaderWrapperForTest(<Args extends unknown[], Result>(
    fn: (...args: Args) => Promise<Result>,
    keyParts: string[]
  ) => {
    return async (...args: Args): Promise<Result> => {
      const key = JSON.stringify({ keyParts, args });
      try {
        const value = await fn(...args);
        store.set(key, value);
        return value;
      } catch (err) {
        thrownKeys.push(key);
        if (store.has(key)) {
          // Simulate Next.js unstable_cache serving stale entry when revalidation throws
          return store.get(key) as Result;
        }
        throw err;
      }
    };
  });

  try {
    // 1. Confirmed 404 is returned as a cached value (does NOT throw inside unstable_cache),
    // overwriting the previously cached deleted tag.
    let tagStatus: 200 | 404 | 429 = 200;
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = input.toString();
      if (url.includes("/releases/tags/v2.0.0")) {
        if (tagStatus === 200) {
          return Response.json(makeMockRawRelease("v2.0.0"));
        }
        return new Response("missing or limited", { status: tagStatus });
      }
      if (url.endsWith("/releases/latest")) {
        return Response.json(makeMockRawRelease("v2.1.0"));
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const seededTag = await fetchReleaseByTag("v2.0.0");
    assert.equal(seededTag.ok && seededTag.release.tagName, "v2.0.0");

    tagStatus = 404;
    const deletedTag = await fetchReleaseByTag("v2.0.0");
    assert.equal(!deletedTag.ok && deletedTag.kind, "not_found");
    // Must NOT have thrown inside the primary cache loader
    const tagCacheKey = JSON.stringify({
      keyParts: ["laterbox-release-by-tag-v1"],
      args: ["Adetisola/Laterbox", "v2.0.0"],
    });
    assert.equal(thrownKeys.includes(tagCacheKey), false);
    const storedNotFound = store.get(tagCacheKey) as { status?: string; httpNotFound?: boolean };
    assert.equal(storedNotFound?.status, "not_found");
    assert.equal(storedNotFound?.httpNotFound, true);

    // Even when subsequent upstream call returns 429, cached not_found is served (not stale v2.0.0)
    tagStatus = 429;
    const afterDelete429 = await fetchReleaseByTag("v2.0.0");
    assert.equal(!afterDelete429.ok && afterDelete429.kind, "not_found");

    // 2. Entries older than MAX_STALE_LKG_AGE_MS (1h) are bypassed across all 4 loaders
    __resetReleaseFallbackCachesForTest();
    store.clear();
    thrownKeys.length = 0;
    const staleFetchedAtMs = nowMs - (60 * 60 * 1000 + 1000);
    __setCacheLoaderWrapperForTest(<Args extends unknown[], Result>(
      _fn: (...args: Args) => Promise<Result>,
      keyParts: string[]
    ) => {
      return async (...args: Args): Promise<Result> => {
        const key = keyParts[0];
        if (key === "laterbox-latest-release-v1") {
          return {
            status: "ok",
            fetchedAtMs: staleFetchedAtMs,
            value: { ok: true, repo: args[0], latest: normalizeGitHubRelease(makeMockRawRelease("v1.0.1")) },
          } as Result;
        }
        if (key === "laterbox-release-by-tag-v1") {
          return {
            status: "ok",
            fetchedAtMs: staleFetchedAtMs,
            value: normalizeGitHubRelease(makeMockRawRelease(String(args[1]))),
          } as Result;
        }
        if (key === "laterbox-changelog-page-v1") {
          return {
            status: "ok",
            fetchedAtMs: staleFetchedAtMs,
            value: {
              ok: true,
              repo: args[0],
              page: 1,
              pageSize: 15,
              releases: [normalizeGitHubReleaseSummary(makeMockRawRelease("v1.0.1"))].filter(Boolean),
              hasNextPage: false,
              hasPrevPage: false,
              totalPages: 1,
            },
          } as Result;
        }
        return {
          status: "ok",
          fetchedAtMs: staleFetchedAtMs,
          value: [{ tagName: "v1.0.1", publishedAt: "2026-11-22T12:00:00Z" }],
        } as Result;
      };
    });

    globalThis.fetch = (async () => new Response("rate limited", { status: 429 })) as typeof fetch;

    const staleLatest = await fetchLatestRelease();
    assert.equal(!staleLatest.ok && staleLatest.kind, "rate_limited");

    const staleTag = await fetchReleaseByTag("v1.0.1");
    assert.equal(!staleTag.ok && staleTag.kind, "rate_limited");

    const staleChangelog = await fetchChangelogPage(1, 15);
    assert.equal(!staleChangelog.ok && staleChangelog.kind, "rate_limited");

    const staleSitemap = await fetchSitemapReleaseEntries(50);
    assert.deepEqual(staleSitemap, []);
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    __resetReleaseFallbackCachesForTest();
  }
});

test("confirmed tag 404 invalidates matching latest LKG, list LKG, and webFallbackCache before next 429", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    // Part A: API LKG (/releases/latest and /releases?per_page=...) evicted on tag 404
    let phase: "seed" | "tag_404" | "429" = "seed";
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = input.toString();
      if (!url.startsWith("https://api.github.com/")) {
        return new Response(null, { status: 503 });
      }
      if (phase === "seed") {
        if (url.endsWith("/releases/latest")) {
          return Response.json(makeMockRawRelease("v1.0.0"), {
            headers: { ETag: '"latest-1-0-0"' },
          });
        }
        if (url.includes("/releases?per_page=15&page=1")) {
          return Response.json([makeMockRawRelease("v1.0.0")], {
            headers: { ETag: '"list-1-0-0"' },
          });
        }
        if (url.endsWith("/releases/tags/v1.0.0")) {
          return Response.json(makeMockRawRelease("v1.0.0"));
        }
      }
      if (phase === "tag_404" && url.endsWith("/releases/tags/v1.0.0")) {
        return new Response("Not Found", { status: 404 });
      }
      return new Response("rate limited", { status: 429 });
    }) as typeof fetch;

    const seededLatest = await fetchLatestRelease();
    assert.equal(seededLatest.ok && seededLatest.latest?.tagName, "v1.0.0");
    const seededList = await fetchChangelogPage(1, 15);
    assert.equal(seededList.ok && seededList.releases[0]?.tagName, "v1.0.0");

    phase = "tag_404";
    const removed = await fetchReleaseByTag("v1.0.0");
    assert.equal(!removed.ok && removed.kind, "not_found");

    phase = "429";
    const latestAfterDelete = await fetchLatestRelease();
    assert.equal(!latestAfterDelete.ok && latestAfterDelete.kind, "rate_limited");
    const listAfterDelete = await fetchChangelogPage(1, 15);
    assert.equal(!listAfterDelete.ok && listAfterDelete.kind, "rate_limited");

    // Part B: webFallbackCache latest:${repo} evicted when matching tag returns 404
    __resetReleaseFallbackCachesForTest();
    let apiMode: "429" | "tag_404" = "429";
    let webAvailable = true;
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = input.toString();
      if (url.startsWith("https://api.github.com/")) {
        if (apiMode === "tag_404" && url.endsWith("/releases/tags/v1.1.0")) {
          return new Response("Not Found", { status: 404 });
        }
        return new Response("rate limited", { status: 429 });
      }
      if (!webAvailable) {
        return new Response("unavailable", { status: 503 });
      }
      if (url.endsWith("/releases/latest")) {
        return new Response(null, {
          status: 302,
          headers: { Location: "https://github.com/Adetisola/Laterbox/releases/tag/v1.1.0" },
        });
      }
      if (url.endsWith("/releases/expanded_assets/v1.1.0")) {
        return new Response(SAMPLE_EXPANDED_ASSETS_HTML, { status: 200 });
      }
      if (url.endsWith("/releases/tag/v1.1.0")) {
        return new Response(SAMPLE_RELEASE_TAG_PAGE_HTML, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const webLatestSeed = await fetchLatestRelease();
    assert.equal(webLatestSeed.ok && webLatestSeed.latest?.tagName, "v1.1.0");

    apiMode = "tag_404";
    webAvailable = false;
    const tagRemoved = await fetchReleaseByTag("v1.1.0");
    assert.equal(!tagRemoved.ok && tagRemoved.kind, "not_found");

    apiMode = "429";
    const webLatestAfterDelete = await fetchLatestRelease();
    assert.equal(!webLatestAfterDelete.ok && webLatestAfterDelete.kind, "rate_limited");
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("delayed 304 starting before a 404 eviction does not reinsert the evicted release", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  let releaseDelayed304!: () => void;
  let notify304Started!: () => void;
  const delayed304Gate = new Promise<void>((resolve) => {
    releaseDelayed304 = resolve;
  });
  const delayed304Started = new Promise<void>((resolve) => {
    notify304Started = resolve;
  });

  try {
    let tagPhase: "seed" | "delayed_304" | "404" | "429" = "seed";
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = input.toString();
      if (url.endsWith("/releases/latest")) {
        return new Response("rate limited", { status: 429 });
      }
      if (!url.endsWith("/releases/tags/v2.2.0")) {
        return new Response("unavailable", { status: 503 });
      }
      if (tagPhase === "seed") {
        return Response.json(makeMockRawRelease("v2.2.0"), {
          headers: { ETag: '"etag-2-2-0"' },
        });
      }
      if (tagPhase === "delayed_304") {
        notify304Started();
        await delayed304Gate;
        return new Response(null, { status: 304 });
      }
      if (tagPhase === "404") {
        return new Response("Not Found", { status: 404 });
      }
      return new Response("rate limited", { status: 429 });
    }) as typeof fetch;

    const seeded = await fetchReleaseByTag("v2.2.0");
    assert.equal(seeded.ok && seeded.release.tagName, "v2.2.0");

    // Start an overlapping conditional request that will eventually return 304
    tagPhase = "delayed_304";
    const inFlight304 = fetchReleaseByTag("v2.2.0");
    await delayed304Started;

    // While the 304 is in flight, a 404 arrives and evicts v2.2.0
    tagPhase = "404";
    const deleted = await fetchReleaseByTag("v2.2.0");
    assert.equal(!deleted.ok && deleted.kind, "not_found");

    // Now let the delayed 304 finish
    releaseDelayed304();
    await inFlight304;

    // A subsequent 429 must NOT resurrect v2.2.0 from the delayed 304 refresh
    tagPhase = "429";
    const afterRace = await fetchReleaseByTag("v2.2.0");
    assert.equal(!afterRace.ok && afterRace.kind, "rate_limited");
  } finally {
    releaseDelayed304?.();
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("malformed 200 payloads ([{}] and assets: [null]) never overwrite valid LKG entries or ETags", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;
  const seenLatestIfNoneMatch: Array<string | null> = [];

  try {
    let latestPhase: "valid" | "null_asset" | "bad_size" | "429" = "valid";
    globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
      seenLatestIfNoneMatch.push(new Headers(init?.headers).get("if-none-match"));
      if (latestPhase === "valid") {
        return Response.json(makeMockRawRelease("v2.3.0"), {
          headers: { ETag: '"good-latest-etag"' },
        });
      }
      if (latestPhase === "null_asset") {
        return Response.json(
          { tag_name: "v2.3.1", assets: [null] },
          { headers: { ETag: '"bad-null-asset-etag"' } }
        );
      }
      if (latestPhase === "bad_size") {
        return Response.json(
          {
            tag_name: "v2.3.2",
            assets: [{ name: "Laterbox-Universal.apk", size: "not-a-number" }],
          },
          { headers: { ETag: '"bad-size-etag"' } }
        );
      }
      return new Response("rate limited", { status: 429 });
    }) as typeof fetch;

    const ok = await fetchLatestRelease();
    assert.equal(ok.ok && ok.latest?.tagName, "v2.3.0");

    latestPhase = "null_asset";
    const badNullAsset = await fetchLatestRelease();
    assert.equal(!badNullAsset.ok && badNullAsset.kind, "invalid");

    latestPhase = "bad_size";
    const badSize = await fetchLatestRelease();
    assert.equal(!badSize.ok && badSize.kind, "invalid");

    latestPhase = "429";
    const recovered = await fetchLatestRelease();
    assert.equal(recovered.ok && recovered.latest?.tagName, "v2.3.0");
    assert.deepEqual(seenLatestIfNoneMatch, [
      null,
      '"good-latest-etag"',
      '"good-latest-etag"',
      '"good-latest-etag"',
    ]);

    // List endpoint must reject [{}] without overwriting valid LKG or ETag
    __resetReleaseFallbackCachesForTest();
    const seenListIfNoneMatch: Array<string | null> = [];
    let listPhase: "valid" | "empty_obj_list" | "429" = "valid";
    globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
      seenListIfNoneMatch.push(new Headers(init?.headers).get("if-none-match"));
      if (listPhase === "valid") {
        return Response.json([makeMockRawRelease("v2.3.3")], {
          headers: { ETag: '"good-list-etag"' },
        });
      }
      if (listPhase === "empty_obj_list") {
        return Response.json([{}], {
          headers: { ETag: '"bad-list-etag"' },
        });
      }
      return new Response("rate limited", { status: 429 });
    }) as typeof fetch;

    const listOk = await fetchChangelogPage(1, 15);
    assert.equal(listOk.ok && listOk.releases[0]?.tagName, "v2.3.3");

    listPhase = "empty_obj_list";
    const listBad = await fetchChangelogPage(1, 15);
    assert.equal(!listBad.ok && listBad.kind, "invalid");

    listPhase = "429";
    const listRecovered = await fetchChangelogPage(1, 15);
    assert.equal(listRecovered.ok && listRecovered.releases[0]?.tagName, "v2.3.3");
    assert.deepEqual(seenListIfNoneMatch, [
      null,
      '"good-list-etag"',
      '"good-list-etag"',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("HTTP 200 body timeout/abort triggers network fallback instead of invalid, while malformed JSON stays invalid", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    let phase: "seed" | "body_timeout" | "bad_json" = "seed";
    globalThis.fetch = (async () => {
      if (phase === "seed") {
        return Response.json(makeMockRawRelease("v2.4.0"), {
          headers: { ETag: '"etag-2-4-0"' },
        });
      }
      if (phase === "body_timeout") {
        const stalled = new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new DOMException("The operation was aborted.", "TimeoutError"));
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
        return stalled;
      }
      return new Response("{truncated-json", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const seeded = await fetchLatestRelease();
    assert.equal(seeded.ok && seeded.latest?.tagName, "v2.4.0");

    // Stalled/aborted HTTP 200 body -> classified as network -> serves LKG
    phase = "body_timeout";
    const fromLkg = await fetchLatestRelease();
    assert.equal(fromLkg.ok && fromLkg.latest?.tagName, "v2.4.0");

    // Malformed JSON body -> classified as invalid (no fallback)
    phase = "bad_json";
    const invalidJson = await fetchLatestRelease();
    assert.equal(!invalidJson.ok && invalidJson.kind, "invalid");
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("isGitHubReleaseObject rejects malformed optional string and boolean fields without poisoning LKG/ETag", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  try {
    const seenIfNoneMatch: Array<string | null> = [];
    const malformedPayloads: Array<Record<string, unknown>> = [
      { ...makeMockRawRelease("v2.5.0"), name: 123 },
      { ...makeMockRawRelease("v2.5.0"), body: { markdown: "bad" } },
      { ...makeMockRawRelease("v2.5.0"), html_url: 42 },
      { ...makeMockRawRelease("v2.5.0"), published_at: 1700000000 },
      { ...makeMockRawRelease("v2.5.0"), created_at: ["2026-01-01"] },
      { ...makeMockRawRelease("v2.5.0"), draft: "false" },
      { ...makeMockRawRelease("v2.5.0"), prerelease: 0 },
    ];
    let phase: "seed" | "malformed" | "429" = "seed";
    let malformedIndex = 0;

    globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
      seenIfNoneMatch.push(new Headers(init?.headers).get("if-none-match"));
      if (phase === "seed") {
        return Response.json(makeMockRawRelease("v2.5.0"), {
          headers: { ETag: '"good-optional-etag"' },
        });
      }
      if (phase === "malformed") {
        return Response.json(malformedPayloads[malformedIndex], {
          headers: { ETag: '"poisoned-etag"' },
        });
      }
      return new Response("rate limited", { status: 429 });
    }) as typeof fetch;

    const seeded = await fetchLatestRelease();
    assert.equal(seeded.ok && seeded.latest?.tagName, "v2.5.0");

    phase = "malformed";
    for (let i = 0; i < malformedPayloads.length; i += 1) {
      malformedIndex = i;
      const bad = await fetchLatestRelease();
      assert.equal(bad.ok, false);
      if (!bad.ok) assert.equal(bad.kind, "invalid");
    }

    phase = "429";
    const recovered = await fetchLatestRelease();
    assert.equal(recovered.ok && recovered.latest?.tagName, "v2.5.0");
    assert.ok(seenIfNoneMatch.every((v, idx) => idx === 0 || v === '"good-optional-etag"'));
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});

test("confirmed tag 404 evicts matching changelog, sitemap, and Atom fallback cache entries", async () => {
  __resetReleaseFallbackCachesForTest();
  const originalFetch = globalThis.fetch;

  const makeAtom = (tags: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  ${tags
    .map(
      (tag) => `<entry>
    <id>tag:github.com,2008:Repository/1/${tag}</id>
    <updated>2026-12-01T12:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Adetisola/Laterbox/releases/tag/${tag}"/>
    <title>Laterbox ${tag}</title>
    <content type="html">&lt;p&gt;Notes for ${tag}&lt;/p&gt;</content>
  </entry>`
    )
    .join("\n")}
</feed>`;

  try {
    let deleted = false;
    let atomFetches = 0;

    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/releases/tags/v2.6.1")) {
        return deleted
          ? new Response("Not Found", { status: 404 })
          : Response.json(makeMockRawRelease("v2.6.1"));
      }
      if (url.startsWith("https://api.github.com/")) {
        return new Response("rate limited", { status: 429 });
      }
      if (url.endsWith("/releases.atom")) {
        atomFetches += 1;
        return new Response(
          makeAtom(deleted ? ["v2.6.0"] : ["v2.6.1", "v2.6.0"]),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const initialChangelog = await fetchChangelogPage(1, 15);
    assert.equal(initialChangelog.ok, true);
    if (initialChangelog.ok) {
      assert.deepEqual(
        initialChangelog.releases.map((r) => r.tagName),
        ["v2.6.1", "v2.6.0"]
      );
    }
    const initialSitemap = await fetchSitemapReleaseEntries(10);
    assert.deepEqual(
      initialSitemap.map((e) => e.tagName),
      ["v2.6.1", "v2.6.0"]
    );
    assert.equal(atomFetches, 1);

    // Confirm v2.6.1 was deleted via exact-tag API 404
    deleted = true;
    const missing = await fetchReleaseByTag("v2.6.1");
    assert.equal(!missing.ok && missing.kind, "not_found");

    // Subsequent 429 fallback must refetch Atom and omit v2.6.1 from both changelog and sitemap
    const refreshedChangelog = await fetchChangelogPage(1, 15);
    assert.equal(refreshedChangelog.ok, true);
    if (refreshedChangelog.ok) {
      assert.deepEqual(
        refreshedChangelog.releases.map((r) => r.tagName),
        ["v2.6.0"]
      );
    }
    const refreshedSitemap = await fetchSitemapReleaseEntries(10);
    assert.deepEqual(
      refreshedSitemap.map((e) => e.tagName),
      ["v2.6.0"]
    );
    assert.equal(atomFetches, 2);
  } finally {
    globalThis.fetch = originalFetch;
    __resetReleaseFallbackCachesForTest();
  }
});
