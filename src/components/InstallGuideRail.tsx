"use client";

import { useRef, useState } from "react";

export interface InstallStep {
  step: string;
  title: string;
  description: string;
}

interface InstallGuideRailProps {
  steps: InstallStep[];
  primaryDownloadUrl?: string | null;
  primaryDownloadLabel?: string | null;
  primaryDownloadSize?: string | null;
}

export function InstallGuideRail({
  steps,
  primaryDownloadUrl,
  primaryDownloadLabel,
  primaryDownloadSize,
}: InstallGuideRailProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = steps[activeIndex] ?? steps[0];

  if (!current) return null;

  const selectIndex = (nextIdx: number) => {
    const normalized = (nextIdx + steps.length) % steps.length;
    setActiveIndex(normalized);
    tabRefs.current[normalized]?.focus();
  };

  return (
    <div className="surface-folio mt-10 grid gap-6 rounded-[24px] p-5 sm:p-7 lg:grid-cols-12">
      <div
        className="space-y-1.5 lg:col-span-5"
        role="tablist"
        aria-orientation="vertical"
        aria-label="Android installation steps"
      >
        {steps.map((item, idx) => {
          const active = idx === activeIndex;
          return (
            <button
              key={item.step}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              tabIndex={active ? 0 : -1}
              aria-selected={active}
              aria-controls="install-step-detail"
              id={`install-step-tab-${item.step}`}
              onClick={() => setActiveIndex(idx)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowRight") {
                  e.preventDefault();
                  selectIndex(idx + 1);
                } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  selectIndex(idx - 1);
                } else if (e.key === "Home") {
                  e.preventDefault();
                  selectIndex(0);
                } else if (e.key === "End") {
                  e.preventDefault();
                  selectIndex(steps.length - 1);
                }
              }}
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
        tabIndex={0}
        aria-labelledby={`install-step-tab-${current.step}`}
        className="surface-recessed flex flex-col justify-between rounded-2xl p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] sm:p-6 lg:col-span-7"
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

          {current.step === "01" && (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {primaryDownloadUrl ? (
                <a
                  href={primaryDownloadUrl}
                  className="btn-paper-primary inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap px-4 py-2.5 text-xs font-medium sm:px-5 sm:text-sm"
                >
                  <span>Download {primaryDownloadLabel ?? "Universal APK"}</span>
                  {primaryDownloadSize && (
                    <span className="font-mono-meta shrink-0 whitespace-nowrap rounded-[6px] bg-black/20 px-2.5 py-0.5 text-[11px] sm:text-xs">
                      {primaryDownloadSize}
                    </span>
                  )}
                </a>
              ) : (
                <a
                  href="#download"
                  className="btn-paper-secondary inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-medium"
                >
                  View Download Options
                </a>
              )}
            </div>
          )}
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
