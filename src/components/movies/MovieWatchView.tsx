"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isFirebaseWebConfigured } from "@/lib/firebase-client";
import {
  LaterboxApiClientError,
  laterboxAuthenticatedFetch,
} from "@/lib/laterbox-api-client";
import {
  DEFAULT_PREFS,
  getPref,
  loadWatchHistory,
  loadWatchlist,
  saveWatchProgress,
  setPref,
  toggleWatchlistItem,
} from "@/lib/laterbox-db";
import {
  getFallbackPlayback,
  parseSubtitleText,
  serializeCuesToVtt,
} from "@/lib/movies-catalogue-fallback";
import {
  getPlaybackAudio,
  getTitleAudio,
  resolveMovieEpisode,
  resolveMovieWatchStart,
} from "@/lib/movie-watch-selection";
import type {
  DubOption,
  MediaDetails,
  PlaybackResolution,
  SubtitleCue,
} from "@/lib/movies-types";

interface MovieWatchViewProps {
  detail: MediaDetails;
  initialPlayback: PlaybackResolution | null;
  needsLiveHydration?: boolean;
}

type PopoverKind = "quality" | "subs" | "dub" | "speed" | null;
type SubSizeOption = "13px" | "15px" | "18px";

function formatClock(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatMbOrGb(mb: number): string {
  if (mb <= 0) return "Adaptive";
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

export function MovieWatchView({
  detail: initialDetail,
  initialPlayback,
  needsLiveHydration = false,
}: MovieWatchViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [detail, setDetail] = useState<MediaDetails>(initialDetail);
  const [seasonNumber, setSeasonNumber] = useState(() => resolveMovieWatchStart(initialDetail)?.seasonNumber ?? 1);
  const [episodeNumber, setEpisodeNumber] = useState(() => resolveMovieWatchStart(initialDetail)?.episodeNumber ?? 1);
  const [playback, setPlayback] = useState<PlaybackResolution | null>(
    initialPlayback
  );
  const [loadingEpisode, setLoadingEpisode] = useState(needsLiveHydration);
  const [streamErrorNotice, setStreamErrorNotice] = useState<string | null>(null);
  const [failedSourceIds, setFailedSourceIds] = useState<Record<string, boolean>>({});

  const [selectedSourceId, setSelectedSourceId] = useState<string>(
    initialPlayback?.sources[0]?.id ?? ""
  );
  const [activeSubLang, setActiveSubLang] = useState<string>(
    initialPlayback?.subtitles[0]?.lang ?? "Off"
  );
  const [remoteVttCues, setRemoteVttCues] = useState<Record<string, SubtitleCue[]>>({});
  const [requestedAudio, setRequestedAudio] = useState(() => getTitleAudio(initialDetail));
  const activeAudio = getPlaybackAudio(playback, requestedAudio, detail.dubOptions);

  // Saved user prefs
  const [speed, setSpeed] = useState<number>(DEFAULT_PREFS.playbackSpeed);
  const [subSize, setSubSize] = useState<SubSizeOption>(DEFAULT_PREFS.subtitleSize);
  const [subOpacity, setSubOpacity] = useState<number>(DEFAULT_PREFS.subtitleOpacity);
  const [ambientGlow, setAmbientGlow] = useState<boolean>(DEFAULT_PREFS.ambientGlow);

  // Player runtime state
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    initialPlayback?.sources[0]?.durationSeconds ?? 600
  );
  const [openPop, setOpenPop] = useState<PopoverKind>(null);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [dlIncludeSubs, setDlIncludeSubs] = useState(true);
  const [isSaved, setIsSaved] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const resumeSeekRef = useRef<number | null>(null);
  const episodeReqSeqRef = useRef(0);
  const episodeAbortRef = useRef<AbortController | null>(null);

  const isEpisodic = detail.kind !== "movie";

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2400);
  }, []);

  // Load saved preferences, watchlist membership, and resume timestamp from IndexedDB
  useEffect(() => {
    let active = true;
    void (async () => {
      const [wl, hist, savedSpeed, savedSize, savedOpacity, savedGlow] =
        await Promise.all([
          loadWatchlist(),
          loadWatchHistory(),
          getPref<number>("playbackSpeed", DEFAULT_PREFS.playbackSpeed),
          getPref<SubSizeOption>("subtitleSize", DEFAULT_PREFS.subtitleSize),
          getPref<number>("subtitleOpacity", DEFAULT_PREFS.subtitleOpacity),
          getPref<boolean>("ambientGlow", DEFAULT_PREFS.ambientGlow),
        ]);
      if (!active) return;
      setIsSaved(wl.some((w) => w.id === initialDetail.id));
      setSpeed(savedSpeed);
      setSubSize(savedSize);
      setSubOpacity(savedOpacity);
      setAmbientGlow(savedGlow);

      const restorePosition = (resolution: PlaybackResolution, position: number | null) => {
        resumeSeekRef.current = position;
        const video = videoRef.current;
        if (position !== null && video?.readyState && video.currentSrc === resolution.sources[0]?.url) {
          video.currentTime = Math.min(position, video.duration || position);
          resumeSeekRef.current = null;
        }
      };
      const prev = hist.find((record) => record.id === initialDetail.id);
      if (needsLiveHydration || isFirebaseWebConfigured()) {
        try {
          const detailRes = await laterboxAuthenticatedFetch(
            `/api/movies/detail/${encodeURIComponent(initialDetail.id)}`
          );
          const resolvedDetail = detailRes.ok
            ? (await detailRes.json()) as MediaDetails
            : initialDetail;
          if (!active) return;
          if (!detailRes.ok && needsLiveHydration) {
            setStreamErrorNotice("Could not load title details right now. Please try again.");
            return;
          }

          const selection = resolveMovieWatchStart(resolvedDetail, prev);
          setDetail(resolvedDetail);
          setRequestedAudio(getTitleAudio(resolvedDetail));
          if (!selection) {
            setPlayback(null);
            setStreamErrorNotice("No episodes are available for this title.");
            return;
          }

          const sp = new URLSearchParams({
            kind: resolvedDetail.kind,
            season: String(selection.seasonNumber),
            episode: String(selection.episodeNumber),
          });
          if (resolvedDetail.detailPath) {
            sp.set("detailPath", resolvedDetail.detailPath);
          }
          const streamRes = await laterboxAuthenticatedFetch(
            `/api/movies/stream/${encodeURIComponent(resolvedDetail.id)}?${sp.toString()}`
          );
          if (streamRes.ok) {
            const livePlay = (await streamRes.json()) as PlaybackResolution;
            if (!active) return;
            restorePosition(livePlay, selection.resumeAt);
            setSeasonNumber(selection.seasonNumber);
            setEpisodeNumber(selection.episodeNumber);
            setPlayback(livePlay);
            setSelectedSourceId(livePlay.sources[0]?.id ?? "");
            setActiveSubLang(livePlay.subtitles[0]?.lang ?? "Off");
            setFailedSourceIds({});
            setStreamErrorNotice(null);
          } else if (active) {
            setPlayback(null);
            setStreamErrorNotice("Playback sources are temporarily unavailable for this title.");
          }
        } catch (err) {
          if (active && err instanceof LaterboxApiClientError) {
            setStreamErrorNotice(err.message);
          }
        } finally {
          if (active) setLoadingEpisode(false);
        }
      } else {
        const first = resolveMovieWatchStart(initialDetail);
        const selection = resolveMovieWatchStart(initialDetail, prev);
        if (!selection) return;
        const changed = selection.seasonNumber !== first?.seasonNumber
          || selection.episodeNumber !== first?.episodeNumber;
        const restored = changed
          ? getFallbackPlayback(initialDetail.id, selection.seasonNumber, selection.episodeNumber)
          : initialPlayback;
        if (!restored) return;
        restorePosition(restored, selection.resumeAt);
        setSeasonNumber(selection.seasonNumber);
        setEpisodeNumber(selection.episodeNumber);
        setPlayback(restored);
        setSelectedSourceId(restored.sources[0]?.id ?? "");
      }
    })();
    return () => {
      active = false;
    };
  }, [initialDetail, initialPlayback, needsLiveHydration]);

  const activeSource = useMemo(() => {
    const list = playback?.sources ?? [];
    return (
      list.find((s) => s.id === selectedSourceId) ?? list[0] ?? null
    );
  }, [playback, selectedSourceId]);

  const activeSubtitleTrack = useMemo(() => {
    if (activeSubLang === "Off") return null;
    return (
      playback?.subtitles.find((s) => s.lang === activeSubLang) ?? null
    );
  }, [playback, activeSubLang]);

  // Fetch remote VTT if track provides a url without preloaded cues
  useEffect(() => {
    if (
      !activeSubtitleTrack ||
      activeSubtitleTrack.cues.length > 0 ||
      !activeSubtitleTrack.url ||
      remoteVttCues[activeSubtitleTrack.id]
    ) {
      return;
    }
    let active = true;
    void (async () => {
      try {
        const res = await fetch(activeSubtitleTrack.url!);
        if (!res.ok) return;
        const txt = await res.text();
        if (!active) return;
        const parsed = parseSubtitleText(txt);
        setRemoteVttCues((prev) => ({
          ...prev,
          [activeSubtitleTrack.id]: parsed,
        }));
      } catch {
        // ignore subtitle fetch error
      }
    })();
    return () => {
      active = false;
    };
  }, [activeSubtitleTrack, remoteVttCues]);

  const activeCueText = useMemo(() => {
    if (!activeSubtitleTrack) return null;
    const cues =
      activeSubtitleTrack.cues.length > 0
        ? activeSubtitleTrack.cues
        : remoteVttCues[activeSubtitleTrack.id] ?? [];
    const hit = cues.find(
      (c) => currentTime >= c.startSec && currentTime <= c.endSec
    );
    return hit?.text ?? null;
  }, [activeSubtitleTrack, remoteVttCues, currentTime]);

  // Keep video playbackRate synced
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  }, [speed, activeSource?.url]);

  // Persist watch progress cleanly
  const persistProgress = useCallback(
    (pos: number, dur: number) => {
      if (pos < 2) return;
      void saveWatchProgress({
        id: detail.id,
        kind: detail.kind,
        title: detail.title,
        posterUrl: detail.posterUrl,
        accentGradient: detail.accentGradient,
        runtimeLabel: detail.runtimeLabel,
        releaseYear: detail.releaseYear,
        rating: detail.rating,
        seasonNumber,
        episodeNumber,
        positionSec: Math.floor(pos),
        durationSec: Math.max(60, Math.floor(dur)),
        updatedAt: Date.now(),
      });
    },
    [detail, seasonNumber, episodeNumber]
  );

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const vid = videoRef.current;
      if (vid && !vid.paused) {
        persistProgress(vid.currentTime, vid.duration || duration);
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [playing, duration, persistProgress]);

  // Switch episode cleanly
  async function handleSelectEpisode(season: number, episode?: number) {
    const selection = resolveMovieEpisode(detail.seasons, season, episode);
    if (!selection) return;
    const { seasonNumber: nextSeason, episodeNumber: nextEp } = selection;
    episodeAbortRef.current?.abort();
    const controller = new AbortController();
    episodeAbortRef.current = controller;
    const seq = ++episodeReqSeqRef.current;

    setSeasonNumber(nextSeason);
    setEpisodeNumber(nextEp);
    setLoadingEpisode(true);
    try {
      const sp = new URLSearchParams({
        kind: detail.kind,
        season: String(nextSeason),
        episode: String(nextEp),
      });
      if (requestedAudio.detailPath) sp.set("detailPath", requestedAudio.detailPath);
      const res = await laterboxAuthenticatedFetch(
        `/api/movies/stream/${encodeURIComponent(requestedAudio.id)}?${sp.toString()}`,
        { signal: controller.signal }
      );
      if (seq !== episodeReqSeqRef.current) return;
      if (res.ok) {
        const next = (await res.json()) as PlaybackResolution;
        if (seq !== episodeReqSeqRef.current) return;
        resumeSeekRef.current = null;
        setPlayback(next);
        setSelectedSourceId(next.sources[0]?.id ?? "");
        setActiveSubLang((lang) => lang === "Off" || next.subtitles.some((track) => track.lang === lang)
          ? lang : next.subtitles[0]?.lang ?? "Off");
        setFailedSourceIds({});
        setStreamErrorNotice(null);
        setCurrentTime(0);
        if (videoRef.current) {
          videoRef.current.currentTime = 0;
        }
        showToast(`Loaded S${nextSeason} · E${nextEp}`);
      } else {
        setPlayback(null);
        setSelectedSourceId("");
        setStreamErrorNotice(`Could not load S${nextSeason} · E${nextEp}. Please try again.`);
      }
    } catch (err) {
      if (seq !== episodeReqSeqRef.current) return;
      if (err instanceof Error && err.name === "AbortError") return;
      if (err instanceof LaterboxApiClientError) {
        setPlayback(null);
        setSelectedSourceId("");
        setStreamErrorNotice(err.message);
      }
    } finally {
      if (seq === episodeReqSeqRef.current) {
        setLoadingEpisode(false);
      }
    }
  }

  async function handleSelectDub(dub: DubOption) {
    setOpenPop(null);
    const targetId = dub.id && dub.id !== "orig" ? dub.id : detail.id;
    const targetPath = dub.detailPath ?? (targetId === detail.id ? detail.detailPath : null);
    if (targetId === requestedAudio.id && !activeAudio.mismatch && playback) {
      return;
    }

    const vid = videoRef.current;
    const prevTime = vid ? vid.currentTime : currentTime;
    const wasPlaying = vid ? !vid.paused : playing;

    episodeAbortRef.current?.abort();
    const controller = new AbortController();
    episodeAbortRef.current = controller;
    const seq = ++episodeReqSeqRef.current;

    setLoadingEpisode(true);
    try {
      const sp = new URLSearchParams({
        kind: detail.kind,
        season: String(seasonNumber),
        episode: String(episodeNumber),
      });
      if (targetPath) sp.set("detailPath", targetPath);
      const res = await laterboxAuthenticatedFetch(
        `/api/movies/stream/${encodeURIComponent(targetId)}?${sp.toString()}`,
        { signal: controller.signal }
      );
      if (seq !== episodeReqSeqRef.current) return;
      if (res.ok) {
        const next = (await res.json()) as PlaybackResolution;
        if (seq !== episodeReqSeqRef.current) return;
        const requested = { id: targetId, label: dub.label, detailPath: targetPath };
        const resolvedAudio = getPlaybackAudio(next, requested, detail.dubOptions);
        const sameSource = next.sources[0]?.url === vid?.currentSrc;
        resumeSeekRef.current = sameSource ? null : prevTime;
        setRequestedAudio(requested);
        setPlayback(next);
        setSelectedSourceId(next.sources[0]?.id ?? "");
        setActiveSubLang((lang) => lang === "Off" || next.subtitles.some((track) => track.lang === lang)
          ? lang : next.subtitles[0]?.lang ?? "Off");
        setFailedSourceIds({});
        setStreamErrorNotice(null);
        if (!resolvedAudio.mismatch) showToast(`Audio track: ${resolvedAudio.label}`);
        if (wasPlaying) {
          window.setTimeout(() => {
            void videoRef.current?.play().catch(() => {});
          }, 150);
        }
      } else {
        showToast(`Could not switch audio to ${dub.label}`);
      }
    } catch (err) {
      if (seq !== episodeReqSeqRef.current) return;
      if (err instanceof Error && err.name === "AbortError") return;
      showToast(
        err instanceof LaterboxApiClientError
          ? err.message
          : `Could not switch audio to ${dub.label}`
      );
    } finally {
      if (seq === episodeReqSeqRef.current) {
        setLoadingEpisode(false);
      }
    }
  }

  function handleQualityChange(sourceId: string) {
    const vid = videoRef.current;
    const prevTime = vid ? vid.currentTime : currentTime;
    const wasPlaying = vid ? !vid.paused : playing;
    setSelectedSourceId(sourceId);
    setOpenPop(null);
    resumeSeekRef.current = prevTime;
    if (wasPlaying) {
      window.setTimeout(() => {
        void videoRef.current?.play().catch(() => {});
      }, 120);
    }
  }

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().catch(() => {});
    } else {
      vid.pause();
      persistProgress(vid.currentTime, vid.duration || duration);
    }
  }, [duration, persistProgress]);

  const seekBy = useCallback(
    (delta: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      const next = Math.max(0, Math.min(vid.duration || duration, vid.currentTime + delta));
      vid.currentTime = next;
      setCurrentTime(next);
    },
    [duration]
  );

  const toggleFullscreen = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void stage.requestFullscreen().catch(() => {});
    }
  }, []);

  async function togglePiP() {
    const vid = videoRef.current;
    if (!vid || typeof document === "undefined") return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if ("requestPictureInPicture" in vid) {
        await vid.requestPictureInPicture();
      } else {
        showToast("Picture-in-Picture is unavailable in this browser");
      }
    } catch {
      showToast("Picture-in-Picture could not start yet");
    }
  }

  // Keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === " " || e.key.toLowerCase() === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekBy(10);
      } else if (e.key.toLowerCase() === "m") {
        setMuted((prev) => {
          const next = !prev;
          if (videoRef.current) videoRef.current.muted = next;
          return next;
        });
      } else if (e.key.toLowerCase() === "f") {
        toggleFullscreen();
      } else if (e.key === "Escape") {
        setOpenPop(null);
        setDownloadModalOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, seekBy, toggleFullscreen]);

  function triggerDeviceDownload(sourceUrl: string, filename: string) {
    const link = document.createElement("a");
    link.href = sourceUrl;
    link.download = filename;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.referrerPolicy = "no-referrer";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    if (dlIncludeSubs && activeSubtitleTrack) {
      if (activeSubtitleTrack.url) {
        const subLink = document.createElement("a");
        subLink.href = activeSubtitleTrack.url;
        subLink.download = `${detail.id}_${activeSubtitleTrack.lang}.srt`;
        subLink.target = "_blank";
        subLink.rel = "noopener noreferrer";
        document.body.appendChild(subLink);
        subLink.click();
        document.body.removeChild(subLink);
      } else if (activeSubtitleTrack.cues.length > 0) {
        const vttText = serializeCuesToVtt(activeSubtitleTrack.cues);
        const blob = new Blob([vttText], { type: "text/vtt;charset=utf-8" });
        const blobUrl = URL.createObjectURL(blob);
        const subLink = document.createElement("a");
        subLink.href = blobUrl;
        subLink.download = `${detail.id}_${activeSubtitleTrack.lang}.vtt`;
        document.body.appendChild(subLink);
        subLink.click();
        document.body.removeChild(subLink);
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
      }
    }

    setDownloadModalOpen(false);
    showToast(`Starting download: ${filename}`);
  }

  const introWin = playback?.introWindow ?? detail.introWindow;
  const recapWin = playback?.recapWindow ?? detail.recapWindow;
  const showSkipIntro =
    introWin !== null &&
    currentTime >= introWin.startSec &&
    currentTime < introWin.endSec;
  const showSkipRecap =
    !showSkipIntro &&
    recapWin !== null &&
    currentTime >= recapWin.startSec &&
    currentTime < recapWin.endSec;

  const activeSeasonObj =
    detail.seasons.find((s) => s.seasonNumber === seasonNumber) ??
    detail.seasons[0] ??
    null;

  const headingSuffix = isEpisodic
    ? ` — S${seasonNumber} · E${episodeNumber}`
    : "";

  const intentKind = detail.kind === "movie" ? "movie" : "series";
  const intentPath =
    detail.providerId === "ia"
      ? `${intentKind}/ia/${encodeURIComponent(detail.id)}`
      : `${intentKind}/${encodeURIComponent(detail.id)}`;
  const androidIntent = `intent://laterbox.xyz/${intentPath}#Intent;scheme=https;package=com.laterbox.app;end`;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-24 sm:px-6 lg:pt-28">
      {toastMsg ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-[12px] border border-[var(--accent-primary)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] shadow-xl"
        >
          {toastMsg}
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/movies"
          className="btn-paper-secondary inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-medium"
        >
          ← Back to Movies &amp; TV
        </Link>

        {playback?.notice ? (
          <span className="font-mono-meta rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]">
            {playback.sourceBadge} · In-Browser Stream
          </span>
        ) : null}
      </div>

      {/* Android-Parity Cinema Video Player */}
      <div
        ref={stageRef}
        className="relative aspect-video w-full overflow-hidden rounded-[20px] border border-white/12 bg-[#0D0D0C] text-[#EDEDEA] transition-shadow duration-300"
        style={{
          boxShadow: ambientGlow
            ? "0 28px 70px -18px rgba(0,0,0,0.65), 0 0 68px -18px rgba(var(--glow-rgb), 0.34)"
            : "0 20px 50px -18px rgba(0,0,0,0.55)",
        }}
      >
        {activeSource && !streamErrorNotice ? (
          <video
            ref={videoRef}
            key={activeSource.url}
            src={activeSource.url}
            playsInline
            muted={muted}
            preload="metadata"
            // @ts-expect-error React 19 video referrerPolicy attribute
            referrerPolicy="no-referrer"
            onClick={togglePlay}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => {
              const allSources = playback?.sources ?? [];
              const nextFailed = {
                ...failedSourceIds,
                [activeSource.id]: true,
              };
              setFailedSourceIds(nextFailed);
              const fallbackCandidate = allSources.find(
                (s) => !nextFailed[s.id] && s.format === "MP4"
              );
              if (fallbackCandidate) {
                setSelectedSourceId(fallbackCandidate.id);
                return;
              }
              setPlaying(false);
              setStreamErrorNotice(
                activeSource.requiresCustomHeaders
                  ? `Direct browser playback rejected by upstream CDN (requires non-browser headers: ${(activeSource.requiredHeaderKeys ?? []).join(", ")}).`
                  : "Direct browser playback was throttled or rejected by the upstream video CDN (HTTP 428/429/403)."
              );
            }}
            onLoadedMetadata={(e) => {
              const vid = e.currentTarget;
              if (Number.isFinite(vid.duration) && vid.duration > 0) {
                setDuration(vid.duration);
              }
              vid.playbackRate = speed;
              if (resumeSeekRef.current !== null) {
                vid.currentTime = Math.min(
                  resumeSeekRef.current,
                  Math.max(0, (vid.duration || duration) - 2)
                );
                resumeSeekRef.current = null;
              }
            }}
            onTimeUpdate={(e) => {
              setCurrentTime(e.currentTarget.currentTime);
            }}
            className="h-full w-full cursor-pointer object-contain"
          />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center p-6 text-center"
            style={{ background: detail.accentGradient }}
          >
            <div className="max-w-md">
              <p className="font-editorial text-2xl text-[#F8F7F3]">
                {detail.title}
                {headingSuffix}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-white/80">
                {loadingEpisode
                  ? "Resolving verified guest stream..."
                  : streamErrorNotice ||
                    "Playback stream unavailable right now."}
              </p>
              {streamErrorNotice ? (
                <a
                  href={androidIntent}
                  className="btn-paper-primary mt-4 inline-flex h-9 items-center px-4 text-xs font-semibold"
                >
                  Open in Laterbox Android App ↗
                </a>
              ) : null}
            </div>
          </div>
        )}

        {/* Top Player HUD */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 px-4 py-3.5"
          style={{
            background:
              "linear-gradient(180deg, rgba(0,0,0,0.78) 0%, transparent 100%)",
          }}
        >
          <div className="min-w-0 truncate text-[13px] font-semibold text-[#F8F7F3]">
            {detail.title}
            {headingSuffix}
          </div>
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const next = !ambientGlow;
                setAmbientGlow(next);
                void setPref("ambientGlow", next);
              }}
              className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-[11.5px] font-medium text-[#EDEDEA] hover:bg-white/20"
            >
              Ambient Glow: {ambientGlow ? "On" : "Off"}
            </button>
            <button
              type="button"
              onClick={() => setDownloadModalOpen(true)}
              className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-[11.5px] font-medium text-[#EDEDEA] hover:bg-white/20"
            >
              Download
            </button>
          </div>
        </div>

        {/* Center Play Affordance when paused */}
        {!playing && activeSource ? (
          <button
            type="button"
            aria-label="Play video"
            onClick={togglePlay}
            className="absolute left-1/2 top-1/2 z-10 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[16px] border border-white/25 bg-black/60 text-white backdrop-blur-xs transition-transform hover:scale-105"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <polygon points="6 4 20 12 6 20 6 4" />
            </svg>
          </button>
        ) : null}

        {/* Live Subtitle Overlay */}
        {activeCueText && activeSubLang !== "Off" ? (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-24 z-10 flex justify-center px-6"
          >
            <span
              className="max-w-2xl rounded-[8px] px-3 py-1 text-center font-medium text-[#F8F7F3] shadow-md"
              style={{
                fontSize: subSize,
                backgroundColor: `rgba(0, 0, 0, ${(subOpacity / 100).toFixed(2)})`,
              }}
            >
              {activeCueText}
            </span>
          </div>
        ) : null}

        {/* Skip Intro / Recap Squircle */}
        {showSkipIntro && introWin ? (
          <button
            type="button"
            onClick={() => {
              if (videoRef.current) videoRef.current.currentTime = introWin.endSec;
              setCurrentTime(introWin.endSec);
              showToast("Skipped intro");
            }}
            className="absolute bottom-24 right-4 z-20 rounded-[12px] border border-white/30 bg-[#141413]/90 px-3.5 py-1.5 text-xs font-semibold text-[#F8F7F3] backdrop-blur-xs hover:border-[#E07048] hover:text-[#F4A383]"
          >
            Skip Intro →
          </button>
        ) : showSkipRecap && recapWin ? (
          <button
            type="button"
            onClick={() => {
              if (videoRef.current) videoRef.current.currentTime = recapWin.endSec;
              setCurrentTime(recapWin.endSec);
              showToast("Skipped recap");
            }}
            className="absolute bottom-24 right-4 z-20 rounded-[12px] border border-white/30 bg-[#141413]/90 px-3.5 py-1.5 text-xs font-semibold text-[#F8F7F3] backdrop-blur-xs hover:border-[#E07048] hover:text-[#F4A383]"
          >
            Skip Recap →
          </button>
        ) : null}

        {/* Bottom Controls */}
        <div
          className="absolute inset-x-0 bottom-0 z-10 px-4 pb-3.5 pt-8"
          style={{
            background:
              "linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.88) 45%, rgba(0,0,0,0.96) 100%)",
          }}
        >
          <div className="mb-2 flex items-center gap-2.5">
            <span className="font-mono-meta text-[11px] text-[#EDEDEA]">
              {formatClock(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Seek timeline"
              min={0}
              max={Math.max(1, Math.floor(duration))}
              value={Math.min(Math.floor(currentTime), Math.floor(duration))}
              onChange={(e) => {
                const next = Number(e.target.value);
                setCurrentTime(next);
                if (videoRef.current) videoRef.current.currentTime = next;
              }}
              className="flex-1 cursor-pointer accent-[#E07048]"
            />
            <span className="font-mono-meta text-[11px] text-[#EDEDEA]/80">
              {formatClock(duration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlay}
                className="rounded-[10px] border border-[#EB815A] bg-[#E07048] px-3 py-1 text-xs font-semibold text-white"
              >
                {playing ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                onClick={() => seekBy(-10)}
                className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-[#EDEDEA] hover:bg-white/20"
              >
                -10s
              </button>
              <button
                type="button"
                onClick={() => seekBy(10)}
                className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-[#EDEDEA] hover:bg-white/20"
              >
                +10s
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  if (videoRef.current) videoRef.current.muted = next;
                }}
                className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-[#EDEDEA] hover:bg-white/20"
              >
                {muted ? "Muted" : "Audio"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setOpenPop((p) => (p === "quality" ? null : "quality"))
                }
                className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-[#EDEDEA] hover:bg-white/20"
              >
                Quality: {activeSource?.qualityLabel ?? "HD"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setOpenPop((p) => (p === "subs" ? null : "subs"))
                }
                className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-[#EDEDEA] hover:bg-white/20"
              >
                Captions: {activeSubLang}
              </button>
              <button
                type="button"
                onClick={() => setOpenPop((p) => (p === "dub" ? null : "dub"))}
                className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-[#EDEDEA] hover:bg-white/20"
              >
                Dub: {activeAudio.label}
              </button>
              <button
                type="button"
                onClick={() =>
                  setOpenPop((p) => (p === "speed" ? null : "speed"))
                }
                className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-[#EDEDEA] hover:bg-white/20"
              >
                {speed}x
              </button>
              <button
                type="button"
                onClick={() => void togglePiP()}
                className="hidden rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-[#EDEDEA] hover:bg-white/20 sm:inline-block"
              >
                PiP
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="rounded-[10px] border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-[#EDEDEA] hover:bg-white/20"
              >
                Fullscreen
              </button>
            </div>
          </div>
        </div>

        {/* Player Settings Popovers */}
        {openPop === "quality" ? (
          <div className="absolute bottom-16 right-4 z-30 w-64 rounded-[16px] border border-[#3A3936] bg-[#1C1C1B] p-3 text-[#EDEDEA] shadow-2xl">
            <p className="mb-2 text-xs font-semibold">Stream Quality</p>
            <div className="flex flex-col gap-1.5">
              {(playback?.sources ?? []).map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => handleQualityChange(src.id)}
                  className={`flex items-center justify-between rounded-[10px] border px-3 py-1.5 text-xs ${
                    src.id === activeSource?.id
                      ? "border-[#EB815A] bg-[#E07048] font-semibold text-white"
                      : "border-[#282826] bg-[#242422] text-[#EDEDEA] hover:border-[#3A3936]"
                  }`}
                >
                  <span>
                    {src.qualityLabel} ({src.format})
                  </span>
                  <span className="font-mono-meta text-[11px] opacity-85">
                    {formatMbOrGb(src.sizeMb)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {openPop === "subs" ? (
          <div className="absolute bottom-16 right-4 z-30 w-64 rounded-[16px] border border-[#3A3936] bg-[#1C1C1B] p-3 text-[#EDEDEA] shadow-2xl">
            <p className="mb-2 text-xs font-semibold">Subtitles &amp; Styler</p>
            <div className="mb-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveSubLang("Off")}
                className={`rounded-[10px] border px-2.5 py-1 text-xs ${
                  activeSubLang === "Off"
                    ? "border-[#EB815A] bg-[#E07048] font-semibold text-white"
                    : "border-[#282826] bg-[#242422] text-[#9E9C96]"
                }`}
              >
                Off
              </button>
              {(playback?.subtitles ?? []).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setActiveSubLang(sub.lang)}
                  className={`rounded-[10px] border px-2.5 py-1 text-xs ${
                    activeSubLang === sub.lang
                      ? "border-[#EB815A] bg-[#E07048] font-semibold text-white"
                      : "border-[#282826] bg-[#242422] text-[#9E9C96]"
                  }`}
                >
                  {sub.lang}
                </button>
              ))}
            </div>
            <p className="mb-1 text-[11px] text-[#9E9C96]">Text Size</p>
            <div className="mb-3 flex gap-1.5">
              {(
                [
                  ["13px", "Small"],
                  ["15px", "Medium"],
                  ["18px", "Large"],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setSubSize(val);
                    void setPref("subtitleSize", val);
                  }}
                  className={`rounded-[10px] border px-2.5 py-1 text-xs ${
                    subSize === val
                      ? "border-[#EB815A] bg-[#E07048] font-semibold text-white"
                      : "border-[#282826] bg-[#242422] text-[#9E9C96]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <p className="mb-1 text-[11px] text-[#9E9C96]">
              Backdrop Opacity ({subOpacity}%)
            </p>
            <input
              type="range"
              min={0}
              max={90}
              value={subOpacity}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSubOpacity(v);
                void setPref("subtitleOpacity", v);
              }}
              className="w-full accent-[#E07048]"
            />
          </div>
        ) : null}

        {openPop === "dub" ? (
          <div className="absolute bottom-16 right-4 z-30 w-60 rounded-[16px] border border-[#3A3936] bg-[#1C1C1B] p-3 text-[#EDEDEA] shadow-2xl">
            <p className="mb-2 text-xs font-semibold">Audio Dubs</p>
            <div className="flex flex-col gap-1.5">
              {(detail.dubOptions.length > 0 ? detail.dubOptions : playback?.dubs ?? []).map((dub) => (
                <button
                  key={`${dub.id}-${dub.label}`}
                  type="button"
                  onClick={() => void handleSelectDub(dub)}
                  className={`rounded-[10px] border px-3 py-1.5 text-left text-xs ${
                    activeAudio.subjectId === (dub.id === "orig" ? detail.id : dub.id)
                      ? "border-[#EB815A] bg-[#E07048] font-semibold text-white"
                      : "border-[#282826] bg-[#242422] text-[#EDEDEA]"
                  }`}
                >
                  {dub.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {openPop === "speed" ? (
          <div className="absolute bottom-16 right-4 z-30 w-60 rounded-[16px] border border-[#3A3936] bg-[#1C1C1B] p-3 text-[#EDEDEA] shadow-2xl">
            <p className="mb-2 text-xs font-semibold">Playback Speed</p>
            <div className="flex flex-wrap gap-1.5">
              {[0.75, 1, 1.25, 1.5, 2].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    setSpeed(sp);
                    void setPref("playbackSpeed", sp);
                    setOpenPop(null);
                  }}
                  className={`rounded-[10px] border px-2.5 py-1 text-xs ${
                    speed === sp
                      ? "border-[#EB815A] bg-[#E07048] font-semibold text-white"
                      : "border-[#282826] bg-[#242422] text-[#9E9C96]"
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {playback && activeAudio.mismatch ? (
        <p role="status" className="mt-2 text-sm text-[var(--text-secondary)]">
          The requested audio ({requestedAudio.label}) is unavailable. Playing {activeAudio.label}.
        </p>
      ) : null}

      {/* Details & Episodes Two-Column Grid */}
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_0.9fr]">
        <div className="lb-surface-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-editorial text-2xl font-medium tracking-tight text-[var(--text-primary)] sm:text-3xl">
                {detail.title}
              </h1>
              <p className="font-mono-meta mt-1 text-xs text-[var(--text-secondary)]">
                {detail.releaseYear ?? "—"} ·{" "}
                {detail.rating !== null ? `${detail.rating.toFixed(1)} ★ · ` : ""}
                {detail.runtimeLabel}
                {detail.genres.length > 0
                  ? ` · ${detail.genres.join(", ")}`
                  : ""}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDownloadModalOpen(true)}
                className="btn-paper-primary inline-flex h-10 items-center gap-2 px-4 text-[13px] font-semibold"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path
                    d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Download to Device
              </button>

              <button
                type="button"
                onClick={async () => {
                  const res = await toggleWatchlistItem(detail);
                  setIsSaved(res.saved);
                  showToast(
                    res.saved ? "Saved to Watchlist" : "Removed from Watchlist"
                  );
                }}
                className="btn-paper-secondary inline-flex h-10 items-center px-3.5 text-[13px] font-medium"
              >
                {isSaved ? "✓ In Watchlist" : "+ Watchlist"}
              </button>

              <a
                href={androidIntent}
                className="btn-paper-secondary inline-flex h-10 items-center px-3.5 text-[13px] font-medium"
              >
                Open in App ↗
              </a>
            </div>
          </div>

          {detail.summary ? (
            <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
              {detail.summary}
            </p>
          ) : null}

          {detail.cast.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {detail.cast.map((person) => (
                <span
                  key={person}
                  className="rounded-[8px] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]"
                >
                  {person}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div className="lb-surface-card p-5 sm:p-6">
          {isEpisodic && detail.seasons.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Seasons &amp; Episodes
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {detail.seasons.map((s) => (
                    <button
                      key={s.seasonNumber}
                      type="button"
                      data-active={seasonNumber === s.seasonNumber}
                      onClick={() =>
                        void handleSelectEpisode(s.seasonNumber)
                      }
                      className="lb-chip px-2.5 py-1 text-xs font-medium"
                    >
                      S{s.seasonNumber}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(activeSeasonObj?.episodes ?? []).map((ep) => {
                  const active =
                    ep.seasonNumber === seasonNumber &&
                    ep.episodeNumber === episodeNumber;
                  return (
                    <button
                      key={`${ep.seasonNumber}-${ep.episodeNumber}`}
                      type="button"
                      onClick={() =>
                        void handleSelectEpisode(
                          ep.seasonNumber,
                          ep.episodeNumber
                        )
                      }
                      className={`rounded-[12px] border p-2.5 text-left transition-colors ${
                        active
                          ? "border-[var(--accent-primary)] bg-[var(--accent-container)] text-[var(--accent-primary)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="text-xs font-semibold">
                        Ep {ep.episodeNumber}
                      </div>
                      <div className="font-mono-meta text-[10.5px] text-[var(--text-secondary)]">
                        {formatMbOrGb(ep.sizeMb)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Movie File Details
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                Full feature playback ready inside your browser, with direct MP4
                downloads up to{" "}
                {playback?.sources[0]?.qualityLabel ?? "1080p"} and optional
                `.vtt` subtitles.
              </p>
              <button
                type="button"
                onClick={() => setDownloadModalOpen(true)}
                className="btn-paper-secondary mt-4 inline-flex h-9 items-center px-3.5 text-xs font-medium"
              >
                Choose Download Quality ({playback?.sources.length ?? 0})
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Direct Download to Device Modal */}
      {downloadModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Download to Device"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDownloadModalOpen(false);
          }}
        >
          <div className="surface-elevated w-full max-w-md rounded-[22px] border border-[var(--border-strong)] p-5 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-editorial text-xl font-medium text-[var(--text-primary)]">
                Download to Device
              </h3>
              <button
                type="button"
                onClick={() => setDownloadModalOpen(false)}
                className="lb-chip px-2.5 py-1 text-xs font-medium"
              >
                Close
              </button>
            </div>

            <p className="mb-3 text-xs text-[var(--text-secondary)]">
              Save &ldquo;{detail.title}
              {headingSuffix}&rdquo; directly to your device storage:
            </p>

            <div className="flex flex-col gap-2">
              {(playback?.sources ?? []).map((src) => {
                const fileExt = src.format.toLowerCase();
                const filename = `${detail.title.replace(/[^A-Za-z0-9_-]+/g, "_")}${
                  isEpisodic ? `_S${seasonNumber}E${episodeNumber}` : ""
                }_${src.qualityLabel}.${fileExt}`;
                return (
                  <button
                    key={`dl-${src.id}`}
                    type="button"
                    onClick={() =>
                      triggerDeviceDownload(src.downloadUrl, filename)
                    }
                    className="btn-paper-secondary flex w-full items-center justify-between px-4 py-3 text-xs font-medium"
                  >
                    <span>
                      <strong>{src.qualityLabel}</strong>{" "}
                      <span className="text-[var(--text-secondary)]">
                        ({src.format}
                        {src.codec ? ` · ${src.codec}` : ""})
                      </span>
                    </span>
                    <span className="font-mono-meta font-semibold text-[var(--accent-primary)]">
                      {formatMbOrGb(src.sizeMb)} ↓
                    </span>
                  </button>
                );
              })}
            </div>

            {activeSubtitleTrack ? (
              <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={dlIncludeSubs}
                  onChange={(e) => setDlIncludeSubs(e.target.checked)}
                  className="accent-[#E07048]"
                />
                <span>
                  Also download {activeSubtitleTrack.label} subtitles (.vtt)
                </span>
              </label>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
