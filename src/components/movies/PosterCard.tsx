"use client";

import Link from "next/link";
import { useState } from "react";
import type { MovieTitleSummary } from "@/lib/movies-types";

interface PosterCardProps {
  item: MovieTitleSummary;
  progressPercent?: number;
  isSaved?: boolean;
}

export function PosterCard({
  item,
  progressPercent = 0,
  isSaved = false,
}: PosterCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const kindLabel =
    item.kind === "movie"
      ? "Movie"
      : item.kind === "short_drama"
      ? "Short"
      : "Series";

  const clampedProgress = Math.max(0, Math.min(100, progressPercent));
  const href = `/movies/watch/${item.kind}/${encodeURIComponent(item.id)}`;

  return (
    <Link
      href={href}
      className="group flex flex-col gap-2 text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:rounded-2xl"
    >
      <div
        className="relative flex aspect-[2/3] w-full flex-col justify-end overflow-hidden rounded-[14px] border border-[var(--border-subtle)] p-3 shadow-[0_10px_26px_-12px_rgba(var(--ink-rgb),0.35)]"
        style={{ background: item.accentGradient }}
      >
        {item.posterUrl && !imgFailed ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.posterUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(180deg, rgba(16,15,14,0.18) 0%, rgba(16,15,14,0.08) 45%, rgba(16,15,14,0.86) 100%)",
              }}
            />
          </>
        ) : null}

        <span className="absolute left-2 top-2 z-10 rounded-[6px] bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-[#EDEDEA] backdrop-blur-xs">
          {kindLabel}
        </span>

        {item.rating !== null ? (
          <span className="font-mono-meta absolute right-2 top-2 z-10 rounded-[6px] border border-white/15 bg-black/75 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#F4A383] backdrop-blur-xs">
            {item.rating.toFixed(1)} ★
          </span>
        ) : null}

        {!item.posterUrl || imgFailed ? (
          <div className="font-editorial relative z-10 text-base leading-tight text-[#F8F7F3] drop-shadow-xs">
            {item.title}
          </div>
        ) : null}

        {clampedProgress > 0 ? (
          <div className="absolute inset-x-0 bottom-0 z-10 h-1 bg-white/20">
            <span
              className="block h-full bg-[var(--accent-primary)]"
              style={{ width: `${clampedProgress}%` }}
            />
          </div>
        ) : null}
      </div>

      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
          {item.title}
        </p>
        <p className="font-mono-meta truncate text-[11.5px] text-[var(--text-secondary)]">
          {item.releaseYear ?? "—"} · {item.runtimeLabel}
          {isSaved ? (
            <span className="text-[var(--accent-primary)]"> · Saved</span>
          ) : null}
        </p>
      </div>
    </Link>
  );
}
