"use client";

import { useSyncExternalStore } from "react";

type ThemeMode = "light" | "dark";

const THEME_KEY = "laterbox-theme";

function subscribeToTheme(callback: () => void) {
  function handleStorage(e: StorageEvent) {
    let storage: Storage;
    try {
      storage = window.localStorage;
    } catch {
      return;
    }
    if (e.storageArea && e.storageArea !== storage) return;
    if (e.key !== null && e.key !== THEME_KEY) return;

    let stored: string | null;
    try {
      stored = storage.getItem(THEME_KEY);
    } catch {
      return;
    }
    const next: ThemeMode = stored === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    callback();
  }
  window.addEventListener("laterbox-theme-change", callback);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener("laterbox-theme-change", callback);
    window.removeEventListener("storage", handleStorage);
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
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage failures
    }
    window.dispatchEvent(new Event("laterbox-theme-change"));
  }

  const isDark = !mounted || theme === "dark";
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      aria-pressed={!isDark}
      className="btn-theme-toggle"
    >
      {/* Sun icon shown in dark mode to switch to light */}
      <svg
        viewBox="0 0 24 24"
        className="theme-icon-sun h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>

      {/* Moon icon shown in light mode to switch to dark */}
      <svg
        viewBox="0 0 24 24"
        className="theme-icon-moon h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
      </svg>
    </button>
  );
}
