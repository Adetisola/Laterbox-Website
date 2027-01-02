type Formatting = "strong" | "em" | "del";
type EmphasisMarker = "*" | "_" | "~";

export const MAX_INLINE_NESTING_DEPTH = 16;

export type InlineToken =
  | { kind: "text" | "code"; value: string }
  | { kind: Formatting; children: InlineToken[] }
  | { kind: "link"; destination: string; children: InlineToken[] };

interface BracketOpener {
  tokenIndex: number;
  active: boolean;
}

interface EmphasisDelimiter {
  kind: "delimiter";
  marker: EmphasisMarker;
  width: number;
  canOpen: boolean;
  canClose: boolean;
}

type UnresolvedToken = InlineToken | EmphasisDelimiter;

interface EmphasisOpener {
  tokenIndex: number;
  width: number;
}

const WHITESPACE = /\s/;
const PUNCT = /[\p{P}\p{S}]/u;

function isAsciiPunctuation(code: number): boolean {
  return (
    (code >= 0x21 && code <= 0x2f) ||
    (code >= 0x3a && code <= 0x40) ||
    (code >= 0x5b && code <= 0x60) ||
    (code >= 0x7b && code <= 0x7e)
  );
}

function runEnd(source: string, start: number): number {
  let end = start + 1;
  while (source[end] === source[start]) end++;
  return end;
}

function createCodeSpanReader(source: string) {
  const runsByWidth = new Map<number, { starts: number[]; cursor: number }>();
  for (let start = source.indexOf("`"); start !== -1;) {
    const end = runEnd(source, start);
    const width = end - start;
    let runs = runsByWidth.get(width);
    if (!runs) {
      runs = { starts: [], cursor: 0 };
      runsByWidth.set(width, runs);
    }
    runs.starts.push(start);
    start = source.indexOf("`", end);
  }

  return function readCodeSpan(start: number, width: number) {
    const runs = runsByWidth.get(width);
    if (!runs) return null;
    while (runs.starts[runs.cursor] < start) runs.cursor++;
    const close = runs.starts[runs.cursor];
    if (close === undefined) return null;

    const content = source.slice(start, close);
    const trimPadding = content.startsWith(" ") && content.endsWith(" ") && /[^ ]/.test(content);
    return { end: close + width, value: trimPadding ? content.slice(1, -1) : content };
  };
}

function createLinkDestinationReader(source: string) {
  let lastSegmentEnd = -1;
  const matchingClose = new Map<number, number>();
  const parenStack: number[] = [];

  return function readLinkDestination(start: number) {
    const openParen = start - 1;
    if (openParen >= lastSegmentEnd) {
      matchingClose.clear();
      parenStack.length = 0;
      let cursor = openParen;
      while (cursor < source.length) {
        const char = source[cursor];
        if (WHITESPACE.test(char)) break;
        if (char === "\\" && isAsciiPunctuation(source.charCodeAt(cursor + 1))) {
          cursor += 2;
          continue;
        }
        if (char === "(") {
          parenStack.push(cursor);
        } else if (char === ")" && parenStack.length > 0) {
          matchingClose.set(parenStack.pop()!, cursor);
        }
        cursor++;
      }
      lastSegmentEnd = cursor;
    }

    const closeIndex = matchingClose.get(openParen);
    if (closeIndex === undefined) return null;
    const value = source.slice(start, closeIndex).replace(/\\(.)/gu, (escape, char: string) =>
      isAsciiPunctuation(char.charCodeAt(0)) ? char : escape
    );
    return { end: closeIndex + 1, value };
  };
}

function wrapFormatting(width: number, marker: string, children: InlineToken[]): InlineToken {
  if (marker === "~") return { kind: "del", children };
  if (width === 1) return { kind: "em", children };
  if (width === 2) return { kind: "strong", children };
  return { kind: "strong", children: [{ kind: "em", children }] };
}

