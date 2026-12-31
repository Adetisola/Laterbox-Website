import { cache } from "react";
import type { Metadata } from "next";
import { WatchPartyInviteView } from "@/components/WatchPartyInviteView";
import { fetchLatestRelease, getSiteBaseUrl } from "@/lib/releases";
import {
  buildWatchPartyNextMetadata,
  fetchWatchPartyPreviewResult,
  resolveCurrentServerTimeMs,
  validateWatchPartyToken,
  type WatchPartyPreviewFetchResult,
} from "@/lib/watch-party";

export const dynamic = "force-dynamic";

interface WatchPartyPageProps {
  params: Promise<{ token: string }>;
}

const getCachedWatchPartyResult = cache(
  async (validToken: string): Promise<WatchPartyPreviewFetchResult> =>
    fetchWatchPartyPreviewResult(validToken)
);

export async function generateMetadata({
  params,
}: WatchPartyPageProps): Promise<Metadata> {
  const { token } = await params;
  const validToken = validateWatchPartyToken(token);
  const siteBaseUrl = getSiteBaseUrl();

  if (!validToken) {
    return buildWatchPartyNextMetadata(null, null, siteBaseUrl, "not_found");
  }

  const result = await getCachedWatchPartyResult(validToken);
  return buildWatchPartyNextMetadata(
    result.status === "ok" ? result.preview : null,
    validToken,
    siteBaseUrl,
    result.status
  );
}

export default async function WatchPartyPage({ params }: WatchPartyPageProps) {
  const { token } = await params;
  const validToken = validateWatchPartyToken(token);
  const siteBaseUrl = getSiteBaseUrl();

  const [result, releaseResult] = await Promise.all([
    validToken
      ? getCachedWatchPartyResult(validToken)
      : Promise.resolve<WatchPartyPreviewFetchResult>({ status: "not_found" }),
    fetchLatestRelease(),
  ]);

  const latestRelease = releaseResult.ok ? releaseResult.latest : null;
  const serverTimeMs =
    result.status === "ok"
      ? resolveCurrentServerTimeMs(
          result.preview.server_time_ms,
          result.fetchedAtMs
        )
      : null;

  return (
    <WatchPartyInviteView
      preview={result.status === "ok" ? result.preview : null}
      fetchStatus={result.status}
      token={validToken}
      siteBaseUrl={siteBaseUrl}
      latestRelease={latestRelease}
      serverTimeMs={serverTimeMs}
    />
  );
}
