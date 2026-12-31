"use client";

import React from "react";
import type { ServiceStatus, StatusRange, TimelineSegment } from "@/lib/control-centre/types";
import {
  getServiceStatusMeta,
  getStatusTimelineMarkers,
  resolveActiveTimelineSegment,
  type TimelineSelectionKey,
} from "@/lib/control-centre/system-status";
import { formatLocalDateTime } from "@/lib/control-centre/format-datetime";

interface StatusTimelineBarProps {
  segments: TimelineSegment[];
  range: StatusRange;
  compact?: boolean;
  label?: string;
  showLegend?: boolean;
}

const LEGEND_ITEMS: Array<{ status: ServiceStatus; label: string }> = [
  { status: "operational", label: "Operational" },
  { status: "degraded", label: "Degraded" },
  { status: "outage", label: "Outage" },
  { status: "maintenance", label: "Maintenance" },
  { status: "unknown", label: "Unknown / No data" },
];

export function StatusTimelineLegend() {
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[var(--text-secondary)]"
      aria-label="Status timeline legend"
    >
      {LEGEND_ITEMS.map((item) => {
        const meta = getServiceStatusMeta(item.status);
        return (
          <span key={item.status} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-1.5 rounded-[1px]"
              style={{
                backgroundColor: meta.barColorVar,
                opacity: item.status === "unknown" ? 0.45 : 1,
              }}
            />
            <span>{item.label}</span>
          </span>
        );
      })}
    </div>
  );
}

