import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  __resetReleaseFallbackCachesForTest,
  __setCacheLoaderWrapperForTest,
  buildReleaseDetailMetadata,
  buildReleaseDetailPath,
  canDownloadReleaseApks,
  fetchReleaseByTag,
  fetchSitemapReleaseEntries,
  SITEMAP_PRIMARY_CACHE_REVALIDATE_SEC,
} from "../releases.ts";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  __resetReleaseFallbackCachesForTest();
});

describe("Jan 2 PM public website audit fixes", () => {
  it("buildReleaseDetailPath encodes URL-reserved characters in tags", () => {
    assert.equal(buildReleaseDetailPath("v1.2.0"), "/releases/v1.2.0");
    assert.equal(buildReleaseDetailPath("v1.2.0+build.1"), "/releases/v1.2.0%2Bbuild.1");
    assert.equal(buildReleaseDetailPath("  v1.2.0+1  "), "/releases/v1.2.0%2B1");
  });

  it("fetchReleaseByTag marks latestStatus unavailable when /releases/latest fails transiently and avoids archived metadata", async () => {
    const releasePayload = {
      tag_name: "v1.2.0",
      name: "Laterbox v1.2.0",
      published_at: "2027-01-01T12:00:00Z",
      body: "## Highlights\n- Improved reliability",
      draft: false,
      prerelease: false,
      assets: [
        {
          name: "laterbox-v1.2.0-arm64-v8a.apk",
          size: 20_000_000,
          browser_download_url: "https://github.com/Adetisola/Laterbox/releases/download/v1.2.0/laterbox-v1.2.0-arm64-v8a.apk",
        },
      ],
    };

    globalThis.fetch = (async (input: string | URL) => {
      const url = String(input);
      if (url.includes("/releases/tags/v1.2.0")) {
        return new Response(JSON.stringify(releasePayload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      // Simulate transient GitHub rate limit / network error on /releases/latest + fallbacks
      return new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
        status: 403,
        headers: { "content-type": "application/json", "x-ratelimit-remaining": "0" },
      });
    }) as typeof fetch;

    const result = await fetchReleaseByTag("v1.2.0");
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.latest, null);
    assert.equal(result.latestStatus, "unavailable");

    const metadata = buildReleaseDetailMetadata("v1.2.0", result);
    assert.ok(typeof metadata.description === "string");
    assert.equal(metadata.description.includes("archived"), false);
  });

  it("fetchReleaseByTag avoids archived metadata when /releases/latest returns 404 (latest: null)", async () => {
    const releasePayload = {
      tag_name: "v1.2.0",
      name: "Laterbox v1.2.0",
      published_at: "2027-01-01T12:00:00Z",
      body: "## Highlights\n- Improved reliability",
      draft: false,
      prerelease: false,
      assets: [
        {
          name: "laterbox-v1.2.0-arm64-v8a.apk",
          size: 20_000_000,
          browser_download_url: "https://github.com/Adetisola/Laterbox/releases/download/v1.2.0/laterbox-v1.2.0-arm64-v8a.apk",
        },
      ],
    };

    globalThis.fetch = (async (input: string | URL) => {
      const url = String(input);
      if (url.includes("/releases/tags/v1.2.0")) {
        return new Response(JSON.stringify(releasePayload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ message: "Not Found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;

    const result = await fetchReleaseByTag("v1.2.0");
    assert.equal(result.ok, true);
    if (!result.ok) return;
    const latestTag = result.latest?.tagName;
    assert.equal(result.latest, null);
    assert.equal(result.latestStatus, "ok");
    assert.equal(canDownloadReleaseApks(result.release.tagName, latestTag), false);

    const metadata = buildReleaseDetailMetadata("v1.2.0", result);
    assert.ok(typeof metadata.description === "string");
    assert.equal(metadata.description.includes("archived"), false);
  });

  it("fetchSitemapReleaseEntries revalidates strictly before 1h max-age so SWR entries do not trigger synchronous double-fetch", async () => {
    assert.ok(SITEMAP_PRIMARY_CACHE_REVALIDATE_SEC < 3600);
    let networkCalls = 0;
    const fortyFiveMinAgo = Date.now() - 45 * 60 * 1000;

    __setCacheLoaderWrapperForTest((_fn, keyParts) => {
      if (keyParts.includes("laterbox-sitemap-releases-v1")) {
        return (async () => ({
          status: "ok",
          fetchedAtMs: fortyFiveMinAgo,
          value: [{ tagName: "v1.2.0", publishedAt: "2027-01-01T12:00:00Z" }],
        })) as never;
      }
      return _fn as never;
    });

    globalThis.fetch = (async () => {
      networkCalls += 1;
      throw new Error("Should not trigger synchronous uncached fetch during SWR window");
    }) as typeof fetch;

    const entries = await fetchSitemapReleaseEntries(50);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].tagName, "v1.2.0");
    assert.equal(networkCalls, 0);
  });
});
