type Formatting = "strong" | "em" | "del";
type EmphasisMarker = "*" | "_" | "~";

export const MAX_INLINE_NESTING_DEPTH = 16;

export type InlineToken =
  | { kind: "text" | "code"; value: string }
  | { kind: Formatting; children: InlineToken[] }
  | { kind: "link"; destination: string; children: InlineToken[] };

interface BracketOpener {
  id: number;
  tokenIndex: number;
  bottoms: Map<string, number> | null;
}

interface EmphasisOpener {
  id: number;
  marker: EmphasisMarker;
  width: number;
  originalWidth: number;
  canOpen: boolean;
  canClose: boolean;
  tokenIndex: number;
}

const WHITESPACE = /\s/;
const WORD_CHARACTER = new RegExp("[\\p{L}\\p{N}_]", "u");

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

function readCodeSpan(source: string, start: number, width: number) {
  let close = source.indexOf("`", start);
  while (close !== -1) {
    const end = runEnd(source, close);
    if (end - close === width) {
      const content = source.slice(start, close);
      const trimPadding = content.startsWith(" ") && content.endsWith(" ") && /[^ ]/.test(content);
      return { end, value: trimPadding ? content.slice(1, -1) : content };
    }
    close = source.indexOf("`", end);
  }
  return null;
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
    return { end: closeIndex + 1, value: source.slice(start, closeIndex) };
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

export function parseInlineMarkdown(source: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  // Keep openers as literal text until a matching closer can wrap their contents.
  const bracketStack: BracketOpener[] = [];
  const emStacks: Record<EmphasisMarker, EmphasisOpener[]> = {
    "*": [],
    "_": [],
    "~": [],
  };
  const rootBottoms = new Map<string, number>();
  const unmatchedCodeWidths = new Set<number>();
  const readLinkDestination = createLinkDestinationReader(source);
  let nextOpenerId = 1;
  let textStart = 0;

  function activeOpenerTokenIndex(): number {
    let maxIndex = bracketStack.length > 0 ? bracketStack[bracketStack.length - 1].tokenIndex : -1;
    for (const marker of ["*", "_", "~"] as const) {
      const stack = emStacks[marker];
      if (stack.length > 0) {
        const idx = stack[stack.length - 1].tokenIndex;
        if (idx > maxIndex) maxIndex = idx;
      }
    }
    return maxIndex;
  }

  function appendText(value: string) {
    if (!value) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.kind === "text" && tokens.length - 1 > activeOpenerTokenIndex()) {
      prev.value += value;
    } else {
      tokens.push({ kind: "text", value });
    }
  }

  function flushText(end: number) {
    if (end > textStart) appendText(source.slice(textStart, end));
  }

  function popOpenersAfter(id: number, includeBrackets: boolean) {
    if (includeBrackets) {
      while (bracketStack.length > 0 && bracketStack[bracketStack.length - 1].id > id) {
        bracketStack.pop();
      }
    }
    for (const marker of ["*", "_", "~"] as const) {
      const stack = emStacks[marker];
      while (stack.length > 0 && stack[stack.length - 1].id > id) {
        stack.pop();
      }
    }
  }

  for (let cursor = 0; cursor < source.length;) {
    const marker = source[cursor];

    if (marker === "`") {
      const end = runEnd(source, cursor);
      const width = end - cursor;
      const code = unmatchedCodeWidths.has(width) ? null : readCodeSpan(source, end, width);
      if (code) {
        flushText(cursor);
        tokens.push({ kind: "code", value: code.value });
        textStart = code.end;
      } else {
        unmatchedCodeWidths.add(width);
      }
      cursor = code?.end ?? end;
      continue;
    }

    if (
      marker === "\\" &&
      cursor + 1 < source.length &&
      isAsciiPunctuation(source.charCodeAt(cursor + 1))
    ) {
      flushText(cursor);
      appendText(source[cursor + 1]);
      cursor += 2;
      textStart = cursor;
      continue;
    }

    if (marker === "[") {
      flushText(cursor);
      bracketStack.push({
        id: nextOpenerId++,
        tokenIndex: tokens.length,
        bottoms: null,
      });
      tokens.push({ kind: "text", value: "[" });
      textStart = cursor + 1;
    } else if (marker === "]") {
      if (bracketStack.length > 0) {
        const bracket = bracketStack[bracketStack.length - 1];
        const destination = source[cursor + 1] === "("
          ? readLinkDestination(cursor + 2)
          : null;
        if (destination) {
          flushText(cursor);
          bracketStack.pop();
          const children = tokens.splice(bracket.tokenIndex + 1);
          tokens.pop();
          tokens.push({ kind: "link", destination: destination.value, children });
          popOpenersAfter(bracket.id, true);
          cursor = textStart = destination.end;
          continue;
        }
        bracketStack.pop();
      }
    } else if (marker === "*" || marker === "_" || marker === "~") {
      const end = runEnd(source, cursor);
      const originalWidth = end - cursor;
      if (marker === "~" ? originalWidth === 2 : originalWidth <= 3) {
        const before = source[cursor - 1] ?? " ";
        const after = source[end] ?? " ";
        const canOpen = !WHITESPACE.test(after) && (marker !== "_" || !WORD_CHARACTER.test(before));
        const canClose = !WHITESPACE.test(before) && (marker !== "_" || !WORD_CHARACTER.test(after));
        const stack = emStacks[marker];
        const bottomKey = `${marker}:${canOpen ? 1 : 0}:${originalWidth % 3}`;

        // A closing run can finish multiple nested spans, as in **bold *italic***.
        while (canClose && cursor < end) {
          const topBracket = bracketStack.length > 0 ? bracketStack[bracketStack.length - 1] : null;
          const minId = topBracket ? topBracket.id : 0;
          const scopeBottoms = topBracket ? topBracket.bottoms : rootBottoms;
          const bottomId = scopeBottoms?.get(bottomKey) ?? 0;
          const stopId = minId > bottomId ? minId : bottomId;

          let matchIndex = -1;
          for (let i = stack.length - 1; i >= 0; i--) {
            const opener = stack[i];
            if (opener.id <= stopId) break;
            if (
              marker !== "~" &&
              ((opener.canOpen && opener.canClose) || (canOpen && canClose)) &&
              (opener.originalWidth + originalWidth) % 3 === 0 &&
              (opener.originalWidth % 3 !== 0 || originalWidth % 3 !== 0)
            ) {
              continue;
            }
            matchIndex = i;
            break;
          }

          if (matchIndex === -1) {
            if (stack.length > 0) {
              const targetBottoms = topBracket
                ? (topBracket.bottoms ??= new Map<string, number>())
                : rootBottoms;
              const prevBottom = targetBottoms.get(bottomKey) ?? 0;
              const topId = stack[stack.length - 1].id;
              if (topId > prevBottom) {
                targetBottoms.set(bottomKey, topId);
              }
            }
            break;
          }

          const opener = stack[matchIndex];
          const used = Math.min(opener.width, end - cursor);

          flushText(cursor);
          const children = tokens.splice(opener.tokenIndex + 1);
          opener.width -= used;
          tokens[opener.tokenIndex] = { kind: "text", value: marker.repeat(opener.width) };
          stack.length = matchIndex + 1;
          popOpenersAfter(opener.id, false);
          if (opener.width === 0) {
            stack.pop();
            tokens.pop();
          }
          tokens.push(wrapFormatting(used, marker, children));
          cursor += used;
          textStart = cursor;
        }

        if (canOpen && cursor < end) {
          flushText(cursor);
          const width = end - cursor;
          stack.push({
            id: nextOpenerId++,
            marker,
            width,
            originalWidth,
            canOpen,
            canClose,
            tokenIndex: tokens.length,
          });
          tokens.push({ kind: "text", value: source.slice(cursor, end) });
          textStart = end;
        }
      }
      cursor = end;
      continue;
    }
    cursor++;
  }

  flushText(source.length);
  return normalizeInlineTokens(tokens, MAX_INLINE_NESTING_DEPTH);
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
