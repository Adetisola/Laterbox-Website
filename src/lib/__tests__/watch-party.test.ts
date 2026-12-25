import assert from "node:assert/strict";
import test from "node:test";
import {
  buildWatchPartyAndroidIntentUrl,
  buildWatchPartyCanonicalUrl,
  buildWatchPartyDebugDeepLink,
  buildWatchPartyEpisodeLabel,
  buildWatchPartyNextMetadata,
  fetchWatchPartyPreview,
  parseWatchPartyPreview,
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

test("buildWatchPartyNextMetadata produces clean OpenGraph/Twitter tags without passcodes", () => {
  const preview = makePreview({
    content_type: "episode",
    content_title: "Dark",
    season_number: 2,
    episode_number: 4,
    requires_passcode: true,
  });

  const meta = buildWatchPartyNextMetadata(preview, VALID_TOKEN, SITE_ORIGIN);
  const serialized = JSON.stringify(meta).toLowerCase();

  assert.equal(serialized.includes("passcode"), false);
  assert.equal(serialized.includes("secret"), false);
  assert.equal(meta.alternates?.canonical, `${SITE_ORIGIN}/party/${VALID_TOKEN}`);
  assert.deepEqual(meta.robots, { index: false, follow: false });
  assert.equal(meta.twitter && "card" in meta.twitter ? meta.twitter.card : null, "summary_large_image");
  assert.ok(String(meta.description).includes("Dark (S2 · E4)"));

  const missingMeta = buildWatchPartyNextMetadata(null, VALID_TOKEN, SITE_ORIGIN);
  assert.equal(missingMeta.twitter && "card" in missingMeta.twitter ? missingMeta.twitter.card : null, "summary");
  assert.deepEqual(missingMeta.robots, { index: false, follow: false });
});

test("fetchWatchPartyPreview sends share key header and fails gracefully to null", async () => {
  const prevUrl = process.env.LATERBOX_MOVIEBOX_API_URL;
  const prevKey = process.env.LATERBOX_SHARE_METADATA_KEY;
  const prevFetch = globalThis.fetch;

  let capturedUrl = "";
  let capturedKey = "";
  let capturedCache: RequestCache | undefined;

  try {
    // Missing base URL -> null without calling fetch
    process.env.LATERBOX_MOVIEBOX_API_URL = "";
    assert.equal(await fetchWatchPartyPreview(VALID_TOKEN), null);

    // Invalid token -> null
    process.env.LATERBOX_MOVIEBOX_API_URL = "https://api.example.com/";
    process.env.LATERBOX_SHARE_METADATA_KEY = "test-share-key";
    assert.equal(await fetchWatchPartyPreview("bad/token"), null);

    // Successful fetch
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(input);
      const headers = new Headers(init?.headers);
      capturedKey = headers.get("X-Laterbox-Share-Key") ?? "";
      capturedCache = init?.cache;
      return new Response(
        JSON.stringify({
          ...makePreview(),
          passcode: "MUST-NOT-LEAK",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const preview = await fetchWatchPartyPreview(VALID_TOKEN);
    assert.ok(preview);
    assert.equal(
      capturedUrl,
      `https://api.example.com/share/v1/watch-party/${VALID_TOKEN}`
    );
    assert.equal(capturedKey, "test-share-key");
    assert.equal(capturedCache, "no-store");
    assert.equal("passcode" in preview, false);

    // Non-OK status -> null
    globalThis.fetch = (async () => new Response("Not found", { status: 404 })) as typeof fetch;
    assert.equal(await fetchWatchPartyPreview(VALID_TOKEN), null);

    // Network error -> null
    globalThis.fetch = (async () => {
      throw new Error("ECONNREFUSED");
    }) as typeof fetch;
    assert.equal(await fetchWatchPartyPreview(VALID_TOKEN), null);
  } finally {
    globalThis.fetch = prevFetch;
    process.env.LATERBOX_MOVIEBOX_API_URL = prevUrl;
    process.env.LATERBOX_SHARE_METADATA_KEY = prevKey;
  }
});
