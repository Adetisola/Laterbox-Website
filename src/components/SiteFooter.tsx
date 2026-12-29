import Image from "next/image";
import Link from "next/link";
import { SUPPORT_EMAIL } from "@/lib/releases";

interface SiteFooterProps {
  primaryDownloadUrl?: string | null;
}

export function SiteFooter({ primaryDownloadUrl }: SiteFooterProps) {

  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface-primary)]">
      <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
        <div className="flex flex-col justify-between gap-10 sm:flex-row sm:items-start">
          <div className="max-w-sm">
            <Link href="/" className="inline-flex items-center gap-2.5 rounded-full py-1 pr-2">
              <Image
                src="/laterbox-icon.svg"
                alt="Laterbox icon"
                width={28}
                height={28}
                className="h-7 w-7 rounded-lg"
              />
              <span className="font-editorial text-lg font-medium text-[var(--text-primary)]">
                Laterbox
              </span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              Your calm, local-first Android library for streaming movies &amp; TV, saving links to
              a quiet inbox, and keeping media offline.
            </p>
          </div>

          <div className="flex flex-wrap gap-10 text-sm">
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Navigation
              </p>
              <ul className="mt-3 space-y-2 text-[var(--text-secondary)]">
                <li>
                  <Link href="/movies" className="transition-colors hover:text-[var(--text-primary)]">
                    Movies &amp; TV
                  </Link>
                </li>
                <li>
                  <Link href="/inbox" className="transition-colors hover:text-[var(--text-primary)]">
                    Inbox
                  </Link>
                </li>
                <li>
                  {primaryDownloadUrl ? (
                    <a href={primaryDownloadUrl} className="transition-colors hover:text-[var(--text-primary)]">
                      Download APK
                    </a>
                  ) : (
                    <Link href="/#download" className="transition-colors hover:text-[var(--text-primary)]">
                      Download APK
                    </Link>
                  )}
                </li>
                <li>
                  <Link href="/installing" className="transition-colors hover:text-[var(--text-primary)]">
                    Installing Laterbox
                  </Link>
                </li>
                <li>
                  <Link href="/changelog" className="transition-colors hover:text-[var(--text-primary)]">
                    Changelog
                  </Link>
                </li>
                <li>
                  <Link href="/#faq" className="transition-colors hover:text-[var(--text-primary)]">
                    FAQ
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="transition-colors hover:text-[var(--text-primary)]">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="transition-colors hover:text-[var(--text-primary)]">
                    Terms &amp; Conditions
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Support
              </p>
              <ul className="mt-3 space-y-2.5 text-[var(--text-secondary)]">
                <li>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="btn-paper-secondary inline-flex min-h-[34px] items-center gap-1.5 px-3 py-1 text-xs font-medium"
                  >
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                      <rect width="20" height="16" x="2" y="4" rx="2" />
                      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>Contact Support</span>
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-[var(--border-subtle)] pt-6 text-xs text-[var(--text-tertiary)] sm:flex-row sm:items-center">
          <p>© {new Date().getUTCFullYear()} Laterbox. All rights reserved.</p>
          <p>Official Android APK distribution</p>
        </div>
      </div>
    </footer>
  );
}
