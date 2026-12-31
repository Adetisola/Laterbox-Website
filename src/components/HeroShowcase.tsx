"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  HERO_VISUAL_STATES,
  ScreenshotGallery,
  type HeroTabId,
} from "./ScreenshotGallery";

const AUTO_ADVANCE_MS = 7000;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(callback: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  if (typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", callback);
    return () => mediaQuery.removeEventListener("change", callback);
  }
  mediaQuery.addListener?.(callback);
  return () => mediaQuery.removeListener?.(callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

function hasFocusVisible(target: EventTarget) {
  if (!(target instanceof Element)) return false;

  try {
    return target.matches(":focus-visible");
  } catch {
    return true;
  }
}

interface HeroShowcaseProps {
  downloadArea: React.ReactNode;
}

export function HeroShowcase({ downloadArea }: HeroShowcaseProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<HeroTabId>("inbox");
  const [timerResetKey, setTimerResetKey] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [isFocusPaused, setIsFocusPaused] = useState(false);
  const [isHoverPaused, setIsHoverPaused] = useState(false);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const temporarilyPaused = isFocusPaused || isHoverPaused;
  const shouldRotate = !prefersReducedMotion && !userPaused && !temporarilyPaused;

  useEffect(() => {
    if (!shouldRotate) return;

    const intervalId = window.setInterval(() => {
      setSelectedId((current) => {
        const idx = HERO_VISUAL_STATES.findIndex((item) => item.id === current);
        const nextIdx = (idx + 1) % HERO_VISUAL_STATES.length;
        return HERO_VISUAL_STATES[nextIdx].id;
      });
    }, AUTO_ADVANCE_MS);

    return () => window.clearInterval(intervalId);
  }, [timerResetKey, shouldRotate]);

  useEffect(() => {
    if (!prefersReducedMotion || !isFocusPaused) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const wrapper = wrapperRef.current;
      const activeElement = document.activeElement;
      if (!wrapper || !activeElement || !wrapper.contains(activeElement)) {
        setIsFocusPaused(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [prefersReducedMotion, isFocusPaused]);

  const handleManualSelect = useCallback((id: HeroTabId) => {
    setSelectedId(id);
    setTimerResetKey((prev) => prev + 1);
  }, []);

  function handleTogglePause() {
    setUserPaused((prev) => !prev);
  }

  const activeState =
    HERO_VISUAL_STATES.find((item) => item.id === selectedId) ?? HERO_VISUAL_STATES[0];

  const playbackControl = prefersReducedMotion ? null : (
    <button
      type="button"
      onClick={handleTogglePause}
      aria-label={userPaused ? "Resume showcase" : "Pause showcase"}
      className="btn-paper-secondary inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
    >
      {userPaused ? (
        <svg
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m8 5 11 7-11 7V5Z" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M9 6v12M15 6v12" strokeLinecap="round" />
        </svg>
      )}
      <span>{userPaused ? "Resume" : "Pause"}</span>
    </button>
  );

  return (
    <div
      ref={wrapperRef}
      className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-10 xl:gap-14"
      onMouseEnter={() => setIsHoverPaused(true)}
      onMouseLeave={() => setIsHoverPaused(false)}
      onFocusCapture={(event) => setIsFocusPaused(hasFocusVisible(event.target))}
      onClickCapture={(event) => {
        if (event.detail > 0) {
          setIsFocusPaused(false);
        }
      }}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocusPaused(false);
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

      <ScreenshotGallery
        selectedId={selectedId}
        onSelect={handleManualSelect}
        playbackControl={playbackControl}
        paused={userPaused}
      />
    </div>
  );
}
