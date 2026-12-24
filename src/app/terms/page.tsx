import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SUPPORT_EMAIL } from "@/lib/releases";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "Terms of use, 18+ eligibility requirement, optional accounts and sync, AI gateway usage, minimum supported version policies, and third-party media terms for Laterbox.",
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
              Last updated: December 24, 2026
            </p>
            <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
              By downloading, accessing, or using Laterbox (the Android application, optional user
              accounts, Experience Intelligence services, and associated web and API infrastructure),
              you agree to these terms. If you do not agree or do not meet the eligibility
              requirements below, do not use the application or its online services.
            </p>
          </header>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              1. Age Eligibility (18+ Only) &amp; Acceptable Use
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              <strong className="font-medium text-[var(--text-primary)]">
                By using Laterbox, you represent and warrant that you are at least 18 years of age
              </strong>{" "}
              and legally capable of entering into these terms. Individuals under 18 are not
              permitted to use Laterbox, create an account, or submit personal or behavioral data to
              our services.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Laterbox provides a Movies &amp; TV streaming catalog, a local-first personal inbox,
              an offline media downloads library, optional cross-device account synchronization,
              hybrid discovery personalization, and AI assistant tools. You are solely responsible
              for the URLs you save, the content you download, and complying with copyright laws and
              applicable third-party website terms in your jurisdiction.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              You must not attempt to bypass Firebase App Check or account authentication, share
              automated scraping traffic, exceed rate limits, or probe, reverse-engineer, or disrupt
              Laterbox&apos;s APIs and Model Gateway.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              2. Optional User Accounts, Cloud Sync &amp; Data Isolation
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Core local features work without an account. If you choose to sign in with a Laterbox
              Account, you are responsible for safeguarding your login credentials. Cross-device
              synchronization mirrors your library records, watchlists, viewing progress, feedback,
              and Experience Intelligence profile through our authenticated APIs. Signing out clears
              account-scoped records from your device, and you can permanently delete synced cloud
              intelligence and synchronization data from Settings.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              3. Supported Versions, Analytics &amp; Service Availability
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              To maintain security, API compatibility, and reliable service behavior, Laterbox may
              enforce a minimum supported Android app version for backend APIs and online features.
              If your installed build is older than the active minimum supported version, online
              requests may return an upgrade-required response while locally stored library data
              remains accessible on-device.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Laterbox operates built-in pseudonymous operational analytics and always-on Cloud
              Personalization powered by Experience Intelligence 3.0 as described in our{" "}
              <Link
                href="/privacy"
                className="text-[var(--accent-primary)] underline underline-offset-4"
              >
                Privacy Policy
              </Link>
              . Prior explicit Cloud Personalization opt-out preferences from earlier versions are
              retired on upgrade as Cloud Personalization is now a permanent core feature; you may
              still independently disable sharing your preferences with Laterbox Assistant and
              delete synced cloud personalization data anytime in Settings. Cloud AI services,
              streaming catalogues, synchronization, and remote configuration may occasionally be
              rate-limited, paused during maintenance, or modified without prior notice.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              4. Third-Party Content, Experience Intelligence &amp; AI Outputs
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              External websites, video providers, public archives, metadata sources, and Google
              Gemini / Decision model outputs routed through Laterbox&apos;s Model Gateway are
              inherently probabilistic or controlled by third parties. Recommendations, automated
              summaries, voice transcripts, and AI-generated replies may contain inaccuracies and
              should be independently verified. Laterbox does not endorse and is not responsible for
              third-party content or availability.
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
