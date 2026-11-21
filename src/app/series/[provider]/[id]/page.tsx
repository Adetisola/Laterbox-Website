import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedTitleFallbackView } from "@/components/SharedTitleFallbackView";
import { fetchStableReleases, getSiteBaseUrl } from "@/lib/releases";
import {
  resolveSharedTitleMetadata,
  validateSharedTitleParams,
} from "@/lib/shared-title";

interface SeriesSharePageProps {
  params: Promise<{ provider: string; id: string }>;
}

export async function generateMetadata({
  params,
}: SeriesSharePageProps): Promise<Metadata> {
  const { provider, id } = await params;
  const validated = validateSharedTitleParams("series", provider, id);
  if (!validated) {
    return { title: "Series Not Found" };
  }
  const meta = await resolveSharedTitleMetadata(validated, getSiteBaseUrl());
  return {
    title: meta.title,
    description:
      meta.overview ??
      `Open ${meta.title} directly in the Laterbox Android app or download the latest Laterbox APK.`,
    alternates: { canonical: meta.canonicalUrl },
  };
}

export default async function SeriesShareFallbackPage({
  params,
}: SeriesSharePageProps) {
  const { provider, id } = await params;
  const validated = validateSharedTitleParams("series", provider, id);
  if (!validated) {
    notFound();
  }

  const [metadata, releaseResult] = await Promise.all([
    resolveSharedTitleMetadata(validated, getSiteBaseUrl()),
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
