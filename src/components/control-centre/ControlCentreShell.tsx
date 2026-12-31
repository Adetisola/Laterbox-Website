"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Activity01Icon,
  AiBrain01Icon,
  AiSparklesIcon,
  Alert01Icon,
  Cancel01Icon,
  ChartBarLineIcon,
  DashboardSquare01Icon,
  HistoryIcon,
  Layout01Icon,
  Logout01Icon,
  Menu01Icon,
  Notification01Icon,
  PlayCircle02Icon,
  Settings01Icon,
  Shield01Icon,
  SignalFull02Icon,
  ToggleOnIcon,
  Wrench01Icon,
} from "@hugeicons/core-free-icons";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ControlCentreAuthGate } from "@/components/control-centre/ControlCentreAuthGate";
import {
  CommandPaletteModal,
  type CommandPaletteActionItem,
  type CommandPaletteNavItem,
} from "@/components/control-centre/CommandPaletteModal";
import { PublishDiffModal } from "@/components/control-centre/PublishDiffModal";
import { UnsavedChangesBottomSheet } from "@/components/control-centre/UnsavedChangesBottomSheet";
import { LaterboxBrandMark } from "@/components/control-centre/ui/LaterboxBrandMark";
import {
  AlertBanner,
  StatusBadge,
  ValidationSummaryBanner,
} from "@/components/control-centre/ui/AdminPrimitives";
import { OverviewSection } from "@/components/control-centre/sections/OverviewSection";
import { SystemStatusSection } from "@/components/control-centre/sections/SystemStatusSection";
import { TrafficSection } from "@/components/control-centre/sections/TrafficSection";
import { AnalyticsSection } from "@/components/control-centre/sections/AnalyticsSection";
import { WatchRetentionSection } from "@/components/control-centre/sections/WatchRetentionSection";
import { ExperienceIntelligenceSection } from "@/components/control-centre/sections/ExperienceIntelligenceSection";
import { NotificationIntelligenceSection } from "@/components/control-centre/sections/NotificationIntelligenceSection";
import { ApplicationConfigSection } from "@/components/control-centre/sections/ApplicationConfigSection";
import { FeatureManagementSection } from "@/components/control-centre/sections/FeatureManagementSection";
import { FestiveExperienceSection } from "@/components/control-centre/sections/FestiveExperienceSection";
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
  fetchWatchRetentionPolls,
  recordPollFailure as updatePollFailure,
  recordPollSuccess as updatePollSuccess,
  shouldSkipPoll,
  type PollBackoff,
} from "@/lib/control-centre/poll-backoff";
import {
  LATEST_PUBLISHED_FALLBACK,
  REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE,
} from "@/lib/control-centre/compatibility";
import {
  isPlainJsonRecord,
  parseAdminClientJsonResponse,
} from "@/lib/control-centre/bff-helpers";
import {
  applyRebaseChoiceAtPath,
  areConfigsEqual,
  formatConflictValuePreview,
  getDirtySections,
  isOrderConflictPath,
  rebaseConfigDraft,
  resolveDiscardBackDelta,
  resolvePublishExpectedBaseRevision,
  shouldApplyValidationCatchOutcome,
  shouldReplaceDraftOnWorkspaceLoad,
  stripOrderConflictSuffix,
} from "@/lib/control-centre/editing-state";
import {
  buildPublishSafeConfigPayload,
  isFestiveBackendSupported,
} from "@/lib/control-centre/festive-state";
import { signOutFirebaseClient } from "@/lib/control-centre/firebase-client";
import {
  advanceAuthFenceFloor,
  type CrossTabSessionSyncState,
  getCrossTabSessionEpoch,
  notifyCrossTabSessionChanged,
  performSignOutRequest,
  SessionAuthCoordinationUnavailableError,
  type SessionScopedActionHandle,
  SIGN_OUT_REQUEST_TIMEOUT_MS,
  subscribeCrossTabSessionEvents,
  verifyControlCentreSession,
} from "@/lib/control-centre/session-barrier";
import type {
  AdminOverview,
  AdminPrincipal,
  AnalyticsOverview,
  AnalyticsRange,
  AuditEventRecord,
  CapabilitiesCatalog,
  ConfigPayload,
  DraftValidationResult,
  EiAdminOverview,
  NotificationsAdminOverview,
  NotificationsRange,
  PublishedConfigRecord,
  ReleaseCatalogueEntry,
  ReleaseCatalogueResponse,
  RevisionRecord,
  StatusRange,
  StatusRefreshResponse,
  StatusTestAlertResponse,
  SystemStatusOverview,
  TrafficEnvironment,
  TrafficOverview,
  TrafficRange,
  ValidationErrorItem,
  WatchRetentionExperimentItem,
  WatchRetentionOverview,
  WatchRetentionRange,
} from "@/lib/control-centre/types";
import {
  normalizeExperimentsResponse,
  normalizeWatchRetentionOverview,
  watchRetentionRangeToDays,
} from "@/lib/control-centre/watch-retention";
import { formatCatalogSyncActionMessage } from "@/lib/control-centre/ei-metrics";
import { formatDate } from "@/lib/control-centre/format-datetime";
import { shouldAutoRefreshStatus } from "@/lib/control-centre/system-status";
import {
  TRAFFIC_POLL_INTERVAL_MS,
  buildTrafficOverviewPath,
} from "@/lib/control-centre/traffic";
import type { ValidationFocusRequest } from "@/lib/control-centre/validation-disclosure";

export interface LatestAndroidReleaseInfo {
  tagName: string;
  version: string;
  versionCode: number | null;
  versionCodeVerified?: boolean;
  publishedDateFormatted: string;
  releaseUrl: string;
}

interface ControlCentreShellProps {
  latestAndroidRelease?: LatestAndroidReleaseInfo;
}

