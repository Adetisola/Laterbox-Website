import assert from "node:assert/strict";
import test from "node:test";
import {
  extractMetadataAndReaderFromHtml,
  getDateGroupLabel,
  getSeedInboxLinks,
  inferPlatformAndType,
  validatePublicWebUrl,
} from "../inbox-utils.ts";
import { isPrivateOrLocalIpLiteral } from "../shared-title.ts";

test("validatePublicWebUrl accepts public urls and blocks private or dangerous protocols", () => {
  const ok = validatePublicWebUrl("example.com/posts/calm-ui");
  assert.ok(ok);
  assert.equal(ok.toString(), "https://example.com/posts/calm-ui");

  assert.equal(validatePublicWebUrl("javascript:alert(1)"), null);
  assert.equal(validatePublicWebUrl("file:///etc/passwd"), null);
  assert.equal(validatePublicWebUrl("http://localhost:8080"), null);
  assert.equal(validatePublicWebUrl("http://127.0.0.1/inbox"), null);
  assert.equal(validatePublicWebUrl("https://192.168.0.10/admin"), null);
  assert.equal(validatePublicWebUrl("https://10.2.3.4/secret"), null);
  assert.equal(validatePublicWebUrl("https://100.64.0.1/internal"), null);
  assert.equal(validatePublicWebUrl("https://[::1]/secret"), null);
  assert.equal(validatePublicWebUrl("https://[fc00::1]/secret"), null);
  assert.equal(validatePublicWebUrl("https://[fe80::1]/secret"), null);
  assert.equal(validatePublicWebUrl("https://[::ffff:127.0.0.1]/secret"), null);
  assert.equal(validatePublicWebUrl("https://[0:0:0:0:0:ffff:7f00:1]/secret"), null);
  assert.equal(validatePublicWebUrl("https://2130706433/secret"), null);
  assert.equal(isPrivateOrLocalIpLiteral("0:0:0:0:0:ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrLocalIpLiteral("0:0:0:0:0:ffff:7f00:1"), true);
  assert.equal(isPrivateOrLocalIpLiteral("93.184.216.34"), false);
});

test("inferPlatformAndType maps YouTube, X, GitHub, and articles accurately", () => {
  const yt = inferPlatformAndType(new URL("https://www.youtube.com/watch?v=abc"));
  assert.equal(yt.platform, "YouTube");
  assert.equal(yt.contentType, "VIDEO");
  assert.equal(yt.mediaReady, true);

  const xPost = inferPlatformAndType(new URL("https://x.com/user/status/123"));
  assert.equal(xPost.platform, "X");
  assert.equal(xPost.contentType, "DISCUSSION");

  const gh = inferPlatformAndType(new URL("https://github.com/Adetisola/Laterbox"));
  assert.equal(gh.platform, "GitHub");
  assert.equal(gh.contentType, "PRODUCT");

  const essay = inferPlatformAndType(new URL("https://gwern.net/about"));
  assert.equal(essay.platform, "Web");
  assert.equal(essay.contentType, "ARTICLE");
});

test("extractMetadataAndReaderFromHtml strips chrome and extracts clean reader paragraphs", () => {
  const html = `
    <html>
      <head>
        <title>Fallback Title</title>
        <meta property="og:title" content="Calm Local-First Software &amp; Archives" />
        <meta name="description" content="Designing quiet tools without friction." />
        <meta property="og:image" content="/cover.jpg" />
      </head>
      <body>
        <nav><p>Ignore navigation menu paragraph that happens to be quite long enough.</p></nav>
        <script>console.log("ignore me");</script>
        <article>
          <p>Short note</p>
          <p>When interfaces quiet down, content breathes. Across reading apps and media archives, gentle hierarchy wins attention effortlessly.</p>
          <p>Local-first storage ensures everything you save remains searchable and readable offline without waiting for network round-trips.</p>
        </article>
      </body>
    </html>
  `;

  const extracted = extractMetadataAndReaderFromHtml(
    html,
    new URL("https://example.org/essay")
  );
  assert.equal(extracted.title, "Calm Local-First Software & Archives");
  assert.equal(extracted.description, "Designing quiet tools without friction.");
  assert.equal(extracted.thumbnailUrl, "https://example.org/cover.jpg");
  assert.equal(extracted.articleParagraphs.length, 2);
  assert.ok(!extracted.articleParagraphs[0].includes("Ignore navigation"));
  assert.ok(extracted.readMinutes >= 1);
});

test("getDateGroupLabel and getSeedInboxLinks group items accurately", () => {
  const fixedNow = new Date(2026, 11, 2, 15, 0, 0).getTime();
  assert.equal(getDateGroupLabel(fixedNow - 1000 * 60 * 30, fixedNow), "Today");
  assert.equal(
    getDateGroupLabel(fixedNow - 24 * 3600 * 1000, fixedNow),
    "Yesterday"
  );
  assert.equal(
    getDateGroupLabel(fixedNow - 3 * 24 * 3600 * 1000, fixedNow),
    "Earlier this week"
  );
  assert.equal(
    getDateGroupLabel(fixedNow - 14 * 24 * 3600 * 1000, fixedNow),
    "Older"
  );

  const seed = getSeedInboxLinks(fixedNow);
  assert.equal(seed.length, 4);
  assert.equal(seed.some((s) => s.title.toLowerCase().includes("ask laterbox")), false);
});

test("extractMetadataAndReaderFromHtml preserves apostrophes inside double-quoted meta tags", () => {
  const html = `
    <html>
      <head>
        <meta property="og:title" content="Don't Make Me Think: Steve Krug's Classic" />
        <meta content="It's a timeless UX guide &amp; handbook." name="description" />
      </head>
      <body><article><p>Reading paragraph with enough characters to be included in reader extraction cleanly.</p></article></body>
    </html>
  `;
  const extracted = extractMetadataAndReaderFromHtml(
    html,
    new URL("https://example.org/dont-make-me-think")
  );
  assert.equal(extracted.title, "Don't Make Me Think: Steve Krug's Classic");
  assert.equal(extracted.description, "It's a timeless UX guide & handbook.");
});

test("meta content preserves quoted > and only uses the exact content attribute", () => {
  const preview = extractMetadataAndReaderFromHtml(
    `<meta DATA-PROPERTY="og:description" property="og:title"
       data-content="Wrong title" content="One > Two">
     <meta name='description' data-content='Wrong description' content='A "quote" > B'>`,
    new URL("https://example.com/article"),
  );
  assert.equal(preview.title, "One > Two");
  assert.equal(preview.description, 'A "quote" > B');
});
