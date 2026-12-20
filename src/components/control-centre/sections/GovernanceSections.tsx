"use client";

import React from "react";
import type {
  AdminPrincipal,
  AuditEventRecord,
  CapabilitiesCatalog,
  RevisionRecord,
} from "@/lib/control-centre/types";
import { formatDateTime } from "@/lib/control-centre/format-datetime";
import { SectionCard, StatusBadge } from "@/components/control-centre/ui/AdminPrimitives";

export function HistorySection({
  revisions,
  currentRevision,
  rollingBackRev,
  disableRollback = false,
  onRollback,
}: {
  revisions: RevisionRecord[];
  currentRevision: number;
  rollingBackRev: number | null;
  disableRollback?: boolean;
  onRollback: (revision: number) => void;
}) {
  return (
    <SectionCard
      title="Published Changes"
      description="Every published update is saved as a permanent snapshot so you can review what changed or restore previous settings."
    >
      {revisions.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">
          No published changes recorded yet.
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
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {isCurrent ? (
                      <StatusBadge tone="success">Currently Live</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">Previous Update</StatusBadge>
                    )}
                    {rev.rollbackFromRevision != null && (
                      <StatusBadge tone="accent">Rollback</StatusBadge>
                    )}
                  </div>
                  <p className="text-sm font-medium text-[var(--text-primary)] break-words">
                    {rev.summary || "Published settings update"}
                  </p>
                  <p className="text-xs text-[var(--text-tertiary)] break-words">
                    Published by {rev.publishedByEmail || "Administrator"} on{" "}
                    {formatDateTime(rev.publishedAt)}
                  </p>
                  <details className="text-[11px] text-[var(--text-tertiary)]">
                    <summary className="cursor-pointer select-none hover:text-[var(--text-secondary)]">
                      Technical details
                    </summary>
                    <p className="mt-1 font-mono-meta">
                      Snapshot revision #{rev.revision}
                      {rev.rollbackFromRevision != null
                        ? ` (restored from snapshot #${rev.rollbackFromRevision})`
                        : ""}
                    </p>
                  </details>
                </div>

                {!isCurrent && (
                  <button
                    type="button"
                    disabled={rollingBackRev !== null || disableRollback}
                    onClick={() => onRollback(rev.revision)}
                    className="shrink-0 self-start sm:self-center min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--surface-secondary)] disabled:opacity-45 cursor-pointer"
                  >
                    {rollingBackRev === rev.revision ? "Restoring…" : "Restore these settings"}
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

function formatAuditBadge(action: string): {
  label: string;
  tone: "success" | "warning" | "neutral";
} {
  const clean = action.toLowerCase();
  if (clean === "publish") return { label: "Published", tone: "success" };
  if (clean === "rollback") return { label: "Rollback", tone: "warning" };
  return { label: "Updated", tone: "neutral" };
}

export function AuditSection({ events }: { events: AuditEventRecord[] }) {
  return (
    <SectionCard
      title="Activity Log"
      description="Chronological record of published updates, service changes, and restored settings."
    >
      {events.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">No activity recorded yet.</p>
      ) : (
        <div className="space-y-3">
          {events.map((ev) => {
            const badge = formatAuditBadge(ev.action);
            return (
              <div
                key={ev.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/40 p-4 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                    <span className="font-medium text-[var(--text-primary)] break-words">
                      {ev.summary}
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--text-tertiary)] break-words">
                    {ev.actorEmail} • {formatDateTime(ev.timestamp)}
                  </span>
                </div>
                {(ev.diffSummary.length > 0 || ev.revision != null) && (
                  <details className="text-[11px] text-[var(--text-tertiary)]">
                    <summary className="cursor-pointer select-none hover:text-[var(--text-secondary)]">
                      Technical details
                    </summary>
                    <div className="mt-1.5 space-y-1 font-mono-meta text-[var(--text-secondary)]">
                      {ev.revision != null && <p>Snapshot revision #{ev.revision}</p>}
                      {ev.diffSummary.length > 0 && (
                        <ul className="space-y-0.5">
                          {ev.diffSummary.map((line, i) => (
                            <li key={i} className="break-words">
                              • {line}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </details>
                )}
              </div>
            );
          })}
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

        <div className="mt-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
          <button
            type="button"
            onClick={onRefreshWorkspace}
            className="w-full sm:w-auto min-h-[40px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            Reload Control Plane State
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => onSignOut(false)}
            className="w-full sm:w-auto min-h-[40px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            Sign Out Browser Session
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => onSignOut(true)}
            className="w-full sm:w-auto min-h-[40px] rounded-lg border border-[var(--status-danger)]/45 bg-[var(--status-danger-bg)] px-4 py-2 text-xs font-medium text-[var(--status-danger)] hover:opacity-90 cursor-pointer"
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
