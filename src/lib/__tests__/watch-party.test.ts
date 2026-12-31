import assert from "node:assert/strict";
import test from "node:test";
import {
  buildWatchPartyAndroidIntentUrl,
  buildWatchPartyCanonicalUrl,
  buildWatchPartyDebugDeepLink,
  buildWatchPartyEpisodeLabel,
  buildWatchPartyNextMetadata,
  buildWatchPartyPosterProxyUrl,
  fetchWatchPartyPreview,
  fetchWatchPartyPreviewResult,
  parseWatchPartyPreview,
  resolveCurrentServerTimeMs,
  validateWatchPartyToken,
  type WatchPartyPreview,
} from "../watch-party.ts";

const SITE_ORIGIN = "https://laterbox.xyz";
const VALID_TOKEN = "AbCdEfGhIjKlMnOp_1234-56";

function makePreview(overrides?: Partial<WatchPartyPreview>): WatchPartyPreview {
  return {
    invite_token: VALID_TOKEN,
    party_name: "Friday Sci-Fi Night",
    state: "SCHEDULED",
    content_type: "movie",
    content_title: "Arrival",
    episode_title: null,
    season_number: null,
    episode_number: null,
    poster_url: "https://image.tmdb.org/t/p/w500/arrival.jpg",
    scheduled_start_at_ms: 1766700000000,
    requires_passcode: true,
    active_participant_count: 3,
    server_time_ms: 1766696400000,
    ...overrides,
  };
}

test("validateWatchPartyToken accepts valid tokens and rejects malformed inputs", () => {
  assert.equal(validateWatchPartyToken(VALID_TOKEN), VALID_TOKEN);
  assert.equal(validateWatchPartyToken("a".repeat(16)), "a".repeat(16));
  assert.equal(validateWatchPartyToken("Z".repeat(64)), "Z".repeat(64));

  // Too short or too long
  assert.equal(validateWatchPartyToken("a".repeat(15)), null);
  assert.equal(validateWatchPartyToken("a".repeat(65)), null);

  // Slashes, traversal, spaces, invalid encoding, invalid literals
  assert.equal(validateWatchPartyToken(""), null);
  assert.equal(validateWatchPartyToken("null"), null);
  assert.equal(validateWatchPartyToken("..%2F..%2Fetc%2Fpasswd"), null);
  assert.equal(validateWatchPartyToken("AbCdEfGh/IjKlMnOp1234"), null);
  assert.equal(validateWatchPartyToken("AbCdEfGh\\IjKlMnOp1234"), null);
  assert.equal(validateWatchPartyToken("AbCdEfGh..IjKlMnOp1234"), null);
  assert.equal(validateWatchPartyToken("AbCdEfGh IjKlMnOp1234"), null);
  assert.equal(validateWatchPartyToken("AbCdEfGh%20IjKlMnOp1234"), null);
  assert.equal(validateWatchPartyToken("   " + VALID_TOKEN + "   "), null);
  assert.equal(validateWatchPartyToken("%E0%A4%A"), null);
  assert.equal(validateWatchPartyToken("AbCdEfGhIjKlMnOp?passcode=1234"), null);
});

test("URL builders construct safe URLs without leaking secrets", () => {
  const canonical = buildWatchPartyCanonicalUrl(VALID_TOKEN, `${SITE_ORIGIN}/`);
  assert.equal(canonical, `${SITE_ORIGIN}/party/${VALID_TOKEN}`);

  const intentUrl = buildWatchPartyAndroidIntentUrl(VALID_TOKEN, SITE_ORIGIN);
  assert.equal(
    intentUrl,
    `intent://laterbox.xyz/party/${VALID_TOKEN}#Intent;scheme=https;package=com.laterbox.app;S.browser_fallback_url=${encodeURIComponent(canonical)};end`
  );

  const debugUrl = buildWatchPartyDebugDeepLink(VALID_TOKEN);
  assert.equal(debugUrl, `laterbox-debug://party/${VALID_TOKEN}`);

  for (const url of [canonical, intentUrl, debugUrl]) {
    assert.equal(url.toLowerCase().includes("passcode"), false);
    assert.equal(url.toLowerCase().includes("room_id"), false);
    assert.equal(url.toLowerCase().includes("stream"), false);
  }
});

