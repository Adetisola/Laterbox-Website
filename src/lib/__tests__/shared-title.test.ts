import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildAndroidIntentUrl,
  buildCanonicalTitleUrl,
  buildNotFoundTitleMetadata,
  buildPosterProxyUrl,
  buildSharedTitleNextMetadata,
  isHotlinkSensitivePosterHost,
  isPrivateOrLocalIpLiteral,
  isPublicHttpsImageUrl,
  parseBackendDetailPayload,
  resolveSharedTitleMetadata,
  stripHtmlTags,
  validateNeutralSharedTitleParams,
  validateSharedTitleParams,
  type SharedTitleMetadata,
} from "../shared-title.ts";

const SITE_ORIGIN = "https://laterbox.xyz";

test("validateNeutralSharedTitleParams resolves neutral routes and rejects reserved provider names", () => {
  assert.deepEqual(validateNeutralSharedTitleParams("movie", "tt15239678"), {
    kind: "movie",
    provider: "moviebox",
    id: "tt15239678",
  });
  assert.deepEqual(validateNeutralSharedTitleParams("series", "abc_42"), {
    kind: "series",
    provider: "moviebox",
    id: "abc_42",
  });

  // Bare reserved provider segment must 404 at 2-segment route
  assert.equal(validateNeutralSharedTitleParams("movie", "moviebox"), null);
  assert.equal(validateNeutralSharedTitleParams("series", "catalogue"), null);
  assert.equal(validateNeutralSharedTitleParams("movie", "ia"), null);
  assert.equal(validateNeutralSharedTitleParams("movie", "null"), null);
  assert.equal(validateNeutralSharedTitleParams("movie", "..%2Fsecret"), null);
});

test("validateSharedTitleParams accepts legacy moviebox, neutral catalogue alias, and external providers", () => {
  const legacyMovie = validateSharedTitleParams("movie", "MovieBox", "tt123456");
  assert.deepEqual(legacyMovie, {
    kind: "movie",
    provider: "moviebox",
    id: "tt123456",
  });

  const catalogueSeries = validateSharedTitleParams("series", "catalogue", "show_99");
  assert.deepEqual(catalogueSeries, {
    kind: "series",
    provider: "moviebox",
    id: "show_99",
  });

  const okSeries = validateSharedTitleParams("series", "tmdb", "tv-987_01");
  assert.deepEqual(okSeries, {
    kind: "series",
    provider: "tmdb",
    id: "tv-987_01",
  });

  assert.equal(validateSharedTitleParams("movie", "evilprovider", "123"), null);
  assert.equal(validateSharedTitleParams("movie", "moviebox", "0"), null);
  assert.equal(validateSharedTitleParams("movie", "moviebox", "null"), null);
  assert.equal(validateSharedTitleParams("movie", "moviebox", "..%2Fsecret"), null);
  assert.equal(validateSharedTitleParams("series", "tmdb", "bad/id"), null);
});

test("neutral canonical URL, intent URL, and proxy URL never expose moviebox", () => {
  const movieboxParams = { kind: "series" as const, provider: "moviebox", id: "abc_42" };
  assert.equal(
    buildCanonicalTitleUrl(`${SITE_ORIGIN}/`, movieboxParams),
    `${SITE_ORIGIN}/series/abc_42`
  );
  assert.equal(
    buildAndroidIntentUrl(movieboxParams),
    `intent://laterbox.xyz/series/abc_42#Intent;scheme=https;package=com.laterbox.app;S.browser_fallback_url=${encodeURIComponent("https://laterbox.xyz/#download")};end`
  );
  assert.equal(
    buildAndroidIntentUrl(movieboxParams, "https://staging.laterbox.xyz/"),
    `intent://laterbox.xyz/series/abc_42#Intent;scheme=https;package=com.laterbox.app;S.browser_fallback_url=${encodeURIComponent("https://staging.laterbox.xyz/#download")};end`
  );
  assert.equal(
    buildPosterProxyUrl(SITE_ORIGIN, movieboxParams),
    `${SITE_ORIGIN}/api/share-poster/series/catalogue/abc_42?v=2`
  );
  assert.equal(buildCanonicalTitleUrl(SITE_ORIGIN, movieboxParams).toLowerCase().includes("moviebox"), false);
  assert.equal(buildAndroidIntentUrl(movieboxParams).toLowerCase().includes("moviebox"), false);
  assert.equal(buildPosterProxyUrl(SITE_ORIGIN, movieboxParams).toLowerCase().includes("moviebox"), false);

  const iaParams = { kind: "movie" as const, provider: "ia", id: "charade-1963" };
  assert.equal(
    buildCanonicalTitleUrl(SITE_ORIGIN, iaParams),
    `${SITE_ORIGIN}/movie/ia/charade-1963`
  );

  // Reserved-provider ID collision on primary catalogue preserves /catalogue/{id}
  const reservedIdParams = { kind: "movie" as const, provider: "moviebox", id: "tmdb" };
  assert.equal(
    buildCanonicalTitleUrl(SITE_ORIGIN, reservedIdParams),
    `${SITE_ORIGIN}/movie/catalogue/tmdb`
  );
  assert.equal(
    buildAndroidIntentUrl(reservedIdParams).startsWith("intent://laterbox.xyz/movie/catalogue/tmdb#Intent;"),
    true
  );
  assert.equal(
    stripHtmlTags("<p>Hello <b>Laterbox</b> world</p>"),
    "Hello Laterbox world"
  );
});

