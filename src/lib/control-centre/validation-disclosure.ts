export type EiSubTab = "operations" | "pipeline" | "routing";

export interface ValidationFocusRequest {
  field: string;
  seq: number;
}

export const EI_ADVANCED_ROUTING_FIELDS = [
  "intelligence.maxRetriesPerModel",
  "intelligence.circuitFailureThreshold",
  "intelligence.circuitCooldownSec",
  "intelligence.projectQuotaCooldownSec",
  "intelligence.decision1FitConfidenceMin",
  "intelligence.decision1ClassificationConfidenceMin",
] as const;

const EI_ADVANCED_ROUTING_FIELD_SET = new Set<string>(EI_ADVANCED_ROUTING_FIELDS);

export function isEiAdvancedRoutingField(field: string): boolean {
  return EI_ADVANCED_ROUTING_FIELD_SET.has(field);
}

export function getEiTabForField(field: string): EiSubTab | null {
  if (field === "intelligence.pausedReason" || field === "intelligence.globalPaused") {
    return "operations";
  }
  if (
    field.startsWith("intelligence.homepageComposition") ||
    field.startsWith("intelligence.userUnderstanding") ||
    field.startsWith("intelligence.catalog") ||
    field.startsWith("intelligence.streamVerification") ||
    field.startsWith("intelligence.eiV3") ||
    field.startsWith("intelligence.semanticRetrieval") ||
    field.startsWith("intelligence.geminiCatalogEnrichment") ||
    field.startsWith("intelligence.allowUnknownStreamStatus") ||
    field.startsWith("intelligence.embedding") ||
    field.startsWith("intelligence.maxComposeRefreshes") ||
    field.startsWith("intelligence.metadataFreshness") ||
    field.startsWith("intelligence.hydration")
  ) {
    return "pipeline";
  }
  if (
    field.startsWith("intelligence.dailyToken") ||
    field.startsWith("intelligence.monthlyCost") ||
    field.startsWith("intelligence.maxRetries") ||
    field.startsWith("intelligence.circuit") ||
    field.startsWith("intelligence.projectQuota") ||
    field.startsWith("intelligence.decision1") ||
    field.startsWith("intelligence.disabledModels") ||
    field.startsWith("intelligence.taskRoutes")
  ) {
    return "routing";
  }
  return null;
}

export function hasEiAdvancedRoutingError(fieldErrors: Record<string, string>): boolean {
  return EI_ADVANCED_ROUTING_FIELDS.some((field) => Boolean(fieldErrors[field]));
}

export function countEiTabErrors(fieldErrors: Record<string, string>): {
  operations: number;
  pipeline: number;
  routing: number;
} {
  let operations = 0;
  let pipeline = 0;
  let routing = 0;
  for (const key of Object.keys(fieldErrors)) {
    if (!fieldErrors[key]) continue;
    const tab = getEiTabForField(key);
    if (tab === "operations") operations += 1;
    else if (tab === "pipeline") pipeline += 1;
    else if (tab === "routing") routing += 1;
  }
  return { operations, pipeline, routing };
}

export function getEiErrorSignature(fieldErrors: Record<string, string>): string {
  return Object.keys(fieldErrors)
    .filter((key) => Boolean(fieldErrors[key]) && getEiTabForField(key) !== null)
    .sort()
    .join("|");
}

function getFirstEiErrorTab(fieldErrors: Record<string, string>): EiSubTab | null {
  const counts = countEiTabErrors(fieldErrors);
  if (counts.operations > 0) return "operations";
  if (counts.pipeline > 0) return "pipeline";
  if (counts.routing > 0) return "routing";
  return null;
}

export interface EiValidationUiState {
  tab: EiSubTab;
  advancedRoutingOpen: boolean;
  lastErrorSig: string;
  lastFocusSeq: number | null;
}

export function createInitialEiValidationUiState(
  fieldErrors: Record<string, string>,
  focusRequest?: ValidationFocusRequest | null
): EiValidationUiState {
  const errorSig = getEiErrorSignature(fieldErrors);
  const focusTab = focusRequest ? getEiTabForField(focusRequest.field) : null;
  const focusIsAdvanced = focusRequest ? isEiAdvancedRoutingField(focusRequest.field) : false;
  const firstErrorTab = getFirstEiErrorTab(fieldErrors);
  return {
    tab: focusTab ?? firstErrorTab ?? "operations",
    advancedRoutingOpen: focusIsAdvanced || hasEiAdvancedRoutingError(fieldErrors),
    lastErrorSig: errorSig,
    lastFocusSeq: focusRequest?.seq ?? null,
  };
}

