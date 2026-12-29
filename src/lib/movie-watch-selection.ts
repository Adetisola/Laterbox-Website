import type {
  DubOption,
  MediaDetails,
  PlaybackResolution,
  SeasonSummary,
  WatchProgressRecord,
} from "./movies-types.ts";

export function resolveMovieEpisode(
  seasons: SeasonSummary[],
  seasonNumber?: number,
  episodeNumber?: number,
) {
  const requestedSeason = seasons.find((season) =>
    season.seasonNumber === seasonNumber && season.episodes.length > 0
  );
  const season = requestedSeason ?? seasons.find((season) => season.episodes.length > 0);
  return requestedSeason?.episodes.find((episode) => episode.episodeNumber === episodeNumber)
    ?? season?.episodes[0]
    ?? null;
}

export function resolveMovieWatchStart(
  detail: MediaDetails,
  progress?: Pick<WatchProgressRecord, "seasonNumber" | "episodeNumber" | "positionSec">,
) {
  const saved = progress && progress.positionSec > 5 ? progress : undefined;
  if (detail.kind === "movie") {
    return { seasonNumber: 1, episodeNumber: 1, resumeAt: saved?.positionSec ?? null };
  }
  const episode = resolveMovieEpisode(detail.seasons, saved?.seasonNumber, saved?.episodeNumber);
  if (!episode) return null;
  const matches = saved?.seasonNumber === episode.seasonNumber
    && saved.episodeNumber === episode.episodeNumber;
  return {
    seasonNumber: episode.seasonNumber,
    episodeNumber: episode.episodeNumber,
    resumeAt: matches ? saved.positionSec : null,
  };
}

export function getTitleAudio(detail: MediaDetails): DubOption {
  const original = detail.dubOptions.find((dub) => dub.id === detail.id || dub.id === "orig");
  return { id: detail.id, label: original?.label ?? "Original", detailPath: detail.detailPath };
}

export function getPlaybackAudio(
  playback: PlaybackResolution | null,
  requested: DubOption,
  options: DubOption[],
) {
  const subjectId = playback?.fallbackDubSubjectId ?? playback?.resolvedAudio?.subjectId ?? requested.id;
  const mismatch = subjectId !== requested.id;
  const knownOption = options.find((option) => option.id === subjectId);
  const label = playback?.resolvedAudio?.label
    ?? (mismatch ? knownOption?.label ?? "Alternate audio" : requested.label);
  return { subjectId, label, mismatch };
}
