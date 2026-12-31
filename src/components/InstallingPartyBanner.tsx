"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const SAFE_PARTY_TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function InstallingPartyBanner() {
  const searchParams = useSearchParams();
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const rawToken = searchParams.get("party")?.trim() ?? "";
  if (!rawToken || !SAFE_PARTY_TOKEN_RE.test(rawToken)) {
    return null;
  }

  const partyHref = `/party/${encodeURIComponent(rawToken)}`;
  const shareUrl = `https://laterbox.xyz${partyHref}`;

  async function handleCopy() {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = shareUrl;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.top = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }

    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }

    setCopied(ok);
    if (ok) {
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        setCopied(false);
      }, 2000);
    }
  }

  return (
    <div className="surface-folio rounded-2xl border border-[var(--border-subtle)] p-4 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent-primary)]">
        Watch Party Invite Saved
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
        Once Laterbox is installed, return to your invite to jump straight into the Watch Party.
      </p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <Link
          href={partyHref}
          className="btn-paper-primary inline-flex min-h-[40px] items-center justify-center px-4 py-2 text-sm font-medium"
        >
          Back to Watch Party
        </Link>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="btn-paper-secondary inline-flex min-h-[40px] items-center justify-center px-4 py-2 text-sm font-medium"
        >
          {copied ? "Invite link copied" : "Copy invite link"}
        </button>
      </div>
    </div>
  );
}
