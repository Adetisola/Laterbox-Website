import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildAndroidIntentUrl,
  buildCanonicalTitleUrl,
  stripHtmlTags,
  validateSharedTitleParams,
} from "../shared-title.ts";

test("validateSharedTitleParams accepts valid providers/IDs and rejects traversal or invalid IDs", () => {
  const okMovie = validateSharedTitleParams("movie", "MovieBox", "tt123456");
  assert.deepEqual(okMovie, {
    kind: "movie",
    provider: "moviebox",
    id: "tt123456",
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

test("canonical URL, intent URL, and stripHtmlTags format cleanly", () => {
  const params = { kind: "series" as const, provider: "moviebox", id: "abc_42" };
  assert.equal(
    buildCanonicalTitleUrl("https://laterbox-website.vercel.app/", params),
    "https://laterbox-website.vercel.app/series/moviebox/abc_42"
  );
  assert.equal(
    buildAndroidIntentUrl(params),
    "intent://laterbox-website.vercel.app/series/moviebox/abc_42#Intent;scheme=https;package=com.laterbox.app;end"
  );
  assert.equal(
    stripHtmlTags("<p>Hello <b>Laterbox</b> world</p>"),
    "Hello Laterbox world"
  );
});

test("assetlinks.json declares com.laterbox.app with production SHA-256 fingerprint", () => {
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

  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0].relation, [
    "delegate_permission/common.handle_all_urls",
  ]);
  assert.equal(parsed[0].target.namespace, "android_app");
  assert.equal(parsed[0].target.package_name, "com.laterbox.app");
  assert.deepEqual(parsed[0].target.sha256_cert_fingerprints, [
    "67:38:8D:12:F9:6D:7B:15:17:9E:F0:23:54:84:2F:AA:BF:AF:F9:44:A4:9C:46:6A:D3:F5:39:D2:A2:06:3E:32",
  ]);
});