test("buildWatchPartyEpisodeLabel formats episode indicators cleanly", () => {
  assert.equal(
    buildWatchPartyEpisodeLabel({
      content_type: "movie",
      season_number: 1,
      episode_number: 2,
    }),
    null
  );
  assert.equal(
    buildWatchPartyEpisodeLabel({
      content_type: "episode",
      season_number: 1,
      episode_number: 3,
    }),
    "S1 · E3"
  );
  assert.equal(
    buildWatchPartyEpisodeLabel({
      content_type: "episode",
      season_number: null,
      episode_number: 7,
    }),
    "Episode 7"
  );
});

test("parseWatchPartyPreview strictly whitelists fields and drops unsafe values", () => {
  const parsed = parseWatchPartyPreview(
    {
      invite_token: VALID_TOKEN,
      party_name: "Late Night Watch",
      state: "LIVE",
      content_type: "episode",
      content_title: "Severance",
      episode_title: "Good News About Hell",
      season_number: 1,
      episode_number: 1,
      poster_url: "https://image.tmdb.org/t/p/w500/sev.jpg",
      scheduled_start_at_ms: 1766700000000,
      requires_passcode: true,
      active_participant_count: 5,
      server_time_ms: 1766700100000,
      // Sensitive fields that must never survive parsing
      passcode: "SECRET-9999",
      room_id: "internal-room-42",
      stream_url: "https://cdn.example.com/private.m3u8",
      participant_aliases: ["Alice", "Bob"],
    },
    VALID_TOKEN
  );

  assert.ok(parsed);
  assert.equal("passcode" in parsed, false);
  assert.equal("room_id" in parsed, false);
  assert.equal("stream_url" in parsed, false);
  assert.equal("participant_aliases" in parsed, false);
  assert.equal(parsed.requires_passcode, true);
  assert.equal(parsed.poster_url, "https://image.tmdb.org/t/p/w500/sev.jpg");

  // Private/HTTP poster URLs are stripped
  const unsafePoster = parseWatchPartyPreview(
    {
      ...makePreview(),
      poster_url: "http://127.0.0.1/secret.jpg",
    },
    VALID_TOKEN
  );
  assert.equal(unsafePoster?.poster_url, null);

  // Mismatched invite_token or invalid state rejected
  assert.equal(
    parseWatchPartyPreview(
      { ...makePreview(), invite_token: "DifferentToken12345678" },
      VALID_TOKEN
    ),
    null
  );
  assert.equal(
    parseWatchPartyPreview({ ...makePreview(), state: "UNKNOWN" }, VALID_TOKEN),
    null
  );

  // Out-of-range Date timestamps are discarded rather than crashing Date.prototype.toISOString
  const beforeOverflow = Date.now();
  const overflowTs = parseWatchPartyPreview(
    {
      ...makePreview(),
      scheduled_start_at_ms: 9_999_999_999_999_999,
      server_time_ms: 9_999_999_999_999_999,
    },
    VALID_TOKEN
  );
  assert.equal(overflowTs?.scheduled_start_at_ms, null);
  assert.ok(overflowTs);
  assert.ok(
    overflowTs.server_time_ms >= beforeOverflow &&
      overflowTs.server_time_ms <= Date.now() + 5_000
  );
});

