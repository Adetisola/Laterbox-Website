import type {
  BrowseSection,
  CatalogueSort,
  MediaDetails,
  MediaKind,
  MoviesHomeFeed,
  MovieTitleSummary,
  PlaybackResolution,
  PlaybackSource,
  SeasonSummary,
  SubtitleCue,
  SubtitleTrack,
} from "./movies-types.ts";

interface FallbackMediaEntry {
  summary: MovieTitleSummary;
  streamUrl1080: string;
  streamUrl720: string;
  streamUrl480: string;
  durationSeconds: number;
  size1080Mb: number;
  size720Mb: number;
  size480Mb: number;
  introWindow: { startSec: number; endSec: number } | null;
  recapWindow: { startSec: number; endSec: number } | null;
  dubOptions: { id: string; label: string }[];
  subtitleEn: SubtitleCue[];
  subtitleEs: SubtitleCue[];
  seasons: SeasonSummary[];
}

const STREAM_SINTEL =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4";
const STREAM_TEARS =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4";
const STREAM_BUNNY =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4";
const STREAM_ELEPHANTS =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4";
const STREAM_BLAZES =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";
const STREAM_ESCAPES =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4";
const STREAM_JOYRIDES =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4";
const STREAM_MELTDOWNS =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4";

function makeStandardEnCues(leadLine: string): SubtitleCue[] {
  return [
    { startSec: 0, endSec: 7, text: leadLine },
    { startSec: 7, endSec: 16, text: "The greatest power in the universe is patience." },
    { startSec: 16, endSec: 28, text: "Every archive begins with a single quiet signal." },
    { startSec: 28, endSec: 46, text: "Stay calibrated before the storm reaches the ridge." },
    { startSec: 46, endSec: 72, text: "Move carefully—nothing leaves this valley unnoticed." },
  ];
}

function makeStandardEsCues(leadLine: string): SubtitleCue[] {
  return [
    { startSec: 0, endSec: 7, text: leadLine },
    { startSec: 7, endSec: 16, text: "El mayor poder del universo es la paciencia." },
    { startSec: 16, endSec: 28, text: "Cada archivo comienza con una señal silenciosa." },
    { startSec: 28, endSec: 46, text: "Mantente alerta antes de que la tormenta llegue." },
    { startSec: 46, endSec: 72, text: "Muévete con cuidado; nada cruza este valle sin ser visto." },
  ];
}

function buildSeasons(
  seasonsCount: number,
  epsPerSeason: number,
  durationMinutes: number,
  baseSizeMb: number
): SeasonSummary[] {
  const seasons: SeasonSummary[] = [];
  for (let s = 1; s <= seasonsCount; s += 1) {
    const episodes = [];
    for (let ep = 1; ep <= epsPerSeason; ep += 1) {
      episodes.push({
        seasonNumber: s,
        episodeNumber: ep,
        title: `Episode ${ep}`,
        durationMinutes,
        sizeMb: Math.round(baseSizeMb + ep * 18 + s * 12),
        synopsis: `Season ${s}, Episode ${ep} — available for instant browser streaming and direct device download.`,
      });
    }
    seasons.push({
      seasonNumber: s,
      episodeCount: epsPerSeason,
      episodes,
    });
  }
  return seasons;
}

