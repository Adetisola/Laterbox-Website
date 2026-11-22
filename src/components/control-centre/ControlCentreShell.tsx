"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ControlCentreAuthGate } from "@/components/control-centre/ControlCentreAuthGate";
import { PublishDiffModal } from "@/components/control-centre/PublishDiffModal";
import { LaterboxBrandMark } from "@/components/control-centre/ui/LaterboxBrandMark";
import {
  AlertBanner,
  StatusBadge,
  ValidationSummaryBanner,
} from "@/components/control-centre/ui/AdminPrimitives";
import { OverviewSection } from "@/components/control-centre/sections/OverviewSection";
import { AnalyticsSection } from "@/components/control-centre/sections/AnalyticsSection";
import { ApplicationConfigSection } from "@/components/control-centre/sections/ApplicationConfigSection";
import { FeatureManagementSection } from "@/components/control-centre/sections/FeatureManagementSection";
import { MaintenanceSection } from "@/components/control-centre/sections/MaintenanceSection";
import { UiConfigurationSection } from "@/components/control-centre/sections/UiConfigurationSection";
import { VersionPolicySection } from "@/components/control-centre/sections/VersionPolicySection";
import {
  AdminSettingsSection,
  AuditSection,
  HistorySection,
} from "@/components/control-centre/sections/GovernanceSections";
import {
  describeValidationIssue,
  normalizeAdminApiError,
  normalizeThrownError,
  type AdminSectionId,
  type DescribedValidationIssue,
  type NormalizedAdminError,
} from "@/lib/control-centre/error-normalization";
import {
  LATEST_PUBLISHED_FALLBACK,
  REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE,
} from "@/lib/control-centre/compatibility";
import { signOutFirebaseClient } from "@/lib/control-centre/firebase-client";
import type {
  AdminOverview,
  AdminPrincipal,
  AnalyticsOverview,
  AnalyticsRange,
  AuditEventRecord,
  CapabilitiesCatalog,
  ConfigPayload,
  DraftConfigRecord,
  DraftValidationResult,
  PublishedConfigRecord,
  RevisionRecord,
  ValidationErrorItem,
} from "@/lib/control-centre/types";

export interface LatestAndroidReleaseInfo {
  tagName: string;
  version: string;
  versionCode: number;
  publishedDateFormatted: string;
  releaseUrl: string;
}

interface ControlCentreShellProps {
  latestAndroidRelease?: LatestAndroidReleaseInfo;
}

