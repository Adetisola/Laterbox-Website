import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import sitemap from "../../app/sitemap.ts";
import { getSafeInlineLink, parseInlineMarkdown } from "../inline-markdown.ts";
import {
  __resetReleaseFallbackCachesForTest,
  __setCacheLoaderWrapperForTest,
  extractSummaryPoints,
  fetchSitemapReleaseEntries,
  getDistributionRepo,
  getSiteBaseUrl,
  stripInlineMarkdown,
} from "../releases.ts";

test("stripInlineMarkdown removes bold, italic, code, strike, and links while keeping snake_case", () => {
  assert.equal(
    stripInlineMarkdown("**Faster playback & app performance**: Better `arm64_v8a` caching and *smoother* [notes](https://laterbox.xyz)."),
    "Faster playback & app performance: Better arm64_v8a caching and smoother notes."
  );
  assert.equal(stripInlineMarkdown("~~Old~~ and __new__ build_id"), "Old and new build_id");
});

test("extractSummaryPoints strips raw inline Markdown from bullet points", () => {
  const md = [
    "## Highlights",
    "- **Faster playback & app performance**: Reduced start latency across devices.",
    "- *Cleaner* Watch Party invites with `passcode` validation.",
    "- See [install guide](https://laterbox.xyz/installing) for details.",
  ].join("\n");

  const pts = extractSummaryPoints(md, 4);
  assert.deepEqual(pts, [
    "Faster playback & app performance: Reduced start latency across devices.",
    "Cleaner Watch Party invites with passcode validation.",
    "See install guide for details.",
  ]);
  for (const pt of pts) {
    assert.ok(!pt.includes("**"), `unexpected raw bold marker in: ${pt}`);
    assert.ok(!pt.includes("`"), `unexpected raw code marker in: ${pt}`);
  }
});

test("code spans keep Markdown, inner backticks, and whitespace as literal code", () => {
  const cases = [
    ["`__cache__`", "__cache__"],
    ["`**bold** and [a](https://example.com)`", "**bold** and [a](https://example.com)"],
    ["``a `b` c``", "a `b` c"],
    ["`  *x*  _y_ ~~z~~  `", " *x*  _y_ ~~z~~ "],
    ["`   `", "   "],
    ["` leading only`", " leading only"],
  ];
  for (const [markdown, value] of cases) {
    assert.deepEqual(parseInlineMarkdown(markdown), [{ kind: "code", value }]);
    assert.equal(stripInlineMarkdown(markdown), value);
  }
  assert.equal(stripInlineMarkdown("before  `a  b`  after"), "before a  b after");
});

test("links keep balanced destination parentheses and parse formatting inside labels", () => {
  const destination = "https://en.wikipedia.org/wiki/Kodi_(software)";
  const markdown = `[**Kodi**](${destination}) works`;
  assert.deepEqual(parseInlineMarkdown(markdown), [
    {
      kind: "link",
      destination,
      children: [{ kind: "strong", children: [{ kind: "text", value: "Kodi" }] }],
    },
    { kind: "text", value: " works" },
  ]);
  assert.equal(stripInlineMarkdown(markdown), "Kodi works");
  assert.equal(stripInlineMarkdown("[label](/a(b(c)d)e) and [bare](http://example.com)"), "label and bare");
  assert.deepEqual(getSafeInlineLink(destination), { href: destination, external: true });
  assert.deepEqual(getSafeInlineLink("http://example.com"), { href: "http://example.com", external: true });
  assert.deepEqual(getSafeInlineLink("/installing#android"), { href: "/installing#android", external: false });
});

test("unsafe link destinations leave only the formatted label", () => {
  for (const destination of [
    "javascript:alert(1)",
    "data:text/html,hi",
    "vbscript:msgbox(1)",
    "//evil.com",
    "/\\evil.com",
  ]) {
    const markdown = `[_label_](${destination})`;
    assert.deepEqual(parseInlineMarkdown(markdown), [{
      kind: "link",
      destination,
      children: [{ kind: "em", children: [{ kind: "text", value: "label" }] }],
    }]);
    assert.equal(getSafeInlineLink(destination), null, destination);
    assert.equal(stripInlineMarkdown(markdown), "label");
  }
  assert.equal(getSafeInlineLink("/\t/evil.com"), null);
});

test("intraword underscores and spaced operators stay literal", () => {
  const literal = "foo__bar__baz snake_case foo_bar_baz 2 * 3 * 4 a _ b _ c";
  assert.deepEqual(parseInlineMarkdown(literal), [{ kind: "text", value: literal }]);
  assert.equal(stripInlineMarkdown(literal), literal);
  for (const markdown of ["*x*", "_x_"]) {
    assert.deepEqual(parseInlineMarkdown(markdown), [
      { kind: "em", children: [{ kind: "text", value: "x" }] },
    ]);
    assert.equal(stripInlineMarkdown(markdown), "x");
  }
});

