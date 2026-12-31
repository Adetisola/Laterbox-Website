"use client";

import React from "react";
import type {
  GeoActivityPayload,
  GeoMetricView,
  GeoStateSummary,
  GeoWindowKey,
} from "@/lib/control-centre/types";
import {
  GEO_ACCURACY_DISCLAIMER,
  GEO_WINDOW_OPTIONS,
  classifyGeoErrorSeverity,
  computeGeoMarkerRadius,
  getRankedStatesForView,
  getStateMetricValue,
  resolveDefaultGeoWindow,
} from "@/lib/control-centre/geo-activity";
import {
  NIGERIA_MAP_ATTRIBUTION,
  NIGERIA_MAP_VIEWBOX,
  NIGERIA_STATE_GEOMETRIES,
} from "@/lib/control-centre/nigeria-map-data";
import { formatRelativeAge } from "@/lib/control-centre/system-status";
import {
  AlertBanner,
  InfoTooltip,
  SectionCard,
  StatusBadge,
} from "@/components/control-centre/ui/AdminPrimitives";

interface NigeriaActivityMapProps {
  geoActivity: GeoActivityPayload | null | undefined;
  liveWindowMinutes?: number;
  loading?: boolean;
  error?: string | null;
  collectionEnabled?: boolean;
  pausedReason?: string;
  onRefresh?: () => void;
}

const ERROR_SEVERITY_FILL: Record<string, string> = {
  low: "var(--status-unknown)",
  elevated: "var(--status-warning)",
  critical: "var(--status-danger)",
};

const ERROR_CATEGORY_LABELS: Record<string, string> = {
  network_timeout: "Network Timeout",
  api_http_error: "Backend Request Error",
  playback_error: "Playback Error",
  stream_resolution_failed: "Stream Resolution",
  metadata_fetch_error: "Metadata Load",
  download_error: "Download Failure",
  social_download_error: "Social Download Failure",
  download_retry_error: "Download Retry Failure",
  transcript_extraction_failed: "Transcript Failure",
  ai_request_failed: "Assistant Failure",
  database_error: "Local Storage",
  backup_failed: "Backup / Restore",
  unsupported_version_blocked: "Version Blocked",
  unexpected_error: "Unexpected Error",
};

