import assert from "node:assert/strict";
import test from "node:test";
import {
  isUnsupportedInboxResolverPayload,
  mapResolvedInboxPayloadToPreview,
  routeInboxPlatformForUrl,
  validateUrlMatchesPlatform,
} from "../inbox-resolver-server.ts";

test("routeInboxPlatformForUrl routes X, Instagram, and Spotify only", () => {
  assert.equal(routeInboxPlatformForUrl("https://x.com/user/status/123"), "twitter");
  assert.equal(routeInboxPlatformForUrl("https://fxtwitter.com/user/status/123"), "twitter");
  assert.equal(routeInboxPlatformForUrl("https://www.instagram.com/reel/abc123/"), "instagram");
  assert.equal(routeInboxPlatformForUrl("https://open.spotify.com/track/5XeFesFbtLpXzIVDNQP22n"), "spotify");
  assert.equal(routeInboxPlatformForUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(routeInboxPlatformForUrl("https://example.com/article"), null);
});

test("validateUrlMatchesPlatform rejects mismatched hosts and unsafe URLs", () => {
  assert.ok(validateUrlMatchesPlatform("https://x.com/jack/status/20", "twitter"));
  assert.equal(validateUrlMatchesPlatform("https://instagram.com/p/abc/", "twitter"), null);
  assert.equal(validateUrlMatchesPlatform("https://localhost/p/abc/", "instagram"), null);
});

test("mapResolvedInboxPayloadToPreview maps Twitter, Instagram, and Spotify payloads", () => {
  const tw = mapResolvedInboxPayloadToPreview(
    "twitter",
    new URL("https://x.com/user/status/123"),
    {
      type: "video",
      thumbnail: "https://pbs.twimg.com/thumb.jpg",
      variants: [{ url: "https://video.twimg.com/720.mp4", quality: "720p" }],
    }
  );
  assert.equal(tw.platform, "X");
  assert.equal(tw.contentType, "VIDEO");
  assert.equal(tw.mediaReady, true);

  const sp = mapResolvedInboxPayloadToPreview(
    "spotify",
    new URL("https://open.spotify.com/track/5XeFesFbtLpXzIVDNQP22n"),
    {
      spotify: { title: "Nightcall", artist: "Kavinsky", cover_url: "https://i.scdn.co/image/abc" },
      youtube: { audio_url: "https://audio.example/stream.m4a", confidence: "high" },
    }
  );
  assert.equal(sp.platform, "Spotify");
  assert.equal(sp.title, "Nightcall — Kavinsky");
  assert.equal(sp.mediaReady, true);
});

test("isUnsupportedInboxResolverPayload detects unsupported Spotify HTTP 200 payloads", () => {
  assert.equal(
    isUnsupportedInboxResolverPayload("spotify", {
      type: "unsupported",
      reason: "unsupported_spotify_url",
    }),
    true
  );
  assert.equal(
    isUnsupportedInboxResolverPayload("spotify", {
      type: "unsupported",
      reason: "spotify_api_unavailable",
    }),
    true
  );
  assert.equal(
    isUnsupportedInboxResolverPayload("spotify", {
      spotify: { title: "Nightcall", artist: "Kavinsky" },
    }),
    false
  );
});