export function StatusTimelineBar({
  segments,
  range,
  compact = false,
  label = "Service status timeline",
  showLegend = false,
}: StatusTimelineBarProps) {
  const [hoveredKey, setHoveredKey] = React.useState<TimelineSelectionKey | null>(null);
  const [pinnedKey, setPinnedKey] = React.useState<TimelineSelectionKey | null>(null);
  const [prevRange, setPrevRange] = React.useState<StatusRange>(range);

  if (prevRange !== range) {
    setPrevRange(range);
    setHoveredKey(null);
    setPinnedKey(null);
  }

  const {
    segment: selected,
    activeStartMs,
    pinnedValid,
  } = resolveActiveTimelineSegment(segments, range, pinnedKey, hoveredKey);

  // Clear stale pins/hover keys once their interval leaves the rolling window
  if (pinnedKey && !pinnedValid) {
    setPinnedKey(null);
  }
  if (
    hoveredKey &&
    (hoveredKey.range !== range || !segments.some((seg) => seg.startMs === hoveredKey.startMs))
  ) {
    setHoveredKey(null);
  }

  const markers = React.useMemo(() => getStatusTimelineMarkers(range), [range]);
  const selectedMeta = selected ? getServiceStatusMeta(selected.status) : null;

  return (
    <div className="space-y-1.5 min-w-0">
      <div
        role="group"
        aria-label={label}
        className={`flex w-full items-stretch ${compact ? "gap-[2px] h-5" : "gap-[2px] sm:gap-[3px] h-8"}`}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setHoveredKey(null);
        }}
      >
        {segments.map((seg) => {
          const meta = getServiceStatusMeta(seg.status);
          const segLabel = `${formatLocalDateTime(seg.startIso)}: ${meta.label}${
            seg.avgLatencyMs !== null ? `, ${seg.avgLatencyMs}ms` : ""
          }`;
          if (compact) {
            return (
              <span
                key={seg.startMs}
                title={segLabel}
                aria-hidden="true"
                className="flex-1 min-w-[2px] rounded-[2px]"
                style={{
                  backgroundColor: meta.barColorVar,
                  opacity: seg.status === "unknown" ? 0.32 : 0.9,
                }}
              />
            );
          }
          const isSelected = activeStartMs === seg.startMs;
          const isPinned = pinnedValid && activeStartMs === seg.startMs;
          return (
            <button
              key={seg.startMs}
              type="button"
              aria-pressed={isPinned}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") setHoveredKey({ range, startMs: seg.startMs });
              }}
              onFocus={(e) => {
                if (e.currentTarget.matches(":focus-visible")) {
                  setHoveredKey({ range, startMs: seg.startMs });
                }
              }}
              onBlur={() =>
                setHoveredKey((prev) =>
                  prev && prev.range === range && prev.startMs === seg.startMs ? null : prev
                )
              }
              onClick={() =>
                setPinnedKey((prev) =>
                  prev && prev.range === range && prev.startMs === seg.startMs
                    ? null
                    : { range, startMs: seg.startMs }
                )
              }
              aria-label={segLabel}
              className={`flex-1 min-w-[2px] rounded-[2px] transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-primary)] ${
                isSelected ? "ring-1 ring-[var(--text-primary)] opacity-100" : ""
              }`}
              style={{
                backgroundColor: meta.barColorVar,
                opacity:
                  isSelected
                    ? 1
                    : seg.status === "unknown"
                    ? 0.32
                    : 0.9,
              }}
            />
          );
        })}
      </div>

      {/* Proportional Time Axis with Subtle Tick Marks */}
      <div className="space-y-1">
        <div
          aria-hidden="true"
          className="relative h-1.5 w-full border-t border-[var(--border-subtle)]/70"
        >
          {markers.map((marker) => {
            const posStyle =
              marker.align === "start"
                ? { left: "0%" }
                : marker.align === "end"
                ? { right: "0%" }
                : { left: `${marker.positionPct}%` };
            return (
              <span
                key={marker.id}
                style={posStyle}
                className={`absolute top-0 h-1.5 w-px bg-[var(--border-strong)]/80 ${
                  marker.align === "center" ? "-translate-x-1/2" : ""
                }`}
              />
            );
          })}
        </div>

        <div className="relative h-4 w-full text-[10px] font-mono-meta leading-none text-[var(--text-tertiary)] select-none">
          {markers.map((marker) => {
            const posStyle =
              marker.align === "start"
                ? { left: "0%" }
                : marker.align === "end"
                ? { right: "0%" }
                : { left: `${marker.positionPct}%` };
            return (
              <span
                key={marker.id}
                style={posStyle}
                className={`absolute top-0 whitespace-nowrap ${
                  marker.align === "center" ? "-translate-x-1/2" : ""
                }`}
              >
                <span className="sm:hidden">{marker.shortLabel}</span>
                <span className="hidden sm:inline">{marker.label}</span>
              </span>
            );
          })}
        </div>

        {!compact && (
          <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] font-mono-meta text-[var(--text-tertiary)]">
            {selected && selectedMeta ? (
              <span className="truncate text-[var(--text-primary)]">
                {formatLocalDateTime(selected.startIso)} · {selectedMeta.label}
              </span>
            ) : (
              <span>
                {segments.length} intervals · worst observed status
              </span>
            )}
          </div>
        )}
      </div>

      {/* Interactive Segment Inspector (shown on hover/click/focus in full mode) */}
      {!compact && selected && selectedMeta && (
        <div
          role="status"
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/70 px-3 py-2 text-[11px] space-y-1"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text-primary)]">
              {selectedMeta.label}
              {selected.monitoringError ? " (Monitoring probe error)" : ""}
            </span>
            <span className="font-mono-meta text-[10px] text-[var(--text-secondary)]">
              {formatLocalDateTime(selected.startIso)} – {formatLocalDateTime(selected.endIso)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[var(--text-secondary)]">
            <span>Samples: {selected.sampleCount}</span>
            {selected.avgLatencyMs !== null && <span>Avg latency: {selected.avgLatencyMs}ms</span>}
            {selected.minSuccessRatePercent !== null && (
              <span>Min success: {selected.minSuccessRatePercent.toFixed(1)}%</span>
            )}
          </div>
          {selected.diagnostic && (
            <p className="text-[var(--text-secondary)] leading-relaxed break-words">
              {selected.diagnostic}
            </p>
          )}
          {selected.status === "unknown" && !selected.diagnostic && (
            <p className="text-[var(--text-tertiary)]">
              No verified monitoring snapshot was recorded during this interval.
            </p>
          )}
        </div>
      )}

      {showLegend && (
        <div className="pt-1">
          <StatusTimelineLegend />
        </div>
      )}
    </div>
  );
}
