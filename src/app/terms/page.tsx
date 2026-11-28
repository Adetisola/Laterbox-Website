import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SUPPORT_EMAIL } from "@/lib/releases";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "Terms of use for the Laterbox Android application, online API services, minimum supported version policies, and third-party media.",
};

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="flex-1 pb-12 pt-24 sm:pb-16 sm:pt-28">
        <article className="mx-auto max-w-3xl px-4 sm:px-6 space-y-10">
          <header className="border-b border-[var(--border-subtle)] pb-8">
            <p className="text-sm font-medium text-[var(--accent-primary)]">
              Legal &amp; usage
            </p>
            <h1 className="font-editorial mt-2 text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl">
              Terms &amp; Conditions
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              Last updated: November 22, 2026
            </p>
            <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
              By downloading or using Laterbox (the Android application and its associated web and
              API services), you agree to these terms. If you do not agree, do not use the online
              services or application.
            </p>
          </header>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              1. Scope of Service &amp; Acceptable Use
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Laterbox provides a Movies &amp; TV streaming catalog, a local-first personal inbox,
              an offline media downloads library, and optional discovery and assistant tools. You
              are solely responsible for the URLs you save, the content you download, and complying
              with copyright laws and applicable third-party website terms in your jurisdiction.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              You must not attempt to bypass Firebase App Check verification, abuse backend rate
              limits, probe or disrupt Laterbox&apos;s APIs, or use automated tools to scrape
              Laterbox infrastructure.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              2. Supported Versions &amp; Minimum Version Enforcement
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              To maintain security, API compatibility, and reliable service behavior, Laterbox may
              enforce a minimum supported Android app version for backend APIs and online features.
              If your installed build is older than the active minimum supported version, online
              requests may return an upgrade-required response and the application will prompt you
              to update before continuing with online features. Your locally saved library remains
              stored on your device.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              3. Optional Analytics &amp; Service Availability
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Laterbox operates built-in, pseudonymous product and reliability analytics as
              described in our{" "}
              <Link
                href="/privacy"
                className="text-[var(--accent-primary)] underline underline-offset-4"
              >
                Privacy Policy
              </Link>
              . Online services—including streaming catalogues, remote configuration, update checks,
              and Laterbox Assistant—may occasionally be paused during scheduled maintenance or
              modified without prior notice.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              4. Third-Party Content &amp; AI Output
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              External websites, video providers, public archives, metadata sources, and Google
              Gemini AI outputs are outside Laterbox&apos;s direct control. AI-generated responses
              may contain inaccuracies and should be independently verified. Laterbox does not
              endorse and is not responsible for third-party content or availability.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              5. Disclaimer &amp; Contact
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Laterbox is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without
              warranties of any kind to the fullest extent permitted by applicable law. Always export
              periodic backups of important local library records. Questions may be directed to our
              support team below.
            </p>
            <div className="pt-1">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="btn-paper-secondary inline-flex min-h-[40px] items-center gap-2 px-4 py-2 text-sm font-medium"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Contact Support</span>
              </a>
            </div>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
