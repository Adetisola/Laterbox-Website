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
        className="surface-folio mx-auto max-w-md rounded-[24px] p-5 text-left text-sm text-[var(--text-secondary)]"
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
            className="mt-3 inline-flex items-center gap-1.5 font-medium text-[var(--accent-primary)] hover:underline underline-offset-4"
          >
            Check GitHub Releases directly
            <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative inline-flex w-full flex-col items-center sm:w-auto">
      <div className="inline-flex w-full items-stretch sm:w-auto">
        <a
          href={primaryApk.downloadUrl}
          className={`btn-paper-primary inline-flex min-h-[54px] flex-1 flex-col items-center justify-center gap-0.5 px-4 py-2 text-sm font-medium sm:min-h-[50px] sm:flex-initial sm:flex-row sm:gap-2.5 sm:px-6 sm:py-3 sm:text-base ${
            apks.length > 1 ? "btn-split-left" : ""
          }`}
        >
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Download {primaryApk.label}</span>
          </span>
          {version && (
            <span className="font-mono-meta text-[11px] leading-tight text-white/80 sm:rounded-[6px] sm:bg-black/20 sm:px-2 sm:py-0.5 sm:text-xs sm:text-[var(--accent-on)]">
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
            className="btn-paper-primary btn-split-right inline-flex min-h-[50px] items-center justify-center px-4"
          >
            <svg
              viewBox="0 0 24 24"
              className={`chevron-rotate h-4 w-4 ${open ? "rotate-180" : ""}`}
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

      {apks.length > 1 && (
        <div
          role="menu"
          aria-hidden={!open}
          aria-label="Available APK architecture builds"
          data-open={open ? "true" : "false"}
          className="popover-panel surface-elevated absolute left-1/2 top-full z-30 mt-2.5 w-full min-w-[300px] -translate-x-1/2 rounded-2xl p-1.5 text-left sm:left-0 sm:w-80 sm:translate-x-0"
        >
          {apks.map((apk) => (
            <a
              key={apk.filename}
              role="menuitem"
              href={apk.downloadUrl}
              tabIndex={open ? 0 : -1}
              onClick={() => setOpen(false)}
              className="flex min-h-[44px] items-start justify-between gap-3 rounded-xl px-3.5 py-2.5 transition-colors hover:bg-[var(--surface-secondary)]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    {apk.label}
                  </span>
                  {apk.recommended && (
                    <span className="rounded-full bg-[var(--accent-container)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)]">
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
