import Image from "next/image";
import Link from "next/link";
import { DownloadSelector } from "@/components/DownloadSelector";
import { FaqSection } from "@/components/FaqAccordion";
import { ScreenshotGallery } from "@/components/ScreenshotGallery";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import {
  ANDROID_MIN_VERSION_LABEL,
  fetchStableReleases,
  getPublicDistributionRepoUrl,
  SIGNING_CERT_SHA256,
} from "@/lib/releases";

export const revalidate = 300;

const INSTALL_STEPS = [
  {
    step: "01",
    title: "Download the APK",
    description:
      "Tap Download Universal APK above (recommended for all devices) or pick ARM64 / ARM32 from the architecture menu.",
  },
  {
    step: "02",
    title: "Open the downloaded file",
    description:
      "When the download completes, tap the notification or open the .apk file from your device's Downloads folder or file manager.",
  },
  {
    step: "03",
    title: "Allow installation from your browser",
    description:
      "If Android asks for permission to install unknown apps, enable it for your browser or file manager. Wording varies by Android version and phone maker.",
  },
  {
    step: "04",
    title: "Complete installation",
    description:
      "Confirm the Android package installer prompt. Updating over an older Laterbox install preserves all of your saved links and collections.",
  },
  {
    step: "05",
    title: "Open Laterbox",
    description:
      "Launch Laterbox from your home screen or app drawer. Future in-app updates handle delta patches or full APKs automatically.",
  },
];

const PRODUCT_PILLARS = [
  {
    title: "Local-First & Ad-Free",
    description:
      "Saved links, notes, full-text search, and collections live on your device in a local SQLite database—with no user accounts, no advertising SDKs, and no third-party trackers.",
  },
  {
    title: "Distraction-Free Reader",
    description:
      "Open articles in a clean local reader with reading-time estimates and a 7-day offline reader cache, or launch in Custom Tabs anytime.",
  },
  {
    title: "On-Device Media & Transcripts",
    description:
      "Download videos, audio, subtitles, and YouTube captions (Markdown, TXT, or PDF) directly on-device into your organized Downloads Library.",
  },
  {
    title: "Share From Anywhere",
    description:
      "Capture links instantly from Android's Share sheet, text-selection \"Save to Laterbox\" action, clipboard detection, or the Quick Settings tile.",
  },
];