test("parseBackendDetailPayload parses flat snake_case backend response and object fallback", () => {
  const base: SharedTitleMetadata = {
    kind: "movie",
    provider: "moviebox",
    id: "12345",
    providerLabel: "Laterbox Catalogue",
    title: "Shared Movie on Laterbox",
    isFallbackTitle: true,
    overview: null,
    posterUrl: null,
    posterWidth: null,
    posterHeight: null,
    year: null,
    rating: null,
    genres: [],
    canonicalUrl: `${SITE_ORIGIN}/movie/12345`,
    androidIntentUrl: buildAndroidIntentUrl({ kind: "movie", provider: "moviebox", id: "12345" }),
  };

  const parsedFlat = parseBackendDetailPayload(
    {
      title: "Dune: Part Two",
      description: "Paul Atreides unites with the Fremen.",
      cover: "https://pbcdnw.aoneroom.com/posters/dune2.jpg",
      release_date: "2024-03-01",
      imdb_rating: "8.5",
      genre: "Sci-Fi, Adventure",
    },
    base
  );
  assert.ok(parsedFlat);
  assert.equal(parsedFlat.title, "Dune: Part Two");
  assert.equal(parsedFlat.isFallbackTitle, false);
  assert.equal(parsedFlat.year, "2024");
  assert.equal(parsedFlat.rating, "8.5");
  assert.equal(parsedFlat.posterUrl, "https://pbcdnw.aoneroom.com/posters/dune2.jpg");
  assert.deepEqual(parsedFlat.genres, ["Sci-Fi", "Adventure"]);
});

