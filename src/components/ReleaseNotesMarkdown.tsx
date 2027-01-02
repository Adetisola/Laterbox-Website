import React from "react";
import {
  getInlineTokensPlainText,
  getSafeInlineLink,
  MAX_INLINE_NESTING_DEPTH,
  parseInlineMarkdown,
  type InlineToken,
} from "../lib/inline-markdown.ts";

interface ReleaseNotesMarkdownProps {
  markdown: string;
}

function renderInlineTokens(
  tokens: InlineToken[],
  allowLinks = true,
  depth = 0
): React.ReactNode {
  return tokens.map((token, index) => {
    switch (token.kind) {
      case "text":
        return token.value;
      case "code":
        return (
          <code
            key={index}
            className="rounded bg-[var(--surface-recessed)] px-1.5 py-0.5 font-mono-meta text-[0.9em] text-[var(--text-primary)]"
          >
            {token.value}
          </code>
        );
      case "strong":
        return (
          <strong key={index} className="font-semibold text-[var(--text-primary)]">
            {depth >= MAX_INLINE_NESTING_DEPTH
              ? getInlineTokensPlainText(token.children)
              : renderInlineTokens(token.children, allowLinks, depth + 1)}
          </strong>
        );
      case "em":
        return (
          <em key={index}>
            {depth >= MAX_INLINE_NESTING_DEPTH
              ? getInlineTokensPlainText(token.children)
              : renderInlineTokens(token.children, allowLinks, depth + 1)}
          </em>
        );
      case "del":
        return (
          <del key={index}>
            {depth >= MAX_INLINE_NESTING_DEPTH
              ? getInlineTokensPlainText(token.children)
              : renderInlineTokens(token.children, allowLinks, depth + 1)}
          </del>
        );
      case "link": {
        const label =
          depth >= MAX_INLINE_NESTING_DEPTH
            ? getInlineTokensPlainText(token.children)
            : renderInlineTokens(token.children, false, depth + 1);
        const link = allowLinks ? getSafeInlineLink(token.destination) : null;
        const hasVisibleLabel = getInlineTokensPlainText(token.children)
          .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
          .trim().length > 0;
        return link && hasVisibleLabel ? (
          <a
            key={index}
            href={link.href}
            rel="noopener noreferrer"
            target={link.external ? "_blank" : undefined}
            className="underline underline-offset-2"
          >
            {label}
          </a>
        ) : (
          <React.Fragment key={index}>{label}</React.Fragment>
        );
      }
    }
  });
}

function renderInlineMarkdown(text: string): React.ReactNode {
  return renderInlineTokens(parseInlineMarkdown(text));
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