const NAV_GROUPS: Array<{
  group: string;
  items: Array<{
    id: AdminSectionId;
    label: string;
    description: string;
    icon: IconSvgElement;
  }>;
}> = [
  {
    group: "Monitor",
    items: [
      {
        id: "overview",
        label: "Overview",
        description: "Platform metrics, system status summary, active notices, and app updates.",
        icon: DashboardSquare01Icon,
      },
      {
        id: "status",
        label: "System Status",
        description: "Historical health timelines, latency, incidents, and component-level monitoring.",
        icon: Activity01Icon,
      },
      {
        id: "traffic",
        label: "Traffic",
        description: "Live request activity across Laterbox backend services.",
        icon: SignalFull02Icon,
      },
      {
        id: "analytics",
        label: "Analytics & Data",
        description: "Built-in usage trends, reliability metrics, and collection controls.",
        icon: ChartBarLineIcon,
      },
      {
        id: "watch-retention",
        label: "Watch & Retention",
        description: "Qualified return watchers, cohorts, watch funnel, playback speed, and experiments.",
        icon: PlayCircle02Icon,
      },
      {
        id: "intelligence",
        label: "EI 3.0 & Model Gateway",
        description: "Monitor EI 3.0 catalog coverage, regional quality, model budgets, and kill switch.",
        icon: AiBrain01Icon,
      },
      {
        id: "notifications",
        label: "Notification Intelligence",
        description: "Relevance, timing, and fatigue controls for proactive notifications, with delivery outcomes.",
        icon: Notification01Icon,
      },
    ],
  },
  {
    group: "App Controls",
    items: [
      {
        id: "features",
        label: "Features & Services",
        description: "Turn online services on or pause them when needed.",
        icon: ToggleOnIcon,
      },
      {
        id: "festive",
        label: "Festive Experience",
        description: "Remotely control winter snow, Christmas branding, and New Year celebrations.",
        icon: AiSparklesIcon,
      },
      {
        id: "maintenance",
        label: "Notices & Maintenance",
        description: "Pause online services for maintenance or post notices inside the app.",
        icon: Alert01Icon,
      },
      {
        id: "ui",
        label: "Watch Tab Layout",
        description: "Manage the Hero Carousel and Featured Card on the Watch Tab.",
        icon: Layout01Icon,
      },
      {
        id: "version",
        label: "App Version Rules",
        description: "Choose the minimum required version and recommended app update.",
        icon: Shield01Icon,
      },
    ],
  },
  {
    group: "History & Security",
    items: [
      {
        id: "history",
        label: "Published Changes",
        description: "Review past published updates and restore an earlier version if needed.",
        icon: HistoryIcon,
      },
      {
        id: "audit",
        label: "Activity Log",
        description: "Chronological record of published updates, maintenance changes, and restores.",
        icon: Activity01Icon,
      },
      {
        id: "settings",
        label: "Account & Security",
        description: "Signed-in administrator account and session controls.",
        icon: Settings01Icon,
      },
    ],
  },
  {
    group: "Advanced",
    items: [
      {
        id: "application",
        label: "Advanced & Developer",
        description: "Refresh timing, offline cache limits, and technical diagnostics.",
        icon: Wrench01Icon,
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

function createLinkedAbortController(parentSignal?: AbortSignal | null): {
  controller: AbortController;
  cleanup: () => void;
} {
  const controller = new AbortController();
  if (!parentSignal) {
    return { controller, cleanup: () => {} };
  }
  if (parentSignal.aborted) {
    controller.abort(parentSignal.reason);
    return { controller, cleanup: () => {} };
  }
  const onAbort = () => controller.abort(parentSignal.reason);
  parentSignal.addEventListener("abort", onAbort, { once: true });
  return {
    controller,
    cleanup: () => parentSignal.removeEventListener("abort", onAbort),
  };
}

async function adminFetch<T>(
  path: string,
  init?: RequestInit & { allowEmpty?: boolean }
): Promise<T> {
  const { allowEmpty, ...fetchInit } = init ?? {};
  const res = await fetch(`/api/admin/${path}`, {
    ...fetchInit,
    headers: {
      "Content-Type": "application/json",
      ...(fetchInit.headers || {}),
    },
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    let errData: unknown = text;
    try {
      errData = text ? JSON.parse(text) : {};
    } catch {
      errData = text;
    }
    throw new AdminApiError(
      normalizeAdminApiError(res.status, errData, undefined, res.headers.get("retry-after"))
    );
  }
  const parsed = parseAdminClientJsonResponse(res.status, text, { allowEmpty });
  if (!parsed.ok) {
    throw new AdminApiError(
      normalizeAdminApiError(502, { detail: parsed.detail })
    );
  }
  return parsed.data as T;
}

type WorkspaceLoadOutcome = "loaded" | "conflict" | "partial" | "failed" | "aborted";

export function ControlCentreShell({
  latestAndroidRelease = {
    tagName: LATEST_PUBLISHED_FALLBACK.tagName,
    version: LATEST_PUBLISHED_FALLBACK.version,
    versionCode: LATEST_PUBLISHED_FALLBACK.versionCode,
    publishedDateFormatted: "Latest stable release",
    releaseUrl: "https://github.com/Adetisola/Laterbox/releases",
  },
}: ControlCentreShellProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [principal, setPrincipal] = useState<AdminPrincipal | null>(null);
  const principalUid = principal?.uid ?? null;
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<AdminSectionId>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const [bannerMessage, setBannerMessage] = useState<{
    kind: "success" | "danger" | "info" | "warning";
    code?: string;
    title?: string;
    text: string;
    showReload?: boolean;
    showSafeReload?: boolean;
    showVerifySession?: boolean;
  } | null>(null);
  const [crossTabSessionSyncState, setCrossTabSessionSyncState] =
    useState<CrossTabSessionSyncState>("verified");
  const [validationErrors, setValidationErrors] = useState<ValidationErrorItem[]>([]);
  const [validationFocusTarget, setValidationFocusTarget] =
    useState<ValidationFocusRequest | null>(null);
  const validationFocusSeqRef = useRef(0);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [catalog, setCatalog] = useState<CapabilitiesCatalog | null>(null);
  const [published, setPublished] = useState<PublishedConfigRecord | null>(null);
  const [draftConfig, setDraftConfig] = useState<ConfigPayload | null>(null);
  const [draftBaseRevision, setDraftBaseRevision] = useState<number | null>(null);
  const [revisions, setRevisions] = useState<RevisionRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [releases, setReleases] = useState<ReleaseCatalogueEntry[]>([]);
  const [releasesLoading, setReleasesLoading] = useState(false);
  const [releasesError, setReleasesError] = useState<string | null>(null);
  const [usingStaleWorkspace, setUsingStaleWorkspace] = useState(false);
  const [workspaceReadyUid, setWorkspaceReadyUid] = useState<string | null>(null);
  const workspaceReady = Boolean(principal && workspaceReadyUid === principal.uid);

  const [pendingLeaveTarget, setPendingLeaveTarget] = useState<
    | { type: "section"; section: AdminSectionId }
    | { type: "back" }
    | null
  >(null);
  const [pendingSectionAfterPublish, setPendingSectionAfterPublish] =
    useState<AdminSectionId | null>(null);

  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<DraftValidationResult | null>(null);
  const [unresolvedRebaseConflicts, setUnresolvedRebaseConflicts] = useState<string[]>([]);
  const [rebaseLiveSnapshot, setRebaseLiveSnapshot] = useState<ConfigPayload | null>(null);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [rollingBackRev, setRollingBackRev] = useState<number | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const [analyticsRange, setAnalyticsRange] = useState<AnalyticsRange>("4d");
  const [analyticsData, setAnalyticsData] = useState<AnalyticsOverview | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const [installsRange, setInstallsRange] = useState<import("@/lib/control-centre/types").AnalyticsInstallsRange>("30d");
  const [installsData, setInstallsData] = useState<import("@/lib/control-centre/types").AnalyticsInstallsHistory | null>(null);
  const [installsLoading, setInstallsLoading] = useState(false);
  const [installsError, setInstallsError] = useState<string | null>(null);

  const [statusRange, setStatusRange] = useState<StatusRange>("24h");
  const [statusData, setStatusData] = useState<SystemStatusOverview | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusRefreshing, setStatusRefreshing] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusRefreshNote, setStatusRefreshNote] = useState<string | null>(null);
  const [sendingTestAlert, setSendingTestAlert] = useState(false);
  const [testAlertResult, setTestAlertResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [trafficRange, setTrafficRange] = useState<TrafficRange>("24h");
  const [trafficEnv, setTrafficEnv] = useState<TrafficEnvironment>("production");
  const [trafficData, setTrafficData] = useState<TrafficOverview | null>(null);
  const [trafficLoading, setTrafficLoading] = useState(false);
  const [trafficError, setTrafficError] = useState<string | null>(null);
  const lastTrafficFetchAtRef = useRef<number>(0);
  const trafficInFlightRef = useRef<boolean>(false);
  const trafficReqSeqRef = useRef<number>(0);
  const trafficAbortRef = useRef<AbortController | null>(null);

  const [eiData, setEiData] = useState<EiAdminOverview | null>(null);
  const [eiCatalogStatus, setEiCatalogStatus] = useState<import("@/lib/control-centre/types").EiCatalogStatusResponse | null>(null);
  const [eiLoading, setEiLoading] = useState(false);
  const [eiError, setEiError] = useState<string | null>(null);
  const [catalogSyncing, setCatalogSyncing] = useState(false);
  const [catalogActionMessage, setCatalogActionMessage] = useState<string | null>(null);

  const [notifRange, setNotifRange] = useState<NotificationsRange>("7d");
  const [notifData, setNotifData] = useState<NotificationsAdminOverview | null>(null);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);

  const [watchRetentionRange, setWatchRetentionRange] = useState<WatchRetentionRange>("30d");
  const [watchRetentionData, setWatchRetentionData] = useState<WatchRetentionOverview | null>(null);
  const [watchRetentionExperiments, setWatchRetentionExperiments] = useState<{
    range: WatchRetentionRange;
    items: WatchRetentionExperimentItem[] | null;
    error: string | null;
  } | null>(null);
  const [watchRetentionLoading, setWatchRetentionLoading] = useState(false);
  const [watchRetentionError, setWatchRetentionError] = useState<string | null>(null);

  const dirty = useMemo(
    () => Boolean(published && draftConfig && !areConfigsEqual(published.config, draftConfig)),
    [published, draftConfig]
  );

  const dirtySections = useMemo(
    () => getDirtySections(published?.config, draftConfig),
    [published, draftConfig]
  );

  const hasRevisionConflict = Boolean(
    published &&
      draftConfig &&
      draftBaseRevision !== null &&
      draftBaseRevision !== published.revision
  );

  const principalRef = useRef<AdminPrincipal | null>(null);
  const crossTabSessionSyncStateRef = useRef<CrossTabSessionSyncState>("verified");
  const pendingCrossTabMessageRef = useRef<string | null>(null);
  const lastVerifiedSessionGenRef = useRef<number>(-1);
  const authVerifyInFlightRef = useRef<{
    gen: number;
    controller: AbortController;
    promise: Promise<boolean>;
  } | null>(null);
  const publishedRef = useRef<PublishedConfigRecord | null>(null);
  const draftConfigRef = useRef<ConfigPayload | null>(null);
  const draftBaseRevisionRef = useRef<number | null>(null);
  const draftBaseConfigRef = useRef<ConfigPayload | null>(null);
  const unresolvedRebaseConflictsRef = useRef<string[]>([]);
  const rebaseLiveSnapshotRef = useRef<ConfigPayload | null>(null);
  const rebaseBaseSnapshotRef = useRef<ConfigPayload | null>(null);
  const sessionGenerationRef = useRef<number>(0);
  const sessionAbortRef = useRef<AbortController | null>(null);
  const validationReqSeqRef = useRef<number>(0);

  const getSessionAbortSignal = useCallback((): AbortSignal => {
    if (!sessionAbortRef.current || sessionAbortRef.current.signal.aborted) {
      sessionAbortRef.current = new AbortController();
    }
    return sessionAbortRef.current.signal;
  }, []);

  const beginSessionScopedAction = useCallback((): SessionScopedActionHandle => {
    const sessionGen = sessionGenerationRef.current;
    const signal = getSessionAbortSignal();
    return {
      sessionGen,
      signal,
      isCurrent: () => sessionGenerationRef.current === sessionGen && !signal.aborted,
    };
  }, [getSessionAbortSignal]);

  useEffect(() => {
    principalRef.current = principal;
  }, [principal]);

  useEffect(() => {
    publishedRef.current = published;
  }, [published]);

  useEffect(() => {
    draftConfigRef.current = draftConfig;
  }, [draftConfig]);

  // Align background polling (>10m) with the backend 600s overview cache TTL to prevent cache-miss thrashing.
  const ANALYTICS_POLL_INTERVAL_MS = 660_000;
  const STATUS_POLL_INTERVAL_MS = 300_000;
  const lastAnalyticsFetchAtRef = useRef<number>(0);
  const lastStatusFetchAtRef = useRef<number>(0);
  const statusAutoRefreshInFlightRef = useRef<boolean>(false);
  const lastEiFetchAtRef = useRef<number>(0);
  const staleWorkspaceKeyRef = useRef<string | null>(null);
  const workspaceReqSeqRef = useRef<number>(0);
  const workspaceLoadStartCountRef = useRef<number>(0);
  const workspaceAbortRef = useRef<AbortController | null>(null);
  const workspaceLoadInFlightRef = useRef<{
    seq: number;
    loadId: number;
    gen: number;
    withSpinner: boolean;
    options?: {
      silentAuthProbe?: boolean;
      discardLocalDraft?: boolean;
      reverifyAttempt?: number;
    };
  } | null>(null);
  const pendingWorkspaceResumeRef = useRef<{
    withSpinner: boolean;
    options?: {
      silentAuthProbe?: boolean;
      discardLocalDraft?: boolean;
      reverifyAttempt?: number;
    };
  } | null>(null);
  const loadWorkspaceRef = useRef<
    (
      withSpinner?: boolean,
      options?: {
        silentAuthProbe?: boolean;
        discardLocalDraft?: boolean;
        reverifyAttempt?: number;
      }
    ) => Promise<WorkspaceLoadOutcome>
  >(async () => "aborted");
  const openPublishInFlightRef = useRef<boolean>(false);
  const backGuardActiveRef = useRef(false);
  const pendingBackBypassRef = useRef<{ expiresAt: number } | null>(null);
  const draftVersionRef = useRef(0);
  const watchRetentionMinCohortRef = useRef<number | undefined>(undefined);
  const analyticsReqSeqRef = useRef<number>(0);
  const analyticsAbortRef = useRef<AbortController | null>(null);
  const installsReqSeqRef = useRef<number>(0);
  const installsAbortRef = useRef<AbortController | null>(null);
  const statusReqSeqRef = useRef<number>(0);
  const statusAbortRef = useRef<AbortController | null>(null);
  const notifReqSeqRef = useRef<number>(0);
  const notifAbortRef = useRef<AbortController | null>(null);
  const watchRetentionReqSeqRef = useRef<number>(0);
  const watchRetentionAbortRef = useRef<AbortController | null>(null);
  const lastWatchRetentionFetchAtRef = useRef<number>(0);
  const eiReqSeqRef = useRef<number>(0);
  const eiAbortRef = useRef<AbortController | null>(null);
  const pollBackoffRef = useRef<PollBackoff>({});

  const isPollBackedOff = useCallback((key: string, silent = true, forceRefresh = false) =>
    shouldSkipPoll(pollBackoffRef.current, key, silent, forceRefresh), []);

  const recordPollSuccess = useCallback((key: string) => {
    updatePollSuccess(pollBackoffRef.current, key);
  }, []);

  const recordPollFailure = useCallback((key: string, normalized: NormalizedAdminError) => {
    updatePollFailure(pollBackoffRef.current, key, normalized);
  }, []);

  const resetInFlightOperationState = useCallback(() => {
    workspaceReqSeqRef.current += 1;
    workspaceAbortRef.current?.abort();
    workspaceAbortRef.current = null;
    workspaceLoadInFlightRef.current = null;
    analyticsReqSeqRef.current += 1;
    analyticsAbortRef.current?.abort();
    analyticsAbortRef.current = null;
    installsReqSeqRef.current += 1;
    installsAbortRef.current?.abort();
    installsAbortRef.current = null;
    trafficReqSeqRef.current += 1;
    trafficAbortRef.current?.abort();
    trafficAbortRef.current = null;
    trafficInFlightRef.current = false;
    statusReqSeqRef.current += 1;
    statusAbortRef.current?.abort();
    statusAbortRef.current = null;
    notifReqSeqRef.current += 1;
    notifAbortRef.current?.abort();
    notifAbortRef.current = null;
    watchRetentionReqSeqRef.current += 1;
    watchRetentionAbortRef.current?.abort();
    watchRetentionAbortRef.current = null;
    eiReqSeqRef.current += 1;
    eiAbortRef.current?.abort();
    eiAbortRef.current = null;
    validationReqSeqRef.current += 1;
    openPublishInFlightRef.current = false;
    statusAutoRefreshInFlightRef.current = false;
    setAnalyticsLoading(false);
    setInstallsLoading(false);
    setTrafficLoading(false);
    setStatusLoading(false);
    setNotifLoading(false);
    setWatchRetentionLoading(false);
    setEiLoading(false);
    setLoadingWorkspace(false);
    setReleasesLoading(false);
    setValidating(false);
    setPublishing(false);
    setRollingBackRev(null);
    setStatusRefreshing(false);
    setSendingTestAlert(false);
    setCatalogSyncing(false);
    setSigningOut(false);
    setCheckingAuth(false);
  }, []);

  const setCrossTabSyncState = useCallback((next: CrossTabSessionSyncState) => {
    crossTabSessionSyncStateRef.current = next;
    setCrossTabSessionSyncState(next);
  }, []);

  const clearSessionAndWorkspace = useCallback((message: string | null = null) => {
    sessionGenerationRef.current += 1;
    sessionAbortRef.current?.abort();
    sessionAbortRef.current = new AbortController();
    authVerifyInFlightRef.current?.controller.abort(
      new DOMException("Session cleared.", "AbortError")
    );
    pendingCrossTabMessageRef.current = null;
    pendingWorkspaceResumeRef.current = null;
    setCrossTabSyncState("verified");
    // Do NOT abort or forget in-flight sign-out DELETE requests here; session-barrier.ts
    // keeps tracking them until settlement so a subsequent sign-in waits before setting a new cookie.
    resetInFlightOperationState();
    watchRetentionMinCohortRef.current = undefined;
    pendingBackBypassRef.current = null;
    backGuardActiveRef.current = false;
    principalRef.current = null;
    publishedRef.current = null;
    draftConfigRef.current = null;
    draftBaseRevisionRef.current = null;
    draftBaseConfigRef.current = null;
    unresolvedRebaseConflictsRef.current = [];
    rebaseLiveSnapshotRef.current = null;
    rebaseBaseSnapshotRef.current = null;
    pollBackoffRef.current = {};
    lastAnalyticsFetchAtRef.current = 0;
    lastTrafficFetchAtRef.current = 0;
    lastStatusFetchAtRef.current = 0;
    lastWatchRetentionFetchAtRef.current = 0;
    lastEiFetchAtRef.current = 0;
    try {
      if (staleWorkspaceKeyRef.current) {
        localStorage.removeItem(staleWorkspaceKeyRef.current);
      }
      localStorage.removeItem("laterbox-cc-stale-workspace-v1");
    } catch {
      // ignore storage cleanup errors
    }
    staleWorkspaceKeyRef.current = null;
    setOverview(null);
    setCatalog(null);
    setPublished(null);
    setDraftConfig(null);
    setDraftBaseRevision(null);
    setRevisions([]);
    setAuditEvents([]);
    setReleases([]);
    setAnalyticsData(null);
    setInstallsData(null);
    setTrafficData(null);
    setStatusData(null);
    setNotifData(null);
    setWatchRetentionData(null);
    setWatchRetentionExperiments(null);
    setEiData(null);
    setEiCatalogStatus(null);
    setValidationResult(null);
    setValidationErrors([]);
    setValidationFocusTarget(null);
    setUnresolvedRebaseConflicts([]);
    setRebaseLiveSnapshot(null);
    setBannerMessage(null);
    setPublishModalOpen(false);
    setCommandPaletteOpen(false);
    setMobileNavOpen(false);
    setPendingLeaveTarget(null);
    setPendingSectionAfterPublish(null);
    setAnalyticsError(null);
    setInstallsError(null);
    setTrafficError(null);
    setStatusError(null);
    setStatusRefreshNote(null);
    setTestAlertResult(null);
    setNotifError(null);
    setWatchRetentionError(null);
    setEiError(null);
    setCatalogActionMessage(null);
    setReleasesError(null);
    setUsingStaleWorkspace(false);
    setWorkspaceReadyUid(null);
    setAuthError(message);
    setPrincipal(null);
  }, [resetInFlightOperationState, setCrossTabSyncState]);

  const verifySessionPrincipal = useCallback(
    async (
      message: string,
      reqSessionGen: number,
      options?: {
        source?: "user" | "background" | "cross_tab";
        eventKind?: "signed_in" | "signed_out";
        callerLoadId?: number;
      }
    ): Promise<boolean> => {
      if (sessionGenerationRef.current !== reqSessionGen) {
        return false;
      }
      const existing = authVerifyInFlightRef.current;
      if (existing) {
        if (existing.gen === reqSessionGen) {
          return existing.promise;
        }
        if (existing.gen > reqSessionGen) {
          return false;
        }
        existing.controller.abort(
          new DOMException("Superseded by newer session verification.", "AbortError")
        );
      }

      const source = options?.source ?? "background";
      const isCrossTab = source === "cross_tab";
      if (isCrossTab) {
        setCrossTabSyncState("verifying");
      }

      const probeController = new AbortController();
      const probePromise: Promise<boolean> = (async () => {
        const outcome = await verifyControlCentreSession({
          expectedGen: reqSessionGen,
          getSessionGen: () => sessionGenerationRef.current,
          getSessionSignal: getSessionAbortSignal,
          controller: probeController,
          currentPrincipalUid: principalRef.current?.uid ?? null,
          source,
        });

        if (sessionGenerationRef.current !== reqSessionGen) {
          return false;
        }

        if (outcome.status === "stale") {
          if (
            (isCrossTab || crossTabSessionSyncStateRef.current !== "verified") &&
            authVerifyInFlightRef.current?.controller === probeController
          ) {
            setCrossTabSyncState("unverified");
          }
          return false;
        }

        if (outcome.status === "verified") {
          const livePrincipal = outcome.principal as unknown as AdminPrincipal;
          if (outcome.bumpSession) {
            const activeLoad = workspaceLoadInFlightRef.current;
            if (activeLoad && activeLoad.loadId !== options?.callerLoadId) {
              pendingWorkspaceResumeRef.current = {
                withSpinner: activeLoad.withSpinner,
                options: activeLoad.options,
              };
            }
            sessionGenerationRef.current += 1;
            sessionAbortRef.current?.abort();
            sessionAbortRef.current = new AbortController();
            resetInFlightOperationState();
          }
          lastVerifiedSessionGenRef.current = sessionGenerationRef.current;
          pendingCrossTabMessageRef.current = null;
          principalRef.current = livePrincipal;
          setPrincipal(livePrincipal);
          setCrossTabSyncState("verified");
          setBannerMessage((prev) =>
            prev?.code === "session_change_unverified" ? null : prev
          );
          if (source === "user") {
            setBannerMessage({
              kind: "warning",
              title: "Session refreshed in another tab",
              text: "Your administrator session was refreshed in another tab. Your local edits were kept — please retry your action.",
            });
          }
          const pendingResume = pendingWorkspaceResumeRef.current;
          if (pendingResume !== null) {
            pendingWorkspaceResumeRef.current = null;
            const nextAttempt = (pendingResume.options?.reverifyAttempt ?? 0) + 1;
            if (nextAttempt <= 3) {
              if (!publishedRef.current) setCheckingAuth(true);
              void loadWorkspaceRef.current(pendingResume.withSpinner, {
                ...pendingResume.options,
                reverifyAttempt: nextAttempt,
              });
            } else {
              setBannerMessage({
                kind: "danger",
                title: "Unable to complete Control Centre reload",
                text: "Your administrator session changed repeatedly while loading workspace data. Click Reload to try again.",
                showSafeReload: true,
              });
            }
          }
          return true;
        }

        if (outcome.status === "different_principal") {
          clearSessionAndWorkspace(
            "Signed in as a different administrator in another tab."
          );
          return false;
        }

        if (outcome.status === "unauthorized") {
          clearSessionAndWorkspace(message);
          return false;
        }

        // Transient 5xx / timeout / network / invalid response
        if (principalRef.current) {
          if (isCrossTab || crossTabSessionSyncStateRef.current !== "verified") {
            setCrossTabSyncState("unverified");
            setBannerMessage({
              kind: "warning",
              code: "session_change_unverified",
              title: "Session changed in another tab — verification required",
              text: "Another tab changed the session and actions are paused until session verification succeeds. Your local edits were kept.",
              showVerifySession: true,
            });
            return false;
          }
          if (outcome.reason === "invalid_response") {
            setBannerMessage({
              kind: "warning",
              title: "Could not verify session status",
              text: "A request returned an authentication error, and the session check returned an unexpected response. Your local edits were kept — retry in a moment.",
            });
          } else if (outcome.reason === "server_error") {
            setBannerMessage({
              kind: "warning",
              title: "Session verification temporarily unavailable",
              text: "A request returned an authentication error, and we could not confirm your session right now. Your local edits were kept — please retry in a moment.",
            });
          } else {
            setBannerMessage({
              kind: "warning",
              title: "Session verification interrupted",
              text: "We could not verify your session due to a network issue or timeout. Your local edits were kept — please retry in a moment.",
            });
          }
          return false;
        }

        clearSessionAndWorkspace(message);
        return false;
      })();

      authVerifyInFlightRef.current = {
        gen: reqSessionGen,
        controller: probeController,
        promise: probePromise,
      };
      try {
        return await probePromise;
      } finally {
        if (authVerifyInFlightRef.current?.promise === probePromise) {
          authVerifyInFlightRef.current = null;
        }
      }
    },
    [
      clearSessionAndWorkspace,
      getSessionAbortSignal,
      resetInFlightOperationState,
      setCrossTabSyncState,
    ]
  );

  const handleVerifiedAuthError = useCallback(
    async (
      message: string,
      reqSessionGen: number,
      options?: { source?: "user" | "background"; callerLoadId?: number }
    ): Promise<boolean> => {
      return await verifySessionPrincipal(message, reqSessionGen, options);
    },
    [verifySessionPrincipal]
  );

  const ensureSessionVerified = useCallback(async (): Promise<boolean> => {
    const isVerified = () => crossTabSessionSyncStateRef.current === "verified";
    if (isVerified()) {
      return true;
    }
    const existing = authVerifyInFlightRef.current;
    if (existing && existing.gen === sessionGenerationRef.current) {
      const ok = await existing.promise;
      return ok && isVerified();
    }
    const reqSessionGen = sessionGenerationRef.current;
    const message =
      pendingCrossTabMessageRef.current ??
      "Your administrator session changed in another tab. Please sign in again.";
    const ok = await verifySessionPrincipal(message, reqSessionGen, {
      source: "cross_tab",
    });
    return ok && isVerified();
  }, [verifySessionPrincipal]);

  const verifiedAdminFetch = useCallback(
    async <T,>(
      path: string,
      init?: RequestInit & { allowEmpty?: boolean }
    ): Promise<T> => {
      if (crossTabSessionSyncStateRef.current !== "verified") {
        const verified = await ensureSessionVerified();
        if (!verified) {
          throw new AdminApiError({
            status: 0,
            code: "session_verification_required",
            message:
              "Another tab changed your session. Actions are paused until session verification succeeds.",
            validationErrors: [],
            isConflict: false,
            isAuthError: false,
          });
        }
      }
      return adminFetch<T>(path, init);
    },
    [ensureSessionVerified]
  );

  const triggerCrossTabReverify = useCallback(
    (
      eventMessage: string,
      eventKind?: "signed_in" | "signed_out",
      resumeLoad?: {
        withSpinner: boolean;
        options?: {
          silentAuthProbe?: boolean;
          discardLocalDraft?: boolean;
          reverifyAttempt?: number;
        };
      } | null
    ) => {
      if (resumeLoad) {
        pendingWorkspaceResumeRef.current = resumeLoad;
      }
      sessionGenerationRef.current += 1;
      const nextGen = sessionGenerationRef.current;
      sessionAbortRef.current?.abort();
      sessionAbortRef.current = new AbortController();
      resetInFlightOperationState();
      pendingCrossTabMessageRef.current = eventMessage;
      setCrossTabSyncState("verifying");
      void verifySessionPrincipal(eventMessage, nextGen, {
        source: "cross_tab",
        eventKind,
      });
    },
    [resetInFlightOperationState, setCrossTabSyncState, verifySessionPrincipal]
  );

  useEffect(() => {
    return subscribeCrossTabSessionEvents((event) => {
      if (event.kind === "signed_in" || event.kind === "signed_out") {
        const interruptedLoad = workspaceLoadInFlightRef.current;
        workspaceLoadInFlightRef.current = null;
        if (principalRef.current && (!interruptedLoad || publishedRef.current)) {
          const eventMessage =
            event.kind === "signed_out"
              ? "Signed out in another tab."
              : "Signed in as a different administrator in another tab.";
          triggerCrossTabReverify(
            eventMessage,
            event.kind,
            interruptedLoad
              ? {
                  withSpinner: interruptedLoad.withSpinner,
                  options: interruptedLoad.options,
                }
              : null
          );
          return;
        }
        const loadToRestart = interruptedLoad ?? pendingWorkspaceResumeRef.current;
        clearSessionAndWorkspace(null);
        if (loadToRestart !== null) {
          setCheckingAuth(true);
          void loadWorkspaceRef.current(loadToRestart.withSpinner, {
            ...loadToRestart.options,
            reverifyAttempt: 0,
          });
        }
      }
    });
  }, [clearSessionAndWorkspace, triggerCrossTabReverify]);

  const triggerStatusRefresh = useCallback(
    async (range: StatusRange, force = false, silent = false) => {
      if (!principalUid || statusAutoRefreshInFlightRef.current) return;
      if (!(await ensureSessionVerified())) return;
      if (statusAutoRefreshInFlightRef.current) return;
      const reqSessionGen = sessionGenerationRef.current;
      const sessionSignal = getSessionAbortSignal();
      statusAutoRefreshInFlightRef.current = true;
      if (!silent) {
        setStatusRefreshing(true);
        setStatusRefreshNote(null);
      }
      try {
        const res = await verifiedAdminFetch<StatusRefreshResponse>(
          `status/refresh?range=${encodeURIComponent(range)}&force=${force ? "true" : "false"}`,
          { method: "POST", body: JSON.stringify({}), signal: sessionSignal }
        );
        if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
        lastStatusFetchAtRef.current = Date.now();
        if (res.overview) {
          setStatusData(res.overview);
        }
        setStatusError(null);
        if (!silent && !res.refreshed && res.skippedReason === "cooldown") {
          setStatusRefreshNote("A check ran recently; showing the latest persisted snapshot.");
        } else if (!silent && !res.refreshed && res.skippedReason === "locked") {
          setStatusRefreshNote("Another monitoring check is already in progress.");
        }
      } catch (err) {
        if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
        if (err instanceof Error && err.name === "AbortError") return;
        if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
        const normalized = normalizeThrownError(err, "Failed refreshing system status.");
        if (normalized.isAuthError) {
          void handleVerifiedAuthError(normalized.message, reqSessionGen, {
            source: silent ? "background" : "user",
          });
        } else if (!silent) {
          setStatusError(normalized.message);
        }
      } finally {
        if (sessionGenerationRef.current === reqSessionGen) {
          statusAutoRefreshInFlightRef.current = false;
          if (!silent) setStatusRefreshing(false);
        }
      }
    },
    [principalUid, ensureSessionVerified, verifiedAdminFetch, handleVerifiedAuthError, getSessionAbortSignal]
  );

  const handleSendTestWhatsAppAlert = useCallback(async () => {
    if (!principalUid || sendingTestAlert) return;
    if (!(await ensureSessionVerified())) return;
    const reqSessionGen = sessionGenerationRef.current;
    const sessionSignal = getSessionAbortSignal();
    setSendingTestAlert(true);
    setTestAlertResult(null);
    try {
      const res = await verifiedAdminFetch<StatusTestAlertResponse>("status/test-alert", {
        method: "POST",
        body: JSON.stringify({}),
        signal: sessionSignal,
      });
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      setTestAlertResult({ ok: Boolean(res.sent), message: res.message });
    } catch (err) {
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      if (err instanceof Error && err.name === "AbortError") return;
      if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
      const normalized = normalizeThrownError(err, "Failed sending test WhatsApp alert.");
      if (normalized.isAuthError) {
        void handleVerifiedAuthError(normalized.message, reqSessionGen, { source: "user" });
      } else {
        setTestAlertResult({ ok: false, message: normalized.message });
      }
    } finally {
      if (sessionGenerationRef.current === reqSessionGen) {
        setSendingTestAlert(false);
      }
    }
  }, [principalUid, sendingTestAlert, ensureSessionVerified, verifiedAdminFetch, handleVerifiedAuthError, getSessionAbortSignal]);

  const loadSystemStatus = useCallback(
    async (
      range: StatusRange,
      silent = false,
      allowAutoRefresh = true,
      forceRefresh = false
    ) => {
      if (!principalUid) return;
      if (isPollBackedOff("status", silent, forceRefresh)) return;
      if (statusAbortRef.current) {
        statusAbortRef.current.abort();
      }
      const reqSessionGen = sessionGenerationRef.current;
      const seq = ++statusReqSeqRef.current;
      const { controller, cleanup } = createLinkedAbortController(getSessionAbortSignal());
      statusAbortRef.current = controller;
      if (!silent) setStatusLoading(true);
      try {
        const res = await verifiedAdminFetch<SystemStatusOverview>(
          `status/overview?range=${encodeURIComponent(range)}`,
          { signal: controller.signal }
        );
        if (
          seq !== statusReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          controller.signal.aborted
        ) {
          return;
        }
        recordPollSuccess("status");
        setStatusData(res);
        setStatusError(null);
        if (allowAutoRefresh && shouldAutoRefreshStatus(res)) {
          void triggerStatusRefresh(range, false, true);
        }
      } catch (err) {
        if (
          seq !== statusReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen
        ) {
          return;
        }
        if (err instanceof Error && err.name === "AbortError") return;
        if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
        const normalized = normalizeThrownError(err, "Failed loading system status.");
        if (normalized.isAuthError) {
          void handleVerifiedAuthError(normalized.message, reqSessionGen, {
            source: "background",
          });
        } else {
          recordPollFailure("status", normalized);
          setStatusError(normalized.message);
        }
      } finally {
        cleanup();
        if (
          seq === statusReqSeqRef.current &&
          sessionGenerationRef.current === reqSessionGen
        ) {
          if (statusAbortRef.current === controller) {
            statusAbortRef.current = null;
          }
          if (!controller.signal.aborted) {
            lastStatusFetchAtRef.current = Date.now();
          }
          setStatusLoading(false);
        }
      }
    },
    [principalUid, verifiedAdminFetch, triggerStatusRefresh, handleVerifiedAuthError, isPollBackedOff, recordPollSuccess, recordPollFailure, getSessionAbortSignal]
  );

  const loadAnalytics = useCallback(
    async (range: AnalyticsRange, silent = false, forceRefresh = false) => {
      if (!principalUid) return;
      if (isPollBackedOff("analytics", silent, forceRefresh)) return;
      if (analyticsAbortRef.current) {
        analyticsAbortRef.current.abort();
      }
      const reqSessionGen = sessionGenerationRef.current;
      const seq = ++analyticsReqSeqRef.current;
      const { controller, cleanup } = createLinkedAbortController(getSessionAbortSignal());
      analyticsAbortRef.current = controller;
      if (!silent) setAnalyticsLoading(true);
      try {
        const refreshParam = forceRefresh ? "&refresh=1" : "";
        const res = await verifiedAdminFetch<AnalyticsOverview>(
          `analytics/overview?range=${encodeURIComponent(range)}${refreshParam}`,
          { signal: controller.signal }
        );
        if (
          seq !== analyticsReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          controller.signal.aborted
        ) {
          return;
        }
        recordPollSuccess("analytics");
        setAnalyticsData(res);
        setAnalyticsError(null);
      } catch (err) {
        if (
          seq !== analyticsReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen
        ) {
          return;
        }
        if (err instanceof Error && err.name === "AbortError") return;
        if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
        const normalized = normalizeThrownError(err, "Failed loading analytics overview.");
        if (normalized.isAuthError) {
          void handleVerifiedAuthError(normalized.message, reqSessionGen, {
            source: "background",
          });
        } else {
          recordPollFailure("analytics", normalized);
          setAnalyticsError(normalized.message);
        }
      } finally {
        cleanup();
        if (
          seq === analyticsReqSeqRef.current &&
          sessionGenerationRef.current === reqSessionGen
        ) {
          if (analyticsAbortRef.current === controller) {
            analyticsAbortRef.current = null;
          }
          if (!controller.signal.aborted) {
            lastAnalyticsFetchAtRef.current = Date.now();
          }
          setAnalyticsLoading(false);
        }
      }
    },
    [principalUid, verifiedAdminFetch, handleVerifiedAuthError, isPollBackedOff, recordPollSuccess, recordPollFailure, getSessionAbortSignal]
  );

  const loadAnalyticsInstalls = useCallback(
    async (
      range: import("@/lib/control-centre/types").AnalyticsInstallsRange,
      silent = false,
      forceRefresh = false
    ) => {
      if (!principalUid) return;
      if (isPollBackedOff("installs", silent, forceRefresh)) return;
      if (installsAbortRef.current) {
        installsAbortRef.current.abort();
      }
      const reqSessionGen = sessionGenerationRef.current;
      const seq = ++installsReqSeqRef.current;
      const { controller, cleanup } = createLinkedAbortController(getSessionAbortSignal());
      installsAbortRef.current = controller;
      if (!silent) setInstallsLoading(true);
      try {
        const refreshParam = forceRefresh ? "&refresh=1" : "";
        const res = await verifiedAdminFetch<import("@/lib/control-centre/types").AnalyticsInstallsHistory>(
          `analytics/installs?range=${encodeURIComponent(range)}${refreshParam}`,
          { signal: controller.signal }
        );
        if (
          seq !== installsReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          controller.signal.aborted
        ) {
          return;
        }
        recordPollSuccess("installs");
        setInstallsData(res);
        setInstallsError(null);
      } catch (err) {
        if (
          seq !== installsReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen
        ) {
          return;
        }
        if (err instanceof Error && err.name === "AbortError") return;
        if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
        const normalized = normalizeThrownError(err, "Failed loading daily installation history.");
        if (normalized.isAuthError) {
          void handleVerifiedAuthError(normalized.message, reqSessionGen, {
            source: "background",
          });
        } else {
          recordPollFailure("installs", normalized);
          setInstallsError(normalized.message);
        }
      } finally {
        cleanup();
        if (
          seq === installsReqSeqRef.current &&
          sessionGenerationRef.current === reqSessionGen
        ) {
          if (installsAbortRef.current === controller) {
            installsAbortRef.current = null;
          }
          setInstallsLoading(false);
        }
      }
    },
    [principalUid, verifiedAdminFetch, handleVerifiedAuthError, isPollBackedOff, recordPollSuccess, recordPollFailure, getSessionAbortSignal]
  );

  const loadTraffic = useCallback(
    async (
      range: TrafficRange,
      environment: TrafficEnvironment,
      opts: { silent?: boolean; force?: boolean; refresh?: boolean } = {}
    ) => {
      if (!principalUid) return;
      const { silent = false, force = false, refresh = false } = opts;
      // Avoid overlapping poll ticks or hammering a throttled/degraded backend.
      if (silent && (trafficInFlightRef.current || isPollBackedOff("traffic"))) return;
      if (force && trafficAbortRef.current) {
        trafficAbortRef.current.abort();
      }
      const reqSessionGen = sessionGenerationRef.current;
      const seq = ++trafficReqSeqRef.current;
      const { controller, cleanup } = createLinkedAbortController(getSessionAbortSignal());
      trafficAbortRef.current = controller;
      trafficInFlightRef.current = true;
      if (!silent) setTrafficLoading(true);
      try {
        const res = await verifiedAdminFetch<TrafficOverview>(
          buildTrafficOverviewPath(range, environment, refresh),
          { signal: controller.signal }
        );
        if (
          seq !== trafficReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          controller.signal.aborted
        ) {
          return;
        }
        recordPollSuccess("traffic");
        setTrafficData(res);
        setTrafficError(null);
      } catch (err) {
        if (
          seq !== trafficReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen
        ) {
          return;
        }
        if (err instanceof Error && err.name === "AbortError") return;
        if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
        const normalized = normalizeThrownError(err, "Failed loading backend traffic overview.");
        if (normalized.isAuthError) {
          void handleVerifiedAuthError(normalized.message, reqSessionGen, {
            source: "background",
          });
        } else {
          recordPollFailure("traffic", normalized);
          setTrafficError(normalized.message);
        }
      } finally {
        cleanup();
        if (
          seq === trafficReqSeqRef.current &&
          sessionGenerationRef.current === reqSessionGen
        ) {
          if (trafficAbortRef.current === controller) {
            trafficAbortRef.current = null;
          }
          if (!controller.signal.aborted) {
            lastTrafficFetchAtRef.current = Date.now();
          }
          trafficInFlightRef.current = false;
          setTrafficLoading(false);
        }
      }
    },
    [principalUid, verifiedAdminFetch, handleVerifiedAuthError, isPollBackedOff, recordPollSuccess, recordPollFailure, getSessionAbortSignal]
  );

  const loadNotifications = useCallback(
    async (range: NotificationsRange, silent = false, forceRefresh = false) => {
      if (!principalUid) return;
      if (isPollBackedOff("notifications", silent, forceRefresh)) return;
      if (notifAbortRef.current) {
        notifAbortRef.current.abort();
      }
      const reqSessionGen = sessionGenerationRef.current;
      const seq = ++notifReqSeqRef.current;
      const { controller, cleanup } = createLinkedAbortController(getSessionAbortSignal());
      notifAbortRef.current = controller;
      if (!silent) setNotifLoading(true);
      try {
        const refreshParam = forceRefresh ? "&refresh=1" : "";
        const res = await verifiedAdminFetch<NotificationsAdminOverview>(
          `notifications/overview?range=${encodeURIComponent(range)}${refreshParam}`,
          { signal: controller.signal }
        );
        if (
          seq !== notifReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          controller.signal.aborted
        ) {
          return;
        }
        recordPollSuccess("notifications");
        setNotifData(res);
        setNotifError(null);
      } catch (err) {
        if (
          seq !== notifReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen
        ) {
          return;
        }
        if (err instanceof Error && err.name === "AbortError") return;
        if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
        const normalized = normalizeThrownError(err, "Failed loading notification metrics.");
        if (normalized.isAuthError) {
          void handleVerifiedAuthError(normalized.message, reqSessionGen, {
            source: "background",
          });
        } else {
          recordPollFailure("notifications", normalized);
          setNotifError(normalized.message);
        }
      } finally {
        cleanup();
        if (
          seq === notifReqSeqRef.current &&
          sessionGenerationRef.current === reqSessionGen
        ) {
          if (notifAbortRef.current === controller) {
            notifAbortRef.current = null;
          }
          setNotifLoading(false);
        }
      }
    },
    [principalUid, verifiedAdminFetch, handleVerifiedAuthError, isPollBackedOff, recordPollSuccess, recordPollFailure, getSessionAbortSignal]
  );

  const loadWatchRetention = useCallback(
    async (range: WatchRetentionRange, silent = false, forceRefresh = false) => {
      if (!principalUid) return;
      if (silent && !forceRefresh && watchRetentionAbortRef.current) return;
      if (isPollBackedOff("watch-retention", silent, forceRefresh)
          && isPollBackedOff("experiments", silent, forceRefresh)) return;
      watchRetentionAbortRef.current?.abort();
      const reqSessionGen = sessionGenerationRef.current;
      const seq = ++watchRetentionReqSeqRef.current;
      const { controller, cleanup } = createLinkedAbortController(getSessionAbortSignal());
      watchRetentionAbortRef.current = controller;
      if (!silent) setWatchRetentionLoading(true);
      try {
        const [overview, experiments] = await fetchWatchRetentionPolls({
          days: watchRetentionRangeToDays(range),
          backoff: pollBackoffRef.current,
          silent,
          forceRefresh,
          signal: controller.signal,
          fetchMetric: (path) => verifiedAdminFetch<unknown>(path, { signal: controller.signal }),
        });
        if (
          seq !== watchRetentionReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          controller.signal.aborted
        ) {
          return;
        }
        const overviewError = overview && "error" in overview ? overview.error : null;
        const experimentsError = experiments && "error" in experiments ? experiments.error : null;
        if (
          overviewError?.code === "session_verification_required" ||
          experimentsError?.code === "session_verification_required"
        ) {
          return;
        }
        const authError = overviewError?.isAuthError ? overviewError : experimentsError;
        if (authError?.isAuthError) {
          void handleVerifiedAuthError(authError.message, reqSessionGen, {
            source: "background",
          });
          return;
        }

        let effectiveMinCohortSize = watchRetentionMinCohortRef.current;
        if (overview && "data" in overview) {
          const normalizedOverview = normalizeWatchRetentionOverview(overview.data, range);
          effectiveMinCohortSize = normalizedOverview.dataQuality.minCohortSize;
          watchRetentionMinCohortRef.current = effectiveMinCohortSize;
          setWatchRetentionData(normalizedOverview);
          setWatchRetentionError(null);
        } else if (overviewError) {
          setWatchRetentionError(overviewError.message);
        }

        if (experiments && "data" in experiments) {
          setWatchRetentionExperiments({
            range,
            items: normalizeExperimentsResponse(experiments.data, effectiveMinCohortSize).items,
            error: null,
          });
        } else if (experimentsError) {
          setWatchRetentionExperiments((previous) => ({
            range,
            items: previous?.range === range ? previous.items : null,
            error: experimentsError.message,
          }));
        }
      } finally {
        cleanup();
        if (
          seq === watchRetentionReqSeqRef.current &&
          sessionGenerationRef.current === reqSessionGen
        ) {
          if (watchRetentionAbortRef.current === controller) {
            watchRetentionAbortRef.current = null;
          }
          if (!controller.signal.aborted) {
            lastWatchRetentionFetchAtRef.current = Date.now();
          }
          setWatchRetentionLoading(false);
        }
      }
    },
    [principalUid, verifiedAdminFetch, handleVerifiedAuthError, isPollBackedOff, getSessionAbortSignal]
  );

  const loadEiOverview = useCallback(
    async (silent = false, forceRefresh = false) => {
      if (!principalUid) return;
      if (silent && !forceRefresh && eiAbortRef.current) return;
      if (isPollBackedOff("ei", silent, forceRefresh)) return;
      if (eiAbortRef.current) {
        eiAbortRef.current.abort();
      }
      const reqSessionGen = sessionGenerationRef.current;
      const seq = ++eiReqSeqRef.current;
      const { controller, cleanup } = createLinkedAbortController(getSessionAbortSignal());
      eiAbortRef.current = controller;
      if (!silent) setEiLoading(true);
      try {
        const refreshParam = forceRefresh ? "?refresh=1" : "";
        const ovRes = await verifiedAdminFetch<EiAdminOverview>(`ei/overview${refreshParam}`, {
          signal: controller.signal,
        });
        if (
          seq !== eiReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          controller.signal.aborted
        ) {
          return;
        }
        recordPollSuccess("ei");
        lastEiFetchAtRef.current = Date.now();
        setEiData(ovRes);

        const embeddedSync = ovRes.experienceIntelligenceV3?.catalogSync;
        const embeddedCatalog = ovRes.experienceIntelligenceV3?.catalog;
        if (!forceRefresh && embeddedSync && embeddedCatalog) {
          // ei/overview already includes catalog + catalogSync from the same repository
          // (60s cached), avoiding redundant uncached /ei/catalog/status polling.
          setEiCatalogStatus({
            status: embeddedSync,
            indexStats: embeddedCatalog,
          });
        } else if (!isPollBackedOff("eiCatalogStatus") || forceRefresh) {
          const catRes = await verifiedAdminFetch<import("@/lib/control-centre/types").EiCatalogStatusResponse>(
            "ei/catalog/status",
            { signal: controller.signal }
          ).catch((catErr) => {
            if (catErr instanceof Error && catErr.name === "AbortError") throw catErr;
            if (catErr instanceof AdminApiError && catErr.normalized.code === "session_verification_required") throw catErr;
            const norm = normalizeThrownError(catErr, "Failed loading catalog status.");
            if (norm.isAuthError) throw catErr;
            if (sessionGenerationRef.current === reqSessionGen) {
              recordPollFailure("eiCatalogStatus", norm);
            }
            return null;
          });
          if (
            seq !== eiReqSeqRef.current ||
            sessionGenerationRef.current !== reqSessionGen ||
            controller.signal.aborted
          ) {
            return;
          }
          if (catRes) {
            recordPollSuccess("eiCatalogStatus");
            setEiCatalogStatus(catRes);
          } else if (embeddedSync && embeddedCatalog) {
            setEiCatalogStatus({
              status: embeddedSync,
              indexStats: embeddedCatalog,
            });
          }
        }
        setEiError(null);
      } catch (err) {
        if (
          seq !== eiReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen
        ) {
          return;
        }
        if (err instanceof Error && err.name === "AbortError") return;
        if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
        const normalized = normalizeThrownError(err, "Failed loading EI 3.0 & Model Gateway metrics.");
        if (normalized.isAuthError) {
          void handleVerifiedAuthError(normalized.message, reqSessionGen, {
            source: "background",
          });
        } else {
          recordPollFailure("ei", normalized);
          setEiError(normalized.message);
        }
      } finally {
        cleanup();
        if (
          seq === eiReqSeqRef.current &&
          sessionGenerationRef.current === reqSessionGen
        ) {
          if (eiAbortRef.current === controller) {
            eiAbortRef.current = null;
          }
          setEiLoading(false);
        }
      }
    },
    [principalUid, verifiedAdminFetch, handleVerifiedAuthError, isPollBackedOff, recordPollSuccess, recordPollFailure, getSessionAbortSignal]
  );

  const handleTriggerCatalogSync = useCallback(async () => {
    if (!principalUid || catalogSyncing) return;
    if (!(await ensureSessionVerified())) return;
    const reqSessionGen = sessionGenerationRef.current;
    const sessionSignal = getSessionAbortSignal();
    setCatalogSyncing(true);
    setCatalogActionMessage(null);
    try {
      const res = await verifiedAdminFetch<Record<string, unknown>>(
        "ei/catalog/sync",
        { method: "POST", body: JSON.stringify({}), signal: sessionSignal }
      );
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      setCatalogActionMessage(formatCatalogSyncActionMessage(res));
      await loadEiOverview(true, true);
    } catch (err) {
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      if (err instanceof Error && err.name === "AbortError") return;
      if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
      const normalized = normalizeThrownError(err, "Catalog sync failed.");
      if (normalized.isAuthError) {
        void handleVerifiedAuthError(normalized.message, reqSessionGen, { source: "user" });
        return;
      }
      setCatalogActionMessage(normalized.message);
    } finally {
      if (sessionGenerationRef.current === reqSessionGen) {
        setCatalogSyncing(false);
      }
    }
  }, [principalUid, catalogSyncing, ensureSessionVerified, verifiedAdminFetch, loadEiOverview, handleVerifiedAuthError, getSessionAbortSignal]);

  const handleMigrateCatalog = useCallback(async () => {
    if (!principalUid || catalogSyncing) return;
    if (!(await ensureSessionVerified())) return;
    const reqSessionGen = sessionGenerationRef.current;
    const sessionSignal = getSessionAbortSignal();
    setCatalogSyncing(true);
    setCatalogActionMessage(null);
    try {
      const res = await verifiedAdminFetch<{ migratedShards?: number; migratedRecords?: number }>(
        "ei/catalog/migrate",
        { method: "POST", signal: sessionSignal }
      );
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      setCatalogActionMessage(
        `Catalog migration completed: ${res.migratedShards ?? 0} shards, ${res.migratedRecords ?? 0} per-title records migrated.`
      );
      await loadEiOverview(true, true);
    } catch (err) {
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      if (err instanceof Error && err.name === "AbortError") return;
      if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
      const normalized = normalizeThrownError(err, "Catalog shard migration failed.");
      if (normalized.isAuthError) {
        void handleVerifiedAuthError(normalized.message, reqSessionGen, { source: "user" });
        return;
      }
      setCatalogActionMessage(normalized.message);
    } finally {
      if (sessionGenerationRef.current === reqSessionGen) {
        setCatalogSyncing(false);
      }
    }
  }, [principalUid, catalogSyncing, ensureSessionVerified, verifiedAdminFetch, loadEiOverview, handleVerifiedAuthError, getSessionAbortSignal]);

  const loadWorkspace = useCallback(
    async (
      withSpinner = false,
      options?: {
        silentAuthProbe?: boolean;
        discardLocalDraft?: boolean;
        reverifyAttempt?: number;
      }
    ): Promise<WorkspaceLoadOutcome> => {
      const isSessionUnverified = () => crossTabSessionSyncStateRef.current !== "verified";
      if (principalRef.current && isSessionUnverified()) {
        pendingWorkspaceResumeRef.current = null;
        const verified = await ensureSessionVerified();
        if (!verified) {
          if (principalRef.current && isSessionUnverified()) {
            pendingWorkspaceResumeRef.current = { withSpinner, options };
          }
          return "failed";
        }
      }
      pendingWorkspaceResumeRef.current = null;
      workspaceAbortRef.current?.abort();
      const reqSessionGen = sessionGenerationRef.current;
      const seq = ++workspaceReqSeqRef.current;
      const loadId = ++workspaceLoadStartCountRef.current;
      const startDraftVersion = draftVersionRef.current;
      const startDraft = draftConfigRef.current;
      const startPublished = publishedRef.current;
      const wasDirtyAtStart = Boolean(
        startPublished && startDraft && !areConfigsEqual(startPublished.config, startDraft)
      );
      const hasPendingConflictsAtStart = unresolvedRebaseConflictsRef.current.length > 0;
      const discardLocalDraft = Boolean(options?.discardLocalDraft);
      const reverifyAttempt = options?.reverifyAttempt ?? 0;
      const { controller, cleanup } = createLinkedAbortController(getSessionAbortSignal());
      workspaceAbortRef.current = controller;
      workspaceLoadInFlightRef.current = {
        seq,
        loadId,
        gen: reqSessionGen,
        withSpinner,
        options,
      };
      const signal = controller.signal;
      let restarted = false;

      if (withSpinner) setLoadingWorkspace(true);
      setReleasesLoading(true);
      const epochAtStart = getCrossTabSessionEpoch();
      try {
        const me = await verifiedAdminFetch<AdminPrincipal>("me", { signal });
        if (
          seq !== workspaceReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          signal.aborted
        ) {
          return "aborted";
        }
        if (getCrossTabSessionEpoch() !== epochAtStart) {
          if (principalRef.current) {
            triggerCrossTabReverify(
              pendingCrossTabMessageRef.current ??
                "Your administrator session changed in another tab. Please sign in again.",
              undefined,
              { withSpinner, options }
            );
            return "aborted";
          } else if (reverifyAttempt < 3) {
            restarted = true;
            return await loadWorkspaceRef.current(withSpinner, {
              ...options,
              reverifyAttempt: reverifyAttempt + 1,
            });
          } else {
            clearSessionAndWorkspace(
              "Your administrator session changed repeatedly in another tab. Please sign in again."
            );
            return "failed";
          }
        }
        if (principalRef.current && principalRef.current.uid !== me.uid) {
          clearSessionAndWorkspace(
            "Signed in as a different administrator in another tab."
          );
          return "aborted";
        }

        const staleKey = `laterbox-cc-stale-workspace-v1:${me.uid}`;
        staleWorkspaceKeyRef.current = staleKey;
        principalRef.current = me;
        setPrincipal(me);

        // Wave 1: Load core workspace state first so UI renders immediately without competing with secondary lists/releases.
        const [ovRes, catRes, pubRes] = await Promise.allSettled([
          verifiedAdminFetch<AdminOverview>("overview", { signal }),
          verifiedAdminFetch<CapabilitiesCatalog>("capabilities", { signal }),
          verifiedAdminFetch<PublishedConfigRecord>("published", { signal }),
        ]);
        if (
          seq !== workspaceReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          signal.aborted
        ) {
          return "aborted";
        }
        if (getCrossTabSessionEpoch() !== epochAtStart) {
          if (principalRef.current && publishedRef.current) {
            triggerCrossTabReverify(
              pendingCrossTabMessageRef.current ??
                "Your administrator session changed in another tab. Please sign in again.",
              undefined,
              { withSpinner, options }
            );
            return "aborted";
          } else if (reverifyAttempt < 3) {
            clearSessionAndWorkspace(null);
            restarted = true;
            setCheckingAuth(true);
            return await loadWorkspaceRef.current(withSpinner, {
              ...options,
              reverifyAttempt: reverifyAttempt + 1,
            });
          } else {
            clearSessionAndWorkspace(
              "Your administrator session changed repeatedly in another tab. Please sign in again."
            );
            return "failed";
          }
        }

        const wave1Settled = [ovRes, catRes, pubRes];
        const wave1AuthFailure = wave1Settled.find(
          (r): r is PromiseRejectedResult =>
            r.status === "rejected" && normalizeThrownError(r.reason).isAuthError
        );
        if (wave1AuthFailure) {
          const authMsg = normalizeThrownError(wave1AuthFailure.reason).message;
          const verified = await handleVerifiedAuthError(authMsg, reqSessionGen, {
            source: "background",
            callerLoadId: loadId,
          });
          if (
            verified &&
            loadId === workspaceLoadStartCountRef.current &&
            sessionGenerationRef.current === lastVerifiedSessionGenRef.current &&
            crossTabSessionSyncStateRef.current === "verified" &&
            principalRef.current
          ) {
            if (reverifyAttempt < 3) {
              restarted = true;
              if (!publishedRef.current) setCheckingAuth(true);
              return await loadWorkspaceRef.current(withSpinner, {
                ...options,
                reverifyAttempt: reverifyAttempt + 1,
              });
            } else {
              setBannerMessage({
                kind: "danger",
                title: "Unable to load Control Centre settings",
                text: authMsg,
                showSafeReload: true,
              });
              return "failed";
            }
          }
          return verified ? "aborted" : "failed";
        }

        if (catRes.status === "fulfilled") {
          setCatalog(catRes.value);
        }

        let ovValue = ovRes.status === "fulfilled" ? ovRes.value : null;
        let pubValue = pubRes.status === "fulfilled" ? pubRes.value : null;
        let usedStaleFallback = false;

        if (ovValue && pubValue) {
          try {
            localStorage.setItem(
              staleKey,
              JSON.stringify({ savedAt: Date.now(), overview: ovValue, published: pubValue })
            );
          } catch {
            // ignore storage quota errors
          }
        } else if (!ovValue || !pubValue) {
          try {
            const raw = localStorage.getItem(staleKey);
            if (raw) {
              const parsed = JSON.parse(raw) as { savedAt?: number; overview?: AdminOverview; published?: PublishedConfigRecord };
              const isFresh =
                typeof parsed.savedAt === "number" &&
                Date.now() - parsed.savedAt >= 0 &&
                Date.now() - parsed.savedAt <= 24 * 60 * 60 * 1000;
              const cachedMatchesLive =
                isFresh &&
                parsed.overview &&
                parsed.published &&
                parsed.overview.publishedRevision === parsed.published.revision;
              if (cachedMatchesLive) {
                if (!ovValue && parsed.overview && (!pubValue || pubValue.revision === parsed.overview.publishedRevision)) {
                  ovValue = parsed.overview;
                  usedStaleFallback = true;
                }
                if (!pubValue && parsed.published && (!ovValue || ovValue.publishedRevision === parsed.published.revision)) {
                  pubValue = parsed.published;
                  usedStaleFallback = true;
                }
              }
            }
          } catch {
            // ignore corrupt storage
          }
        }

        const hasPendingConflicts =
          hasPendingConflictsAtStart || unresolvedRebaseConflictsRef.current.length > 0;
        const shouldReplaceDraft = shouldReplaceDraftOnWorkspaceLoad({
          startDraftVersion,
          currentDraftVersion: draftVersionRef.current,
          hasExistingDraft: Boolean(draftConfigRef.current),
          wasDirtyAtStart,
          discardLocalDraft,
          hasPendingConflicts,
        });
        const prevPublished = publishedRef.current;
        const preserveDraftConflict =
          Boolean(pubValue) &&
          !shouldReplaceDraft &&
          draftBaseRevisionRef.current !== null &&
          draftBaseRevisionRef.current !== pubValue!.revision;

        setUsingStaleWorkspace(usedStaleFallback);
        if (ovValue) setOverview(ovValue);
        if (pubValue) {
          setPublished(pubValue);
          publishedRef.current = pubValue;
          if (shouldReplaceDraft) {
            const nextDraft = structuredClone(pubValue.config);
            draftVersionRef.current += 1;
            setDraftConfig(nextDraft);
            draftConfigRef.current = nextDraft;
            setDraftBaseRevision(pubValue.revision);
            draftBaseRevisionRef.current = pubValue.revision;
            draftBaseConfigRef.current = structuredClone(pubValue.config);
            rebaseLiveSnapshotRef.current = null;
            rebaseBaseSnapshotRef.current = null;
            unresolvedRebaseConflictsRef.current = [];
            setRebaseLiveSnapshot(null);
            setUnresolvedRebaseConflicts([]);
          } else if (
            draftBaseRevisionRef.current === null &&
            prevPublished
          ) {
            setDraftBaseRevision(prevPublished.revision);
            draftBaseRevisionRef.current = prevPublished.revision;
            draftBaseConfigRef.current = structuredClone(prevPublished.config);
          }
        }
        setCheckingAuth(false);
        setLoadingWorkspace(false);
        setWorkspaceReadyUid(me.uid);

        // Wave 2: Load history, audit log, and release catalogue after core workspace resolves.
        const [revRes, audRes, relRes] = await Promise.allSettled([
          verifiedAdminFetch<{ revisions: RevisionRecord[] }>("revisions?limit=30", { signal }),
          verifiedAdminFetch<{ events: AuditEventRecord[] }>("audit?limit=50", { signal }),
          verifiedAdminFetch<ReleaseCatalogueResponse>("releases", { signal }),
        ]);
        if (
          seq !== workspaceReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          signal.aborted
        ) {
          return "aborted";
        }
        if (getCrossTabSessionEpoch() !== epochAtStart) {
          if (principalRef.current && publishedRef.current) {
            triggerCrossTabReverify(
              pendingCrossTabMessageRef.current ??
                "Your administrator session changed in another tab. Please sign in again.",
              undefined,
              { withSpinner, options }
            );
            return "aborted";
          } else if (reverifyAttempt < 3) {
            clearSessionAndWorkspace(null);
            restarted = true;
            setCheckingAuth(true);
            return await loadWorkspaceRef.current(withSpinner, {
              ...options,
              reverifyAttempt: reverifyAttempt + 1,
            });
          } else {
            clearSessionAndWorkspace(
              "Your administrator session changed repeatedly in another tab. Please sign in again."
            );
            return "failed";
          }
        }

        const wave2AuthFailure =
          [revRes, audRes].find(
            (r): r is PromiseRejectedResult =>
              r.status === "rejected" && normalizeThrownError(r.reason).isAuthError
          ) ??
          (relRes.status === "rejected" && normalizeThrownError(relRes.reason).status === 401
            ? relRes
            : undefined);
        if (wave2AuthFailure) {
          const authMsg = normalizeThrownError(wave2AuthFailure.reason).message;
          const verified = await handleVerifiedAuthError(authMsg, reqSessionGen, {
            source: "background",
            callerLoadId: loadId,
          });
          if (
            verified &&
            loadId === workspaceLoadStartCountRef.current &&
            sessionGenerationRef.current === lastVerifiedSessionGenRef.current &&
            crossTabSessionSyncStateRef.current === "verified" &&
            principalRef.current
          ) {
            if (reverifyAttempt < 3) {
              restarted = true;
              if (!publishedRef.current) setCheckingAuth(true);
              return await loadWorkspaceRef.current(withSpinner, {
                ...options,
                reverifyAttempt: reverifyAttempt + 1,
              });
            } else {
              setBannerMessage({
                kind: "danger",
                title: "Unable to load Control Centre settings",
                text: authMsg,
                showSafeReload: true,
              });
              return "failed";
            }
          }
          return verified ? "aborted" : "failed";
        }

        if (relRes.status === "fulfilled" && Array.isArray(relRes.value.releases)) {
          setReleases(relRes.value.releases);
          setReleasesError(null);
        } else if (relRes.status === "rejected") {
          setReleasesError(
            normalizeThrownError(relRes.reason, "Failed loading GitHub Android release metadata.").message
          );
        }
        if (revRes.status === "fulfilled") {
          setRevisions(revRes.value.revisions || []);
        }
        if (audRes.status === "fulfilled") {
          setAuditEvents(audRes.value.events || []);
        }

        const settled = [ovRes, catRes, pubRes, revRes, audRes];
        const firstFailure = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
        let loadOutcome: WorkspaceLoadOutcome = "loaded";
        if (firstFailure) {
          const normalized = normalizeThrownError(firstFailure.reason, "Some Control Centre data could not be loaded.");
          setBannerMessage({
            kind: normalized.isQuotaError ? "warning" : "danger",
            title: usedStaleFallback
              ? "Showing cached configuration (live Firestore unavailable)"
              : "Partial Control Centre load failure",
            text: usedStaleFallback
              ? `${normalized.message} Non-Firestore tools remain available; publishing and rollback are disabled until Firestore recovers.`
              : normalized.message,
          });
          loadOutcome = "partial";
        } else if (
          preserveDraftConflict ||
          (pubValue &&
            !shouldReplaceDraft &&
            draftBaseRevisionRef.current !== null &&
            draftBaseRevisionRef.current !== pubValue.revision)
        ) {
          const pendingConflictsNow = unresolvedRebaseConflictsRef.current.length > 0;
          setBannerMessage({
            kind: "warning",
            title: "Live settings changed while you were editing",
            text: pendingConflictsNow
              ? `Another administrator (${pubValue?.publishedByEmail || "team member"}) published newer settings while you were editing. Finish resolving your current rebase conflicts or discard and reload before rebasing or publishing.`
              : `Another administrator (${pubValue?.publishedByEmail || "team member"}) published newer settings while you were editing. Your local edits were preserved — rebase onto the latest revision or discard and reload before publishing.`,
            showReload: true,
          });
          loadOutcome = "conflict";
        } else if (shouldReplaceDraft) {
          setValidationErrors([]);
          setValidationFocusTarget(null);
          setValidationResult(null);
          setBannerMessage(null);
        } else {
          setBannerMessage((prev) => (prev?.showSafeReload ? null : prev));
        }
        if (shouldReplaceDraft) {
          setPendingLeaveTarget(null);
          setPendingSectionAfterPublish(null);
        }
        setAuthError(null);
        return loadOutcome;
      } catch (err) {
        if (
          seq !== workspaceReqSeqRef.current ||
          sessionGenerationRef.current !== reqSessionGen ||
          signal.aborted
        ) {
          return "aborted";
        }
        if (err instanceof Error && err.name === "AbortError") return "aborted";
        if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return "aborted";
        const normalized = normalizeThrownError(err, "Failed loading Control Centre data.");
        if (normalized.isAuthError) {
          if (getCrossTabSessionEpoch() !== epochAtStart) {
            if (principalRef.current) {
              triggerCrossTabReverify(normalized.message, undefined, {
                withSpinner,
                options,
              });
              return "aborted";
            } else if (reverifyAttempt < 3) {
              restarted = true;
              return await loadWorkspaceRef.current(withSpinner, {
                ...options,
                reverifyAttempt: reverifyAttempt + 1,
              });
            } else {
              clearSessionAndWorkspace(
                "Your administrator session changed repeatedly in another tab. Please sign in again."
              );
              return "failed";
            }
          } else if (options?.silentAuthProbe && !principalRef.current) {
            // Only the initial unauthenticated mount probe clears directly without re-probing /api/admin/me;
            // post-login verification and mid-session reloads verify the live session first.
            clearSessionAndWorkspace(null);
            return "failed";
          } else {
            const verified = await handleVerifiedAuthError(normalized.message, reqSessionGen, {
              source: withSpinner ? "user" : "background",
              callerLoadId: loadId,
            });
            if (
              verified &&
              loadId === workspaceLoadStartCountRef.current &&
              sessionGenerationRef.current === lastVerifiedSessionGenRef.current &&
              crossTabSessionSyncStateRef.current === "verified" &&
              principalRef.current
            ) {
              if (reverifyAttempt < 3) {
                restarted = true;
                if (!publishedRef.current) setCheckingAuth(true);
                return await loadWorkspaceRef.current(withSpinner, {
                  ...options,
                  reverifyAttempt: reverifyAttempt + 1,
                });
              } else {
                setBannerMessage({
                  kind: "danger",
                  title: "Unable to load Control Centre settings",
                  text: normalized.message,
                  showSafeReload: true,
                });
                return "failed";
              }
            }
            return verified ? "aborted" : "failed";
          }
        } else {
          setBannerMessage({
            kind: normalized.isQuotaError ? "warning" : "danger",
            title: "Unable to load Control Centre settings",
            text: normalized.message,
          });
          return "failed";
        }
      } finally {
        cleanup();
        if (workspaceLoadInFlightRef.current?.seq === seq) {
          workspaceLoadInFlightRef.current = null;
        }
        if (
          !restarted &&
          seq === workspaceReqSeqRef.current &&
          sessionGenerationRef.current === reqSessionGen
        ) {
          if (workspaceAbortRef.current === controller) {
            workspaceAbortRef.current = null;
          }
          setReleasesLoading(false);
          setCheckingAuth(false);
          setLoadingWorkspace(false);
        }
      }
    },
    [clearSessionAndWorkspace, handleVerifiedAuthError, getSessionAbortSignal, ensureSessionVerified, verifiedAdminFetch, triggerCrossTabReverify]
  );

  useEffect(() => {
    loadWorkspaceRef.current = loadWorkspace;
  }, [loadWorkspace]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadWorkspace(false, { silentAuthProbe: true });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      workspaceAbortRef.current?.abort();
    };
  }, [loadWorkspace]);

  // Fetch Live Analytics on Overview, Analytics, and Version Policy; poll every 300s on Overview & Analytics
  useEffect(() => {
    if (!principalUid || !workspaceReady) return;
    if (activeSection !== "overview" && activeSection !== "analytics" && activeSection !== "version") return;
    const initialTimer = window.setTimeout(() => {
      void loadAnalytics(analyticsRange, false);
    }, 0);

    if (activeSection !== "analytics" && activeSection !== "overview") {
      return () => {
        window.clearTimeout(initialTimer);
        analyticsAbortRef.current?.abort();
      };
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadAnalytics(analyticsRange, true);
      }
    }, ANALYTICS_POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastAnalyticsFetchAtRef.current >= ANALYTICS_POLL_INTERVAL_MS
      ) {
        void loadAnalytics(analyticsRange, true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      analyticsAbortRef.current?.abort();
    };
  }, [principalUid, workspaceReady, activeSection, analyticsRange, loadAnalytics]);

  // Fetch daily installation history on Overview & Analytics (aligned to same 660s poll interval)
  useEffect(() => {
    if (!principalUid || !workspaceReady) return;
    if (activeSection !== "overview" && activeSection !== "analytics") return;
    const initialTimer = window.setTimeout(() => {
      void loadAnalyticsInstalls(installsRange, false);
    }, 0);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadAnalyticsInstalls(installsRange, true);
      }
    }, ANALYTICS_POLL_INTERVAL_MS);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      installsAbortRef.current?.abort();
    };
  }, [principalUid, workspaceReady, activeSection, installsRange, loadAnalyticsInstalls]);

  // Fetch & poll Backend Traffic ONLY while viewing the Traffic tab & document is visible (15s interval)
  useEffect(() => {
    if (!principalUid || !workspaceReady || activeSection !== "traffic") return;
    const initialTimer = window.setTimeout(() => {
      void loadTraffic(trafficRange, trafficEnv, { silent: false, force: true });
    }, 0);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible" && !trafficInFlightRef.current) {
        void loadTraffic(trafficRange, trafficEnv, { silent: true });
      }
    }, TRAFFIC_POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        !trafficInFlightRef.current &&
        lastTrafficFetchAtRef.current > 0 &&
        Date.now() - lastTrafficFetchAtRef.current >= TRAFFIC_POLL_INTERVAL_MS
      ) {
        void loadTraffic(trafficRange, trafficEnv, { silent: true });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      trafficAbortRef.current?.abort();
      trafficInFlightRef.current = false;
    };
  }, [principalUid, workspaceReady, activeSection, trafficRange, trafficEnv, loadTraffic]);

  // Fetch & poll System Status on Overview (24h summary) and System Status page (selected range), 300s interval
  useEffect(() => {
    if (!principalUid || !workspaceReady) return;
    if (activeSection !== "overview" && activeSection !== "status") return;
    const effectiveRange: StatusRange = activeSection === "status" ? statusRange : "24h";
    const initialTimer = window.setTimeout(() => {
      void loadSystemStatus(effectiveRange, false, true);
    }, 0);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible" && !isPollBackedOff("status")) {
        void loadSystemStatus(effectiveRange, true, true);
      }
    }, STATUS_POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        !isPollBackedOff("status") &&
        Date.now() - lastStatusFetchAtRef.current >= STATUS_POLL_INTERVAL_MS
      ) {
        void loadSystemStatus(effectiveRange, true, true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      statusAbortRef.current?.abort();
    };
  }, [principalUid, workspaceReady, activeSection, statusRange, loadSystemStatus, isPollBackedOff]);

  // Fetch & poll EI 3.0 & Model Gateway telemetry on Overview and Intelligence tabs
  useEffect(() => {
    if (!principalUid || !workspaceReady || (activeSection !== "intelligence" && activeSection !== "overview")) return;
    const isFresh =
      lastEiFetchAtRef.current > 0 &&
      Date.now() - lastEiFetchAtRef.current < 60_000;
    const initialTimer = !isFresh
      ? window.setTimeout(() => {
          void loadEiOverview(false);
        }, 0)
      : null;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadEiOverview(true);
      }
    }, ANALYTICS_POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastEiFetchAtRef.current >= ANALYTICS_POLL_INTERVAL_MS
      ) {
        void loadEiOverview(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (initialTimer !== null) window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      eiAbortRef.current?.abort();
    };
  }, [principalUid, workspaceReady, activeSection, loadEiOverview]);

  useEffect(() => {
    if (!principalUid || !workspaceReady || activeSection !== "notifications") return;
    const timer = window.setTimeout(() => {
      void loadNotifications(notifRange, false);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      notifAbortRef.current?.abort();
    };
  }, [principalUid, workspaceReady, activeSection, notifRange, loadNotifications]);

  // Fetch & poll Watch & Retention metrics aligned to Analytics' 660s cadence
  useEffect(() => {
    if (!principalUid || !workspaceReady || activeSection !== "watch-retention") return;
    const initialTimer = window.setTimeout(() => {
      void loadWatchRetention(watchRetentionRange, false);
    }, 0);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadWatchRetention(watchRetentionRange, true);
      }
    }, ANALYTICS_POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastWatchRetentionFetchAtRef.current >= ANALYTICS_POLL_INTERVAL_MS
      ) {
        void loadWatchRetention(watchRetentionRange, true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      watchRetentionAbortRef.current?.abort();
    };
  }, [principalUid, workspaceReady, activeSection, watchRetentionRange, loadWatchRetention]);

  // Close mobile drawer on Escape and lock body scroll while open
  useEffect(() => {
    if (!mobileNavOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileNavOpen]);

  // Warn on browser refresh/tab close when there are unpublished local changes
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Intercept browser Back navigation when there are unpublished local changes
  useEffect(() => {
    const alreadyGuarded = Boolean(window.history.state?.laterboxUnsavedGuard);
    if (dirty && !backGuardActiveRef.current) {
      if (!alreadyGuarded) {
        window.history.pushState({ laterboxUnsavedGuard: true }, "");
      }
      backGuardActiveRef.current = true;
    } else if (!dirty) {
      backGuardActiveRef.current = false;
    }
  }, [dirty]);

  useEffect(() => {
    const onPopState = () => {
      const pendingBypass = pendingBackBypassRef.current;
      if (pendingBypass) {
        pendingBackBypassRef.current = null;
        if (Date.now() <= pendingBypass.expiresAt) {
          backGuardActiveRef.current = false;
          return;
        }
      }
      if (!dirty) {
        backGuardActiveRef.current = false;
        return;
      }
      window.history.pushState({ laterboxUnsavedGuard: true }, "");
      backGuardActiveRef.current = true;
      setMobileNavOpen(false);
      setPendingLeaveTarget({ type: "back" });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [dirty]);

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
    pendingBackBypassRef.current = null;
    draftVersionRef.current += 1;
    if (draftBaseRevisionRef.current === null && publishedRef.current) {
      setDraftBaseRevision(publishedRef.current.revision);
      draftBaseRevisionRef.current = publishedRef.current.revision;
      draftBaseConfigRef.current = structuredClone(publishedRef.current.config);
    }
    setDraftConfig((prev) => {
      if (!prev) return prev;
      return mutator(structuredClone(prev));
    });
    setValidationResult(null);
    setValidationErrors([]);
    setValidationFocusTarget(null);
  }

  function requestSectionChange(nextSection: AdminSectionId) {
    pendingBackBypassRef.current = null;
    setMobileNavOpen(false);
    if (nextSection === activeSection) return;
    if (dirty) {
      setPendingLeaveTarget({ type: "section", section: nextSection });
      return;
    }
    setValidationFocusTarget(null);
    setActiveSection(nextSection);
  }

  function handleRebaseDraftOntoLive() {
    if (unresolvedRebaseConflictsRef.current.length > 0) {
      setBannerMessage({
        kind: "warning",
        title: "Resolve current rebase conflicts first",
        text: "Finish resolving the pending rebase conflicts below (or click Discard Local Edits & Reload Latest) before rebasing onto a newer revision.",
      });
      return;
    }
    const livePub = publishedRef.current;
    const currentDraft = draftConfigRef.current;
    if (!livePub || !currentDraft) return;
    const baseConfig = draftBaseConfigRef.current ?? livePub.config;
    const { rebased, conflicts } = rebaseConfigDraft(
      baseConfig,
      currentDraft,
      livePub.config
    );
    pendingBackBypassRef.current = null;
    draftVersionRef.current += 1;
    setDraftConfig(rebased);
    draftConfigRef.current = rebased;
    setDraftBaseRevision(livePub.revision);
    draftBaseRevisionRef.current = livePub.revision;
    draftBaseConfigRef.current = structuredClone(livePub.config);
    const liveSnap = conflicts.length > 0 ? structuredClone(livePub.config) : null;
    const baseSnap = conflicts.length > 0 ? structuredClone(baseConfig) : null;
    rebaseLiveSnapshotRef.current = liveSnap;
    rebaseBaseSnapshotRef.current = baseSnap;
    unresolvedRebaseConflictsRef.current = conflicts;
    setRebaseLiveSnapshot(liveSnap);
    setUnresolvedRebaseConflicts(conflicts);
    setValidationErrors([]);
    setValidationFocusTarget(null);
    setValidationResult(null);
    if (conflicts.length > 0) {
      setBannerMessage({
        kind: "warning",
        title: "Rebase conflicts must be resolved before publishing",
        text: "Publishing is paused until you choose Keep Mine or Use Live for each conflict below, or discard your local draft and reload the latest live settings.",
      });
    } else {
      setBannerMessage({
        kind: "info",
        title: "Draft rebased onto latest live settings",
        text: "Unrelated live changes were preserved alongside your local edits. Review and publish when ready.",
      });
    }
  }

  function handleResolveRebaseConflict(path: string, choice: "mine" | "live") {
    const currentDraft = draftConfigRef.current;
    const liveSnapshot =
      rebaseLiveSnapshotRef.current ?? rebaseLiveSnapshot ?? publishedRef.current?.config ?? null;
    const baseSnapshot = rebaseBaseSnapshotRef.current ?? undefined;
    if (choice === "live" && currentDraft && liveSnapshot) {
      const updated = applyRebaseChoiceAtPath(currentDraft, liveSnapshot, path, baseSnapshot);
      pendingBackBypassRef.current = null;
      draftVersionRef.current += 1;
      setDraftConfig(updated);
      draftConfigRef.current = updated;
      setValidationErrors([]);
      setValidationFocusTarget(null);
      setValidationResult(null);
    }
    const nextConflicts = unresolvedRebaseConflictsRef.current.filter((entry) => {
      if (entry === path) return false;
      if (choice === "live") {
        if (entry.startsWith(`${path}.`) || entry.startsWith(`${path}[`)) {
          return false;
        }
      }
      return true;
    });
    unresolvedRebaseConflictsRef.current = nextConflicts;
    setUnresolvedRebaseConflicts(nextConflicts);
    if (nextConflicts.length === 0) {
      rebaseLiveSnapshotRef.current = null;
      rebaseBaseSnapshotRef.current = null;
      setRebaseLiveSnapshot(null);
      const stillBehindLive =
        publishedRef.current !== null &&
        draftBaseRevisionRef.current !== null &&
        draftBaseRevisionRef.current !== publishedRef.current.revision;
      setBannerMessage({
        kind: stillBehindLive ? "warning" : "info",
        title: stillBehindLive
          ? "Current conflicts resolved — newer live revision available"
          : "All rebase conflicts resolved",
        text: stillBehindLive
          ? "Another administrator published newer settings while you were resolving conflicts. Rebase onto the latest revision or discard and reload before publishing."
          : "Review your merged settings and publish when ready.",
        showReload: stillBehindLive,
      });
    }
  }

  function handleDiscardLocalChanges() {
    pendingBackBypassRef.current = null;
    draftVersionRef.current += 1;
    if (published) {
      const nextDraft = structuredClone(published.config);
      setDraftConfig(nextDraft);
      draftConfigRef.current = nextDraft;
      setDraftBaseRevision(published.revision);
      draftBaseRevisionRef.current = published.revision;
      draftBaseConfigRef.current = structuredClone(published.config);
    }
    rebaseLiveSnapshotRef.current = null;
    rebaseBaseSnapshotRef.current = null;
    unresolvedRebaseConflictsRef.current = [];
    setRebaseLiveSnapshot(null);
    setUnresolvedRebaseConflicts([]);
    setValidationErrors([]);
    setValidationFocusTarget(null);
    setValidationResult(null);
    setBannerMessage((prev) => (prev?.showReload ? null : prev));
    const target = pendingLeaveTarget;
    setPendingLeaveTarget(null);
    setPendingSectionAfterPublish(null);
    if (target?.type === "section") {
      setActiveSection(target.section);
    } else if (target?.type === "back") {
      const navApi = (
        window as Window & {
          navigation?: { currentEntry?: { index?: number } };
        }
      ).navigation;
      const navigationCurrentIndex =
        typeof navApi?.currentEntry?.index === "number"
          ? navApi.currentEntry.index
          : null;
      const isGuarded = Boolean(window.history.state?.laterboxUnsavedGuard);
      const delta = resolveDiscardBackDelta({
        isGuarded,
        historyLength: window.history.length,
        navigationCurrentIndex,
      });
      backGuardActiveRef.current = false;
      if (delta === 0) {
        pendingBackBypassRef.current = null;
        if (isGuarded) {
          const nextState = { ...(window.history.state ?? {}) };
          delete nextState.laterboxUnsavedGuard;
          window.history.replaceState(nextState, "");
        }
        return;
      }
      pendingBackBypassRef.current = { expiresAt: Date.now() + 2000 };
      window.history.go(delta);
    }
  }

  useEffect(() => {
    if (!principal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.altKey || e.shiftKey) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        // Never open behind an active publish/unsaved-changes/mobile overlay
        if (publishModalOpen || pendingLeaveTarget !== null || mobileNavOpen) {
          return;
        }
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen, pendingLeaveTarget, principal, publishModalOpen]);

  const handleCloseCommandPalette = useCallback(() => {
    setCommandPaletteOpen(false);
  }, []);

  const commandPaletteItems = useMemo<CommandPaletteNavItem[]>(
    () =>
      NAV_GROUPS.flatMap((g) =>
        g.items.map((item) => ({
          id: item.id,
          group: g.group,
          label: item.label,
          description: item.description,
          icon: item.icon,
          active: activeSection === item.id,
          dirty: dirtySections.has(item.id),
          hasError: describedValidationIssues.some((i) => i.section === item.id),
        }))
      ),
    [activeSection, describedValidationIssues, dirtySections]
  );

  const commandPaletteActions: CommandPaletteActionItem[] = commandPaletteOpen
    ? [
        ...(dirty &&
        draftConfig &&
        !usingStaleWorkspace &&
        unresolvedRebaseConflicts.length === 0 &&
        validationErrors.length === 0 &&
        !publishing &&
        !validating &&
        !loadingWorkspace
          ? [
              {
                id: "publish-changes",
                label: `Review & Publish (${dirtySections.size})`,
                description: "Inspect draft diff and publish live changes to Laterbox.",
                tone: "accent" as const,
                onRun: () => void handleOpenPublishModal(),
              },
            ]
          : []),
        ...(dirty && !publishing && !validating
          ? [
              {
                id: "discard-draft",
                label: "Discard Local Draft",
                description: "Revert all unpublished changes back to the live revision.",
                tone: "danger" as const,
                onRun: () => handleDiscardLocalChanges(),
              },
            ]
          : []),
        ...(!dirty
          ? [
              {
                id: "refresh-workspace",
                label: "Reload Live Workspace",
                description: "Fetch the latest published revision, analytics, and status.",
                tone: "neutral" as const,
                onRun: () => void loadWorkspace(true),
              },
            ]
          : []),
      ]
    : [];

  const previousSectionRef = useRef<AdminSectionId>(activeSection);
  const skipNextSectionScrollResetRef = useRef(false);

  useEffect(() => {
    if (previousSectionRef.current === activeSection) {
      return;
    }
    previousSectionRef.current = activeSection;
    if (skipNextSectionScrollResetRef.current) {
      skipNextSectionScrollResetRef.current = false;
      return;
    }
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    if (document.documentElement) {
      document.documentElement.scrollTop = 0;
    }
  }, [activeSection]);

  const jumpFocusTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (jumpFocusTimerRef.current !== null) window.clearTimeout(jumpFocusTimerRef.current);
  }, []);

  function handleJumpToIssue(issue: DescribedValidationIssue) {
    validationFocusSeqRef.current += 1;
    setValidationFocusTarget({
      field: issue.field,
      seq: validationFocusSeqRef.current,
    });
    if (issue.section !== activeSection) {
      skipNextSectionScrollResetRef.current = true;
    }
    setActiveSection(issue.section);
    setMobileNavOpen(false);
    if (jumpFocusTimerRef.current !== null) window.clearTimeout(jumpFocusTimerRef.current);
    jumpFocusTimerRef.current = window.setTimeout(() => {
      jumpFocusTimerRef.current = null;
      const el =
        document.getElementById(`field-${issue.field}`) ||
        document.getElementById(`field-${issue.field.replace(/\.[^.]+$/, "")}`);
      if (el) {
        const focusTarget = el.matches(
          "input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), a[href], [contenteditable='true']"
        )
          ? el
          : (el.querySelector<HTMLElement>(
              '[aria-pressed="true"]:not(:disabled), [aria-checked="true"]:not(:disabled), [aria-selected="true"]:not(:disabled), button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)'
            ) ?? el);
        focusTarget.scrollIntoView({ behavior: "smooth", block: "center" });
        if ("focus" in focusTarget && typeof focusTarget.focus === "function") {
          focusTarget.focus();
        }
      }
    }, 80);
  }

  const backendSupportsFestive = useMemo(
    () => isFestiveBackendSupported(catalog, published?.config ?? null),
    [catalog, published?.config]
  );

  async function handleValidateDraft(silentSuccess = false): Promise<DraftValidationResult | null> {
    if (!draftConfig) return null;
    if (!(await ensureSessionVerified())) return null;
    const valSeq = ++validationReqSeqRef.current;
    const startSessionGeneration = sessionGenerationRef.current;
    const sessionSignal = getSessionAbortSignal();
    const startDraftVersion = draftVersionRef.current;
    const startWorkspaceSeq = workspaceReqSeqRef.current;
    setValidating(true);
    if (!silentSuccess) setBannerMessage(null);
    try {
      const safeConfig = buildPublishSafeConfigPayload(draftConfig, backendSupportsFestive);
      const result = await verifiedAdminFetch<DraftValidationResult>("draft/validate", {
        method: "POST",
        body: JSON.stringify({ config: safeConfig }),
        signal: sessionSignal,
      });
      if (
        sessionGenerationRef.current !== startSessionGeneration ||
        sessionSignal.aborted ||
        draftVersionRef.current !== startDraftVersion ||
        workspaceReqSeqRef.current !== startWorkspaceSeq
      ) {
        return null;
      }
      if (
        !isPlainJsonRecord(result) ||
        typeof result.valid !== "boolean" ||
        !Array.isArray(result.errors)
      ) {
        setBannerMessage({
          kind: "danger",
          title: "Validation check failed",
          text: "Unexpected validation response format from Control Centre API.",
        });
        return null;
      }
      setValidationResult(result);
      setValidationFocusTarget(null);
      if (!result.valid) {
        setValidationErrors(result.errors);
        setBannerMessage({
          kind: "danger",
          title: "Some settings need attention before publishing",
          text: `Please fix the ${result.errors.length} highlighted ${
            result.errors.length === 1 ? "item" : "items"
          } below. Your edits have been kept.`,
        });
      } else {
        setValidationErrors([]);
      }
      return result;
    } catch (err) {
      if (sessionSignal.aborted || (err instanceof Error && err.name === "AbortError")) {
        return null;
      }
      if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") {
        return null;
      }
      const normalized = normalizeThrownError(err, "Could not validate changes before publishing.");
      const outcome = shouldApplyValidationCatchOutcome({
        startSessionGeneration,
        currentSessionGeneration: sessionGenerationRef.current,
        startWorkspaceSeq,
        currentWorkspaceSeq: workspaceReqSeqRef.current,
        startDraftVersion,
        currentDraftVersion: draftVersionRef.current,
        isAuthError: normalized.isAuthError,
      });
      if (outcome === "ignore") {
        return null;
      }
      if (outcome === "auth_clear") {
        void handleVerifiedAuthError(normalized.message, startSessionGeneration, {
          source: "user",
        });
        return null;
      }
      setBannerMessage({
        kind: "danger",
        title: "Validation check failed",
        text: normalized.message,
      });
      return null;
    } finally {
      if (
        valSeq === validationReqSeqRef.current &&
        sessionGenerationRef.current === startSessionGeneration
      ) {
        setValidating(false);
      }
    }
  }

  async function handleOpenPublishModal() {
    if (openPublishInFlightRef.current) return;
    if (
      !draftConfig ||
      !dirty ||
      usingStaleWorkspace ||
      validating ||
      unresolvedRebaseConflictsRef.current.length > 0
    ) {
      setPendingSectionAfterPublish(null);
      return;
    }
    if (!(await ensureSessionVerified())) {
      setPendingSectionAfterPublish(null);
      return;
    }
    const reqSessionGen = sessionGenerationRef.current;
    const sessionSignal = getSessionAbortSignal();
    const startDraftVersion = draftVersionRef.current;
    const startWorkspaceSeq = workspaceReqSeqRef.current;
    openPublishInFlightRef.current = true;
    let opened = false;
    try {
      const [val, latestPub, latestOv] = await Promise.all([
        handleValidateDraft(true),
        verifiedAdminFetch<PublishedConfigRecord>("published", { signal: sessionSignal }).catch(() => null),
        verifiedAdminFetch<AdminOverview>("overview", { signal: sessionSignal }).catch(() => null),
      ]);
      if (
        sessionGenerationRef.current !== reqSessionGen ||
        sessionSignal.aborted ||
        draftVersionRef.current !== startDraftVersion ||
        workspaceReqSeqRef.current !== startWorkspaceSeq
      ) {
        return;
      }
      if (latestOv) setOverview(latestOv);
      if (latestPub) {
        const expectedBaseRev = resolvePublishExpectedBaseRevision({
          draftBaseRevision: draftBaseRevisionRef.current,
          publishedRevision: published?.revision ?? latestPub.revision,
        });
        if (latestPub.revision !== expectedBaseRev) {
          if (draftBaseRevisionRef.current === null && published) {
            setDraftBaseRevision(published.revision);
            draftBaseRevisionRef.current = published.revision;
            draftBaseConfigRef.current = structuredClone(published.config);
          }
          setPublished(latestPub);
          publishedRef.current = latestPub;
          setBannerMessage({
            kind: "warning",
            title: "Live settings changed while you were editing",
            text: `Another administrator (${latestPub.publishedByEmail || "team member"}) published newer settings while you were editing. Your local edits are still safe — rebase onto the latest revision or discard and reload before publishing.`,
            showReload: true,
          });
          return;
        }
        setPublished(latestPub);
        publishedRef.current = latestPub;
      }
      if (val && val.valid) {
        opened = true;
        setPublishModalOpen(true);
      }
    } finally {
      if (sessionGenerationRef.current === reqSessionGen) {
        openPublishInFlightRef.current = false;
        if (!opened) {
          setPendingSectionAfterPublish(null);
        }
      }
    }
  }

  async function handleConfirmPublish(summary: string) {
    if (!published || !draftConfig || publishing || unresolvedRebaseConflictsRef.current.length > 0) return;
    if (!(await ensureSessionVerified())) {
      throw new AdminApiError({
        status: 0,
        code: "session_verification_required",
        message:
          "Another tab changed your session. Actions are paused until session verification succeeds.",
        validationErrors: [],
        isConflict: false,
        isAuthError: false,
      });
    }
    const reqSessionGen = sessionGenerationRef.current;
    const sessionSignal = getSessionAbortSignal();
    const expectedBaseRevision = resolvePublishExpectedBaseRevision({
      draftBaseRevision: draftBaseRevisionRef.current,
      publishedRevision: published.revision,
    });
    const startDraftVersion = draftVersionRef.current;
    const startWorkspaceSeq = workspaceReqSeqRef.current;
    setPublishing(true);
    try {
      const latestPubBeforePublish = await verifiedAdminFetch<PublishedConfigRecord>("published", {
        signal: sessionSignal,
      }).catch((preErr) => {
        if (preErr instanceof AdminApiError && preErr.normalized.code === "session_verification_required") {
          throw preErr;
        }
        return null;
      });
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      const effectiveLatestPub = latestPubBeforePublish ?? published;
      if (effectiveLatestPub.revision !== expectedBaseRevision) {
        if (draftBaseRevisionRef.current === null) {
          setDraftBaseRevision(published.revision);
          draftBaseRevisionRef.current = published.revision;
          draftBaseConfigRef.current = structuredClone(published.config);
        }
        setPublished(effectiveLatestPub);
        publishedRef.current = effectiveLatestPub;
        const latestOv = await verifiedAdminFetch<AdminOverview>("overview", {
          signal: sessionSignal,
        }).catch(() => null);
        if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
        if (latestOv) setOverview(latestOv);
        throw new AdminApiError({
          status: 409,
          code: "revision_conflict",
          message:
            "Another administrator published newer live settings while you were reviewing. Your local edits are preserved — rebase onto the latest revision or discard and reload before publishing.",
          validationErrors: [],
          isConflict: true,
          isAuthError: false,
        });
      }

      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      const safeConfig = buildPublishSafeConfigPayload(draftConfig, backendSupportsFestive);
      const nextPub = await verifiedAdminFetch<PublishedConfigRecord>("publish", {
        method: "POST",
        signal: sessionSignal,
        body: JSON.stringify({
          expectedBaseRevision,
          summary,
          confirm: true,
          config: safeConfig,
        }),
      });
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      setPublishModalOpen(false);
      const nextTarget = pendingSectionAfterPublish;
      setPendingSectionAfterPublish(null);
      setPendingLeaveTarget(null);

      const nextDraft = structuredClone(nextPub.config);
      draftVersionRef.current += 1;
      setPublished(nextPub);
      publishedRef.current = nextPub;
      setDraftConfig(nextDraft);
      draftConfigRef.current = nextDraft;
      setDraftBaseRevision(nextPub.revision);
      draftBaseRevisionRef.current = nextPub.revision;
      draftBaseConfigRef.current = structuredClone(nextPub.config);
      rebaseLiveSnapshotRef.current = null;
      rebaseBaseSnapshotRef.current = null;
      unresolvedRebaseConflictsRef.current = [];
      setRebaseLiveSnapshot(null);
      setUnresolvedRebaseConflicts([]);
      const [ov, revRes, audRes] = await Promise.all([
        verifiedAdminFetch<AdminOverview>("overview", { signal: sessionSignal }).catch(() => null),
        verifiedAdminFetch<{ revisions: RevisionRecord[] }>("revisions?limit=30", { signal: sessionSignal }).catch(() => null),
        verifiedAdminFetch<{ events: AuditEventRecord[] }>("audit?limit=50", { signal: sessionSignal }).catch(() => null),
      ]);
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      if (ov) setOverview(ov);
      if (revRes) setRevisions(revRes.revisions || []);
      if (audRes) setAuditEvents(audRes.events || []);
      // Invalidate background panel freshness timestamps and refresh only the active panel non-blocking
      lastAnalyticsFetchAtRef.current = 0;
      lastStatusFetchAtRef.current = 0;
      lastEiFetchAtRef.current = 0;
      lastWatchRetentionFetchAtRef.current = 0;
      if (activeSection === "analytics" || activeSection === "overview") {
        void loadAnalytics(analyticsRange, true, true);
      }
      if (activeSection === "intelligence" || activeSection === "overview") {
        void loadEiOverview(true, true);
      }
      if (activeSection === "notifications") {
        void loadNotifications(notifRange, true, true);
      }
      if (activeSection === "watch-retention") {
        void loadWatchRetention(watchRetentionRange, true, true);
      }
      if (activeSection === "status" || activeSection === "overview") {
        void loadSystemStatus(activeSection === "status" ? statusRange : "24h", true, false, true);
      }
      if (nextTarget) {
        setActiveSection(nextTarget);
      }

      setBannerMessage({
        kind: "success",
        title: "Changes published",
        text: "Your updates are now live in Laterbox.",
      });
    } catch (err) {
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      if (err instanceof Error && err.name === "AbortError") return;
      const normalized = normalizeThrownError(err, "Could not publish your changes.");
      if (normalized.isAuthError) {
        void handleVerifiedAuthError(normalized.message, reqSessionGen, {
          source: "user",
        });
        return;
      }
      if (normalized.isConflict) {
        const [latestPub, latestOv, revRes, audRes] = await Promise.all([
          verifiedAdminFetch<PublishedConfigRecord>("published", { signal: sessionSignal }).catch(() => null),
          verifiedAdminFetch<AdminOverview>("overview", { signal: sessionSignal }).catch(() => null),
          verifiedAdminFetch<{ revisions: RevisionRecord[] }>("revisions?limit=30", { signal: sessionSignal }).catch(() => null),
          verifiedAdminFetch<{ events: AuditEventRecord[] }>("audit?limit=50", { signal: sessionSignal }).catch(() => null),
        ]);
        if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
        if (draftBaseRevisionRef.current === null) {
          setDraftBaseRevision(expectedBaseRevision);
          draftBaseRevisionRef.current = expectedBaseRevision;
          draftBaseConfigRef.current = structuredClone(published.config);
        }
        if (latestPub) {
          setPublished(latestPub);
          publishedRef.current = latestPub;
        }
        if (latestOv) setOverview(latestOv);
        if (revRes) setRevisions(revRes.revisions || []);
        if (audRes) setAuditEvents(audRes.events || []);
        lastAnalyticsFetchAtRef.current = 0;
        lastStatusFetchAtRef.current = 0;
        lastEiFetchAtRef.current = 0;
        lastWatchRetentionFetchAtRef.current = 0;
        if (activeSection === "analytics" || activeSection === "overview") {
          void loadAnalytics(analyticsRange, true, true);
        }
        if (activeSection === "intelligence" || activeSection === "overview") {
          void loadEiOverview(true, true);
        }
        if (activeSection === "notifications") {
          void loadNotifications(notifRange, true, true);
        }
        if (activeSection === "watch-retention") {
          void loadWatchRetention(watchRetentionRange, true, true);
        }
        if (activeSection === "status" || activeSection === "overview") {
          void loadSystemStatus(activeSection === "status" ? statusRange : "24h", true, false, true);
        }
        if (draftConfig) {
          const safeConfig = buildPublishSafeConfigPayload(draftConfig, backendSupportsFestive);
          const reval = await verifiedAdminFetch<DraftValidationResult>("draft/validate", {
            method: "POST",
            signal: sessionSignal,
            body: JSON.stringify({ config: safeConfig }),
          }).catch(() => null);
          if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
          if (
            reval &&
            draftVersionRef.current === startDraftVersion &&
            workspaceReqSeqRef.current === startWorkspaceSeq &&
            isPlainJsonRecord(reval) &&
            typeof reval.valid === "boolean" &&
            Array.isArray(reval.errors)
          ) {
            setValidationResult(reval);
            setValidationFocusTarget(null);
            setValidationErrors(reval.valid ? [] : reval.errors);
          }
        }
        setBannerMessage({
          kind: "warning",
          title: "Live settings changed while you were editing",
          text: "Your local edits are still safe. Rebase onto the latest live settings to preserve unrelated updates, or discard and reload before publishing.",
          showReload: true,
        });
      }
      throw err;
    } finally {
      if (sessionGenerationRef.current === reqSessionGen) {
        setPublishing(false);
      }
    }
  }

  async function handleRollback(targetRevision: number) {
    if (!published || usingStaleWorkspace) return;
    if (!(await ensureSessionVerified())) return;
    const confirmed = window.confirm(
      "Restore these previously published settings so they become live in Laterbox?"
    );
    if (!confirmed) return;

    const reqSessionGen = sessionGenerationRef.current;
    const sessionSignal = getSessionAbortSignal();
    setRollingBackRev(targetRevision);
    setBannerMessage(null);
    try {
      const rolledBackPub = await verifiedAdminFetch<PublishedConfigRecord>("rollback", {
        method: "POST",
        signal: sessionSignal,
        body: JSON.stringify({
          targetRevision,
          expectedCurrentRevision: published.revision,
          summary: "Restored earlier published settings",
        }),
      });
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      const reloadOutcome = await loadWorkspace(false);
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      if (reloadOutcome !== "aborted" && reloadOutcome !== "failed") {
        lastAnalyticsFetchAtRef.current = 0;
        lastStatusFetchAtRef.current = 0;
        lastEiFetchAtRef.current = 0;
        lastWatchRetentionFetchAtRef.current = 0;
        if (activeSection === "analytics" || activeSection === "overview") {
          void loadAnalytics(analyticsRange, true, true);
        }
        if (activeSection === "intelligence" || activeSection === "overview") {
          void loadEiOverview(true, true);
        }
        if (activeSection === "notifications") {
          void loadNotifications(notifRange, true, true);
        }
        if (activeSection === "watch-retention") {
          void loadWatchRetention(watchRetentionRange, true, true);
        }
        if (activeSection === "status" || activeSection === "overview") {
          void loadSystemStatus(activeSection === "status" ? statusRange : "24h", true, false, true);
        }
      }
      if (reloadOutcome === "loaded") {
        const currentLive = publishedRef.current;
        if (
          typeof rolledBackPub?.revision === "number" &&
          currentLive &&
          currentLive.revision !== rolledBackPub.revision
        ) {
          setBannerMessage({
            kind: "warning",
            title: "Live settings changed again after restore",
            text: `Revision ${rolledBackPub.revision} was restored, but another administrator (${currentLive.publishedByEmail || "team member"}) published revision ${currentLive.revision} right afterward. You are now viewing the latest live settings.`,
          });
        } else {
          setBannerMessage({
            kind: "success",
            title: "Previous settings restored",
            text: "The selected settings have been published back to live Laterbox.",
          });
        }
      }
    } catch (err) {
      if (sessionGenerationRef.current !== reqSessionGen || sessionSignal.aborted) return;
      if (err instanceof Error && err.name === "AbortError") return;
      if (err instanceof AdminApiError && err.normalized.code === "session_verification_required") return;
      const normalized = normalizeThrownError(err, "Could not restore those settings.");
      if (normalized.isAuthError) {
        void handleVerifiedAuthError(normalized.message, reqSessionGen, {
          source: "user",
        });
        return;
      }
      setBannerMessage({
        kind: "danger",
        title: "Restore failed",
        text: normalized.message,
        showReload: normalized.isConflict,
      });
    } finally {
      if (sessionGenerationRef.current === reqSessionGen) {
        setRollingBackRev(null);
      }
    }
  }

  async function handleSignOut(revokeTokens: boolean) {
    const reqSessionGen = sessionGenerationRef.current;
    setSigningOut(true);
    // Do NOT abort on shell unmount: performSignOutRequest enforces a bounded timeout
    // (including response body reading) while holding the cross-tab session-auth lock.
    const { promise } = performSignOutRequest(
      `/api/auth/session${revokeTokens ? "?revoke=1" : ""}`,
      { timeoutMs: SIGN_OUT_REQUEST_TIMEOUT_MS }
    );
    try {
      const { response: resp, body, bodyReadInterrupted, authFence } = await promise;
      if (sessionGenerationRef.current !== reqSessionGen) return;
      if (resp.status === 409 && body.code === "stale_auth_fence") {
        const currentVersion =
          typeof body.currentVersion === "number" &&
          Number.isSafeInteger(body.currentVersion) &&
          body.currentVersion > 0
            ? body.currentVersion
            : null;
        if (currentVersion !== null) {
          advanceAuthFenceFloor(currentVersion);
        }
        setBannerMessage({
          kind: "warning",
          title: "Session changed in another tab",
          text: "A newer sign-in or sign-out took effect in another tab. Refresh the page or retry sign-out if you still want to end the current session.",
          showSafeReload: true,
        });
        return;
      }
      if (resp.ok && bodyReadInterrupted) {
        await signOutFirebaseClient().catch(() => {});
        if (sessionGenerationRef.current !== reqSessionGen) return;
        clearSessionAndWorkspace(
          "Signed out of this browser, but the server confirmation was interrupted before completing."
        );
        return;
      }
      if (!resp.ok) {
        const normalized = normalizeAdminApiError(
          resp.status,
          body,
          bodyReadInterrupted
            ? "Sign-out response was interrupted. Please try again."
            : "Could not sign out cleanly. Your session may still be active."
        );
        setBannerMessage({
          kind: "danger",
          title: "Sign-out failed",
          text: normalized.message,
        });
        return;
      }
      await signOutFirebaseClient().catch(() => {});
      const sessionVersion =
        typeof body.sessionVersion === "number" &&
        Number.isSafeInteger(body.sessionVersion) &&
        body.sessionVersion > 0
          ? body.sessionVersion
          : authFence;
      if (sessionVersion > authFence) {
        notifyCrossTabSessionChanged("signed_out", sessionVersion);
      }
      if (sessionGenerationRef.current !== reqSessionGen) return;
      const message =
        revokeTokens && body.revoked === false
          ? (typeof body.warning === "string" && body.warning) ||
            "Signed out locally, but global session revocation did not complete on the backend."
          : null;
      clearSessionAndWorkspace(message);
    } catch (err) {
      if (sessionGenerationRef.current !== reqSessionGen) return;
      if (err instanceof SessionAuthCoordinationUnavailableError) {
        setBannerMessage({
          kind: "danger",
          title: "Sign-out failed",
          text: err.message,
        });
        return;
      }
      const normalized = normalizeThrownError(
        err,
        err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")
          ? "Sign-out timed out before completing. Please try again."
          : "Network error while signing out. Please try again."
      );
      setBannerMessage({
        kind: "danger",
        title: "Sign-out failed",
        text: normalized.message,
      });
    } finally {
      if (sessionGenerationRef.current === reqSessionGen) {
        setSigningOut(false);
      }
    }
  }

  const effectiveLatestAndroidRelease = useMemo<LatestAndroidReleaseInfo>(() => {
    const newest = releases[0];
    if (!newest) {
      return latestAndroidRelease;
    }
    return {
      tagName: newest.tagName,
      version: newest.version,
      versionCode: newest.versionCode,
      versionCodeVerified: true,
      publishedDateFormatted: newest.publishedAt
        ? formatDate(newest.publishedAt)
        : latestAndroidRelease.publishedDateFormatted,
      releaseUrl: newest.htmlUrl || latestAndroidRelease.releaseUrl,
    };
  }, [releases, latestAndroidRelease]);

  const compatibilityNotes = useMemo(() => {
    const notes: string[] = [];
    const latestCode = effectiveLatestAndroidRelease.versionCode;
    if (latestCode !== null && latestCode < REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE) {
      notes.push(
        `Latest published APK is ${effectiveLatestAndroidRelease.tagName} (vCode ${latestCode}). Remote Control Plane capabilities activate on Android vCode ${REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE}+.`
      );
    }
    const minMode =
      draftConfig?.versionPolicy.enforcementMode ||
      (draftConfig?.versionPolicy.enforcementEnabled ? "enforce" : "disabled");
    if (
      minMode === "enforce" &&
      draftConfig &&
      latestCode !== null &&
      draftConfig.versionPolicy.minimumSupportedVersionCode > latestCode
    ) {
      notes.push(
        `Minimum version enforcement (${draftConfig.versionPolicy.minimumSupportedVersionCode}) exceeds latest public APK (${latestCode}).`
      );
    }
    return notes;
  }, [draftConfig, effectiveLatestAndroidRelease]);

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
          sessionGenerationRef.current += 1;
          sessionAbortRef.current?.abort();
          sessionAbortRef.current = new AbortController();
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
    activeSection === "analytics" ||
    activeSection === "intelligence" ||
    activeSection === "notifications" ||
    activeSection === "features" ||
    activeSection === "festive" ||
    activeSection === "maintenance" ||
    activeSection === "ui" ||
    activeSection === "version";

  const renderSidebarContent = (options?: { onClose?: () => void }) => (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-5">
        {options?.onClose ? (
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5 pl-1 pr-0.5">
            <div className="min-w-0">
              <LaterboxBrandMark />
            </div>
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={options.onClose}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer transition-colors"
            >
              <HugeiconsIcon
                icon={Cancel01Icon}
                size={18}
                color="currentColor"
                strokeWidth={1.75}
              />
            </button>
          </div>
        ) : (
          <div className="px-2 pt-1">
            <LaterboxBrandMark />
          </div>
        )}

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
                  const sectionDirty = dirtySections.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => requestSectionChange(item.id)}
                      className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-[var(--accent-container)] text-[var(--accent-primary)] font-semibold"
                          : "text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <HugeiconsIcon
                          icon={item.icon}
                          size={20}
                          color="currentColor"
                          strokeWidth={1.5}
                          className="shrink-0"
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {sectionDirty && !sectionHasError && (
                          <span
                            title="Unpublished edits in this section"
                            aria-label="Unpublished edits"
                            className="h-2 w-2 rounded-full bg-[var(--status-warning)]"
                          />
                        )}
                        {sectionHasError && (
                          <span
                            title="Validation issues in this section"
                            aria-label="Section has validation errors"
                            className="h-2 w-2 rounded-full bg-[var(--status-danger)]"
                          />
                        )}
                      </span>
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
          className="flex min-h-[44px] w-full items-center gap-3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <HugeiconsIcon
            icon={Logout01Icon}
            size={20}
            color="currentColor"
            strokeWidth={1.5}
            className="shrink-0"
          />
          <span>{signingOut ? "Signing out…" : "Sign Out"}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] flex overflow-x-clip">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex lg:w-68 lg:shrink-0 lg:flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-primary)] px-4 py-5 sticky top-0 h-screen overflow-y-auto">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="All Control Centre sections">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-primary)] px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] h-full overflow-y-auto shadow-xl">
            {renderSidebarContent({ onClose: () => setMobileNavOpen(false) })}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Workspace Header */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface-primary)]/95 backdrop-blur">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-2.5 sm:py-3.5 flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center md:justify-between">
            <div className="flex items-center gap-3 min-w-0 flex-1 md:basis-[320px]">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <HugeiconsIcon
                  icon={Menu01Icon}
                  size={20}
                  color="currentColor"
                  strokeWidth={1.5}
                />
                {dirtySections.size > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--status-warning)]"
                  />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-editorial text-lg sm:text-2xl font-medium tracking-tight text-[var(--text-primary)] break-words">
                    {activeNavMeta.label}
                  </h1>
                  {validationErrors.length > 0 ? (
                    <StatusBadge tone="danger">
                      {validationErrors.length} {validationErrors.length === 1 ? "Issue" : "Issues"} to fix
                    </StatusBadge>
                  ) : dirty ? (
                    <StatusBadge tone="warning">
                      {dirtySections.size > 1
                        ? `Draft · ${dirtySections.size} sections`
                        : "Unpublished draft"}
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="success">Live</StatusBadge>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)] break-words hidden sm:block">
                  {activeNavMeta.description}
                </p>
              </div>
            </div>

            {/* Quick Jump & Publishing Actions */}
            <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                aria-label="Open quick jump command palette"
                title="Quick jump (⌘K / Ctrl+K)"
                className="hidden sm:inline-flex items-center gap-2 min-h-[40px] sm:min-h-[42px] rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/65 hover:border-[var(--border-strong)] hover:bg-[var(--surface-secondary)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <span>Quick jump</span>
                <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--surface-primary)] px-1.5 py-0.5 font-mono-meta text-[10px] text-[var(--text-tertiary)]">
                  ⌘K
                </kbd>
              </button>
              {(isConfigSection || dirty) && (
                <>
                  {dirty && (
                    <button
                      type="button"
                      onClick={handleDiscardLocalChanges}
                      disabled={publishing || validating}
                      className="min-h-[40px] sm:min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-45 cursor-pointer"
                    >
                      Discard
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleOpenPublishModal()}
                    disabled={
                      !draftConfig ||
                      !dirty ||
                      usingStaleWorkspace ||
                      unresolvedRebaseConflicts.length > 0 ||
                      validating ||
                      publishing ||
                      loadingWorkspace ||
                      validationErrors.length > 0
                    }
                    className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[42px] rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-4 py-1.5 text-xs font-medium text-[var(--accent-on)] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {validating
                      ? "Checking changes…"
                      : publishing
                      ? "Publishing…"
                      : dirty && dirtySections.size > 0
                      ? `Review & Publish (${dirtySections.size})`
                      : "Publish Changes"}
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 lg:pb-8 space-y-5">
          {crossTabSessionSyncState !== "verified" && bannerMessage?.code !== "session_change_unverified" && (
            <AlertBanner
              tone="warning"
              title={
                crossTabSessionSyncState === "verifying"
                  ? "Verifying session after change in another tab…"
                  : "Session changed in another tab — verification required"
              }
              message={
                crossTabSessionSyncState === "verifying"
                  ? "Another tab changed the session. Actions are paused briefly while we verify your administrator session."
                  : "Another tab changed the session and actions are paused until session verification succeeds. Your local edits were kept."
              }
              action={
                crossTabSessionSyncState === "unverified" ? (
                  <button
                    type="button"
                    onClick={() => void ensureSessionVerified()}
                    className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-3 py-1 text-xs font-medium text-[var(--accent-on)] cursor-pointer"
                  >
                    Retry Verification
                  </button>
                ) : undefined
              }
            />
          )}

          {bannerMessage && (
            <AlertBanner
              tone={bannerMessage.kind}
              title={bannerMessage.title}
              message={bannerMessage.text}
              onDismiss={() => setBannerMessage(null)}
              action={
                bannerMessage.showVerifySession ? (
                  <button
                    type="button"
                    onClick={() => void ensureSessionVerified()}
                    className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-3 py-1 text-xs font-medium text-[var(--accent-on)] cursor-pointer"
                  >
                    Retry Verification
                  </button>
                ) : bannerMessage.showSafeReload ? (
                  <button
                    type="button"
                    onClick={() => void loadWorkspace(true)}
                    className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-3 py-1 text-xs font-medium text-[var(--accent-on)] cursor-pointer"
                  >
                    Reload (Keep My Edits)
                  </button>
                ) : bannerMessage.showReload ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {hasRevisionConflict && (
                      <button
                        type="button"
                        onClick={handleRebaseDraftOntoLive}
                        disabled={unresolvedRebaseConflicts.length > 0}
                        title={
                          unresolvedRebaseConflicts.length > 0
                            ? "Resolve current rebase conflicts or discard local edits before rebasing again."
                            : undefined
                        }
                        className="rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-3 py-1 text-xs font-medium text-[var(--accent-on)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        Rebase onto Latest (Keep My Edits)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void loadWorkspace(true, { discardLocalDraft: true })}
                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1 text-xs font-medium cursor-pointer"
                    >
                      Discard Local Edits &amp; Reload Latest
                    </button>
                  </div>
                ) : undefined
              }
            />
          )}

          {unresolvedRebaseConflicts.length > 0 && (
            <div
              role="region"
              aria-label="Unresolved rebase conflicts"
              className="rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] p-4 text-xs text-[var(--text-primary)] space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="font-semibold text-[var(--status-warning)]">
                    Resolve rebase conflicts to publish ({unresolvedRebaseConflicts.length}{" "}
                    remaining)
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    Choose whether to keep your local value or use the live value for each conflict, or discard your draft and reload latest.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadWorkspace(true, { discardLocalDraft: true })}
                  className="min-h-[36px] shrink-0 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-[11px] font-medium hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
                >
                  Discard &amp; Reload Latest
                </button>
              </div>
              <ul className="space-y-2">
                {unresolvedRebaseConflicts.map((conflictPath) => (
                  <li
                    key={conflictPath}
                    className="rounded-lg border border-[var(--status-warning)]/30 bg-[var(--surface-primary)] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="font-mono-meta text-[11px] font-semibold break-all text-[var(--text-primary)]">
                        {isOrderConflictPath(conflictPath)
                          ? `${stripOrderConflictSuffix(conflictPath)} (order)`
                          : conflictPath}
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
                        <span>
                          Mine:{" "}
                          <span className="font-mono-meta text-[var(--text-primary)]">
                            {formatConflictValuePreview(draftConfig, conflictPath)}
                          </span>
                        </span>
                        <span>
                          Live:{" "}
                          <span className="font-mono-meta text-[var(--text-primary)]">
                            {formatConflictValuePreview(
                              rebaseLiveSnapshot ?? published?.config ?? null,
                              conflictPath
                            )}
                          </span>
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleResolveRebaseConflict(conflictPath, "mine")}
                        className="min-h-[36px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-[11px] font-medium hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
                      >
                        Keep Mine
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveRebaseConflict(conflictPath, "live")}
                        className="min-h-[36px] rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-[11px] font-medium text-[var(--accent-on)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
                      >
                        Use Live
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ValidationSummaryBanner
            issues={describedValidationIssues}
            onJumpToIssue={handleJumpToIssue}
            onDismiss={() => {
              setValidationErrors([]);
              setValidationFocusTarget(null);
            }}
          />

          {loadingWorkspace && !draftConfig ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-10 text-center text-xs text-[var(--text-secondary)]">
              Loading Control Centre settings…
            </div>
          ) : (
            <>
              {activeSection === "overview" && overview && published && (
                <OverviewSection
                  overview={overview}
                  published={published}
                  analyticsData={analyticsData}
                  analyticsLoading={analyticsLoading}
                  analyticsError={analyticsError}
                  onRefreshAnalytics={() => {
                    void loadAnalytics(analyticsRange, false, true);
                    void loadAnalyticsInstalls(installsRange, true, true);
                  }}
                  installsData={installsData}
                  installsRange={installsRange}
                  installsLoading={installsLoading}
                  installsError={installsError}
                  onInstallsRangeChange={(next) => setInstallsRange(next)}
                  onRefreshInstalls={() => void loadAnalyticsInstalls(installsRange, false, true)}
                  statusData={statusData}
                  statusLoading={statusLoading}
                  statusError={statusError}
                  onRefreshStatus={() => void loadSystemStatus("24h", false, true)}
                  eiData={eiData}
                  eiCatalogStatus={eiCatalogStatus}
                  latestAndroidTag={effectiveLatestAndroidRelease.tagName}
                  latestAndroidVersionCode={effectiveLatestAndroidRelease.versionCode ?? REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE}
                  dirty={dirty}
                  onOpenSection={requestSectionChange}
                  onOpenPublish={() => void handleOpenPublishModal()}
                />
              )}

              {activeSection === "status" && (
                <SystemStatusSection
                  data={statusData}
                  range={statusRange}
                  loading={statusLoading}
                  refreshing={statusRefreshing}
                  error={statusError}
                  refreshNote={statusRefreshNote}
                  sendingTestAlert={sendingTestAlert}
                  testAlertResult={testAlertResult}
                  onRangeChange={(next) => {
                    setStatusRefreshNote(null);
                    setStatusRange(next);
                  }}
                  onManualRefresh={() => void triggerStatusRefresh(statusRange, true, false)}
                  onSendTestAlert={() => void handleSendTestWhatsAppAlert()}
                />
              )}

              {activeSection === "traffic" && (
                <TrafficSection
                  data={trafficData}
                  range={trafficRange}
                  environment={trafficEnv}
                  loading={trafficLoading}
                  error={trafficError}
                  onRangeChange={(next) => {
                    if (next === trafficRange) return;
                    setTrafficData(null);
                    setTrafficError(null);
                    setTrafficRange(next);
                  }}
                  onEnvironmentChange={(next) => {
                    if (next === trafficEnv) return;
                    setTrafficData(null);
                    setTrafficError(null);
                    setTrafficEnv(next);
                  }}
                  onRefresh={() =>
                    void loadTraffic(trafficRange, trafficEnv, { silent: false, force: true, refresh: true })
                  }
                />
              )}

              {activeSection === "analytics" && (
                <AnalyticsSection
                  data={analyticsData}
                  range={analyticsRange}
                  loading={analyticsLoading}
                  error={analyticsError}
                  onRangeChange={(next) => setAnalyticsRange(next)}
                  onRefresh={() => void loadAnalytics(analyticsRange, false, true)}
                  installsData={installsData}
                  installsRange={installsRange}
                  installsLoading={installsLoading}
                  installsError={installsError}
                  onInstallsRangeChange={(next) => setInstallsRange(next)}
                  onRefreshInstalls={() => void loadAnalyticsInstalls(installsRange, false, true)}
                  draftConfig={draftConfig}
                  publishedConfig={published?.config ?? null}
                  onChange={updateDraft}
                  fieldErrors={fieldErrorMap}
                />
              )}

              {activeSection === "watch-retention" && (
                <WatchRetentionSection
                  data={watchRetentionData}
                  experiments={watchRetentionExperiments?.range === watchRetentionRange
                    ? watchRetentionExperiments.items : null}
                  experimentsError={watchRetentionExperiments?.range === watchRetentionRange
                    ? watchRetentionExperiments.error : null}
                  range={watchRetentionRange}
                  loading={watchRetentionLoading}
                  error={watchRetentionError}
                  onRangeChange={(next) => setWatchRetentionRange(next)}
                  onRefresh={() => void loadWatchRetention(watchRetentionRange, false, true)}
                />
              )}

              {activeSection === "intelligence" && (
                <ExperienceIntelligenceSection
                  data={eiData}
                  catalogStatus={eiCatalogStatus}
                  loading={eiLoading}
                  error={eiError}
                  catalogSyncing={catalogSyncing}
                  catalogActionMessage={catalogActionMessage}
                  onRefresh={() => void loadEiOverview(false, true)}
                  onTriggerCatalogSync={() => void handleTriggerCatalogSync()}
                  onMigrateCatalog={() => void handleMigrateCatalog()}
                  draftConfig={draftConfig}
                  publishedConfig={published?.config ?? null}
                  fieldErrors={fieldErrorMap}
                  focusRequest={validationFocusTarget}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "notifications" && (
                <NotificationIntelligenceSection
                  data={notifData}
                  range={notifRange}
                  loading={notifLoading}
                  error={notifError}
                  onRangeChange={(next) => setNotifRange(next)}
                  onRefresh={() => void loadNotifications(notifRange, false, true)}
                  draftConfig={draftConfig}
                  publishedConfig={published?.config ?? null}
                  fieldErrors={fieldErrorMap}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "application" && draftConfig && (
                <ApplicationConfigSection
                  config={draftConfig}
                  published={published}
                  fieldErrors={fieldErrorMap}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "features" && draftConfig && catalog && (
                <FeatureManagementSection
                  config={draftConfig}
                  catalog={catalog}
                  latestAndroidVersionCode={effectiveLatestAndroidRelease.versionCode ?? REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE}
                  onChange={updateDraft}
                  onOpenSection={requestSectionChange}
                />
              )}

              {activeSection === "festive" && draftConfig && (
                <FestiveExperienceSection
                  config={draftConfig}
                  published={published}
                  dirty={dirtySections.has("festive")}
                  backendSupportsFestive={backendSupportsFestive}
                  fieldErrors={fieldErrorMap}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "maintenance" && draftConfig && catalog && (
                <MaintenanceSection
                  config={draftConfig}
                  destinations={catalog.destinations}
                  fieldErrors={fieldErrorMap}
                  focusRequest={validationFocusTarget}
                  releases={releases}
                  latestAndroidRelease={
                    effectiveLatestAndroidRelease.versionCode !== null
                      ? {
                          tagName: effectiveLatestAndroidRelease.tagName,
                          versionCode: effectiveLatestAndroidRelease.versionCode,
                        }
                      : undefined
                  }
                  onChange={updateDraft}
                />
              )}

              {activeSection === "ui" && draftConfig && catalog && (
                <UiConfigurationSection
                  config={draftConfig}
                  catalog={catalog}
                  latestAndroidVersionCode={effectiveLatestAndroidRelease.versionCode ?? REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE}
                  fieldErrors={fieldErrorMap}
                  onChange={updateDraft}
                  onEnsureSessionVerified={ensureSessionVerified}
                  onBeginSessionScopedAction={beginSessionScopedAction}
                />
              )}

              {activeSection === "version" && draftConfig && (
                <VersionPolicySection
                  config={draftConfig}
                  latestAndroidRelease={effectiveLatestAndroidRelease}
                  releases={releases}
                  releasesLoading={releasesLoading}
                  releasesError={releasesError}
                  versionEnforcementSummary={analyticsData?.versionEnforcementSummary}
                  analyticsRange={analyticsData?.range ?? analyticsRange}
                  focusRequest={validationFocusTarget}
                  fieldErrors={fieldErrorMap}
                  onChange={updateDraft}
                />
              )}

              {activeSection === "history" && published && (
                <HistorySection
                  revisions={revisions}
                  currentRevision={published.revision}
                  rollingBackRev={rollingBackRev}
                  disableRollback={usingStaleWorkspace}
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

      {/* Standard 5-Tab Labeled Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--surface-primary)]/95 backdrop-blur px-1 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-0.5">
          {(
            [
              { id: "overview", shortLabel: "Overview", icon: DashboardSquare01Icon },
              { id: "status", shortLabel: "Status", icon: Activity01Icon },
              { id: "analytics", shortLabel: "Analytics", icon: ChartBarLineIcon },
              { id: "features", shortLabel: "Features", icon: ToggleOnIcon },
            ] as const
          ).map((tab) => {
            const active = activeSection === tab.id;
            const hasErr = describedValidationIssues.some((i) => i.section === tab.id);
            const hasDirty = dirtySections.has(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => requestSectionChange(tab.id)}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--accent-container)] text-[var(--accent-primary)] font-semibold"
                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <HugeiconsIcon
                  icon={tab.icon}
                  size={19}
                  color="currentColor"
                  strokeWidth={1.6}
                />
                <span className="truncate max-w-full">{tab.shortLabel}</span>
                {hasErr ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-3 h-2 w-2 rounded-full bg-[var(--status-danger)]"
                  />
                ) : hasDirty ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-3 h-2 w-2 rounded-full bg-[var(--status-warning)]"
                  />
                ) : null}
              </button>
            );
          })}
          {(() => {
            const isOtherActive = !["overview", "status", "analytics", "features"].includes(
              activeSection
            );
            const otherHasDirty = Array.from(dirtySections).some(
              (s) => !["overview", "status", "analytics", "features"].includes(s)
            );
            return (
              <button
                type="button"
                aria-label="Open all sections"
                aria-expanded={mobileNavOpen}
                onClick={() => setMobileNavOpen(true)}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                  isOtherActive || mobileNavOpen
                    ? "bg-[var(--accent-container)] text-[var(--accent-primary)] font-semibold"
                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <HugeiconsIcon
                  icon={Menu01Icon}
                  size={19}
                  color="currentColor"
                  strokeWidth={1.6}
                />
                <span>More</span>
                {otherHasDirty && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-3 h-2 w-2 rounded-full bg-[var(--status-warning)]"
                  />
                )}
              </button>
            );
          })()}
        </div>
      </nav>

      <CommandPaletteModal
        open={commandPaletteOpen}
        items={commandPaletteItems}
        actions={commandPaletteActions}
        onClose={handleCloseCommandPalette}
        onSelectSection={requestSectionChange}
      />

      <PublishDiffModal
        open={publishModalOpen}
        baseRevision={draftBaseRevision ?? published?.revision ?? 0}
        publishedConfig={published?.config ?? null}
        draftConfig={draftConfig}
        catalog={catalog}
        validation={validationResult}
        compatibilityNotes={compatibilityNotes}
        publishing={publishing}
        onClose={() => {
          setPublishModalOpen(false);
          setPendingSectionAfterPublish(null);
        }}
        onConfirmPublish={handleConfirmPublish}
      />

      <UnsavedChangesBottomSheet
        open={pendingLeaveTarget !== null}
        publishing={publishing || validating}
        targetLabel={
          pendingLeaveTarget?.type === "section"
            ? ALL_NAV_ITEMS.find((i) => i.id === pendingLeaveTarget.section)?.label
            : undefined
        }
        onPublishChanges={() => {
          const target = pendingLeaveTarget;
          if (target?.type === "section") {
            setPendingSectionAfterPublish(target.section);
          }
          setPendingLeaveTarget(null);
          void handleOpenPublishModal();
        }}
        onDiscardChanges={handleDiscardLocalChanges}
        onContinueEditing={() => setPendingLeaveTarget(null)}
      />
    </div>
  );
}
