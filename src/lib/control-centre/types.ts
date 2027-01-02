export type MaintenanceMode = "none" | "partial" | "full";
export type BannerTone = "success" | "info" | "warning" | "critical";
export type AnnouncementSeverity = "info" | "warning" | "critical";
export type UiSurface =
  | "home"
  | "inbox"
  | "movies"
  | "profile"
  | "collections"
  | "downloads"
  | "archive"
  | "assistant";
export type UiComponentType =
  | "announcement_banner"
  | "hero_carousel"
  | "content_rail"
  | "featured_callout_card";

export interface HeroSlideItem {
  id: string;
  imageUrl: string;
  heading: string;
  subtitle: string;
  actionLabel: string;
  actionDestination: string;
  enabled: boolean;
  order: number;
}

export interface HeroAssetUploadResult {
  assetId: string;
  url: string;
  contentType: string;
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
  filename: string;
  uploadedAt: string;
  uploadedByEmail?: string;
}

export interface GeneralPolicy {
  minRefreshIntervalSeconds: number;
  staleCacheMaxAgeSeconds: number;
}

export type VersionEnforcementMode = "disabled" | "monitor" | "enforce";

export interface AnalyticsControlConfig {
  collectionEnabled: boolean;
  pausedReason: string;
}

export interface VersionPolicy {
  minimumSupportedVersionCode: number;
  recommendedVersionCode: number;
  enforcementEnabled: boolean;
  enforcementMode?: VersionEnforcementMode;
  minimumSupportedTag?: string;
  recommendedTag: string;
  recommendLatestRelease?: boolean;
  updateMessage: string;
}

export interface MaintenanceConfig {
  enabled: boolean;
  mode: MaintenanceMode;
  title: string;
  message: string;
  allowLocalOfflineAccess: boolean;
  showBannerInNormalMode?: boolean;
  bannerTone?: BannerTone;
  duration_hours?: number;
  starts_at?: string | null;
  ends_at?: string | null;
  expires_at?: string | null;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  severity: AnnouncementSeverity;
  surface: UiSurface;
  surfaces?: UiSurface[];
  dismissible: boolean;
  actionLabel: string;
  actionDestination: string;
  minVersionCode: number;
  maxVersionCode: number;
  enabled: boolean;
  duration_hours?: number;
  starts_at?: string | null;
  ends_at?: string | null;
  expires_at?: string | null;
}

export interface UiComponentConfig {
  id: string;
  type: UiComponentType;
  surface: UiSurface;
  visible: boolean;
  order: number;
  minVersionCode: number;
  maxVersionCode: number;
  railId?: string | null;
  title: string;
  subtitle: string;
  severity: AnnouncementSeverity;
  dismissible: boolean;
  maxItems: number;
  autoAdvanceMs: number;
  actionLabel: string;
  actionDestination: string;
  slides?: HeroSlideItem[];
}

export interface UiConfiguration {
  components: UiComponentConfig[];
}

export interface WinterAtmosphereConfig {
  enabled: boolean;
  snowEnabled: boolean;
  snowIntensity: number;
  frostedHeaderEnabled: boolean;
  frostedDockEnabled: boolean;
  startMonthDay: string;
  endMonthDay: string;
}

export interface ChristmasModalConfig {
  enabled: boolean;
  headline: string;
  message: string;
  oncePerEventYear: boolean;
}

export interface ChristmasCampaignConfig {
  enabled: boolean;
  startMonthDay: string;
  endMonthDay: string;
  visualEffectsEnabled: boolean;
  santaHatEnabled: boolean;
  greetingEnabled: boolean;
  greetingText: string;
  greetingStartMonthDay: string;
  greetingEndMonthDay: string;
  modal: ChristmasModalConfig;
}

export interface NewYearCountdownConfig {
  enabled: boolean;
  leadDays: number;
  headerPresentationEnabled: boolean;
  headerRotationIntervalSeconds: number;
}

export interface NewYearCelebrationConfig {
  enabled: boolean;
  headlineLine1: string;
  headlineLine2: string;
  message: string;
  fireworksEnabled: boolean;
  fireworksIntensity: number;
  oncePerEventYear: boolean;
}

export interface NewYearCampaignConfig {
  enabled: boolean;
  countdown: NewYearCountdownConfig;
  celebration: NewYearCelebrationConfig;
}

export interface FestiveExperienceConfig {
  enabled: boolean;
  winterAtmosphere: WinterAtmosphereConfig;
  christmas: ChristmasCampaignConfig;
  newYear: NewYearCampaignConfig;
}

export interface ConfigPayload {
  schemaVersion: number;
  expiresAt: string | null;
  general: GeneralPolicy;
  versionPolicy: VersionPolicy;
  maintenance: MaintenanceConfig;
  announcements: AnnouncementItem[];
  festiveExperience?: FestiveExperienceConfig;
  features: Record<string, boolean>;
  ui: UiConfiguration;
  analytics?: AnalyticsControlConfig;
  intelligence?: IntelligenceGatewayControlConfig;
  notifications?: NotificationIntelligenceControlConfig;
  retention?: Record<string, unknown>;
  experiments?: Record<string, unknown>;
  seasonalCategoryRules?: Array<Record<string, unknown>>;
}

