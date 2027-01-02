import Link from "next/link";
import { CopyHashButton } from "@/components/CopyHashButton";
import { DownloadSelector } from "@/components/DownloadSelector";
import { FaqSection } from "@/components/FaqAccordion";
import { HeroSanctuaryStage } from "@/components/HeroSanctuaryStage";
import { HeroShowcase } from "@/components/HeroShowcase";
import { InstallGuideRail, type InstallStep } from "@/components/InstallGuideRail";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import {
  ANDROID_MIN_VERSION_LABEL,
  buildReleaseDetailPath,
  fetchLatestRelease,
  SIGNING_CERT_SHA256,
} from "@/lib/releases";

export const revalidate = 300;

const INSTALL_STEPS: InstallStep[] = [
  {
    step: "01",
    title: "Download the APK",
    description:
      "Download the Universal APK below (recommended for all Android phones), or pick ARM64 / ARM32 from the selector at the top.",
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
      "Confirm the Android package installer prompt. Updating over an older Laterbox install preserves all of your saved inbox items, watchlists, and downloads.",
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
    title: "Movies & TV Streaming",
    description:
      "Discover and stream a massive catalog of movies, TV series, and anime. Save titles to your watchlist and download them in high quality for offline viewing.",
  },
  {
    title: "Your Personal Inbox",
    description:
      "Save links, articles, and videos from anywhere. Your reading queue and collections stay entirely on your device, keeping your data private and available offline.",
  },
  {
    title: "Offline Downloads & Transcripts",
    description:
      "Keep your favorite media on your device. Download videos, audio, and even extract YouTube captions (Markdown, TXT, or PDF) directly to your local library.",
  },
  {
    title: "Capture From Anywhere",
    description:
      "Use the Android Share sheet, text-selection 'Save to Laterbox', clipboard detection, or the Quick Settings tile to instantly save links on the fly.",
  },
];

export default async function HomePage() {
  const result = await fetchLatestRelease();
  const latest = result.ok ? result.latest : null;
  const primaryApk = latest?.primaryApk ?? null;
  const latestDetailPath = latest ? buildReleaseDetailPath(latest.tagName) : null;

  const downloadArea = (
    <div className="mt-8 flex w-full flex-col items-center lg:items-start">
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
      />

      {latest && primaryApk && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)] lg:justify-start">
          <span className="font-mono-meta">
            {primaryApk.sizeFormatted} · {primaryApk.shortLabel}
          </span>
          {latestDetailPath && (
            <>
              <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
              <Link
                href={latestDetailPath}
                className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] transition-colors hover:text-[var(--accent-primary)]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]" aria-hidden="true" />
                <span>SHA-256 Verified</span>
              </Link>
            </>
          )}
          <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
          <a
            href="#install"
            className="btn-paper-quiet btn-paper-quiet-compact inline-flex items-center font-medium text-[var(--accent-primary)]"
          >
            How to install
          </a>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader primaryDownloadUrl={primaryApk?.downloadUrl} />

      <main className="flex-1">
        {/* SECTION 1 — SANCTUARY PHOTO HERO & PRODUCT STAGE */}
        <HeroSanctuaryStage className="border-b border-[var(--border-subtle)] pb-16 pt-24 sm:pb-20 sm:pt-28 lg:pb-24 lg:pt-32">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <HeroShowcase downloadArea={downloadArea} />
          </div>
        </HeroSanctuaryStage>

        {/* SECTION 2 — PRODUCT OVERVIEW */}
        <section id="overview" aria-labelledby="overview-heading" className="border-b border-[var(--border-subtle)] py-16 sm:py-24">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[var(--accent-primary)]">
                Inside Laterbox
              </p>
              <h2
                id="overview-heading"
                className="font-editorial mt-2 text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl"
              >
                Everything you want to watch, read, and keep.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[var(--text-secondary)]">
                Laterbox combines a powerful media downloader, a distraction-free inbox, and offline
                playback into one seamless experience.
              </p>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2">
              {PRODUCT_PILLARS.map((item) => (
                <div
                  key={item.title}
                  className="surface-folio surface-folio-interactive rounded-[24px] p-6 sm:p-7"
                >
                  <h3 className="font-editorial text-xl font-medium tracking-tight text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 3 — GUIDED INSTALLATION & AUTHENTICITY */}
        <section id="install" aria-labelledby="install-heading" className="border-b border-[var(--border-subtle)] py-16 sm:py-24">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[var(--accent-primary)]">
                Guided installation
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

            <InstallGuideRail
              steps={INSTALL_STEPS}
              primaryDownloadUrl={primaryApk?.downloadUrl}
              primaryDownloadLabel={primaryApk?.label}
              primaryDownloadSize={primaryApk?.sizeFormatted}
            />

            {/* Tier 0 Recessed Authenticity & Signing Certificate Plate */}
            <div className="surface-recessed mt-6 rounded-[22px] p-5 sm:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Authenticity &amp; Signing Certificate Fingerprint
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    Signed APK for {ANDROID_MIN_VERSION_LABEL}. Every official Laterbox build from
                    v1.0.0 onward is signed with this exact release key.{" "}
                    <Link
                      href="/installing"
                      className="font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      Play Protect &amp; install help →
                    </Link>
                  </p>
                </div>
                <CopyHashButton
                  value={SIGNING_CERT_SHA256}
                  label="Copy signing certificate fingerprint"
                />
              </div>
              <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] px-4 py-3">
                <code className="font-mono-meta break-all text-xs text-[var(--text-primary)]">
                  {SIGNING_CERT_SHA256}
                </code>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4 — WHAT'S NEW */}
        <section id="whats-new" aria-labelledby="whats-new-heading" className="border-b border-[var(--border-subtle)] py-16 sm:py-24">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-sm font-medium text-[var(--accent-primary)]">
                  Release updates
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
                className="btn-paper-quiet inline-flex min-h-[40px] items-center gap-1.5 px-4 py-2 text-sm font-medium"
              >
                <span>View full changelog</span>
                <span className="arrow-nudge" aria-hidden="true">→</span>
              </Link>
            </div>

            {latest ? (
              <div className="surface-folio mt-8 rounded-[24px] p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-[var(--accent-container)] px-3 py-1 font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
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

                <div className="mt-7 flex flex-wrap items-center gap-3 pt-1">
                  {latest.primaryApk && (
                    <a
                      href={latest.primaryApk.downloadUrl}
                      className="btn-paper-primary inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-sm font-medium"
                    >
                      Download v{latest.version} ({latest.primaryApk.sizeFormatted})
                    </a>
                  )}
                  {latestDetailPath && (
                    <Link
                      href={latestDetailPath}
                      className="btn-paper-secondary inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-medium"
                    >
                      Read release notes &amp; hashes
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <div className="surface-folio mt-8 rounded-[24px] p-6 text-sm text-[var(--text-secondary)]">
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
