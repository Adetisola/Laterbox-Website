import assert from "node:assert/strict";
import test from "node:test";
import {
  getFallbackCatalogue,
  getFallbackDetail,
  getFallbackHomeFeed,
  getFallbackPlayback,
  serializeCuesToVtt,
} from "../movies-catalogue-fallback.ts";
import {
  isSafePublicMediaUrl,
  parseMovieBoxHomePayload,
  parseMovieBoxStreamPayload,
  signProxyPayload,
  verifyProxyToken,
} from "../movies-server.ts";

test("isSafePublicMediaUrl blocks private networks, localhost, and credentials", () => {
  assert.equal(isSafePublicMediaUrl("https://cdn.example.com/video.mp4"), true);
  assert.equal(isSafePublicMediaUrl("http://static.tvmaze.com/poster.jpg"), true);
  assert.equal(isSafePublicMediaUrl("http://localhost:3000/video.mp4"), false);
  assert.equal(isSafePublicMediaUrl("https://127.0.0.1/stream.mp4"), false);
  assert.equal(isSafePublicMediaUrl("https://10.0.0.5/stream.mp4"), false);
  assert.equal(isSafePublicMediaUrl("https://192.168.1.2/stream.mp4"), false);
  assert.equal(isSafePublicMediaUrl("https://169.254.169.254/latest"), false);
  assert.equal(isSafePublicMediaUrl("https://user:pass@example.com/a.mp4"), false);
});

test("signProxyPayload and verifyProxyToken round-trip and reject tampering or expiry", () => {
  const token = signProxyPayload({
    url: "https://media.example.com/movie.mp4",
    headers: { Referer: "https://upstream.example" },
    filename: "movie_1080p.mp4",
    kind: "media",
  });

  const decoded = verifyProxyToken(token);
  assert.ok(decoded);
  assert.equal(decoded.url, "https://media.example.com/movie.mp4");
  assert.equal(decoded.filename, "movie_1080p.mp4");

  const tampered = `${token.slice(0, -3)}xxx`;
  assert.equal(verifyProxyToken(tampered), null);

  const expired = signProxyPayload(
    { url: "https://media.example.com/movie.mp4", kind: "media" },
    -1000
  );
  assert.equal(verifyProxyToken(expired), null);
});

test("parseMovieBoxHomePayload parses operatingList banners and section rails", () => {
  const feed = parseMovieBoxHomePayload({
    data: {
      operatingList: [
        {
          type: "BANNER",
          banner: {
            items: [
              {
                subjectId: "tt15239678",
                title: "Dune: Part Two",
                subjectType: 1,
                imdbRatingValue: "8.6",
                releaseDate: "2024-03-01",
                genre: "Sci-Fi, Adventure",
                cover: { url: "https://img.example.com/dune.jpg" },
              },
            ],
          },
        },
        {
          id: "trending",
          title: "Trending Movies",
          subjects: [
            {
              subjectId: "show-99",
              title: "Night Signal",
              subjectType: 2,
              imdbRatingValue: 8.2,
              releaseDate: "2025-01-10",
              genre: "Thriller, Sci-Fi",
            },
          ],
        },
      ],
    },
  });

  assert.ok(feed);
  assert.equal(feed.featuredBanners.length, 1);
  assert.equal(feed.featuredBanners[0].kind, "movie");
  assert.equal(feed.sections.length, 1);
  assert.equal(feed.sections[0].items[0].kind, "tv_series");
  assert.ok(feed.genres.includes("Sci-Fi"));
});

test("parseMovieBoxStreamPayload sorts qualities descending and wraps downloads with signed proxy", () => {
  const resolved = parseMovieBoxStreamPayload(
    {
      title: "Dune: Prophecy",
      intro: { start_sec: 10, end_sec: 55 },
      streams: [
        {
          url: "https://cdn.example.com/480.mp4",
          format: "MP4",
          quality: "480p",
          size_mb: 310,
        },
        {
          url: "https://cdn.example.com/master.m3u8",
          format: "HLS",
          quality: "1080p",
          headers: { Referer: "https://source.example.com" },
        },
        {
          url: "https://cdn.example.com/1080.mp4",
          format: "MP4",
          quality: "1080p",
          size_mb: 1120,
        },
      ],
    },
    "dune-prophecy",
    1,
    2
  );

  assert.ok(resolved);
  assert.equal(resolved.sources.length, 3);
  assert.equal(resolved.sources[0].qualityLabel, "1080p");
  assert.equal(resolved.sources[0].format, "MP4");
  assert.match(resolved.sources[0].downloadUrl, /^\/api\/movies\/proxy\?token=/);
  assert.match(resolved.sources[0].downloadUrl, /&download=1$/);
  assert.match(resolved.sources[1].url, /^\/api\/movies\/proxy\?token=/);
  assert.deepEqual(resolved.introWindow, { startSec: 10, endSec: 55 });
  assert.equal(resolved.subtitleHeading, "Season 1 · Episode 2");
});

test("fallback catalogue, detail, playback, and VTT serializer return valid data", () => {
  const home = getFallbackHomeFeed();
  assert.ok(home.featuredBanners.length >= 3);
  assert.ok(home.sections.length >= 3);

  const moviesOnly = getFallbackCatalogue({ kind: "movie", sort: "top_rated" });
  assert.ok(moviesOnly.every((m) => m.kind === "movie"));

  const detail = getFallbackDetail("sintel-open");
  assert.ok(detail);
  assert.equal(detail.title, "Sintel");

  const playback = getFallbackPlayback("dune-prophecy", 1, 2);
  assert.ok(playback);
  assert.ok(playback.sources.length >= 3);
  assert.ok(playback.subtitles.length >= 2);

  const vtt = serializeCuesToVtt(playback.subtitles[0].cues);
  assert.ok(vtt.startsWith("WEBVTT"));
  assert.ok(vtt.includes("-->"));
});