export interface PublishedConfigRecord {
  schemaVersion: number;
  revision: number;
  etag: string;
  publishedAt: string;
  publishedByUid: string;
  publishedByEmail: string;
  summary: string;
  rollbackFromRevision: number | null;
  config: ConfigPayload;
}

export interface DraftConfigRecord {
  schemaVersion: number;
  baseRevision: number;
  updatedAt: string;
  updatedByUid: string;
  updatedByEmail: string;
  validationStatus: string;
  config: ConfigPayload;
}

export interface RevisionRecord {
  schemaVersion: number;
  revision: number;
  publishedAt: string;
  publishedByUid: string;
  publishedByEmail: string;
  summary: string;
  rollbackFromRevision: number | null;
  config: ConfigPayload;
}

export interface AuditEventRecord {
  id: string;
  timestamp: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  revision: number | null;
  summary: string;
  diffSummary: string[];
}

export interface FeatureSpec {
  key: string;
  default_enabled: boolean;
  description: string;
  min_supported_version_code: number;
  safe_to_disable: boolean;
  fallback_behaviour: string;
}

export interface CapabilitiesCatalog {
  schemaVersion: number;
  features: FeatureSpec[];
  uiComponentTypes: UiComponentType[];
  surfaces?: UiSurface[];
  railIds: string[];
  destinations: string[];
  festiveExperience?: {
    supported: boolean;
    campaigns: string[];
  };
}

export interface ReleaseCatalogueEntry {
  tagName: string;
  version: string;
  versionCode: number;
  publishedAt: string;
  htmlUrl: string;
  isLatest: boolean;
  supportsRemoteConfig: boolean;
}

export interface ReleaseCatalogueResponse {
  repo: string;
  releases: ReleaseCatalogueEntry[];
  latest: ReleaseCatalogueEntry | null;
  latestUnresolvedTag?: string | null;
}

export interface AdminOverview {
  schemaVersion: number;
  publishedRevision: number;
  publishedAt: string;
  publishedByEmail: string;
  publishedSummary: string;
  draftBaseRevision: number;
  draftIsStale?: boolean;
  draftUpdatedAt: string;
  draftUpdatedByEmail: string;
  hasUnpublishedChanges: boolean;
  pendingDiff: string[];
  maintenance: MaintenanceConfig;
  maintenanceActiveNow?: boolean;
  normalStripActiveNow?: boolean;
  versionPolicy: VersionPolicy;
  analytics?: AnalyticsControlConfig;
  activeAnnouncementCount?: number;
  totalAnnouncementCount?: number;
  intelligenceSummary?: {
    globalPaused: boolean;
    pausedReason: string;
    eiV3Enabled: boolean;
    disabledModelCount: number;
    dailyTokenBudget?: number;
    monthlyCostBudgetUsd?: number;
  };
  notificationsSummary?: {
    globalPaused: boolean;
    pausedReason: string;
    moviesTvNotificationsEnabled: boolean;
    defaultDailyTier3Cap?: number;
    minTier3SpacingSeconds?: number;
    dailyTier3Cap?: number;
    dailyMoviesTvCap?: number;
    dailyInboxCap?: number;
  };
  enabledFeatureCount: number;
  totalFeatureCount: number;
  recentAudit: AuditEventRecord[];
}

export interface ValidationErrorItem {
  field: string;
  message: string;
}

export interface DraftValidationResult {
  valid: boolean;
  errors: ValidationErrorItem[];
  diff: string[];
  normalizedConfig?: ConfigPayload;
}

export interface AdminPrincipal {
  uid: string;
  email: string;
  authTime: number | null;
  admin: boolean;
}

export type AnalyticsRange = "24h" | "4d" | "7d" | "30d";
export type AnalyticsInstallsRange = "7d" | "30d" | "90d" | "all";

export interface AnalyticsInstallPoint {
  day: string;
  timestampIso: string;
  count: number;
}

export interface AnalyticsInstallsHistory {
  range: AnalyticsInstallsRange;
  generatedAt: string;
  startDay: string;
  endDay: string;
  daysCount: number;
  totalInRange: number;
  averagePerDay: number;
  peakDay: string | null;
  peakCount: number;
  earliestTrackedDay: string | null;
  trackedTotal: number;
  lifetimeInstalls: number | null;
  lifetimeInstallsExact: boolean;
  hasHistoricalGap: boolean;
  coverageNote: string;
  points: AnalyticsInstallPoint[];
}

