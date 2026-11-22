import type { FeatureSpec, UiComponentConfig } from "@/lib/control-centre/types";

export const LATEST_PUBLISHED_FALLBACK = {
  tagName: "v1.0.62",
  version: "1.0.62",
  versionCode: 62,
};

/**
 * Verified from Adetisola/Laterbox-Android source:
 * - v1.0.61 (versionCode 61) has no RemoteConfigManager.
 * - RemoteConfigManager + AppCapabilityRegistry remote capabilities land in v1.0.62 (versionCode 62+).
 */
export const REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE = 62;

export type CompatibilityTier =
  | "supported_installed"
  | "requires_newer_client"
  | "partial_client_support";

export interface CompatibilityAssessment {
  tier: CompatibilityTier;
  badgeLabel: string;
  explanation: string;
}

export interface FeaturePresentation {
  displayName: string;
  category: string;
}

const FEATURE_PRESENTATION_MAP: Record<string, FeaturePresentation> = {
  movies_tv_enabled: {
    displayName: "Movies & TV Discovery Hub",
    category: "Navigation & Discovery",
  },
  provider_moviebox_enabled: {
    displayName: "MovieBox Streaming Provider",
    category: "Streaming Providers",
  },
  provider_internet_archive_enabled: {
    displayName: "Internet Archive Public Domain Provider",
    category: "Streaming Providers",
  },
  provider_tvmaze_enabled: {
    displayName: "TVMaze Series & Episode Guide",
    category: "Streaming Providers",
  },
  movies_recommendations_enabled: {
    displayName: "Personalized Recommendations & Surprise Me",
    category: "Discovery & Personalization",
  },
  ai_assistant_enabled: {
    displayName: "Laterbox AI Assistant",
    category: "Assistant",
  },
  smart_reminders_enabled: {
    displayName: "Smart Digest & Contextual Reminders",
    category: "Reminders",
  },
  player_intro_skip_enabled: {
    displayName: "Player Skip Intro & Skip Recap",
    category: "Playback",
  },
  ytdlp_auto_update_enabled: {
    displayName: "Automatic yt-dlp Extractor Updates",
    category: "Media Engine",
  },
};

export function getFeaturePresentation(key: string): FeaturePresentation {
  return (
    FEATURE_PRESENTATION_MAP[key] || {
      displayName: key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      category: "Capability",
    }
  );
}

export function parseVersionCodeFromTag(tagOrVersion: string | null | undefined): number | null {
  if (!tagOrVersion) return null;
  const clean = tagOrVersion.trim().replace(/^v/i, "");
  const parts = clean.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    // Laterbox versioning convention: 1.0.61 -> versionCode 61
    if (parts[0] === 1 && parts[1] === 0) {
      return parts[2];
    }
    return parts[0] * 10000 + parts[1] * 100 + parts[2];
  }
  return null;
}

export function assessFeatureCompatibility(
  spec: FeatureSpec,
  latestPublishedVersionCode: number
): CompatibilityAssessment {
  if (latestPublishedVersionCode >= spec.min_supported_version_code) {
    return {
      tier: "supported_installed",
      badgeLabel: `Supported (vCode ${spec.min_supported_version_code}+)`,
      explanation: `Supported by installed Android builds vCode ${spec.min_supported_version_code}+. Older builds ignore this flag.`,
    };
  }
  return {
    tier: "requires_newer_client",
    badgeLabel: `Requires vCode ${spec.min_supported_version_code}+`,
    explanation: `Latest published APK is vCode ${latestPublishedVersionCode}. Remote control activates on vCode ${spec.min_supported_version_code}+ (implemented on Android main, awaiting next APK release).`,
  };
}

export function assessUiComponentCompatibility(
  comp: UiComponentConfig,
  latestPublishedVersionCode: number
): CompatibilityAssessment {
  const effectiveMin = Math.max(REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE, comp.minVersionCode || 0);

  if (comp.type === "hero_carousel") {
    return {
      tier: "partial_client_support",
      badgeLabel: `vCode ${effectiveMin}+ (autoAdvanceMs inactive)`,
      explanation:
        latestPublishedVersionCode < effectiveMin
          ? `Requires Android vCode ${effectiveMin}+ (latest APK is vCode ${latestPublishedVersionCode}). Visibility, order, and maxItems are supported; autoAdvanceMs is stored in schema but not yet wired in MoviesHeroCarousel.`
          : "Visibility, order, and maxItems are active; autoAdvanceMs is stored in schema but not yet wired in MoviesHeroCarousel.",
    };
  }

  if (latestPublishedVersionCode < effectiveMin) {
    return {
      tier: "requires_newer_client",
      badgeLabel: `Requires vCode ${effectiveMin}+`,
      explanation: `Inactive on latest published APK (vCode ${latestPublishedVersionCode}). Applies automatically to Android vCode ${effectiveMin}+.`,
    };
  }

  return {
    tier: "supported_installed",
    badgeLabel: `Supported (vCode ${effectiveMin}+)`,
    explanation: `Supported by Android vCode ${effectiveMin}+.`,
  };
}

export function getUiComponentTypeLabel(type: UiComponentConfig["type"]): {
  label: string;
  description: string;
} {
  switch (type) {
    case "announcement_banner":
      return {
        label: "Announcement Banner",
        description: "Displays an inline notice card at the top of Inbox or Movies & TV.",
      };
    case "hero_carousel":
      return {
        label: "Hero Carousel",
        description: "Controls visibility, ordering, and banner item cap for the Movies & TV hero carousel.",
      };
    case "content_rail":
      return {
        label: "Content Rail",
        description: "Controls ordering, visibility, custom heading, and item limit for an existing Movies rail.",
      };
    case "featured_callout_card":
      return {
        label: "Featured Callout Card",
        description: "Renders a native promotional card routing to an allowlisted screen or HTTPS URL.",
      };
  }
}
