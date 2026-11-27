import Link from "next/link";
import { CopyHashButton } from "@/components/CopyHashButton";
import { DownloadSelector } from "@/components/DownloadSelector";
import { FaqSection } from "@/components/FaqAccordion";
import { HeroSanctuaryStage } from "@/components/HeroSanctuaryStage";
import { InstallGuideRail, type InstallStep } from "@/components/InstallGuideRail";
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
    title: "Saved Right on Your Phone",
    description:
      "Your saved links, notes, instant search, and collections stay right on your device—with no user accounts, no advertising SDKs, and no third-party trackers.",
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
        {/* SECTION 1 — SANCTUARY PHOTO HERO & PRODUCT STAGE */}
        <HeroSanctuaryStage className="border-b border-[var(--border-subtle)] pb-16 pt-12 sm:pb-20 sm:pt-16 lg:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-10 xl:gap-14">
              <div className="mx-auto flex max-w-2xl flex-col items-center text-center lg:mx-0 lg:max-w-xl lg:items-start lg:text-left">
                <h1
                  className="font-editorial text-4xl font-medium text-[var(--text-primary)] sm:text-5xl xl:text-[3.5rem]"
                  style={{ letterSpacing: "-0.025em", lineHeight: 1.08 }}
                >
                  Save what matters. Revisit it in a{" "}
                  <span className="italic font-normal">calmer space.</span>
                </h1>

                <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
                  Laterbox is a calm Android library for saving links, reading articles without
                  clutter, organizing collections, and keeping downloaded media offline—saved on your
                  phone with no user accounts, no ads, and lightweight pseudonymous reliability
                  analytics only.
                </p>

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
                    fallbackReleasesUrl={`${publicRepoUrl}/releases`}
                  />

                  {latest && primaryApk && (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)] lg:justify-start">
                      <span className="font-mono-meta">
                        {primaryApk.sizeFormatted} · {primaryApk.shortLabel}
                      </span>
                      <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
                      <Link
                        href={`/releases/${latest.tagName}`}
                        className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] transition-colors hover:text-[var(--accent-primary)]"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]" aria-hidden="true" />
                        <span>SHA-256 Verified</span>
                      </Link>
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
              </div>

              <ScreenshotGallery />
            </div>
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
                A personal library, not another noisy feed
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[var(--text-secondary)]">
                Instead of keeping dozens of browser tabs open or scattering links across chat apps,
                Laterbox keeps your reading queue, collections, and downloaded media in one focused
                Android workspace.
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
                    v1.0.0 onward is signed with this exact release key.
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
                  <Link
                    href={`/releases/${latest.tagName}`}
                    className="btn-paper-secondary inline-flex min-h-[44px] items-center px-5 py-2.5 text-sm font-medium"
                  >
                    Read release notes &amp; hashes
                  </Link>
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
