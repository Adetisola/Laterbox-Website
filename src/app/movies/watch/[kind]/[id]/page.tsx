import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MovieWatchView } from "@/components/movies/MovieWatchView";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import {
  fetchMovieDetails,
  resolveMoviePlayback,
} from "@/lib/movies-server";
import type { MediaKind } from "@/lib/movies-types";
import { fetchLatestRelease } from "@/lib/releases";

interface WatchRouteProps {
  params: Promise<{ kind: string; id: string }>;
}

const VALID_KINDS = new Set<string>(["movie", "tv_series", "short_drama"]);

function normalizeKind(raw: string): MediaKind | null {
  const lower = raw.trim().toLowerCase();
  if (VALID_KINDS.has(lower)) return lower as MediaKind;
  if (lower === "series") return "tv_series";
  return null;
}

export async function generateMetadata({
  params,
}: WatchRouteProps): Promise<Metadata> {
  const { kind: rawKind, id: rawId } = await params;
  const kind = normalizeKind(rawKind);
  const id = decodeURIComponent(rawId).trim();
  if (!kind || !id) return { title: "Title Not Found" };
  const detail = await fetchMovieDetails(id);
  if (!detail) return { title: "Title Not Found" };
  return {
    title: `${detail.title} | Movies & TV`,
    description:
      detail.summary ||
      `Watch and download ${detail.title} in Laterbox Movies & TV.`,
  };
}

export default async function MovieWatchPage({ params }: WatchRouteProps) {
  const { kind: rawKind, id: rawId } = await params;
  const kind = normalizeKind(rawKind);
  const id = decodeURIComponent(rawId).trim();
  if (!kind || !id) notFound();

  const [detail, releaseResult] = await Promise.all([
    fetchMovieDetails(id),
    fetchLatestRelease(),
  ]);
  if (!detail) notFound();

  const initialPlayback = await resolveMoviePlayback({
    id: detail.id,
    kind: detail.kind,
    season: 1,
    episode: 1,
    detailPath: detail.detailPath,
  });

  const downloadUrl = releaseResult.ok
    ? releaseResult.latest?.primaryApk?.downloadUrl ?? null
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <SiteHeader primaryDownloadUrl={downloadUrl} />
      <main className="hero-ambient-wash flex-1">
        <MovieWatchView
          detail={detail}
          initialPlayback={initialPlayback}
        />
      </main>
      <SiteFooter primaryDownloadUrl={downloadUrl} />
    </div>
  );
}
