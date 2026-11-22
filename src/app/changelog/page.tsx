import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import {
  canDownloadReleaseApks,
  fetchStableReleases,
  getPublicDistributionRepoUrl,
} from "@/lib/releases";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Changelog",
  description:
    "Full release history, user-facing release notes, and SHA-256 verification hashes for Laterbox, plus direct APK downloads for the latest stable release.",
};

const PAGE_SIZE = 15;

export default async function ChangelogPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams;
  const requestedPage = Math.max(1, Number.parseInt(params.page || "1", 10) || 1);
  const result = await fetchStableReleases();
  const latest = result.ok ? result.latest : null;
  const releases = result.ok ? result.releases : [];

  const totalPages = Math.max(1, Math.ceil(releases.length / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const visibleReleases = releases.slice(startIndex, startIndex + PAGE_SIZE);
  const publicRepoUrl = getPublicDistributionRepoUrl();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader primaryDownloadUrl={latest?.primaryApk?.downloadUrl} />

      <main className="flex-1 py-12 sm:py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="border-b border-[var(--border-subtle)] pb-8">
            <p className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
              Release Archive
            </p>
            <h1 className="font-editorial mt-2 text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl">
              Laterbox Changelog
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)]">
              Published stable Android releases in reverse chronological order. Select any version
              for complete notes and SHA-256 verification hashes. Direct APK downloads are available
              for the latest stable release.
            </p>
          </div>

          {!result.ok ? (
            <div className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 text-sm text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">
                Could not retrieve release history
              </p>
              <p className="mt-1">{result.message}</p>
              <a
                href={`${publicRepoUrl}/releases`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
              >
                Open GitHub Releases ↗
              </a>
            </div>
          ) : releases.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 text-sm text-[var(--text-secondary)]">
              No published stable releases were found.
            </div>
          ) : (
            <>
              <div className="mt-8 space-y-4">
                {visibleReleases.map((release) => {
                  const isLatest = canDownloadReleaseApks(release.tagName, latest?.tagName);
                  return (
                    <article
                      key={release.tagName}
                      className={`rounded-2xl border p-5 transition-colors sm:p-6 ${
                        isLatest
                          ? "border-[var(--accent-primary)]/50 bg-[var(--surface-primary)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-primary)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <Link
                            href={`/releases/${release.tagName}`}
                            className="font-editorial text-2xl font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
                          >
                            {release.title}
                          </Link>
                          {isLatest ? (
                            <span className="rounded-md bg-[var(--accent-container)] px-2 py-0.5 font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
                              Latest Stable
                            </span>
                          ) : (
                            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-2 py-0.5 font-mono-meta text-xs text-[var(--text-tertiary)]">
                              Archived
                            </span>
                          )}
                        </div>

                        <time
                          dateTime={release.publishedAt}
                          className="font-mono-meta text-xs text-[var(--text-secondary)]"
                        >
                          {release.publishedDateFormatted}
                        </time>
                      </div>

                      {release.summaryPoints.length > 0 && (
                        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-secondary)] marker:text-[var(--accent-primary)]">
                          {release.summaryPoints.slice(0, 3).map((pt, idx) => (
                            <li key={idx}>{pt}</li>
                          ))}
                        </ul>
                      )}

                      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-4">
                        <Link
                          href={`/releases/${release.tagName}`}
                          className="inline-flex h-9 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                        >
                          Release details &amp; hashes
                        </Link>
                        {isLatest && release.primaryApk ? (
                          <a
                            href={release.primaryApk.downloadUrl}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 text-sm font-medium text-[var(--accent-on)] transition-colors hover:bg-[var(--accent-hover)]"
                          >
                            Download {release.primaryApk.shortLabel} ({release.primaryApk.sizeFormatted})
                          </a>
                        ) : (
                          <span className="font-mono-meta text-xs text-[var(--text-tertiary)]">
                            Archived release · downloads disabled
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {totalPages > 1 && (
                <nav
                  aria-label="Changelog pagination"
                  className="mt-10 flex items-center justify-between border-t border-[var(--border-subtle)] pt-6 text-sm"
                >
                  <div>
                    {currentPage > 1 ? (
                      <Link
                        href={`/changelog?page=${currentPage - 1}`}
                        className="inline-flex h-9 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] px-3.5 font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                      >
                        ← Newer releases
                      </Link>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">← Newer releases</span>
                    )}
                  </div>

                  <span className="font-mono-meta text-xs text-[var(--text-secondary)]">
                    Page {currentPage} of {totalPages}
                  </span>

                  <div>
                    {currentPage < totalPages ? (
                      <Link
                        href={`/changelog?page=${currentPage + 1}`}
                        className="inline-flex h-9 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] px-3.5 font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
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
