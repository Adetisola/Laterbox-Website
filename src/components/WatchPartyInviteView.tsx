import Link from "next/link";
import { CopyHashButton } from "@/components/CopyHashButton";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { WatchPartyLocalTime } from "@/components/WatchPartyLocalTime";
import type { LaterboxRelease } from "@/lib/releases";
import {
  buildWatchPartyAndroidIntentUrl,
  buildWatchPartyCanonicalUrl,
  buildWatchPartyDebugDeepLink,
  buildWatchPartyEpisodeLabel,
  buildWatchPartyPosterProxyUrl,
  getWatchPartyStateLabel,
  type WatchPartyPreview,
  type WatchPartyPreviewFetchResult,
  type WatchPartyState,
} from "@/lib/watch-party";

interface WatchPartyInviteViewProps {
  preview: WatchPartyPreview | null;
  fetchStatus?: WatchPartyPreviewFetchResult["status"];
  token: string | null;
  siteBaseUrl: string;
  latestRelease: LaterboxRelease | null;
  serverTimeMs?: number | null;
}

const STATE_BADGE_CLASSES: Record<WatchPartyState, string> = {
  LIVE: "bg-[var(--accent-container)] text-[var(--accent-primary)]",
  SCHEDULED: "surface-recessed text-[var(--text-primary)]",
  COMPLETED: "surface-recessed text-[var(--text-secondary)]",
  CANCELLED: "surface-recessed text-[var(--text-secondary)]",
  EXPIRED: "surface-recessed text-[var(--text-secondary)]",
};

const STATE_GUIDANCE: Record<WatchPartyState, string> = {
  SCHEDULED:
    "Open this invite in Laterbox on Android to confirm your spot before the screening begins.",
  LIVE:
    "This watch party is underway. Open it in Laterbox on Android to join synchronized playback.",
  COMPLETED:
    "This watch party has ended. You can still open Laterbox to browse the title or start a new screening.",
  CANCELLED:
    "The host cancelled this watch party. Open Laterbox to discover another title or schedule a new party.",
  EXPIRED:
    "This invite link is no longer active. Ask the host for a fresh Watch Party link.",
};

