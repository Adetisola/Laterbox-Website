"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AnalyticsInstallPoint,
  AnalyticsInstallsHistory,
  AnalyticsInstallsRange,
} from "@/lib/control-centre/types";
import {
  formatDateTime,
  formatUtcCalendarDate,
  formatUtcCalendarShortDate,
} from "@/lib/control-centre/format-datetime";
import { resolveInitialChartPageIndex } from "@/lib/control-centre/analytics-status";

const RANGE_OPTIONS: ReadonlyArray<{
  value: AnalyticsInstallsRange;
  label: string;
}> = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "all", label: "All" },
];

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function parseDayKeyUtc(dayKey: string): Date | null {
  const match = dayKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function getTodayAndYesterdayUtcKeys(referenceIso?: string | null): {
  todayKey: string;
  yesterdayKey: string;
} {
  const base = referenceIso ? new Date(referenceIso) : new Date();
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const todayUtc = Date.UTC(safeBase.getUTCFullYear(), safeBase.getUTCMonth(), safeBase.getUTCDate());
  const formatKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return {
    todayKey: formatKey(todayUtc),
    yesterdayKey: formatKey(todayUtc - 86_400_000),
  };
}

function buildWeekPages(
  points: AnalyticsInstallPoint[],
  windowSize = 7
): AnalyticsInstallPoint[][] {
  if (points.length === 0) return [];
  const pages: AnalyticsInstallPoint[][] = [];
  for (let end = points.length; end > 0; end -= windowSize) {
    const start = Math.max(0, end - windowSize);
    pages.unshift(points.slice(start, end));
  }
  return pages;
}

function formatWindowSpan(page: AnalyticsInstallPoint[]): string {
  if (page.length === 0) return "—";
  const first = page[0];
  const last = page[page.length - 1];
  if (first.day === last.day) {
    return formatUtcCalendarDate(first.timestampIso);
  }
  const firstShort = formatUtcCalendarShortDate(first.timestampIso);
  const lastFull = formatUtcCalendarDate(last.timestampIso);
  return `${firstShort} – ${lastFull}`;
}

function formatAxisLabel(
  point: AnalyticsInstallPoint,
  todayKey: string,
  yesterdayKey: string
): { primary: string; secondary: string } {
  const dt = parseDayKeyUtc(point.day);
  const dayNum = dt ? String(dt.getUTCDate()) : "";
  if (point.day === todayKey) {
    return { primary: "Today (UTC)", secondary: dayNum };
  }
  if (point.day === yesterdayKey) {
    return { primary: "Yest", secondary: dayNum };
  }
  return {
    primary: dt ? SHORT_WEEKDAYS[dt.getUTCDay()] : point.day.slice(5),
    secondary: dayNum,
  };
}

function formatInstallCountPhrase(count: number): string {
  const formatted = count.toLocaleString("en-US");
  return count === 1 ? `${formatted} new install` : `${formatted} new installs`;
}

export interface MiniDailyInstallsSparklineProps {
  points?: AnalyticsInstallPoint[] | null;
  loading?: boolean;
  onExpand: () => void;
}

/**
 * Compact 4-day daily installs bar chart for the Overview KPI card, with a
 * subtle 5th older day peeking on the left under a gradient fade.
 */
export function MiniDailyInstallsSparkline({
  points,
  loading = false,
  onExpand,
}: MiniDailyInstallsSparklineProps) {
  const recentFive = useMemo(() => {
    const safe = points ?? [];
    if (safe.length === 0) return [];
    return safe.slice(-5);
  }, [points]);

  const hasPeekingFifth = recentFive.length === 5;
  const visibleFour = hasPeekingFifth ? recentFive.slice(1) : recentFive;
  const maxVisible = Math.max(1, ...visibleFour.map((p) => Math.max(0, p.count)));

  // Pad to 4 placeholder bars during initial loading so card geometry stays steady
  const renderBars = useMemo(() => {
    if (recentFive.length > 0) {
      return recentFive.map((point, idx) => ({
        key: point.day,
        count: Math.max(0, point.count),
        isPeeking: hasPeekingFifth && idx === 0,
        isLatest: idx === recentFive.length - 1,
        label: formatUtcCalendarDate(point.timestampIso),
      }));
    }
    return [0, 1, 2, 3, 4].map((idx) => ({
      key: `placeholder-${idx}`,
      count: 0,
      isPeeking: idx === 0,
      isLatest: idx === 4,
      label: "",
    }));
  }, [hasPeekingFifth, recentFive]);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onExpand();
      }}
      aria-label="Expand daily installations chart"
      title="Expand daily installations chart"
      className="group relative flex h-12 w-[92px] sm:w-[100px] shrink-0 items-end justify-end overflow-hidden rounded-lg px-1.5 py-1 transition-colors hover:bg-[var(--surface-secondary)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
    >
      {/* Left gradient fade smoothly dissolving the peeking 5th bar into card background */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-[var(--surface-primary)] via-[var(--surface-primary)]/75 to-transparent transition-opacity group-hover:opacity-80"
      />
      <span className="relative z-0 flex h-full w-full items-end justify-end gap-[5px]">
        {renderBars.map((bar) => {
          const isEmptyData = recentFive.length === 0;
          const heightPct = isEmptyData
            ? loading
              ? 35
              : 6
            : bar.count <= 0
            ? 0
            : Math.min(100, Math.max(18, Math.round((bar.count / maxVisible) * 100)));

          return (
            <span
              key={bar.key}
              className="flex h-full w-[13px] shrink-0 items-end justify-center"
            >
              <span
                className={`block w-full rounded-t-[3px] transition-all duration-300 ${
                  isEmptyData
                    ? loading
                      ? "bg-[var(--border-subtle)] animate-pulse"
                      : "bg-[var(--border-subtle)]"
                    : bar.count <= 0
                    ? "bg-[var(--border-strong)]/60"
                    : bar.isLatest
                    ? "bg-[var(--accent-primary)] group-hover:bg-[var(--accent-hover)]"
                    : bar.isPeeking
                    ? "bg-[var(--accent-primary)]/40"
                    : "bg-[var(--accent-primary)]/55 group-hover:bg-[var(--accent-primary)]/70"
                }`}
                style={{
                  height: bar.count <= 0 && !isEmptyData ? "2px" : `${heightPct}%`,
                }}
              />
            </span>
          );
        })}
      </span>
    </button>
  );
}