export interface AnalyticsKpis {
  liveActiveSessions: number;
  liveActiveInstalls?: number;
  activeInstalls: number;
  knownInstalls?: number;
  lifetimeInstalls?: number | null;
  lifetimeInstallsExact?: boolean;
  lifetimeInstallsSource?: "lifetime_counter" | "retention_window_45d" | string;
  newInstalls24h?: number | null;
  newInstalls7d?: number | null;
  dau?: number;
  wau?: number;
  mau?: number;
  totalSessions: number;
  totalEvents: number;
  totalRawSignals?: number;
  totalScreenViews: number;
  totalFeatureUses: number;
  totalErrorEvents?: number;
  stickinessPercent?: number | null;
  screensPerSession?: number | null;
  errorRatePercent?: number | null;
  peakSessionsActive?: number;
}

export interface AnalyticsDataQuality {
  cacheStatus: "hit" | "miss" | "bypass" | string;
  windowSemantics: "rolling_24h_hourly" | "utc_calendar_days" | string;
  windowStartIso: string;
  windowEndIso: string;
  installCutoffIso: string;
  truncated: {
    liveSessions: boolean;
    installs: boolean;
    sessionWindows: boolean;
  };
  limits?: {
    liveSessions: number;
    installs: number;
    sessionWindows: number;
  };
  droppedContradictoryBuckets: number;
  backfilledSessionBuckets: number;
  versionCoveragePercent: number;
  missingVersionInstalls: number;
  versionDistributionTruncated?: boolean;
  otherVersionsCount?: number;
  otherVersionsSharePercent?: number;
}

export interface AnalyticsTrendPoint {
  bucketLabel: string;
  timestampIso: string;
  eventsCount: number;
  sessionsStarted: number;
  sessionsActive?: number;
  screenViews: number;
  featureUses: number;
}

export interface AnalyticsRankedItem {
  id: string;
  label: string;
  count: number;
}

export interface AnalyticsPerformanceItem {
  id: string;
  label: string;
  count: number;
  avgMs: number;
  p95Ms: number | null;
  p95IsApproximate?: boolean;
  unit?: "ms" | "count";
}

export interface VersionEnforcementTelemetry {
  mode?: VersionEnforcementMode;
  supported?: number;
  belowMinimum?: number;
  missingVersion?: number;
  malformedVersion?: number;
  blocked?: number;
}

export interface AnalyticsVersionBucket {
  label: string;
  versionName?: string;
  versionCode?: number | null;
  count: number;
  sharePercent: number;
}

export type GeoWindowKey = "live" | "2h" | "12h" | "24h";
export type GeoMetricView = "activity" | "errors";

export interface GeoErrorCategoryCount {
  category: string;
  count: number;
}

export interface GeoStateSummary {
  code: string;
  name: string;
  activityEvents: number;
  sessionsStarted: number;
  screenViews: number;
  featureUses: number;
  errorEvents: number;
  errorRatePercent: number | null;
  activeSessions: number | null;
  topErrorCategories?: GeoErrorCategoryCount[];
}

export interface GeoCoverageSummary {
  mappedEvents: number;
  unmappedEvents: number;
  outsideNigeriaEvents: number;
  coveragePercent: number | null;
}

export interface GeoWindowSummary {
  window: GeoWindowKey;
  windowStartIso: string;
  windowEndIso: string;
  totalActivityEvents: number | null;
  totalErrorEvents: number;
  totalActiveSessions: number | null;
  statesWithActivity: number;
  statesWithErrors: number;
  coverage: GeoCoverageSummary;
  states: GeoStateSummary[];
}

export interface GeoActivityPayload {
  generatedAt: string;
  locationSource: string;
  liveWindowMinutes: number;
  supportedStatesCount: number;
  isStale: boolean;
  truncated: boolean;
  windows: Record<GeoWindowKey, GeoWindowSummary>;
}

export interface AnalyticsOverview {
  range: AnalyticsRange;
  generatedAt: string;
  liveWindowMinutes: number;
  collectionEnabled?: boolean;
  pausedReason?: string;
  retentionDays?: number;
  ttlPolicyConfirmed?: boolean;
  ttlPolicyNote?: string;
  missingVersionInstallCount?: number;
  otherVersionsCount?: number;
  otherVersionsSharePercent?: number;
  stale?: boolean;
  quotaDegraded?: boolean;
  kpis: AnalyticsKpis;
  dataQuality?: AnalyticsDataQuality;
  trend: AnalyticsTrendPoint[];
  topScreens: AnalyticsRankedItem[];
  topFeatures: AnalyticsRankedItem[];
  versionDistribution: AnalyticsVersionBucket[];
  errorBreakdown?: AnalyticsRankedItem[];
  performanceSummary?: AnalyticsPerformanceItem[];
  versionEnforcementSummary?: VersionEnforcementTelemetry;
  geoActivity?: GeoActivityPayload | null;
}

export interface TaskRoutePolicyConfig {
  primaryModel: string;
  fallbackModels: string[];
  timeoutSec: number;
  maxConcurrency: number;
  thinkingLevel?: string | null;
}

