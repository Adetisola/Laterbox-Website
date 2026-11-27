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

  function toggleTheme() {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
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
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to Calm Daylight mode" : "Switch to Warm Obsidian mode"}
      title={isDark ? "Switch to Calm Daylight" : "Switch to Warm Obsidian"}
      className="btn-paper-secondary inline-flex h-9 w-9 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
    >
      {isDark ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
        </svg>
      )}
    </button>
  );
}
