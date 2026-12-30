import type { ValidationErrorItem } from "@/lib/control-centre/types";

export type AdminSectionId =
  | "overview"
  | "status"
  | "traffic"
  | "analytics"
  | "watch-retention"
  | "intelligence"
  | "notifications"
  | "application"
  | "features"
  | "festive"
  | "maintenance"
  | "ui"
  | "version"
  | "history"
  | "audit"
  | "settings";

export interface NormalizedAdminError {
  status: number;
  code: string;
  message: string;
  validationErrors: ValidationErrorItem[];
  isConflict: boolean;
  isAuthError: boolean;
  isQuotaError?: boolean;
  retryAfterSeconds?: number;
}

export function parseRetryAfterSeconds(headerValue: string | null | undefined): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;
  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    return Number.isFinite(secs) && secs > 0 ? Math.min(3600, secs) : undefined;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const deltaSecs = Math.ceil((dateMs - Date.now()) / 1000);
    return deltaSecs > 0 ? Math.min(3600, deltaSecs) : undefined;
  }
  return undefined;
}

export function computePollBackoffDelayMs(
  err: Pick<NormalizedAdminError, "status" | "isQuotaError" | "retryAfterSeconds">,
  consecutiveFailures: number
): number {
  const shouldBackoff =
    err.status === 429 ||
    err.status === 502 ||
    err.status === 503 ||
    err.status === 504 ||
    Boolean(err.isQuotaError);
  if (!shouldBackoff) return 0;
  const retryMs =
    typeof err.retryAfterSeconds === "number" &&
    Number.isFinite(err.retryAfterSeconds) &&
    err.retryAfterSeconds > 0
      ? err.retryAfterSeconds * 1000
      : 0;
  const safeFailures = Number.isFinite(consecutiveFailures) ? consecutiveFailures : 0;
  const expStep = Math.max(0, Math.min(4, Math.floor(safeFailures)));
  const expMs = Math.min(300_000, 15_000 * 2 ** expStep);
  return Math.max(retryMs, expMs);
}

export interface DescribedValidationIssue {
  field: string;
  section: AdminSectionId;
  sectionLabel: string;
  fieldLabel: string;
  message: string;
  fixHint: string;
}

function safeStringifyValue(val: unknown): string {
  if (typeof val === "string") return val.trim();
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  if (Array.isArray(val)) {
    return val.map(safeStringifyValue).filter(Boolean).join("; ");
  }
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (typeof obj.message === "string" && obj.message.trim()) return obj.message.trim();
    if (typeof obj.msg === "string" && obj.msg.trim()) return obj.msg.trim();
    if (typeof obj.detail === "string" && obj.detail.trim()) return obj.detail.trim();
    if (typeof obj.error === "string" && obj.error.trim()) return obj.error.trim();
  }
  return "";
}

function normalizeIndexedFieldPath(raw: string): string {
  return raw.replace(/\.(\d+)(?=\.|$)/g, "[$1]");
}

function extractValidationArray(rawErrors: unknown): ValidationErrorItem[] {
  if (!Array.isArray(rawErrors)) return [];
  const items: ValidationErrorItem[] = [];
  for (const entry of rawErrors) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    let field = "$";
    if (typeof rec.field === "string" && rec.field.trim()) {
      field = normalizeIndexedFieldPath(rec.field.trim());
    } else if (Array.isArray(rec.loc)) {
      const joined = rec.loc
        .filter((part) => part !== "body")
        .map((part) => String(part))
        .join(".");
      if (joined) field = normalizeIndexedFieldPath(joined);
    }
    const message =
      (typeof rec.message === "string" && rec.message.trim()) ||
      (typeof rec.msg === "string" && rec.msg.trim()) ||
      "Invalid value.";
    items.push({ field, message });
  }
  return items;
}

