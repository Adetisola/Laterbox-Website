"use client";

import Link from "next/link";
import { useState } from "react";
import { SIGNING_CERT_SHA256, SUPPORT_EMAIL } from "@/lib/release-constants";

interface FaqItem {
  id: string;
  question: string;
  answer: React.ReactNode;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "what-is-laterbox",
    question: "What is Laterbox?",
    answer: (
      <p>
        Laterbox is a calm, local-first Android app built around three pillars: discovering and
        streaming Movies &amp; TV, saving links and articles into a personal Inbox, and keeping
        videos, audio, subtitles, and YouTube transcripts in an offline Downloads library—all
        without user accounts, ads, or third-party trackers. It also includes optional smart
        reminders and lightweight pseudonymous product analytics covered in our{" "}
        <Link
          href="/privacy"
          className="text-[var(--accent-primary)] underline underline-offset-4"
        >
          Privacy Policy
        </Link>
        .
      </p>
    ),
  },
  {
    id: "which-apk",
    question: "Which APK should I download?",
    answer: (
      <div className="space-y-2">
        <p>
          Most users should choose the{" "}
          <strong className="font-medium text-[var(--text-primary)]">Universal APK</strong>, which
          includes both 64-bit and 32-bit native libraries and works on all supported Android 8.0+
          devices.
        </p>
        <p>
          If you want a smaller download and know your device architecture, choose{" "}
          <strong className="font-medium text-[var(--text-primary)]">ARM64 (arm64-v8a)</strong>{" "}
          for modern 64-bit Android phones, or{" "}
          <strong className="font-medium text-[var(--text-primary)]">ARM32 (armeabi-v7a)</strong>{" "}
          for older 32-bit-only hardware.
        </p>
      </div>
    ),
  },
  {
    id: "how-to-install",
    question: "How do I install Laterbox?",
    answer: (
      <p>
        Download the Universal APK (or your device-specific build), tap the completed file in your
        browser or file manager, grant Android&apos;s{" "}
        <strong className="font-medium text-[var(--text-primary)]">Install unknown apps</strong>{" "}
        permission for that browser or file manager if prompted, and confirm installation. Once
        installed, open Laterbox from your app drawer.
      </p>
    ),
  },
  {
    id: "play-protect",
    question: "Why am I seeing a Google Play Protect warning?",
    answer: (
      <div className="space-y-2.5">
        <p>
          Android and Google Play Protect commonly display extra verification prompts for
          applications distributed outside the Google Play Store. Note that this is separate from
          Android&apos;s{" "}
          <strong className="font-medium text-[var(--text-primary)]">Install unknown apps</strong>{" "}
          permission, which controls whether your browser or file manager is allowed to launch an
          APK installer.
        </p>
        <p>
          Before proceeding past any prompt, make sure you downloaded Laterbox only from this
          official website, confirm the release version matches the page you downloaded from, and
          optionally verify the published SHA-256 checksum on the release page.
        </p>
        <p>
          If Android shows a neutral warning with an explicit option such as{" "}
          <strong className="font-medium text-[var(--text-primary)]">More details</strong> followed
          by <strong className="font-medium text-[var(--text-primary)]">Install anyway</strong>,
          only consider proceeding after verifying the official download and understanding the
          prompt. We do not recommend disabling or pausing Play Protect globally.
        </p>
        <p>
          If Play Protect flags the application as harmful or blocks installation without an explicit
          override, stop installation and contact support so the developer can investigate and
          appeal a potential false positive.
        </p>
        <div className="pt-1">
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="btn-paper-secondary inline-flex min-h-[36px] items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <rect width="20" height="16" x="2" y="4" rx="2" />
              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Contact Support</span>
          </a>
        </div>
      </div>
    ),
  },
  {
    id: "updates",
    question: "How do Laterbox updates work?",
    answer: (
      <p>
        Laterbox checks for new stable releases from inside the app (and via Settings → About &amp;
        Privacy). When an update is available, the updater verifies the installed APK&apos;s
        architecture and SHA-256 hash, downloads either a small differential patch or a full APK,
        verifies the signing certificate, and launches Android&apos;s package installer to update in
        place while preserving your data.
      </p>
    ),
  },
  {
    id: "delta-patches",
    question: "Do I need to download delta patches manually?",
    answer: (
      <p>
        No. Laterbox uses its in-app updater to determine whether a compatible delta patch or a
        complete APK is appropriate. Users do not need to manually download delta patches from the
        website—delta patches are internal updater files and are not standalone APK installation
        files.
      </p>
    ),
  },
  {
    id: "older-versions",
    question: "Can I download an older version?",
    answer: (
      <p>
        No. Previous releases, their changelogs, build metadata, and SHA-256 verification hashes
        remain documented in the{" "}
        <Link href="/changelog" className="font-medium text-[var(--accent-primary)] hover:underline">
          Changelog
        </Link>
        , while direct APK downloads are only provided for the latest stable release to ensure
        compatibility, security fixes, and supported remote configuration behavior.
      </p>
    ),
  },
  {
    id: "update-fails",
    question: "What should I do if an update fails?",
    answer: (
      <p>
        First retry from Settings → About &amp; Privacy → Check for updates; if a delta patch fails
        verification, the updater falls back to the full APK automatically. If your device cannot
        reach the update check or an installer fails to start, download the latest Universal APK
        directly from this website and install it over your existing installation (your saved
        inbox items, watchlists, and downloads stay intact).
      </p>
    ),
  },
  {
    id: "verify-authenticity",
    question: "How can I verify that an APK is authentic?",
    answer: (
      <div className="space-y-2">
        <p>
          Every release page publishes the exact SHA-256 file hash for each APK build alongside the
          release&apos;s <code className="font-mono-meta text-xs">checksums.sha256</code> file. You
          can compare the file hash using <code className="font-mono-meta text-xs">sha256sum</code>{" "}
          or any checksum utility.
        </p>
        <p>
          In addition, every official Laterbox APK from v1.0.0 onward is signed with the same
          release signing certificate (SHA-256 fingerprint:{" "}
          <code className="font-mono-meta break-all text-xs text-[var(--text-primary)]">
            {SIGNING_CERT_SHA256}
          </code>
          ). Android automatically blocks installing an update signed with a mismatched key.
        </p>
      </div>
    ),
  },
  {
    id: "personalization-controls",
    question: "How do Cloud Personalization and Assistant preferences differ?",
    answer: (
      <p>
        Cloud Personalization (powered by Experience Intelligence 3.0) is a permanent core feature
        that improves Movies &amp; TV discovery and works with local fallbacks when offline. You can
        permanently delete previously collected cloud personalization data anytime under{" "}
        <strong className="font-medium text-[var(--text-primary)]">
          Settings → Reminders &amp; AI → Delete Cloud Personalization Data
        </strong>{" "}
        (without disabling future personalization). Separately,{" "}
        <strong className="font-medium text-[var(--text-primary)]">
          Share my preferences with Laterbox Assistant
        </strong>{" "}
        is enabled by default and can be turned off anytime—turning it off stops Laterbox Assistant
        from receiving your taste profile while keeping normal recommendations working.
      </p>
    ),
  },
  {
    id: "offline-playback",
    question: "Does Laterbox support offline playback?",
    answer: (
      <p>
        Yes, for content saved on your device. Videos, audio files, movies, episodes, subtitles,
        and exported YouTube transcripts stored in your{" "}
        <strong className="font-medium text-[var(--text-primary)]">Downloads Library</strong> play
        and open offline, and your saved inbox items, notes, and cached reading queue remain
        accessible offline. Browsing the Movies &amp; TV catalog, streaming uncached titles,
        extracting new YouTube captions, and using the optional AI Assistant require an active
        internet connection.
      </p>
    ),
  },
];

