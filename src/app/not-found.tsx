import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--surface-primary)]">
      <main className="flex flex-1 items-center justify-center px-4 py-20">
        <div className="max-w-md text-center">
          <p className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
            404 · Not Found
          </p>
          <h1 className="font-editorial mt-3 text-3xl font-medium text-[var(--text-primary)]">
            Control Centre route not found.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
            The requested admin path does not exist on Laterbox Control Centre. Return to the
            workspace or visit the public Laterbox site for releases and downloads.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="inline-flex h-10 items-center rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
            >
              Return to Control Centre
            </Link>
            <a
              href="https://laterbox.xyz"
              className="inline-flex h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-4 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            >
              Public Laterbox Site
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
