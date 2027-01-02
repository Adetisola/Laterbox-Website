import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import sitemap from "../../app/sitemap.ts";
import {
  getInlineTokensPlainText,
  getSafeInlineLink,
  MAX_INLINE_NESTING_DEPTH,
  parseInlineMarkdown,
  type InlineToken,
} from "../inline-markdown.ts";
import {
  __resetReleaseFallbackCachesForTest,
  __setCacheLoaderWrapperForTest,
  buildReleaseDetailPath,
  extractSummaryPoints,
  fetchChangelogPage,
  fetchReleaseByTag,
  fetchSitemapReleaseEntries,
  getDistributionRepo,
  getSiteBaseUrl,
  isValidReleaseTag,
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

function loadReleaseNotesMarkdownComponent(): React.ComponentType<{ markdown: string }> {
  const url = new URL("../../components/ReleaseNotesMarkdown.tsx", import.meta.url);
  const raw = readFileSync(url, "utf8");
  const transpiled = ts.transpileModule(raw, {
    fileName: url.pathname,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} as { ReleaseNotesMarkdown?: React.ComponentType<{ markdown: string }> } };
  const fakeRequire = (specifier: string) => {
    if (specifier === "react") return React;
    if (specifier === "../lib/inline-markdown.ts") {
      return {
        getInlineTokensPlainText,
        getSafeInlineLink,
        MAX_INLINE_NESTING_DEPTH,
        parseInlineMarkdown,
      };
    }
    throw new Error(`Unexpected require in ReleaseNotesMarkdown test: ${specifier}`);
  };
  new Function("require", "module", "exports", transpiled)(fakeRequire, mod, mod.exports);
  assert.ok(mod.exports.ReleaseNotesMarkdown);
  return mod.exports.ReleaseNotesMarkdown;
}

function measureMaxInlineDepth(tokens: InlineToken[]): number {
  let maxDepth = 0;
  const stack: Array<{ tokens: InlineToken[]; index: number; depth: number }> = [
    { tokens, index: 0, depth: 0 },
  ];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.tokens.length) {
      stack.pop();
      continue;
    }
    const token = frame.tokens[frame.index++];
    if ("children" in token) {
      const nextDepth = frame.depth + 1;
      if (nextDepth > maxDepth) maxDepth = nextDepth;
      stack.push({ tokens: token.children, index: 0, depth: nextDepth });
    }
  }
  return maxDepth;
}

test("pathological unclosed link destinations and interleaved openers run in linear time", () => {
  const cases = [
    "[]((".repeat(8000),
    "[".repeat(4000) + "*a ".repeat(4000) + "]".repeat(4000),
    "[".repeat(100) + "**a*".repeat(4000),
  ];
  for (const input of cases) {
    const start = performance.now();
    const tokens = parseInlineMarkdown(input);
    const elapsedMs = performance.now() - start;
    assert.ok(tokens.length > 0);
    assert.ok(
      elapsedMs < 250,
      `Expected linear-time parse (<250ms), took ${elapsedMs.toFixed(1)}ms for input length ${input.length}`
    );
  }
});

test("deeply nested inline markdown caps depth and renders without stack overflow", () => {
  const ReleaseNotesMarkdown = loadReleaseNotesMarkdownComponent();
  const cases = [
    {
      input: " *a".repeat(2000) + "deep" + "a* ".repeat(2000),
      expected: "a".repeat(2000) + "deep" + "a".repeat(2000),
    },
    {
      input: " **a".repeat(2000) + "deep" + "a** ".repeat(2000),
      expected: "a".repeat(2000) + "deep" + "a".repeat(2000),
    },
    {
      input: " ~~a".repeat(2000) + "deep" + "a~~ ".repeat(2000),
      expected: "a".repeat(2000) + "deep" + "a".repeat(2000),
    },
  ];
  for (const { input, expected } of cases) {
    const tokens = parseInlineMarkdown(input);
    const depth = measureMaxInlineDepth(tokens);
    assert.equal(depth, MAX_INLINE_NESTING_DEPTH, `Expected depth capped at ${MAX_INLINE_NESTING_DEPTH}, got ${depth}`);
    assert.equal(stripInlineMarkdown(input).replace(/\s+/g, ""), expected);
    assert.equal(getInlineTokensPlainText(tokens).replace(/\s+/g, ""), expected);
    const html = renderToStaticMarkup(React.createElement(ReleaseNotesMarkdown, { markdown: input }));
    assert.ok(html.includes("deep"));
  }
});