export interface IntelligenceGatewayControlConfig {
  globalPaused: boolean;
  pausedReason: string;
  disabledModels: string[];
  dailyTokenBudget: number;
  monthlyCostBudgetUsd: number;
  maxRetriesPerModel: number;
  circuitFailureThreshold: number;
  circuitCooldownSec: number;
  projectQuotaCooldownSec: number;
  taskRoutes: Record<string, TaskRoutePolicyConfig>;
  decision1FitConfidenceMin: number;
  decision1ClassificationConfidenceMin: number;
  eiV3Enabled?: boolean;
  userUnderstandingRefreshIntervalSec?: number;
  userUnderstandingMinSignalsForRefresh?: number;
  homepageCompositionTtlSec?: number;
  homepageCompositionStaleMaxSec?: number;
  catalogIndexingEnabled?: boolean;
  semanticRetrievalEnabled?: boolean;
  embeddingDimensionality?: number;
  maxComposeRefreshesPerUserPerHour?: number;
  refreshLeaseTtlSec?: number;
  refreshMaxConcurrency?: number;
  catalogSweepPagesPerInvocation?: number;
  catalogRefreshIntervalSec?: number;
  metadataFreshnessTtlSec?: number;
  hydrationMaxItemsPerInvocation?: number;
  hydrationCooldownSec?: number;
  geminiCatalogEnrichmentEnabled?: boolean;
  catalogEnrichmentMaxPerInvocation?: number;
  catalogEnrichmentMinPopularity?: number;
  catalogEnrichmentRefreshSec?: number;
  catalogWebSearchGroundingEnabled?: boolean;
  embeddingMaxPerInvocation?: number;
  streamVerificationEnabled?: boolean;
  streamVerificationTtlSec?: number;
  streamVerificationMaxChecksPerCompose?: number;
  streamVerificationCronBudget?: number;
  allowUnknownStreamStatusInRecommendations?: boolean;
}

export interface EiGatewayModelStats {
  requests: number;
  errors: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  estimatedCostUsd: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  circuitOpen: boolean;
  circuitRetryAfterSec: number;
  disabled: boolean;
}

export interface EiGatewayOverview {
  providerConfigured: boolean;
  globalPaused: boolean;
  pausedReason: string;
  disabledModels: string[];
  projectQuotaCooldownSec: number;
  dayKey: string;
  monthKey: string;
  dailyRequests: number;
  dailyTokens: number;
  dailyTokenBudget: number;
  dailyBudgetUtilization: number;
  dailyCostUsd: number;
  monthlyTokens: number;
  monthlyCostUsd: number;
  monthlyCostBudgetUsd: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRate: number;
  cacheEntries: number;
  openCircuits: Record<string, number>;
  errorCounts: Record<string, number>;
  taskCounts: Record<string, number>;
  taskErrorCounts?: Record<string, number>;
  taskCostsUsd?: Record<string, number>;
  telemetryScope?: string;
  costIsEstimated?: boolean;
  models: Record<string, EiGatewayModelStats>;
  taskRoutes: Record<string, TaskRoutePolicyConfig>;
  decision1Thresholds: {
    fitConfidenceMin: number;
    classificationConfidenceMin: number;
  };
  eiV3Policy?: Partial<IntelligenceGatewayControlConfig>;
}

export interface EiOperationalStats {
  storageBackend: string;
  profileCount: number;
  mediaProfileCount: number;
  cloudEnrichedMediaCount: number;
  signalScopes: number;
  syncScopes: number;
}

export interface EiV3RegionalCoverage {
  totalCatalogRecords: number;
  originalLanguageKnown: number;
  productionCountriesKnown: number;
  cinemaClusterKnown: number;
  coveragePct: number;
}

export interface EiV3AggregateQuality {
  activeScopesSampled: number;
  impressions: number;
  opens: number;
  dismissals: number;
  completions: number;
  openRate: number | null;
  completionRate: number | null;
}

export interface EiV3CatalogStats {
  shardCount?: number;
  totalRecords?: number;
  hydratedRecords?: number;
  enrichedRecords?: number;
  embeddedRecords?: number;
  playableVerifiedRecords?: number;
  unavailableRecords?: number;
  unknownStreamRecords?: number;
}

export interface EiV3CatalogSyncCursor {
  sliceIndex?: number;
  page?: number;
  categoryLabel?: string;
  channelId?: number;
  sort?: string;
  genre?: string | null;
  completedFullCycleCount?: number;
}

export interface EiV3CatalogSyncState {
  status?: string;
  lastSuccessfulSyncAtMs?: number;
  lastAttemptAtMs?: number;
  lastError?: string | null;
  cursor?: EiV3CatalogSyncCursor;
  nextPageCursor?: number;
  enrichedCompletedCount?: number;
  embeddedCount?: number;
}

export interface EiV3ReactionCounts {
  likes?: number;
  dislikes?: number;
  titleLikes?: number;
  titleDislikes?: number;
  episodeLikes?: number;
  episodeDislikes?: number;
  dismissals?: number;
  hides?: number;
  total?: number;
  scopesWithReactions?: number;
}

