import type { NotificationSuppressionGroup } from "./types.ts";

export const NOTIFICATION_DOMAIN_LABELS: Record<string, string> = {
  movies_tv: "Watch Tab",
  inbox: "Inbox & Links",
  inbox_digest: "Inbox & Digest",
  collections: "Collections",
  downloads: "Downloads",
  reminders: "Reminders",
  system: "System & Alerts",
};

export const NOTIFICATION_SUPPRESSION_LABELS: Record<string, string> = {
  fatigue_cap: "Fatigue limit",
  daily_cap: "Daily cap reached",
  category_daily_cap: "Category daily cap",
  spacing_cooldown: "Too soon after last",
  category_spacing_cooldown: "Category spacing cooldown",
  global_anti_burst: "Global anti-burst limit",
  entity_cooldown: "Title cooldown",
  quiet_hours: "Quiet hours",
  low_relevance: "Low relevance",
  already_completed: "Already completed",
  muted_or_hidden: "Muted or hidden",
  permission_denied: "OS permission off",
  os_permission_denied: "OS permission denied",
  channel_disabled: "Channel disabled",
  user_toggle_disabled: "User toggle off",
  admin_disabled: "Admin disabled",
  missing_push_token: "Missing push token",
  global_paused: "Globally paused",
  feature_disabled: "Feature disabled",
  domain_disabled: "Domain disabled",
  timing_deferred: "Deferred for better time",
  candidate_expired: "Candidate expired",
  duplicate_recent: "Duplicate recent",
  stale_candidate: "Stale candidate",
  unspecified: "Unspecified",
  none: "Other",
};

export const NOTIFICATION_CATEGORY_LABELS: Record<string, string> = {
  inbox_helpful_tip: "Helpful tip",
  helpful_tip: "Helpful tip",
  inbox_contextual_summary: "Contextual summary",
  contextual_summary: "Contextual summary",
  inbox_smart_digest: "Smart digest",
  smart_digest: "Smart digest",
  movies_new_season: "New season & episodes",
  movies_resume: "Continue watching",
  movies_continue_watching: "Continue watching",
  movies_watchlist_nudge: "Watchlist nudge",
  movies_watchlist: "Watchlist nudge",
  movies_discovery: "Discovery pick",
  extraction_failure: "Extraction failure (Tier 2)",
  download_failure: "Download failure (Tier 2)",
  app_health: "App health alert (Tier 2)",
  manual_link_reminder: "Manual link reminder (Tier 1)",
  movie_viewing_reminder: "Movie viewing reminder (Tier 1)",
};

export interface NotificationCapabilityBadge {
  label: string;
  tone: "neutral" | "info" | "warning";
}

export function getNotificationDomainStatus(domain: string): NotificationCapabilityBadge | null {
  switch (domain) {
    case "collections":
      return { label: "Not implemented", tone: "neutral" };
    case "reminders":
      return { label: "Tier-1 local", tone: "info" };
    default:
      return null;
  }
}

export function getNotificationCategoryStatus(category: string): NotificationCapabilityBadge | null {
  switch (category) {
    case "inbox_helpful_tip":
    case "helpful_tip":
      return { label: "Off by default", tone: "info" };
    case "manual_link_reminder":
    case "movie_viewing_reminder":
      return { label: "Tier-1 local", tone: "info" };
    default:
      return null;
  }
}

export const POSTED_TO_OS_TOOLTIP =
  "Count of proactive notifications handed off to Android NotificationManager (POSTED_TO_OS). Does not prove the user saw, expanded, or paid attention to the notification.";

export function resolvePostedToOsCount(entry: {
  postedToOs?: number | null;
  delivered?: number | null;
  posted?: number | null;
}): number {
  const candidates = [entry.postedToOs, entry.delivered, entry.posted];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val)) {
      return val;
    }
  }
  return 0;
}

