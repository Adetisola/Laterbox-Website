import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import {
  getPlaybackAudio,
  resolveMovieEpisode,
  resolveMovieWatchStart,
} from "../movie-watch-selection.ts";
import {
  getFallbackCatalogue,
  getFallbackDetail,
  getFallbackHomeFeed,
  getFallbackPlayback,
  parseSubtitleText,
  serializeCuesToVtt,
} from "../movies-catalogue-fallback.ts";
import {
  fetchMoviesCatalogue,
  isSafePublicMediaUrl,
  parseMovieBoxDetailPayload,
  parseMovieBoxHomePayload,
  parseMovieBoxStreamPayload,
  resolveMoviePlayback,
} from "../movies-server.ts";

test("isSafePublicMediaUrl blocks private networks, localhost, IPv6 local, and credentials", () => {
  assert.equal(isSafePublicMediaUrl("https://cdn.example.com/video.mp4"), true);
  assert.equal(isSafePublicMediaUrl("http://static.tvmaze.com/poster.jpg"), true);
  assert.equal(isSafePublicMediaUrl("http://localhost:3000/video.mp4"), false);
  assert.equal(isSafePublicMediaUrl("https://127.0.0.1/stream.mp4"), false);
  assert.equal(isSafePublicMediaUrl("https://10.0.0.5/stream.mp4"), false);
  assert.equal(isSafePublicMediaUrl("https://192.168.1.2/stream.mp4"), false);
  assert.equal(isSafePublicMediaUrl("https://169.254.169.254/latest"), false);
  assert.equal(isSafePublicMediaUrl("https://[::1]/stream.mp4"), false);
  assert.equal(isSafePublicMediaUrl("https://user:pass@example.com/a.mp4"), false);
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

test("parseMovieBoxStreamPayload keeps direct CDN URLs without proxying and prioritizes direct H.264 MP4", () => {
  const resolved = parseMovieBoxStreamPayload(
    {
      title: "The Man with the Bag",
      intro_start_ms: 10000,
      intro_end_ms: 55000,
      streams: [
        {
          url: "https://bcdn.hakunaymatata.com/resource/h265/480.mp4?sign=abc",
          format: "MP4",
          quality: "480p",
          codec: "hevc",
          size_mb: 310,
          headers: { "User-Agent": "okhttp/4.9.3" },
        },
        {
          url: "https://sbcdnw.hakunaymatata.com/dash/index.mpd",
          format: "DASH",
          quality: "1080p (Adaptive)",
          codec: "hevc/h264",
          headers: { Referer: "https://moviebox.ph/", Cookie: "Edge-Cache-Cookie=abc" },
        },
        {
          url: "https://bcdnxw.hakunaymatata.com/resource/1080.mp4?sign=xyz",
          format: "MP4",
          quality: "1080p",
          codec: "h264",
          size_mb: 1751,
          headers: {
            "User-Agent": "Mozilla/5.0",
            Accept: "*/*",
          },
        },
      ],
    },
    "4966777862557782312",
    1,
    2
  );

  assert.ok(resolved);
  assert.equal(resolved.sources.length, 3);
  assert.equal(resolved.sources[0].url, "https://bcdnxw.hakunaymatata.com/resource/1080.mp4?sign=xyz");
  assert.equal(resolved.sources[0].downloadUrl, "https://bcdnxw.hakunaymatata.com/resource/1080.mp4?sign=xyz");
  assert.equal(resolved.sources[0].requiresCustomHeaders, false);
  assert.equal(resolved.sources[1].requiresCustomHeaders, true);
  assert.deepEqual(resolved.sources[1].requiredHeaderKeys, ["Referer", "Cookie"]);
  assert.equal(resolved.sources[2].requiresCustomHeaders, true);
  assert.deepEqual(resolved.sources[2].requiredHeaderKeys, ["User-Agent"]);
  assert.deepEqual(resolved.introWindow, { startSec: 10, endSec: 55 });
  assert.equal(resolved.subtitleHeading, "Season 1 · Episode 2");
});

test("fallback catalogue, detail, playback, and SRT/VTT parsers work cleanly", () => {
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

  const srtParsed = parseSubtitleText(
    "\uFEFF1\r\n00:00:05,000 --> 00:00:09,500\r\n<i>Hello</i> world\r\n\r\n2\r\n00:00:10,000 --> 00:00:14,000\r\nSecond line\r\n"
  );
  assert.equal(srtParsed.length, 2);
  assert.equal(srtParsed[0].startSec, 5);
  assert.equal(srtParsed[0].text, "Hello world");
});

test("parseMovieBoxDetailPayload parses real seasons, episodes > 12, cast stars, and dub options", () => {
  const detail = parseMovieBoxDetailPayload({
    subject_id: "series_901",
    title: "Long Running Drama",
    subject_type: 2,
    description: "Multi-season hit.",
    release_date: "2023-05-01",
    duration: 2700,
    imdb_rating: 8.7,
    genre: "Drama, Thriller",
    original_language: "English",
    detail_path: "long-running-drama",
    stars: [
      { staff_id: "1", name: "Ada Lovelace" },
      { staff_id: "2", name: "Alan Turing" },
      { staff_id: "3", name: "Ada Lovelace" },
    ],
    dubs: [
      { subject_id: "series_901_hi", lang_name: "Hindi", language: "hi", detail_path: "long-running-drama-hi" },
      { subject_id: "series_901_fr", lang_name: "French", language: "fr", detail_path: "long-running-drama-fr" },
    ],
    seasons: [
      { season: 1, episode_count: 16, all_ep: Array.from({ length: 16 }, (_, i) => i + 1) },
      { season: 2, episode_count: 5, all_ep: [1, 2, 3, 4, 5] },
    ],
  });

  assert.ok(detail);
  assert.equal(detail.kind, "tv_series");
  assert.equal(detail.seasonsCount, 2);
  assert.equal(detail.episodesCount, 21);
  assert.equal(detail.seasons.length, 2);
  assert.equal(detail.seasons[0].episodes.length, 16);
  assert.equal(detail.seasons[1].episodes.length, 5);
  assert.deepEqual(detail.cast, ["Ada Lovelace", "Alan Turing"]);
  assert.equal(detail.dubOptions.length, 3);
  assert.equal(detail.dubOptions[0].id, "series_901");
  assert.equal(detail.dubOptions[1].id, "series_901_hi");
  assert.equal(detail.dubOptions[1].detailPath, "long-running-drama-hi");
});

const guest = { uid: "test", idToken: "fixture-token", clientIp: "192.0.2.1", issuedAt: 0, expiresAt: 60 };

function toUrl(input: Parameters<typeof fetch>[0]) {
  return new URL(input instanceof Request ? input.url : input);
}

function mockMovieBox(t: TestContext, handler: (url: URL) => Response) {
  const priorKey = process.env.LATERBOX_WEB_SERVICE_KEY;
  process.env.LATERBOX_WEB_SERVICE_KEY = "fixture-service-key";
  t.after(() => {
    if (priorKey === undefined) delete process.env.LATERBOX_WEB_SERVICE_KEY;
    else process.env.LATERBOX_WEB_SERVICE_KEY = priorKey;
  });
  return t.mock.method(globalThis, "fetch", async (url: Parameters<typeof fetch>[0]) => handler(toUrl(url)));
}

test("browse and search classify Short Dramas before applying the catalogue tab", async (t) => {
  const rows = [
    { subject_id: "series", subject_type: 2, type: "tv_series", title: "Series" },
    { subject_id: "short-7", subject_type: "7", type: "series", title: "Mini Series" },
    { subjectId: "short-label", subjectType: 2, type: "short_drama", title: "Short with a label" },
  ];
  const fetch = mockMovieBox(t, (url) => url.pathname === "/search"
    ? Response.json({ results: rows })
    : Response.json({ items: rows }));

  for (const q of [undefined, "series"]) {
    const shorts = await fetchMoviesCatalogue({ kind: "short_drama", q }, guest);
    const series = await fetchMoviesCatalogue({ kind: "tv_series", q }, guest);
    assert.deepEqual(shorts.items.map(({ id, kind }) => [id, kind]),
      [["short-7", "short_drama"], ["short-label", "short_drama"]]);
    assert.deepEqual(series.items.map(({ id }) => id), ["series"]);
  }
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url] }) => toUrl(url).pathname),
    ["/tv-series", "/tv-series", "/search", "/search"]);
  assert.equal(parseMovieBoxDetailPayload({ subject: rows[1] })?.kind, "short_drama");
});