export function FaqSection() {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    "what-is-laterbox": true,
  });

  function toggleItem(id: string) {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <section id="faq" aria-labelledby="faq-heading" className="py-16 sm:py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-[var(--accent-primary)]">
            Questions &amp; verification
          </p>
          <h2
            id="faq-heading"
            className="font-editorial mt-2 text-3xl font-medium tracking-tight text-[var(--text-primary)] sm:text-4xl"
          >
            Frequently Asked Questions
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--text-secondary)]">
            Practical answers about APK variants, Android installation prompts, Play Protect,
            in-app updates, and verifying authenticity.
          </p>
        </div>

        <div className="surface-folio mt-10 divide-y divide-[var(--border-subtle)] rounded-[24px]">
          {FAQ_ITEMS.map((item) => {
            const isOpen = Boolean(openIds[item.id]);
            const panelId = `faq-panel-${item.id}`;
            return (
              <div
                key={item.id}
                data-open={isOpen ? "true" : "false"}
                className="faq-item p-5 sm:p-6"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleItem(item.id)}
                  className="flex min-h-[36px] w-full cursor-pointer items-center justify-between gap-4 text-left text-base font-medium text-[var(--text-primary)]"
                >
                  <span>{item.question}</span>
                  <span
                    aria-hidden="true"
                    className="faq-plus font-mono-meta shrink-0 text-xl leading-none text-[var(--text-tertiary)]"
                  >
                    +
                  </span>
                </button>
                <div
                  id={panelId}
                  className="faq-body-wrap"
                  inert={!isOpen}
                  aria-hidden={!isOpen}
                >
                  <div className="faq-body-inner">
                    <div className="pt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                      {item.answer}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
