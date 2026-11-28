"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

export type HeroTabId = "inbox" | "movies" | "downloads";

export interface HeroChipData {
  id: string;
  title: string;
  subtitle: string;
  iconBgClassName: string;
  icon: React.ReactNode;
}

export interface HeroVisualState {
  id: HeroTabId;
  src: string;
  title: string;
  shortTitle: string;
  headline: string;
  caption: string;
  alt: string;
  chips: [HeroChipData, HeroChipData, HeroChipData];
}

export const HERO_VISUAL_STATES: HeroVisualState[] = [
  {
    id: "inbox",
    src: "/screenshots/Laterbox_inbox_link_cards.png",
    title: "Inbox",
    shortTitle: "Inbox",
    headline: "Save what matters. Revisit it in a calmer space.",
    caption: "Adaptive link cards grouped by date with instant search, filters, and Share-sheet capture.",
    alt: "Laterbox Inbox screen displaying saved video and link cards in dark mode",
    chips: [
      {
        id: "inbox-capture",
        title: "Capture from anywhere",
        subtitle: "Share sheet & quick tile",
        iconBgClassName: "bg-[var(--accent-container)] text-[var(--accent-primary)]",
        icon: (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 5v14M5 12h14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
      {
        id: "inbox-search",
        title: "Calm local inbox",
        subtitle: "Instant search & filters",
        iconBgClassName: "bg-[var(--status-success)]/15 text-[var(--status-success)]",
        icon: (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
        ),
      },
      {
        id: "inbox-private",
        title: "Saved on your phone",
        subtitle: "No sign-up, no ads, ever",
        iconBgClassName: "bg-[var(--surface-secondary)] text-[var(--text-primary)]",
        icon: (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect width="18" height="11" x="3" y="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        ),
      },
    ],
  },
  {
    id: "movies",
    src: "/screenshots/Laterbox_movies_tv.png",
    title: "Movies & TV",
    shortTitle: "Movies & TV",
    headline: "Stream and download your favorite movies and TV shows.",
    caption: "Discover movies, series, and anime, save titles to your watchlist, and stream or download in HD.",
    alt: "Laterbox Movies & TV screen showcasing featured series, continue watching, and watchlist",
    chips: [
      {
        id: "movies-catalog",
        title: "Movies, series & anime",
        subtitle: "Curated rails & smart filters",
        iconBgClassName: "bg-[var(--accent-container)] text-[var(--accent-primary)]",
        icon: (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect width="18" height="14" x="3" y="5" rx="2" />
            <path d="m10 9.5 5 2.5-5 2.5v-5Z" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
      {
        id: "movies-watchlist",
        title: "Stream or download",
        subtitle: "Save to watchlist in 1 tap",
        iconBgClassName: "bg-[var(--status-success)]/15 text-[var(--status-success)]",
        icon: (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
      {
        id: "movies-resume",
        title: "Continue watching",
        subtitle: "Offline-ready & ad-free",
        iconBgClassName: "bg-[var(--surface-secondary)] text-[var(--text-primary)]",
        icon: (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="m10 8.5 6 3.5-6 3.5V8.5Z" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
    ],
  },
  {
    id: "downloads",
    src: "/screenshots/Laterbox_downloads.png",
    title: "Downloads Library",
    shortTitle: "Downloads",
    headline: "Take your media anywhere. Watch and listen offline.",
    caption: "On-device video, audio, movies, subtitles, and YouTube transcripts ready offline.",
    alt: "Laterbox Downloads Library screen showing active downloads and offline media",
    chips: [
      {
        id: "downloads-offline",
        title: "Watch & listen offline",
        subtitle: "Videos, movies & episodes",
        iconBgClassName: "bg-[var(--accent-container)] text-[var(--accent-primary)]",
        icon: (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
      {
        id: "downloads-transcripts",
        title: "YouTube transcripts",
        subtitle: "Export MD, TXT, or PDF",
        iconBgClassName: "bg-[var(--status-success)]/15 text-[var(--status-success)]",
        icon: (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M14 2v6h6M8 13h8M8 17h6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
      {
        id: "downloads-local",
        title: "100% on your device",
        subtitle: "Play anywhere, no signal needed",
        iconBgClassName: "bg-[var(--surface-secondary)] text-[var(--text-primary)]",
        icon: (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect width="14" height="20" x="5" y="2" rx="2" />
            <path d="M12 18h.01" strokeLinecap="round" />
          </svg>
        ),
      },
    ],
  },
];

const CHIP_POSITIONS = [
  "left-0 top-14 lg:-left-2 xl:left-0",
  "bottom-20 left-0 lg:-left-2 xl:left-0",
  "right-0 top-28 lg:-right-2 xl:right-0",
] as const;

const MOBILE_PILLAR_CHIPS: HeroChipData[] = [
  {
    id: "mobile-movies",
    title: "Stream Movies & TV",
    subtitle: "Catalog, series & anime",
    iconBgClassName: "bg-[var(--accent-container)] text-[var(--accent-primary)]",
    icon: (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect width="18" height="14" x="3" y="5" rx="2" />
        <path d="m10 9.5 5 2.5-5 2.5v-5Z" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: "mobile-inbox",
    title: "Personal Inbox",
    subtitle: "Saved privately on-device",
    iconBgClassName: "bg-[var(--surface-secondary)] text-[var(--text-primary)]",
    icon: (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect width="18" height="11" x="3" y="11" rx="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    ),
  },
  {
    id: "mobile-downloads",
    title: "Watch & listen offline",
    subtitle: "Media & YouTube transcripts",
    iconBgClassName: "bg-[var(--status-success)]/15 text-[var(--status-success)]",
    icon: (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="m10 8.5 6 3.5-6 3.5V8.5Z" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
];

interface ScreenshotGalleryProps {
  selectedId?: HeroTabId;
  onSelect?: (id: HeroTabId) => void;
}

export function ScreenshotGallery({ selectedId: controlledId, onSelect }: ScreenshotGalleryProps) {
  const [uncontrolledId, setUncontrolledId] = useState<HeroTabId>("inbox");
  const selectedId = controlledId ?? uncontrolledId;

  const handleSelect = useCallback(
    (id: HeroTabId) => {
      if (onSelect) {
        onSelect(id);
      } else {
        setUncontrolledId(id);
      }
    },
    [onSelect]
  );

  const thumbRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const selected = HERO_VISUAL_STATES.find((item) => item.id === selectedId) ?? HERO_VISUAL_STATES[0];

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
    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) syncThumb();
      });
    }
    return () => {
      cancelled = true;
      window.removeEventListener("resize", syncThumb);
    };
  }, [syncThumb]);

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const idx = HERO_VISUAL_STATES.findIndex((item) => item.id === selectedId);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = HERO_VISUAL_STATES[(idx + 1) % HERO_VISUAL_STATES.length];
      handleSelect(next.id);
      buttonRefs.current[next.id]?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev =
        HERO_VISUAL_STATES[(idx - 1 + HERO_VISUAL_STATES.length) % HERO_VISUAL_STATES.length];
      handleSelect(prev.id);
      buttonRefs.current[prev.id]?.focus();
    }
  }

  return (
    <div className="flex flex-col items-center">
      {/* Gliding Soft-Paper Segmented Switcher (Kept as pill exception) */}
      <div
        role="tablist"
        aria-label="Laterbox Android app views"
        onKeyDown={handleTabKeyDown}
        className="seg-track max-w-full grid-cols-3"
      >
        <div
          ref={thumbRef}
          aria-hidden="true"
          className="seg-thumb"
          style={{ opacity: 0 }}
        />
        {HERO_VISUAL_STATES.map((shot) => {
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
              onClick={() => handleSelect(shot.id)}
              className={`relative z-10 min-h-[36px] cursor-pointer whitespace-nowrap px-3.5 py-1.5 text-xs font-medium transition-colors sm:px-5 sm:text-sm ${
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

      {/* Staged Android Device + Crossfading Micro-Chips */}
      <div className="hero-depth-stage relative mt-8 flex w-full max-w-3xl items-center justify-center py-2">
        <div
          aria-hidden="true"
          className="hero-sanctuary-halo pointer-events-none absolute left-1/2 top-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        />

        {CHIP_POSITIONS.map((desktopClassName, slotIndex) => (
          <div
            key={slotIndex}
            className={`surface-elevated hero-depth-chip absolute z-20 hidden w-[205px] overflow-hidden rounded-2xl px-3.5 py-2.5 md:grid ${desktopClassName}`}
          >
            {HERO_VISUAL_STATES.map((state) => {
              const chip = state.chips[slotIndex];
              const isActive = state.id === selected.id;
              return (
                <div
                  key={chip.id}
                  aria-hidden={!isActive}
                  style={{ transitionDelay: isActive ? `${slotIndex * 45}ms` : "0ms" }}
                  className={`col-start-1 row-start-1 flex items-center gap-2.5 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isActive
                      ? "opacity-100 translate-y-0"
                      : "pointer-events-none select-none opacity-0 translate-y-2"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${chip.iconBgClassName}`}
                  >
                    {chip.icon}
                  </span>
                  <div className="min-w-0 text-left">
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {chip.title}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-secondary)]">
                      {chip.subtitle}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

        {/* Android Device Bezel */}
        <div className="device-bezel hero-depth-device relative z-10 w-[264px] sm:w-[278px]">
          <div className="device-screen relative aspect-[720/1530] w-full">
            {HERO_VISUAL_STATES.map((shot) => {
              const isActive = shot.id === selected.id;
              return (
                <div
                  key={shot.id}
                  aria-hidden={!isActive}
                  className={`absolute inset-0 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isActive
                      ? "z-10 opacity-100 translate-y-0 scale-100"
                      : "pointer-events-none z-0 opacity-0 translate-y-2 scale-[0.985]"
                  }`}
                >
                  <Image
                    src={shot.src}
                    alt={shot.alt}
                    width={720}
                    height={1530}
                    priority
                    className="h-full w-full object-cover"
                    sizes="(min-width: 640px) 278px, 264px"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Caption synced with active view */}
      <div className="mt-4 grid max-w-md text-center text-sm leading-relaxed text-[var(--text-secondary)]">
        {HERO_VISUAL_STATES.map((shot) => {
          const isActive = shot.id === selected.id;
          return (
            <p
              key={shot.id}
              aria-hidden={!isActive}
              className={`col-start-1 row-start-1 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isActive
                  ? "opacity-100 translate-y-0"
                  : "pointer-events-none select-none opacity-0 translate-y-1.5"
              }`}
            >
              <strong className="font-medium text-[var(--text-primary)]">{shot.title}:</strong>{" "}
              {shot.caption}
            </p>
          );
        })}
      </div>

      {/* Mobile seamless marquee of core pillar chip cards */}
      <div
        aria-label="Laterbox highlights"
        className="chip-marquee-viewport no-scrollbar -mx-4 mt-6 w-[calc(100%+2rem)] max-w-[100vw] overflow-hidden py-1.5 md:hidden"
      >
        <div className="chip-marquee-track flex w-max flex-nowrap items-stretch">
          <div className="flex shrink-0 gap-3 pr-3">
            {MOBILE_PILLAR_CHIPS.map((chip) => (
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
            {MOBILE_PILLAR_CHIPS.map((chip) => (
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