export function NigeriaActivityMap({
  geoActivity,
  liveWindowMinutes = 5,
  loading = false,
  error = null,
  collectionEnabled = true,
  pausedReason = "",
  onRefresh,
}: NigeriaActivityMapProps) {
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const defaultResolution = React.useMemo(
    () => resolveDefaultGeoWindow(geoActivity),
    [geoActivity]
  );

  const [selectedWindow, setSelectedWindow] = React.useState<GeoWindowKey | null>(null);
  const [metricView, setMetricView] = React.useState<GeoMetricView>("activity");
  const [selectedStateCode, setSelectedStateCode] = React.useState<string | null>(null);
  const [hoveredStateCode, setHoveredStateCode] = React.useState<string | null>(null);

  const activeWindowKey: GeoWindowKey = selectedWindow ?? defaultResolution.window;
  const activeSummary = geoActivity?.windows?.[activeWindowKey] ?? null;
  const activeWindowMeta =
    GEO_WINDOW_OPTIONS.find((opt) => opt.key === activeWindowKey) ?? GEO_WINDOW_OPTIONS[1];

  const stateByCode = React.useMemo(() => {
    const map = new Map<string, GeoStateSummary>();
    for (const row of activeSummary?.states ?? []) {
      map.set(row.code, row);
    }
    return map;
  }, [activeSummary]);

  const rankedStates = React.useMemo(
    () => getRankedStatesForView(activeSummary, activeWindowKey, metricView, 8),
    [activeSummary, activeWindowKey, metricView]
  );

  const maxMetricValue = React.useMemo(() => {
    let maxVal = 0;
    for (const row of activeSummary?.states ?? []) {
      const v = getStateMetricValue(row, activeWindowKey, metricView);
      if (v > maxVal) maxVal = v;
    }
    return maxVal;
  }, [activeSummary, activeWindowKey, metricView]);

  const inspectedCode = hoveredStateCode ?? selectedStateCode;
  const inspectedGeometry = React.useMemo(
    () => NIGERIA_STATE_GEOMETRIES.find((g) => g.code === inspectedCode) ?? null,
    [inspectedCode]
  );
  const inspectedData = inspectedCode ? stateByCode.get(inspectedCode) ?? null : null;

  const isLive = activeWindowKey === "live";
  const coverage = activeSummary?.coverage;
  const coveragePct = coverage?.coveragePercent ?? null;
  const isLowCoverage = coveragePct !== null && coveragePct < 70;
  const topState = rankedStates[0] ?? null;

  const hasAnyQualifyingData = Boolean(
    activeSummary &&
      (isLive
        ? (activeSummary.totalActiveSessions ?? 0) > 0 ||
          (activeSummary.coverage.outsideNigeriaEvents ?? 0) > 0
        : (activeSummary.totalActivityEvents ?? 0) > 0 ||
          (activeSummary.coverage.outsideNigeriaEvents ?? 0) > 0)
  );

  const hasMappedStates = rankedStates.length > 0;
  const lastUpdatedLabel = geoActivity?.generatedAt
    ? formatRelativeAge(geoActivity.generatedAt, nowMs)
    : null;

  return (
    <SectionCard
      title="Geographic Activity (Nigeria)"
      description={
        lastUpdatedLabel
          ? `Approximate state-level activity across Nigeria's 36 states & FCT · Updated ${lastUpdatedLabel}`
          : "Approximate state-level activity across Nigeria's 36 states & FCT derived from network region estimates."
      }
      tooltip="Aggregated from trusted server-side network region headers. No GPS coordinates, raw IP addresses, or individual user locations are ever stored or displayed."
      actions={
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {geoActivity?.isStale && <StatusBadge tone="warning">Stale snapshot</StatusBadge>}
          {geoActivity?.truncated && <StatusBadge tone="warning">Sampled cap</StatusBadge>}
          {!collectionEnabled && <StatusBadge tone="warning">Analytics paused</StatusBadge>}

          {/* Time Window Selector */}
          <div
            role="group"
            aria-label="Geographic activity time window"
            className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5"
          >
            {GEO_WINDOW_OPTIONS.map((opt) => {
              const active = activeWindowKey === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedWindow(opt.key)}
                  className={`min-h-[34px] sm:min-h-[30px] rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="sm:hidden">{opt.shortLabel}</span>
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Metric View Selector */}
          <div
            role="group"
            aria-label="Map metric view"
            className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5"
          >
            {(
              [
                { id: "activity", label: "Activity" },
                { id: "errors", label: "Errors" },
              ] as const
            ).map((opt) => {
              const active = metricView === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMetricView(opt.id)}
                  className={`min-h-[34px] sm:min-h-[30px] rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Status / Degradation Banners */}
        {!collectionEnabled && (
          <AlertBanner
            tone="warning"
            title="Geographic activity collection is paused"
            message={
              pausedReason
                ? `Analytics collection is currently paused (${pausedReason}). No new state-level activity is being recorded.`
                : "Analytics collection is currently paused. No new state-level activity is being recorded until collection resumes."
            }
          />
        )}

        {error && !geoActivity && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3 text-xs text-[var(--text-secondary)]">
            <span>Unable to load geographic activity: {error}</span>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="min-h-[34px] rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {selectedWindow === null &&
          defaultResolution.fellBackFromLive &&
          defaultResolution.fallbackReason &&
          geoActivity && (
            <p className="text-[11px] text-[var(--text-secondary)] rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3 py-2">
              {defaultResolution.fallbackReason}
            </p>
          )}

        {loading && !geoActivity ? (
          <div className="py-10 text-center text-xs text-[var(--text-secondary)]">
            Loading Nigeria geographic activity…
          </div>
        ) : !geoActivity || !activeSummary ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-tertiary)]">
            No verified geographical activity available yet.
          </div>
        ) : (
          <>
            {/* Compact Summary Metrics Strip */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
              {isLive ? (
                <>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      Active sessions (Nigeria, {liveWindowMinutes}m)
                    </span>
                    <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--text-primary)]">
                      {(activeSummary.totalActiveSessions ?? 0).toLocaleString("en-US")}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      Active states
                    </span>
                    <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--status-success)]">
                      {activeSummary.statesWithActivity} / 37
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5 min-w-0">
                    <span className="text-[11px] text-[var(--text-tertiary)]">Top state</span>
                    <p className="mt-0.5 text-sm font-semibold text-[var(--text-primary)] truncate">
                      {topState ? topState.name : "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      Unmapped sessions
                    </span>
                    <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--text-secondary)]">
                      {(coverage?.unmappedEvents ?? 0).toLocaleString("en-US")}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      Activity events ({activeWindowMeta.shortLabel})
                    </span>
                    <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--text-primary)]">
                      {(activeSummary.totalActivityEvents ?? 0).toLocaleString("en-US")}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      States with activity
                    </span>
                    <p className="mt-0.5 text-base font-semibold font-mono-meta text-[var(--status-success)]">
                      {activeSummary.statesWithActivity} / 37
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5 min-w-0">
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      {metricView === "errors" ? "Reported errors" : "Top state"}
                    </span>
                    <p className="mt-0.5 text-sm font-semibold text-[var(--text-primary)] truncate">
                      {metricView === "errors"
                        ? activeSummary.totalErrorEvents.toLocaleString("en-US")
                        : topState
                        ? topState.name
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 px-3 py-2.5">
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-tertiary)]">
                      <span>Geo coverage</span>
                      <InfoTooltip
                        label="About geographic coverage"
                        text="Percentage of Nigeria-eligible qualifying activity that could be mapped to one of Nigeria's 36 states or FCT."
                      />
                    </span>
                    <p
                      className={`mt-0.5 text-base font-semibold font-mono-meta ${
                        isLowCoverage
                          ? "text-[var(--status-warning)]"
                          : "text-[var(--text-primary)]"
                      }`}
                    >
                      {coveragePct !== null ? `${coveragePct.toFixed(1)}%` : "—"}
                    </p>
                  </div>
                </>
              )}
            </div>

            {/* Map + Sidebar Grid */}
            <div className="grid gap-4 lg:grid-cols-12 items-start">
              {/* Interactive Nigeria Vector Map */}
              <div className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-3 sm:p-4 space-y-3 min-w-0">
                <div className="relative w-full">
                  <svg
                    viewBox={NIGERIA_MAP_VIEWBOX}
                    role="img"
                    aria-label={
                      metricView === "errors" && isLive
                        ? `Nigeria geographic errors map (2h, active-session states) for ${activeWindowMeta.label}`
                        : `Nigeria geographic ${metricView} map for ${activeWindowMeta.label}`
                    }
                    className="w-full h-auto block select-none"
                    onMouseLeave={() => setHoveredStateCode(null)}
                  >
                    {/* 37 State Polygons */}
                    <g>
                      {NIGERIA_STATE_GEOMETRIES.map((geo) => {
                        const row = stateByCode.get(geo.code);
                        const val = row
                          ? getStateMetricValue(row, activeWindowKey, metricView)
                          : 0;
                        const isSelected = selectedStateCode === geo.code;
                        const isHovered = hoveredStateCode === geo.code;
                        const hasValue = val > 0;

                        return (
                          <path
                            key={geo.code}
                            d={geo.path}
                            tabIndex={0}
                            role="button"
                            aria-label={`${geo.name}: ${
                              hasValue
                                ? metricView === "errors"
                                  ? `${val} reported error${val === 1 ? "" : "s"}${isLive ? " (2h)" : ""}`
                                  : isLive
                                  ? `${val} active session${val === 1 ? "" : "s"}`
                                  : `${val} activity event${val === 1 ? "" : "s"}`
                                : "No recorded activity"
                            }`}
                            onMouseEnter={() => setHoveredStateCode(geo.code)}
                            onFocus={() => setHoveredStateCode(geo.code)}
                            onBlur={() => setHoveredStateCode(null)}
                            onClick={() =>
                              setSelectedStateCode((prev) =>
                                prev === geo.code ? null : geo.code
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedStateCode((prev) =>
                                  prev === geo.code ? null : geo.code
                                );
                              }
                            }}
                            style={{
                              fill: isSelected
                                ? "var(--accent-container)"
                                : isHovered
                                ? "var(--surface-elevated)"
                                : hasValue
                                ? "var(--surface-primary)"
                                : "var(--surface-secondary)",
                              stroke: isSelected
                                ? "var(--accent-primary)"
                                : isHovered
                                ? "var(--border-strong)"
                                : "var(--border-subtle)",
                              strokeWidth: isSelected ? 1.5 : 0.85,
                            }}
                            className="cursor-pointer transition-colors focus:outline-none"
                          />
                        );
                      })}
                    </g>

                    {/* Aggregated State Activity / Error Markers (max 1 per state) */}
                    <g>
                      {NIGERIA_STATE_GEOMETRIES.map((geo) => {
                        const row = stateByCode.get(geo.code);
                        if (!row) return null;
                        const val = getStateMetricValue(row, activeWindowKey, metricView);
                        if (val <= 0) return null;

                        const radius = computeGeoMarkerRadius(val, maxMetricValue);
                        const isSelected = selectedStateCode === geo.code;
                        const isHovered = hoveredStateCode === geo.code;
                        const severity =
                          metricView === "errors"
                            ? classifyGeoErrorSeverity(row.errorEvents, row.errorRatePercent)
                            : null;
                        const fill =
                          metricView === "errors"
                            ? ERROR_SEVERITY_FILL[severity || "low"]
                            : "var(--status-success)";

                        return (
                          <g
                            key={`marker-${geo.code}`}
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredStateCode(geo.code)}
                            onClick={() =>
                              setSelectedStateCode((prev) =>
                                prev === geo.code ? null : geo.code
                              )
                            }
                          >
                            {geo.hasLeader && (
                              <line
                                x1={geo.anchorX}
                                y1={geo.anchorY}
                                x2={geo.markerX}
                                y2={geo.markerY}
                                stroke="var(--border-strong)"
                                strokeWidth={0.75}
                                strokeDasharray="2 1.5"
                              />
                            )}
                            {/* Subtle outer halo */}
                            <circle
                              cx={geo.markerX}
                              cy={geo.markerY}
                              r={radius + (isSelected || isHovered ? 3.5 : 2)}
                              fill={fill}
                              fillOpacity={isSelected || isHovered ? 0.28 : 0.16}
                            />
                            {/* Core dot */}
                            <circle
                              cx={geo.markerX}
                              cy={geo.markerY}
                              r={radius}
                              fill={fill}
                              fillOpacity={0.92}
                              stroke="var(--surface-primary)"
                              strokeWidth={isSelected ? 1.75 : 1}
                            />
                          </g>
                        );
                      })}
                    </g>
                  </svg>

                  {!hasAnyQualifyingData && (
                    <div className="mt-2 rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--surface-primary)]/80 px-3 py-2 text-center text-[11px] text-[var(--text-tertiary)]">
                      No verified geographical activity available yet for {activeWindowMeta.label}.
                    </div>
                  )}
                </div>

                {/* Dynamic Legend */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] text-[var(--text-secondary)]">
                  {metricView === "activity" ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: "var(--status-success)" }}
                        />
                        <span>
                          {isLive ? "Active sessions (scaled)" : "Qualifying activity (scaled)"}
                        </span>
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: "var(--status-unknown)" }}
                        />
                        <span>Low sample (&lt;3)</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: "var(--status-warning)" }}
                        />
                        <span>Elevated</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: "var(--status-danger)" }}
                        />
                        <span>Critical (&ge;15% or &ge;20 errs)</span>
                      </span>
                      {isLive && (
                        <span className="text-[10px] text-[var(--text-tertiary)]">
                          (2h errors, active states)
                        </span>
                      )}
                    </div>
                  )}
                  <span className="text-[10px] font-mono-meta text-[var(--text-tertiary)]">
                    {NIGERIA_MAP_ATTRIBUTION}
                  </span>
                </div>
              </div>

              {/* Right Column: State Inspector + Ranked Top States */}
              <div className="lg:col-span-5 space-y-3 min-w-0">
                {/* Selected / Hovered State Detail Panel */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {inspectedGeometry ? inspectedGeometry.name : "State Details"}
                    </span>
                    <StatusBadge tone="neutral">{activeWindowMeta.label}</StatusBadge>
                  </div>

                  {!inspectedGeometry ? (
                    <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
                      Hover or tap any Nigerian state on the map — or choose from Top States below — to inspect aggregated activity and reported errors.
                    </p>
                  ) : !inspectedData ? (
                    <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
                      No verified activity mapped to {inspectedGeometry.name} during{" "}
                      {activeWindowMeta.label.toLowerCase()}. (Missing data does not prove zero usage.)
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      <dl className="grid grid-cols-2 gap-2 text-xs">
                        {isLive && (
                          <div className="rounded-lg bg-[var(--surface-primary)]/75 px-2.5 py-1.5">
                            <dt className="text-[10px] text-[var(--text-tertiary)]">
                              Active sessions (Nigeria)
                            </dt>
                            <dd className="font-mono-meta font-semibold text-[var(--status-success)]">
                              {(inspectedData.activeSessions ?? 0).toLocaleString("en-US")}
                            </dd>
                          </div>
                        )}
                        <div className="rounded-lg bg-[var(--surface-primary)]/75 px-2.5 py-1.5">
                          <dt className="text-[10px] text-[var(--text-tertiary)]">
                            {isLive ? "Recent activity (2h)" : "Activity events"}
                          </dt>
                          <dd className="font-mono-meta font-semibold text-[var(--text-primary)]">
                            {inspectedData.activityEvents.toLocaleString("en-US")}
                          </dd>
                        </div>
                        <div className="rounded-lg bg-[var(--surface-primary)]/75 px-2.5 py-1.5">
                          <dt className="text-[10px] text-[var(--text-tertiary)]">
                            {isLive ? "Sessions started (2h)" : "Sessions started"}
                          </dt>
                          <dd className="font-mono-meta font-semibold text-[var(--text-primary)]">
                            {inspectedData.sessionsStarted.toLocaleString("en-US")}
                          </dd>
                        </div>
                        <div className="rounded-lg bg-[var(--surface-primary)]/75 px-2.5 py-1.5">
                          <dt className="text-[10px] text-[var(--text-tertiary)]">
                            {isLive ? "Errors reported (2h)" : "Errors reported"}
                          </dt>
                          <dd className="font-mono-meta font-semibold text-[var(--text-primary)]">
                            {inspectedData.errorEvents.toLocaleString("en-US")}
                            {inspectedData.errorRatePercent !== null
                              ? ` (${inspectedData.errorRatePercent.toFixed(1)}%)`
                              : ""}
                          </dd>
                        </div>
                      </dl>

                      {inspectedData.topErrorCategories &&
                        inspectedData.topErrorCategories.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[10px] font-medium text-[var(--text-tertiary)]">
                              Errors reported from this state
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {inspectedData.topErrorCategories.map((err) => (
                                <StatusBadge key={err.category} tone="neutral">
                                  {ERROR_CATEGORY_LABELS[err.category] ?? err.category}: {err.count}
                                </StatusBadge>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </div>

                {/* Compact Ranked Top States */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                      {metricView === "errors"
                        ? isLive
                          ? "Top Active States by Reported Errors (2h)"
                          : "Top States by Reported Errors"
                        : "Top States"}
                    </h3>
                    <span className="text-[10px] font-mono-meta text-[var(--text-tertiary)]">
                      {rankedStates.length} shown
                    </span>
                  </div>

                  {!hasMappedStates ? (
                    <p className="text-[11px] text-[var(--text-tertiary)]">
                      {metricView === "errors"
                        ? isLive
                          ? "No state-attributed errors reported among active states in this window."
                          : "No state-attributed errors reported in this window."
                        : "No state-attributed activity recorded in this window."}
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {rankedStates.map((row) => {
                        const isSelected = selectedStateCode === row.code;
                        const primaryVal = getStateMetricValue(row, activeWindowKey, metricView);
                        return (
                          <li key={row.code}>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedStateCode((prev) =>
                                  prev === row.code ? null : row.code
                                )
                              }
                              className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-[var(--accent-container)] text-[var(--accent-primary)] font-semibold"
                                  : "hover:bg-[var(--surface-primary)] text-[var(--text-primary)]"
                              }`}
                            >
                              <span className="truncate min-w-0">{row.name}</span>
                              <span className="shrink-0 flex items-center gap-2 font-mono-meta text-[11px]">
                                <span>
                                  {primaryVal.toLocaleString("en-US")}{" "}
                                  <span className="text-[var(--text-tertiary)] font-normal">
                                    {metricView === "errors"
                                      ? isLive
                                        ? "err (2h)"
                                        : "err"
                                      : isLive
                                      ? "live"
                                      : "ev"}
                                  </span>
                                </span>
                                {metricView === "activity" && row.errorEvents > 0 && (
                                  <span className="text-[10px] text-[var(--status-warning)]">
                                    · {row.errorEvents} {isLive ? "err (2h)" : "err"}
                                  </span>
                                )}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {/* Unmapped & Outside Nigeria Footer Counts */}
                  {coverage &&
                    (coverage.unmappedEvents > 0 || coverage.outsideNigeriaEvents > 0) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-tertiary)] font-mono-meta">
                        {coverage.unmappedEvents > 0 && (
                          <span>
                            Unmapped / unknown: {coverage.unmappedEvents.toLocaleString("en-US")}
                          </span>
                        )}
                        {coverage.outsideNigeriaEvents > 0 && (
                          <span>
                            Outside Nigeria:{" "}
                            {coverage.outsideNigeriaEvents.toLocaleString("en-US")}
                          </span>
                        )}
                      </div>
                    )}
                </div>
              </div>
            </div>

            {/* Required Accuracy Disclaimer */}
            <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
              {GEO_ACCURACY_DISCLAIMER}
            </p>
          </>
        )}
      </div>
    </SectionCard>
  );
}
