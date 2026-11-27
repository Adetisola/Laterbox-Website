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

interface HeroChip {
  id: string;
  title: string;
  subtitle: string;
  desktopClassName: string;
  iconBgClassName: string;
  icon: React.ReactNode;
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

const HERO_CHIPS: HeroChip[] = [
  {
    id: "reader",
    title: "Read without clutter",
    subtitle: "Articles saved for offline",
    desktopClassName: "left-0 top-14 lg:-left-2 xl:left-0",
    iconBgClassName: "bg-[var(--accent-container)] text-[var(--accent-primary)]",
    icon: (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: "media",
    title: "Watch & listen offline",
    subtitle: "Videos, movies & subtitles",
    desktopClassName: "bottom-20 left-0 lg:-left-2 xl:left-0",
    iconBgClassName: "bg-[var(--status-success)]/15 text-[var(--status-success)]",
    icon: (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="m10 8.5 6 3.5-6 3.5V8.5Z" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: "private",
    title: "Saved on your phone",
    subtitle: "No sign-up, no ads, ever",
    desktopClassName: "right-0 top-28 lg:-right-2 xl:right-0",
    iconBgClassName: "bg-[var(--surface-secondary)] text-[var(--text-primary)]",
    icon: (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect width="18" height="11" x="3" y="11" rx="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    ),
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
    <div className="flex flex-col items-center">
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
              className={`relative z-10 min-h-[36px] px-3 py-1.5 text-xs font-medium transition-colors sm:px-5 sm:text-sm ${
                active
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
      <div className="hero-depth-stage relative mt-8 flex w-full max-w-3xl items-center justify-center py-2">
        <div
          aria-hidden="true"
          className="hero-sanctuary-halo pointer-events-none absolute left-1/2 top-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        />

        {HERO_CHIPS.map((chip) => (
          <div
            key={chip.id}
            className={`surface-elevated hero-depth-chip absolute z-20 hidden max-w-[200px] items-center gap-2.5 rounded-2xl px-3.5 py-2.5 md:flex ${chip.desktopClassName}`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${chip.iconBgClassName}`}
            >
              {chip.icon}
            </span>
            <div className="text-left">
              <p className="text-xs font-medium text-[var(--text-primary)]">{chip.title}</p>
              <p className="text-[11px] text-[var(--text-secondary)]">{chip.subtitle}</p>
            </div>
          </div>
        ))}

        {/* Android Device Bezel */}
        <div className="device-bezel hero-depth-device relative z-10 w-[264px] sm:w-[278px]">
          <div className="device-screen relative aspect-[720/1530] w-full">
            <Image
              key={selected.id}
              src={selected.src}
              alt={selected.alt}
              width={720}
              height={1530}
              priority={selected.id === "inbox"}
              className="h-full w-full object-cover transition-opacity duration-200"
              sizes="(min-width: 640px) 278px, 264px"
            />
          </div>
        </div>
      </div>

      <p className="mt-4 max-w-md text-center text-sm leading-relaxed text-[var(--text-secondary)]">
        <strong className="font-medium text-[var(--text-primary)]">{selected.title}:</strong>{" "}
        {selected.caption}
      </p>

      {/* Mobile seamless marquee of Soft Paper chip cards */}
      <div
        aria-label="Laterbox highlights"
        className="chip-marquee-viewport no-scrollbar -mx-4 mt-6 w-[calc(100%+2rem)] max-w-[100vw] overflow-hidden py-1.5 md:hidden"
      >
        <div className="chip-marquee-track flex w-max flex-nowrap items-stretch">
          <div className="flex shrink-0 gap-3 pr-3">
            {HERO_CHIPS.map((chip) => (
              <div
                key={chip.id}
                className="surface-elevated flex w-[236px] shrink-0 items-center gap-3 rounded-2xl px-3.5 py-3 text-left"
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${chip.iconBgClassName}`}
                >
                  {chip.icon}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--text-primary)]">{chip.title}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                    {chip.subtitle}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div aria-hidden="true" className="chip-marquee-duplicate flex shrink-0 gap-3 pr-3">
            {HERO_CHIPS.map((chip) => (
              <div
                key={`dup-${chip.id}`}
                className="surface-elevated flex w-[236px] shrink-0 items-center gap-3 rounded-2xl px-3.5 py-3 text-left"
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${chip.iconBgClassName}`}
                >
                  {chip.icon}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--text-primary)]">{chip.title}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                    {chip.subtitle}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