test("season switches and progress restore use real sparse episode numbers", () => {
  const detail = parseMovieBoxDetailPayload({
    subject_id: "series", subject_type: 2, title: "Sparse Series",
    seasons: [
      { season: 2, episode_count: 21, all_ep: [4, 9] },
      { season: 3, episode_count: 12, episodes: [{ episode_number: 7 }, { episode_number: 11 }] },
      { season: 4, episode_count: 2, all_ep: [] },
    ],
  });
  assert.ok(detail);
  assert.deepEqual(resolveMovieWatchStart(detail), { seasonNumber: 2, episodeNumber: 4, resumeAt: null });
  assert.equal(resolveMovieEpisode(detail.seasons, 3)?.episodeNumber, 7);
  assert.equal(resolveMovieEpisode(detail.seasons, 3, 1)?.episodeNumber, 7);
  assert.deepEqual(resolveMovieWatchStart(detail, { seasonNumber: 3, episodeNumber: 11, positionSec: 83 }),
    { seasonNumber: 3, episodeNumber: 11, resumeAt: 83 });
  assert.deepEqual(resolveMovieWatchStart(detail, { seasonNumber: 3, episodeNumber: 9, positionSec: 83 }),
    { seasonNumber: 3, episodeNumber: 7, resumeAt: null });
  for (const missingSeason of [4, 8]) {
    assert.deepEqual(resolveMovieWatchStart(detail, { seasonNumber: missingSeason, episodeNumber: 9, positionSec: 83 }),
      { seasonNumber: 2, episodeNumber: 4, resumeAt: null });
  }
});