test("buildWatchPartyNextMetadata produces clean OpenGraph/Twitter tags with proxied OG poster URLs and no passcodes", () => {
  const scheduled = makePreview({
    state: "SCHEDULED",
    content_type: "episode",
    content_title: "Dark",
    season_number: 2,
    episode_number: 4,
    requires_passcode: true,
  });

  const meta = buildWatchPartyNextMetadata(scheduled, VALID_TOKEN, SITE_ORIGIN);
  const serialized = JSON.stringify(meta).toLowerCase();

  assert.equal(serialized.includes("passcode"), false);
  assert.equal(serialized.includes("secret"), false);
  assert.equal(meta.alternates?.canonical, `${SITE_ORIGIN}/party/${VALID_TOKEN}`);
  assert.deepEqual(meta.robots, { index: false, follow: false });
  assert.equal(meta.twitter && "card" in meta.twitter ? meta.twitter.card : null, "summary_large_image");
  assert.ok(String(meta.description).includes("Dark (S2 · E4)"));
  assert.ok(String(meta.title && typeof meta.title === "object" && "absolute" in meta.title ? meta.title.absolute : "").includes("Friday Sci-Fi Night"));

  const expectedProxyUrl = buildWatchPartyPosterProxyUrl(SITE_ORIGIN, VALID_TOKEN, {
    posterUrl: scheduled.poster_url,
  });
  assert.ok(expectedProxyUrl.startsWith(`${SITE_ORIGIN}/api/share-poster/watch-party/${VALID_TOKEN}?v=2&p=`));
  const ogImages = meta.openGraph?.images;
  assert.ok(Array.isArray(ogImages) && ogImages.length === 1);
  assert.equal((ogImages[0] as { url: string }).url, expectedProxyUrl);
  assert.equal((ogImages[0] as { alt: string }).alt, "Dark poster");
  const twImages = meta.twitter?.images;
  assert.ok(Array.isArray(twImages) && twImages.length === 1);
  assert.equal((twImages[0] as { url: string }).url, expectedProxyUrl);

  // LIVE preview without poster falls back to proxy fallback=1 without marking unavailable
  const liveNoPoster = makePreview({ state: "LIVE", poster_url: null });
  const liveMeta = buildWatchPartyNextMetadata(liveNoPoster, VALID_TOKEN, SITE_ORIGIN);
  assert.ok(String(liveMeta.title && typeof liveMeta.title === "object" && "absolute" in liveMeta.title ? liveMeta.title.absolute : "").includes("Live now"));
  assert.equal(liveMeta.twitter && "card" in liveMeta.twitter ? liveMeta.twitter.card : null, "summary");
  const liveImg = (liveMeta.openGraph?.images as Array<{ url: string }>)[0].url;
  assert.equal(liveImg, `${SITE_ORIGIN}/api/share-poster/watch-party/${VALID_TOKEN}?v=2&fallback=1`);

  // Error status does NOT claim invite is invalid or expired
  const errorMeta = buildWatchPartyNextMetadata(null, VALID_TOKEN, SITE_ORIGIN, "error");
  assert.equal(
    String(errorMeta.title && typeof errorMeta.title === "object" && "absolute" in errorMeta.title ? errorMeta.title.absolute : ""),
    "Watch Party | Laterbox"
  );
  assert.equal(String(errorMeta.description).toLowerCase().includes("invalid"), false);

  // Expired status
  const expiredMeta = buildWatchPartyNextMetadata(null, VALID_TOKEN, SITE_ORIGIN, "expired");
  assert.equal(
    String(expiredMeta.title && typeof expiredMeta.title === "object" && "absolute" in expiredMeta.title ? expiredMeta.title.absolute : ""),
    "Watch Party Expired | Laterbox"
  );

  // Not found / unavailable status
  const missingMeta = buildWatchPartyNextMetadata(null, VALID_TOKEN, SITE_ORIGIN, "not_found");
  assert.equal(
    String(missingMeta.title && typeof missingMeta.title === "object" && "absolute" in missingMeta.title ? missingMeta.title.absolute : ""),
    "Watch Party Unavailable | Laterbox"
  );
  assert.equal(missingMeta.twitter && "card" in missingMeta.twitter ? missingMeta.twitter.card : null, "summary");
  assert.deepEqual(missingMeta.robots, { index: false, follow: false });
});