export interface EiV3OperationalStats {
  storageBackend?: string;
  statsScope?: string;
  telemetryScope?: string;
  catalog?: EiV3CatalogStats;
  catalogSync?: EiV3CatalogSyncState;
  activeCachedUsers?: number;
  activeCachedSnapshots?: number;
  profileCount?: number;
  catalogCount?: number;
  catalogEmbeddedCount?: number;
  catalogEnrichedCount?: number;
  catalogVerifiedCount?: number;
  snapshotCount?: number;
  eventLogScopes?: number;
  regionalCoverage?: EiV3RegionalCoverage;
  aggregateQuality?: EiV3AggregateQuality;
  reactionCounts?: EiV3ReactionCounts;
}

export interface EiCatalogStatusResponse {
  status: {
    status?: string;
    lastStatus?: string;
    lastStartedAtMs?: number;
    lastAttemptAtMs?: number;
    lastCompletedAtMs?: number;
    lastSuccessfulSyncAtMs?: number;
    cursor?: EiV3CatalogSyncCursor;
    nextPageCursor?: number;
    totalIndexed?: number;
    totalEmbedded?: number;
    totalEnriched?: number;
    enrichedCompletedCount?: number;
    embeddedCount?: number;
    totalStreamVerified?: number;
    lastError?: string | null;
  };
  indexStats: {
    totalRecords?: number;
    hydratedRecords?: number;
    embeddedRecords?: number;
    enrichedRecords?: number;
    streamVerifiedRecords?: number;
    streamAvailableRecords?: number;
    streamUnavailableRecords?: number;
    playableVerifiedRecords?: number;
    unavailableRecords?: number;
    unknownStreamRecords?: number;
  };
}

export interface EiAdminOverview {
  gateway: EiGatewayOverview;
  experienceIntelligence: EiOperationalStats;
  experienceIntelligenceV3?: EiV3OperationalStats;
}


export interface NotificationCategoryWeights {
  movies_tv: number;
  inbox_digest: number;
  collections: number;
  downloads: number;
  reminders: number;
  system: number;
}

export interface NotificationIntelligenceControlConfig {
  globalPaused: boolean;
  pausedReason: string;
  timingPersonalizationEnabled: boolean;
  moviesTvNotificationsEnabled: boolean;
  defaultDailyTier3Cap: number;
  minTier3SpacingSeconds: number;
  dailyTier3Cap?: number;
  dailyMoviesTvCap?: number;
  dailyInboxCap?: number;
  minMoviesTvSpacingSeconds?: number;
  minInboxSpacingSeconds?: number;
  globalAntiBurstSpacingSeconds?: number;
  moviesNudgeCooldownSeconds: number;
  fatigueCooldownMultiplier: number;
  minRelevanceThreshold: number;
  maxPendingDeferredPerCategory: number;
  categoryWeights: NotificationCategoryWeights;
}

export type NotificationsRange = "24h" | "4d" | "7d" | "30d";

export interface NotificationOutcomeStats {
  posted: number;
  postedToOs?: number;
  delivered?: number;
  opened: number;
  dismissed: number;
  suppressed: number;
  openRate: number;
}

export interface NotificationSuppressionGroup {
  group: "policy_suppression" | "preference_or_flag" | "timing_deferral" | "delivery_blocker" | "other" | string;
  label: string;
  count: number;
  reasons: Array<{ reason: string; count: number }>;
}

export interface NotificationTelemetryCapabilities {
  deliveryMechanism?: string;
  pushProviderConfigured?: boolean;
  evaluatedEmitted?: boolean;
  scheduledEmitted?: boolean;
  tier1RemindersReportedOnPost?: boolean;
  collectionsImplemented?: boolean;
  postedSemantics?: string;
}

export interface NotificationsAdminOverview {
  range: NotificationsRange;
  windowSemantics?: string;
  windowStartIso?: string;
  windowEndIso?: string;
  stale?: boolean;
  quotaDegraded?: boolean;
  generatedAt: string;
  totals: {
    evaluated: number;
    scheduled: number;
    posted: number;
    postedToOs?: number;
    delivered?: number;
    opened: number;
    dismissed: number;
    actioned: number;
    negativeActions?: number;
    unengaged?: number;
    suppressed: number;
    openRate: number;
    dismissalRate: number;
    suppressionRate: number;
    avgRelevanceScore: number | null;
    avgFatigueScore: number | null;
  };
  byDomain: Array<NotificationOutcomeStats & { domain: string; label: string; actioned: number; dismissalRate: number }>;
  byCategory: Array<NotificationOutcomeStats & { category: string; domain: string; actioned: number; dismissalRate: number }>;
  byTier: Array<NotificationOutcomeStats & { tier: number; actioned?: number }>;
  suppressionBreakdown: Array<{ reason: string; count: number }>;
  suppressionGroups?: NotificationSuppressionGroup[];
  telemetryCapabilities?: NotificationTelemetryCapabilities;
  hourlyPerformance: Array<{ hour: number; posted: number; opened: number; actioned?: number; dismissed: number; suppressed?: number; openRate: number }>;
  trend: Array<{ date: string; posted: number; opened: number; dismissed: number; actioned: number; suppressed: number }>;
  globalPaused: boolean;
  pausedReason: string;
  policy: NotificationIntelligenceControlConfig;
}