const FALLBACK_ENTRIES: FallbackMediaEntry[] = [
  {
    summary: {
      id: "dune-prophecy",
      providerId: "moviebox",
      kind: "tv_series",
      title: "Dune: Prophecy",
      releaseYear: 2024,
      rating: 8.1,
      durationMinutes: 52,
      runtimeLabel: "52m/ep",
      posterUrl: null,
      backdropUrl: null,
      accentGradient: "linear-gradient(145deg,#4B281B 0%,#1E1B1A 55%,#111010 100%)",
      genres: ["Sci-Fi", "Drama"],
      summary:
        "Ten thousand years before the ascension of Paul Atreides, two Harkonnen sisters combat forces threatening humanity and establish the fabled sect known as the Bene Gesserit.",
      country: "United States",
      detailPath: "dune-prophecy",
      sourceBadge: "Sample Catalogue",
      seasonsCount: 1,
      episodesCount: 6,
      cast: ["Emily Watson", "Olivia Williams", "Travis Fimmel", "Mark Strong"],
    },
    streamUrl1080: STREAM_TEARS,
    streamUrl720: STREAM_TEARS,
    streamUrl480: STREAM_BLAZES,
    durationSeconds: 734,
    size1080Mb: 640,
    size720Mb: 380,
    size480Mb: 195,
    introWindow: { startSec: 5, endSec: 52 },
    recapWindow: null,
    dubOptions: [
      { id: "orig", label: "English (Original)" },
      { id: "es", label: "Spanish" },
      { id: "fr", label: "French" },
    ],
    subtitleEn: makeStandardEnCues("Ten thousand years before Arrakis found its voice."),
    subtitleEs: makeStandardEsCues("Diez mil años antes de que Arrakis hallara su voz."),
    seasons: buildSeasons(1, 6, 52, 340),
  },
  {
    summary: {
      id: "sintel-open",
      providerId: "ia",
      kind: "movie",
      title: "Sintel",
      releaseYear: 2010,
      rating: 8.3,
      durationMinutes: 15,
      runtimeLabel: "15m",
      posterUrl: null,
      backdropUrl: null,
      accentGradient: "linear-gradient(155deg,#8F4228 0%,#2F2422 52%,#161515 100%)",
      genres: ["Fantasy", "Action", "Animation"],
      summary:
        "A lonely young wanderer travels across frozen passes and ancient cities searching for a baby dragon she once rescued and named Scales.",
      country: "Netherlands",
      detailPath: "sintel",
      sourceBadge: "Internet Archive",
      seasonsCount: 0,
      episodesCount: 0,
      cast: ["Halina Reijn", "Thom Hoffman"],
    },
    streamUrl1080: STREAM_SINTEL,
    streamUrl720: STREAM_SINTEL,
    streamUrl480: STREAM_ESCAPES,
    durationSeconds: 888,
    size1080Mb: 420,
    size720Mb: 245,
    size480Mb: 120,
    introWindow: { startSec: 4, endSec: 38 },
    recapWindow: null,
    dubOptions: [
      { id: "orig", label: "English (Original)" },
      { id: "nl", label: "Dutch" },
    ],
    subtitleEn: makeStandardEnCues("Through high passes and ember storms, she kept walking."),
    subtitleEs: makeStandardEsCues("Entre pasos helados y tormentas de ceniza, siguió adelante."),
    seasons: [],
  },
  {
    summary: {
      id: "tears-of-steel",
      providerId: "ia",
      kind: "movie",
      title: "Tears of Steel",
      releaseYear: 2012,
      rating: 7.8,
      durationMinutes: 12,
      runtimeLabel: "12m",
      posterUrl: null,
      backdropUrl: null,
      accentGradient: "linear-gradient(150deg,#2C3B3A 0%,#1B2120 60%,#121313 100%)",
      genres: ["Sci-Fi", "Action"],
      summary:
        "In a domed futuristic Amsterdam overrun by cybernetic sentinels, a scientist and a band of warriors stage one final memory bridge to save the city.",
      country: "Netherlands",
      detailPath: "tears-of-steel",
      sourceBadge: "Internet Archive",
      seasonsCount: 0,
      episodesCount: 0,
      cast: ["Derek de Lint", "Sergio Hasselbaink", "Vanja Rukavina"],
    },
    streamUrl1080: STREAM_TEARS,
    streamUrl720: STREAM_TEARS,
    streamUrl480: STREAM_MELTDOWNS,
    durationSeconds: 734,
    size1080Mb: 510,
    size720Mb: 290,
    size480Mb: 145,
    introWindow: { startSec: 2, endSec: 32 },
    recapWindow: null,
    dubOptions: [
      { id: "orig", label: "English (Original)" },
      { id: "es", label: "Spanish" },
    ],
    subtitleEn: makeStandardEnCues("Sector 4 dome perimeter is holding at 62 percent."),
    subtitleEs: makeStandardEsCues("El perímetro del domo del Sector 4 resiste al 62 por ciento."),
    seasons: [],
  },
  {
    summary: {
      id: "dandadan",
      providerId: "moviebox",
      kind: "tv_series",
      title: "Dan Da Dan [Dub]",
      releaseYear: 2024,
      rating: 8.4,
      durationMinutes: 24,
      runtimeLabel: "24m/ep",
      posterUrl: null,
      backdropUrl: null,
      accentGradient: "linear-gradient(145deg,#7E3622 0%,#262128 55%,#141416 100%)",
      genres: ["Anime", "Action"],
      summary:
        "When Momo and Okarun's supernatural bets spiral out of control, they gain uncanny powers while battling spirits and aliens.",
      country: "Japan",
      detailPath: "dandadan",
      sourceBadge: "Sample Catalogue",
      seasonsCount: 1,
      episodesCount: 8,
      cast: ["Shion Wakayama", "Natsuki Hanae", "A.J. Beckles"],
    },
    streamUrl1080: STREAM_BLAZES,
    streamUrl720: STREAM_BLAZES,
    streamUrl480: STREAM_JOYRIDES,
    durationSeconds: 290,
    size1080Mb: 340,
    size720Mb: 190,
    size480Mb: 98,
    introWindow: { startSec: 6, endSec: 44 },
    recapWindow: null,
    dubOptions: [
      { id: "orig", label: "English Dub" },
      { id: "jp", label: "Japanese" },
    ],
    subtitleEn: makeStandardEnCues("Neither ghosts nor saucers follow school rules."),
    subtitleEs: makeStandardEsCues("Ni los fantasmas ni los ovnis respetan las reglas escolares."),
    seasons: buildSeasons(1, 8, 24, 210),
  },
  {
    summary: {
      id: "severance",
      providerId: "moviebox",
      kind: "tv_series",
      title: "Severance",
      releaseYear: 2025,
      rating: 8.7,
      durationMinutes: 48,
      runtimeLabel: "48m/ep",
      posterUrl: null,
      backdropUrl: null,
      accentGradient: "linear-gradient(150deg,#253635 0%,#1A1F1E 60%,#121313 100%)",
      genres: ["Sci-Fi", "Thriller"],
      summary:
        "Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives.",
      country: "United States",
      detailPath: "severance",
      sourceBadge: "Sample Catalogue",
      seasonsCount: 2,
      episodesCount: 10,
      cast: ["Adam Scott", "Britt Lower", "Zach Cherry", "John Turturro"],
    },
    streamUrl1080: STREAM_ELEPHANTS,
    streamUrl720: STREAM_ELEPHANTS,
    streamUrl480: STREAM_ESCAPES,
    durationSeconds: 653,
    size1080Mb: 680,
    size720Mb: 390,
    size480Mb: 205,
    introWindow: { startSec: 4, endSec: 45 },
    recapWindow: { startSec: 45, endSec: 65 },
    dubOptions: [
      { id: "orig", label: "English (Original)" },
      { id: "es", label: "Spanish" },
    ],
    subtitleEn: makeStandardEnCues("The hallway down to Macrodata Refinement is unusually quiet."),
    subtitleEs: makeStandardEsCues("El pasillo hacia Refinamiento de Macrodatos está extrañamente en calma."),
    seasons: buildSeasons(2, 8, 48, 360),
  },
  {
    summary: {
      id: "past-lives",
      providerId: "moviebox",
      kind: "movie",
      title: "Past Lives",
      releaseYear: 2023,
      rating: 8.0,
      durationMinutes: 106,
      runtimeLabel: "106m",
      posterUrl: null,
      backdropUrl: null,
      accentGradient: "linear-gradient(145deg,#7A3B28 0%,#2B1D19 58%,#141313 100%)",
      genres: ["Drama", "Romance"],
      summary:
        "Nora and Hae Sung, two deeply connected childhood friends, are wrested apart after Nora's family emigrates from South Korea and reunite twenty years later in New York.",
      country: "United States",
      detailPath: "past-lives",
      sourceBadge: "Sample Catalogue",
      seasonsCount: 0,
      episodesCount: 0,
      cast: ["Greta Lee", "Teo Yoo", "John Magaro"],
    },
    streamUrl1080: STREAM_SINTEL,
    streamUrl720: STREAM_BUNNY,
    streamUrl480: STREAM_BLAZES,
    durationSeconds: 888,
    size1080Mb: 1240,
    size720Mb: 640,
    size480Mb: 310,
    introWindow: null,
    recapWindow: null,
    dubOptions: [
      { id: "orig", label: "English / Korean (Original)" },
      { id: "es", label: "Spanish" },
    ],
    subtitleEn: makeStandardEnCues("Inyeon: the quiet thread connecting moments separated by oceans."),
    subtitleEs: makeStandardEsCues("Inyeon: el hilo silencioso que une instantes separados por océanos."),
    seasons: [],
  },
  {
    summary: {
      id: "neon-meridian",
      providerId: "moviebox",
      kind: "short_drama",
      title: "Neon Meridian",
      releaseYear: 2025,
      rating: 7.9,
      durationMinutes: 12,
      runtimeLabel: "12m/ep",
      posterUrl: null,
      backdropUrl: null,
      accentGradient: "linear-gradient(145deg,#662A1B 0%,#251B19 55%,#141414 100%)",
      genres: ["Action", "Thriller"],
      summary:
        "A courier uncovers a memory vault buried underneath a rainy transit station, triggering a 24-hour chase across elevated districts.",
      country: "South Korea",
      detailPath: "neon-meridian",
      sourceBadge: "Sample Catalogue",
      seasonsCount: 1,
      episodesCount: 10,
      cast: ["Kenji Sato", "Min-ji Park"],
    },
    streamUrl1080: STREAM_JOYRIDES,
    streamUrl720: STREAM_JOYRIDES,
    streamUrl480: STREAM_MELTDOWNS,
    durationSeconds: 320,
    size1080Mb: 260,
    size720Mb: 155,
    size480Mb: 82,
    introWindow: { startSec: 3, endSec: 25 },
    recapWindow: null,
    dubOptions: [
      { id: "orig", label: "Korean (Original)" },
      { id: "en", label: "English Dub" },
    ],
    subtitleEn: makeStandardEnCues("Platform 9 closes at midnight—meet by the luggage lockers."),
    subtitleEs: makeStandardEsCues("El andén 9 cierra a medianoche; nos vemos junto a los casilleros."),
    seasons: buildSeasons(1, 8, 12, 145),
  },
  {
    summary: {
      id: "solo-leveling",
      providerId: "moviebox",
      kind: "tv_series",
      title: "Solo Leveling [Dub]",
      releaseYear: 2025,
      rating: 8.3,
      durationMinutes: 24,
      runtimeLabel: "24m/ep",
      posterUrl: null,
      backdropUrl: null,
      accentGradient: "linear-gradient(145deg,#352938 0%,#221D24 58%,#131214 100%)",
      genres: ["Anime", "Action"],
      summary:
        "In a world where hunters battle deadly monsters emerging from dimensional gates, the weakest hunter earns a secret system that lets him level up alone.",
      country: "Japan",
      detailPath: "solo-leveling",
      sourceBadge: "Sample Catalogue",
      seasonsCount: 2,
      episodesCount: 12,
      cast: ["Taito Ban", "Genta Nakamura", "Aleks Le"],
    },
    streamUrl1080: STREAM_MELTDOWNS,
    streamUrl720: STREAM_MELTDOWNS,
    streamUrl480: STREAM_BLAZES,
    durationSeconds: 300,
    size1080Mb: 350,
    size720Mb: 200,
    size480Mb: 105,
    introWindow: { startSec: 4, endSec: 36 },
    recapWindow: null,
    dubOptions: [
      { id: "orig", label: "English Dub" },
      { id: "jp", label: "Japanese" },
    ],
    subtitleEn: makeStandardEnCues("Quest notification received: survive the double dungeon."),
    subtitleEs: makeStandardEsCues("Misión recibida: sobrevive a la mazmorra doble."),
    seasons: buildSeasons(2, 8, 24, 220),
  },
  {
    summary: {
      id: "ex-machina",
      providerId: "moviebox",
      kind: "movie",
      title: "Ex Machina",
      releaseYear: 2015,
      rating: 7.7,
      durationMinutes: 108,
      runtimeLabel: "108m",
      posterUrl: null,
      backdropUrl: null,
      accentGradient: "linear-gradient(145deg,#5A4A38 0%,#282521 55%,#141413 100%)",
      genres: ["Sci-Fi", "Thriller"],
      summary:
        "A young programmer is selected to participate in a ground-breaking experiment in synthetic intelligence by evaluating a humanoid AI inside a secluded mountain compound.",
      country: "United Kingdom",
      detailPath: "ex-machina",
      sourceBadge: "Sample Catalogue",
      seasonsCount: 0,
      episodesCount: 0,
      cast: ["Domhnall Gleeson", "Alicia Vikander", "Oscar Isaac"],
    },
    streamUrl1080: STREAM_BUNNY,
    streamUrl720: STREAM_BUNNY,
    streamUrl480: STREAM_ESCAPES,
    durationSeconds: 596,
    size1080Mb: 1180,
    size720Mb: 610,
    size480Mb: 295,
    introWindow: { startSec: 3, endSec: 28 },
    recapWindow: null,
    dubOptions: [
      { id: "orig", label: "English (Original)" },
      { id: "es", label: "Spanish" },
    ],
    subtitleEn: makeStandardEnCues("Session One: consciousness is not a checklist."),
    subtitleEs: makeStandardEsCues("Sesión Uno: la conciencia no es una lista de verificación."),
    seasons: [],
  },
];

