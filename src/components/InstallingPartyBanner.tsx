"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const SAFE_PARTY_TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function InstallingPartyBanner() {
  const searchParams = useSearchParams();
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const copyAttemptRef = useRef(0);
  const copyButtonRef = useRef<HTMLButtonElement>(null);

  const rawToken = searchParams.get("party")?.trim() ?? "";
  const validToken = SAFE_PARTY_TOKEN_RE.test(rawToken) ? rawToken : null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      copyAttemptRef.current += 1;
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    copyAttemptRef.current += 1;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, [validToken]);

  if (!validToken) {
    return null;
  }

  const copied = copiedToken === validToken;
  const partyHref = `/party/${encodeURIComponent(validToken)}`;
  const shareUrl = `https://laterbox.xyz${partyHref}`;

  async function handleCopy() {
    const attemptId = ++copyAttemptRef.current;
    const tokenAtStart = validToken;
    const urlToCopy = shareUrl;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(urlToCopy);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!mountedRef.current || copyAttemptRef.current !== attemptId) {
      return;
    }

    if (!ok) {
      const previouslyFocused =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      let textarea: HTMLTextAreaElement | null = null;
      try {
        textarea = document.createElement("textarea");
        textarea.value = urlToCopy;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.top = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      } finally {
        if (textarea?.parentNode) {
          textarea.parentNode.removeChild(textarea);
        }
        const restoreTarget =
          previouslyFocused &&
          previouslyFocused !== document.body &&
          previouslyFocused.isConnected
            ? previouslyFocused
            : copyButtonRef.current?.isConnected
              ? copyButtonRef.current
              : null;
        if (restoreTarget && document.activeElement !== restoreTarget) {
          restoreTarget.focus();
        }
      }
    }

    if (!mountedRef.current || copyAttemptRef.current !== attemptId) {
      return;
    }

    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }

    setCopiedToken(ok ? tokenAtStart : null);
    if (ok) {
      resetTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current || copyAttemptRef.current !== attemptId) {
          return;
        }
        resetTimerRef.current = null;
        setCopiedToken((current) => (current === tokenAtStart ? null : current));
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
          ref={copyButtonRef}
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