test("HTTP 200 fallback streams preserve the resolved audio identity and use its captions", async (t) => {
  const fetch = mockMovieBox(t, (url) => {
    if (url.pathname.endsWith("/captions")) return Response.json({ captions: [] });
    return Response.json({
      subject_id: "spanish-track",
      fallback_dub_subject_id: "english-track",
      fallback_dub: "English",
      streams: [{ url: "https://cdn.example.com/stream.mp4" }],
    });
  });
  const result = await resolveMoviePlayback({ id: "spanish-track", kind: "tv_series", season: 2, episode: 7 }, guest);
  assert.ok(result);
  assert.equal(result.fallbackDubSubjectId, "english-track");
  assert.deepEqual(result.resolvedAudio, { subjectId: "english-track", label: "English" });
  assert.deepEqual(getPlaybackAudio(result, { id: "spanish-track", label: "Spanish" }, []),
    { subjectId: "english-track", label: "English", mismatch: true });
  const captionsRequest = toUrl(fetch.mock.calls[1].arguments[0]);
  assert.equal(captionsRequest.searchParams.get("dub_subject_id"), "english-track");
  assert.equal(captionsRequest.searchParams.get("se"), "2");
  assert.equal(captionsRequest.searchParams.get("ep"), "7");

  const direct = parseMovieBoxStreamPayload({
    subject_id: "spanish-track", streams: [{ url: "https://cdn.example.com/spanish.mp4" }],
  }, "spanish-track");
  assert.ok(direct);
  assert.deepEqual(getPlaybackAudio(direct, { id: "spanish-track", label: "Spanish" }, []),
    { subjectId: "spanish-track", label: "Spanish", mismatch: false });
});
