import React from "react";

interface ReleaseNotesMarkdownProps {
  markdown: string;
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
          <li key={idx}>{item}</li>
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
          className="pt-3 text-sm font-semibold uppercase tracking-wide text-[var(--text-primary)]"
        >
          {trimmed.slice(4).trim()}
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
          {headingText}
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
        {trimmed}
      </p>
    );
  });

  flushList("end");

  return <div className="space-y-3">{blocks}</div>;
}