const NAV_GROUPS: Array<{
  group: string;
  items: Array<{ id: AdminSectionId; label: string; description: string }>;
}> = [
  {
    group: "Monitoring",
    items: [
      {
        id: "overview",
        label: "Overview",
        description: "Live revision health, pending draft status, and recent administrative activity.",
      },
      {
        id: "analytics",
        label: "Live Analytics",
        description: "Anonymous active sessions, usage trends, feature adoption, and version rollout.",
      },
    ],
  },
  {
    group: "Configuration",
    items: [
      {
        id: "application",
        label: "Application Settings",
        description: "Client polling intervals, offline cache lifetime, and draft JSON preview.",
      },
      {
        id: "features",
        label: "Feature Management",
        description: "Enable or disable allowlisted Android capabilities with local-first fallbacks.",
      },
      {
        id: "maintenance",
        label: "Maintenance & Notices",
        description: "Manage global maintenance modes and independently targeted announcements.",
      },
      {
        id: "ui",
        label: "UI Configuration",
        description: "Configure ordering, visibility, titles, and limits for native Compose components.",
      },
    ],
  },
  {
    group: "Release Policy",
    items: [
      {
        id: "version",
        label: "Version & Compatibility",
        description: "Manage minimum supported and recommended Android versionCode policies.",
      },
    ],
  },
  {
    group: "Governance",
    items: [
      {
        id: "history",
        label: "Configuration History",
        description: "Inspect immutable published snapshots and perform atomic rollbacks.",
      },
      {
        id: "audit",
        label: "Audit Log",
        description: "Append-only security trail of draft saves, publishes, and rollbacks.",
      },
      {
        id: "settings",
        label: "Administrator Settings",
        description: "Verified admin identity, session controls, and capability allowlists.",
      },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

class AdminApiError extends Error {
  normalized: NormalizedAdminError;
  constructor(normalized: NormalizedAdminError) {
    super(normalized.message);
    this.normalized = normalized;
  }
}

async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/admin/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = text;
  }
  if (!res.ok) {
    throw new AdminApiError(normalizeAdminApiError(res.status, data));
  }
  return data as T;
}

export function ControlCentreShell({
  latestAndroidRelease = {
    tagName: LATEST_PUBLISHED_FALLBACK.tagName,
    version: LATEST_PUBLISHED_FALLBACK.version,
    versionCode: LATEST_PUBLISHED_FALLBACK.versionCode,
    publishedDateFormatted: "Latest stable tag",
    releaseUrl: "https://github.com/Adetisola/Laterbox/releases",
  },
}: ControlCentreShellProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [principal, setPrincipal] = useState<AdminPrincipal | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<AdminSectionId>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const [bannerMessage, setBannerMessage] = useState<{
    kind: "success" | "danger" | "info" | "warning";
    title?: string;
    text: string;
    showReload?: boolean;
  } | null>(null);
  const [validationErrors, setValidationErrors] = useState<ValidationErrorItem[]>([]);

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

  const [analyticsRange, setAnalyticsRange] = useState<AnalyticsRange>("7d");
  const [analyticsData, setAnalyticsData] = useState<AnalyticsOverview | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const loadAnalytics = useCallback(
    async (range: AnalyticsRange, silent = false) => {
      if (!principal) return;
      if (!silent) setAnalyticsLoading(true);
      try {
        const res = await adminFetch<AnalyticsOverview>(
          `analytics/overview?range=${encodeURIComponent(range)}`
        );
        setAnalyticsData(res);
        setAnalyticsError(null);
      } catch (err) {
        const normalized = normalizeThrownError(err, "Failed loading analytics overview.");
        if (normalized.isAuthError) {
          setPrincipal(null);
        } else {
          setAnalyticsError(normalized.message);
        }
      } finally {
        if (!silent) setAnalyticsLoading(false);
      }
    },
    [principal]
  );

  const loadWorkspace = useCallback(async (withSpinner = false) => {
    if (withSpinner) setLoadingWorkspace(true);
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
      setValidationErrors([]);
      setAuthError(null);
    } catch (err) {
      const normalized = normalizeThrownError(err, "Failed loading Control Centre data.");
      if (normalized.isAuthError) {
        setPrincipal(null);
      } else {
        setBannerMessage({
          kind: "danger",
          title: "Unable to load Control Plane state",
          text: normalized.message,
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

  // Fetch & auto-refresh Live Analytics every 45s while visible on the analytics section
  useEffect(() => {
    if (!principal || activeSection !== "analytics") return;
    const initialTimer = window.setTimeout(() => {
      void loadAnalytics(analyticsRange, false);
    }, 0);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadAnalytics(analyticsRange, true);
      }
    }, 45_000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadAnalytics(analyticsRange, true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [principal, activeSection, analyticsRange, loadAnalytics]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileNavOpen]);

  const describedValidationIssues = useMemo(
    () => validationErrors.map(describeValidationIssue),
    [validationErrors]
  );

  const fieldErrorMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const err of validationErrors) {
      if (err.field && !map[err.field]) {
        map[err.field] = err.message;
      }
    }
    return map;
  }, [validationErrors]);

  function updateDraft(mutator: (prev: ConfigPayload) => ConfigPayload) {
    setDraftConfig((prev) => {
      if (!prev) return prev;
      const next = mutator(structuredClone(prev));
      setDirty(true);
      setValidationResult(null);
      setValidationErrors([]);
      return next;
    });
  }

  function handleJumpToIssue(issue: DescribedValidationIssue) {
    setActiveSection(issue.section);
    setMobileNavOpen(false);
    window.setTimeout(() => {
      const el =
        document.getElementById(`field-${issue.field}`) ||
        document.getElementById(`field-${issue.field.replace(/\.[^.]+$/, "")}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        if ("focus" in el && typeof el.focus === "function") {
          el.focus();
        }
      }
    }, 80);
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
      setValidationErrors([]);
      const ov = await adminFetch<AdminOverview>("overview");
      setOverview(ov);
      setBannerMessage({
        kind: "success",
        text: "Draft saved cleanly to Control Plane storage.",
      });
      return true;
    } catch (err) {
      const normalized = normalizeThrownError(err, "Failed saving draft.");
      if (normalized.validationErrors.length > 0) {
        setValidationErrors(normalized.validationErrors);
      }
      setBannerMessage({
        kind: "danger",
        title: "Save Draft failed",
        text: normalized.message,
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
        setValidationErrors(result.errors);
        setBannerMessage({
          kind: "danger",
          title: "Validation failed",
          text: `Review the ${result.errors.length} highlighted configuration ${
            result.errors.length === 1 ? "issue" : "issues"
          } below.`,
        });
      } else {
        setValidationErrors([]);
        setBannerMessage({
          kind: "info",
          text:
            result.diff.length > 0
              ? `Validation passed with ${result.diff.length} pending ${
                  result.diff.length === 1 ? "change" : "changes"
                }. Ready to review and publish.`
              : "Validation passed. Draft matches currently published configuration.",
        });
      }
      return result;
    } catch (err) {
      const normalized = normalizeThrownError(err, "Validation request failed.");
      setBannerMessage({
        kind: "danger",
        title: "Validation error",
        text: normalized.message,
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
    const [val, latestPub, latestOv] = await Promise.all([
      handleValidateDraft(),
      adminFetch<PublishedConfigRecord>("published").catch(() => null),
      adminFetch<AdminOverview>("overview").catch(() => null),
    ]);
    if (latestPub) setPublished(latestPub);
    if (latestOv) setOverview(latestOv);
    if (val) {
      setPublishModalOpen(true);
    }
  }

  async function handleConfirmPublish(summary: string) {
    if (!published || publishing) return;
    setPublishing(true);
    try {
      const latestPubBeforePublish = await adminFetch<PublishedConfigRecord>("published").catch(
        () => published
      );
      if (latestPubBeforePublish.revision !== published.revision) {
        setPublished(latestPubBeforePublish);
        const latestOv = await adminFetch<AdminOverview>("overview").catch(() => null);
        if (latestOv) setOverview(latestOv);
        throw new AdminApiError({
          status: 409,
          code: "http_409",
          message: `Live configuration updated to revision #${latestPubBeforePublish.revision}. Review the updated revision number and tap Publish again.`,
          validationErrors: [],
          isConflict: true,
          isAuthError: false,
        });
      }

      const nextPub = await adminFetch<PublishedConfigRecord>("publish", {
        method: "POST",
        body: JSON.stringify({
          expectedBaseRevision: published.revision,
          summary,
          confirm: true,
        }),
      });
      setPublishModalOpen(false);
      await loadWorkspace(false);
      setBannerMessage({
        kind: "success",
        title: `Published Revision #${nextPub.revision}`,
        text: "Configuration is now live for compatible Laterbox Android clients.",
      });
    } catch (err) {
      const normalized = normalizeThrownError(err, "Failed publishing configuration.");
      if (normalized.isConflict) {
        const [latestPub, latestOv, revRes, audRes] = await Promise.all([
          adminFetch<PublishedConfigRecord>("published").catch(() => null),
          adminFetch<AdminOverview>("overview").catch(() => null),
          adminFetch<{ revisions: RevisionRecord[] }>("revisions?limit=30").catch(() => null),
          adminFetch<{ events: AuditEventRecord[] }>("audit?limit=50").catch(() => null),
        ]);
        if (latestPub) setPublished(latestPub);
        if (latestOv) setOverview(latestOv);
        if (revRes) setRevisions(revRes.revisions || []);
        if (audRes) setAuditEvents(audRes.events || []);
        if (draftConfig) {
          const reval = await adminFetch<DraftValidationResult>("draft/validate", {
            method: "POST",
            body: JSON.stringify({ config: draftConfig }),
          }).catch(() => null);
          if (reval) setValidationResult(reval);
        }
        setBannerMessage({
          kind: "warning",
          title: "Revision updated while reviewing (your draft is preserved)",
          text: normalized.message,
          showReload: true,
        });
      }
      throw err;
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
      await loadWorkspace(false);
      setBannerMessage({
        kind: "success",
        title: `Rolled Back to Revision #${targetRevision}`,
        text: `Live configuration is now revision #${nextPub.revision}.`,
      });
    } catch (err) {
      const normalized = normalizeThrownError(err, "Rollback failed.");
      setBannerMessage({
        kind: "danger",
        title: "Rollback failed",
        text: normalized.message,
        showReload: normalized.isConflict,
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

  const compatibilityNotes = useMemo(() => {
    const notes: string[] = [];
    if (latestAndroidRelease.versionCode < REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE) {
      notes.push(
        `Latest published APK is ${latestAndroidRelease.tagName} (vCode ${latestAndroidRelease.versionCode}). Remote Control Plane capabilities activate on Android vCode ${REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE}+.`
      );
    }
    if (
      draftConfig?.versionPolicy.enforcementEnabled &&
      draftConfig.versionPolicy.minimumSupportedVersionCode >
        latestAndroidRelease.versionCode
    ) {
      notes.push(
        `Minimum version enforcement (${draftConfig.versionPolicy.minimumSupportedVersionCode}) exceeds latest public APK (${latestAndroidRelease.versionCode}).`
      );
    }
    return notes;
  }, [draftConfig, latestAndroidRelease]);

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)]">
        <div className="text-center space-y-2.5">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent-primary)] border-t-transparent" />
          <p className="text-xs font-mono-meta text-[var(--text-secondary)]">
            Verifying Control Centre session…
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
          await loadWorkspace(false);
        }}
      />
    );
  }

  const activeNavMeta =
    ALL_NAV_ITEMS.find((i) => i.id === activeSection) || ALL_NAV_ITEMS[0];

  const isConfigSection =
    activeSection === "application" ||
    activeSection === "features" ||
    activeSection === "maintenance" ||
    activeSection === "ui" ||
    activeSection === "version";

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-6">
        <div className="px-2 pt-1">
          <LaterboxBrandMark />
        </div>

        <nav aria-label="Control Centre Sections" className="space-y-5">
          {NAV_GROUPS.map((grp) => (
            <div key={grp.group} className="space-y-1">
              <p className="px-3 text-[10px] font-mono-meta uppercase tracking-wider text-[var(--text-tertiary)]">
                {grp.group}
              </p>
              <div className="space-y-0.5">
                {grp.items.map((item) => {
                  const active = activeSection === item.id;
                  const sectionHasError = describedValidationIssues.some(
                    (i) => i.section === item.id
                  );
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveSection(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-[var(--accent-container)] text-[var(--accent-primary)] font-semibold"
                          : "text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                      {sectionHasError && (
                        <span
                          aria-label="Section has validation errors"
                          className="h-2 w-2 rounded-full bg-[var(--status-danger)] shrink-0"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Admin Identity & Session Footer */}
      <div className="mt-6 border-t border-[var(--border-subtle)] pt-4 space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[var(--text-primary)] truncate">
              {principal.email || principal.uid}
            </p>
            <p className="text-[10px] font-mono-meta text-[var(--status-success)]">
              Admin Verified
            </p>
          </div>
          <ThemeToggle />
        </div>

        <button
          type="button"
          onClick={() => void handleSignOut(false)}
          disabled={signingOut}
          className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {signingOut ? "Signing out…" : "Sign Out"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] flex">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex lg:w-68 lg:shrink-0 lg:flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-primary)] px-4 py-5 sticky top-0 h-screen overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-primary)] px-4 py-5 h-full overflow-y-auto shadow-xl">
            <div className="mb-3 flex justify-end">
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)]"
              >
                Close
              </button>
            </div>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Workspace Header */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface-primary)]/95 backdrop-blur">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-primary)] cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
                </svg>
              </button>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-editorial text-xl sm:text-2xl font-medium tracking-tight text-[var(--text-primary)] truncate">
                    {activeNavMeta.label}
                  </h1>
                  <StatusBadge tone="neutral">Live #{published?.revision ?? 0}</StatusBadge>
                  {validationErrors.length > 0 ? (
                    <StatusBadge tone="danger">
                      {validationErrors.length} Validation{" "}
                      {validationErrors.length === 1 ? "Error" : "Errors"}
                    </StatusBadge>
                  ) : dirty ? (
                    <StatusBadge tone="warning">Unsaved Edits</StatusBadge>
                  ) : overview?.hasUnpublishedChanges ? (
                    <StatusBadge tone="accent">Draft Saved (Unpublished)</StatusBadge>
                  ) : (
                    <StatusBadge tone="success">Synced</StatusBadge>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">
                  {activeNavMeta.description}
                </p>
              </div>
            </div>

            {/* Contextual Publishing Actions */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(isConfigSection || dirty || overview?.hasUnpublishedChanges) && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleSaveDraft()}
                    disabled={!dirty || savingDraft || loadingWorkspace}
                    className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-45 cursor-pointer"
                  >
                    {savingDraft ? "Saving…" : "Save Draft"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleValidateDraft()}
                    disabled={!draftConfig || validating || loadingWorkspace}
                    className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-45 cursor-pointer"
                  >
                    {validating ? "Validating…" : "Validate"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenPublishModal()}
                    disabled={
                      !draftConfig ||
                      publishing ||
                      loadingWorkspace ||
                      validationErrors.length > 0
                    }
                    className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-on)] disabled:opacity-45 cursor-pointer"
                  >
                    Review & Publish
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 lg:px-8 py-6 space-y-5">
          {bannerMessage && (
            <AlertBanner
              tone={bannerMessage.kind}
              title={bannerMessage.title}
              message={bannerMessage.text}
              onDismiss={() => setBannerMessage(null)}
              action={
                bannerMessage.showReload ? (
                  <button
                    type="button"
                    onClick={() => void loadWorkspace(true)}
                    className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1 text-xs font-medium cursor-pointer"
                  >
                    Reload Latest
                  </button>
                ) : undefined
              }
            />
          )}

          <ValidationSummaryBanner
            issues={describedValidationIssues}
            onJumpToIssue={handleJumpToIssue}
            onDismiss={() => setValidationErrors([])}
          />

          {loadingWorkspace && !draftConfig ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-10 text-center text-xs font-mono-meta text-[var(--text-secondary)]">
              Loading Control Plane configuration…
            </div>
          ) : (
            <>
              {activeSection === "overview" && overview && published && (
                <OverviewSection
                  overview={overview}
                  published={published}
                  latestAndroidTag={latestAndroidRelease.tagName}
                  latestAndroidVersionCode={latestAndroidRelease.versionCode}
                  dirty={dirty}
                  onOpenSection={setActiveSection}
                  onOpenPublish={() => void handleOpenPublishModal()}
                />
              )}

              {activeSection === "analytics" && (
                <AnalyticsSection
                  data={analyticsData}
                  range={analyticsRange}
                  loading={analyticsLoading}
                  error={analyticsError}
                  onRangeChange={(next) => setAnalyticsRange(next)}
                  onRefresh={() => void loadAnalytics(analyticsRange, false)}
                />
              )}

              {activeSection === "application" && draftConfig && (
                <ApplicationConfigSection
                  config={draftConfig}
                  fieldErrors={fieldErrorMap}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "features" && draftConfig && catalog && (
                <FeatureManagementSection
                  config={draftConfig}
                  catalog={catalog}
                  latestAndroidVersionCode={latestAndroidRelease.versionCode}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "maintenance" && draftConfig && catalog && (
                <MaintenanceSection
                  config={draftConfig}
                  destinations={catalog.destinations}
                  fieldErrors={fieldErrorMap}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "ui" && draftConfig && catalog && (
                <UiConfigurationSection
                  config={draftConfig}
                  catalog={catalog}
                  latestAndroidVersionCode={latestAndroidRelease.versionCode}
                  fieldErrors={fieldErrorMap}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "version" && draftConfig && (
                <VersionPolicySection
                  config={draftConfig}
                  latestAndroidRelease={latestAndroidRelease}
                  fieldErrors={fieldErrorMap}
                  onChange={updateDraft}
                />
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
                  onRefreshWorkspace={() => void loadWorkspace(true)}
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
        compatibilityNotes={compatibilityNotes}
        publishing={publishing}
        onClose={() => setPublishModalOpen(false)}
        onConfirmPublish={handleConfirmPublish}
      />
    </div>
  );
}
