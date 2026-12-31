export interface AnalyticsControlBadge {
  label: string;
  tone: "success" | "warning" | "accent";
}

export interface AnalyticsControlPresentation {
  publishedEnabled: boolean;
  draftEnabled: boolean;
  isDirty: boolean;
  liveBadge: AnalyticsControlBadge;
  draftBadge: AnalyticsControlBadge | null;
  actionButtonLabel: string;
  pendingExplanation: string | null;
}

export function resolveAnalyticsControlPresentation(params: {
  publishedCollectionEnabled: boolean;
  draftCollectionEnabled: boolean;
  publishedPausedReason?: string | null;
  draftPausedReason?: string | null;
}): AnalyticsControlPresentation {
  const publishedEnabled = Boolean(params.publishedCollectionEnabled);
  const draftEnabled = Boolean(params.draftCollectionEnabled);
  const pubReason = params.publishedPausedReason ?? "";
  const draftReason = params.draftPausedReason ?? "";
  const modeChanged = publishedEnabled !== draftEnabled;
  const isDirty = modeChanged || pubReason !== draftReason;

  const liveBadge: AnalyticsControlBadge = publishedEnabled
    ? { label: "Live: Collecting by default", tone: "success" }
    : { label: "Live: Paused globally", tone: "warning" };

  let draftBadge: AnalyticsControlBadge | null = null;
  let pendingExplanation: string | null = null;
  if (isDirty) {
    if (!draftEnabled && publishedEnabled) {
      draftBadge = { label: "Unpublished draft: Pause queued", tone: "accent" };
      pendingExplanation =
        "Collection is still active live. Publish Changes to pause new analytics ingestion globally.";
    } else if (draftEnabled && !publishedEnabled) {
      draftBadge = { label: "Unpublished draft: Resume queued", tone: "accent" };
      pendingExplanation =
        "Collection is still paused live. Publish Changes to resume built-in analytics collection.";
    } else {
      draftBadge = { label: "Unpublished draft edits", tone: "accent" };
      pendingExplanation = "Publish Changes to apply your updated pause reason to live settings.";
    }
  }

  return {
    publishedEnabled,
    draftEnabled,
    isDirty,
    liveBadge,
    draftBadge,
    actionButtonLabel: draftEnabled
      ? "Emergency Pause Collection (Draft)"
      : "Resume Built-in Collection (Draft)",
    pendingExplanation,
  };
}

/**
 * Resolves the target 7-day page index when daily installs data arrives for a range.
 * Only honors a pending step-back when it matches the active range, and clears it otherwise.
 */
export function resolveInitialChartPageIndex<R extends string>(params: {
  range: R;
  totalPages: number;
  pendingStepBackRange: R | null;
}): {
  targetIndex: number;
  shouldStepBack: boolean;
  nextPendingStepBackRange: R | null;
} {
  const { range, totalPages, pendingStepBackRange } = params;
  if (totalPages <= 0) {
    return {
      targetIndex: 0,
      shouldStepBack: false,
      nextPendingStepBackRange: pendingStepBackRange === range ? pendingStepBackRange : null,
    };
  }
  const shouldStepBack = pendingStepBackRange === range && totalPages >= 2;
  return {
    targetIndex: shouldStepBack ? totalPages - 2 : totalPages - 1,
    shouldStepBack,
    nextPendingStepBackRange: null,
  };
}