test("rule-of-3 emphasis matching stays fast as literal brackets close", () => {
  const input = "[".repeat(10000) + " **a".repeat(10000) + "a*x]".repeat(10000);
  const start = performance.now();
  const tokens = parseInlineMarkdown(input);
  const elapsedMs = performance.now() - start;

  assert.ok(getInlineTokensPlainText(tokens).endsWith("x]"));
  assert.ok(elapsedMs < 150, `Parsing ${input.length} characters took ${elapsedMs.toFixed(1)}ms`);
});

test("backtick lookup stays fast across many distinct unmatched run widths", () => {
  const input = Array.from({ length: 1024 }, (_, index) => "`".repeat(index + 1)).join("x");
  const start = performance.now();
  const tokens = parseInlineMarkdown(input);
  const elapsedMs = performance.now() - start;

  assert.deepEqual(tokens, [{ kind: "text", value: input }]);
  assert.ok(elapsedMs < 150, `Parsing ${input.length} characters took ${elapsedMs.toFixed(1)}ms`);

  // The escaped first backtick leaves a shorter opening run. Closing runs
  // inside code spans are still read literally, including after a backslash.
  assert.deepEqual(parseInlineMarkdown("\\``code\\`"), [
    { kind: "text", value: "`" },
    { kind: "code", value: "code\\" },
  ]);
});

test("CommonMark flanking handles punctuation and symbols around emphasis", () => {
  const ReleaseNotesMarkdown = loadReleaseNotesMarkdownComponent();
  for (const [markdown, expected] of [
    ["*note**: details", "<em>note</em>*: details"],
    ["(*note**: details)", "(<em>note</em>*: details)"],
    ["(*beta** release)", "(<em>beta</em>* release)"],
    ['"*quote**"', "&quot;<em>quote</em>*&quot;"],
    ["(*emoji**😀)", "(<em>emoji</em>*😀)"],
  ]) {
    const html = renderToStaticMarkup(React.createElement(ReleaseNotesMarkdown, { markdown }));
    assert.ok(html.includes(expected), html);
  }
  assert.equal(stripInlineMarkdown("😀_text_😀"), "😀text😀");
});

test("emphasis crosses literal brackets and stays scoped to committed link labels", () => {
  const text = "Handle unmatched [ in regexes";
  assert.deepEqual(parseInlineMarkdown(`**${text}**`), [
    { kind: "strong", children: [{ kind: "text", value: text }] },
  ]);
  assert.equal(stripInlineMarkdown(`**${text}**`), text);

  assert.deepEqual(parseInlineMarkdown("[*guide](/installing)* notes"), [
    { kind: "link", destination: "/installing", children: [{ kind: "text", value: "*guide" }] },
    { kind: "text", value: "* notes" },
  ]);
  assert.deepEqual(parseInlineMarkdown("**[guide](/installing)**"), [
    {
      kind: "strong",
      children: [
        { kind: "link", destination: "/installing", children: [{ kind: "text", value: "guide" }] },
      ],
    },
  ]);
  assert.deepEqual(parseInlineMarkdown("*[guide*](/installing)"), [
    { kind: "text", value: "*" },
    { kind: "link", destination: "/installing", children: [{ kind: "text", value: "guide*" }] },
  ]);
});

test("nested link syntax keeps only the innermost link and preserves enclosing brackets", () => {
  const input = "[[Install guide](/installing)](/changelog) [next](/next)";
  assert.deepEqual(parseInlineMarkdown(input), [
    { kind: "text", value: "[" },
    { kind: "link", destination: "/installing", children: [{ kind: "text", value: "Install guide" }] },
    { kind: "text", value: "](/changelog) " },
    { kind: "link", destination: "/next", children: [{ kind: "text", value: "next" }] },
  ]);
  const deeplyNested = "[".repeat(2000) + "deep" + "](/installing)".repeat(2000);
  assert.equal(measureMaxInlineDepth(parseInlineMarkdown(deeplyNested)), 1);
  assert.equal(stripInlineMarkdown(deeplyNested), "[".repeat(1999) + "deep" + "](/installing)".repeat(1999));
});

test("escaped ASCII punctuation in a link destination is decoded before rendering", () => {
  const ReleaseNotesMarkdown = loadReleaseNotesMarkdownComponent();
  for (const [markdown, href] of [
    [String.raw`[guide](/installing/Android\(TV\))`, "/installing/Android(TV)"],
    [String.raw`[guide](/docs/a\)b\#section)`, "/docs/a)b#section"],
    [String.raw`[guide](/docs/a\(b)`, "/docs/a(b"],
  ]) {
    const html = renderToStaticMarkup(React.createElement(ReleaseNotesMarkdown, { markdown }));
    assert.ok(html.includes(`<a href="${href}"`), html);
    assert.equal(stripInlineMarkdown(markdown), "guide");
  }

  for (const markdown of [String.raw`[guide](/\evil.com)`, String.raw`[guide](/\\evil.com)`]) {
    const html = renderToStaticMarkup(React.createElement(ReleaseNotesMarkdown, { markdown }));
    assert.ok(!html.includes("<a "), html);
  }
});

