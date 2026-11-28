"use client";

import { useCallback, useEffect, useState } from "react";
import {
  HERO_VISUAL_STATES,
  ScreenshotGallery,
  type HeroTabId,
} from "./ScreenshotGallery";

const AUTO_ADVANCE_MS = 5000;

interface HeroShowcaseProps {
  downloadArea: React.ReactNode;
}

export function HeroShowcase({ downloadArea }: HeroShowcaseProps) {
  const [selectedId, setSelectedId] = useState<HeroTabId>("inbox");
  const [timerResetKey, setTimerResetKey] = useState(0);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setSelectedId((current) => {
        const idx = HERO_VISUAL_STATES.findIndex((item) => item.id === current);
        const nextIdx = (idx + 1) % HERO_VISUAL_STATES.length;
        return HERO_VISUAL_STATES[nextIdx].id;
      });
    }, AUTO_ADVANCE_MS);

    return () => window.clearInterval(intervalId);
  }, [timerResetKey]);

  const handleManualSelect = useCallback((id: HeroTabId) => {
    setSelectedId(id);
    setTimerResetKey((prev) => prev + 1);
  }, []);

  return (
    <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-10 xl:gap-14">
      <div className="mx-auto flex max-w-2xl flex-col items-center text-center lg:mx-0 lg:max-w-xl lg:items-start lg:text-left">
        <h1
          className="font-editorial grid w-full text-4xl font-medium text-[var(--text-primary)] sm:text-5xl xl:text-[3.5rem]"
          style={{ letterSpacing: "-0.025em", lineHeight: 1.08 }}
        >
          {HERO_VISUAL_STATES.map((state) => {
            const isActive = state.id === selectedId;
            return (
              <span
                key={state.id}
                aria-hidden={!isActive}
                className={`col-start-1 row-start-1 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isActive
                    ? "opacity-100 translate-y-0"
                    : "pointer-events-none select-none opacity-0 translate-y-2.5"
                }`}
              >
                {state.headline}
              </span>
            );
          })}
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
