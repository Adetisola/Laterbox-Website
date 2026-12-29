"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { isFirebaseWebConfigured } from "@/lib/firebase-client";
import {
  LaterboxApiClientError,
  laterboxAuthenticatedFetch,
} from "@/lib/laterbox-api-client";
import {
  loadWatchHistory,
  loadWatchlist,
  toggleWatchlistItem,
} from "@/lib/laterbox-db";
import type {
  CatalogueSort,
  MediaKind,
  MoviesHomeFeed,
  MovieTitleSummary,
  WatchProgressRecord,
} from "@/lib/movies-types";
import { PosterCard } from "./PosterCard";

type RailCategory =
  | "home"
  | "movie"
  | "tv_series"
  | "short_drama"
  | "watchlist"
  | "history";

interface MoviesHubProps {
  initialFeed: MoviesHomeFeed;
}

const RAIL_ITEMS: { id: RailCategory; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "movie", label: "Movies" },
  { id: "tv_series", label: "TV Series" },
  { id: "short_drama", label: "Short Drama" },
  { id: "watchlist", label: "Watchlist" },
  { id: "history", label: "History" },
];

const SORT_OPTIONS: { id: CatalogueSort; label: string }[] = [
  { id: "popular", label: "Popular" },
  { id: "top_rated", label: "Top Rated" },
  { id: "newest", label: "Newest" },
];

