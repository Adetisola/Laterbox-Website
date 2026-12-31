"use client";

import { useCallback, useEffect, useState } from "react";
import {
  HERO_VISUAL_STATES,
  ScreenshotGallery,
  type HeroTabId,
} from "./ScreenshotGallery";

const AUTO_ADVANCE_MS = 7000;

interface HeroShowcaseProps {
  downloadArea: React.ReactNode;
}

export function HeroShowcase({ downloadArea }: HeroShowcaseProps) {
  const [selectedId, setSelectedId] = useState<HeroTabId>("inbox");
  const [timerResetKey, setTimerResetKey] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;
    const mediaQuery =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    if (mediaQuery?.matches) return;

    let intervalId: number | null = window.setInterval(() => {
      setSelectedId((current) => {
        const idx = HERO_VISUAL_STATES.findIndex((item) => item.id === current);
        const nextIdx = (idx + 1) % HERO_VISUAL_STATES.length;
        return HERO_VISUAL_STATES[nextIdx].id;
      });
    }, AUTO_ADVANCE_MS);

    const handleMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches && intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };
    mediaQuery?.addEventListener?.("change", handleMotionChange);

    return () => {
      if (intervalId !== null) window.clearInterval(intervalId);
      mediaQuery?.removeEventListener?.("change", handleMotionChange);
    };
  }, [timerResetKey, isPaused]);

  const handleManualSelect = useCallback((id: HeroTabId) => {
    setSelectedId(id);
    setTimerResetKey((prev) => prev + 1);
  }, []);

  const activeState =
    HERO_VISUAL_STATES.find((item) => item.id === selectedId) ?? HERO_VISUAL_STATES[0];

  return (
    <div
      className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-10 xl:gap-14"
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsPaused(false);
        }
      }}
    >
      <div className="mx-auto flex max-w-2xl flex-col items-center text-center lg:mx-0 lg:max-w-xl lg:items-start lg:text-left">
        <h1
          key={activeState.id}
          className="hero-enter font-editorial w-full text-4xl font-medium text-[var(--text-primary)] sm:text-5xl xl:text-[3.5rem]"
          style={{ letterSpacing: "-0.025em", lineHeight: 1.08 }}
        >
          {activeState.headline}
        </h1>

        <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
          Laterbox is your calm, local-first Android library. Discover movies and TV, save links,
          and keep your media offline. No user accounts. No ads. Just your stuff.
        </p>

        {downloadArea}
      </div>

      <ScreenshotGallery selectedId={selectedId} onSelect={handleManualSelect} />
    </div>
  );
}