export function reconcileEiValidationUiState(
  prev: EiValidationUiState,
  fieldErrors: Record<string, string>,
  focusRequest?: ValidationFocusRequest | null
): EiValidationUiState {
  const errorSig = getEiErrorSignature(fieldErrors);
  const focusSeq = focusRequest?.seq ?? null;
  const focusChanged = focusSeq !== null && focusSeq !== prev.lastFocusSeq;
  const errorSigChanged = errorSig !== prev.lastErrorSig;

  if (!focusChanged && !errorSigChanged) {
    return prev;
  }

  let nextTab = prev.tab;
  let nextAdvancedOpen = prev.advancedRoutingOpen;

  if (errorSigChanged && errorSig !== "") {
    const firstErrorTab = getFirstEiErrorTab(fieldErrors);
    if (firstErrorTab !== null) {
      nextTab = firstErrorTab;
    }
    if (hasEiAdvancedRoutingError(fieldErrors)) {
      nextAdvancedOpen = true;
    }
  }

  if (focusChanged && focusRequest) {
    const focusTab = getEiTabForField(focusRequest.field);
    if (focusTab !== null) {
      nextTab = focusTab;
    }
    if (isEiAdvancedRoutingField(focusRequest.field)) {
      nextAdvancedOpen = true;
    }
  }

  return {
    tab: nextTab,
    advancedRoutingOpen: nextAdvancedOpen,
    lastErrorSig: errorSig,
    lastFocusSeq: focusSeq,
  };
}

export function setEiValidationTab(
  prev: EiValidationUiState,
  tab: EiSubTab
): EiValidationUiState {
  if (prev.tab === tab) return prev;
  return { ...prev, tab };
}

export function setEiAdvancedRoutingOpen(
  prev: EiValidationUiState,
  open: boolean
): EiValidationUiState {
  if (prev.advancedRoutingOpen === open) return prev;
  return { ...prev, advancedRoutingOpen: open };
}

export interface VersionMessageDisclosureState {
  open: boolean;
  hadError: boolean;
  lastFocusSeq: number | null;
}

export function createInitialVersionMessageDisclosureState(
  fieldErrors: Record<string, string>,
  focusRequest?: ValidationFocusRequest | null
): VersionMessageDisclosureState {
  const hadError = Boolean(fieldErrors["versionPolicy.updateMessage"]);
  return {
    open: hadError || focusRequest?.field === "versionPolicy.updateMessage",
    hadError,
    lastFocusSeq: focusRequest?.seq ?? null,
  };
}

export function reconcileVersionMessageDisclosureState(
  prev: VersionMessageDisclosureState,
  fieldErrors: Record<string, string>,
  focusRequest?: ValidationFocusRequest | null
): VersionMessageDisclosureState {
  const hadError = Boolean(fieldErrors["versionPolicy.updateMessage"]);
  const focusSeq = focusRequest?.seq ?? null;
  const focused = focusSeq !== null && focusSeq !== prev.lastFocusSeq &&
    focusRequest?.field === "versionPolicy.updateMessage";
  if (hadError === prev.hadError && focusSeq === prev.lastFocusSeq) return prev;
  return { open: prev.open || (hadError && !prev.hadError) || focused, hadError, lastFocusSeq: focusSeq };
}

const MAINTENANCE_ANNOUNCEMENT_DISCLOSURE_FIELD_RE =
  /^announcements\[(\d+)\](?:\.(title|actionLabel|actionDestination|dismissible|minVersionCode|maxVersionCode))?$/;

export function parseMaintenanceAnnouncementDisclosureIndex(field: string): number | null {
  const match = MAINTENANCE_ANNOUNCEMENT_DISCLOSURE_FIELD_RE.exec(field);
  if (!match) return null;
  const idx = Number.parseInt(match[1], 10);
  return Number.isInteger(idx) && idx >= 0 ? idx : null;
}

