"use client";

import { useEffect } from "react";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Control Centre boundary error:", error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] flex items-center justify-center px-6">
      <div className="max-w-md w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 space-y-4 text-center">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          Something went wrong
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Control Centre hit an unexpected rendering error. Your published settings were not modified.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex items-center justify-center rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-4 py-2 text-sm font-medium text-[var(--accent-on)] cursor-pointer"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
