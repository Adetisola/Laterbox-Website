"use client";

import { useEffect, useRef, useState } from "react";

interface CopyHashButtonProps {
  value: string;
  label?: string;
}

export function CopyHashButton({ value, label = "Copy SHA-256" }: CopyHashButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 2400);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      data-copied={copied ? "true" : "false"}
      aria-label={copied ? "Copied to clipboard" : label}
      className="btn-paper-secondary btn-copy-pill inline-flex h-9 shrink-0 items-center justify-center px-3.5 font-mono-meta text-xs font-medium"
    >
      <span className="swap-slot h-full min-w-[82px]">
        <span className="swap-state swap-state-off">
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5 text-[var(--text-secondary)]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            aria-hidden="true"
          >
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
          <span>Copy</span>
        </span>
        <span className="swap-state swap-state-on">
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Copied ✓</span>
        </span>
      </span>
    </button>
  );
}
