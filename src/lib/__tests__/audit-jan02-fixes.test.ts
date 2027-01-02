import test from "node:test";
import assert from "node:assert/strict";
import { extractSummaryPoints, stripInlineMarkdown } from "../releases.ts";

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