export type ServiceStatus =
  | "operational"
  | "degraded"
  | "outage"
  | "maintenance"
  | "unknown";

export type PlatformStatus =
  | "operational"
  | "degraded"
  | "partial_outage"
  | "major_outage"
  | "maintenance"
  | "unknown";

export type StatusRange = "24h" | "7d" | "30d";

export interface TimelineSegment {
  startMs: number;
  endMs: number;
  startIso: string;
  endIso: string;
  status: ServiceStatus;
  sampleCount: number;
  avgLatencyMs: number | null;
  minSuccessRatePercent: number | null;
  diagnostic: string;
  monitoringError: boolean;
}

export interface ServiceStatusView {
  id: string;
  name: string;
  category: string;
  criticality: "critical" | "primary" | "secondary";
  description: string;
  signalSources: string[];
  limitations?: string | null;
  currentStatus: ServiceStatus;
  lastCheckedAtIso: string | null;
  latencyMs: number | null;
  successRatePercent: number | null;
  sampleCount: number | null;
  diagnostic: string;
  failureCategory: string | null;
  source: string;
  monitoringError: boolean;
  dampened?: boolean;
  uptimePercent: number | null;
  coveragePercent: number;
  observedSegments: number;
  totalSegments: number;
  timeline: TimelineSegment[];
}

export interface StatusIncidentRecord {
  id: string;
  serviceId: string;
  serviceName: string;
  severity: "degraded" | "outage" | "maintenance";
  status: "ongoing" | "resolved";
  startedAtIso: string;
  startedAtMs: number;
  resolvedAtIso?: string | null;
  resolvedAtMs?: number | null;
  durationSeconds?: number | null;
  summary: string;
  failureCategory?: string | null;
}

export interface SystemStatusOverview {
  range: StatusRange;
  generatedAt: string;
  overallStatus: PlatformStatus;
  maintenanceActive: boolean;
  maintenanceMode: string;
  lastCheckedAtIso: string | null;
  lastCheckedAtMs: number | null;
  isStale: boolean;
  monitoringIntervalSeconds: number;
  retentionDays: number;
  nextRefreshAllowedAtIso: string;
  summaryCounts: {
    operational: number;
    degraded: number;
    outage: number;
    maintenance: number;
    unknown: number;
  };
  totalServices: number;
  platformUptimePercent: number | null;
  platformCoveragePercent: number;
  platformObservedSegments: number;
  platformTotalSegments: number;
  platformTimeline: TimelineSegment[];
  services: ServiceStatusView[];
  currentCriticalIncident: StatusIncidentRecord | null;
  incidents: StatusIncidentRecord[];
  alerting?: {
    configured: boolean;
    provider: string;
    triggerRule: string;
    lastAlertAtIso: string | null;
    lastAlertStatus: string | null;
  };
  catalogFreshness?: {
    lastCompletedAtIso: string | null;
    lastStatus: string;
    totalRecords: number | null;
  };
  severityRules: string;
}

export interface StatusRefreshResponse {
  refreshed: boolean;
  skippedReason: string | null;
  alertsDispatched?: number;
  overview: SystemStatusOverview;
}

export interface StatusTestAlertResponse {
  sent: boolean;
  configured: boolean;
  message: string;
}

export type TrafficRange = "1h" | "24h" | "7d" | "30d";
export type TrafficEnvironment = "production" | "staging";

export interface TrafficSummary {
  totalRequests: number;
  requestsLastMinute: number;
  avgRequestsPerMinute5m: number;
  successfulRequests: number;
  successRatePercent: number;
  clientErrorRequests: number;
  serverErrorRequests: number;
  errorRequests: number;
  errorRatePercent: number;
  serverErrorRatePercent?: number;
  clientErrorRatePercent?: number;
  unclassifiedRequests?: number;
  unclassifiedErrorRequests?: number;
  knownServiceRequests?: number;
  knownServiceClientErrorRequests?: number;
  knownServiceServerErrorRequests?: number;
  knownServiceErrorRequests?: number;
  knownServiceErrorRatePercent?: number;
  knownServiceServerErrorRatePercent?: number;
  excludedInternalRequests: number;
}

export interface TrafficStatusBreakdown {
  "2xx": number;
  "3xx": number;
  "4xx": number;
  "5xx": number;
}

export interface TrafficServiceStats {
  serviceId: string;
  label: string;
  description: string;
  requests: number;
  sharePercent: number;
  successCount: number;
  errorCount: number;
  clientErrorCount: number;
  serverErrorCount: number;
  errorRatePercent: number;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  p95IsApproximate?: boolean;
}

export interface TrafficExcludedCategory {
  categoryId: string;
  label: string;
  requests: number;
}

export interface TrafficTrendPoint {
  timestampIso: string;
  total: number;
  errorCount: number;
  byService: Record<string, number>;
}