export function WatchPartyInviteView({
  preview,
  fetchStatus,
  token,
  siteBaseUrl,
  latestRelease,
  serverTimeMs,
}: WatchPartyInviteViewProps) {
  const primaryDownloadUrl = latestRelease?.primaryApk?.downloadUrl ?? null;
  const downloadHref = primaryDownloadUrl ?? "/#download";
  const versionLabel = latestRelease ? `v${latestRelease.version}` : "Android App";
  const installGuideHref = token
    ? `/installing?party=${encodeURIComponent(token)}`
    : "/installing";

  if (!preview || !token) {
    const status = fetchStatus ?? "not_found";
    const isTransientError = status === "error" && Boolean(token);
    const isExpired = status === "expired";
    const androidIntentUrl = token
      ? buildWatchPartyAndroidIntentUrl(token, siteBaseUrl)
      : null;
    const debugDeepLink = token ? buildWatchPartyDebugDeepLink(token) : null;

    return (
      <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
        <SiteHeader primaryDownloadUrl={primaryDownloadUrl} />

        <main className="hero-ambient-wash mx-auto flex w-full max-w-3xl flex-1 items-center px-4 pb-12 pt-24 sm:px-6 sm:pb-16 sm:pt-28">
          <div className="surface-folio w-full rounded-[24px] p-6 sm:p-8">
            <span className="surface-recessed inline-flex items-center rounded-full px-3 py-0.5 font-mono-meta text-xs font-medium text-[var(--text-secondary)]">
              {isTransientError ? "Preview unavailable" : isExpired ? "Expired" : "Unavailable"}
            </span>

            <h1 className="font-editorial mt-3 text-2xl font-medium tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {isTransientError
                ? "We couldn't load this party preview right now."
                : isExpired
                ? "This Watch Party invite has expired."
                : "This Watch Party invite isn't available."}
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
              {isTransientError
                ? "You can still open this invite directly in Laterbox on Android to check its status and join."
                : isExpired
                ? "Ask the host for a fresh invite link, or download Laterbox on Android to start your own screening."
                : "The link may have expired, been cancelled, or contain a typo. Ask the host for a fresh invite link, or download Laterbox on Android to start your own screening."}
            </p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              {isTransientError && androidIntentUrl ? (
                <a
                  href={androidIntentUrl}
                  className="btn-paper-primary inline-flex min-h-[44px] items-center justify-center px-6 py-2.5 text-sm font-medium"
                >
                  Open in Laterbox
                </a>
              ) : null}

              <a
                href={downloadHref}
                className={`${isTransientError ? "btn-paper-secondary" : "btn-paper-primary"} inline-flex min-h-[44px] items-center justify-center px-6 py-2.5 text-sm font-medium`}
              >
                Download Laterbox ({versionLabel})
              </a>

              <Link
                href="/"
                className="btn-paper-secondary inline-flex min-h-[44px] items-center justify-center px-5 py-2.5 text-sm font-medium"
              >
                Go to Laterbox
              </Link>
            </div>

            {isTransientError &&
            debugDeepLink &&
            (process.env.NODE_ENV !== "production" ||
              process.env.NEXT_PUBLIC_SHOW_DEBUG_LINKS === "true") ? (
              <div className="mt-4">
                <a
                  href={debugDeepLink}
                  className="font-mono-meta text-xs text-[var(--text-tertiary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--text-secondary)]"
                >
                  Open in Laterbox Debug
                </a>
              </div>
            ) : null}
          </div>
        </main>

        <SiteFooter primaryDownloadUrl={primaryDownloadUrl} />
      </div>
    );
  }

  const canonicalUrl = buildWatchPartyCanonicalUrl(token, siteBaseUrl);
  const androidIntentUrl = buildWatchPartyAndroidIntentUrl(token, siteBaseUrl);
  const debugDeepLink = buildWatchPartyDebugDeepLink(token);
  const stateLabel = getWatchPartyStateLabel(preview.state);
  const episodeLabel = buildWatchPartyEpisodeLabel(preview);
  const canJoin = preview.state === "SCHEDULED" || preview.state === "LIVE";
  const contentKindLabel = preview.content_type === "episode" ? "Series" : "Movie";
  const showParticipantCount =
    preview.state === "LIVE" && preview.active_participant_count > 0;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <SiteHeader primaryDownloadUrl={primaryDownloadUrl} />

      <main className="hero-ambient-wash mx-auto flex w-full max-w-4xl flex-1 items-center px-4 pb-12 pt-24 sm:px-6 sm:pb-16 sm:pt-28">
        <div className="surface-folio w-full overflow-hidden rounded-[24px] p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            {preview.poster_url ? (
              <div className="surface-recessed shrink-0 overflow-hidden rounded-2xl sm:w-44">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={buildWatchPartyPosterProxyUrl(siteBaseUrl, token, {
                    posterUrl: preview.poster_url,
                  })}
                  alt={`${preview.content_title} poster`}
                  className="aspect-[2/3] w-36 object-cover sm:w-44"
                />
              </div>
            ) : (
              <div className="surface-recessed flex aspect-[2/3] w-36 shrink-0 flex-col items-center justify-center rounded-2xl p-4 text-center sm:w-44">
                <span className="font-mono-meta text-xs uppercase tracking-wider text-[var(--accent-primary)]">
                  Laterbox
                </span>
                <span className="mt-2 text-xs text-[var(--text-secondary)]">
                  Watch Party
                </span>
              </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-mono-meta text-xs font-medium ${STATE_BADGE_CLASSES[preview.state]}`}
                >
                  {preview.state === "LIVE" ? (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                  ) : null}
                  {stateLabel}
                </span>

                <span className="surface-recessed inline-flex items-center rounded-full px-3 py-0.5 font-mono-meta text-xs text-[var(--text-secondary)]">
                  {contentKindLabel}
                </span>

                {showParticipantCount ? (
                  <span className="font-mono-meta text-xs text-[var(--text-secondary)]">
                    {preview.active_participant_count} watching
                  </span>
                ) : null}
              </div>

              <h1 className="font-editorial mt-3 text-2xl font-medium tracking-tight text-[var(--text-primary)] sm:text-3xl">
                {preview.party_name}
              </h1>

              <p className="mt-1.5 text-base text-[var(--text-primary)]">
                {preview.content_title}
                {episodeLabel ? (
                  <span className="ml-2 font-mono-meta text-xs text-[var(--text-secondary)]">
                    {episodeLabel}
                  </span>
                ) : null}
              </p>

              {preview.episode_title ? (
                <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                  {preview.episode_title}
                </p>
              ) : null}

              {preview.scheduled_start_at_ms !== null ? (
                <div className="mt-3">
                  <WatchPartyLocalTime
                    scheduledStartAtMs={preview.scheduled_start_at_ms}
                    serverTimeMs={serverTimeMs ?? preview.server_time_ms}
                    state={preview.state}
                  />
                </div>
              ) : null}

              <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                {STATE_GUIDANCE[preview.state]}
              </p>

              {preview.requires_passcode ? (
                <p className="mt-2 font-mono-meta text-xs text-[var(--text-tertiary)]">
                  Passcode required in app
                </p>
              ) : null}

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <a
                  href={androidIntentUrl}
                  className="btn-paper-primary inline-flex min-h-[44px] items-center justify-center px-6 py-2.5 text-sm font-medium"
                >
                  Open in Laterbox
                </a>

                <a
                  href={downloadHref}
                  className="btn-paper-secondary inline-flex min-h-[44px] items-center justify-center px-5 py-2.5 text-sm font-medium"
                >
                  Download Laterbox ({versionLabel})
                </a>

                <Link
                  href={installGuideHref}
                  className="btn-paper-quiet inline-flex min-h-[44px] items-center justify-center px-4 py-2 text-sm font-medium"
                >
                  Install guide
                </Link>
              </div>

              {process.env.NODE_ENV !== "production" ||
              process.env.NEXT_PUBLIC_SHOW_DEBUG_LINKS === "true" ? (
                <div className="mt-4">
                  <a
                    href={debugDeepLink}
                    className="font-mono-meta text-xs text-[var(--text-tertiary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--text-secondary)]"
                  >
                    Open in Laterbox Debug
                  </a>
                </div>
              ) : null}

              {canJoin ? (
                <div className="surface-recessed mt-6 flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-primary)]">
                      Installing for the first time?
                    </p>
                    <p className="mt-0.5 truncate font-mono-meta text-xs text-[var(--text-secondary)]">
                      {canonicalUrl}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                      Copy this link and paste it into Watch Party Hub after installing.
                    </p>
                  </div>
                  <CopyHashButton value={canonicalUrl} label="Copy invite link" />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </main>

      <SiteFooter primaryDownloadUrl={primaryDownloadUrl} />
    </div>
  );
}
