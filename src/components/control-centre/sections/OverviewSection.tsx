"use client";

import React from "react";
import type { AdminOverview, PublishedConfigRecord } from "@/lib/control-centre/types";
import type { AdminSectionId } from "@/lib/control-centre/error-normalization";
import { formatUtcTimestamp } from "@/lib/control-centre/bff-helpers";
import {
  LATEST_PUBLISHED_FALLBACK,
  REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE,
} from "@/lib/control-centre/compatibility";
import {
  AlertBanner,
  SectionCard,
  StatusBadge,
} from "@/components/control-centre/ui/AdminPrimitives";

interface OverviewSectionProps {
  overview: AdminOverview;
  published: PublishedConfigRecord;
  latestAndroidTag: string;
  latestAndroidVersionCode: number;
  dirty: boolean;
  onOpenSection: (sec: AdminSectionId) => void;
  onOpenPublish: () => void;
}

export function OverviewSection({
  overview,
  published,
  latestAndroidTag,
  latestAndroidVersionCode,
  dirty,
  onOpenSection,
  onOpenPublish,
}: OverviewSectionProps) {
  const isClientCompatible =
    latestAndroidVersionCode >= REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE;

  return (
    <div className="space-y-6">
      {/* Live Status Hero */}
      <SectionCard
        title={`Published Revision #${overview.publishedRevision}`}
        description={`${overview.publishedSummary} — published ${formatUtcTimestamp(overview.publishedAt)} by ${overview.publishedByEmail}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="success">LIVE REVISION #{overview.publishedRevision}</StatusBadge>
            {dirty ? (
              <StatusBadge tone="warning">UNSAVED EDITS</StatusBadge>
            ) : overview.hasUnpublishedChanges ? (
              <StatusBadge tone="accent">DRAFT SAVED (UNPUBLISHED)</StatusBadge>
            ) : (
              <StatusBadge tone="neutral">DRAFT IN SYNC</StatusBadge>
            )}
          </div>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Enabled Features"
            value={`${overview.enabledFeatureCount} / ${overview.totalFeatureCount}`}
            hint="Allowlisted remote capabilities"
            badge={
              <StatusBadge tone={isClientCompatible ? "success" : "warning"}>
                {isClientCompatible
                  ? `Active on ${latestAndroidTag}`
                  : `Requires vCode ${REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE}+`}
              </StatusBadge>
            }
            onClick={() => onOpenSection("features")}
          />
          <MetricCard
            label="Maintenance State"
            value={
              overview.maintenance.enabled
                ? `${overview.maintenance.mode.toUpperCase()} ACTIVE`
                : "Normal Operation"
            }
            hint={
              overview.maintenance.enabled
                ? overview.maintenance.title || "Active maintenance banner"
                : "No global maintenance banner"
            }
            badge={
              <StatusBadge tone={overview.maintenance.enabled ? "warning" : "success"}>
                {overview.maintenance.enabled ? "Notice Live" : "Healthy"}
              </StatusBadge>
            }
            onClick={() => onOpenSection("maintenance")}
          />
          <MetricCard
            label="Minimum Android Build"
            value={
              overview.versionPolicy.minimumSupportedVersionCode > 0
                ? `vCode ${overview.versionPolicy.minimumSupportedVersionCode}`
                : "Unrestricted"
            }
            hint={
              overview.versionPolicy.enforcementEnabled
                ? "Blocking update dialog enabled"
                : "Advisory recommendation only"
            }
            badge={
              <StatusBadge tone={overview.versionPolicy.enforcementEnabled ? "danger" : "neutral"}>
                {overview.versionPolicy.enforcementEnabled ? "Enforced" : "Advisory"}
              </StatusBadge>
            }
            onClick={() => onOpenSection("version")}
          />
          <MetricCard
            label="Latest Published APK"
            value={latestAndroidTag || LATEST_PUBLISHED_FALLBACK.tagName}
            hint={`Schema v${overview.schemaVersion} • ETag ${published.etag}`}
            badge={
              <StatusBadge tone={isClientCompatible ? "success" : "neutral"}>
                vCode {latestAndroidVersionCode}
              </StatusBadge>
            }
            onClick={() => onOpenSection("version")}
          />
        </div>
      </SectionCard>

      {!isClientCompatible && (
        <AlertBanner
          tone="info"
          title={`Latest public release (${latestAndroidTag}, vCode ${latestAndroidVersionCode}) predates Remote Control Plane`}
          message={`Remote feature flags, maintenance banners, and SDUI components activate automatically on Android vCode ${REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE}+. Publishing changes now safely stores them for compatible builds without affecting ${latestAndroidTag} users.`}
          action={
            <button
              type="button"
              onClick={() => onOpenSection("version")}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              View Compatibility →
            </button>
          }
        />
      )}

      {overview.hasUnpublishedChanges && (
        <div className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-container)] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Saved draft has {overview.pendingDiff.length} unpublished{" "}
              {overview.pendingDiff.length === 1 ? "change" : "changes"}
            </p>
            <ul className="space-y-1 text-xs font-mono-meta text-[var(--text-secondary)]">
              {overview.pendingDiff.map((line, i) => (
                <li key={i} className="break-words">
                  • {line}
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={onOpenPublish}
            className="shrink-0 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-4 py-2 text-xs font-medium text-[var(--accent-on)] cursor-pointer"
          >
            Review & Publish
          </button>
        </div>
      )}

      {/* Recent Activity */}
      <SectionCard
        title="Recent Administrative Activity"
        description="Latest configuration draft saves, live publishes, and rollbacks."
        actions={
          <button
            type="button"
            onClick={() => onOpenSection("audit")}
            className="text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
          >
            View full audit log →
          </button>
        }
      >
        {overview.recentAudit.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No administrative events recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {overview.recentAudit.map((ev) => (
              <div
                key={ev.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <StatusBadge tone="neutral">{ev.action}</StatusBadge>
                  {ev.revision != null && (
                    <span className="font-mono-meta text-[11px] text-[var(--text-secondary)]">
                      Rev #{ev.revision}
                    </span>
                  )}
                  <span className="font-medium text-[var(--text-primary)] break-words">
                    {ev.summary}
                  </span>
                </div>
                <div className="font-mono-meta text-[11px] text-[var(--text-tertiary)] shrink-0">
                  {ev.actorEmail} • {formatUtcTimestamp(ev.timestamp)}
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

function MetricCard({
  label,
  value,
  hint,
  badge,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  badge: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 text-left hover:border-[var(--border-strong)] hover:bg-[var(--surface-secondary)] transition-colors cursor-pointer flex flex-col justify-between gap-2.5"
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="text-[11px] font-mono-meta uppercase tracking-wider text-[var(--text-tertiary)]">
          {label}
        </span>
        {badge}
      </div>
      <div>
        <p className="font-mono-meta text-base font-semibold text-[var(--text-primary)] truncate">
          {value}
        </p>
        <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">{hint}</p>
      </div>
    </button>
  );
}
