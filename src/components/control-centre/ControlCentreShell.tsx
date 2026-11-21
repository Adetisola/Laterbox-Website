"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ControlCentreAuthGate } from "@/components/control-centre/ControlCentreAuthGate";
import { PublishDiffModal } from "@/components/control-centre/PublishDiffModal";
import { signOutFirebaseClient } from "@/lib/control-centre/firebase-client";
import { formatUtcTimestamp } from "@/lib/control-centre/bff-helpers";
import type {
  AdminOverview,
  AdminPrincipal,
  AnnouncementItem,
  AuditEventRecord,
  CapabilitiesCatalog,
  ConfigPayload,
  DraftConfigRecord,
  DraftValidationResult,
  MaintenanceMode,
  PublishedConfigRecord,
  RevisionRecord,
  UiComponentConfig,
  UiComponentType,
} from "@/lib/control-centre/types";

type NavSection =
  | "overview"
  | "application"
  | "features"
  | "maintenance"
  | "ui"
  | "version"
  | "history"
  | "audit"
  | "settings";

const NAV_ITEMS: Array<{ id: NavSection; label: string; group: string }> = [
  { id: "overview", label: "Overview", group: "Monitor" },
  { id: "application", label: "Application Config", group: "Configure" },
  { id: "features", label: "Feature Management", group: "Configure" },
  { id: "maintenance", label: "Maintenance & Notices", group: "Configure" },
  { id: "ui", label: "UI Configuration", group: "Configure" },
  { id: "version", label: "Version & Release Policy", group: "Policy" },
  { id: "history", label: "Configuration History", group: "Governance" },
  { id: "audit", label: "Audit Log", group: "Governance" },
  { id: "settings", label: "Administrator Settings", group: "Governance" },
];

