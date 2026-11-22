import Link from "next/link";
import { SIGNING_CERT_SHA256, SUPPORT_EMAIL } from "@/lib/releases";

export function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="py-16 sm:py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
            Questions & Verification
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

        <div className="mt-10 divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)]">
          <details className="group p-5 sm:p-6" open>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>What is Laterbox?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Laterbox is a calm, local-first Android app for saving and organizing links—articles,
              YouTube videos, discussions, and reference pages—without browser tab clutter,
              user accounts, ads, or third-party trackers. It includes a distraction-free Article
              Reader, unified Collections, on-device media and YouTube transcript downloads, Movies
              &amp; TV discovery, optional smart reminders, and lightweight pseudonymous product
              analytics covered in our{" "}
              <Link
                href="/privacy"
                className="text-[var(--accent-primary)] underline underline-offset-4"
              >
                Privacy Policy
              </Link>
              .
            </p>
          </details>

          <details className="group p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>Which APK should I download?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <div className="mt-3 space-y-2 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              <p>
                Most users should choose the <strong className="font-medium text-[var(--text-primary)]">Universal APK</strong>, which
                includes both 64-bit and 32-bit native libraries and works on all supported Android 8.0+ devices.
              </p>
              <p>
                If you want a smaller download and know your device architecture, choose{" "}
                <strong className="font-medium text-[var(--text-primary)]">ARM64 (arm64-v8a)</strong> for modern 64-bit Android phones, or{" "}
                <strong className="font-medium text-[var(--text-primary)]">ARM32 (armeabi-v7a)</strong> for older 32-bit-only hardware.
              </p>
            </div>
          </details>

          <details className="group p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>How do I install Laterbox?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Download the Universal APK (or your device-specific build), tap the completed file in
              your browser or file manager, grant Android&apos;s{" "}
              <strong className="font-medium text-[var(--text-primary)]">Install unknown apps</strong>{" "}
              permission for that browser or file manager if prompted, and confirm installation.
              Once installed, open Laterbox from your app drawer.
            </p>
          </details>

          <details className="group p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>Why am I seeing a Google Play Protect warning?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              <p>
                Android and Google Play Protect commonly display extra verification prompts for
                applications distributed outside the Google Play Store. Note that this is separate
                from Android&apos;s <strong className="font-medium text-[var(--text-primary)]">Install unknown apps</strong>{" "}
                permission, which controls whether your browser or file manager is allowed to launch an APK installer.
              </p>
              <p>
                Before proceeding past any prompt, make sure you downloaded Laterbox only from this
                official website, confirm the release version matches the page you downloaded from,
                and optionally verify the published SHA-256 checksum on the release page.
              </p>
              <p>
                If Android shows a neutral warning with an explicit option such as{" "}
                <strong className="font-medium text-[var(--text-primary)]">More details</strong>{" "}
                followed by <strong className="font-medium text-[var(--text-primary)]">Install anyway</strong>,
                only consider proceeding after verifying the official download and understanding the
                prompt. We do not recommend disabling or pausing Play Protect globally.
              </p>
              <p>
                If Play Protect flags the application as harmful or blocks installation without an
                explicit override, stop installation and contact{" "}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-medium text-[var(--accent-primary)] underline-offset-2 hover:underline"
                >
                  {SUPPORT_EMAIL}
                </a>{" "}
                so the developer can investigate and appeal a potential false positive.
              </p>
            </div>
          </details>

          <details className="group p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>How do Laterbox updates work?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Laterbox checks for new stable releases from inside the app (and via Settings → About &amp; Privacy).
              When an update is available, the updater verifies the installed APK&apos;s architecture and SHA-256
              hash, downloads either a small differential patch or a full APK, verifies the signing certificate,
              and launches Android&apos;s package installer to update in place while preserving your data.
            </p>
          </details>

          <details className="group p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>Do I need to download delta patches manually?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              No. Laterbox uses its in-app updater to determine whether a compatible delta patch or
              a complete APK is appropriate. Users do not need to manually download delta patches
              from the website—delta patches are internal updater files and are not standalone APK
              installation files.
            </p>
          </details>

          <details className="group p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>Can I download an older version?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              No. Previous releases, their changelogs, build metadata, and SHA-256 verification
              hashes remain documented in the{" "}
              <Link href="/changelog" className="font-medium text-[var(--accent-primary)] hover:underline">
                Changelog
              </Link>
              , while direct APK downloads are only provided for the latest stable release to ensure
              compatibility, security fixes, and supported remote configuration behavior.
            </p>
          </details>

          <details className="group p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>What should I do if an update fails?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              First retry from Settings → About &amp; Privacy → Check for updates; if a delta patch
              fails verification, the updater falls back to the full APK automatically. If your
              device cannot reach the update check or an installer fails to start, download the
              latest Universal APK directly from this website and install it over your existing
              installation (your saved links, collections, and downloads stay intact).
            </p>
          </details>

          <details className="group p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>How can I verify that an APK is authentic?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <div className="mt-3 space-y-2 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              <p>
                Every release page publishes the exact SHA-256 file hash for each APK build alongside
                the release&apos;s <code className="font-mono-meta text-xs">checksums.sha256</code> file.
                You can compare the file hash using <code className="font-mono-meta text-xs">sha256sum</code>{" "}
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
          </details>

          <details className="group p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-[var(--text-primary)]">
              <span>Does Laterbox support offline playback?</span>
              <span className="font-mono-meta text-lg text-[var(--text-tertiary)] group-open:hidden">+</span>
              <span className="font-mono-meta hidden text-lg text-[var(--accent-primary)] group-open:inline">−</span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Yes, for content saved on your device. Videos, audio files, movies, episodes,
              subtitles, and exported YouTube transcripts stored in your{" "}
              <strong className="font-medium text-[var(--text-primary)]">Downloads Library</strong>{" "}
              play and open offline, and saved links, notes, collections, and previously cached
              articles remain accessible offline. Browsing online catalogues, streaming uncached
              videos, extracting new YouTube captions, and using the optional AI Assistant require
              an active internet connection.
            </p>
          </details>
        </div>
      </div>
    </section>
  );
}
