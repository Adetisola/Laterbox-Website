import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CopyHashButton } from "@/components/CopyHashButton";
import { ReleaseNotesMarkdown } from "@/components/ReleaseNotesMarkdown";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import {
  ANDROID_MIN_VERSION_LABEL,
  buildReleaseDetailMetadata,
  buildReleaseDetailPath,
  canDownloadReleaseApks,
  fetchReleaseByTag,
  SIGNING_CERT_SHA256,
} from "@/lib/releases";

export const revalidate = 300;

const getReleaseLookup = cache(async (tag: string) => fetchReleaseByTag(tag));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tag: string }>;
}): Promise<Metadata> {
  const { tag } = await params;
  const trimmedTag = tag.trim();
  const result = await getReleaseLookup(trimmedTag);
  return buildReleaseDetailMetadata(trimmedTag, result);
}

export default async function ReleaseDetailPage({
  params,
}: {
  params: Promise<{ tag: string }>;
}) {
  const { tag } = await params;
  const trimmedTag = tag.trim();
  const result = await getReleaseLookup(trimmedTag);

  if (!result.ok) {
    if (result.kind === "not_found") {
      notFound();
    }
    throw new Error(result.message);
  }

  const { release, latest } = result;
  const latestUnavailable = result.latestStatus === "unavailable";
  const isLatest = !latestUnavailable && canDownloadReleaseApks(release.tagName, latest?.tagName);
  const isConfirmedArchived = !latestUnavailable && !isLatest && latest !== null;
  const latestDetailPath = latest ? buildReleaseDetailPath(latest.tagName) : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader primaryDownloadUrl={latest?.primaryApk?.downloadUrl} />

      <main className="hero-ambient-wash flex-1 pb-12 pt-24 sm:pb-16 sm:pt-28">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="mb-6">
            <Link
              href="/changelog"
              className="btn-paper-quiet inline-flex min-h-[38px] items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium"
            >
              <span className="arrow-nudge-left" aria-hidden="true">←</span>
              <span>Back to Changelog</span>
            </Link>
          </div>

          <div className="space-y-8">
                  <header className="border-b border-[var(--border-subtle)] pb-8">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {isLatest ? (
                        <span className="rounded-full bg-[var(--accent-container)] px-3 py-1 font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
                          Latest Stable Release
                        </span>
                      ) : isConfirmedArchived ? (
                        <span className="surface-recessed rounded-full px-3 py-1 font-mono-meta text-xs text-[var(--text-secondary)]">
                          Archived Version
                        </span>
                      ) : (
                        <span className="surface-recessed rounded-full px-3 py-1 font-mono-meta text-xs text-[var(--text-secondary)]">
                          Release
                        </span>
                      )}
                      <time
                        dateTime={release.publishedAt}
                        className="font-mono-meta text-xs text-[var(--text-secondary)]"
                      >
                        Released {release.publishedDateFormatted}
                      </time>
                      <span className="font-mono-meta text-xs text-[var(--text-tertiary)]">
                        · {ANDROID_MIN_VERSION_LABEL}
                      </span>
                    </div>

                    <h1
                      className="font-editorial mt-4 text-3xl font-medium text-[var(--text-primary)] sm:text-4xl"
                      style={{ letterSpacing: "-0.02em" }}
                    >
                      {release.title}
                    </h1>

                    {latestUnavailable ? (
                      <div className="surface-recessed mt-5 rounded-2xl px-4 py-3.5 text-sm text-[var(--text-secondary)]">
                        Latest release status is temporarily unavailable from GitHub. Release notes
                        and SHA-256 verification checksums remain available below; refresh in a
                        moment to check direct APK downloads.
                      </div>
                    ) : isConfirmedArchived && latest ? (
                      <div className="surface-recessed mt-5 rounded-2xl px-4 py-3.5 text-sm text-[var(--text-secondary)]">
                        You are viewing an archived version ({release.tagName}). Direct APK
                        downloads are disabled for archived releases; only the latest stable
                        version is available to download.{" "}
                        {latestDetailPath && (
                          <Link
                            href={latestDetailPath}
                            className="font-medium text-[var(--accent-primary)] hover:underline"
                          >
                            Switch to latest stable ({latest.tagName}) →
                          </Link>
                        )}
                      </div>
                    ) : null}
                  </header>

                  {/* Release Notes */}
                  <section aria-labelledby="release-notes-heading" className="surface-folio rounded-[24px] p-6 sm:p-8">
                    <h2 id="release-notes-heading" className="sr-only">
                      Release Notes
                    </h2>
                    <ReleaseNotesMarkdown markdown={release.notesMarkdown} />
                  </section>

                  {/* APK Downloads / Verification Metadata */}
                  <section aria-labelledby="apk-downloads-heading" className="space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2
                        id="apk-downloads-heading"
                        className="font-editorial text-2xl font-medium text-[var(--text-primary)]"
                      >
                        {isLatest
                          ? `APK Downloads (${release.tagName})`
                          : isConfirmedArchived
                            ? `Archived Builds & Verification (${release.tagName})`
                            : `Builds & Verification (${release.tagName})`}
                      </h2>
                      {release.checksumsUrl && (
                        <a
                          href={release.checksumsUrl}
                          className="font-mono-meta text-xs text-[var(--accent-primary)] hover:underline"
                        >
                          View checksums.sha256
                        </a>
                      )}
                    </div>

                    <div className="space-y-4">
                      {release.apks.map((apk) => (
                        <div
                          key={apk.filename}
                          className="surface-folio rounded-[24px] p-5 sm:p-6"
                        >
                          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-medium text-[var(--text-primary)]">
                                  {apk.label}
                                </h3>
                                {apk.recommended && (
                                  <span className="rounded-full bg-[var(--accent-container)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent-primary)]">
                                    Recommended
                                  </span>
                                )}
                                <span className="font-mono-meta text-xs text-[var(--text-secondary)]">
                                  {apk.sizeFormatted}
                                </span>
                              </div>
                              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                                {apk.architectureNote}
                              </p>
                              <p className="font-mono-meta mt-1 text-xs text-[var(--text-tertiary)]">
                                {apk.filename}
                              </p>
                            </div>

                            {isLatest ? (
                              <a
                                href={apk.downloadUrl}
                                className="btn-paper-primary inline-flex h-11 shrink-0 items-center justify-center gap-2 px-5 text-sm font-medium"
                              >
                                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                  <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                                Download APK
                              </a>
                            ) : latestUnavailable ? (
                              <span className="surface-recessed inline-flex h-9 shrink-0 items-center rounded-full px-3.5 font-mono-meta text-xs text-[var(--text-tertiary)]">
                                Refresh to verify download
                              </span>
                            ) : isConfirmedArchived ? (
                              <span className="surface-recessed inline-flex h-9 shrink-0 items-center rounded-full px-3.5 font-mono-meta text-xs text-[var(--text-tertiary)]">
                                Archived · Download disabled
                              </span>
                            ) : (
                              <span className="surface-recessed inline-flex h-9 shrink-0 items-center rounded-full px-3.5 font-mono-meta text-xs text-[var(--text-tertiary)]">
                                Download unavailable
                              </span>
                            )}
                          </div>

                          <div className="surface-recessed mt-4 flex flex-col justify-between gap-3 rounded-2xl px-4 py-3 sm:flex-row sm:items-center">
                            <div className="min-w-0">
                              <span className="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                                SHA-256:{" "}
                              </span>
                              {apk.sha256 ? (
                                <code className="font-mono-meta break-all text-xs text-[var(--text-secondary)]">
                                  {apk.sha256}
                                </code>
                              ) : (
                                <span className="text-xs text-[var(--text-tertiary)]">
                                  Unavailable for this asset
                                </span>
                              )}
                            </div>
                            {apk.sha256 && <CopyHashButton value={apk.sha256} />}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Signing Certificate Verification */}
                  <section
                    aria-labelledby="signing-cert-heading"
                    className="surface-recessed rounded-[22px] p-5 sm:p-6"
                  >
                    <h2
                      id="signing-cert-heading"
                      className="text-sm font-semibold text-[var(--text-primary)]"
                    >
                      APK Signing Certificate Fingerprint
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                      Every official Laterbox APK is signed with the same release key. You can
                      verify the package signing certificate with{" "}
                      <code className="font-mono-meta text-xs">apksigner verify --print-certs</code>.
                    </p>
                    <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] px-4 py-3 sm:flex-row sm:items-center">
                      <code className="font-mono-meta break-all text-xs text-[var(--text-primary)]">
                        {SIGNING_CERT_SHA256}
                      </code>
                      <CopyHashButton
                        value={SIGNING_CERT_SHA256}
                        label="Copy signing certificate fingerprint"
                      />
                    </div>
                  </section>
                </div>
        </div>
      </main>

      <SiteFooter primaryDownloadUrl={latest?.primaryApk?.downloadUrl} />
    </div>
  );
}
