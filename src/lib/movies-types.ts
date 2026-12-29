export type MediaKind = "movie" | "tv_series" | "short_drama";

export type CatalogueSort = "popular" | "top_rated" | "newest";

export type MovieSourceBadge =
  | "Laterbox"
  | "Internet Archive"
  | "TV Guide"
  | "Sample Catalogue";

export interface MarkerWindow {
  startSec: number;
  endSec: number;
}

export interface MovieTitleSummary {
  id: string;
  providerId: string;
  kind: MediaKind;
  title: string;
  releaseYear: number | null;
  rating: number | null;
  durationMinutes: number | null;
  runtimeLabel: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  accentGradient: string;
  genres: string[];
  summary: string;
  country: string | null;
  detailPath: string | null;
  sourceBadge: MovieSourceBadge;
  seasonsCount: number;
  episodesCount: number;
  cast: string[];
}

export interface BrowseSection {
  id: string;
  title: string;
  jumpCategory: MediaKind | "all";
  items: MovieTitleSummary[];
}

export interface MoviesHomeFeed {
  featuredBanners: MovieTitleSummary[];
  sections: BrowseSection[];
  genres: string[];
  sourceBadge: MovieSourceBadge;
}

export interface EpisodeSummary {
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  durationMinutes: number;
  sizeMb: number;
  synopsis: string;
}

export interface SeasonSummary {
  seasonNumber: number;
  episodeCount: number;
  episodes: EpisodeSummary[];
}

export interface DubOption {
  id: string;
  label: string;
  detailPath?: string | null;
}

export interface MediaDetails extends MovieTitleSummary {
  seasons: SeasonSummary[];
  dubOptions: DubOption[];
  introWindow: MarkerWindow | null;
  recapWindow: MarkerWindow | null;
}

export type StreamFormat = "MP4" | "HLS" | "DASH" | "WEBM";

export interface PlaybackSource {
  id: string;
  url: string;
  downloadUrl: string;
  format: StreamFormat;
  qualityLabel: string;
  qualityHeight: number;
  sizeMb: number;
  codec: string | null;
  durationSeconds: number;
  providerName: string;
  requiresCustomHeaders?: boolean;
  requiredHeaderKeys?: string[];
}

export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

export interface SubtitleTrack {
  id: string;
  lang: string;
  label: string;
  url: string | null;
  cues: SubtitleCue[];
}

export interface PlaybackResolution {
  available: boolean;
  title: string;
  subtitleHeading: string | null;
  sources: PlaybackSource[];
  subtitles: SubtitleTrack[];
  introWindow: MarkerWindow | null;
  recapWindow: MarkerWindow | null;
  dubs: DubOption[];
  fallbackDubSubjectId?: string;
  resolvedAudio?: { subjectId: string; label: string | null };
  sourceBadge: MovieSourceBadge;
  notice?: string;
}

export interface WatchProgressRecord {
  id: string;
  kind: MediaKind;
  title: string;
  posterUrl: string | null;
  accentGradient: string;
  runtimeLabel: string;
  releaseYear: number | null;
  rating: number | null;
  seasonNumber: number;
  episodeNumber: number;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
}