test("buildSharedTitleNextMetadata emits dynamic OG & Twitter metadata for movies, series, missing fields, and legacy routes", () => {
  const movieMeta: SharedTitleMetadata = {
    kind: "movie",
    provider: "moviebox",
    id: "9988",
    providerLabel: "Laterbox Catalogue",
    title: "Dune: Part Two",
    isFallbackTitle: false,
    overview: "Paul Atreides unites with Chani and the Fremen while seeking revenge.",
    posterUrl: "https://pbcdnw.aoneroom.com/posters/dune2.jpg",
    posterWidth: 800,
    posterHeight: 1200,
    year: "2024",
    rating: "8.5",
    genres: ["Sci-Fi"],
    canonicalUrl: `${SITE_ORIGIN}/movie/9988`,
    androidIntentUrl: buildAndroidIntentUrl({ kind: "movie", provider: "moviebox", id: "9988" }),
  };

  const movieHead = buildSharedTitleNextMetadata(movieMeta, SITE_ORIGIN);
  assert.deepEqual(movieHead.title, { absolute: "Dune: Part Two (2024) | Laterbox Movies & TV" });
  assert.equal(movieHead.alternates?.canonical, `${SITE_ORIGIN}/movie/9988`);
  const ogMovie = movieHead.openGraph as {
    type?: string;
    url?: string;
    title?: string;
    images?: Array<{
      url: string;
      secureUrl?: string;
      type?: string;
      alt?: string;
      width?: number;
      height?: number;
    }>;
  };
  assert.equal(ogMovie.type, "video.movie");
  assert.equal(ogMovie.url, `${SITE_ORIGIN}/movie/9988`);
  const ogMovieImgUrl = new URL(ogMovie.images?.[0]?.url ?? "");
  assert.equal(ogMovieImgUrl.origin, SITE_ORIGIN);
  assert.equal(ogMovieImgUrl.pathname, "/api/share-poster/movie/catalogue/9988");
  assert.equal(ogMovieImgUrl.searchParams.get("v"), "2");
  assert.match(ogMovieImgUrl.searchParams.get("p") ?? "", /^[a-f0-9]{8}$/);
  assert.equal(ogMovie.images?.[0]?.secureUrl, ogMovie.images?.[0]?.url);
  assert.equal(ogMovie.images?.[0]?.type, "image/jpeg");
  assert.equal(ogMovie.images?.[0]?.width, 600);
  assert.equal(ogMovie.images?.[0]?.height, 900);
  assert.equal(ogMovie.images?.[0]?.alt, "Dune: Part Two poster");

  const twMovie = movieHead.twitter as {
    card?: string;
    images?: Array<{ url: string; alt?: string }>;
  };
  assert.equal(twMovie.card, "summary_large_image");
  assert.equal(twMovie.images?.[0]?.url, ogMovie.images?.[0]?.url);

  // Changing upstream poster URL invalidates the cache-busting poster hash
  const updatedPosterHead = buildSharedTitleNextMetadata(
    { ...movieMeta, posterUrl: "https://pbcdnw.aoneroom.com/posters/dune2-v2.jpg" },
    SITE_ORIGIN
  );
  const ogUpdated = updatedPosterHead.openGraph as { images?: Array<{ url: string }> };
  assert.notEqual(ogUpdated.images?.[0]?.url, ogMovie.images?.[0]?.url);

  // Series with public non-hotlink poster & missing overview also uses optimized /api/share-poster proxy
  const seriesMeta: SharedTitleMetadata = {
    kind: "series",
    provider: "tvmaze",
    id: "169",
    providerLabel: "TVmaze",
    title: "Breaking Bad",
    isFallbackTitle: false,
    overview: null,
    posterUrl: "https://static.tvmaze.com/uploads/images/original_untouched/501/1253519.jpg",
    posterWidth: null,
    posterHeight: null,
    year: "2008",
    rating: "9.5",
    genres: ["Drama", "Crime"],
    canonicalUrl: `${SITE_ORIGIN}/series/tvmaze/169`,
    androidIntentUrl: buildAndroidIntentUrl({ kind: "series", provider: "tvmaze", id: "169" }),
  };
  const seriesHead = buildSharedTitleNextMetadata(seriesMeta, SITE_ORIGIN);
  const ogSeries = seriesHead.openGraph as {
    type?: string;
    images?: Array<{ url: string; type?: string }>;
  };
  assert.equal(ogSeries.type, "video.tv_show");
  const ogSeriesImgUrl = new URL(ogSeries.images?.[0]?.url ?? "");
  assert.equal(ogSeriesImgUrl.origin, SITE_ORIGIN);
  assert.equal(ogSeriesImgUrl.pathname, "/api/share-poster/series/tvmaze/169");
  assert.equal(ogSeriesImgUrl.searchParams.get("v"), "2");
  assert.match(ogSeriesImgUrl.searchParams.get("p") ?? "", /^[a-f0-9]{8}$/);
  assert.equal(ogSeries.images?.[0]?.type, "image/jpeg");
  assert.match(String(seriesHead.description), /Discover Breaking Bad \(2008\) on Laterbox Movies & TV/);

  // Missing poster falls back cleanly to compressed /api/share-poster fallback image + summary card
  const missingPosterMeta: SharedTitleMetadata = {
    ...movieMeta,
    posterUrl: null,
    overview: null,
  };
  const missingPosterHead = buildSharedTitleNextMetadata(missingPosterMeta, SITE_ORIGIN);
  const ogFallback = missingPosterHead.openGraph as { images?: Array<{ url: string; type?: string }> };
  const twFallback = missingPosterHead.twitter as { card?: string };
  assert.equal(
    ogFallback.images?.[0]?.url,
    `${SITE_ORIGIN}/api/share-poster/movie/catalogue/9988?v=2&fallback=1`
  );
  assert.equal(ogFallback.images?.[0]?.type, "image/jpeg");
  assert.equal(twFallback.card, "summary");
});

