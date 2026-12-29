"use client";

import { useSyncExternalStore } from "react";

interface WatchPartyLocalTimeProps {
  scheduledStartAtMs: number;
  serverTimeMs?: number | null;
  state?: "SCHEDULED" | "LIVE" | "COMPLETED" | "CANCELLED" | "EXPIRED";
}

function subscribe() {
  return () => {};
}

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}

function formatDateTime(ms: number, useUtc: boolean): string {
  const date = new Date(ms);
  const formatter = new Intl.DateTimeFormat(useUtc ? "en-US" : undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...(useUtc ? { timeZone: "UTC", timeZoneName: "short" } : { timeZoneName: "short" }),
  });
  return formatter.format(date);
}

function formatCompactStatus(
  scheduledStartAtMs: number,
  referenceMs: number,
  state?: WatchPartyLocalTimeProps["state"]
): string | null {
  if (state === "LIVE") return "In progress";
  if (state !== "SCHEDULED") return null;

  const diffMs = scheduledStartAtMs - referenceMs;
  if (diffMs <= 0) return "Starting soon";

  const totalMinutes = Math.ceil(diffMs / 60_000);
  if (totalMinutes < 60) {
    return `In ${totalMinutes} min`;
  }

  const totalHours = Math.round(totalMinutes / 60);
  if (totalHours < 24) {
    return totalHours === 1 ? "In 1 hr" : `In ${totalHours} hrs`;
  }

  const totalDays = Math.round(totalHours / 24);
  return totalDays === 1 ? "In 1 day" : `In ${totalDays} days`;
}

export function WatchPartyLocalTime({
  scheduledStartAtMs,
  serverTimeMs,
  state,
}: WatchPartyLocalTimeProps) {
  const mounted = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  const date = new Date(scheduledStartAtMs);
  if (!Number.isFinite(scheduledStartAtMs) || Number.isNaN(date.getTime())) {
    return null;
  }
  const iso = date.toISOString();
  const display = formatDateTime(scheduledStartAtMs, !mounted);
  const statusHint = mounted
    ? formatCompactStatus(scheduledStartAtMs, serverTimeMs ?? scheduledStartAtMs, state)
    : null;

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[var(--text-secondary)]">
      <time dateTime={iso} className="font-mono-meta text-xs text-[var(--text-primary)]">
        {display}
      </time>
      {statusHint ? (
        <span className="font-mono-meta text-xs text-[var(--text-tertiary)]">
          · {statusHint}
        </span>
      ) : null}
    </span>
  );
}
