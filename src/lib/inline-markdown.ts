type Formatting = "strong" | "em" | "del";

export type InlineToken =
  | { kind: "text" | "code"; value: string }
  | { kind: Formatting; children: InlineToken[] }
  | { kind: "link"; destination: string; children: InlineToken[] };

interface Opener {
  marker: "*" | "_" | "~" | "[";
  width: number;
  tokenIndex: number;
}

const WHITESPACE = /\s/;
const WORD_CHARACTER = new RegExp("[\\p{L}\\p{N}_]", "u");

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

function readLinkDestination(source: string, start: number) {
  let depth = 1;
  for (let cursor = start; cursor < source.length; cursor++) {
    const char = source[cursor];
    if (WHITESPACE.test(char)) return null;
    if (char === "(") depth++;
    if (char === ")" && --depth === 0) {
      return { end: cursor + 1, value: source.slice(start, cursor) };
    }
  }
  return null;
}

function wrapFormatting(width: number, marker: string, children: InlineToken[]): InlineToken {
  if (marker === "~") return { kind: "del", children };
  if (width === 1) return { kind: "em", children };
  if (width === 2) return { kind: "strong", children };
  return { kind: "strong", children: [{ kind: "em", children }] };
}

export function parseInlineMarkdown(source: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  // Keep openers as literal text until a matching closer can wrap their contents.
  const openers: Opener[] = [];
  const unmatchedCodeWidths = new Set<number>();
  let textStart = 0;

  function flushText(end: number) {
    if (end > textStart) tokens.push({ kind: "text", value: source.slice(textStart, end) });
  }

  function open(marker: Opener["marker"], start: number, end: number) {
    flushText(start);
    openers.push({ marker, width: end - start, tokenIndex: tokens.length });
    tokens.push({ kind: "text", value: source.slice(start, end) });
    textStart = end;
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

    if (marker === "[") {
      open(marker, cursor, cursor + 1);
    } else if (marker === "]") {
      const label = openers.findLastIndex((opener) => opener.marker === "[");
      if (label !== -1) {
        const destination = source[cursor + 1] === "("
          ? readLinkDestination(source, cursor + 2)
          : null;
        if (destination) {
          flushText(cursor);
          const { tokenIndex } = openers[label];
          const children = tokens.splice(tokenIndex + 1);
          tokens.pop();
          tokens.push({ kind: "link", destination: destination.value, children });
          openers.length = label;
          cursor = textStart = destination.end;
          continue;
        }
        openers.splice(label, 1);
      }
    } else if (marker === "*" || marker === "_" || marker === "~") {
      const end = runEnd(source, cursor);
      const width = end - cursor;
      if (marker === "~" ? width === 2 : width <= 3) {
        const before = source[cursor - 1] ?? " ";
        const after = source[end] ?? " ";
        const canOpen = !WHITESPACE.test(after) && (marker !== "_" || !WORD_CHARACTER.test(before));
        const canClose = !WHITESPACE.test(before) && (marker !== "_" || !WORD_CHARACTER.test(after));

        // A closing run can finish multiple nested spans, as in **bold *italic***.
        while (canClose && cursor < end) {
          const index = openers.findLastIndex((opener) => opener.marker === marker || opener.marker === "[");
          if (index === -1 || openers[index].marker === "[") break;
          const opener = openers[index];
          const used = Math.min(opener.width, end - cursor);

          flushText(cursor);
          const children = tokens.splice(opener.tokenIndex + 1);
          opener.width -= used;
          tokens[opener.tokenIndex] = { kind: "text", value: marker.repeat(opener.width) };
          openers.length = index + 1;
          if (opener.width === 0) {
            openers.pop();
            tokens.pop();
          }
          tokens.push(wrapFormatting(used, marker, children));
          cursor += used;
          textStart = cursor;
        }

        if (canOpen && cursor < end) open(marker, cursor, end);
      }
      cursor = end;
      continue;
    }
    cursor++;
  }

  flushText(source.length);
  return tokens;
}

export function getSafeInlineLink(destination: string): { href: string; external: boolean } | null {
  if (/[\\\s]/.test(destination)) return null;
  if (destination.startsWith("/") && !destination.startsWith("//")) {
    return { href: destination, external: false };
  }
  if (/^https?:\/\//i.test(destination) && URL.canParse(destination)) {
    return { href: destination, external: true };
  }
  return null;
}
