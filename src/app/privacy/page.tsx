import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SUPPORT_EMAIL } from "@/lib/releases";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Laterbox handles your local-first library, built-in pseudonymous product and reliability analytics, third-party services, retention, and privacy controls.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="flex-1 pb-12 pt-24 sm:pb-16 sm:pt-28">
        <article className="mx-auto max-w-3xl px-4 sm:px-6 space-y-10">
          <header className="border-b border-[var(--border-subtle)] pb-8">
            <p className="text-sm font-medium text-[var(--accent-primary)]">
              Legal &amp; transparency
            </p>
            <h1 className="font-editorial mt-2 text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl">
              Laterbox Privacy Policy
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              Last updated: November 22, 2026
            </p>
            <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
              Laterbox is built as a local-first Android application without user accounts,
              advertising SDKs, or third-party ad trackers. This policy explains what stays on your
              device, what built-in pseudonymous product and reliability analytics Laterbox collects,
              how external services work, and how global administrative controls and local
              identifier rotation operate.
            </p>
          </header>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              1. Local-First Library Data
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Your saved links, notes, reading progress, collections, watchlists, downloaded media
              files, and local activity counters are stored locally on your Android device in an
              on-device database and storage directories. Laterbox does not create cloud user
              accounts or sync your saved personal library to Laterbox servers.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              If Android system backup is enabled on your device and in Laterbox{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                Settings → Data &amp; Storage
              </strong>
              , Android may include permitted app preferences or library records in your encrypted
              device backup according to your Android OS settings.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              2. Built-In Product &amp; Reliability Analytics
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Laterbox includes built-in, default-enabled operational, usage, and reliability
              analytics using{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                pseudonymous, app-generated identifiers
              </strong>{" "}
              (not completely anonymous, because a random installation identifier persists across
              sessions until rotated or cleared). Standard analytics helps understand installation
              adoption, active usage, version distribution, feature engagement, categorized errors,
              and latency so Laterbox can remain reliable.
            </p>

            <div className="surface-recessed rounded-2xl p-4 sm:p-5 space-y-2 text-sm text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">
                Data elements collected by built-in analytics:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Random app-generated installation identifier (<code>installId</code>) and
                  per-session identifier (<code>sessionId</code>).
                </li>
                <li>
                  Application version metadata (<code>versionCode</code>, <code>versionName</code>,
                  and capability revision).
                </li>
                <li>
                  Strict allowlisted event names, high-level screen identifiers (e.g., inbox,
                  movies, player), and allowlisted feature identifiers (e.g., assistant chat, media
                  download, YouTube transcripts).
                </li>
                <li>
                  Categorized non-personal error types (such as timeout, HTTP status code, or media
                  resolution failure) and timing measurements (such as startup or config fetch ms).
                </li>
                <li>
                  Event timestamps and whether an event was replayed from the offline queue.
                </li>
              </ul>
            </div>

            <div className="surface-recessed rounded-2xl p-4 sm:p-5 space-y-2 text-sm text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">What Laterbox never collects:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Saved link URLs, webpage titles, notes, or collection names.</li>
                <li>Search queries, downloaded file names, or local media metadata.</li>
                <li>Assistant chat prompts or responses inside analytics payloads.</li>
                <li>Phone numbers, email addresses, contacts, precise location, or ad IDs.</li>
              </ul>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              3. Retention &amp; Storage
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Analytics records include a 45-day expiration target (<code>expireAt</code>) and the
              Laterbox backend excludes expired records beyond 45 days when writing or reading
              analytics summaries. Automated database deletion depends on Firebase Firestore
              time-to-live (TTL) policy configuration being enabled on the analytics collections in
              the Firebase project; until TTL enforcement is enabled in Firebase, records older than
              45 days remain filtered by backend query logic rather than guaranteed deleted
              automatically at the storage layer.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              4. Backend Requests, Updates &amp; Third-Party Services
            </h2>
            <ul className="list-disc pl-5 space-y-2 text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Minimum Version Checks &amp; Remote Configuration:
                </strong>{" "}
                Requests from the app to Laterbox&apos;s API include app client headers (
                <code>X-Laterbox-Client</code>, <code>X-Laterbox-Version-Code</code>,{" "}
                <code>X-Laterbox-Version-Name</code>) and Firebase App Check integrity tokens to
                deliver remote configuration, check minimum supported app versions, and serve
                verified app updates.
              </li>
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Link Previews &amp; Media:
                </strong>{" "}
                When you save or open a webpage, play streams, extract transcripts, or download
                media, your device connects to the corresponding websites or media sources over your
                network.
              </li>
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Optional Laterbox AI Assistant:
                </strong>{" "}
                Only when you actively submit a prompt to Laterbox Assistant are your prompt and
                relevant bounded library context routed through Laterbox&apos;s backend to Google
                Gemini (and optional Google Search grounding when enabled).
              </li>
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Updates &amp; Website Downloads:
                </strong>{" "}
                APK downloads and delta patches are distributed through GitHub Releases for{" "}
                <code>Adetisola/Laterbox</code> and verified via cryptographic digests.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              5. Your Privacy Controls &amp; Global Governance
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Built-in product and reliability analytics are active by default for all app
              installations, and Laterbox does not provide an individual per-device analytics toggle.
              Collection can only be paused globally across installations by an authorised
              administrator via the Laterbox Control Centre during operational incidents or
              maintenance. You can inspect this policy and rotate your pseudonymous installation
              identifier at any time inside the app under{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                Settings → About Laterbox → Privacy &amp; Data Rights
              </strong>
              , which generates a fresh random UUID locally and clears pending queued events on your
              device.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              For privacy questions or requests regarding data processed by Laterbox, please reach
              out via support. Also review our{" "}
              <Link href="/terms" className="text-[var(--accent-primary)] underline underline-offset-4">
                Terms &amp; Conditions
              </Link>
              .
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
