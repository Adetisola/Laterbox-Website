"use client";

import React from "react";
import type { ServiceStatus, StatusRange, TimelineSegment } from "@/lib/control-centre/types";
import {
  getServiceStatusMeta,
  getStatusRangeLabels,
} from "@/lib/control-centre/system-status";
import { formatLocalDateTime, getBrowserTimeZoneLabel } from "@/lib/control-centre/format-datetime";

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
  const [activeIdx, setActiveIdx] = React.useState<number | null>(null);
  const { startLabel, endLabel } = getStatusRangeLabels(range);
  const tzLabel = React.useMemo(() => getBrowserTimeZoneLabel(), []);

  const selected = activeIdx !== null ? segments[activeIdx] ?? null : null;
  const selectedMeta = selected ? getServiceStatusMeta(selected.status) : null;

  return (
    <div className="space-y-1.5 min-w-0">
      <div
        role="group"
        aria-label={label}
        className={`flex w-full items-stretch ${compact ? "gap-[2px] h-5" : "gap-[2px] sm:gap-[3px] h-8"}`}
        onMouseLeave={() => setActiveIdx(null)}
      >
        {segments.map((seg, idx) => {
          const meta = getServiceStatusMeta(seg.status);
          const isSelected = activeIdx === idx;
          return (
            <button
              key={seg.startMs}
              type="button"
              onMouseEnter={() => setActiveIdx(idx)}
              onFocus={() => setActiveIdx(idx)}
              onClick={() => setActiveIdx((prev) => (prev === idx ? null : idx))}
              aria-label={`${formatLocalDateTime(seg.startIso)}: ${meta.label}${
                seg.avgLatencyMs !== null ? `, ${seg.avgLatencyMs}ms` : ""
              }`}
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

      {/* Start / End Axis Labels */}
      <div className="flex items-center justify-between text-[10px] font-mono-meta text-[var(--text-tertiary)]">
        <span>{startLabel}</span>
        {!compact && selected && selectedMeta ? (
          <span className="truncate px-2 text-[var(--text-primary)]">
            {formatLocalDateTime(selected.startIso)} ({tzLabel}) · {selectedMeta.label}
          </span>
        ) : (
          <span className="hidden sm:inline">
            {segments.length} intervals · worst observed status
          </span>
        )}
        <span>{endLabel}</span>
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
              {formatLocalDateTime(selected.startIso)} – {formatLocalDateTime(selected.endIso)} ({tzLabel})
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