test("strong, emphasis, and strike produce nested tokens for release notes", () => {
  assert.deepEqual(parseInlineMarkdown("**Faster *startup* and `code`**"), [
    {
      kind: "strong",
      children: [
        { kind: "text", value: "Faster " },
        { kind: "em", children: [{ kind: "text", value: "startup" }] },
        { kind: "text", value: " and " },
        { kind: "code", value: "code" },
      ],
    },
  ]);
  assert.deepEqual(parseInlineMarkdown("***bold italic***"), [
    {
      kind: "strong",
      children: [{ kind: "em", children: [{ kind: "text", value: "bold italic" }] }],
    },
  ]);
  assert.deepEqual(parseInlineMarkdown("~~_italic_~~"), [
    { kind: "del", children: [{ kind: "em", children: [{ kind: "text", value: "italic" }] }] },
  ]);
  assert.equal(stripInlineMarkdown("**Faster *startup* and `code`**"), "Faster startup and code");
  assert.equal(stripInlineMarkdown("***bold italic*** _italic_ ~~strike~~"), "bold italic italic strike");
  assert.equal(stripInlineMarkdown("**bold *italic*** and *italic **bold***"), "bold italic and italic bold");
  assert.equal(stripInlineMarkdown("**unfinished with `code`"), "**unfinished with code");
});

test("Atom fallback sanitizes invalid updated dates while retaining valid dates", async (t) => {
  __resetReleaseFallbackCachesForTest();
  __setCacheLoaderWrapperForTest((loader) => loader);
  t.after(__resetReleaseFallbackCachesForTest);
  const repo = getDistributionRepo();
  const validDate = "2026-12-26T00:52:03Z";
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry><link rel="alternate" href="https://github.com/${repo}/releases/tag/v1.2.3"/><updated>invalid date</updated></entry>
    <entry><link rel="alternate" href="https://github.com/${repo}/releases/tag/v1.2.2"/><updated>${validDate}</updated></entry>
  </feed>`;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === `https://api.github.com/repos/${repo}/releases?per_page=2&page=1`) {
      return new Response("rate limited", { status: 429 });
    }
    assert.equal(url, `https://github.com/${repo}/releases.atom`);
    return new Response(xml, { headers: { "Content-Type": "application/atom+xml" } });
  });

  assert.deepEqual(await fetchSitemapReleaseEntries(2), [
    { tagName: "v1.2.3", publishedAt: "" },
    { tagName: "v1.2.2", publishedAt: validDate },
  ]);
});

test("sitemap encodes release tag paths and omits invalid lastModified dates", async (t) => {
  __resetReleaseFallbackCachesForTest();
  __setCacheLoaderWrapperForTest((loader) => loader);
  t.after(__resetReleaseFallbackCachesForTest);
  const validDate = "2026-12-26T00:52:03Z";
  const repo = getDistributionRepo();
  const tags = [
    { tag: "v1.2.3&stable", date: "invalid date" },
    { tag: "v1.2.3#stable", date: validDate },
  ];

  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, `https://api.github.com/repos/${repo}/releases?per_page=50&page=1`);
    return Response.json(tags.map(({ tag, date }) => ({
      tag_name: tag,
      published_at: date,
      assets: [{
        name: "Laterbox-Universal.apk",
        size: 1024,
        browser_download_url: `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/Laterbox-Universal.apk`,
      }],
    })));
  });

  const baseUrl = getSiteBaseUrl();
  const entries = await sitemap();
  const ampersand = entries.find((entry) => entry.url === `${baseUrl}/releases/v1.2.3%26stable`);
  const hash = entries.find((entry) => entry.url === `${baseUrl}/releases/v1.2.3%23stable`);
  assert.ok(ampersand);
  assert.equal(ampersand.lastModified, undefined);
  assert.equal(hash?.lastModified?.toString(), new Date(validDate).toString());
  assert.equal(entries.filter((entry) => entry.url.startsWith(`${baseUrl}/releases/`)).length, 2);
});

test("the screenshot tabpanel is focusable and contains the selected caption", () => {
  const url = new URL("../../components/ScreenshotGallery.tsx", import.meta.url);
  const source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
  let panel: ts.JsxElement | undefined;

  function findPanel(node: ts.Node) {
    if (ts.isJsxElement(node) && node.openingElement.attributes.properties.some(
      (attribute) => ts.isJsxAttribute(attribute)
        && attribute.name.getText(source) === "role"
        && attribute.initializer?.getText(source) === '"tabpanel"'
    )) {
      panel = node;
    }
    ts.forEachChild(node, findPanel);
  }

  findPanel(source);
  assert.ok(panel);
  assert.ok(panel.openingElement.attributes.properties.some(
    (attribute) => ts.isJsxAttribute(attribute)
      && attribute.name.getText(source) === "tabIndex"
      && attribute.initializer?.getText(source) === "{0}"
  ));
  assert.ok(panel.children.some(
    (child) => ts.isJsxElement(child)
      && child.openingElement.tagName.getText(source) === "p"
      && child.children.some((part) => ts.isJsxExpression(part) && part.expression?.getText(source) === "selected.caption")
  ));
});
