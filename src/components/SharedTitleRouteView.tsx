import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedTitleFallbackView } from "@/components/SharedTitleFallbackView";
import { fetchStableReleases, getSiteBaseUrl } from "@/lib/releases";
import {
  buildNotFoundTitleMetadata,
  buildSharedTitleNextMetadata,
  resolveSharedTitleMetadata,
  validateNeutralSharedTitleParams,
  validateSharedTitleParams,
  type SharedMediaKind,
  type SharedTitleParams,
} from "@/lib/shared-title";

export function resolveSharedTitleSegments(
  kind: SharedMediaKind,
  segments: string[]
): SharedTitleParams | null {
  if (segments.length === 1) {
    return validateNeutralSharedTitleParams(kind, segments[0]);
  }
  if (segments.length === 2) {
    return validateSharedTitleParams(kind, segments[0], segments[1]);
  }
  return null;
}

const getCachedSharedTitleMetadata = cache(
  async (
    kind: SharedMediaKind,
    provider: string,
    id: string,
    siteBaseUrl: string
  ) => resolveSharedTitleMetadata({ kind, provider, id }, siteBaseUrl)
);

export async function generateSharedTitlePageMetadata(
  validated: SharedTitleParams | null,
  kind: SharedMediaKind
): Promise<Metadata> {
  if (!validated) {
    return buildNotFoundTitleMetadata(kind);
  }
  const siteBaseUrl = getSiteBaseUrl();
  const meta = await getCachedSharedTitleMetadata(
    validated.kind,
    validated.provider,
    validated.id,
    siteBaseUrl
  );
  return buildSharedTitleNextMetadata(meta, siteBaseUrl);
}

export async function renderSharedTitlePage(
  validated: SharedTitleParams | null
) {
  if (!validated) {
    notFound();
  }

  const siteBaseUrl = getSiteBaseUrl();
  const [metadata, releaseResult] = await Promise.all([
    getCachedSharedTitleMetadata(
      validated.kind,
      validated.provider,
      validated.id,
      siteBaseUrl
    ),
    fetchStableReleases(),
  ]);
  const latestRelease = releaseResult.ok ? releaseResult.latest : null;

  return (
    <SharedTitleFallbackView
      metadata={metadata}
      latestRelease={latestRelease}
    />
  );
}
