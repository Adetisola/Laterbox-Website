import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { fetchStableReleases, SIGNING_CERT_SHA256, SUPPORT_EMAIL } from "@/lib/releases";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Installing Laterbox",
  description:
    "Step-by-step guide to installing the official Laterbox Android APK, handling Google Play Protect sideloading prompts, and troubleshooting APK upgrades.",
};

const SIDELOAD_STEPS = [
  {
    step: "01",
    title: "Download the APK",
    description:
      "Download the official Laterbox Universal APK (or ARM64 / ARM32 build) from laterbox.app or the official GitHub releases page.",
  },
  {
    step: "02",
    title: "Tap the APK file",
    description:
      "Once the download finishes, tap the notification or open the .apk file in your Downloads folder or file manager. If Android prompts you, enable \"Install unknown apps\" for that browser or file manager.",
  },
  {
    step: "03",
    title: "Bypass the Play Protect prompt cleanly",
    description:
      "If a Play Protect warning dialog appears instead of an \"Install\" button, tap \"More details\" and then tap \"Install anyway\".",
  },
];

const PLAY_PROTECT_STEPS = [
  "Open the Google Play Store app on your Android phone.",
  "Tap your profile icon in the top-right corner.",
  "Tap \"Play Protect\".",
  "Tap the Settings gear icon in the top-right corner.",
  "Temporarily toggle off \"Scan apps with Play Protect\".",
  "Return to your Downloads folder, tap the Laterbox APK, and complete the installation.",
  "Return to Google Play Store -> Play Protect -> Settings and toggle \"Scan apps with Play Protect\" back on right away.",
];

export default async function InstallingLaterboxPage() {
  const result = await fetchStableReleases();
  const primaryDownloadUrl = result.ok ? result.latest?.primaryApk?.downloadUrl ?? null : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader primaryDownloadUrl={primaryDownloadUrl} />

      <main className="flex-1 py-12 sm:py-16">
        <article className="mx-auto max-w-3xl space-y-10 px-4 sm:px-6">
          <header className="border-b border-[var(--border-subtle)] pb-8">
            <p className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
              Installation &amp; Play Protect Guide
            </p>
            <h1 className="font-editorial mt-2 text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl">
              Installing Laterbox
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
              Laterbox is distributed directly as a signed Android APK outside Google Play. Because
              of that, Android and Google Play Protect may display a standard sideloading security
              prompt during setup.
            </p>
            <div className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 text-sm leading-relaxed text-[var(--text-secondary)]">
              <strong className="font-medium text-[var(--text-primary)]">About the warning:</strong>{" "}
              The Play Protect dialog is a default Google security warning shown for all sideloaded
              apps installed outside Google Play—it is{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                not a virus or malware detection
              </strong>
              .
            </div>
          </header>

          <section className="space-y-4">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              Standard installation (recommended)
            </h2>
            <ol className="space-y-4">
              {SIDELOAD_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-5"
                >
                  <p className="font-mono-meta text-xs font-medium text-[var(--accent-primary)]">
                    STEP {item.step}
                  </p>
                  <h3 className="mt-1 text-base font-medium text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {item.description}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <section className="space-y-4">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              If Google Play Protect blocks installation outright
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              On some devices, Play Protect only shows an &ldquo;OK&rdquo; or &ldquo;Got it&rdquo;
              button without an &ldquo;Install anyway&rdquo; option. Follow these steps to install
              safely:
            </p>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-5 sm:p-6">
              <ol className="list-decimal space-y-2.5 pl-5 text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
                {PLAY_PROTECT_STEPS.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              If upgrading or installation fails
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              <strong className="font-medium text-[var(--text-primary)]">
                If installation fails, uninstall the previous Laterbox version first.
              </strong>{" "}
              You can back up your saved library beforehand under{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                Settings → Data &amp; Storage
              </strong>
              . Also ensure you downloaded a full APK (such as{" "}
              <code className="font-mono-meta text-xs text-[var(--text-primary)]">
                Laterbox-Universal.apk
              </code>
              ) cleanly without an interrupted browser download.
            </p>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-4 py-3 text-sm text-[var(--text-secondary)]">
              <strong className="font-medium text-[var(--text-primary)]">
                Official signing certificate (SHA-256):
              </strong>{" "}
              <code className="font-mono-meta break-all text-xs text-[var(--text-primary)]">
                {SIGNING_CERT_SHA256}
              </code>
            </div>
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-6 text-sm text-[var(--text-secondary)]">
            <span>
              Need help?{" "}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-[var(--accent-primary)] hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
            </span>
            <Link href="/#download" className="font-medium text-[var(--accent-primary)] hover:underline">
              Back to Downloads →
            </Link>
          </footer>
        </article>
      </main>

      <SiteFooter primaryDownloadUrl={primaryDownloadUrl} />
    </div>
  );
}
