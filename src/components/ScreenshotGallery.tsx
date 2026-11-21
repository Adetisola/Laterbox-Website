"use client";

import Image from "next/image";
import { useState } from "react";

interface ScreenshotItem {
  id: string;
  src: string;
  title: string;
  caption: string;
  alt: string;
}

const SCREENSHOTS: ScreenshotItem[] = [
  {
    id: "inbox",
    src: "/screenshots/Laterbox_inbox_link_cards.png",
    title: "Inbox",
    caption: "Adaptive link cards grouped by date with search, filters, and quick actions.",
    alt: "Laterbox Inbox screen displaying saved video and discussion link cards in dark mode",
  },
  {
    id: "reader",
    src: "/screenshots/Laterbox_article_reader.png",
    title: "Article Reader",
    caption: "Distraction-free local reader view with reading time and offline caching.",
    alt: "Laterbox Article Reader screen displaying clean formatted article typography",
  },
  {
    id: "collections",
    src: "/screenshots/Laterbox_collections.png",
    title: "Collections",
    caption: "Organize saved links and Movies & TV titles into custom themed shelves.",
    alt: "Laterbox Collections screen showing custom link collections",
  },
  {
    id: "downloads",
    src: "/screenshots/Laterbox_downloads.png",
    title: "Downloads Library",
    caption: "On-device video, audio, movie, and document library ready for offline playback.",
    alt: "Laterbox Downloads Library screen listing downloaded offline media and subtitles",
  },
];

export function ScreenshotGallery() {
  const [selected, setSelected] = useState<ScreenshotItem>(SCREENSHOTS[0]);

  return (
    <div className="space-y-4">
      {/* Mobile switcher + focused preview */}
      <div className="lg:hidden">
        <div
          role="tablist"
          aria-label="App interface screenshots"
          className="mb-4 flex gap-2 overflow-x-auto pb-1"
        >
          {SCREENSHOTS.map((shot) => {
            const active = shot.id === selected.id;
            return (
              <button
                key={shot.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelected(shot)}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-container)] text-[var(--accent-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-primary)] text-[var(--text-secondary)]"
                }`}
              >
                {shot.title}
              </button>
            );
          })}
        </div>

        <figure className="mx-auto max-w-[280px] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-2">
          <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[#141414]">
            <Image
              src={selected.src}
              alt={selected.alt}
              width={720}
              height={1530}
              className="h-auto w-full object-cover"
              sizes="280px"
            />
          </div>
          <figcaption className="px-2 pb-1 pt-3">
            <p className="text-sm font-medium text-[var(--text-primary)]">{selected.title}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {selected.caption}
            </p>
          </figcaption>
        </figure>
      </div>

      {/* Desktop 4-up editorial showcase */}
      <div className="hidden grid-cols-4 gap-5 lg:grid">
        {SCREENSHOTS.map((shot) => (
          <figure
            key={shot.id}
            className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-2.5"
          >
            <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[#141414]">
              <Image
                src={shot.src}
                alt={shot.alt}
                width={720}
                height={1530}
                className="h-auto w-full object-cover"
                sizes="(min-width: 1024px) 220px, 280px"
              />
            </div>
            <figcaption className="px-1.5 pb-1 pt-3">
              <p className="text-sm font-medium text-[var(--text-primary)]">{shot.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {shot.caption}
              </p>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