export interface DailyInstallsChartProps {
  data: AnalyticsInstallsHistory | null;
  range: AnalyticsInstallsRange;
  loading: boolean;
  error: string | null;
  onRangeChange: (next: AnalyticsInstallsRange) => void;
  onRefresh?: () => void;
  compact?: boolean;
}

/**
 * Full interactive Daily Installations Bar Chart with 7D / 30D / 90D / All toggles
 * and a swipeable 7-day window viewport auto-scaled to each visible week.
 */
export function DailyInstallsChart({
  data,
  range,
  loading,
  error,
  onRangeChange,
  onRefresh,
  compact = false,
}: DailyInstallsChartProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastProgrammaticPageKeyRef = useRef<string>("");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);

  const matchingData = data?.range === range ? data : null;
  const pages = useMemo(() => buildWeekPages(matchingData?.points ?? [], 7), [matchingData]);
  const totalPages = pages.length;
  const clampedPageIndex = totalPages > 0 ? Math.min(activePageIndex, totalPages - 1) : 0;
  const activePage = useMemo(
    () => pages[clampedPageIndex] ?? [],
    [pages, clampedPageIndex]
  );

  const { todayKey, yesterdayKey } = useMemo(
    () => getTodayAndYesterdayUtcKeys(matchingData?.generatedAt),
    [matchingData]
  );

  // When range or dataset length changes, jump cleanly to the newest (rightmost) 7-day window,
  // or to the previous 7-day window only when an active step-back targets this range.
  const pendingStepBackRef = useRef<AnalyticsInstallsRange | null>(null);
  const datasetResetKey = `${range}:${matchingData?.endDay ?? ""}:${totalPages}`;
  useEffect(() => {
    if (pendingStepBackRef.current && pendingStepBackRef.current !== range) {
      pendingStepBackRef.current = null;
    }
    const el = scrollRef.current;
    if (!el || totalPages === 0) return;
    if (lastProgrammaticPageKeyRef.current === datasetResetKey) return;
    lastProgrammaticPageKeyRef.current = datasetResetKey;

    const { targetIndex, shouldStepBack, nextPendingStepBackRange } =
      resolveInitialChartPageIndex({
        range,
        totalPages,
        pendingStepBackRange: pendingStepBackRef.current,
      });
    pendingStepBackRef.current = nextPendingStepBackRange;
    const raf = window.requestAnimationFrame(() => {
      el.scrollTo({
        left: shouldStepBack ? targetIndex * el.clientWidth : el.scrollWidth,
        behavior: "auto",
      });
      setActivePageIndex(targetIndex);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [datasetResetKey, range, totalPages]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || el.clientWidth <= 0 || totalPages === 0) return;
    const nextIdx = Math.max(
      0,
      Math.min(totalPages - 1, Math.round(el.scrollLeft / el.clientWidth))
    );
    setActivePageIndex((prev) => (prev === nextIdx ? prev : nextIdx));
  }, [totalPages]);

  const scrollToPage = useCallback(
    (index: number) => {
      const el = scrollRef.current;
      if (!el || totalPages === 0) return;
      const safeIdx = Math.max(0, Math.min(totalPages - 1, index));
      setActivePageIndex(safeIdx);
      el.scrollTo({ left: safeIdx * el.clientWidth, behavior: "smooth" });
    },
    [totalPages]
  );

  const handleStepBack = useCallback(() => {
    if (clampedPageIndex > 0) {
      pendingStepBackRef.current = null;
      scrollToPage(clampedPageIndex - 1);
    } else if (range === "7d") {
      // Gracefully expand to 30d and land on the previous 7-day window once 30d data loads.
      pendingStepBackRef.current = "30d";
      onRangeChange("30d");
    }
  }, [clampedPageIndex, onRangeChange, range, scrollToPage]);

  const handleStepForward = useCallback(() => {
    pendingStepBackRef.current = null;
    if (clampedPageIndex < totalPages - 1) {
      scrollToPage(clampedPageIndex + 1);
    }
  }, [clampedPageIndex, scrollToPage, totalPages]);

  const selectedPoint = useMemo(() => {
    if (!selectedDay) return null;
    return activePage.find((p) => p.day === selectedDay) ?? null;
  }, [activePage, selectedDay]);

  const peakLabel = useMemo(() => {
    if (!matchingData?.peakDay || matchingData.peakCount <= 0) return "—";
    const dt = parseDayKeyUtc(matchingData.peakDay);
    if (!dt) return `${matchingData.peakCount.toLocaleString("en-US")}`;
    return `${matchingData.peakCount.toLocaleString("en-US")} (${formatUtcCalendarShortDate(dt.toISOString())})`;
  }, [matchingData]);

  const canStepBack = clampedPageIndex > 0 || range === "7d";
  const canStepForward = clampedPageIndex < totalPages - 1;
  const activeWindowSpan = formatWindowSpan(activePage);
  const windowTotal = activePage.reduce((sum, p) => sum + Math.max(0, p.count), 0);
  const barAreaHeight = compact ? 152 : 176;

  return (
    <div className="space-y-4 min-w-0">
      {/* Top Controls Row: Range Toggles + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Daily installations date range"
          className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5"
        >
          {RANGE_OPTIONS.map((opt) => {
            const active = range === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  pendingStepBackRef.current = null;
                  setSelectedDay(null);
                  onRangeChange(opt.value);
                }}
                className={`min-h-[34px] sm:min-h-[30px] rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--surface-primary)] text-[var(--text-primary)] font-semibold shadow-xs border border-[var(--border-subtle)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {data?.generatedAt && !compact && (
            <span className="hidden sm:inline font-mono-meta text-[11px] text-[var(--text-tertiary)]">
              Updated {formatDateTime(data.generatedAt)}
            </span>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="min-h-[34px] sm:min-h-[30px] rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          )}
        </div>
      </div>

      {/* Error State (when no cached data exists, skip fake zero KPIs & empty chart frame) */}
      {error && !matchingData ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] px-4 py-4 text-xs text-[var(--status-danger)]">
          <div className="space-y-1">
            <p className="font-semibold">Unable to load daily installations</p>
            <p className="text-[var(--text-secondary)]">{error}</p>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="min-h-[34px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {loading ? "Retrying…" : "Retry"}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5 min-w-0">
              <p className="text-[10px] sm:text-[11px] font-medium text-[var(--text-tertiary)] truncate">
                {range === "all" ? "Tracked total" : `Total (${range.toUpperCase()})`}
              </p>
              <p className="mt-0.5 text-lg sm:text-xl font-semibold font-mono-meta text-[var(--text-primary)] tracking-tight">
                {!matchingData ? (loading ? "…" : "—") : matchingData.totalInRange.toLocaleString("en-US")}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5 min-w-0">
              <p className="text-[10px] sm:text-[11px] font-medium text-[var(--text-tertiary)] truncate">
                Avg / day
              </p>
              <p className="mt-0.5 text-lg sm:text-xl font-semibold font-mono-meta text-[var(--text-primary)] tracking-tight">
                {!matchingData ? (loading ? "…" : "—") : matchingData.averagePerDay.toLocaleString("en-US")}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5 min-w-0">
              <p className="text-[10px] sm:text-[11px] font-medium text-[var(--text-tertiary)] truncate">
                Peak day
              </p>
              <p className="mt-0.5 text-xs sm:text-sm font-semibold font-mono-meta text-[var(--text-primary)] truncate leading-7">
                {!matchingData ? (loading ? "…" : "—") : peakLabel}
              </p>
            </div>
          </div>

          {/* Non-blocking error banner when stale data is already on screen */}
          {error && (
            <div className="rounded-lg border border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]">
              {error}
            </div>
          )}

          {/* Window Navigation Bar + Hover/Tap Readout */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 min-h-[30px]">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {selectedPoint
                ? `${formatUtcCalendarDate(selectedPoint.timestampIso)} · ${formatInstallCountPhrase(selectedPoint.count)}`
                : activePage.length > 0
                ? activeWindowSpan
                : "Daily installations"}
            </p>
            <p className="text-[11px] text-[var(--text-tertiary)] font-mono-meta">
              {activePage.length > 0
                ? `${windowTotal.toLocaleString("en-US")} in visible window${
                    totalPages > 1 ? ` · Page ${clampedPageIndex + 1} of ${totalPages}` : ""
                  }`
                : loading
                ? "Loading daily breakdown…"
                : "No install history available yet"}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleStepBack}
              disabled={!canStepBack || loading}
              aria-label={range === "7d" && clampedPageIndex === 0 ? "Expand to 30 days to view previous week" : "Previous 7 days"}
              title={range === "7d" && clampedPageIndex === 0 ? "View previous week (switches to 30D)" : "Previous week"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={handleStepForward}
              disabled={!canStepForward || loading}
              aria-label="Next 7 days"
              title="Next week"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              ›
            </button>
          </div>
        </div>

        {/* Swipeable 7-day bar chart viewport */}
        {loading && pages.length === 0 ? (
          <div
            className="flex items-end justify-between gap-2.5 px-2 pt-6 pb-2"
            style={{ height: barAreaHeight + 44 }}
          >
            {[35, 58, 42, 80, 62, 48, 72].map((h, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                <div
                  className="w-full max-w-[38px] rounded-t-md bg-[var(--surface-secondary)] animate-pulse"
                  style={{ height: `${h}%` }}
                />
                <div className="h-3 w-7 rounded bg-[var(--surface-secondary)] animate-pulse" />
              </div>
            ))}
          </div>
        ) : pages.length === 0 ? (
          <div
            className="flex items-center justify-center text-xs text-[var(--text-secondary)]"
            style={{ height: barAreaHeight }}
          >
            No daily installation data recorded yet.
          </div>
        ) : (
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="flex w-full overflow-x-auto snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x"
            aria-label="Swipeable 7-day daily installations bar chart"
          >
            {pages.map((page, pageIdx) => {
              const pageMax = Math.max(1, ...page.map((p) => Math.max(0, p.count)));
              const padSlots = Math.max(0, 7 - page.length);

              return (
                <div
                  key={`${range}-page-${pageIdx}`}
                  className="w-full shrink-0 snap-center px-1"
                >
                  <div
                    className="relative flex items-end justify-between gap-2 sm:gap-3 pt-6"
                    style={{ height: barAreaHeight + 24 }}
                  >
                    {/* Subtle horizontal guide lines */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-6 bottom-0 flex flex-col justify-between"
                    >
                      <div className="border-t border-dashed border-[var(--border-subtle)]/80" />
                      <div className="border-t border-dashed border-[var(--border-subtle)]/60" />
                      <div className="border-t border-[var(--border-subtle)]" />
                    </div>

                    {padSlots > 0 &&
                      Array.from({ length: padSlots }).map((_, padIdx) => (
                        <div key={`pad-${padIdx}`} className="flex-1 min-w-0" aria-hidden="true" />
                      ))}

                    {page.map((point) => {
                      const count = Math.max(0, point.count);
                      const isToday = point.day === todayKey;
                      const isSelected = selectedDay === point.day;
                      const pct =
                        count <= 0 ? 0 : Math.min(100, Math.max(10, Math.round((count / pageMax) * 100)));
                      const barPx = count <= 0 ? 2 : Math.round((pct / 100) * (barAreaHeight - 16));
                      const axis = formatAxisLabel(point, todayKey, yesterdayKey);

                      return (
                        <button
                          key={point.day}
                          type="button"
                          onClick={() =>
                            setSelectedDay((prev) => (prev === point.day ? null : point.day))
                          }
                          onMouseEnter={() => setSelectedDay(point.day)}
                          onMouseLeave={() => setSelectedDay(null)}
                          onFocus={() => setSelectedDay(point.day)}
                          onBlur={() => setSelectedDay(null)}
                          aria-label={`${formatUtcCalendarDate(point.timestampIso)}: ${formatInstallCountPhrase(count)}`}
                          className="group relative z-10 flex h-full flex-1 min-w-0 flex-col items-center justify-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-md cursor-pointer"
                        >
                          {count > 0 && (
                            <span
                              className={`mb-1.5 font-mono-meta text-[10px] sm:text-[11px] leading-none transition-colors ${
                                isSelected || isToday
                                  ? "font-semibold text-[var(--text-primary)]"
                                  : "text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"
                              }`}
                            >
                              {count.toLocaleString("en-US")}
                            </span>
                          )}
                          <span
                            className={`block w-full max-w-[38px] rounded-t-md transition-all duration-300 ${
                              count <= 0
                                ? "bg-[var(--border-strong)]/70"
                                : isSelected
                                ? "bg-[var(--accent-hover)] shadow-xs"
                                : isToday
                                ? "bg-[var(--accent-primary)]"
                                : "bg-[var(--accent-primary)]/60 group-hover:bg-[var(--accent-primary)]/85"
                            }`}
                            style={{ height: `${barPx}px` }}
                          />
                          <span className="sr-only">{axis.primary}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Day axis labels */}
                  <div className="mt-2 flex items-center justify-between gap-2 sm:gap-3">
                    {padSlots > 0 &&
                      Array.from({ length: padSlots }).map((_, padIdx) => (
                        <div key={`pad-lbl-${padIdx}`} className="flex-1 min-w-0" aria-hidden="true" />
                      ))}
                    {page.map((point) => {
                      const axis = formatAxisLabel(point, todayKey, yesterdayKey);
                      const isToday = point.day === todayKey;
                      const isSelected = selectedDay === point.day;
                      return (
                        <div
                          key={`lbl-${point.day}`}
                          className="flex-1 min-w-0 text-center leading-tight"
                        >
                          <p
                            className={`text-[10px] sm:text-[11px] truncate ${
                              isToday || isSelected
                                ? "font-semibold text-[var(--text-primary)]"
                                : "font-medium text-[var(--text-secondary)]"
                            }`}
                          >
                            {axis.primary}
                          </p>
                          <p className="font-mono-meta text-[10px] text-[var(--text-tertiary)]">
                            {axis.secondary}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Swipe pagination hint dots when multiple week pages exist */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[10px] text-[var(--text-tertiary)]">
              Swipe left or right to browse weeks
            </span>
            <div className="flex items-center gap-1" role="tablist" aria-label="Week pages">
              {totalPages <= 8 ? (
                pages.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={idx === clampedPageIndex}
                    aria-label={`Week ${idx + 1} of ${totalPages}`}
                    onClick={() => scrollToPage(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === clampedPageIndex
                        ? "w-4 bg-[var(--accent-primary)]"
                        : "w-1.5 bg-[var(--border-strong)] hover:bg-[var(--text-tertiary)]"
                    }`}
                  />
                ))
              ) : (
                <span className="font-mono-meta text-[10px] text-[var(--text-tertiary)]">
                  {clampedPageIndex + 1} / {totalPages}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Honest historical coverage note */}
      {matchingData?.coverageNote && (
        <p className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          <span
            aria-hidden="true"
            className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] text-[9px] font-semibold text-[var(--text-tertiary)]"
          >
            i
          </span>
          <span>
            {matchingData.coverageNote}
            {matchingData.lifetimeInstallsExact && typeof matchingData.lifetimeInstalls === "number"
              ? ` Lifetime total: ${matchingData.lifetimeInstalls.toLocaleString("en-US")}.`
              : ""}
          </span>
        </p>
      )}
        </>
      )}
    </div>
  );
}

export interface DailyInstallsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenAnalytics: () => void;
  data: AnalyticsInstallsHistory | null;
  range: AnalyticsInstallsRange;
  loading: boolean;
  error: string | null;
  onRangeChange: (next: AnalyticsInstallsRange) => void;
  onRefresh?: () => void;
}

/**
 * Expandable quick-view modal for Daily Installations launched from the Overview mini-graph.
 * Conditionally mounts the inner dialog so no synchronous setState runs inside effects.
 */
export function DailyInstallsModal(props: DailyInstallsModalProps) {
  if (!props.open) return null;
  return <DailyInstallsModalInner {...props} />;
}

function DailyInstallsModalInner({
  onClose,
  onOpenAnalytics,
  data,
  range,
  loading,
  error,
  onRangeChange,
  onRefresh,
}: DailyInstallsModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const prevActive = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      prevActive?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-installs-modal-title"
    >
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 sm:px-5 py-3.5 sm:py-4">
          <div className="min-w-0">
            <h2
              id="daily-installs-modal-title"
              className="font-editorial text-lg font-medium text-[var(--text-primary)] tracking-tight"
            >
              Daily Installations
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Unique new Laterbox installations recorded per day (UTC calendar days).
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close daily installations modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto px-4 sm:px-5 py-4 flex-1">
          <DailyInstallsChart
            data={data}
            range={range}
            loading={loading}
            error={error}
            onRangeChange={onRangeChange}
            onRefresh={onRefresh}
            compact
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--surface-primary)] px-5 py-3">
          <span className="text-[11px] text-[var(--text-tertiary)]">
            Press Esc to close
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAnalytics();
              }}
              className="min-h-[36px] rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-on)] cursor-pointer transition-colors"
            >
              Open in Analytics &amp; Data →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
