import assert from "node:assert/strict";
import test from "node:test";
import {
  canDownloadReleaseApks,
  compareSemverDesc,
  formatBytes,
  normalizeGitHubRelease,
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
  assert.equal(canDownloadReleaseApks("V1.0.65", "v1.0.65"), true);
  assert.equal(canDownloadReleaseApks("v1.0.64", "v1.0.65"), false);
  assert.equal(canDownloadReleaseApks("v1.0.0", "v1.0.65"), false);
  assert.equal(canDownloadReleaseApks("v1.0.65", null), false);
});
