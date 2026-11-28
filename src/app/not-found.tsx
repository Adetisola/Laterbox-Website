import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="hero-ambient-wash flex flex-1 items-center justify-center px-4 pb-20 pt-28">
        <div className="surface-folio max-w-md rounded-[24px] p-8 text-center">
          <span className="inline-flex items-center rounded-full bg-[var(--accent-container)] px-3 py-1 font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
            404 · Not Found
          </span>
          <h1 className="font-editorial mt-4 text-3xl font-medium tracking-tight text-[var(--text-primary)]">
            That page or release doesn&apos;t exist.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
            The release tag or link you followed could not be found. Browse published stable
            versions in the changelog or return to the main download page.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="btn-paper-primary inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-medium"
            >
              Go to Homepage
            </Link>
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