function humanizeNotificationSlug(raw: string): string {
  return raw
    .trim()
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => {
      const upper = part.toUpperCase();
      if (upper === "TV" || upper === "OS" || upper === "API" || upper === "EI" || upper === "ID") {
        return upper;
      }
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join(" ");
}

export function formatNotificationDomainLabel(
  domain: string,
  domainLabelMap?: ReadonlyMap<string, string> | Record<string, string>
): string {
  const key = domain.trim();
  if (!key) return "Unknown";
  if (domainLabelMap) {
    const dynamic =
      domainLabelMap instanceof Map
        ? domainLabelMap.get(key)
        : (domainLabelMap as Record<string, string | undefined>)[key];
    if (typeof dynamic === "string" && dynamic.trim()) {
      return dynamic.trim();
    }
  }
  return NOTIFICATION_DOMAIN_LABELS[key] ?? humanizeNotificationSlug(key);
}

export function formatNotificationSuppressionReasonLabel(reason: string): string {
  const key = reason.trim();
  if (!key) return "Other";
  return NOTIFICATION_SUPPRESSION_LABELS[key] ?? humanizeNotificationSlug(key);
}

export function formatNotificationCategoryLabel(category: string): string {
  const mapped = NOTIFICATION_CATEGORY_LABELS[category];
  if (mapped) return mapped;
  return humanizeNotificationSlug(category);
}

export const SUPPRESSION_GROUP_META: ReadonlyArray<{
  group: string;
  label: string;
  tone: "neutral" | "warning" | "info" | "danger";
  description: string;
}> = [
  {
    group: "policy_suppression",
    label: "Policy & anti-fatigue",
    tone: "neutral",
    description: "Intentional quiet hours, cooldowns, caps, and relevance filtering.",
  },
  {
    group: "preference_or_flag",
    label: "User toggles & flags",
    tone: "info",
    description: "Turned off by user settings, legacy toggle mapping, or admin pause.",
  },
  {
    group: "timing_deferral",
    label: "Timing deferrals",
    tone: "warning",
    description: "Held outside learned responsive hours (rescheduled via WorkManager on updated Android builds; dropped on older builds).",
  },
  {
    group: "delivery_blocker",
    label: "Device / OS blockers",
    tone: "danger",
    description: "Notification permission denied, channel muted, or missing token.",
  },
  {
    group: "other",
    label: "Other",
    tone: "neutral",
    description: "Unspecified or unclassified hold-back reasons.",
  },
];

const REASON_TO_GROUP: Record<string, string> = {
  quiet_hours: "policy_suppression",
  daily_cap: "policy_suppression",
  category_daily_cap: "policy_suppression",
  spacing_cooldown: "policy_suppression",
  category_spacing_cooldown: "policy_suppression",
  global_anti_burst: "policy_suppression",
  entity_cooldown: "policy_suppression",
  fatigue_cap: "policy_suppression",
  low_relevance: "policy_suppression",
  already_completed: "policy_suppression",
  muted_or_hidden: "policy_suppression",
  duplicate_recent: "policy_suppression",
  stale_candidate: "policy_suppression",
  candidate_expired: "policy_suppression",
  user_toggle_disabled: "preference_or_flag",
  feature_disabled: "preference_or_flag",
  admin_disabled: "preference_or_flag",
  global_paused: "preference_or_flag",
  domain_disabled: "preference_or_flag",
  timing_deferred: "timing_deferral",
  os_permission_denied: "delivery_blocker",
  permission_denied: "delivery_blocker",
  channel_disabled: "delivery_blocker",
  missing_push_token: "delivery_blocker",
  unspecified: "other",
  none: "other",
};

export function groupNotificationSuppressions(
  breakdown: ReadonlyArray<{ reason: string; count: number }>,
  serverGroups?: ReadonlyArray<NotificationSuppressionGroup> | null
): NotificationSuppressionGroup[] {
  if (serverGroups && serverGroups.length > 0) {
    return [...serverGroups].filter((g) => g.count > 0).sort((a, b) => b.count - a.count);
  }

  const buckets = new Map<string, Array<{ reason: string; count: number }>>();
  const counts = new Map<string, number>();

  for (const item of breakdown) {
    if (item.count <= 0) continue;
    const gid = REASON_TO_GROUP[item.reason] ?? "other";
    const list = buckets.get(gid) ?? [];
    list.push({ reason: item.reason, count: item.count });
    buckets.set(gid, list);
    counts.set(gid, (counts.get(gid) ?? 0) + item.count);
  }

  const out: NotificationSuppressionGroup[] = [];
  for (const meta of SUPPRESSION_GROUP_META) {
    const count = counts.get(meta.group) ?? 0;
    if (count > 0) {
      out.push({
        group: meta.group,
        label: meta.label,
        count,
        reasons: (buckets.get(meta.group) ?? []).sort((a, b) => b.count - a.count),
      });
    }
  }
  return out.sort((a, b) => b.count - a.count);
}
