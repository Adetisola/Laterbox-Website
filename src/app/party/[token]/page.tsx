import { cache } from "react";
import type { Metadata } from "next";
import { WatchPartyInviteView } from "@/components/WatchPartyInviteView";
import { fetchLatestRelease, getSiteBaseUrl } from "@/lib/releases";
import {
  buildWatchPartyNextMetadata,
  fetchWatchPartyPreview,
  validateWatchPartyToken,
} from "@/lib/watch-party";

export const dynamic = "force-dynamic";

interface WatchPartyPageProps {
  params: Promise<{ token: string }>;
}

const getCachedWatchPartyPreview = cache(async (validToken: string) =>
  fetchWatchPartyPreview(validToken)
);

export async function generateMetadata({
  params,
}: WatchPartyPageProps): Promise<Metadata> {
  const { token } = await params;
  const validToken = validateWatchPartyToken(token);
  const siteBaseUrl = getSiteBaseUrl();

  if (!validToken) {
    return buildWatchPartyNextMetadata(null, null, siteBaseUrl);
  }

  const preview = await getCachedWatchPartyPreview(validToken);
  return buildWatchPartyNextMetadata(preview, validToken, siteBaseUrl);
}

export default async function WatchPartyPage({ params }: WatchPartyPageProps) {
  const { token } = await params;
  const validToken = validateWatchPartyToken(token);
  const siteBaseUrl = getSiteBaseUrl();

  const [preview, releaseResult] = await Promise.all([
    validToken ? getCachedWatchPartyPreview(validToken) : Promise.resolve(null),
    fetchLatestRelease(),
  ]);

  const latestRelease = releaseResult.ok ? releaseResult.latest : null;

  return (
    <WatchPartyInviteView
      preview={preview}
      token={validToken}
      siteBaseUrl={siteBaseUrl}
      latestRelease={latestRelease}
    />
  );
}