test("CommonMark rule-of-3 handles intraword asterisk emphasis", () => {
  assert.deepEqual(parseInlineMarkdown("**Fixed 2*3px layout**"), [
    { kind: "strong", children: [{ kind: "text", value: "Fixed 2*3px layout" }] },
  ]);
  assert.equal(stripInlineMarkdown("**Fixed 2*3px layout**"), "Fixed 2*3px layout");

  assert.deepEqual(parseInlineMarkdown("**a*b*c**"), [
    {
      kind: "strong",
      children: [
        { kind: "text", value: "a" },
        { kind: "em", children: [{ kind: "text", value: "b" }] },
        { kind: "text", value: "c" },
      ],
    },
  ]);
  assert.equal(stripInlineMarkdown("**a*b*c**"), "abc");

  assert.deepEqual(parseInlineMarkdown("*a**b**c*"), [
    {
      kind: "em",
      children: [
        { kind: "text", value: "a" },
        { kind: "strong", children: [{ kind: "text", value: "b" }] },
        { kind: "text", value: "c" },
      ],
    },
  ]);
  assert.equal(stripInlineMarkdown("*a**b**c*"), "abc");
});

test("backslash escapes keep ASCII punctuation literal outside code spans only", () => {
  assert.deepEqual(parseInlineMarkdown("\\[guide](/installing)"), [
    { kind: "text", value: "[guide](/installing)" },
  ]);
  assert.deepEqual(parseInlineMarkdown("\\*not italic\\*"), [
    { kind: "text", value: "*not italic*" },
  ]);
  assert.equal(stripInlineMarkdown("\\[guide](/installing) and \\*not italic\\*"), "[guide](/installing) and *not italic*");
  assert.deepEqual(parseInlineMarkdown("`\\[a]`"), [
    { kind: "code", value: "\\[a]" },
  ]);
  assert.equal(stripInlineMarkdown("`\\[a]`"), "\\[a]");
  assert.deepEqual(parseInlineMarkdown("\\\\*em*"), [
    { kind: "text", value: "\\" },
    { kind: "em", children: [{ kind: "text", value: "em" }] },
  ]);
});

test("getSafeInlineLink rejects ASCII C0 control characters and DEL", () => {
  for (const destination of [
    "/\x00/evil.com",
    "/\x01/evil.com",
    "/\x1f/evil.com",
    "/\x7f/evil.com",
    "https://example.com/\x01foo",
    "https://example.com/\x7ffoo",
  ]) {
    assert.equal(getSafeInlineLink(destination), null, JSON.stringify(destination));
  }
});

test("ReleaseNotesMarkdown suppresses focusable anchors for visually blank labels", () => {
  const ReleaseNotesMarkdown = loadReleaseNotesMarkdownComponent();
  for (const md of [
    "[](/installing)",
    "[   ](/installing)",
    "[` `](/installing)",
    "[**` `**](/installing)",
    "[\u200B](/installing)",
    "[\u034F \u115F\uFE0F\u{E0100}](/installing)",
  ]) {
    const html = renderToStaticMarkup(React.createElement(ReleaseNotesMarkdown, { markdown: md }));
    assert.ok(!html.includes("<a "), `expected no <a> for ${JSON.stringify(md)}, got: ${html}`);
  }
  const validHtml = renderToStaticMarkup(
    React.createElement(ReleaseNotesMarkdown, { markdown: "[gui\u200Bde](/installing)" })
  );
  assert.ok(validHtml.includes('<a href="/installing"'));
  assert.ok(validHtml.includes(">gui\u200Bde</a>"));
});

