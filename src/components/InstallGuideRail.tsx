"use client";

import { useState } from "react";

export interface InstallStep {
  step: string;
  title: string;
  description: string;
}

interface InstallGuideRailProps {
  steps: InstallStep[];
}

export function InstallGuideRail({ steps }: InstallGuideRailProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = steps[activeIndex] ?? steps[0];

  if (!current) return null;

  return (
    <div className="surface-folio mt-10 grid gap-6 rounded-[24px] p-5 sm:p-7 lg:grid-cols-12">
      <div className="space-y-1.5 lg:col-span-5" role="tablist" aria-label="Android installation steps">
        {steps.map((item, idx) => {
          const active = idx === activeIndex;
          return (
            <button
              key={item.step}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls="install-step-detail"
              id={`install-step-tab-${item.step}`}
              onClick={() => setActiveIndex(idx)}
              className={`flex min-h-[44px] w-full items-center gap-3.5 rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                active
                  ? "bg-[var(--surface-secondary)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]/60 hover:text-[var(--text-primary)]"
              }`}
            >
              <span
                className={`font-mono-meta text-xs font-semibold ${
                  active ? "text-[var(--accent-primary)]" : "text-[var(--text-tertiary)]"
                }`}
              >
                {item.step}
              </span>
              <span className="text-sm font-medium">{item.title}</span>
            </button>
          );
        })}
      </div>

      <div
        id="install-step-detail"
        role="tabpanel"
        aria-labelledby={`install-step-tab-${current.step}`}
        className="surface-recessed flex flex-col justify-between rounded-2xl p-6 lg:col-span-7"
      >
        <div>
          <span className="font-mono-meta inline-flex items-center rounded-full bg-[var(--accent-container)] px-3 py-0.5 text-xs font-medium text-[var(--accent-primary)]">
            Step {current.step} of {String(steps.length).padStart(2, "0")}
          </span>
          <h3 className="font-editorial mt-3.5 text-2xl font-medium tracking-tight text-[var(--text-primary)]">
            {current.title}
          </h3>
          <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
            {current.description}
          </p>
        </div>

        <div className="mt-6 flex items-start gap-2.5 border-t border-[var(--border-subtle)] pt-4 text-xs leading-relaxed text-[var(--text-secondary)]">
          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--status-success)]" aria-hidden="true" />
          <span>
            Play Protect note: extra verification prompts are normal for APKs outside Google Play.
            Every Laterbox build is signed with the same release key below.
          </span>
        </div>
      </div>
    </div>
  );
}
