import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="flex flex-1 items-center justify-center px-4 py-20">
        <div className="max-w-md text-center">
          <p className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
            404 · Not Found
          </p>
          <h1 className="font-editorial mt-3 text-3xl font-medium text-[var(--text-primary)]">
            That page or release doesn&apos;t exist.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
            The release tag or link you followed could not be found. Browse published stable
            versions in the changelog or return to the main download page.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="inline-flex h-10 items-center rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
            >
              Go to Homepage
            </Link>
            <Link
              href="/changelog"
              className="inline-flex h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] px-4 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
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