function normalizeInlineTokens(tokens: InlineToken[], maxDepth: number): InlineToken[] {
  const root: InlineToken[] = [];
  const stack: Array<{
    tokens: InlineToken[];
    index: number;
    target: InlineToken[];
    depth: number;
  }> = [{ tokens, index: 0, target: root, depth: 0 }];

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.tokens.length) {
      stack.pop();
      continue;
    }
    const token = frame.tokens[frame.index++];
    if (!("children" in token)) {
      const prev = frame.target[frame.target.length - 1];
      if (token.kind === "text" && prev && prev.kind === "text") {
        prev.value += token.value;
      } else {
        frame.target.push(token);
      }
      continue;
    }
    if (frame.depth < maxDepth) {
      const nextChildren: InlineToken[] = [];
      const cloned: InlineToken =
        token.kind === "link"
          ? { kind: "link", destination: token.destination, children: nextChildren }
          : { kind: token.kind, children: nextChildren };
      frame.target.push(cloned);
      stack.push({
        tokens: token.children,
        index: 0,
        target: nextChildren,
        depth: frame.depth + 1,
      });
    } else {
      stack.push({
        tokens: token.children,
        index: 0,
        target: frame.target,
        depth: frame.depth,
      });
    }
  }

  return root;
}

export function getInlineTokensPlainText(tokens: InlineToken[]): string {
  const parts: string[] = [];
  const stack: Array<{ tokens: InlineToken[]; index: number }> = [{ tokens, index: 0 }];

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.tokens.length) {
      stack.pop();
      continue;
    }
    const token = frame.tokens[frame.index++];
    if ("children" in token) {
      stack.push({ tokens: token.children, index: 0 });
    } else {
      parts.push(token.value);
    }
  }

  return parts.join("");
}

function resolveEmphasis(unresolved: UnresolvedToken[]): InlineToken[] {
  const tokens: InlineToken[] = [];
  const buckets: Record<EmphasisMarker, EmphasisOpener[][]> = {
    "*": Array.from({ length: 6 }, () => []),
    "_": Array.from({ length: 6 }, () => []),
    "~": [[]],
  };
  const allBuckets = [...buckets["*"], ...buckets["_"], ...buckets["~"]];

  for (const token of unresolved) {
    if (token.kind !== "delimiter") {
      tokens.push(token);
      continue;
    }

    const { marker, width, canOpen, canClose } = token;
    const markerBuckets = buckets[marker];
    const remainder = width % 3;
    let remainingWidth = width;

    // A closing run can finish multiple nested spans, as in **bold *italic***.
    while (canClose && remainingWidth > 0) {
      let opener: EmphasisOpener | undefined;
      let openerBucket: EmphasisOpener[] | undefined;
      for (const [index, bucket] of markerBuckets.entries()) {
        // Buckets 3–5 hold openers that can also close. The modulo uses the
        // original run width, even when part of either run has been consumed.
        if (
          marker !== "~" &&
          (index >= 3 || canOpen) &&
          remainder !== 0 &&
          (index % 3 + remainder) % 3 === 0
        ) {
          continue;
        }
        const candidate = bucket.at(-1);
        if (candidate && (!opener || candidate.tokenIndex > opener.tokenIndex)) {
          opener = candidate;
          openerBucket = bucket;
        }
      }
      if (!opener || !openerBucket) break;

      const children = tokens.splice(opener.tokenIndex + 1);
      const used = Math.min(opener.width, remainingWidth);
      remainingWidth -= used;
      opener.width -= used;
      for (const bucket of allBuckets) {
        while (bucket.length > 0 && bucket.at(-1)!.tokenIndex > opener.tokenIndex) {
          bucket.pop();
        }
      }
      if (opener.width > 0) {
        tokens[opener.tokenIndex] = { kind: "text", value: marker.repeat(opener.width) };
      } else {
        openerBucket.pop();
        tokens.pop();
      }
      tokens.push(wrapFormatting(used, marker, children));
    }

    if (remainingWidth > 0) {
      if (canOpen) {
        const bucket = marker === "~" ? 0 : (canClose ? 3 : 0) + remainder;
        markerBuckets[bucket].push({ tokenIndex: tokens.length, width: remainingWidth });
      }
      tokens.push({ kind: "text", value: marker.repeat(remainingWidth) });
    }
  }

  return tokens;
}