export function hasMaintenanceAnnouncementDisclosureError(
  fieldErrors: Record<string, string>,
  idx: number
): boolean {
  return Boolean(
    fieldErrors[`announcements[${idx}]`] ||
      fieldErrors[`announcements[${idx}].title`] ||
      fieldErrors[`announcements[${idx}].actionLabel`] ||
      fieldErrors[`announcements[${idx}].actionDestination`] ||
      fieldErrors[`announcements[${idx}].dismissible`] ||
      fieldErrors[`announcements[${idx}].minVersionCode`] ||
      fieldErrors[`announcements[${idx}].maxVersionCode`]
  );
}

export function getMaintenanceDisclosureErrorSignature(
  fieldErrors: Record<string, string>
): string {
  return Object.keys(fieldErrors)
    .filter(
      (key) =>
        Boolean(fieldErrors[key]) &&
        parseMaintenanceAnnouncementDisclosureIndex(key) !== null
    )
    .sort()
    .join("|");
}

export interface MaintenanceAnnouncementSummary {
  id: string;
  minVersionCode: number;
  maxVersionCode: number;
}

export interface MaintenanceDisclosureState {
  openById: Record<string, boolean>;
  lastErrorSig: string;
  lastFocusSeq: number | null;
}

export function createInitialMaintenanceDisclosureState(
  announcements: readonly MaintenanceAnnouncementSummary[],
  fieldErrors: Record<string, string>,
  focusRequest?: ValidationFocusRequest | null
): MaintenanceDisclosureState {
  const focusedIdx = focusRequest
    ? parseMaintenanceAnnouncementDisclosureIndex(focusRequest.field)
    : null;
  const openById: Record<string, boolean> = {};
  for (let idx = 0; idx < announcements.length; idx += 1) {
    const ann = announcements[idx];
    const hasError = hasMaintenanceAnnouncementDisclosureError(fieldErrors, idx);
    openById[ann.id] =
      focusedIdx === idx ||
      hasError ||
      ann.minVersionCode > 0 ||
      ann.maxVersionCode > 0;
  }
  return {
    openById,
    lastErrorSig: getMaintenanceDisclosureErrorSignature(fieldErrors),
    lastFocusSeq: focusRequest?.seq ?? null,
  };
}

export function reconcileMaintenanceDisclosureState(
  prev: MaintenanceDisclosureState,
  announcements: readonly MaintenanceAnnouncementSummary[],
  fieldErrors: Record<string, string>,
  focusRequest?: ValidationFocusRequest | null
): MaintenanceDisclosureState {
  const errorSig = getMaintenanceDisclosureErrorSignature(fieldErrors);
  const focusSeq = focusRequest?.seq ?? null;
  const focusChanged = focusSeq !== null && focusSeq !== prev.lastFocusSeq;
  const errorSigChanged = errorSig !== prev.lastErrorSig;

  if (!focusChanged && !errorSigChanged) {
    return prev;
  }

  const openById: Record<string, boolean> = { ...prev.openById };

  if (errorSigChanged && errorSig !== "") {
    for (let idx = 0; idx < announcements.length; idx += 1) {
      const ann = announcements[idx];
      if (hasMaintenanceAnnouncementDisclosureError(fieldErrors, idx)) {
        openById[ann.id] = true;
      }
    }
  }

  if (focusChanged && focusRequest) {
    const focusedIdx = parseMaintenanceAnnouncementDisclosureIndex(focusRequest.field);
    if (focusedIdx !== null && announcements[focusedIdx]) {
      openById[announcements[focusedIdx].id] = true;
    }
  }

  return {
    openById,
    lastErrorSig: errorSig,
    lastFocusSeq: focusSeq,
  };
}

export function isMaintenanceAnnouncementDisclosureOpen(
  state: MaintenanceDisclosureState,
  announcement: MaintenanceAnnouncementSummary,
  hasDisclosureError: boolean
): boolean {
  const stored = state.openById[announcement.id];
  if (stored !== undefined) {
    return stored;
  }
  return (
    hasDisclosureError ||
    announcement.minVersionCode > 0 ||
    announcement.maxVersionCode > 0
  );
}

export function setMaintenanceAnnouncementDisclosureOpen(
  prev: MaintenanceDisclosureState,
  announcementId: string,
  open: boolean
): MaintenanceDisclosureState {
  if (prev.openById[announcementId] === open) {
    return prev;
  }
  return {
    ...prev,
    openById: {
      ...prev.openById,
      [announcementId]: open,
    },
  };
}