export default async function HomePage() {
  const result = await fetchStableReleases();
  const latest = result.ok ? result.latest : null;
  const primaryApk = latest?.primaryApk ?? null;
  const publicRepoUrl = getPublicDistributionRepoUrl();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader primaryDownloadUrl={primaryApk?.downloadUrl} />

      <main className="flex-1">
        {/* SECTION 1 — HERO */}
        <section id="download" className="border-b border-[var(--border-subtle)] py-14 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="max-w-3xl">
              <div className="flex items-center gap-3.5">
                <Image
                  src="/laterbox-icon.svg"
                  alt="Laterbox app icon"
                  width={56}
                  height={56}
                  className="h-14 w-14 rounded-2xl border border-[var(--border-subtle)]"
                  priority
                />
                <div>
                  <p className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
                    Official Android Release
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {ANDROID_MIN_VERSION_LABEL} · Signed APK
                  </p>
                </div>
              </div>

              <h1 className="font-editorial mt-7 text-4xl font-medium tracking-tight text-[var(--text-primary)] sm:text-5xl sm:leading-[1.12]">
                Save what matters. Revisit it in a calmer space.
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
                Laterbox is a local-first Android library for saving links, reading articles
                without clutter, organizing collections, and keeping downloaded media offline—with
                no user accounts, no ads, and lightweight pseudonymous reliability analytics only.
              </p>

              <div className="mt-8">
                <DownloadSelector
                  apks={latest?.apks ?? []}
                  primaryApk={primaryApk}
                  version={latest?.version ?? null}
                  errorMessage={
                    !result.ok
                      ? result.message
                      : latest === null
                        ? "No published stable release was found."
                        : null
                  }
                  fallbackReleasesUrl={`${publicRepoUrl}/releases`}
                />
              </div>

              {latest && primaryApk && (
                <dl className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 sm:inline-grid sm:grid-cols-4 sm:gap-8">
                  <div>
                    <dt className="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                      Latest Version
                    </dt>
                    <dd className="font-mono-meta mt-1 text-sm font-medium text-[var(--text-primary)]">
                      v{latest.version}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                      Universal Size
                    </dt>
                    <dd className="font-mono-meta mt-1 text-sm font-medium text-[var(--text-primary)]">
                      {primaryApk.sizeFormatted}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                      Compatibility
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-[var(--text-primary)]">
                      {ANDROID_MIN_VERSION_LABEL}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                      Verification
                    </dt>
                    <dd className="mt-1 text-sm font-medium">
                      <Link
                        href={`/releases/${latest.tagName}`}
                        className="text-[var(--accent-primary)] hover:underline"
                      >
                        SHA-256 &amp; Hashes →
                      </Link>
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 2 — PRODUCT INTRODUCTION */}
        <section id="overview" aria-labelledby="overview-heading" className="border-b border-[var(--border-subtle)] py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
                Inside Laterbox
              </p>
              <h2
                id="overview-heading"
                className="font-editorial mt-2 text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl"
              >
                A personal library, not another noisy feed
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[var(--text-secondary)]">
                Instead of keeping dozens of browser tabs open or scattering links across chat apps,
                Laterbox keeps your reading queue, collections, and downloaded media in one focused
                Android workspace.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              {PRODUCT_PILLARS.map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-5"
                >
                  <h3 className="text-base font-medium text-[var(--text-primary)]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-12">
              <ScreenshotGallery />
            </div>
          </div>
        </section>

        {/* SECTION 3 — HOW TO INSTALL */}
        <section id="install" aria-labelledby="install-heading" className="border-b border-[var(--border-subtle)] py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
                Installation Guide
              </p>
              <h2
                id="install-heading"
                className="font-editorial mt-2 text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl"
              >
                How to install Laterbox on Android
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[var(--text-secondary)]">
                Exact prompt wording depends on your Android version and device manufacturer. You
                only need an APK file to install—never download delta patch files manually.
              </p>
            </div>

            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {INSTALL_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-5"
                >
                  <span className="font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-2 text-base font-medium text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {item.description}
                  </p>
                </li>
              ))}
            </ol>

            <div className="mt-6 flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-4 py-3 text-sm text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
              <div>
                <strong className="font-medium text-[var(--text-primary)]">Authenticity check:</strong>{" "}
                Every official APK is signed with the same certificate fingerprint{" "}
                <code className="font-mono-meta break-all text-xs text-[var(--text-primary)]">
                  {SIGNING_CERT_SHA256}
                </code>
                .
              </div>
              <Link
                href="/installing"
                className="shrink-0 font-medium text-[var(--accent-primary)] hover:underline"
              >
                Play Protect &amp; install help →
              </Link>
            </div>
          </div>
        </section>

        {/* SECTION 4 — WHAT'S NEW */}
        <section id="whats-new" aria-labelledby="whats-new-heading" className="border-b border-[var(--border-subtle)] py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
                  Release Updates
                </p>
                <h2
                  id="whats-new-heading"
                  className="font-editorial mt-2 text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl"
                >
                  What&apos;s new in Laterbox
                </h2>
              </div>
              <Link
                href="/changelog"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-primary)] hover:underline"
              >
                View full changelog
                <span aria-hidden="true">→</span>
              </Link>
            </div>

            {latest ? (
              <div className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                  <div className="flex items-center gap-3">
                    <span className="rounded-md bg-[var(--accent-container)] px-2.5 py-1 font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
                      Latest · v{latest.version}
                    </span>
                    <time
                      dateTime={latest.publishedAt}
                      className="font-mono-meta text-xs text-[var(--text-secondary)]"
                    >
                      {latest.publishedDateFormatted}
                    </time>
                  </div>
                  <span className="font-mono-meta text-xs text-[var(--text-tertiary)]">
                    {latest.apks.length} APK variant{latest.apks.length === 1 ? "" : "s"}
                  </span>
                </div>

                {latest.summaryPoints.length > 0 ? (
                  <ul className="mt-5 list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-secondary)] marker:text-[var(--accent-primary)] sm:text-base">
                    {latest.summaryPoints.map((point, idx) => (
                      <li key={idx}>{point}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-5 text-sm text-[var(--text-secondary)]">
                    Official stable release build for Android.
                  </p>
                )}

                <div className="mt-6 flex flex-wrap items-center gap-4 pt-2">
                  {latest.primaryApk && (
                    <a
                      href={latest.primaryApk.downloadUrl}
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-[var(--accent-on)] transition-colors hover:bg-[var(--accent-hover)]"
                    >
                      Download v{latest.version} ({latest.primaryApk.sizeFormatted})
                    </a>
                  )}
                  <Link
                    href={`/releases/${latest.tagName}`}
                    className="inline-flex h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                  >
                    Read release notes &amp; hashes
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 text-sm text-[var(--text-secondary)]">
                {result.ok
                  ? "No stable releases are available right now."
                  : result.message}
              </div>
            )}
          </div>
        </section>

        {/* SECTION 5 — FAQ */}
        <FaqSection />
      </main>

      {/* SECTION 6 — FOOTER */}
      <SiteFooter primaryDownloadUrl={primaryApk?.downloadUrl} />
    </div>
  );
}
