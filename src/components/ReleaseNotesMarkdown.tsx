import React from "react";

interface ReleaseNotesMarkdownProps {
  markdown: string;
}

const INLINE_TOKEN_RE =
  /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|(?<![\w*])\*[^*\n]+\*(?![\w*]))/g;

function renderInlineMarkdown(text: string): React.ReactNode {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;
  INLINE_TOKEN_RE.lastIndex = 0;

  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (
      (token.startsWith("**") && token.endsWith("**")) ||
      (token.startsWith("__") && token.endsWith("__"))
    ) {
      nodes.push(
        <strong key={`b-${tokenIdx++}`} className="font-semibold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`c-${tokenIdx++}`}
          className="rounded bg-[var(--surface-recessed)] px-1.5 py-0.5 font-mono-meta text-[0.9em] text-[var(--text-primary)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(<em key={`i-${tokenIdx++}`}>{token.slice(1, -1)}</em>);
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length === 1 ? nodes[0] : nodes;
}

export function ReleaseNotesMarkdown({ markdown }: ReleaseNotesMarkdownProps) {
  const lines = markdown.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let currentList: string[] = [];

  function flushList(keyPrefix: string) {
    if (currentList.length === 0) return;
    blocks.push(
      <ul
        key={`list-${keyPrefix}`}
        className="space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-secondary)] list-disc marker:text-[var(--accent-primary)] sm:text-base"
      >
        {currentList.map((item, idx) => (
          <li key={idx}>{renderInlineMarkdown(item)}</li>
        ))}
      </ul>
    );
    currentList = [];
  }

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(String(idx));
      return;
    }

    if (trimmed.startsWith("### ")) {
      flushList(String(idx));
      blocks.push(
        <h4
          key={`h4-${idx}`}
          className="pt-3 text-sm font-semibold text-[var(--text-primary)]"
        >
          {renderInlineMarkdown(trimmed.slice(4).trim())}
        </h4>
      );
      return;
    }

    if (trimmed.startsWith("## ") || trimmed.startsWith("# ")) {
      flushList(String(idx));
      const headingText = trimmed.replace(/^#{1,3}\s+/, "").trim();
      blocks.push(
        <h3
          key={`h3-${idx}`}
          className="font-editorial pt-4 first:pt-0 text-xl font-medium text-[var(--text-primary)]"
        >
          {renderInlineMarkdown(headingText)}
        </h3>
      );
      return;
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      currentList.push(trimmed.slice(2).trim());
      return;
    }

    flushList(String(idx));
    blocks.push(
      <p key={`p-${idx}`} className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
        {renderInlineMarkdown(trimmed)}
      </p>
    );
  });

  flushList("end");

  return <div className="space-y-3">{blocks}</div>;
}
