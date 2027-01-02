import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import {
  buildReleaseDetailPath,
  CHANGELOG_PAGE_SIZE,
  canDownloadReleaseApks,
  fetchChangelogPage,
  fetchLatestRelease,
} from "@/lib/releases";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Changelog",
  description:
    "Full release history, user-facing release notes, and SHA-256 verification hashes for Laterbox, plus direct APK downloads for the latest stable release.",
};

export default async function ChangelogPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams;
  const requestedPage = Math.max(1, Number.parseInt(params.page || "1", 10) || 1);
  const [latestResult, pageResult] = await Promise.all([
    fetchLatestRelease(),
    fetchChangelogPage(requestedPage, CHANGELOG_PAGE_SIZE),
  ]);
  const latest = latestResult.ok ? latestResult.latest : null;
  const latestStatusKnown = latestResult.ok;
  const hasKnownLatest = latestStatusKnown && latest !== null;
  const releases = pageResult.ok
    ? pageResult.releases.flatMap((release) => {
        const href = buildReleaseDetailPath(release.tagName);
        return href ? [{ release, href }] : [];
      })
    : [];

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader primaryDownloadUrl={latest?.primaryApk?.downloadUrl} />

      <main className="hero-ambient-wash flex-1 pb-12 pt-24 sm:pb-16 sm:pt-28">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="border-b border-[var(--border-subtle)] pb-8">
            <p className="text-sm font-medium text-[var(--accent-primary)]">
              Release archive
            </p>
            <h1
              className="font-editorial mt-2 text-3xl font-medium text-[var(--text-primary)] sm:text-4xl"
              style={{ letterSpacing: "-0.02em" }}
            >
              Laterbox Changelog
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)]">
              Published stable Android releases in reverse chronological order. Select any version
              for complete notes and SHA-256 verification hashes. Direct APK downloads are available
              for the latest stable release.
            </p>
          </div>

          {!pageResult.ok ? (
            <div className="surface-folio mt-8 rounded-[24px] p-6 text-sm text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">
                Could not retrieve release history
              </p>
              <p className="mt-1">{pageResult.message}</p>
            </div>
          ) : releases.length === 0 ? (
            <div className="surface-folio mt-8 rounded-[24px] p-6 text-sm text-[var(--text-secondary)]">
              {pageResult.page > 1 ? (
                <>
                  <p>No releases were found on page {pageResult.page}.</p>
                  <Link
                    href="/changelog"
                    className="mt-3 inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    ← Return to latest changelog page
                  </Link>
                </>
              ) : (
                "No published stable releases were found."
              )}
            </div>
          ) : (
            <>
              <div className="mt-8 space-y-5">
                {releases.map(({ release, href }) => {
                  const isLatest = canDownloadReleaseApks(release.tagName, latest?.tagName);
                  const latestPrimaryApk = isLatest ? latest?.primaryApk : null;
                  return (
                    <article
                      key={release.tagName}
                      className={`surface-folio surface-folio-interactive rounded-[24px] p-6 sm:p-7 ${
                        isLatest ? "border-[var(--accent-primary)]/45" : ""
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <Link
                            href={href}
                            className="font-editorial text-2xl font-medium text-[var(--text-primary)] transition-colors hover:text-[var(--accent-primary)]"
                          >
                            {release.title}
                          </Link>
                          {isLatest ? (
                            <span className="rounded-full bg-[var(--accent-container)] px-3 py-0.5 font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
                              Latest Stable
                            </span>
                          ) : hasKnownLatest ? (
                            <span className="surface-recessed rounded-full px-3 py-0.5 font-mono-meta text-xs text-[var(--text-tertiary)]">
                              Archived
                            </span>
                          ) : null}
                        </div>

                        <time
                          dateTime={release.publishedAt}
                          className="font-mono-meta text-xs text-[var(--text-secondary)]"
                        >
                          {release.publishedDateFormatted}
                        </time>
                      </div>

                      {release.summaryPoints.length > 0 && (
                        <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-secondary)] marker:text-[var(--accent-primary)]">
                          {release.summaryPoints.slice(0, 3).map((pt, idx) => (
                            <li key={idx}>{pt}</li>
                          ))}
                        </ul>
                      )}

                      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-4">
                        <Link
                          href={href}
                          className="btn-paper-secondary inline-flex min-h-[40px] items-center px-4 py-2 text-sm font-medium"
                        >
                          Release details &amp; hashes
                        </Link>
                        {isLatest && latestPrimaryApk ? (
                          <a
                            href={latestPrimaryApk.downloadUrl}
                            className="btn-paper-primary inline-flex min-h-[40px] items-center gap-1.5 px-4 py-2 text-sm font-medium"
                          >
                            Download {latestPrimaryApk.shortLabel} ({latestPrimaryApk.sizeFormatted})
                          </a>
                        ) : hasKnownLatest ? (
                          <span className="font-mono-meta text-xs text-[var(--text-tertiary)]">
                            Archived release · downloads disabled
                          </span>
                        ) : latestStatusKnown ? (
                          <span className="font-mono-meta text-xs text-[var(--text-tertiary)]">
                            Downloads unavailable
                          </span>
                        ) : (
                          <span className="font-mono-meta text-xs text-[var(--text-tertiary)]">
                            Latest status temporarily unavailable
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {(pageResult.hasPrevPage || pageResult.hasNextPage) && (
                <nav
                  aria-label="Changelog pagination"
                  className="mt-10 flex items-center justify-between border-t border-[var(--border-subtle)] pt-6 text-sm"
                >
                  <div>
                    {pageResult.hasPrevPage ? (
                      <Link
                        href={pageResult.page === 2 ? "/changelog" : `/changelog?page=${pageResult.page - 1}`}
                        className="btn-paper-secondary inline-flex min-h-[40px] items-center px-4 py-2 font-medium"
                      >
                        ← Newer releases
                      </Link>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">← Newer releases</span>
                    )}
                  </div>

                  <span className="font-mono-meta text-xs text-[var(--text-secondary)]">
                    {pageResult.totalPages !== null
                      ? `Page ${pageResult.page} of ${pageResult.totalPages}`
                      : `Page ${pageResult.page}`}
                  </span>

                  <div>
                    {pageResult.hasNextPage ? (
                      <Link
                        href={`/changelog?page=${pageResult.page + 1}`}
                        className="btn-paper-secondary inline-flex min-h-[40px] items-center px-4 py-2 font-medium"
                      >
                        Older releases →
                      </Link>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">Older releases →</span>
                    )}
                  </div>
                </nav>
              )}
            </>
          )}
        </div>
      </main>

      <SiteFooter primaryDownloadUrl={latest?.primaryApk?.downloadUrl} />
    </div>
  );
}
