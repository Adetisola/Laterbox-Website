"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

interface ScreenshotItem {
  id: string;
  src: string;
  title: string;
  shortTitle: string;
  caption: string;
  alt: string;
}

const SCREENSHOTS: ScreenshotItem[] = [
  {
    id: "inbox",
    src: "/screenshots/Laterbox_inbox_link_cards.png",
    title: "Inbox",
    shortTitle: "Inbox",
    caption: "Adaptive link cards grouped by date with instant search, filters, and Share-sheet capture.",
    alt: "Laterbox Inbox screen displaying saved video and discussion link cards in dark mode",
  },
  {
    id: "reader",
    src: "/screenshots/Laterbox_article_reader.png",
    title: "Article Reader",
    shortTitle: "Reader",
    caption: "Distraction-free local reader view with reading-time estimates and 7-day offline caching.",
    alt: "Laterbox Article Reader screen displaying clean formatted article typography",
  },
  {
    id: "collections",
    src: "/screenshots/Laterbox_collections.png",
    title: "Collections",
    shortTitle: "Collections",
    caption: "Organize saved links and Movies & TV titles into custom themed shelves.",
    alt: "Laterbox Collections screen showing custom link collections",
  },
  {
    id: "downloads",
    src: "/screenshots/Laterbox_downloads.png",
    title: "Downloads Library",
    shortTitle: "Downloads",
    caption: "On-device video, audio, movies, subtitles, and YouTube transcripts ready offline.",
    alt: "Laterbox Downloads Library screen listing downloaded offline media and subtitles",
  },
];

export function ScreenshotGallery() {
  const [selectedId, setSelectedId] = useState<string>(SCREENSHOTS[0].id);
  const thumbRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const selected = SCREENSHOTS.find((item) => item.id === selectedId) ?? SCREENSHOTS[0];

  const syncThumb = useCallback(() => {
    const thumb = thumbRef.current;
    const activeBtn = buttonRefs.current[selectedId];
    if (!thumb || !activeBtn) return;
    thumb.style.width = `${activeBtn.offsetWidth}px`;
    thumb.style.transform = `translateX(${activeBtn.offsetLeft - 4}px)`;
    thumb.style.opacity = "1";
  }, [selectedId]);

  useEffect(() => {
    syncThumb();
    window.addEventListener("resize", syncThumb);
    return () => window.removeEventListener("resize", syncThumb);
  }, [syncThumb]);

  return (
    <div className="mt-12 flex flex-col items-center sm:mt-14">
      {/* Gliding Soft-Paper Segmented Switcher */}
      <div
        role="tablist"
        aria-label="Laterbox Android app views"
        className="seg-track max-w-full grid-cols-4 overflow-x-auto"
      >
        <div
          ref={thumbRef}
          aria-hidden="true"
          className="seg-thumb"
          style={{ opacity: 0 }}
        />
        {SCREENSHOTS.map((shot) => {
          const active = shot.id === selected.id;
          return (
            <button
              key={shot.id}
              ref={(el) => {
                buttonRefs.current[shot.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedId(shot.id)}
              className={`relative z-10 min-h-[36px] px-3 py-1.5 text-xs font-medium transition-colors sm:px-5 sm:text-sm ${active
                ? "text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
            >
              {shot.shortTitle}
            </button>
          );
        })}
      </div>

      {/* Staged Android Device + Consumer-Friendly Micro-Chips */}
      <div className="relative mt-8 flex w-full max-w-3xl items-center justify-center py-2">
        {/* Left Chip 1 */}
        <div className="surface-elevated absolute left-2 top-16 z-20 hidden max-w-[215px] items-center gap-2.5 rounded-2xl px-3.5 py-2.5 md:flex lg:left-6">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-container)] text-[var(--accent-primary)]">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <div className="text-left">
            <p className="text-xs font-medium text-[var(--text-primary)]">5 min read · Cached</p>
            <p className="text-[11px] text-[var(--text-secondary)]">7-day offline reader</p>
          </div>
        </div>

        {/* Left Chip 2 */}
        <div className="surface-elevated absolute bottom-20 left-0 z-20 hidden max-w-[215px] items-center gap-2.5 rounded-2xl px-3.5 py-2.5 md:flex lg:left-4">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--status-success)]" aria-hidden="true" />
          <div className="text-left">
            <p className="text-xs font-medium text-[var(--text-primary)]">24 subtitles offline</p>
            <p className="text-[11px] text-[var(--text-secondary)]">Media &amp; transcripts on-device</p>
          </div>
        </div>

        {/* Right Chip 3 (Consumer-Friendly Wording) */}
        <div className="surface-elevated absolute right-0 top-32 z-20 hidden max-w-[215px] items-center gap-2.5 rounded-2xl px-3.5 py-2.5 md:flex lg:right-4">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-secondary)] text-[var(--text-primary)]">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect width="18" height="11" x="3" y="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </span>
          <div className="text-left">
            <p className="text-xs font-medium text-[var(--text-primary)]">Saved on your phone</p>
            <p className="text-[11px] text-[var(--text-secondary)]">No sign-up, no ads, ever</p>
          </div>
        </div>

        {/* Android Device Bezel */}
        <div className="device-bezel w-[268px] sm:w-[292px]">
          <div className="device-screen relative aspect-[720/1530] w-full">
            <Image
              key={selected.id}
              src={selected.src}
              alt={selected.alt}
              width={720}
              height={1530}
              priority={selected.id === "inbox"}
              className="h-full w-full object-cover transition-opacity duration-200"
              sizes="(min-width: 640px) 292px, 268px"
            />
          </div>
        </div>
      </div>

      <p className="mt-4 max-w-md text-center text-sm leading-relaxed text-[var(--text-secondary)]">
        <strong className="font-medium text-[var(--text-primary)]">{selected.title}:</strong>{" "}
        {selected.caption}
      </p>

      {/* Mobile summary strip for the 3 consumer micro-chips */}
      <div className="mt-5 grid w-full max-w-sm gap-2.5 md:hidden">
        <div className="surface-folio flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]" aria-hidden="true" />
          <p className="text-xs text-[var(--text-secondary)]">
            <strong className="font-medium text-[var(--text-primary)]">5 min read · Cached</strong> — 7-day offline reader
          </p>
        </div>
        <div className="surface-folio flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-success)]" aria-hidden="true" />
          <p className="text-xs text-[var(--text-secondary)]">
            <strong className="font-medium text-[var(--text-primary)]">24 subtitles offline</strong> — Media &amp; transcripts on-device
          </p>
        </div>
        <div className="surface-folio flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--text-secondary)]" aria-hidden="true" />
          <p className="text-xs text-[var(--text-secondary)]">
            <strong className="font-medium text-[var(--text-primary)]">Saved on your phone</strong> — No sign-up, no ads, ever
          </p>
        </div>
      </div>
    </div>
  );
}