export interface TrafficOverview {
  generatedAt: string;
  lastUpdatedAt: string | null;
  environment: TrafficEnvironment;
  localEnvironment: TrafficEnvironment;
  range: TrafficRange;
  bucketSeconds: number;
  windowStartAt: string;
  windowEndAt: string;
  trackingStartedAt: string | null;
  hasPreTrackingGap: boolean;
  isStale: boolean;
  dataAvailable: boolean;
  storageMode: "firestore_hybrid" | "firestore_remote" | "sqlite_local" | "remote_unavailable" | string;
  retentionDays: number;
  summary: TrafficSummary;
  statusBreakdown: TrafficStatusBreakdown;
  services: TrafficServiceStats[];
  excludedBreakdown: TrafficExcludedCategory[];
  trend: TrafficTrendPoint[];
  coverageNote: string;
  downloadsNote: string;
  diagnostics?: {
    pendingCloudCount?: number;
    droppedMemoryOverflow?: number;
    lastCloudError?: string | null;
    lastLocalError?: string | null;
  };
}

export type WatchRetentionRange = "7d" | "14d" | "30d" | "90d";

export interface WatchRetentionTrendPoint {
  date: string;
  weeklyQualifiedReturnWatchers: number | null;
  eligibleInstallations: number | null;
  returnWatcherRate: number | null;
  suppressed: boolean;
}

export interface WatchRetentionNorthStar {
  weeklyQualifiedReturnWatchers: number | null;
  eligibleInstallations: number | null;
  returnWatcherRate: number | null;
  trend: WatchRetentionTrendPoint[];
  qualifiedWatchPolicy: string | null;
  suppressed: boolean;
  minCohortSize: number;
}

export interface WatchRetentionCohortCell {
  count: number | null;
  rate: number | null;
  suppressed: boolean;
  mature?: boolean;
  minCohortSize: number;
}

export interface WatchRetentionCohortRow {
  cohortStartDate: string;
  cohortSize: number | null;
  suppressed?: boolean;
  d1: WatchRetentionCohortCell | null;
  d7: WatchRetentionCohortCell | null;
  d14: WatchRetentionCohortCell | null;
  d30: WatchRetentionCohortCell | null;
}

export interface WatchRetentionCohorts {
  installationCohorts: WatchRetentionCohortRow[];
  firstQualifiedWatchCohorts: WatchRetentionCohortRow[];
}

export interface WatchRetentionFunnelStage {
  id: string;
  label: string;
  count: number | null;
  conversionFromPrevious: number | null;
  conversionFromStart: number | null;
  suppressed?: boolean;
}

export interface WatchRetentionFunnelEntryPoint {
  entryPoint: string;
  label: string;
  stages: WatchRetentionFunnelStage[];
}

export interface WatchRetentionFunnel {
  stages: WatchRetentionFunnelStage[];
  byEntryPoint: WatchRetentionFunnelEntryPoint[];
}

export interface WatchRetentionLatencyPair {
  p50Ms: number | null;
  p95Ms: number | null;
  sampleCount: number;
  suppressed: boolean;
}

export interface WatchRetentionFailureCategory {
  category: string;
  label: string;
  count: number;
  shareRate: number | null;
}

export interface WatchRetentionRebuffering {
  sessionsWithRebuffer: number | null;
  rebufferEvents: number | null;
  rebufferRate: number | null;
  avgRebufferEventsPerSession: number | null;
  avgRebufferDurationMs: number | null;
}

export interface WatchRetentionFallbackStats {
  attempts: number | null;
  successes: number | null;
  successRate: number | null;
}

export interface WatchRetentionColdVsWarmBucket {
  sampleCount: number;
  suppressed: boolean;
  streamResolveP50Ms: number | null;
  playerFirstFrameP50Ms: number | null;
  playerFirstFrameP95Ms: number | null;
  successRate: number | null;
}

export interface WatchRetentionColdVsWarm {
  cold: WatchRetentionColdVsWarmBucket | null;
  warm: WatchRetentionColdVsWarmBucket | null;
}

export interface WatchRetentionBreakdownItem {
  key: string;
  label: string;
  sampleCount: number | null;
  suppressed: boolean;
  complementarySuppressed?: boolean;
  successRate: number | null;
  firstFrameP50Ms: number | null;
  firstFrameP95Ms: number | null;
  earlyExitRate: number | null;
}

export interface WatchRetentionPlaybackQuality {
  streamResolveMs: WatchRetentionLatencyPair | null;
  playerPrepareMs: WatchRetentionLatencyPair | null;
  playerFirstFrameMs: WatchRetentionLatencyPair | null;
  successRate: number | null;
  totalAttempts: number | null;
  failureCategories: WatchRetentionFailureCategory[];
  rebuffering: WatchRetentionRebuffering | null;
  earlyExitRate: number | null;
  fallbackStats: WatchRetentionFallbackStats | null;
  failedResumes: number | null;
  coldVsWarm: WatchRetentionColdVsWarm | null;
  byApiLevel: WatchRetentionBreakdownItem[];
  byAppVersion: WatchRetentionBreakdownItem[];
}