export function MoviesHub({ initialFeed }: MoviesHubProps) {
  const [feed, setFeed] = useState<MoviesHomeFeed>(initialFeed);
  const [category, setCategory] = useState<RailCategory>("home");
  const [sort, setSort] = useState<CatalogueSort>("popular");
  const [genre, setGenre] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [bannerIndex, setBannerIndex] = useState<number>(0);

  const [watchlist, setWatchlist] = useState<MovieTitleSummary[]>([]);
  const [history, setHistory] = useState<WatchProgressRecord[]>([]);

  const [suggestions, setSuggestions] = useState<MovieTitleSummary[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);

  const [catalogueItems, setCatalogueItems] = useState<MovieTitleSummary[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState(false);
  const [sourceBadge, setSourceBadge] = useState<string>(
    initialFeed.sourceBadge
  );
  const [apiNotice, setApiNotice] = useState<string | null>(null);

  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Load persisted Watchlist & History from IndexedDB, and hydrate live guest feed when Firebase Web SDK is configured
  useEffect(() => {
    let active = true;
    void (async () => {
      const [wl, hist] = await Promise.all([
        loadWatchlist(),
        loadWatchHistory(),
      ]);
      if (!active) return;
      setWatchlist(wl);
      setHistory(hist);

      if (isFirebaseWebConfigured()) {
        try {
          const res = await laterboxAuthenticatedFetch("/api/movies/home");
          if (res.ok && active) {
            const liveFeed = (await res.json()) as MoviesHomeFeed;
            setFeed(liveFeed);
            setSourceBadge(liveFeed.sourceBadge);
            setApiNotice(null);
          }
        } catch (err) {
          if (active && err instanceof LaterboxApiClientError) {
            setApiNotice(err.message);
          }
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Dismiss suggestions dropdown on outside click
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSuggestOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Debounced live search suggestions
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await laterboxAuthenticatedFetch(
          `/api/movies/suggest?q=${encodeURIComponent(q)}`,
          { signal: controller.signal }
        );
        if (!res.ok || controller.signal.aborted) return;
        const data = (await res.json()) as {
          suggestions?: MovieTitleSummary[];
        };
        if (controller.signal.aborted) return;
        setSuggestions(data.suggestions ?? []);
        setSuggestOpen(true);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof Error && err.name === "AbortError") return;
        if (err instanceof LaterboxApiClientError) {
          setApiNotice(err.message);
        }
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const isDefaultHome =
    category === "home" && genre === "all" && searchQuery.trim() === "";

  // Fetch filtered catalogue when user picks category/genre/sort/search
  useEffect(() => {
    if (
      isDefaultHome ||
      category === "watchlist" ||
      category === "history"
    ) {
      return;
    }
    let active = true;
    const controller = new AbortController();

    void (async () => {
      setCatalogueLoading(true);
      try {
        const kindParam: MediaKind | "all" =
          category === "movie" ||
          category === "tv_series" ||
          category === "short_drama"
            ? category
            : "all";
        const sp = new URLSearchParams({
          kind: kindParam,
          sort,
        });
        if (genre !== "all") sp.set("genre", genre);
        if (searchQuery.trim()) sp.set("q", searchQuery.trim());

        const res = await laterboxAuthenticatedFetch(
          `/api/movies/catalogue?${sp.toString()}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          if (active) {
            setCatalogueItems([]);
            setApiNotice(
              res.status === 429
                ? "Too many requests right now. Please try again in a moment."
                : "Unable to load catalogue titles right now. Please try again."
            );
          }
          return;
        }
        const data = (await res.json()) as {
          items?: MovieTitleSummary[];
          sourceBadge?: string;
        };
        if (!active) return;
        setCatalogueItems(data.items ?? []);
        if (data.sourceBadge) setSourceBadge(data.sourceBadge);
        setApiNotice(null);
      } catch (err) {
        if (active && err instanceof LaterboxApiClientError) {
          setApiNotice(err.message);
        }
      } finally {
        if (active) setCatalogueLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [category, genre, sort, searchQuery, isDefaultHome]);

  const watchlistIds = useMemo(
    () => new Set(watchlist.map((item) => item.id)),
    [watchlist]
  );

  const progressById = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of history) {
      if (h.durationSec > 0) {
        map.set(h.id, Math.round((h.positionSec / h.durationSec) * 100));
      }
    }
    return map;
  }, [history]);

  const historySummaries: MovieTitleSummary[] = useMemo(
    () =>
      history.map((h) => ({
        id: h.id,
        providerId: "moviebox",
        kind: h.kind,
        title: h.title,
        releaseYear: h.releaseYear,
        rating: h.rating,
        durationMinutes: Math.max(1, Math.round(h.durationSec / 60)),
        runtimeLabel: h.runtimeLabel,
        posterUrl: h.posterUrl,
        backdropUrl: h.posterUrl,
        accentGradient: h.accentGradient,
        genres: [],
        summary: "",
        country: null,
        detailPath: null,
        sourceBadge: "Laterbox",
        seasonsCount: h.kind === "movie" ? 0 : 1,
        episodesCount: h.kind === "movie" ? 0 : 1,
        cast: [],
      })),
    [history]
  );

  const banners = feed.featuredBanners;
  const activeBanner = banners[bannerIndex % Math.max(1, banners.length)];

  const displayedGridItems: MovieTitleSummary[] = useMemo(() => {
    const sortLocalItems = (items: MovieTitleSummary[]): MovieTitleSummary[] => {
      if (sort === "top_rated") {
        return [...items].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      }
      if (sort === "newest") {
        return [...items].sort((a, b) => (b.releaseYear ?? 0) - (a.releaseYear ?? 0));
      }
      return items;
    };
    if (category === "watchlist") {
      return sortLocalItems(
        watchlist.filter((item) => {
          if (
            genre !== "all" &&
            !item.genres.some((g) => g.toLowerCase() === genre.toLowerCase())
          ) {
            return false;
          }
          if (
            searchQuery.trim() &&
            !item.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
          ) {
            return false;
          }
          return true;
        })
      );
    }
    if (category === "history") {
      return sortLocalItems(
        historySummaries.filter((item) =>
          searchQuery.trim()
            ? item.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
            : true
        )
      );
    }
    return catalogueItems;
  }, [category, watchlist, historySummaries, catalogueItems, genre, sort, searchQuery]);

  async function handleToggleBannerWatchlist(item: MovieTitleSummary) {
    const result = await toggleWatchlistItem(item);
    setWatchlist(result.items);
  }

  function resetAllFilters() {
    setCategory("home");
    setGenre("all");
    setSort("popular");
    setSearchQuery("");
    setSuggestions([]);
    setSuggestOpen(false);
  }

  const categoryHeading: Record<RailCategory, string> = {
    home: "Filtered Catalogue",
    movie: "Movies Catalogue",
    tv_series: "TV Series Catalogue",
    short_drama: "Short Drama",
    watchlist: "Your Watchlist",
    history: "Viewing History",
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-20 pt-24 sm:px-6 lg:pt-28">
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[204px_minmax(0,1fr)] lg:gap-7">
        {/* Approved Left Rail Category Sidebar (themoviebox.xyz layout) */}
        <aside
          aria-label="Movies and TV categories"
          className="lb-surface-card no-scrollbar flex flex-row gap-1.5 overflow-x-auto p-1.5 lg:sticky lg:top-24 lg:flex-col lg:rounded-[18px] lg:p-2.5"
        >
          {RAIL_ITEMS.map((item) => {
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCategory(item.id)}
                className={`flex shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-[10px] px-3 py-2 text-[13px] transition-colors lg:w-full lg:rounded-[12px] ${
                  active
                    ? "bg-[var(--accent-container)] font-semibold text-[var(--accent-primary)]"
                    : "font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{item.label}</span>
                {item.id === "watchlist" ? (
                  <span className="font-mono-meta rounded-[8px] bg-[var(--surface-secondary)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                    {watchlist.length}
                  </span>
                ) : null}
              </button>
            );
          })}
        </aside>

        {/* Main Discovery Stage */}
        <div className="min-w-0">
          {/* Top Search & Sort Controls */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div ref={searchBoxRef} className="relative min-w-[230px] flex-1 max-w-xl">
              <svg
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (!val.trim()) {
                    setSuggestions([]);
                    setSuggestOpen(false);
                  }
                }}
                onFocus={() => {
                  if (suggestions.length > 0) setSuggestOpen(true);
                }}
                placeholder="Search movies, series, anime, actors..."
                aria-label="Search Movies and TV"
                className="lb-input h-[42px] w-full pl-10 pr-4 text-[13.5px]"
              />

              {suggestOpen && searchQuery.trim() ? (
                <div className="surface-elevated absolute inset-x-0 top-[calc(100%+6px)] z-30 rounded-[16px] border border-[var(--border-strong)] p-1.5 shadow-2xl">
                  {suggestions.length > 0 ? (
                    suggestions.map((sug) =>
                      sug.id.startsWith("kw:") ? (
                        <button
                          key={sug.id}
                          type="button"
                          onClick={() => {
                            setSearchQuery(sug.title);
                            setSuggestOpen(false);
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                        >
                          <span className="truncate font-medium">{sug.title}</span>
                          <span className="font-mono-meta shrink-0 text-[11px] text-[var(--text-secondary)]">
                            Search
                          </span>
                        </button>
                      ) : (
                        <Link
                          key={sug.id}
                          href={`/movies/watch/${sug.kind}/${encodeURIComponent(sug.id)}`}
                          onClick={() => setSuggestOpen(false)}
                          className="flex items-center justify-between gap-3 rounded-[10px] px-3 py-2 text-[13px] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                        >
                          <span className="truncate font-medium">{sug.title}</span>
                          <span className="font-mono-meta shrink-0 text-[11px] text-[var(--text-secondary)]">
                            {sug.releaseYear ?? ""}
                          </span>
                        </Link>
                      )
                    )
                  ) : (
                    <p className="px-3 py-2 text-xs text-[var(--text-secondary)]">
                      Filtering results below for &ldquo;{searchQuery.trim()}&rdquo;
                    </p>
                  )}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-active={sort === opt.id}
                  onClick={() => {
                    setSort(opt.id);
                    if (category === "home") setCategory("movie");
                  }}
                  className="lb-chip px-3 py-1.5 text-xs font-medium"
                >
                  {opt.label}
                </button>
              ))}
              <span className="font-mono-meta ml-1 hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[10.5px] text-[var(--text-tertiary)] sm:inline-block">
                {sourceBadge}
              </span>
            </div>
          </div>

          {/* Featured Spotlight Banner (Default Home View) */}
          {isDefaultHome && activeBanner ? (
            <section
              aria-label="Featured spotlight"
              className="relative mb-6 flex min-h-[260px] items-end overflow-hidden rounded-[20px] border border-[var(--border-subtle)] p-5 shadow-[inset_0_1px_0_var(--specular-top),0_22px_54px_-22px_rgba(var(--ink-rgb),0.45)] sm:min-h-[310px] sm:p-7"
            >
              <div
                className="absolute inset-0 transition-all duration-500"
                style={{ background: activeBanner.accentGradient }}
              />
              {activeBanner.backdropUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={activeBanner.backdropUrl}
                  alt={activeBanner.title}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover opacity-55"
                />
              ) : null}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(90deg, rgba(16,15,14,0.92) 0%, rgba(16,15,14,0.68) 46%, rgba(16,15,14,0.22) 100%), linear-gradient(180deg, rgba(16,15,14,0.14) 0%, rgba(16,15,14,0.94) 100%)",
                }}
              />

              <div className="relative z-10 max-w-xl text-[#EDEDEA]">
                <span className="mb-2.5 inline-flex items-center rounded-[8px] border border-[#E07048]/40 bg-[#E07048]/20 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#F4A383]">
                  {activeBanner.kind === "movie"
                    ? "Featured Film"
                    : "Featured Series"}
                </span>

                <h1 className="font-editorial text-3xl font-medium leading-[1.08] tracking-tight text-[#F8F7F3] sm:text-4xl">
                  {activeBanner.title}
                </h1>

                <div className="font-mono-meta mt-2 flex flex-wrap items-center gap-2 text-xs text-[#EDEDEA]/80">
                  {activeBanner.releaseYear ? (
                    <span>{activeBanner.releaseYear}</span>
                  ) : null}
                  {activeBanner.rating !== null ? (
                    <>
                      <span>·</span>
                      <span>{activeBanner.rating.toFixed(1)} ★</span>
                    </>
                  ) : null}
                  {activeBanner.genres.length > 0 ? (
                    <>
                      <span>·</span>
                      <span>{activeBanner.genres.join(", ")}</span>
                    </>
                  ) : null}
                </div>

                {activeBanner.summary ? (
                  <p className="mt-2.5 line-clamp-2 text-[13.5px] leading-relaxed text-[#EDEDEA]/85">
                    {activeBanner.summary}
                  </p>
                ) : null}

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link
                    href={`/movies/watch/${activeBanner.kind}/${encodeURIComponent(activeBanner.id)}`}
                    className="btn-paper-primary inline-flex h-10 items-center gap-2 px-4 text-[13px] font-semibold"
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <polygon points="6 4 20 12 6 20 6 4" />
                    </svg>
                    Watch Now
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleToggleBannerWatchlist(activeBanner)}
                    className="inline-flex h-10 items-center rounded-[12px] border border-white/25 bg-white/12 px-4 text-[13px] font-medium text-[#F8F7F3] transition-colors hover:bg-white/20"
                  >
                    {watchlistIds.has(activeBanner.id)
                      ? "✓ In Watchlist"
                      : "+ Watchlist"}
                  </button>
                </div>
              </div>

              {banners.length > 1 ? (
                <div className="absolute bottom-5 right-5 z-10 flex gap-1.5">
                  {banners.map((b, idx) => (
                    <button
                      key={b.id}
                      type="button"
                      aria-label={`Show featured slide ${idx + 1}: ${b.title}`}
                      onClick={() => setBannerIndex(idx)}
                      className={`h-1.5 rounded-[4px] transition-all ${
                        idx === bannerIndex % banners.length
                          ? "w-8 bg-[#E07048]"
                          : "w-5 bg-white/30 hover:bg-white/50"
                      }`}
                    />
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          {apiNotice ? (
            <div
              role="alert"
              className="mb-4 rounded-[12px] border border-[var(--status-warning)]/40 bg-[var(--surface-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
            >
              {apiNotice}
            </div>
          ) : null}

          {/* Genre Shortcut Chips */}
          <div className="mb-6 flex flex-wrap gap-2">
            <button
              type="button"
              data-active={genre === "all"}
              onClick={() => setGenre("all")}
              className="lb-chip px-3 py-1.5 text-xs font-medium"
            >
              All Genres
            </button>
            {feed.genres.map((g) => (
              <button
                key={g}
                type="button"
                data-active={genre === g}
                onClick={() => setGenre(g)}
                className="lb-chip px-3 py-1.5 text-xs font-medium"
              >
                {g}
              </button>
            ))}
          </div>

          {/* Home Horizontal Poster Rails OR Filtered Grid */}
          {isDefaultHome ? (
            <div className="space-y-7">
              {historySummaries.length > 0 ? (
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-editorial text-lg font-medium text-[var(--text-primary)]">
                      Continue Watching
                    </h2>
                    <button
                      type="button"
                      onClick={() => setCategory("history")}
                      className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
                    >
                      More →
                    </button>
                  </div>
                  <div className="no-scrollbar grid auto-cols-[136px] grid-flow-col gap-3.5 overflow-x-auto pb-2 sm:auto-cols-[158px]">
                    {historySummaries.slice(0, 10).map((item) => (
                      <PosterCard
                        key={`cw-${item.id}`}
                        item={item}
                        progressPercent={progressById.get(item.id) ?? 0}
                        isSaved={watchlistIds.has(item.id)}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {feed.sections.map((section) => (
                <section key={section.id}>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-editorial text-lg font-medium text-[var(--text-primary)]">
                      {section.title}
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        setCategory(
                          section.jumpCategory === "all"
                            ? "movie"
                            : section.jumpCategory
                        )
                      }
                      className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
                    >
                      More →
                    </button>
                  </div>
                  <div className="no-scrollbar grid auto-cols-[136px] grid-flow-col gap-3.5 overflow-x-auto pb-2 sm:auto-cols-[158px]">
                    {section.items.map((item) => (
                      <PosterCard
                        key={`${section.id}-${item.id}`}
                        item={item}
                        progressPercent={progressById.get(item.id) ?? 0}
                        isSaved={watchlistIds.has(item.id)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <section>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-editorial text-xl font-medium text-[var(--text-primary)]">
                  {categoryHeading[category]} ({displayedGridItems.length})
                </h2>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
                >
                  Reset Filters
                </button>
              </div>

              {catalogueLoading ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                  {Array.from({ length: 8 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="aspect-[2/3] animate-pulse rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-secondary)]"
                    />
                  ))}
                </div>
              ) : displayedGridItems.length > 0 ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                  {displayedGridItems.map((item) => (
                    <PosterCard
                      key={item.id}
                      item={item}
                      progressPercent={progressById.get(item.id) ?? 0}
                      isSaved={watchlistIds.has(item.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="lb-surface-card p-10 text-center">
                  <p className="text-sm text-[var(--text-secondary)]">
                    {category === "watchlist"
                      ? "Your watchlist is empty. Open any title and tap + Watchlist to save it here."
                      : category === "history"
                      ? "No watch history yet. Play any movie or series and your progress appears here automatically."
                      : "No titles matched your current filters."}
                  </p>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="btn-paper-secondary mt-4 inline-flex h-9 items-center px-4 text-xs font-medium"
                  >
                    Browse All Titles
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