test("fetchWatchPartyPreviewResult handles prod-first, 404 staging fallback, 410 expired, and transient errors", async () => {
  const prevUrl = process.env.LATERBOX_MOVIEBOX_API_URL;
  const prevStaging = process.env.LATERBOX_STAGING_API_URL;
  const prevKey = process.env.LATERBOX_SHARE_METADATA_KEY;
  const prevStagingKey = process.env.LATERBOX_STAGING_SHARE_METADATA_KEY;
  const prevLegacyKey = process.env.LATERBOX_MOVIEBOX_API_KEY;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevFetch = globalThis.fetch;

  const calls: Array<{
    url: string;
    key: string;
    hasKey: boolean;
    cache: RequestCache | undefined;
    redirect: RequestRedirect | undefined;
  }> = [];

  try {
    // Missing base URL in non-production -> error without calling fetch
    process.env.LATERBOX_MOVIEBOX_API_URL = "";
    process.env.LATERBOX_STAGING_API_URL = "";
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    assert.deepEqual(await fetchWatchPartyPreviewResult(VALID_TOKEN), { status: "error" });
    assert.equal(await fetchWatchPartyPreview(VALID_TOKEN), null);

    // Invalid token -> not_found
    process.env.LATERBOX_MOVIEBOX_API_URL = "https://api.example.com/";
    process.env.LATERBOX_STAGING_API_URL = "http://api-staging:8000";
    process.env.LATERBOX_SHARE_METADATA_KEY = "test-share-key";
    delete process.env.LATERBOX_STAGING_SHARE_METADATA_KEY;
    delete process.env.LATERBOX_MOVIEBOX_API_KEY;
    assert.deepEqual(await fetchWatchPartyPreviewResult("bad/token"), { status: "not_found" });

    // Prod 200 -> returns ok from production, sets redirect: error, and does NOT hit staging
    calls.length = 0;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(input),
        key: headers.get("X-Laterbox-Share-Key") ?? "",
        hasKey: headers.has("X-Laterbox-Share-Key"),
        cache: init?.cache,
        redirect: init?.redirect,
      });
      return new Response(
        JSON.stringify({ ...makePreview(), passcode: "MUST-NOT-LEAK" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const prodRes = await fetchWatchPartyPreviewResult(VALID_TOKEN);
    assert.equal(prodRes.status, "ok");
    if (prodRes.status === "ok") {
      assert.equal(prodRes.sourceEnv, "production");
      assert.equal("passcode" in prodRes.preview, false);
      assert.ok(Number.isFinite(prodRes.fetchedAtMs) && prodRes.fetchedAtMs > 0);
    }
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `https://api.example.com/share/v1/watch-party/${VALID_TOKEN}`);
    assert.equal(calls[0].key, "test-share-key");
    assert.equal(calls[0].cache, "no-store");
    assert.equal(calls[0].redirect, "error");

    // Prod 404 -> Staging 200 fallback; production share key MUST NOT be forwarded to staging
    calls.length = 0;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(input),
        key: headers.get("X-Laterbox-Share-Key") ?? "",
        hasKey: headers.has("X-Laterbox-Share-Key"),
        cache: init?.cache,
        redirect: init?.redirect,
      });
      if (String(input).startsWith("https://api.example.com/")) {
        return new Response("Not found", { status: 404 });
      }
      return new Response(
        JSON.stringify(makePreview({ state: "LIVE", party_name: "Staging Watch Party" })),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const stgRes = await fetchWatchPartyPreviewResult(VALID_TOKEN);
    assert.equal(stgRes.status, "ok");
    if (stgRes.status === "ok") {
      assert.equal(stgRes.sourceEnv, "staging");
      assert.equal(stgRes.preview.party_name, "Staging Watch Party");
    }
    assert.equal(calls.length, 2);
    assert.equal(calls[0].key, "test-share-key");
    assert.equal(calls[0].redirect, "error");
    assert.equal(calls[1].url, `http://api-staging:8000/share/v1/watch-party/${VALID_TOKEN}`);
    assert.equal(calls[1].hasKey, false);
    assert.equal(calls[1].redirect, "error");

    // Optional LATERBOX_STAGING_SHARE_METADATA_KEY IS sent to staging without leaking prod key
    calls.length = 0;
    process.env.LATERBOX_STAGING_SHARE_METADATA_KEY = "staging-only-key";
    await fetchWatchPartyPreviewResult(VALID_TOKEN);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].key, "test-share-key");
    assert.equal(calls[1].key, "staging-only-key");

    // Legacy LATERBOX_MOVIEBOX_API_KEY MUST be ignored
    calls.length = 0;
    delete process.env.LATERBOX_SHARE_METADATA_KEY;
    delete process.env.LATERBOX_STAGING_SHARE_METADATA_KEY;
    process.env.LATERBOX_MOVIEBOX_API_KEY = "stale-legacy-secret";
    await fetchWatchPartyPreviewResult(VALID_TOKEN);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].hasKey, false);
    assert.equal(calls[1].hasKey, false);

    // Both 404 -> not_found
    globalThis.fetch = (async () => new Response("Not found", { status: 404 })) as typeof fetch;
    assert.deepEqual(await fetchWatchPartyPreviewResult(VALID_TOKEN), { status: "not_found" });

    // Prod 410 -> expired (no staging call)
    calls.length = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      calls.push({ url: String(input), key: "", hasKey: false, cache: undefined, redirect: undefined });
      return new Response("Expired", { status: 410 });
    }) as typeof fetch;
    assert.deepEqual(await fetchWatchPartyPreviewResult(VALID_TOKEN), { status: "expired" });
    assert.equal(calls.length, 1);

    // Prod 500 -> error (does NOT fall back or claim invalid)
    calls.length = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      calls.push({ url: String(input), key: "", hasKey: false, cache: undefined, redirect: undefined });
      return new Response("Boom", { status: 500 });
    }) as typeof fetch;
    assert.deepEqual(await fetchWatchPartyPreviewResult(VALID_TOKEN), { status: "error" });
    assert.equal(calls.length, 1);

    // Network error -> error
    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED");
    }) as typeof fetch;
    assert.deepEqual(await fetchWatchPartyPreviewResult(VALID_TOKEN), { status: "error" });
  } finally {
    globalThis.fetch = prevFetch;
    if (prevUrl === undefined) delete process.env.LATERBOX_MOVIEBOX_API_URL;
    else process.env.LATERBOX_MOVIEBOX_API_URL = prevUrl;
    if (prevStaging === undefined) delete process.env.LATERBOX_STAGING_API_URL;
    else process.env.LATERBOX_STAGING_API_URL = prevStaging;
    if (prevKey === undefined) delete process.env.LATERBOX_SHARE_METADATA_KEY;
    else process.env.LATERBOX_SHARE_METADATA_KEY = prevKey;
    if (prevStagingKey === undefined) delete process.env.LATERBOX_STAGING_SHARE_METADATA_KEY;
    else process.env.LATERBOX_STAGING_SHARE_METADATA_KEY = prevStagingKey;
    if (prevLegacyKey === undefined) delete process.env.LATERBOX_MOVIEBOX_API_KEY;
    else process.env.LATERBOX_MOVIEBOX_API_KEY = prevLegacyKey;
    (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
  }
});

test("resolveCurrentServerTimeMs advances server time by SSR delay without drifting backward", () => {
  const apiTime = 1_766_696_400_000;
  const fetchedAt = 1_766_696_405_000; // simulate 5s API-vs-web clock skew

  // 4s slow sibling fetch -> advances API clock by 4s while preserving 5s delta
  assert.equal(
    resolveCurrentServerTimeMs(apiTime, fetchedAt, fetchedAt + 4_000),
    apiTime + 4_000
  );

  // Backward wall-clock jump is clamped to 0 elapsed
  assert.equal(
    resolveCurrentServerTimeMs(apiTime, fetchedAt, fetchedAt - 1_500),
    apiTime
  );

  // Non-finite inputs return original server timestamp
  assert.equal(
    resolveCurrentServerTimeMs(apiTime, Number.NaN, fetchedAt + 1_000),
    apiTime
  );
});