test("buildNotFoundTitleMetadata and offline backend fallback remain safe", async () => {
  const notFound = buildNotFoundTitleMetadata("movie");
  assert.equal(notFound.title, "Title Not Found");

  const prevUrl = process.env.LATERBOX_MOVIEBOX_API_URL;
  process.env.LATERBOX_MOVIEBOX_API_URL = "";
  try {
    const legacyResolved = await resolveSharedTitleMetadata(
      { kind: "movie", provider: "moviebox", id: "5511" },
      SITE_ORIGIN
    );
    assert.equal(legacyResolved.isFallbackTitle, true);
    assert.equal(legacyResolved.canonicalUrl, `${SITE_ORIGIN}/movie/5511`);
    assert.equal(legacyResolved.canonicalUrl.includes("moviebox"), false);
  } finally {
    process.env.LATERBOX_MOVIEBOX_API_URL = prevUrl;
  }
});

test("resolveSharedTitleMetadata fetches /share/v1/title with X-Laterbox-Share-Key and maps metadata", async () => {
  const prevUrl = process.env.LATERBOX_MOVIEBOX_API_URL;
  const prevKey = process.env.LATERBOX_SHARE_METADATA_KEY;
  const origFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedHeader = "";

  process.env.LATERBOX_MOVIEBOX_API_URL = "https://laterbox-moviebox-api.vercel.app/";
  process.env.LATERBOX_SHARE_METADATA_KEY = "test-share-key";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    const hdrs = (init?.headers ?? {}) as Record<string, string>;
    capturedHeader = hdrs["X-Laterbox-Share-Key"] ?? "";
    return new Response(
      JSON.stringify({
        subject_id: "7788",
        subject_type: 1,
        title: "Interstellar",
        description: "A team travels through a wormhole in search of a new home.",
        cover: "https://pbcdnw.aoneroom.com/posters/interstellar.jpg",
        release_date: "2014-11-07",
        imdb_rating: "8.7",
        genre: "Sci-Fi, Drama",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const resolved = await resolveSharedTitleMetadata(
      { kind: "movie", provider: "moviebox", id: "7788" },
      SITE_ORIGIN
    );
    assert.equal(capturedUrl, "https://laterbox-moviebox-api.vercel.app/share/v1/title/7788");
    assert.equal(capturedHeader, "test-share-key");
    assert.equal(resolved.isFallbackTitle, false);
    assert.equal(resolved.title, "Interstellar");
    assert.equal(resolved.year, "2014");
    assert.equal(resolved.posterUrl, "https://pbcdnw.aoneroom.com/posters/interstellar.jpg");
  } finally {
    globalThis.fetch = origFetch;
    process.env.LATERBOX_MOVIEBOX_API_URL = prevUrl;
    process.env.LATERBOX_SHARE_METADATA_KEY = prevKey;
  }
});

test("isPublicHttpsImageUrl blocks non-https, localhost, metadata, and private IP SSRF targets", () => {
  assert.equal(isPublicHttpsImageUrl("https://cdn.example.com/poster.jpg"), true);
  assert.equal(isPublicHttpsImageUrl("https://cdn.example.com:443/poster.jpg"), true);
  assert.equal(isPublicHttpsImageUrl("https://cdn.example.com:8443/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://cdn.example.com:8080/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("http://cdn.example.com/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://localhost/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://localhost./poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://sub.localhost/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://sub.localhost./poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://service.internal./poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://127.0.0.1/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://127.1/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://0177.0.0.1/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(isPublicHttpsImageUrl("https://10.0.0.1/internal.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://172.16.5.4/internal.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://192.168.1.1/internal.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://192.0.0.1/internal.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://198.18.0.1/internal.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://198.19.255.254/internal.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://192.0.2.1/doc.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://198.51.100.1/doc.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://203.0.113.1/doc.png"), false);
  assert.equal(isPublicHttpsImageUrl("https://user:pass@cdn.example.com/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[::1]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[::127.0.0.1]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[fc00::1]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[fd12:3456:789a::1]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[fe80::1]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[::ffff:127.0.0.1]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[::ffff:7f00:1]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[64:ff9b::169.254.169.254]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[2002:7f00:1::1]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://[2001:db8::1]/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://2130706433/poster.jpg"), false);
  assert.equal(isPublicHttpsImageUrl("https://0x7f000001/poster.jpg"), false);

  // Direct IP literal checks including public IPv6 pass-through
  assert.equal(isPrivateOrLocalIpLiteral("93.184.216.34"), false);
  assert.equal(isPrivateOrLocalIpLiteral("2606:4700:4700::1111"), false);
  assert.equal(isPrivateOrLocalIpLiteral("0x7f.0.0.1"), true);
  assert.equal(isPrivateOrLocalIpLiteral("64:ff9b::8.8.8.8"), true);
  assert.equal(isPrivateOrLocalIpLiteral("2002:c0a8:0101::1"), true);
  assert.equal(isPrivateOrLocalIpLiteral("::7f00:1"), true);
});

test("resolveSharedTitleMetadata ignores LATERBOX_MOVIEBOX_API_KEY and sets redirect: error", async () => {
  const prevUrl = process.env.LATERBOX_MOVIEBOX_API_URL;
  const prevShareKey = process.env.LATERBOX_SHARE_METADATA_KEY;
  const prevLegacyKey = process.env.LATERBOX_MOVIEBOX_API_KEY;
  const origFetch = globalThis.fetch;
  let capturedHeaders: Record<string, string> = {};
  let capturedRedirect: RequestRedirect | undefined;

  process.env.LATERBOX_MOVIEBOX_API_URL = "https://api.laterbox.xyz";
  delete process.env.LATERBOX_SHARE_METADATA_KEY;
  process.env.LATERBOX_MOVIEBOX_API_KEY = "stale-legacy-secret";
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
    capturedRedirect = init?.redirect;
    return new Response(
      JSON.stringify({ title: "Arrival", release_date: "2016-11-11" }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const resolved = await resolveSharedTitleMetadata(
      { kind: "movie", provider: "moviebox", id: "arr1" },
      SITE_ORIGIN
    );
    assert.equal(resolved.title, "Arrival");
    assert.equal("X-Laterbox-Share-Key" in capturedHeaders, false);
    assert.equal(capturedRedirect, "error");
  } finally {
    globalThis.fetch = origFetch;
    if (prevUrl === undefined) delete process.env.LATERBOX_MOVIEBOX_API_URL;
    else process.env.LATERBOX_MOVIEBOX_API_URL = prevUrl;
    if (prevShareKey === undefined) delete process.env.LATERBOX_SHARE_METADATA_KEY;
    else process.env.LATERBOX_SHARE_METADATA_KEY = prevShareKey;
    if (prevLegacyKey === undefined) delete process.env.LATERBOX_MOVIEBOX_API_KEY;
    else process.env.LATERBOX_MOVIEBOX_API_KEY = prevLegacyKey;
  }
});

test("resolveSharedTitleMetadata supports tmdb and canonical providers via backend share endpoint", async () => {
  const prevUrl = process.env.LATERBOX_MOVIEBOX_API_URL;
  const prevKey = process.env.LATERBOX_SHARE_METADATA_KEY;
  process.env.LATERBOX_MOVIEBOX_API_URL = "https://laterbox-moviebox-api.vercel.app/";
  process.env.LATERBOX_SHARE_METADATA_KEY = "test-share-key";

  const seenUrls: string[] = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    seenUrls.push(String(input));
    return new Response(
      JSON.stringify({
        subject_id: "157336",
        subject_type: 1,
        title: "Interstellar",
        description: "Explorers travel through a wormhole.",
        stills: { url: "https://image.tmdb.org/t/p/w1280/interstellar.jpg" },
        release_date: "2014-11-05",
        imdb_rating: "8.7",
        genre: "Sci-Fi, Drama",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const tmdbMeta = await resolveSharedTitleMetadata(
      { kind: "movie", provider: "tmdb", id: "157336" },
      SITE_ORIGIN
    );
    assert.equal(tmdbMeta.title, "Interstellar");
    assert.equal(tmdbMeta.posterUrl, "https://image.tmdb.org/t/p/w1280/interstellar.jpg");
    assert.ok(seenUrls[0].includes("/share/v1/title/157336?provider=tmdb&kind=movie"));

    const canonMeta = await resolveSharedTitleMetadata(
      { kind: "series", provider: "canonical", id: "canon_show_1" },
      SITE_ORIGIN
    );
    assert.equal(canonMeta.title, "Interstellar");
    assert.ok(seenUrls[1].includes("/share/v1/title/canon_show_1?provider=canonical&kind=series"));
  } finally {
    globalThis.fetch = origFetch;
    process.env.LATERBOX_MOVIEBOX_API_URL = prevUrl;
    process.env.LATERBOX_SHARE_METADATA_KEY = prevKey;
  }
});

test("assetlinks.json declares com.laterbox.app and com.laterbox.app.debug with expected SHA-256 fingerprints", () => {
  const assetLinksPath = path.resolve(
    process.cwd(),
    "public/.well-known/assetlinks.json"
  );
  const raw = fs.readFileSync(assetLinksPath, "utf-8");
  const parsed = JSON.parse(raw) as Array<{
    relation: string[];
    target: {
      namespace: string;
      package_name: string;
      sha256_cert_fingerprints: string[];
    };
  }>;

  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0].relation, [
    "delegate_permission/common.handle_all_urls",
  ]);
  assert.equal(parsed[0].target.namespace, "android_app");
  assert.equal(parsed[0].target.package_name, "com.laterbox.app");
  assert.deepEqual(parsed[0].target.sha256_cert_fingerprints, [
    "67:38:8D:12:F9:6D:7B:15:17:9E:F0:23:54:84:2F:AA:BF:AF:F9:44:A4:9C:46:6A:D3:F5:39:D2:A2:06:3E:32",
  ]);

  assert.deepEqual(parsed[1].relation, [
    "delegate_permission/common.handle_all_urls",
  ]);
  assert.equal(parsed[1].target.namespace, "android_app");
  assert.equal(parsed[1].target.package_name, "com.laterbox.app.debug");
  assert.deepEqual(parsed[1].target.sha256_cert_fingerprints, [
    "68:63:56:87:51:E2:0E:EA:D8:57:6F:69:2B:0B:89:10:26:58:1E:F7:FA:59:AC:58:8A:11:2F:01:3B:13:67:56",
  ]);
});

test("isHotlinkSensitivePosterHost matches only genuine MovieBox and poster CDN domains", () => {
  assert.equal(isHotlinkSensitivePosterHost("https://pbcdnw.aoneroom.com/posters/dune2.jpg"), true);
  assert.equal(isHotlinkSensitivePosterHost("https://pbcdn.aoneroom.com/posters/interstellar.jpg"), true);
  assert.equal(isHotlinkSensitivePosterHost("https://bcdn.hakunaymatata.com/posters/x.jpg"), true);
  assert.equal(isHotlinkSensitivePosterHost("https://api.inmoviebox.com/posters/x.jpg"), true);
  assert.equal(isHotlinkSensitivePosterHost("https://moviebox.ph/posters/x.jpg"), true);
  assert.equal(isHotlinkSensitivePosterHost("https://cdn.moviebox.ph./posters/x.jpg"), true);
  assert.equal(isHotlinkSensitivePosterHost("https://movieboxonline.net/posters/x.jpg"), true);
  assert.equal(isHotlinkSensitivePosterHost("https://movieboxhd.net/posters/x.jpg"), true);

  // Must NOT send MovieBox Referer to lookalike or third-party hosts
  assert.equal(isHotlinkSensitivePosterHost("https://moviebox.evil.com/posters/x.jpg"), false);
  assert.equal(isHotlinkSensitivePosterHost("https://evil.moviebox.example.net/posters/x.jpg"), false);
  assert.equal(isHotlinkSensitivePosterHost("https://evil-pbcdn.example.com/posters/x.jpg"), false);
  assert.equal(isHotlinkSensitivePosterHost("https://aoneroom.com.evil.com/posters/x.jpg"), false);
  assert.equal(isHotlinkSensitivePosterHost("https://not-aoneroom.com/posters/x.jpg"), false);
  assert.equal(isHotlinkSensitivePosterHost("https://image.tmdb.org/t/p/w1280/x.jpg"), false);
});
