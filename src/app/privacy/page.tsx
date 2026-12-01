import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SUPPORT_EMAIL } from "@/lib/releases";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Laterbox handles local-first data, optional user accounts and cloud sync, hybrid Experience Intelligence 2.0, Google Gemini Model Gateway processing, retention, and deletion rights.",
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
              Last updated: December 1, 2026
            </p>
            <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
              Laterbox is a local-first Android application with optional user accounts, hybrid
              Experience Intelligence, and zero advertising SDKs or third-party ad trackers. By
              using Laterbox, you confirm that you are at least 18 years of age. This policy
              explains what remains locally on your device, what is synchronized when you use an
              optional account or cloud intelligence features, how our backend Model Gateway works
              with Google AI models, and how you can delete your cloud or local data.
            </p>
          </header>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              1. Local-First Storage &amp; Optional User Accounts
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              By default, Laterbox operates without sign-in: your saved links, notes, collections,
              watchlists, playback history, downloads, and interaction preferences reside in your
              device&apos;s local Room database and storage directories. Downloaded video/audio
              files always stay on your device.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              You may optionally create or sign in to a Laterbox Account (via Firebase
              Authentication) under{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                Settings → Account &amp; Cloud Sync
              </strong>
              . When signed in, your library metadata, collections, watchlist, viewing progress,
              title likes/dislikes, safe preferences, and Experience Intelligence profile are
              synchronized to Google Cloud Firestore under an isolated per-account identifier so
              they stay consistent across your devices. Signing out isolates and clears
              account-scoped local database records on that device.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              If Android system backup is enabled on your device and in{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                Settings → Data &amp; Storage
              </strong>
              , Android may include permitted app preferences or local records in your encrypted
              device backup.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              2. Hybrid Experience Intelligence 2.0 &amp; AI Processing
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Personalization and discovery are built directly into Laterbox as Experience
              Intelligence 2.0. To deliver relevant recommendations, media understanding, smart
              notification copy, voice transcription, and Assistant responses seamlessly online and
              offline:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Interaction Signals &amp; Understanding Profiles:
                </strong>{" "}
                Laterbox logs bounded behavioral signals (such as title likes/dislikes, watch
                completion, rewatches, watchlist updates, viewing reminders, saves, and
                privacy-sanitized topic cues) locally and synchronizes queued signal batches with
                Laterbox&apos;s Experience Intelligence backend stored in Cloud Firestore. Raw
                plaintext search queries, private personal notes, and collection names are excluded
                from discovery signals.
              </li>
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Backend Model Gateway (Google Gemini &amp; Decision Models):
                </strong>{" "}
                All cloud AI operations—including Assistant chat, smart reminder digests, audio
                voice transcription, catalog metadata enrichment, taste synthesis, and recommendation
                scoring—route exclusively through Laterbox&apos;s authenticated backend Model Gateway
                using Google Gemini and Decision models. No Google AI API keys are embedded inside
                the Android application.
              </li>
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Opt-In Assistant Taste Context:
                </strong>{" "}
                Sharing your synthesized taste summary with Laterbox Assistant under{" "}
                <strong className="font-medium text-[var(--text-primary)]">
                  Settings → Reminders &amp; AI → Share Taste Context with Assistant
                </strong>{" "}
                is disabled by default. Only when enabled does Laterbox include bounded,
                non-sensitive interest, tonal, and like/dislike cues in Assistant requests; your
                raw library and collection inventory remain isolated unless you specifically query
                them in chat.
              </li>
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Age Eligibility (18+):
                </strong>{" "}
                Laterbox and its cloud intelligence, AI Assistant, and cross-device sync features
                are intended solely for individuals aged 18 or older.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              3. Built-In Product &amp; Reliability Analytics
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Separate from Experience Intelligence and account sync, Laterbox collects operational
              and reliability analytics using{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                pseudonymous, app-generated identifiers
              </strong>{" "}
              (<code>installId</code> and <code>sessionId</code>) along with version metadata,
              allowlisted feature counters, categorized error codes, and latency metrics so app
              health can be monitored.
            </p>
            <div className="surface-recessed rounded-2xl p-4 sm:p-5 space-y-2 text-sm text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">
                Operational analytics never contain:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Saved URLs, webpage titles, personal notes, or collection names.</li>
                <li>Assistant chat transcripts, voice audio, or Movie/TV taste profiles.</li>
                <li>Account email addresses, phone numbers, contacts, location, or ad IDs.</li>
              </ul>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              4. External Requests &amp; Distribution
            </h2>
            <ul className="list-disc pl-5 space-y-2 text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  App Verification &amp; Remote Configuration:
                </strong>{" "}
                API requests carry client version headers, Firebase App Check integrity tokens, and
                (where applicable) an anonymous session or signed-in account token to enforce
                security, minimum supported versions, and gateway limits.
              </li>
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Webpages, Media &amp; Transcripts:
                </strong>{" "}
                Fetching metadata, playing media streams, or extracting captions connects to the
                underlying content sources over your network.
              </li>
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Playback Segment Timestamps (IntroDB &amp; SkipDB):
                </strong>{" "}
                Playback segment data is provided by IntroDB (<code>introdb.app</code>) and SkipDB
                (<code>skipdb.tv</code>), helping power Laterbox&apos;s intelligent intro, recap
                and credits skipping via read-only timestamp lookups (no personal watch history is
                sent to segment providers). Segment data from IntroDB and SkipDB is made available
                under the Open Database License (ODbL 1.0; SkipDB also includes Service Provider
                Reciprocity for derivative databases).
              </li>
              <li>
                <strong className="font-medium text-[var(--text-primary)]">
                  Updates &amp; Website Downloads:
                </strong>{" "}
                Android APKs and differential patches are published on GitHub Releases for{" "}
                <code>Adetisola/Laterbox</code> with SHA-256 checksums.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="font-editorial text-2xl font-medium text-[var(--text-primary)]">
              5. Retention, Deletion &amp; Privacy Controls
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Synced user understanding profiles, signal ledgers, and cross-device snapshots are
              retained in Cloud Firestore while active or until deleted by you. You can permanently
              erase your synced cloud intelligence profile, signal ledger, and account sync data at
              any time via{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                Settings → Account &amp; Cloud Sync → Delete Cloud Sync &amp; Intelligence Data
              </strong>
              . Local database signals are bounded to 30 days / 500 records on-device and can be
              wiped cleanly by signing out or clearing Android app data.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Operational analytics records carry a 45-day expiration target (<code>expireAt</code>)
              filtered by backend queries and managed via Firestore TTL policies. You can rotate
              your local analytics identifier anytime under{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                Settings → Data &amp; Storage
              </strong>{" "}
              or{" "}
              <strong className="font-medium text-[var(--text-primary)]">
                Settings → About Laterbox
              </strong>
              .
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              For privacy or data deletion inquiries, reach out via our support button below. Please
              also review our{" "}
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
