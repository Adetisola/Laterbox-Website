"use client";

import { useSyncExternalStore } from "react";

type ThemeMode = "light" | "dark";

function subscribeToTheme(callback: () => void) {
  window.addEventListener("laterbox-theme-change", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("laterbox-theme-change", callback);
    window.removeEventListener("storage", callback);
  };
}

function getClientTheme(): ThemeMode {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function getServerTheme(): ThemeMode {
  return "dark";
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeToTheme, getClientTheme, getServerTheme);
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  function setTheme(next: ThemeMode) {
    if (mounted && theme === next) return;
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("laterbox-theme", next);
    } catch {
      // Ignore storage failures
    }
    window.dispatchEvent(new Event("laterbox-theme-change"));
  }

  const isDark = !mounted || theme === "dark";

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="seg-track h-9 grid-cols-2 items-center p-[3px]"
    >
      <span
        aria-hidden="true"
        className={`seg-thumb top-[3px] bottom-[3px] left-[3px] w-[calc(50%-3px)] ${
          isDark ? "translate-x-0" : "translate-x-full"
        }`}
      />
      <button
        type="button"
        aria-pressed={isDark}
        onClick={() => setTheme("dark")}
        className={`relative z-10 inline-flex h-full cursor-pointer items-center justify-center rounded-full px-2.5 text-[11px] font-medium transition-colors sm:px-3 sm:text-xs ${
          isDark
            ? "text-[var(--text-primary)]"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        }`}
      >
        Dark
      </button>
      <button
        type="button"
        aria-pressed={!isDark}
        onClick={() => setTheme("light")}
        className={`relative z-10 inline-flex h-full cursor-pointer items-center justify-center rounded-full px-2.5 text-[11px] font-medium transition-colors sm:px-3 sm:text-xs ${
          !isDark
            ? "text-[var(--text-primary)]"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        }`}
      >
        Light
      </button>
    </div>
  );
}
