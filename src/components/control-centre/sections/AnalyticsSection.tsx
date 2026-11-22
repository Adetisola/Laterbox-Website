"use client";

import React from "react";
import type {
  AnalyticsOverview,
  AnalyticsRange,
  AnalyticsRankedItem,
  AnalyticsTrendPoint,
} from "@/lib/control-centre/types";
import { formatUtcTimestamp } from "@/lib/control-centre/bff-helpers";
import {
  AlertBanner,
  SectionCard,
  StatusBadge,
} from "@/components/control-centre/ui/AdminPrimitives";

interface AnalyticsSectionProps {
  data: AnalyticsOverview | null;
  range: AnalyticsRange;
  loading: boolean;
  error: string | null;
  onRangeChange: (nextRange: AnalyticsRange) => void;
  onRefresh: () => void;
}

const RANGE_OPTIONS: Array<{ value: AnalyticsRange; label: string }> = [
  { value: "24h", label: "24 Hours" },
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
];

export function AnalyticsSection({
  data,
  range,
  loading,
  error,
  onRangeChange,
  onRefresh,
}: AnalyticsSectionProps) {
  const kpis = data?.kpis;
  const trend = data?.trend ?? [];
  const topFeatures = data?.topFeatures ?? [];
  const topScreens = data?.topScreens ?? [];
  const versions = data?.versionDistribution ?? [];

  return (
    <div className="space-y-6">
      <SectionCard
        title="Anonymous Usage & Session Analytics"
        description={
          data
            ? `Aggregated telemetry for the last ${range === "24h" ? "24 hours" : range === "7d" ? "7 days" : "30 days"} • Generated ${formatUtcTimestamp(data.generatedAt)}`
            : "Aggregated, privacy-first telemetry from Android clients running with analytics enabled."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="accent">
              LIVE WINDOW {data?.liveWindowMinutes ?? 5}M • AUTO-REFRESH 45S
            </StatusBadge>
            <div
              role="group"
              aria-label="Analytics time range"
              className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5"
            >
              {RANGE_OPTIONS.map((opt) => {
                const active = range === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onRangeChange(opt.value)}
                    className={`rounded-md px-2.5 py-1 text-xs font-mono-meta transition-colors cursor-pointer ${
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
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        }
      >
        {error && (
          <div className="mb-4">
            <AlertBanner tone="danger" title="Analytics fetch failed" message={error} />
          </div>
        )}

        {!data && loading ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-10 text-center text-xs font-mono-meta text-[var(--text-secondary)]">
            Loading live analytics overview…
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <AnalyticsKpiCard
              label="Live Active Sessions"
              value={formatCount(kpis?.liveActiveSessions ?? 0)}
              hint={`${formatCount(kpis?.liveActiveInstalls ?? 0)} unique installs active in ${data?.liveWindowMinutes ?? 5}m (replays excluded)`}
              badge={<StatusBadge tone="success">LIVE</StatusBadge>}
            />
            <AnalyticsKpiCard
              label="Active Installs"
              value={formatCount(kpis?.activeInstalls ?? 0)}
              hint={
                kpis?.dau !== undefined && kpis?.wau !== undefined && kpis?.mau !== undefined
                  ? `DAU ${formatCount(kpis.dau)} • WAU ${formatCount(kpis.wau)} • MAU ${formatCount(kpis.mau)}`
                  : "Unique anonymous installation IDs in selected window"
              }
              badge={<StatusBadge tone="accent">{range.toUpperCase()}</StatusBadge>}
            />
            <AnalyticsKpiCard
              label="Total Sessions"
              value={formatCount(kpis?.totalSessions ?? 0)}
              hint={`${formatCount(kpis?.totalEvents ?? 0)} total telemetry events ingested`}
              badge={<StatusBadge tone="neutral">SESSIONS</StatusBadge>}
            />
            <AnalyticsKpiCard
              label="Feature Interactions"
              value={formatCount(kpis?.totalFeatureUses ?? 0)}
              hint={`${formatCount(kpis?.totalScreenViews ?? 0)} allowlisted screen views`}
              badge={<StatusBadge tone="neutral">ACTIONS</StatusBadge>}
            />
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Activity Trend"
        description="Time-bucketed volume across events ingested, sessions started, screen views, and feature interactions."
      >
        {trend.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No analytics events recorded yet for this window.
          </p>
        ) : (
          <TrendChart points={trend} />
        )}
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Top Features"
          description="Most used allowlisted Android product capabilities in this period."
        >
          <RankedBarList
            items={topFeatures}
            emptyMessage="No feature interaction events recorded in this period."
            barColorClass="bg-[var(--accent-primary)]"
          />
        </SectionCard>

        <SectionCard
          title="Top Screens"
          description="Navigation distribution across allowlisted top-level screens."
        >
          <RankedBarList
            items={topScreens}
            emptyMessage="No screen view events recorded in this period."
            barColorClass="bg-[var(--status-success)]"
          />
        </SectionCard>
      </div>

      <SectionCard
        title="App Version Distribution"
        description="Distinct active installs segmented by reported Android versionName and versionCode."
      >
        {versions.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No version metadata available in the selected window yet.
          </p>
        ) : (
          <div className="space-y-3">
            {versions.map((bucket) => (
              <div key={bucket.label} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-mono-meta font-medium text-[var(--text-primary)]">
                    {bucket.label}
                  </span>
                  <span className="font-mono-meta text-[var(--text-secondary)]">
                    {formatCount(bucket.count)} installs ({bucket.sharePercent.toFixed(1)}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                    style={{ width: `${Math.min(100, Math.max(2, bucket.sharePercent))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="mt-5 border-t border-[var(--border-subtle)] pt-4 text-[11px] leading-relaxed text-[var(--text-tertiary)]">
          Privacy guarantee: Telemetry contains only random installation UUIDs, session UUIDs, allowlisted
          screen/feature identifiers, app version metadata, and timestamps. Zero PII, URLs, prompts, media
          titles, or user-generated content is collected. Deduplication keys, install records, and live
          session heartbeats are tagged with {data?.retentionDays ?? 45}-day{" "}
          <span className="font-mono-meta">expireAt</span> timestamps for Firestore TTL policies configured in
          your Firebase project.
        </p>
      </SectionCard>
    </div>
  );
}

function AnalyticsKpiCard({
  label,
  value,
  hint,
  badge,
}: {
  label: string;
  value: string;
  hint: string;
  badge: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 flex flex-col justify-between gap-2.5">
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="text-[11px] font-mono-meta uppercase tracking-wider text-[var(--text-tertiary)]">
          {label}
        </span>
        {badge}
      </div>
      <div>
        <p className="font-mono-meta text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
          {value}
        </p>
        <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">{hint}</p>
      </div>
    </div>
  );
}

function RankedBarList({
  items,
  emptyMessage,
  barColorClass,
}: {
  items: AnalyticsRankedItem[];
  emptyMessage: string;
  barColorClass: string;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-[var(--text-secondary)]">{emptyMessage}</p>;
  }
  const maxCount = Math.max(1, ...items.map((item) => item.count));

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.max(3, (item.count / maxCount) * 100);
        return (
          <div key={item.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex items-center gap-2">
                <span className="font-medium text-[var(--text-primary)] truncate">
                  {item.label}
                </span>
                <span className="font-mono-meta text-[10px] text-[var(--text-tertiary)] hidden sm:inline">
                  {item.id}
                </span>
              </div>
              <span className="font-mono-meta font-semibold text-[var(--text-primary)] shrink-0">
                {formatCount(item.count)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
              <div
                className={`h-full rounded-full transition-all ${barColorClass}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TrendChart({ points }: { points: AnalyticsTrendPoint[] }) {
  const width = 760;
  const height = 220;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxY = Math.max(
    1,
    ...points.flatMap((p) => [
      p.eventsCount,
      p.screenViews,
      p.featureUses,
      p.sessionsStarted,
    ])
  );

  const xAt = (idx: number) =>
    points.length <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (points.length - 1)) * plotW;
  const yAt = (val: number) => padTop + plotH - (val / maxY) * plotH;

  const buildPath = (extractor: (p: AnalyticsTrendPoint) => number) =>
    points
      .map((p, idx) => `${idx === 0 ? "M" : "L"} ${xAt(idx).toFixed(1)} ${yAt(extractor(p)).toFixed(1)}`)
      .join(" ");

  const labelStep = points.length <= 8 ? 1 : Math.ceil(points.length / 7);
  const yTicks = [0, Math.round(maxY / 2), maxY];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono-meta text-[var(--text-secondary)]">
        <LegendItem color="var(--accent-primary)" label="Total Events" />
        <LegendItem color="var(--status-success)" label="Screen Views" />
        <LegendItem color="#f59e0b" label="Feature Uses" />
        <LegendItem color="#38bdf8" label="Sessions Started" />
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[460px] h-56 select-none"
          role="img"
          aria-label="Analytics trend chart"
        >
          {yTicks.map((tick, idx) => {
            const y = yAt(tick);
            return (
              <g key={`${tick}-${idx}`}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[var(--text-tertiary)] text-[10px] font-mono-meta"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <path
            d={buildPath((p) => p.eventsCount)}
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={buildPath((p) => p.screenViews)}
            fill="none"
            stroke="var(--status-success)"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={buildPath((p) => p.featureUses)}
            fill="none"
            stroke="#f59e0b"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={buildPath((p) => p.sessionsStarted)}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={1.8}
            strokeDasharray="4 3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {points.map((point, idx) => {
            const x = xAt(idx);
            const showLabel = idx === 0 || idx === points.length - 1 || idx % labelStep === 0;
            return (
              <g key={point.timestampIso}>
                <circle cx={x} cy={yAt(point.eventsCount)} r={3} fill="var(--accent-primary)">
                  <title>
                    {`${point.bucketLabel}: ${point.eventsCount} events, ${point.sessionsStarted} sessions, ${point.screenViews} screens, ${point.featureUses} features`}
                  </title>
                </circle>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 6}
                    textAnchor="middle"
                    className="fill-[var(--text-tertiary)] text-[10px] font-mono-meta"
                  >
                    {point.bucketLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="inline-block h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
      />
      <span>{label}</span>
    </span>
  );
}

function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}