export function parseInlineMarkdown(source: string): InlineToken[] {
  const tokens: UnresolvedToken[] = [];
  const bracketStack: BracketOpener[] = [];
  const readLinkDestination = createLinkDestinationReader(source);
  let readCodeSpan: ReturnType<typeof createCodeSpanReader> | undefined;
  let textStart = 0;

  function flushText(end: number) {
    if (end > textStart) tokens.push({ kind: "text", value: source.slice(textStart, end) });
  }

  for (let cursor = 0; cursor < source.length;) {
    const marker = source[cursor];

    if (marker === "`") {
      const end = runEnd(source, cursor);
      readCodeSpan ??= createCodeSpanReader(source);
      const code = readCodeSpan(end, end - cursor);
      if (code) {
        flushText(cursor);
        tokens.push({ kind: "code", value: code.value });
        textStart = code.end;
      }
      cursor = code?.end ?? end;
      continue;
    }

    if (marker === "\\" && isAsciiPunctuation(source.charCodeAt(cursor + 1))) {
      flushText(cursor);
      tokens.push({ kind: "text", value: source[cursor + 1] });
      cursor += 2;
      textStart = cursor;
      continue;
    }

    if (marker === "[") {
      flushText(cursor);
      bracketStack.push({ tokenIndex: tokens.length, active: true });
      tokens.push({ kind: "text", value: "[" });
      textStart = cursor + 1;
    } else if (marker === "]") {
      const bracket = bracketStack.pop();
      const destination = bracket?.active && source[cursor + 1] === "("
        ? readLinkDestination(cursor + 2)
        : null;
      if (bracket && destination) {
        flushText(cursor);
        // Resolve delimiters in the committed label independently of the rest
        // of the line. Literal brackets leave delimiters in the outer sequence.
        const children = resolveEmphasis(tokens.splice(bracket.tokenIndex + 1));
        tokens[bracket.tokenIndex] = { kind: "link", destination: destination.value, children };
        for (let i = bracketStack.length - 1; i >= 0 && bracketStack[i].active; i--) {
          bracketStack[i].active = false;
        }
        cursor = textStart = destination.end;
        continue;
      }
    } else if (marker === "*" || marker === "_" || marker === "~") {
      const end = runEnd(source, cursor);
      const width = end - cursor;
      if (marker === "~" ? width === 2 : width <= 3) {
        // Include the complete code point on either side of the delimiter run.
        const precedingPair = source.codePointAt(cursor - 2) ?? 0;
        const before = precedingPair > 0xffff ? String.fromCodePoint(precedingPair) : source[cursor - 1] ?? " ";
        const after = String.fromCodePoint(source.codePointAt(end) ?? 32);
        const wsBefore = WHITESPACE.test(before);
        const wsAfter = WHITESPACE.test(after);
        const punctBefore = PUNCT.test(before);
        const punctAfter = PUNCT.test(after);
        const leftFlanking = !wsAfter && (!punctAfter || wsBefore || punctBefore);
        const rightFlanking = !wsBefore && (!punctBefore || wsAfter || punctAfter);
        const canOpen = leftFlanking && (marker !== "_" || !rightFlanking || punctBefore);
        const canClose = rightFlanking && (marker !== "_" || !leftFlanking || punctAfter);
        if (canOpen || canClose) {
          flushText(cursor);
          tokens.push({ kind: "delimiter", marker, width, canOpen, canClose });
          textStart = end;
        }
      }
      cursor = end;
      continue;
    }
    cursor++;
  }

  flushText(source.length);
  return normalizeInlineTokens(resolveEmphasis(tokens), MAX_INLINE_NESTING_DEPTH);
}

export function getSafeInlineLink(destination: string): { href: string; external: boolean } | null {
  if (/[\\\s\u0000-\u001f\u007f]/.test(destination)) return null;
  if (destination.startsWith("/") && !destination.startsWith("//")) {
    return { href: destination, external: false };
  }
  if (/^https?:\/\//i.test(destination) && URL.canParse(destination)) {
    return { href: destination, external: true };
  }
  return null;
}
