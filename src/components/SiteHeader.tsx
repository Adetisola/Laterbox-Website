"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "./ThemeToggle";

interface SiteHeaderProps {
  primaryDownloadUrl?: string | null;
}

const NAV_LINKS = [
  { href: "/#overview", label: "Overview", matchPrefix: null },
  { href: "/installing", label: "Install Guide", matchPrefix: "/installing" },
  { href: "/changelog", label: "Changelog", matchPrefix: "/changelog" },
  { href: "/#faq", label: "FAQ", matchPrefix: null },
];

export function SiteHeader({ primaryDownloadUrl }: SiteHeaderProps) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function updateScroll() {
      setScrolled(window.scrollY > 12);
    }
    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });
    return () => window.removeEventListener("scroll", updateScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setMenuOpen(false);
        return;
      }
      if (e.key === "Tab" && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    const desktopQuery = window.matchMedia("(min-width: 48rem)");
    const handleViewportChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setMenuOpen(false);
      }
    };
    if (desktopQuery.matches) {
      const closeTimer = window.setTimeout(() => setMenuOpen(false), 0);
      return () => {
        window.clearTimeout(closeTimer);
        document.body.style.overflow = previousOverflow;
      };
    }

    const triggerEl = triggerRef.current;
    document.addEventListener("keydown", handleKeyDown);
    desktopQuery.addEventListener("change", handleViewportChange);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      desktopQuery.removeEventListener("change", handleViewportChange);
      triggerEl?.focus();
    };
  }, [menuOpen]);

  return (
    <header className="fixed inset-x-0 top-0 z-40 px-4 pt-3 sm:px-6">
      <div
        className={`mx-auto flex h-14 max-w-5xl items-center justify-between rounded-[14px] border px-4 transition-all duration-300 sm:px-5 ${
          scrolled
            ? "border-[var(--border-subtle)] backdrop-blur-md"
            : "border-transparent bg-transparent"
        }`}
        style={
          scrolled
            ? {
                backgroundColor: "var(--header-bg)",
                boxShadow:
                  "inset 0 1px 0 var(--specular-top), 0 8px 24px -10px rgba(var(--ink-rgb), 0.14)",
              }
            : undefined
        }
      >
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-[6px] py-1 pr-2 transition-opacity hover:opacity-85"
        >
          <Image
            src="/laterbox-icon.svg"
            alt="Laterbox icon"
            width={30}
            height={30}
            className="h-7 w-7 rounded-lg"
            loading="eager"
          />
          <span className="font-editorial text-lg font-medium tracking-tight text-[var(--text-primary)] sm:text-xl">
            Laterbox
          </span>
        </Link>

        {/* Desktop navigation */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-0.5 md:flex lg:gap-1">
          {NAV_LINKS.map((item) => {
            const isActive =
              item.matchPrefix !== null &&
              (pathname === item.matchPrefix ||
                pathname.startsWith(`${item.matchPrefix}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`btn-paper-quiet whitespace-nowrap px-2.5 py-1.5 text-sm font-medium lg:px-3.5 ${
                  isActive
                    ? "bg-[var(--surface-secondary)] text-[var(--text-primary)]"
                    : ""
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-5 md:flex">
          <ThemeToggle />
          {primaryDownloadUrl ? (
            <a
              href={primaryDownloadUrl}
              className="btn-paper-primary inline-flex h-9 items-center gap-1.5 px-4 text-sm font-medium"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Download
            </a>
          ) : (
            <Link
              href="/#download"
              className="btn-paper-secondary inline-flex h-9 items-center px-4 text-sm font-medium"
            >
              Download
            </Link>
          )}
        </div>

        {/* Mobile menu trigger */}
        <div className="flex items-center gap-3 md:hidden">
          <ThemeToggle />
          <button
            ref={triggerRef}
            type="button"
            aria-label="Open navigation menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMenuOpen(true)}
            className="btn-paper-secondary inline-flex h-10 w-10 items-center justify-center text-[var(--text-primary)]"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile right-side drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs transition-opacity"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-nav-drawer"
            ref={panelRef}
            className="surface-elevated fixed inset-y-3 right-3 flex w-72 max-w-[85vw] flex-col rounded-[24px] p-5"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
              <span className="font-editorial text-lg font-medium text-[var(--text-primary)]">
                Laterbox
              </span>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMenuOpen(false)}
                className="btn-paper-secondary inline-flex h-10 w-10 items-center justify-center text-[var(--text-primary)]"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <nav aria-label="Mobile navigation links" className="mt-5 flex flex-1 flex-col gap-1.5">
              {NAV_LINKS.map((item) => {
                const isActive =
                  item.matchPrefix !== null &&
                  (pathname === item.matchPrefix ||
                    pathname.startsWith(`${item.matchPrefix}/`));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`btn-paper-quiet flex min-h-[44px] items-center px-3.5 py-2.5 text-base font-medium text-[var(--text-primary)] ${
                      isActive ? "bg-[var(--surface-secondary)]" : ""
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="border-t border-[var(--border-subtle)] pt-4">
              {primaryDownloadUrl ? (
                <a
                  href={primaryDownloadUrl}
                  onClick={() => setMenuOpen(false)}
                  className="btn-paper-primary flex h-11 w-full items-center justify-center gap-2 px-4 text-sm font-medium"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Download Universal APK
                </a>
              ) : (
                <Link
                  href="/#download"
                  onClick={() => setMenuOpen(false)}
                  className="btn-paper-secondary flex h-11 w-full items-center justify-center px-4 text-sm font-medium"
                >
                  View Download Options
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
