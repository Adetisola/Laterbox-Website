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

      <main className="hero-ambient-wash mx-auto flex w-full max-w-4xl flex-1 items-center px-4 pb-12 pt-24 sm:px-6 sm:pb-16 sm:pt-28">
        <div className="surface-folio w-full overflow-hidden rounded-[24px] p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            {displayPosterUrl ? (
              <div className="surface-recessed shrink-0 overflow-hidden rounded-2xl sm:w-44">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={displayPosterUrl}
                  alt={metadata.title}
                  referrerPolicy="no-referrer"
                  className="aspect-[2/3] w-36 object-cover sm:w-44"
                />
              </div>
            ) : (
              <div className="surface-recessed flex aspect-[2/3] w-36 shrink-0 flex-col items-center justify-center rounded-2xl p-4 text-center sm:w-44">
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
                <span className="inline-flex items-center rounded-full bg-[var(--accent-container)] px-3 py-0.5 font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
                  {kindLabel}
                </span>
                <span className="surface-recessed inline-flex items-center rounded-full px-3 py-0.5 font-mono-meta text-xs text-[var(--text-secondary)]">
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
                      className="surface-recessed rounded-full px-2.5 py-0.5 text-xs text-[var(--text-secondary)]"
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
                  className="btn-paper-primary inline-flex min-h-[44px] items-center justify-center px-6 py-2.5 text-sm font-medium"
                >
                  Open in Laterbox
                </a>

                {(metadata.provider === "moviebox" ||
                  metadata.provider === "catalogue") && (
                  <Link
                    href={`/movies/watch/${metadata.kind === "series" ? "tv_series" : "movie"}/${encodeURIComponent(metadata.id)}`}
                    className="btn-paper-secondary inline-flex min-h-[44px] items-center justify-center px-5 py-2.5 text-sm font-medium"
                  >
                    Watch in Browser
                  </Link>
                )}

                <a
                  href={downloadHref}
                  className="btn-paper-secondary inline-flex min-h-[44px] items-center justify-center px-5 py-2.5 text-sm font-medium"
                >
                  Download Laterbox ({versionLabel})
                </a>

                <Link
                  href="/#install"
                  className="btn-paper-quiet inline-flex min-h-[44px] items-center justify-center px-4 py-2 text-sm font-medium"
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
