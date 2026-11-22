import Link from "next/link";
import type { LaterboxRelease } from "@/lib/releases";
import {
  isHotlinkSensitivePosterHost,
  type SharedTitleMetadata,
} from "@/lib/shared-title";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

interface SharedTitleFallbackViewProps {
  metadata: SharedTitleMetadata;
  latestRelease: LaterboxRelease | null;
}

export function SharedTitleFallbackView({
  metadata,
  latestRelease,
}: SharedTitleFallbackViewProps) {
  const downloadHref = latestRelease?.primaryApk?.downloadUrl ?? "/#download";
  const kindLabel = metadata.kind === "series" ? "Series" : "Movie";
  const versionLabel = latestRelease ? `v${latestRelease.version}` : "Android App";
  const displayPosterUrl =
    metadata.posterUrl && isHotlinkSensitivePosterHost(metadata.posterUrl)
      ? `/api/share-poster/${metadata.kind}/${encodeURIComponent(
          metadata.provider === "moviebox" ? "catalogue" : metadata.provider
        )}/${encodeURIComponent(metadata.id)}`
      : metadata.posterUrl;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <SiteHeader primaryDownloadUrl={downloadHref} />

      <main className="mx-auto flex w-full max-w-4xl flex-1 items-center px-4 py-12 sm:px-6 sm:py-16">
        <div className="w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            {displayPosterUrl ? (
              <div className="shrink-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] sm:w-44">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={displayPosterUrl}
                  alt={metadata.title}
                  referrerPolicy="no-referrer"
                  className="aspect-[2/3] w-36 object-cover sm:w-44"
                />
              </div>
            ) : (
              <div className="flex aspect-[2/3] w-36 shrink-0 flex-col items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-4 text-center sm:w-44">
                <span className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
                  Laterbox
                </span>
                <span className="mt-2 text-xs text-[var(--text-secondary)]">
                  {kindLabel}
                </span>
              </div>
            )}

            <div className="flex flex-1 flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-[var(--accent-container)] px-2.5 py-0.5 font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
                  {kindLabel}
                </span>
                <span className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-2.5 py-0.5 font-mono-meta text-xs text-[var(--text-secondary)]">
                  {metadata.providerLabel}
                </span>
                {metadata.year ? (
                  <span className="font-mono-meta text-xs text-[var(--text-secondary)]">
                    {metadata.year}
                  </span>
                ) : null}
                {metadata.rating ? (
                  <span className="font-mono-meta text-xs font-medium text-[var(--text-primary)]">
                    ★ {metadata.rating}
                  </span>
                ) : null}
              </div>

              <h1 className="font-editorial mt-3 text-2xl font-medium tracking-tight text-[var(--text-primary)] sm:text-3xl">
                {metadata.title}
              </h1>

              {metadata.genres.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {metadata.genres.map((genre) => (
                    <span
                      key={genre}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-0.5 text-xs text-[var(--text-secondary)]"
                    >
                      {genre}
                    </span>
                  ))}
                </div>
              ) : null}

              <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                {metadata.overview ??
                  `This ${kindLabel.toLowerCase()} was shared from Laterbox. If you already have Laterbox installed on Android, open it directly in the app or install the latest release below.`}
              </p>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <a
                  href={metadata.androidIntentUrl}
                  className="inline-flex items-center justify-center rounded-xl bg-[var(--accent-primary)] px-5 py-3 text-sm font-medium text-[var(--accent-on)] transition-colors hover:bg-[var(--accent-hover)]"
                >
                  Open in Laterbox
                </a>

                <a
                  href={downloadHref}
                  className="inline-flex items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-secondary)] px-5 py-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
                >
                  Download Laterbox ({versionLabel})
                </a>

                <Link
                  href="/#install"
                  className="inline-flex items-center justify-center px-2 py-2 text-sm text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
                >
                  Android install guide
                </Link>
              </div>
            </div>
          </div>
        </div>
      </main>

      <SiteFooter primaryDownloadUrl={downloadHref} />
    </div>
  );
}