export function normalizeAdminApiError(
  status: number,
  payload: unknown,
  fallbackMessage?: string,
  retryAfterHeader?: string | null
): NormalizedAdminError {
  let code = `http_${status || 0}`;
  let message = "";
  let validationErrors: ValidationErrorItem[] = [];
  let retryAfterSeconds = parseRetryAfterSeconds(retryAfterHeader);

  if (typeof payload === "string") {
    message = payload.trim();
  } else if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const detail = obj.detail;
    if (
      retryAfterSeconds === undefined &&
      typeof obj.retry_after_seconds === "number" &&
      Number.isFinite(obj.retry_after_seconds) &&
      obj.retry_after_seconds > 0
    ) {
      retryAfterSeconds = Math.min(3600, Math.ceil(obj.retry_after_seconds));
    }

    if (typeof detail === "string") {
      message = detail.trim();
    } else if (Array.isArray(detail)) {
      validationErrors = extractValidationArray(detail);
      if (validationErrors.length > 0) {
        code = "validation_error";
        message =
          validationErrors.length === 1
            ? `${describeValidationIssue(validationErrors[0]).fieldLabel}: ${validationErrors[0].message}`
            : `Validation failed on ${validationErrors.length} fields. Review the highlighted items below.`;
      }
    } else if (detail && typeof detail === "object") {
      const detailObj = detail as Record<string, unknown>;
      if (typeof detailObj.code === "string" && detailObj.code.trim()) {
        code = detailObj.code.trim();
      }
      if (
        retryAfterSeconds === undefined &&
        typeof detailObj.retry_after_seconds === "number" &&
        Number.isFinite(detailObj.retry_after_seconds) &&
        detailObj.retry_after_seconds > 0
      ) {
        retryAfterSeconds = Math.min(3600, Math.ceil(detailObj.retry_after_seconds));
      }
      validationErrors = extractValidationArray(detailObj.errors);
      if (typeof detailObj.message === "string" && detailObj.message.trim()) {
        message = detailObj.message.trim();
      } else if (validationErrors.length > 0) {
        message =
          validationErrors.length === 1
            ? `${describeValidationIssue(validationErrors[0]).fieldLabel}: ${validationErrors[0].message}`
            : `Configuration validation failed with ${validationErrors.length} issues.`;
      } else {
        message = safeStringifyValue(detailObj);
      }
    }

    if (!message && typeof obj.message === "string") {
      message = obj.message.trim();
    }
    if (!message && Array.isArray(obj.errors)) {
      validationErrors = extractValidationArray(obj.errors);
    }
  }

  const isGenericServerErrorText =
    status >= 500 &&
    typeof message === "string" &&
    message.trim().toLowerCase() === "internal server error";

  if (!message || message === "[object Object]" || isGenericServerErrorText) {
    if (status === 401) {
      message = "Your administrator session has expired. Please sign in again.";
    } else if (status === 403) {
      message = "Your account does not have administrator permissions for this action.";
    } else if (status === 409) {
      message =
        "Another administrator published a newer revision while you were editing. Reload the latest configuration before publishing.";
    } else if (status === 422) {
      message = "The configuration contains invalid fields. Review the highlighted errors below.";
    } else if (status === 429) {
      message = "Too many requests right now. Please wait a moment before refreshing.";
    } else if (status >= 500) {
      message =
        "The Control Plane backend encountered an unexpected server error. Live settings were not modified and your local draft is preserved.";
    } else if (fallbackMessage) {
      message = fallbackMessage;
    } else {
      message = `Request failed (${status || "network error"}).`;
    }
  }

  return {
    status,
    code,
    message,
    validationErrors,
    isConflict: status === 409,
    isAuthError: status === 401 || status === 403,
    isQuotaError:
      status === 429 ||
      code === "firestore_quota_exceeded" ||
      code === "firestore_rate_limited",
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

export function normalizeThrownError(err: unknown, fallback = "Operation failed."): NormalizedAdminError {
  if (err && typeof err === "object" && "normalized" in err) {
    return (err as { normalized: NormalizedAdminError }).normalized;
  }
  if (err instanceof Error) {
    const clean = err.message && err.message !== "[object Object]" ? err.message : fallback;
    return {
      status: 0,
      code: "client_error",
      message: clean,
      validationErrors: [],
      isConflict: false,
      isAuthError: false,
    };
  }
  return {
    status: 0,
    code: "unknown_error",
    message: safeStringifyValue(err) || fallback,
    validationErrors: [],
    isConflict: false,
    isAuthError: false,
  };
}

export function describeValidationIssue(err: ValidationErrorItem): DescribedValidationIssue {
  const field = normalizeIndexedFieldPath((err.field || "$").trim());
  const msg = err.message || "Invalid value.";

  if (field.startsWith("maintenance")) {
    let fieldLabel = "Maintenance Controls";
    let fixHint = "Review status mode and notice message.";
    if (field === "maintenance.mode") {
      fieldLabel = "Service Status Mode";
      fixHint = "Select Partial or Full Maintenance to activate, or choose Normal Operation to disable.";
    } else if (field === "maintenance.message") {
      fieldLabel = "Status Strip Message";
      fixHint = "Enter plain text under 600 characters with no HTML/script tags.";
    } else if (field === "maintenance.starts_at") {
      fieldLabel = "Maintenance Start Time";
      fixHint = "Use a valid ISO-8601 UTC timestamp before the end time.";
    } else if (field === "maintenance.ends_at") {
      fieldLabel = "Maintenance End Time";
      fixHint = "Use a valid ISO-8601 UTC timestamp after the start time.";
    }
    return {
      field,
      section: "maintenance",
      sectionLabel: "Maintenance & Notices",
      fieldLabel,
      message: msg,
      fixHint,
    };
  }

  if (field.startsWith("announcements")) {
    const match = field.match(/^announcements\[(\d+)\]\.?(.+)?$/);
    const indexLabel = match ? `Notice #${Number(match[1]) + 1}` : "Notices";
    const subField = match?.[2] || "";
    const subLabelMap: Record<string, string> = {
      id: "ID",
      title: "Optional Title",
      message: "Message",
      actionDestination: "Button Destination",
      minVersionCode: "Minimum Version Code",
      maxVersionCode: "Maximum Version Code",
      starts_at: "Start Time",
      ends_at: "End Time",
    };
    const fieldLabel = subLabelMap[subField] ? `${indexLabel} → ${subLabelMap[subField]}` : indexLabel;
    const fixHint =
      subField === "actionDestination"
        ? "Use an allowlisted app screen (home, inbox, movies, profile, downloads, collections, archive, assistant, settings) or a valid https:// URL."
        : subField === "minVersionCode"
        ? "Ensure Minimum Version Code does not exceed Maximum Version Code."
        : subField === "starts_at" || subField === "ends_at"
        ? "Ensure valid ISO-8601 UTC timestamps with end time after start time."
        : "Provide a valid plain-text message and at least one screen.";
    return {
      field,
      section: "maintenance",
      sectionLabel: "Maintenance & Notices",
      fieldLabel,
      message: msg,
      fixHint,
    };
  }

  if (field.startsWith("versionPolicy")) {
    const sub = field.replace(/^versionPolicy\.?/, "");
    const labelMap: Record<string, string> = {
      minimumSupportedVersionCode: "Minimum Supported Version Code",
      minimumSupportedTag: "Minimum Supported Release Tag",
      recommendedVersionCode: "Recommended Version Code",
      enforcementEnabled: "Enforce Minimum Version",
      enforcementMode: "Rollout Enforcement Mode",
      recommendedTag: "Recommended Release Tag",
      updateMessage: "Update Prompt Message",
    };
    const fieldLabel = labelMap[sub] || "Version & Release Policy";
    const fixHint =
      sub === "minimumSupportedVersionCode" || sub === "enforcementMode"
        ? "Choose a minimum supported release (> 0) for Monitor/Enforce modes and keep it <= the Recommended release."
        : "Verify version selections are valid and text contains no HTML/script tags.";
    return {
      field,
      section: "version",
      sectionLabel: "App Version Rules",
      fieldLabel,
      message: msg,
      fixHint,
    };
  }

  if (field.startsWith("analytics")) {
    const sub = field.replace(/^analytics\.?/, "");
    return {
      field,
      section: "analytics",
      sectionLabel: "Analytics & Data Collection",
      fieldLabel: sub === "pausedReason" ? "Pause Reason" : "Global Collection Status",
      message: msg,
      fixHint: "Keep any pause reason under 240 characters with plain text only.",
    };
  }

  if (field.startsWith("festiveExperience")) {
    const sub = field.replace(/^festiveExperience\.?/, "");
    const labelMap: Record<string, string> = {
      "winterAtmosphere.snowIntensity": "Snowfall Intensity",
      "winterAtmosphere.startMonthDay": "Winter Atmosphere Start Date",
      "winterAtmosphere.endMonthDay": "Winter Atmosphere End Date",
      "christmas.startMonthDay": "Christmas Start Date",
      "christmas.endMonthDay": "Christmas End Date",
      "christmas.greetingText": "Christmas Header Greeting",
      "christmas.greetingStartMonthDay": "Greeting Start Date",
      "christmas.greetingEndMonthDay": "Greeting End Date",
      "christmas.modal.headline": "Christmas Modal Headline",
      "christmas.modal.message": "Christmas Modal Message",
      "newYear.countdown.leadDays": "Countdown Lead Days",
      "newYear.countdown.headerRotationIntervalSeconds": "Header Rotation Interval",
      "newYear.celebration.headlineLine1": "New Year Headline Line 1",
      "newYear.celebration.headlineLine2": "New Year Headline Line 2",
      "newYear.celebration.message": "New Year Celebration Message",
      "newYear.celebration.fireworksIntensity": "Fireworks Intensity",
    };
    const fieldLabel = labelMap[sub] || "Festive Experience";
    const fixHint = sub.includes("MonthDay")
      ? "Enter a valid calendar date in MM-DD format (e.g., 12-18 or 01-01)."
      : sub.includes("Intensity")
      ? "Keep intensity between 0 and 100."
      : "Use plain text without HTML/script tags and keep values within allowed limits.";
    return {
      field,
      section: "festive",
      sectionLabel: "Festive Experience",
      fieldLabel,
      message: msg,
      fixHint,
    };
  }

  if (field.startsWith("notifications")) {
    return {
      field,
      section: "notifications",
      sectionLabel: "Notification Intelligence",
      fieldLabel: field === "notifications.pausedReason" ? "Pause Reason" : "Notification Policy",
      message: msg,
      fixHint: "Use caps, spacing, and thresholds within the allowed ranges and a plain-text pause reason.",
    };
  }

  if (field.startsWith("intelligence")) {
    const sub = field.replace(/^intelligence\.?/, "");
    const labelMap: Record<string, string> = {
      globalPaused: "Gateway Kill Switch",
      pausedReason: "Gateway Pause Reason",
      disabledModels: "Disabled Models",
      dailyTokenBudget: "Daily Token Budget",
      monthlyCostBudgetUsd: "Monthly Cost Budget (USD)",
      maxRetriesPerModel: "Max Retries Per Model",
      circuitFailureThreshold: "Circuit Breaker Threshold",
      circuitCooldownSec: "Circuit Breaker Cooldown (s)",
      projectQuotaCooldownSec: "Quota Cooldown (s)",
      decision1FitConfidenceMin: "Recommendation Fit Confidence Min",
      decision1ClassificationConfidenceMin: "Catalog Classification Confidence Min",
      eiV3Enabled: "Experience Intelligence 3.0 Cloud Engine",
      userUnderstandingRefreshIntervalSec: "User Understanding Refresh Interval (s)",
      userUnderstandingMinSignalsForRefresh: "Min Signals for Understanding Refresh",
      homepageCompositionTtlSec: "Homepage Composition TTL (s)",
      homepageCompositionStaleMaxSec: "Homepage Composition Stale Max (s)",
      catalogIndexingEnabled: "Unified Catalog Indexing",
      semanticRetrievalEnabled: "Semantic Vector Retrieval",
      embeddingDimensionality: "Embedding Dimensionality",
      maxComposeRefreshesPerUserPerHour: "Max Compose Refreshes / User / Hour",
      catalogSweepPagesPerInvocation: "Catalog Sweep Pages / Sync",
      catalogRefreshIntervalSec: "Catalog Refresh Interval (s)",
      metadataFreshnessTtlSec: "Metadata Freshness TTL (s)",
      hydrationMaxItemsPerInvocation: "Hydration Max Items / Sync",
      geminiCatalogEnrichmentEnabled: "Gemini Catalog Enrichment",
      catalogEnrichmentMaxPerInvocation: "Enrichment Max Items / Sync",
      catalogEnrichmentMinPopularity: "Enrichment Min Popularity",
      catalogWebSearchGroundingEnabled: "Catalog Web Grounding",
      embeddingMaxPerInvocation: "Embedding Max Items / Sync",
      streamVerificationEnabled: "Stream Availability Verification",
      streamVerificationCronBudget: "Stream Verification Cron Budget",
      allowUnknownStreamStatusInRecommendations: "Allow Unverified Streams in Recommendations",
    };
    const fieldLabel = labelMap[sub] || (sub.startsWith("taskRoutes") ? "Task Model Routing" : "EI 3.0 & Model Gateway");
    return {
      field,
      section: "intelligence",
      sectionLabel: "EI 3.0 & Model Gateway",
      fieldLabel,
      message: msg,
      fixHint: "Verify model names, numeric budgets, EI 3.0 intervals/thresholds, and plain-text pause reason.",
    };
  }

  if (field.startsWith("ui")) {
    const slideMatch = field.match(/^ui\.components\[(\d+)\]\.slides\[(\d+)\]\.?(.+)?$/);
    if (slideMatch) {
      const slideLabel = `Hero Slide #${Number(slideMatch[2]) + 1}`;
      const slideSub = slideMatch[3] || "";
      const slideMap: Record<string, string> = {
        imageUrl: "Graphic",
        heading: "Heading",
        subtitle: "Subtitle",
        actionDestination: "Button Destination",
      };
      return {
        field,
        section: "ui",
        sectionLabel: "Watch Tab Layout",
        fieldLabel: slideMap[slideSub] ? `${slideLabel} → ${slideMap[slideSub]}` : slideLabel,
        message: msg,
        fixHint: "Add an uploaded graphic or heading and use an allowlisted screen or https:// URL.",
      };
    }

    const match = field.match(/^ui\.components\[(\d+)\]\.?(.+)?$/);
    const compLabel = match ? `Watch Tab Block #${Number(match[1]) + 1}` : "Watch Tab Layout";
    const subField = match?.[2] || "";
    const subLabelMap: Record<string, string> = {
      id: "ID",
      title: "Heading",
      subtitle: "Subtitle",
      actionDestination: "Button Destination",
      minVersionCode: "Minimum Version Code",
      maxVersionCode: "Maximum Version Code",
      order: "Display Order",
      maxItems: "Max Items",
      autoAdvanceMs: "Slide Timing",
    };
    const fieldLabel = subLabelMap[subField] ? `${compLabel} → ${subLabelMap[subField]}` : compLabel;
    const fixHint =
      subField === "actionDestination"
        ? "Choose an allowlisted screen name or a valid https:// URL."
        : subField === "title"
        ? "Provide a non-empty plain-text heading."
        : "Check Watch Tab Layout settings and keep at most one Featured Card active.";
    return {
      field,
      section: "ui",
      sectionLabel: "Watch Tab Layout",
      fieldLabel,
      message: msg,
      fixHint,
    };
  }

  if (field.startsWith("features")) {
    return {
      field,
      section: "features",
      sectionLabel: "Feature Management",
      fieldLabel: "Feature Flags",
      message: msg,
      fixHint: "Only allowlisted feature keys supported by Laterbox can be configured.",
    };
  }

  return {
    field,
    section: "application",
    sectionLabel: "Application Settings",
    fieldLabel:
      field === "general.minRefreshIntervalSeconds"
        ? "Minimum Refresh Interval"
        : field === "general.staleCacheMaxAgeSeconds"
        ? "Stale Cache Max Age"
        : field === "expiresAt"
        ? "Expiry Timestamp"
        : field,
    message: msg,
    fixHint: "Use valid numeric bounds (15–86400s refresh, 300–2592000s stale cache) and valid ISO-8601 UTC timestamps.",
  };
}
