"use client";

import React from "react";
import type {
  AdminPrincipal,
  AuditEventRecord,
  CapabilitiesCatalog,
  RevisionRecord,
} from "@/lib/control-centre/types";
import { formatUtcTimestamp } from "@/lib/control-centre/bff-helpers";
import { SectionCard, StatusBadge } from "@/components/control-centre/ui/AdminPrimitives";

export function HistorySection({
  revisions,
  currentRevision,
  rollingBackRev,
  onRollback,
}: {
  revisions: RevisionRecord[];
  currentRevision: number;
  rollingBackRev: number | null;
  onRollback: (revision: number) => void;
}) {
  return (
    <SectionCard
      title="Configuration Revision History"
      description="Every published snapshot is stored immutably. Roll back safely in a single atomic transaction."
    >
      {revisions.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">
          No published revisions recorded yet.
        </p>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)]">
          {revisions.map((rev) => {
            const isCurrent = rev.revision === currentRevision;
            return (
              <div
                key={rev.revision}
                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-meta text-sm font-semibold text-[var(--text-primary)]">
                      Revision #{rev.revision}
                    </span>
                    {isCurrent ? (
                      <StatusBadge tone="success">CURRENTLY LIVE</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">Historical Snapshot</StatusBadge>
                    )}
                    {rev.rollbackFromRevision != null && (
                      <StatusBadge tone="accent">
                        Rollback from #{rev.rollbackFromRevision}
                      </StatusBadge>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-primary)] break-words">{rev.summary}</p>
                  <p className="text-[11px] font-mono-meta text-[var(--text-tertiary)]">
                    {rev.publishedByEmail} • {formatUtcTimestamp(rev.publishedAt)}
                  </p>
                </div>

                {!isCurrent && (
                  <button
                    type="button"
                    disabled={rollingBackRev !== null}
                    onClick={() => onRollback(rev.revision)}
                    className="shrink-0 self-start sm:self-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] disabled:opacity-45 cursor-pointer"
                  >
                    {rollingBackRev === rev.revision
                      ? "Rolling back…"
                      : `Roll Back to #${rev.revision}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

export function AuditSection({ events }: { events: AuditEventRecord[] }) {
  return (
    <SectionCard
      title="Administrative Audit Log"
      description="Append-only security record of all draft saves, live publishes, and revision rollbacks."
    >
      {events.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">No audit records recorded yet.</p>
      ) : (
        <div className="space-y-3">
          {events.map((ev) => (
            <div
              key={ev.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/40 p-4 space-y-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <StatusBadge
                    tone={
                      ev.action === "publish"
                        ? "success"
                        : ev.action === "rollback"
                        ? "warning"
                        : "neutral"
                    }
                  >
                    {ev.action.toUpperCase()}
                  </StatusBadge>
                  {ev.revision != null && (
                    <span className="font-mono-meta text-[11px] text-[var(--text-secondary)]">
                      Rev #{ev.revision}
                    </span>
                  )}
                  <span className="font-medium text-[var(--text-primary)] break-words">
                    {ev.summary}
                  </span>
                </div>
                <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">
                  {ev.actorEmail} • {formatUtcTimestamp(ev.timestamp)}
                </span>
              </div>
              {ev.diffSummary.length > 0 && (
                <ul className="space-y-1 font-mono-meta text-[11px] text-[var(--text-secondary)]">
                  {ev.diffSummary.map((line, i) => (
                    <li key={i} className="break-words">
                      • {line}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

export function AdminSettingsSection({
  principal,
  catalog,
  signingOut,
  onSignOut,
  onRefreshWorkspace,
}: {
  principal: AdminPrincipal;
  catalog: CapabilitiesCatalog | null;
  signingOut: boolean;
  onSignOut: (revokeTokens: boolean) => void;
  onRefreshWorkspace: () => void;
}) {
  return (
    <div className="space-y-6">
      <SectionCard
        title="Administrator Identity & Session"
        description="Verified server-side by FastAPI using Firebase Admin SDK with admin custom claims and revocation checks."
      >
        <dl className="grid gap-3 sm:grid-cols-3 text-xs rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-4">
          <div>
            <dt className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">Firebase UID</dt>
            <dd className="mt-1 font-mono-meta font-medium break-all text-[var(--text-primary)]">
              {principal.uid}
            </dd>
          </div>
          <div>
            <dt className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">Email</dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)] break-all">
              {principal.email || "—"}
            </dd>
          </div>
          <div>
            <dt className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">Authorization</dt>
            <dd className="mt-1">
              <StatusBadge tone="success">ADMIN CLAIM VERIFIED</StatusBadge>
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRefreshWorkspace}
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            Reload Control Plane State
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => onSignOut(false)}
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            Sign Out Browser Session
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => onSignOut(true)}
            className="rounded-lg border border-[var(--status-danger)]/45 bg-[var(--status-danger-bg)] px-4 py-2 text-xs font-medium text-[var(--status-danger)] hover:opacity-90 cursor-pointer"
          >
            Revoke All Active Sessions Globally
          </button>
        </div>
      </SectionCard>

      {catalog && (
        <SectionCard
          title="Registered Android Capability Allowlists"
          description="Backend-enforced capability contracts accepted by Laterbox Android RemoteConfigValidator."
        >
          <div className="grid gap-4 sm:grid-cols-3 text-xs font-mono-meta">
            <div>
              <p className="text-[var(--text-tertiary)] mb-1.5">UI Component Types</p>
              <ul className="space-y-1 text-[var(--text-primary)]">
                {catalog.uiComponentTypes.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[var(--text-tertiary)] mb-1.5">Allowlisted Rails</p>
              <ul className="space-y-1 text-[var(--text-primary)]">
                {catalog.railIds.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[var(--text-tertiary)] mb-1.5">Allowlisted Destinations</p>
              <ul className="space-y-1 text-[var(--text-primary)]">
                {catalog.destinations.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
