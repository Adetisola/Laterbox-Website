"use client";

import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function ReleaseDetailError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="hero-ambient-wash flex flex-1 items-center justify-center px-4 pb-20 pt-28">
        <div className="surface-folio max-w-md rounded-[24px] p-8 text-center">
          <span className="inline-flex items-center rounded-full bg-[var(--accent-container)] px-3 py-1 font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
            Temporary Issue
          </span>
          <h1 className="font-editorial mt-4 text-3xl font-medium tracking-tight text-[var(--text-primary)]">
            Couldn&apos;t load this release right now.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
            Release details are temporarily unavailable from our upstream feed. Please try again in
            a moment or browse the changelog.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => retry()}
              className="btn-paper-primary inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-medium"
            >
              Try again
            </button>
            <Link
              href="/changelog"
              className="btn-paper-secondary inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-medium"
            >
              Browse Changelog
            </Link>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
