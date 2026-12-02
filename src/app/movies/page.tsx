import type { Metadata } from "next";
import { MoviesHub } from "@/components/movies/MoviesHub";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { fetchMoviesHomeFeed } from "@/lib/movies-server";
import { fetchLatestRelease } from "@/lib/releases";

export const metadata: Metadata = {
  title: "Movies & TV",
  description:
    "Browse movies, TV series, and short dramas in the browser, stream with subtitles, and download directly to your device.",
};

export default async function MoviesPage() {
  const [feed, releaseResult] = await Promise.all([
    fetchMoviesHomeFeed(),
    fetchLatestRelease(),
  ]);
  const downloadUrl = releaseResult.ok
    ? releaseResult.latest?.primaryApk?.downloadUrl ?? null
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <SiteHeader primaryDownloadUrl={downloadUrl} />
      <main className="hero-ambient-wash flex-1">
        <MoviesHub initialFeed={feed} />
      </main>
      <SiteFooter primaryDownloadUrl={downloadUrl} />
    </div>
  );
}