export interface WatchRetentionReactionCounts {
  likes: number;
  dislikes: number;
  dismissals: number;
  hides: number | null;
  total: number;
}

export interface WatchRetentionStrategyRow {
  strategy: string;
  label: string;
  impressions: number | null;
  opens: number | null;
  dismissals: number | null;
  playbackStarts: number | null;
  qualifiedWatches: number | null;
  completions: number | null;
  ctr: number | null;
  qualifiedWatchRate: number | null;
  suppressed: boolean;
}

export interface WatchRetentionRailRow {
  railId: string;
  label: string;
  position: string | number | null;
  impressions: number | null;
  opens: number | null;
  dismissals: number | null;
  playbackStarts: number | null;
  qualifiedWatches: number | null;
  ctr: number | null;
  qualifiedWatchRate: number | null;
  suppressed: boolean;
}

export interface WatchRetentionRecommendationQuality {
  impressions: number | null;
  opens: number | null;
  playbackStarts: number | null;
  firstFrames: number | null;
  meaningfulWatches: number | null;
  qualifiedWatches: number | null;
  completions: number | null;
  watchlistAdds: number | null;
  dismissals: number | null;
  likes: number | null;
  dislikes: number | null;
  reactionCounts: WatchRetentionReactionCounts | null;
  repeatExposureRate: number | null;
  byStrategy: WatchRetentionStrategyRow[];
  byRailPosition: WatchRetentionRailRow[];
}

export interface WatchRetentionNotificationCategoryRow {
  category: string;
  label: string;
  postedToOs: number;
  opened: number;
  actioned: number;
  dismissed: number;
  attributedQualifiedWatches: number | null;
  openRate: number | null;
  suppressed: boolean;
}

export interface WatchRetentionNotificationPolicyRow {
  policyVersion: string;
  postedToOs: number;
  opened: number;
  dismissed: number;
  suppressedCount: number;
  attributedQualifiedWatches: number | null;
  openRate: number | null;
}

export interface WatchRetentionNotificationEffectiveness {
  evaluated: number | null;
  eligible: number | null;
  suppressed: number | null;
  suppressedByReason: Array<{ reason: string; count: number }>;
  deferred: number | null;
  scheduled: number | null;
  postedToOs: number | null;
  opened: number | null;
  actioned: number | null;
  dismissed: number | null;
  attributedPlaybackStarts: number | null;
  attributedQualifiedWatches: number | null;
  returnWatchingAfterNotif: number | null;
  byCategory: WatchRetentionNotificationCategoryRow[];
  byPolicyVersion: WatchRetentionNotificationPolicyRow[];
  attentionNote: string;
}

export interface WatchRetentionWatchlistAndFollowing {
  adds: number | null;
  removes: number | null;
  watchlistToPlay: number | null;
  watchlistToPlayRate: number | null;
  inferredFollows: number | null;
  explicitFollows: number | null;
  unfollows: number | null;
  releaseRadarOpens: number | null;
  releaseRadarConversions: number | null;
  releaseRadarConversionRate: number | null;
}

export interface WatchRetentionExperimentGuardrail {
  name: string;
  value: number | null;
  threshold: number | null;
  status: "healthy" | "warning" | "breached" | "unknown" | string;
}

export interface WatchRetentionExperimentArm {
  arm: string;
  label: string;
  sampleSize: number | null;
  isHoldout: boolean;
  primaryRate: number | null;
  deltaVsHoldout: number | null;
  abandonRate: number | null;
  abandonRateSuppressed: boolean;
  suppressed: boolean;
  minCohortSize?: number;
}

export interface WatchRetentionExperimentItem {
  id: string;
  name: string;
  enabled: boolean;
  status: string;
  policyVersion: string;
  minSampleSize: number;
  totalSampleSize: number;
  primaryMetric: string;
  guardrails: WatchRetentionExperimentGuardrail[];
  arms: WatchRetentionExperimentArm[];
}

export interface WatchRetentionExperimentsResponse {
  generatedAt: string | null;
  items: WatchRetentionExperimentItem[];
}

export interface WatchRetentionDataQuality {
  storageBackend: string | null;
  storageBackendLabel: string;
  ttlPolicyConfirmed: boolean | null;
  lastPrunedAtMs: number | null;
  minCohortSize: number;
  snapshotFreshnessSec: number | null;
  stale: boolean;
  notes: string[];
}

export interface WatchRetentionOverview {
  range: WatchRetentionRange;
  generatedAt: string | null;
  northStar: WatchRetentionNorthStar | null;
  cohorts: WatchRetentionCohorts;
  watchFunnel: WatchRetentionFunnel | null;
  playbackQuality: WatchRetentionPlaybackQuality | null;
  recommendationQuality: WatchRetentionRecommendationQuality | null;
  notificationEffectiveness: WatchRetentionNotificationEffectiveness | null;
  watchlistAndFollowing: WatchRetentionWatchlistAndFollowing | null;
  experiments: { items: WatchRetentionExperimentItem[] } | null;
  dataQuality: WatchRetentionDataQuality;
}
