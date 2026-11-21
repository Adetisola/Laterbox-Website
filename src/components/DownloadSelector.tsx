"use client";

import { useEffect, useRef, useState } from "react";
import type { ReleaseApkAsset } from "@/lib/releases";

interface DownloadSelectorProps {
  apks: ReleaseApkAsset[];
  primaryApk: ReleaseApkAsset | null;
  version: string | null;
  errorMessage?: string | null;
  fallbackReleasesUrl?: string;
}

export function DownloadSelector({
  apks,
  primaryApk,
  version,
  errorMessage,
  fallbackReleasesUrl,
}: DownloadSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  if (errorMessage || !primaryApk || apks.length === 0) {
    return (
      <div
        role="status"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 text-sm text-[var(--text-secondary)]"
      >
        <p className="font-medium text-[var(--text-primary)]">
          Release download is temporarily unavailable
        </p>
        <p className="mt-1">
          {errorMessage || "No compatible APK assets were found for the latest release."}
        </p>
        {fallbackReleasesUrl && (
          <a
            href={fallbackReleasesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 font-medium text-[var(--accent-primary)] hover:underline"
          >
            Check GitHub Releases directly
            <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative inline-flex w-full flex-col sm:w-auto">
      <div className="inline-flex w-full items-stretch sm:w-auto">
        <a
          href={primaryApk.downloadUrl}
          className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2.5 rounded-l-xl bg-[var(--accent-primary)] px-5 py-3 text-sm font-medium text-[var(--accent-on)] transition-colors hover:bg-[var(--accent-hover)] sm:flex-initial sm:text-base"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
          </svg>
          <span>Download {primaryApk.label}</span>
          {version && (
            <span className="font-mono-meta rounded-md bg-black/20 px-1.5 py-0.5 text-xs">
              v{version}
            </span>
          )}
        </a>

        {apks.length > 1 && (
          <button
            ref={toggleRef}
            type="button"
            aria-label="Choose APK architecture variant"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
            className="inline-flex min-h-[48px] items-center justify-center rounded-r-xl border-l border-white/25 bg-[var(--accent-primary)] px-3.5 text-[var(--accent-on)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            <svg
              viewBox="0 0 24 24"
              className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>

      {open && apks.length > 1 && (
        <div
          role="menu"
          aria-label="Available APK architecture builds"
          className="absolute left-0 top-full z-30 mt-2 w-full min-w-[290px] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-1.5 shadow-lg sm:w-80"
        >
          {apks.map((apk) => (
            <a
              key={apk.filename}
              role="menuitem"
              href={apk.downloadUrl}
              onClick={() => setOpen(false)}
              className="flex items-start justify-between gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-[var(--surface-secondary)]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    {apk.label}
                  </span>
                  {apk.recommended && (
                    <span className="rounded bg-[var(--accent-container)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-primary)]">
                      Recommended
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {apk.architectureNote}
                </p>
              </div>
              <span className="font-mono-meta shrink-0 pt-0.5 text-xs text-[var(--text-secondary)]">
                {apk.sizeFormatted}
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