test("sitemap filters invalid release tags matching fetchReleaseByTag and encodes valid tags", async (t) => {
  __resetReleaseFallbackCachesForTest();
  __setCacheLoaderWrapperForTest((loader) => loader);
  t.after(__resetReleaseFallbackCachesForTest);
  assert.equal(isValidReleaseTag("android/v1.2.3"), false);
  assert.equal(isValidReleaseTag("v1.2.3#stable"), true);
  assert.equal(buildReleaseDetailPath("v1.2.3#stable"), "/releases/v1.2.3%23stable");
  assert.equal(buildReleaseDetailPath("v1.2.3&stable"), "/releases/v1.2.3%26stable");

  const validDate = "2026-12-26T00:52:03Z";
  const repo = getDistributionRepo();
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, `https://api.github.com/repos/${repo}/releases?per_page=50&page=1`);
    return Response.json([
      {
        tag_name: "android/v1.2.3",
        published_at: validDate,
        assets: [{
          name: "Laterbox-Universal.apk",
          size: 1024,
          browser_download_url: `https://github.com/${repo}/releases/download/android%2Fv1.2.3/Laterbox-Universal.apk`,
        }],
      },
      {
        tag_name: "v1.2.3#stable",
        published_at: validDate,
        assets: [{
          name: "Laterbox-Universal.apk",
          size: 1024,
          browser_download_url: `https://github.com/${repo}/releases/download/v1.2.3%23stable/Laterbox-Universal.apk`,
        }],
      },
      {
        tag_name: "v1.2.3&stable",
        published_at: validDate,
        assets: [{
          name: "Laterbox-Universal.apk",
          size: 1024,
          browser_download_url: `https://github.com/${repo}/releases/download/v1.2.3%26stable/Laterbox-Universal.apk`,
        }],
      },
    ]);
  });

  const baseUrl = getSiteBaseUrl();
  const entries = await sitemap();
  const releaseUrls = entries
    .map((entry) => entry.url)
    .filter((url) => url.startsWith(`${baseUrl}/releases/`));
  assert.deepEqual(releaseUrls, [
    `${baseUrl}/releases/v1.2.3%23stable`,
    `${baseUrl}/releases/v1.2.3%26stable`,
  ]);
});

function makeAuditRelease(tag: string) {
  const repo = getDistributionRepo();
  return {
    tag_name: tag,
    published_at: "2026-12-26T00:52:03Z",
    assets: [{
      name: "Laterbox-Universal.apk",
      size: 1024,
      digest: "sha256:" + "a".repeat(64),
      browser_download_url: `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/Laterbox-Universal.apk`,
    }],
  };
}

test("bare release tags resolve exactly before trying a v prefix on upstream 404", async (t) => {
  __resetReleaseFallbackCachesForTest();
  __setCacheLoaderWrapperForTest((loader) => loader);
  t.after(__resetReleaseFallbackCachesForTest);
  const tagRequests: string[] = [];
  const baseUrl = `https://api.github.com/repos/${getDistributionRepo()}/releases`;

  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === `${baseUrl}/latest`) return Response.json(makeAuditRelease("v1.2.3"));
    assert.ok(url.startsWith(`${baseUrl}/tags/`), url);
    const tag = url.slice(`${baseUrl}/tags/`.length);
    tagRequests.push(tag);
    if (tag === "1.2.4") return new Response(null, { status: 404 });
    if (tag === "1.2.5") return Response.json({ ...makeAuditRelease(tag), draft: true });
    return Response.json(makeAuditRelease(tag));
  });

  const exact = await fetchReleaseByTag("1.2.3");
  assert.ok(exact.ok);
  assert.equal(exact.release.tagName, "1.2.3");

  const fallback = await fetchReleaseByTag("1.2.4");
  assert.ok(fallback.ok);
  assert.equal(fallback.release.tagName, "v1.2.4");

  const draft = await fetchReleaseByTag("1.2.5");
  assert.ok(!draft.ok);
  assert.equal(draft.kind, "not_found");
  assert.deepEqual(tagRequests, ["1.2.3", "1.2.4", "v1.2.4", "1.2.5"]);
});

test("changelog omits releases whose tags cannot be opened by the detail route", async (t) => {
  __resetReleaseFallbackCachesForTest();
  __setCacheLoaderWrapperForTest((loader) => loader);
  t.after(__resetReleaseFallbackCachesForTest);
  const invalidTag = "android/v1.2.3";
  const validTag = "1.2.3";
  const repo = getDistributionRepo();
  let useAtom = false;

  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === `https://github.com/${repo}/releases.atom`) {
      const entries = [invalidTag, validTag].map((tag) =>
        `<entry><link rel="alternate" href="https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}"/></entry>`
      );
      return new Response(`<feed>${entries.join("")}</feed>`);
    }
    assert.ok(url.startsWith(`https://api.github.com/repos/${repo}/releases?per_page=`), url);
    if (useAtom) return new Response(null, { status: 429 });
    return Response.json([makeAuditRelease(invalidTag), makeAuditRelease(validTag)]);
  });

  assert.equal(buildReleaseDetailPath(invalidTag), null);
  const primary = await fetchChangelogPage(1, 2);
  assert.ok(primary.ok);
  assert.deepEqual(primary.releases.map((release) => buildReleaseDetailPath(release.tagName)), [
    "/releases/1.2.3",
  ]);

  useAtom = true;
  const fallback = await fetchChangelogPage(1, 3);
  assert.ok(fallback.ok);
  assert.deepEqual(fallback.releases.map((release) => release.tagName), [validTag]);
});
