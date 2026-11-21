"use client";

import React from "react";

interface LaterboxBrandMarkProps {
  compact?: boolean;
}

export function LaterboxBrandMark({ compact = false }: LaterboxBrandMarkProps) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      {/* Official Laterbox SVG brand mark from public/laterbox-icon.svg */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/laterbox-icon.svg"
        alt="Laterbox logo"
        width={compact ? 30 : 34}
        height={compact ? 30 : 34}
        className="shrink-0 rounded-lg border border-[var(--border-subtle)]"
      />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-editorial text-base font-medium tracking-tight text-[var(--text-primary)] truncate">
            Laterbox
          </span>
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-1.5 py-0.5 text-[10px] font-mono-meta uppercase tracking-wider text-[var(--text-secondary)]">
            Admin
          </span>
        </div>
        {!compact && (
          <p className="text-[11px] font-mono-meta text-[var(--text-tertiary)] truncate">
            Control Centre
          </p>
        )}
      </div>
    </div>
  );
}