export function getFallbackHomeFeed(): MoviesHomeFeed {
  const summaries = FALLBACK_ENTRIES.map((e) => e.summary);
  const featuredBanners = summaries.slice(0, 3);
  const sections: BrowseSection[] = [
    {
      id: "trending",
      title: "Trending Now",
      jumpCategory: "all",
      items: summaries.slice(0, 6),
    },
    {
      id: "movies",
      title: "Featured Movies",
      jumpCategory: "movie",
      items: summaries.filter((item) => item.kind === "movie"),
    },
    {
      id: "series",
      title: "TV Series & Anime",
      jumpCategory: "tv_series",
      items: summaries.filter((item) => item.kind === "tv_series"),
    },
    {
      id: "scifi-thriller",
      title: "Sci-Fi & Thrillers",
      jumpCategory: "all",
      items: summaries.filter(
        (item) =>
          item.genres.includes("Sci-Fi") || item.genres.includes("Thriller")
      ),
    },
  ];

  const genres = Array.from(
    new Set(summaries.flatMap((item) => item.genres))
  );

  return {
    featuredBanners,
    sections,
    genres,
    sourceBadge: "Sample Catalogue",
  };
}

export function getFallbackCatalogue(options: {
  kind?: MediaKind | "all";
  sort?: CatalogueSort;
  genre?: string;
  q?: string;
}): MovieTitleSummary[] {
  const kind = options.kind ?? "all";
  const sort = options.sort ?? "popular";
  const genre = (options.genre ?? "").trim().toLowerCase();
  const q = (options.q ?? "").trim().toLowerCase();

  const filtered = FALLBACK_ENTRIES.map((e) => e.summary).filter((item) => {
    if (kind !== "all" && item.kind !== kind) return false;
    if (
      genre &&
      genre !== "all" &&
      !item.genres.some((g) => g.toLowerCase() === genre)
    ) {
      return false;
    }
    if (q) {
      const hay = `${item.title} ${item.genres.join(" ")} ${item.cast.join(" ")} ${item.summary}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sort === "top_rated") {
    filtered.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  } else if (sort === "newest") {
    filtered.sort((a, b) => (b.releaseYear ?? 0) - (a.releaseYear ?? 0));
  }

  return filtered;
}

export function getFallbackSuggestions(query: string): MovieTitleSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return FALLBACK_ENTRIES.map((e) => e.summary)
    .filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q))
    )
    .slice(0, 6);
}

export function getFallbackDetail(id: string): MediaDetails | null {
  const cleanId = id.trim().toLowerCase();
  const entry =
    FALLBACK_ENTRIES.find((e) => e.summary.id.toLowerCase() === cleanId) ??
    null;
  if (!entry) return null;

  return {
    ...entry.summary,
    seasons: entry.seasons,
    dubOptions: entry.dubOptions,
    introWindow: entry.introWindow,
    recapWindow: entry.recapWindow,
  };
}

export function getFallbackPlayback(
  id: string,
  seasonNumber = 1,
  episodeNumber = 1
): PlaybackResolution | null {
  const cleanId = id.trim().toLowerCase();
  const entry =
    FALLBACK_ENTRIES.find((e) => e.summary.id.toLowerCase() === cleanId) ??
    null;
  if (!entry) return null;

  const isEpisodic = entry.summary.kind !== "movie";
  const subtitleHeading = isEpisodic
    ? `Season ${seasonNumber} · Episode ${episodeNumber}`
    : null;

  const sources: PlaybackSource[] = [
    {
      id: `${entry.summary.id}-1080`,
      url: entry.streamUrl1080,
      downloadUrl: entry.streamUrl1080,
      format: "MP4",
      qualityLabel: "1080p",
      qualityHeight: 1080,
      sizeMb: entry.size1080Mb,
      codec: "H.264",
      durationSeconds: entry.durationSeconds,
      providerName: entry.summary.sourceBadge,
    },
    {
      id: `${entry.summary.id}-720`,
      url: entry.streamUrl720,
      downloadUrl: entry.streamUrl720,
      format: "MP4",
      qualityLabel: "720p",
      qualityHeight: 720,
      sizeMb: entry.size720Mb,
      codec: "H.264",
      durationSeconds: entry.durationSeconds,
      providerName: entry.summary.sourceBadge,
    },
    {
      id: `${entry.summary.id}-480`,
      url: entry.streamUrl480,
      downloadUrl: entry.streamUrl480,
      format: "MP4",
      qualityLabel: "480p",
      qualityHeight: 480,
      sizeMb: entry.size480Mb,
      codec: "H.264",
      durationSeconds: entry.durationSeconds,
      providerName: entry.summary.sourceBadge,
    },
  ];

  const subtitles: SubtitleTrack[] = [
    {
      id: "en",
      lang: "EN",
      label: "English",
      url: null,
      cues: entry.subtitleEn,
    },
    {
      id: "es",
      lang: "ES",
      label: "Spanish",
      url: null,
      cues: entry.subtitleEs,
    },
  ];

  return {
    available: true,
    title: entry.summary.title,
    subtitleHeading,
    sources,
    subtitles,
    introWindow: entry.introWindow,
    recapWindow: entry.recapWindow,
    dubs: entry.dubOptions,
    sourceBadge: entry.summary.sourceBadge,
    notice:
      "Playing built-in open-licensed catalogue preview. Connect LATERBOX_MOVIEBOX_API_URL to stream the live catalogue.",
  };
}

export function serializeCuesToVtt(cues: SubtitleCue[]): string {
  const fmt = (sec: number): string => {
    const whole = Math.max(0, Math.floor(sec));
    const hrs = Math.floor(whole / 3600);
    const mins = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}.000`;
  };
  const blocks = cues.map(
    (c, idx) => `${idx + 1}\n${fmt(c.startSec)} --> ${fmt(c.endSec)}\n${c.text}`
  );
  return `WEBVTT\n\n${blocks.join("\n\n")}\n`;
}

export function parseSubtitleText(rawText: string): SubtitleCue[] {
  const cleaned = rawText.replace(/^\uFEFF/, "").replace(/\r/g, "");
  const lines = cleaned.split("\n");
  const cues: SubtitleCue[] = [];

  const toSec = (stamp: string): number => {
    const norm = stamp.trim().replace(",", ".");
    const parts = norm.split(":").map(Number);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return 0;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.includes("-->")) {
      const [startRaw, endRaw] = line.split("-->");
      const startSec = toSec(startRaw);
      const endSec = toSec(endRaw.trim().split(" ")[0]);
      i += 1;
      const textLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== "") {
        const plain = lines[i].replace(/<[^>]+>/g, "").trim();
        if (plain) textLines.push(plain);
        i += 1;
      }
      if (textLines.length > 0 && endSec > startSec) {
        cues.push({ startSec, endSec, text: textLines.join(" ") });
      }
    }
    i += 1;
  }
  return cues;
}