async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/admin/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.detail || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export function ControlCentreShell() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [principal, setPrincipal] = useState<AdminPrincipal | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>("overview");
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    kind: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [catalog, setCatalog] = useState<CapabilitiesCatalog | null>(null);
  const [published, setPublished] = useState<PublishedConfigRecord | null>(null);
  const [draftConfig, setDraftConfig] = useState<ConfigPayload | null>(null);
  const [revisions, setRevisions] = useState<RevisionRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [dirty, setDirty] = useState(false);

  const [savingDraft, setSavingDraft] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<DraftValidationResult | null>(null);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [rollingBackRev, setRollingBackRev] = useState<number | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const loadWorkspace = useCallback(async (withSpinner = false) => {
    if (withSpinner) {
      setLoadingWorkspace(true);
    }
    try {
      const me = await adminFetch<AdminPrincipal>("me");
      setPrincipal(me);

      const [ov, cat, pub, drf, revRes, audRes] = await Promise.all([
        adminFetch<AdminOverview>("overview"),
        adminFetch<CapabilitiesCatalog>("capabilities"),
        adminFetch<PublishedConfigRecord>("published"),
        adminFetch<DraftConfigRecord>("draft"),
        adminFetch<{ revisions: RevisionRecord[] }>("revisions?limit=30"),
        adminFetch<{ events: AuditEventRecord[] }>("audit?limit=50"),
      ]);

      setOverview(ov);
      setCatalog(cat);
      setPublished(pub);
      setDraftConfig(structuredClone(drf.config));
      setRevisions(revRes.revisions || []);
      setAuditEvents(audRes.events || []);
      setDirty(false);
      setAuthError(null);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        setPrincipal(null);
      } else {
        setBannerMessage({
          kind: "error",
          text: err instanceof Error ? err.message : "Failed loading Control Centre data.",
        });
      }
    } finally {
      setCheckingAuth(false);
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadWorkspace(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadWorkspace]);

  function updateDraft(mutator: (prev: ConfigPayload) => ConfigPayload) {
    setDraftConfig((prev) => {
      if (!prev) return prev;
      const next = mutator(structuredClone(prev));
      setDirty(true);
      setValidationResult(null);
      return next;
    });
  }

  async function handleSaveDraft(): Promise<boolean> {
    if (!draftConfig) return false;
    setSavingDraft(true);
    setBannerMessage(null);
    try {
      const saved = await adminFetch<DraftConfigRecord>("draft", {
        method: "PUT",
        body: JSON.stringify({ config: draftConfig }),
      });
      setDraftConfig(structuredClone(saved.config));
      setDirty(false);
      const ov = await adminFetch<AdminOverview>("overview");
      setOverview(ov);
      setBannerMessage({ kind: "success", text: "Draft configuration saved safely." });
      return true;
    } catch (err) {
      setBannerMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed saving draft.",
      });
      return false;
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleValidateDraft(): Promise<DraftValidationResult | null> {
    if (!draftConfig) return null;
    setValidating(true);
    setBannerMessage(null);
    try {
      const result = await adminFetch<DraftValidationResult>("draft/validate", {
        method: "POST",
        body: JSON.stringify({ config: draftConfig }),
      });
      setValidationResult(result);
      if (!result.valid) {
        setBannerMessage({
          kind: "error",
          text: `Validation found ${result.errors.length} issue(s). Review fields before publishing.`,
        });
      } else {
        setBannerMessage({
          kind: "info",
          text:
            result.diff.length > 0
              ? `Validation passed with ${result.diff.length} pending change(s).`
              : "Validation passed. Draft matches published configuration.",
        });
      }
      return result;
    } catch (err) {
      setBannerMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Validation request failed.",
      });
      return null;
    } finally {
      setValidating(false);
    }
  }

  async function handleOpenPublishModal() {
    if (!draftConfig) return;
    if (dirty) {
      const savedOk = await handleSaveDraft();
      if (!savedOk) return;
    }
    const val = await handleValidateDraft();
    if (val) {
      setPublishModalOpen(true);
    }
  }

  async function handleConfirmPublish(summary: string) {
    if (!published) return;
    setPublishing(true);
    try {
      const nextPub = await adminFetch<PublishedConfigRecord>("publish", {
        method: "POST",
        body: JSON.stringify({
          expectedBaseRevision: published.revision,
          summary,
          confirm: true,
        }),
      });
      setPublishModalOpen(false);
      await loadWorkspace();
      setBannerMessage({
        kind: "success",
        text: `Published revision #${nextPub.revision} live to Android clients.`,
      });
    } finally {
      setPublishing(false);
    }
  }

  async function handleRollback(targetRevision: number) {
    if (!published) return;
    const confirmed = window.confirm(
      `Roll back live configuration from revision #${published.revision} to revision #${targetRevision}?`
    );
    if (!confirmed) return;

    setRollingBackRev(targetRevision);
    setBannerMessage(null);
    try {
      const nextPub = await adminFetch<PublishedConfigRecord>("rollback", {
        method: "POST",
        body: JSON.stringify({
          targetRevision,
          expectedCurrentRevision: published.revision,
          summary: `Rolled back to revision #${targetRevision}`,
        }),
      });
      await loadWorkspace();
      setBannerMessage({
        kind: "success",
        text: `Rolled back cleanly — live configuration is now revision #${nextPub.revision}.`,
      });
    } catch (err) {
      setBannerMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Rollback failed.",
      });
    } finally {
      setRollingBackRev(null);
    }
  }

  async function handleSignOut(revokeTokens: boolean) {
    setSigningOut(true);
    try {
      await fetch(`/api/auth/session${revokeTokens ? "?revoke=1" : ""}`, {
        method: "DELETE",
      });
      await signOutFirebaseClient();
      setPrincipal(null);
    } finally {
      setSigningOut(false);
    }
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)]">
        <div className="text-center space-y-2">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent-primary)] border-t-transparent" />
          <p className="text-xs font-mono-meta text-[var(--text-secondary)]">
            Checking Control Centre session…
          </p>
        </div>
      </div>
    );
  }

  if (!principal) {
    return (
      <ControlCentreAuthGate
        externalError={authError}
        onAuthenticated={async () => {
          setCheckingAuth(true);
          await loadWorkspace();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface-primary)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-sm font-semibold text-[var(--accent-on)]">
              L
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-editorial text-lg font-medium tracking-tight">
                  Laterbox Control Centre
                </span>
                <span className="rounded-full bg-[var(--surface-secondary)] px-2 py-0.5 text-[11px] font-mono-meta text-[var(--text-secondary)]">
                  Rev #{published?.revision ?? 0}
                </span>
                {(dirty || overview?.hasUnpublishedChanges) && (
                  <span className="rounded-full bg-[var(--accent-container)] px-2.5 py-0.5 text-[11px] font-mono-meta text-[var(--accent-primary)] font-medium">
                    {dirty ? "Unsaved edits" : "Unpublished draft"}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-mono-meta text-[var(--text-tertiary)]">
                Signed in as {principal.email || principal.uid}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSaveDraft()}
              disabled={!dirty || savingDraft || loadingWorkspace}
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-45 cursor-pointer"
            >
              {savingDraft ? "Saving…" : "Save Draft"}
            </button>
            <button
              type="button"
              onClick={() => void handleValidateDraft()}
              disabled={!draftConfig || validating || loadingWorkspace}
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-45 cursor-pointer"
            >
              {validating ? "Validating…" : "Validate & Diff"}
            </button>
            <button
              type="button"
              onClick={() => void handleOpenPublishModal()}
              disabled={!draftConfig || publishing || loadingWorkspace}
              className="rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-4 py-1.5 text-xs font-medium text-[var(--accent-on)] disabled:opacity-45 cursor-pointer"
            >
              Review & Publish
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut(false)}
              disabled={signingOut}
              className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-6 py-6 md:flex-row">
        {/* Sidebar */}
        <aside className="w-full shrink-0 md:w-64">
          <nav
            aria-label="Control Centre Sections"
            className="sticky top-24 space-y-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-2.5"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--accent-container)] text-[var(--accent-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="text-[10px] font-mono-meta uppercase tracking-wider opacity-70">
                    {item.group}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Workspace Content */}
        <main className="min-w-0 flex-1 space-y-6">
          {bannerMessage && (
            <div
              role="status"
              className={`rounded-2xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
                bannerMessage.kind === "error"
                  ? "border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-[var(--status-danger)]"
                  : bannerMessage.kind === "success"
                  ? "border-[var(--status-success)]/40 bg-[var(--status-success)]/10 text-[var(--status-success)]"
                  : "border-[var(--border-strong)] bg-[var(--surface-secondary)] text-[var(--text-primary)]"
              }`}
            >
              <span>{bannerMessage.text}</span>
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                className="font-mono-meta text-[11px] opacity-80 hover:opacity-100 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {loadingWorkspace && !draftConfig ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-10 text-center text-xs font-mono-meta text-[var(--text-secondary)]">
              Loading Control Plane configuration…
            </div>
          ) : (
            <>
              {activeSection === "overview" && overview && published && (
                <OverviewSection
                  overview={overview}
                  published={published}
                  onOpenSection={setActiveSection}
                  onOpenPublish={() => void handleOpenPublishModal()}
                />
              )}

              {activeSection === "application" && draftConfig && (
                <ApplicationConfigSection
                  config={draftConfig}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "features" && draftConfig && catalog && (
                <FeatureManagementSection
                  config={draftConfig}
                  catalog={catalog}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "maintenance" && draftConfig && catalog && (
                <MaintenanceAndAnnouncementsSection
                  config={draftConfig}
                  destinations={catalog.destinations}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "ui" && draftConfig && catalog && (
                <UiConfigurationSection
                  config={draftConfig}
                  catalog={catalog}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "version" && draftConfig && (
                <VersionPolicySection config={draftConfig} onChange={updateDraft} />
              )}

              {activeSection === "history" && published && (
                <HistorySection
                  revisions={revisions}
                  currentRevision={published.revision}
                  rollingBackRev={rollingBackRev}
                  onRollback={(rev) => void handleRollback(rev)}
                />
              )}

              {activeSection === "audit" && <AuditSection events={auditEvents} />}

              {activeSection === "settings" && (
                <AdminSettingsSection
                  principal={principal}
                  catalog={catalog}
                  signingOut={signingOut}
                  onSignOut={(revoke) => void handleSignOut(revoke)}
                  onRefreshWorkspace={() => void loadWorkspace()}
                />
              )}
            </>
          )}
        </main>
      </div>

      <PublishDiffModal
        open={publishModalOpen}
        baseRevision={published?.revision ?? 0}
        validation={validationResult}
        publishing={publishing}
        onClose={() => setPublishModalOpen(false)}
        onConfirmPublish={handleConfirmPublish}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 1: Overview                                                         */
/* -------------------------------------------------------------------------- */

function OverviewSection({
  overview,
  published,
  onOpenSection,
  onOpenPublish,
}: {
  overview: AdminOverview;
  published: PublishedConfigRecord;
  onOpenSection: (sec: NavSection) => void;
  onOpenPublish: () => void;
}) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6">
        <p className="text-xs font-mono-meta uppercase tracking-wider text-[var(--accent-primary)]">
          Control Plane Status
        </p>
        <h2 className="font-editorial text-2xl font-medium mt-1">
          Published Revision #{overview.publishedRevision}
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          {overview.publishedSummary} — published {formatUtcTimestamp(overview.publishedAt)} by{" "}
          <span className="font-mono-meta">{overview.publishedByEmail}</span>
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Enabled Features"
            value={`${overview.enabledFeatureCount} / ${overview.totalFeatureCount}`}
            hint="Allowlisted remote capabilities"
            onClick={() => onOpenSection("features")}
          />
          <StatCard
            label="Maintenance Mode"
            value={overview.maintenance.enabled ? overview.maintenance.mode.toUpperCase() : "NONE"}
            hint={
              overview.maintenance.enabled
                ? "Local offline access preserved"
                : "Normal operation"
            }
            onClick={() => onOpenSection("maintenance")}
          />
          <StatCard
            label="Minimum Android Build"
            value={
              overview.versionPolicy.minimumSupportedVersionCode > 0
                ? `vCode ${overview.versionPolicy.minimumSupportedVersionCode}`
                : "Unrestricted"
            }
            hint={
              overview.versionPolicy.enforcementEnabled ? "Blocking enforced" : "Advisory only"
            }
            onClick={() => onOpenSection("version")}
          />
          <StatCard
            label="Published ETag"
            value={published.etag}
            hint={`Schema v${overview.schemaVersion}`}
            onClick={() => onOpenSection("application")}
          />
        </div>
      </div>

      {overview.hasUnpublishedChanges && (
        <div className="rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--accent-container)] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Draft differs from published revision #{overview.publishedRevision}
            </p>
            <ul className="mt-1.5 space-y-1 text-xs font-mono-meta text-[var(--text-secondary)]">
              {overview.pendingDiff.map((line, i) => (
                <li key={i}>• {line}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={onOpenPublish}
            className="shrink-0 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-4 py-2 text-xs font-medium text-[var(--accent-on)] cursor-pointer"
          >
            Review & Publish
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-editorial text-lg font-medium">Recent Activity</h3>
          <button
            type="button"
            onClick={() => onOpenSection("audit")}
            className="text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
          >
            View full audit log
          </button>
        </div>
        {overview.recentAudit.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No audit events recorded yet.</p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {overview.recentAudit.map((ev) => (
              <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                <div>
                  <span className="font-mono-meta uppercase text-[11px] rounded bg-[var(--surface-secondary)] px-1.5 py-0.5 mr-2">
                    {ev.action}
                  </span>
                  <span className="font-medium text-[var(--text-primary)]">{ev.summary}</span>
                </div>
                <div className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">
                  {ev.actorEmail} • {formatUtcTimestamp(ev.timestamp)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/60 p-4 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer"
    >
      <p className="text-[11px] font-mono-meta uppercase tracking-wider text-[var(--text-tertiary)]">
        {label}
      </p>
      <p className="mt-1.5 font-mono-meta text-base font-semibold text-[var(--text-primary)] truncate">
        {value}
      </p>
      <p className="mt-1 text-xs text-[var(--text-secondary)]">{hint}</p>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 2: Application Configuration                                        */
/* -------------------------------------------------------------------------- */

function ApplicationConfigSection({
  config,
  onChange,
}: {
  config: ConfigPayload;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}) {
  return (
    <div className="space-y-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6">
      <div>
        <h2 className="font-editorial text-2xl font-medium">Application Configuration</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Control client refresh intervals, stale cache lifetime, and optional configuration expiration.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
            Minimum Refresh Interval (seconds, 60–86400)
          </label>
          <input
            type="number"
            min={60}
            max={86400}
            value={config.general.minRefreshIntervalSeconds}
            onChange={(e) => {
              const val = Math.max(60, Math.min(86400, Number(e.target.value) || 900));
              onChange((prev) => ({
                ...prev,
                general: { ...prev.general, minRefreshIntervalSeconds: val },
              }));
            }}
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-sm font-mono-meta"
          />
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            Android throttles foreground polling to avoid unnecessary requests.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
            Stale Cache Max Age (seconds, 300–2592000)
          </label>
          <input
            type="number"
            min={300}
            max={2592000}
            value={config.general.staleCacheMaxAgeSeconds}
            onChange={(e) => {
              const val = Math.max(300, Math.min(2592000, Number(e.target.value) || 604800));
              onChange((prev) => ({
                ...prev,
                general: { ...prev.general, staleCacheMaxAgeSeconds: val },
              }));
            }}
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-sm font-mono-meta"
          />
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            After this duration offline without refresh, Android reverts to bundled defaults.
          </p>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
          Optional Expiry Timestamp (ISO-8601 UTC, leave blank for non-expiring)
        </label>
        <input
          type="text"
          value={config.expiresAt ?? ""}
          placeholder="e.g. 2026-12-01T00:00:00Z"
          onChange={(e) => {
            const raw = e.target.value.trim();
            onChange((prev) => ({ ...prev, expiresAt: raw || null }));
          }}
          className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-sm font-mono-meta"
        />
      </div>

      <div>
        <h3 className="text-xs font-mono-meta uppercase tracking-wider text-[var(--text-tertiary)] mb-2">
          Draft JSON Preview
        </h3>
        <pre className="max-h-80 overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-4 text-[11px] font-mono-meta text-[var(--text-primary)]">
          {JSON.stringify(config, null, 2)}
        </pre>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 3: Feature Management                                               */
/* -------------------------------------------------------------------------- */

function FeatureManagementSection({
  config,
  catalog,
  onChange,
}: {
  config: ConfigPayload;
  catalog: CapabilitiesCatalog;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}) {
  return (
    <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6">
      <div>
        <h2 className="font-editorial text-2xl font-medium">Feature Management</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Toggle allowlisted capabilities safely without touching local Inbox, Reader, Collections, or Downloads.
        </p>
      </div>

      <div className="divide-y divide-[var(--border-subtle)]">
        {catalog.features.map((spec) => {
          const enabled = config.features[spec.key] ?? spec.default_enabled;
          return (
            <div key={spec.key} className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-meta text-xs font-semibold text-[var(--text-primary)]">
                    {spec.key}
                  </span>
                  <span className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5 text-[10px] font-mono-meta text-[var(--text-secondary)]">
                    min vCode {spec.min_supported_version_code}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">{spec.description}</p>
                <p className="text-[11px] text-[var(--text-tertiary)]">
                  Fallback when disabled: {spec.fallback_behaviour}
                </p>
              </div>

              <label className="inline-flex items-center gap-2.5 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    onChange((prev) => ({
                      ...prev,
                      features: { ...prev.features, [spec.key]: checked },
                    }));
                  }}
                  className="h-4 w-4 accent-[var(--accent-primary)] cursor-pointer"
                />
                <span className="text-xs font-mono-meta w-16 text-right">
                  {enabled ? "ENABLED" : "DISABLED"}
                </span>
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 4: Maintenance & Announcements                                      */
/* -------------------------------------------------------------------------- */

function MaintenanceAndAnnouncementsSection({
  config,
  destinations,
  onChange,
}: {
  config: ConfigPayload;
  destinations: string[];
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}) {
  const { maintenance, announcements } = config;

  function addAnnouncement() {
    let idx = announcements.length + 1;
    const existing = new Set(announcements.map((a) => a.id));
    while (existing.has(`notice-${idx}`)) {
      idx += 1;
    }
    const item: AnnouncementItem = {
      id: `notice-${idx}`,
      title: "Service Notice",
      message: "Local-first reading and saved downloads remain available offline.",
      severity: "info",
      surface: "inbox",
      dismissible: true,
      actionLabel: "",
      actionDestination: "",
      minVersionCode: 0,
      maxVersionCode: 0,
      enabled: true,
    };
    onChange((prev) => ({ ...prev, announcements: [...prev.announcements, item] }));
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-2xl font-medium">Maintenance Controls</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Pause remote streaming or announce service windows while preserving offline local storage access.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-mono-meta cursor-pointer">
            <input
              type="checkbox"
              checked={maintenance.enabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                onChange((prev) => ({
                  ...prev,
                  maintenance: {
                    ...prev.maintenance,
                    enabled,
                    mode: enabled && prev.maintenance.mode === "none" ? "partial" : !enabled ? "none" : prev.maintenance.mode,
                  },
                }));
              }}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
            {maintenance.enabled ? "MAINTENANCE ACTIVE" : "NORMAL"}
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Mode</label>
            <select
              value={maintenance.mode}
              onChange={(e) => {
                const mode = e.target.value as MaintenanceMode;
                onChange((prev) => ({
                  ...prev,
                  maintenance: {
                    ...prev.maintenance,
                    mode,
                    enabled: mode !== "none" ? prev.maintenance.enabled : false,
                  },
                }));
              }}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm"
            >
              <option value="none">none — No maintenance</option>
              <option value="partial">partial — Pause remote streaming & AI; local app stays normal</option>
              <option value="full">full — Prominent banner/dialog across online flows; offline stays usable</option>
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={maintenance.allowLocalOfflineAccess}
                onChange={(e) => {
                  const allow = e.target.checked;
                  onChange((prev) => ({
                    ...prev,
                    maintenance: { ...prev.maintenance, allowLocalOfflineAccess: allow },
                  }));
                }}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
              Preserve local Inbox, Reader, Collections, and Downloads access
            </label>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Banner Title</label>
            <input
              type="text"
              maxLength={120}
              value={maintenance.title}
              onChange={(e) => {
                const title = e.target.value;
                onChange((prev) => ({
                  ...prev,
                  maintenance: { ...prev.maintenance, title },
                }));
              }}
              placeholder="Scheduled Backend Maintenance"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Banner Message</label>
            <input
              type="text"
              maxLength={600}
              value={maintenance.message}
              onChange={(e) => {
                const message = e.target.value;
                onChange((prev) => ({
                  ...prev,
                  maintenance: { ...prev.maintenance, message },
                }));
              }}
              placeholder="Streaming providers will return shortly."
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Announcements */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-editorial text-xl font-medium">Announcements ({announcements.length} / 5)</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Targeted in-app notices rendered natively inside Inbox or Movies.
            </p>
          </div>
          <button
            type="button"
            disabled={announcements.length >= 5}
            onClick={addAnnouncement}
            className="rounded-xl border border-[var(--border-strong)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] disabled:opacity-40 cursor-pointer"
          >
            + Add Announcement
          </button>
        </div>

        {announcements.map((ann, idx) => (
          <div
            key={ann.id}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-meta text-xs font-semibold">{ann.id}</span>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ann.enabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      onChange((prev) => {
                        const list = [...prev.announcements];
                        list[idx] = { ...list[idx], enabled };
                        return { ...prev, announcements: list };
                      });
                    }}
                  />
                  Enabled
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      announcements: prev.announcements.filter((_, i) => i !== idx),
                    }))
                  }
                  className="text-xs text-[var(--status-danger)] hover:underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Title"
                value={ann.title}
                onChange={(e) => {
                  const title = e.target.value;
                  onChange((prev) => {
                    const list = [...prev.announcements];
                    list[idx] = { ...list[idx], title };
                    return { ...prev, announcements: list };
                  });
                }}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs"
              />
              <div className="flex gap-2">
                <select
                  value={ann.severity}
                  onChange={(e) => {
                    const severity = e.target.value as AnnouncementItem["severity"];
                    onChange((prev) => {
                      const list = [...prev.announcements];
                      list[idx] = { ...list[idx], severity };
                      return { ...prev, announcements: list };
                    });
                  }}
                  className="flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs"
                >
                  <option value="info">info</option>
                  <option value="warning">warning</option>
                  <option value="critical">critical</option>
                </select>
                <select
                  value={ann.surface}
                  onChange={(e) => {
                    const surface = e.target.value as AnnouncementItem["surface"];
                    onChange((prev) => {
                      const list = [...prev.announcements];
                      list[idx] = { ...list[idx], surface };
                      return { ...prev, announcements: list };
                    });
                  }}
                  className="flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs"
                >
                  <option value="inbox">surface: inbox</option>
                  <option value="movies">surface: movies</option>
                </select>
              </div>
            </div>

            <textarea
              rows={2}
              placeholder="Announcement body"
              value={ann.message}
              onChange={(e) => {
                const message = e.target.value;
                onChange((prev) => {
                  const list = [...prev.announcements];
                  list[idx] = { ...list[idx], message };
                  return { ...prev, announcements: list };
                });
              }}
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs"
            />

            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <input
                type="text"
                placeholder="Action label (optional)"
                value={ann.actionLabel}
                onChange={(e) => {
                  const actionLabel = e.target.value;
                  onChange((prev) => {
                    const list = [...prev.announcements];
                    list[idx] = { ...list[idx], actionLabel };
                    return { ...prev, announcements: list };
                  });
                }}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5"
              />
              <input
                type="text"
                list="allowed-destinations"
                placeholder="Destination (screen or https://)"
                value={ann.actionDestination}
                onChange={(e) => {
                  const actionDestination = e.target.value;
                  onChange((prev) => {
                    const list = [...prev.announcements];
                    list[idx] = { ...list[idx], actionDestination };
                    return { ...prev, announcements: list };
                  });
                }}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5"
              />
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ann.dismissible}
                  onChange={(e) => {
                    const dismissible = e.target.checked;
                    onChange((prev) => {
                      const list = [...prev.announcements];
                      list[idx] = { ...list[idx], dismissible };
                      return { ...prev, announcements: list };
                    });
                  }}
                />
                Dismissible by user
              </label>
            </div>
          </div>
        ))}

        <datalist id="allowed-destinations">
          {destinations.map((dest) => (
            <option key={dest} value={dest} />
          ))}
        </datalist>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 5: Server-Driven UI Configuration                                   */
/* -------------------------------------------------------------------------- */

function UiConfigurationSection({
  config,
  catalog,
  onChange,
}: {
  config: ConfigPayload;
  catalog: CapabilitiesCatalog;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}) {
  const components = [...config.ui.components].sort((a, b) => a.order - b.order);

  function addComponent(type: UiComponentType) {
    let idx = components.length + 1;
    const existing = new Set(components.map((c) => c.id));
    while (existing.has(`${type}_${idx}`)) {
      idx += 1;
    }
    const newComp: UiComponentConfig = {
      id: `${type}_${idx}`,
      type,
      surface: type === "announcement_banner" ? "inbox" : "movies",
      visible: true,
      order: (components[components.length - 1]?.order ?? 0) + 10,
      minVersionCode: 0,
      maxVersionCode: 0,
      railId: type === "content_rail" ? catalog.railIds[0] : null,
      title:
        type === "featured_callout_card"
          ? "Featured Collection"
          : type === "announcement_banner"
          ? "Notice"
          : "",
      subtitle: "",
      severity: "info",
      dismissible: true,
      maxItems: 12,
      autoAdvanceMs: 6000,
      actionLabel: type === "featured_callout_card" ? "Explore" : "",
      actionDestination: type === "featured_callout_card" ? "movies" : "",
    };
    onChange((prev) => ({
      ...prev,
      ui: { components: [...prev.ui.components, newComp] },
    }));
  }

  return (
    <div className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-2xl font-medium">
            Native UI Configuration ({components.length} / 20)
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Configure visibility, ordering, titles, limits, and destinations for allowlisted native Jetpack Compose components.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {catalog.uiComponentTypes.map((type) => (
            <button
              key={type}
              type="button"
              disabled={components.length >= 20}
              onClick={() => addComponent(type)}
              className="rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-mono-meta hover:bg-[var(--surface-secondary)] disabled:opacity-40 cursor-pointer"
            >
              + {type}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {components.map((comp) => {
          const updateThis = (patch: Partial<UiComponentConfig>) => {
            onChange((prev) => ({
              ...prev,
              ui: {
                components: prev.ui.components.map((c) =>
                  c.id === comp.id ? { ...c, ...patch } : c
                ),
              },
            }));
          };

          return (
            <div
              key={comp.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[var(--accent-container)] px-2 py-0.5 text-[11px] font-mono-meta text-[var(--accent-primary)]">
                    {comp.type}
                  </span>
                  <span className="font-mono-meta text-xs font-semibold">{comp.id}</span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comp.visible}
                      onChange={(e) => updateThis({ visible: e.target.checked })}
                    />
                    Visible
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        ui: {
                          components: prev.ui.components.filter((c) => c.id !== comp.id),
                        },
                      }))
                    }
                    className="text-[var(--status-danger)] hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <div>
                  <label className="block text-[11px] text-[var(--text-tertiary)] mb-1">Surface</label>
                  <select
                    value={comp.surface}
                    onChange={(e) =>
                      updateThis({ surface: e.target.value as UiComponentConfig["surface"] })
                    }
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5"
                  >
                    <option value="movies">movies</option>
                    <option value="inbox">inbox</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--text-tertiary)] mb-1">Order</label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={comp.order}
                    onChange={(e) =>
                      updateThis({ order: Math.max(0, Math.min(500, Number(e.target.value) || 0)) })
                    }
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 font-mono-meta"
                  />
                </div>

                {comp.type === "content_rail" ? (
                  <div>
                    <label className="block text-[11px] text-[var(--text-tertiary)] mb-1">Rail ID</label>
                    <select
                      value={comp.railId || ""}
                      onChange={(e) => updateThis({ railId: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 font-mono-meta"
                    >
                      {catalog.railIds.map((rid) => (
                        <option key={rid} value={rid}>
                          {rid}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] text-[var(--text-tertiary)] mb-1">Min Version Code</label>
                    <input
                      type="number"
                      min={0}
                      value={comp.minVersionCode}
                      onChange={(e) =>
                        updateThis({ minVersionCode: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 font-mono-meta"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] text-[var(--text-tertiary)] mb-1">
                    {comp.type === "hero_carousel" ? "Auto-advance (ms)" : "Max Items"}
                  </label>
                  {comp.type === "hero_carousel" ? (
                    <input
                      type="number"
                      min={2000}
                      max={30000}
                      step={500}
                      value={comp.autoAdvanceMs}
                      onChange={(e) =>
                        updateThis({
                          autoAdvanceMs: Math.max(2000, Math.min(30000, Number(e.target.value) || 6000)),
                        })
                      }
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 font-mono-meta"
                    />
                  ) : (
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={comp.maxItems}
                      onChange={(e) =>
                        updateThis({ maxItems: Math.max(1, Math.min(50, Number(e.target.value) || 12)) })
                      }
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 font-mono-meta"
                    />
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3 text-xs">
                <input
                  type="text"
                  placeholder="Title / Heading"
                  value={comp.title}
                  onChange={(e) => updateThis({ title: e.target.value })}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Subtitle (optional)"
                  value={comp.subtitle}
                  onChange={(e) => updateThis({ subtitle: e.target.value })}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Destination (screen or https://)"
                  value={comp.actionDestination}
                  onChange={(e) => updateThis({ actionDestination: e.target.value })}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 6: Version & Release Policy                                         */
/* -------------------------------------------------------------------------- */

function VersionPolicySection({
  config,
  onChange,
}: {
  config: ConfigPayload;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}) {
  const vp = config.versionPolicy;
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 space-y-5">
      <div>
        <h2 className="font-editorial text-2xl font-medium">Version & Release Policy</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Guide older builds toward newer Laterbox APKs or require upgrades when breaking protocol changes land.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Minimum Supported Version Code
          </label>
          <input
            type="number"
            min={0}
            value={vp.minimumSupportedVersionCode}
            onChange={(e) => {
              const val = Math.max(0, Number(e.target.value) || 0);
              onChange((prev) => ({
                ...prev,
                versionPolicy: { ...prev.versionPolicy, minimumSupportedVersionCode: val },
              }));
            }}
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm font-mono-meta"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Recommended Version Code
          </label>
          <input
            type="number"
            min={0}
            value={vp.recommendedVersionCode}
            onChange={(e) => {
              const val = Math.max(0, Number(e.target.value) || 0);
              onChange((prev) => ({
                ...prev,
                versionPolicy: { ...prev.versionPolicy, recommendedVersionCode: val },
              }));
            }}
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm font-mono-meta"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Recommended Release Tag
          </label>
          <input
            type="text"
            placeholder="v1.0.61"
            maxLength={32}
            value={vp.recommendedTag}
            onChange={(e) => {
              const recommendedTag = e.target.value;
              onChange((prev) => ({
                ...prev,
                versionPolicy: { ...prev.versionPolicy, recommendedTag },
              }));
            }}
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm font-mono-meta"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
          Update Prompt Message
        </label>
        <textarea
          rows={2}
          maxLength={500}
          value={vp.updateMessage}
          onChange={(e) => {
            const updateMessage = e.target.value;
            onChange((prev) => ({
              ...prev,
              versionPolicy: { ...prev.versionPolicy, updateMessage },
            }));
          }}
          placeholder="Please update Laterbox to continue receiving the latest streaming and stability fixes."
          className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm"
        />
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--accent-container)] p-4 cursor-pointer">
        <input
          type="checkbox"
          checked={vp.enforcementEnabled}
          onChange={(e) => {
            const enforcementEnabled = e.target.checked;
            onChange((prev) => ({
              ...prev,
              versionPolicy: { ...prev.versionPolicy, enforcementEnabled },
            }));
          }}
          className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
        />
        <div className="text-xs">
          <p className="font-semibold text-[var(--text-primary)]">
            Enforce Minimum Version (blocking update dialog)
          </p>
          <p className="mt-0.5 text-[var(--text-secondary)]">
            When checked, installs below `minimumSupportedVersionCode` display a non-dismissible Update Required dialog with a direct in-app update button.
          </p>
        </div>
      </label>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 7: Configuration History                                            */
/* -------------------------------------------------------------------------- */

function HistorySection({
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
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 space-y-4">
      <div>
        <h2 className="font-editorial text-2xl font-medium">Configuration Revision History</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Every published configuration snapshot is stored immutably. Roll back safely in one atomic operation.
        </p>
      </div>

      {revisions.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">No published revisions yet.</p>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)]">
          {revisions.map((rev) => {
            const isCurrent = rev.revision === currentRevision;
            return (
              <div
                key={rev.revision}
                className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-meta text-sm font-semibold">
                      Revision #{rev.revision}
                    </span>
                    {isCurrent && (
                      <span className="rounded-full bg-[var(--status-success)]/15 px-2.5 py-0.5 text-[10px] font-mono-meta font-semibold text-[var(--status-success)]">
                        LIVE
                      </span>
                    )}
                    {rev.rollbackFromRevision != null && (
                      <span className="rounded bg-[var(--surface-secondary)] px-2 py-0.5 text-[10px] font-mono-meta text-[var(--text-secondary)]">
                        Rollback from #{rev.rollbackFromRevision}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-primary)]">{rev.summary}</p>
                  <p className="text-[11px] font-mono-meta text-[var(--text-tertiary)]">
                    {rev.publishedByEmail} • {formatUtcTimestamp(rev.publishedAt)}
                  </p>
                </div>

                {!isCurrent && (
                  <button
                    type="button"
                    disabled={rollingBackRev !== null}
                    onClick={() => onRollback(rev.revision)}
                    className="shrink-0 rounded-xl border border-[var(--border-strong)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] disabled:opacity-45 cursor-pointer"
                  >
                    {rollingBackRev === rev.revision ? "Rolling back…" : "Roll Back to This"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 8: Audit Log                                                        */
/* -------------------------------------------------------------------------- */

function AuditSection({ events }: { events: AuditEventRecord[] }) {
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 space-y-4">
      <div>
        <h2 className="font-editorial text-2xl font-medium">Administrative Audit Log</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Append-only security trail of draft saves, publishes, and rollbacks.
        </p>
      </div>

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
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[var(--surface-secondary)] px-2 py-0.5 font-mono-meta text-[11px] font-semibold uppercase">
                    {ev.action}
                  </span>
                  {ev.revision != null && (
                    <span className="font-mono-meta text-[11px] text-[var(--text-secondary)]">
                      Rev #{ev.revision}
                    </span>
                  )}
                  <span className="font-medium text-[var(--text-primary)]">{ev.summary}</span>
                </div>
                <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">
                  {ev.actorEmail} ({ev.actorUid}) • {formatUtcTimestamp(ev.timestamp)}
                </span>
              </div>
              {ev.diffSummary.length > 0 && (
                <ul className="space-y-1 font-mono-meta text-[11px] text-[var(--text-secondary)]">
                  {ev.diffSummary.map((line, i) => (
                    <li key={i}>• {line}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section 9: Administrator Settings                                           */
/* -------------------------------------------------------------------------- */

function AdminSettingsSection({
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
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 space-y-4">
        <div>
          <h2 className="font-editorial text-2xl font-medium">Administrator Identity & Session</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Verified server-side by FastAPI using Firebase Admin SDK with `admin: true` claim and `check_revoked=True`.
          </p>
        </div>

        <dl className="grid gap-3 sm:grid-cols-3 text-xs rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-4">
          <div>
            <dt className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">Firebase UID</dt>
            <dd className="mt-1 font-mono-meta font-medium break-all">{principal.uid}</dd>
          </div>
          <div>
            <dt className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">Email</dt>
            <dd className="mt-1 font-medium">{principal.email || "—"}</dd>
          </div>
          <div>
            <dt className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">Privilege</dt>
            <dd className="mt-1 font-mono-meta text-[var(--status-success)] font-semibold">
              ADMIN CLAIM VERIFIED
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onRefreshWorkspace}
            className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            Reload Control Plane State
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => onSignOut(false)}
            className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            Sign Out Browser Session
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => onSignOut(true)}
            className="rounded-xl border border-[var(--status-danger)]/50 px-4 py-2 text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger)]/10 cursor-pointer"
          >
            Revoke All Active Sessions Globally
          </button>
        </div>
      </div>

      {catalog && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 space-y-3">
          <h3 className="font-editorial text-lg font-medium">Registered Android Capability Allowlists</h3>
          <div className="grid gap-4 sm:grid-cols-3 text-xs font-mono-meta">
            <div>
              <p className="text-[var(--text-tertiary)] mb-1">UI Component Types</p>
              <ul className="space-y-0.5 text-[var(--text-primary)]">
                {catalog.uiComponentTypes.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[var(--text-tertiary)] mb-1">Allowlisted Rails</p>
              <ul className="space-y-0.5 text-[var(--text-primary)]">
                {catalog.railIds.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[var(--text-tertiary)] mb-1">Allowlisted Destinations</p>
              <ul className="space-y-0.5 text-[var(--text-primary)]">
                {catalog.destinations.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
