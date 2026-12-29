import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MovieWatchView } from "@/components/movies/MovieWatchView";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { resolveMovieWatchStart } from "@/lib/movie-watch-selection";
import {
  fetchMovieDetails,
  resolveMoviePlayback,
} from "@/lib/movies-server";
import type { MediaDetails, MediaKind } from "@/lib/movies-types";
import { fetchLatestRelease } from "@/lib/releases";

interface WatchRouteProps {
  params: Promise<{ kind: string; id: string }>;
}

const VALID_KINDS = new Set<string>(["movie", "tv_series", "short_drama"]);
const SAFE_ID_RE = /^[A-Za-z0-9._:-]{1,120}$/;

function normalizeKind(raw: string): MediaKind | null {
  const lower = raw.trim().toLowerCase();
  if (VALID_KINDS.has(lower)) return lower as MediaKind;
  if (lower === "series") return "tv_series";
  return null;
}

function buildPendingLiveDetailShell(id: string, kind: MediaKind): MediaDetails {
  return {
    id,
    providerId: "moviebox",
    kind,
    title: "Loading Title…",
    releaseYear: null,
    rating: null,
    durationMinutes: null,
    runtimeLabel: kind === "movie" ? "Feature" : "Series",
    posterUrl: null,
    backdropUrl: null,
    accentGradient: "linear-gradient(145deg,#4B281B 0%,#1E1B1A 55%,#111010 100%)",
    genres: [],
    summary: "",
    country: null,
    detailPath: null,
    sourceBadge: "Laterbox",
    seasonsCount: kind === "movie" ? 0 : 1,
    episodesCount: kind === "movie" ? 0 : 1,
    cast: [],
    seasons: [],
    dubOptions: [{ id: "orig", label: "Original" }],
    introWindow: null,
    recapWindow: null,
  };
}

export async function generateMetadata({
  params,
}: WatchRouteProps): Promise<Metadata> {
  const { kind: rawKind, id: rawId } = await params;
  const kind = normalizeKind(rawKind);
  let id = "";
  try {
    id = decodeURIComponent(rawId).trim();
  } catch {
    return { title: "Title Not Found" };
  }
  if (!kind || id === "." || id.includes("..") || !SAFE_ID_RE.test(id)) {
    return { title: "Title Not Found" };
  }
  const detail = await fetchMovieDetails(id);
  if (!detail) {
    return {
      title: "Watch | Movies & TV",
      description: "Stream and download movies and series in Laterbox Movies & TV.",
    };
  }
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
  let id = "";
  try {
    id = decodeURIComponent(rawId).trim();
  } catch {
    notFound();
  }
  if (!kind || id === "." || id.includes("..") || !SAFE_ID_RE.test(id)) notFound();

  const [ssrDetail, releaseResult] = await Promise.all([
    fetchMovieDetails(id),
    fetchLatestRelease(),
  ]);

  const firstEpisode = ssrDetail ? resolveMovieWatchStart(ssrDetail) : null;
  const initialPlayback = ssrDetail && firstEpisode
    ? await resolveMoviePlayback({
        id: ssrDetail.id,
        kind: ssrDetail.kind,
        season: firstEpisode.seasonNumber,
        episode: firstEpisode.episodeNumber,
        detailPath: ssrDetail.detailPath,
      })
    : null;

  const effectiveDetail = ssrDetail ?? buildPendingLiveDetailShell(id, kind);

  const downloadUrl = releaseResult.ok
    ? releaseResult.latest?.primaryApk?.downloadUrl ?? null
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <SiteHeader primaryDownloadUrl={downloadUrl} />
      <main className="hero-ambient-wash flex-1">
        <MovieWatchView
          detail={effectiveDetail}
          initialPlayback={initialPlayback}
          needsLiveHydration={!ssrDetail}
        />
      </main>
      <SiteFooter primaryDownloadUrl={downloadUrl} />
    </div>
  );
}
