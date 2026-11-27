import type { FeatureSpec, UiComponentConfig } from "@/lib/control-centre/types";

export const LATEST_PUBLISHED_FALLBACK = {
  tagName: "v1.0.72",
  version: "1.0.72",
  versionCode: 206,
};

/**
 * Verified from Adetisola/Laterbox-Android source & CI builds:
 * - RemoteConfigManager + AppCapabilityRegistry remote capabilities land in v1.0.62 (local vCode 62 / CI build 193+).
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
  experience_intelligence_enabled: {
    displayName: "Experience Intelligence (On-Device)",
    category: "Discovery & Personalization",
  },
  contextual_notification_governor_enabled: {
    displayName: "Contextual Notification Governor (Tier-3)",
    category: "Reminders",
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
      tier: latestPublishedVersionCode < effectiveMin ? "requires_newer_client" : "supported_installed",
      badgeLabel: `Supported (vCode ${effectiveMin}+)`,
      explanation:
        "Controls visibility, custom slide graphics, captions, action buttons, and auto-advance timing for the Movies & TV Hero Carousel.",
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
        label: "Legacy Inline Notice",
        description: "Legacy notice block replaced by Multi-Surface Notices.",
      };
    case "hero_carousel":
      return {
        label: "Hero Carousel",
        description: "Controls custom banner graphics, captions, actions, and rotation timing on Movies & TV.",
      };
    case "content_rail":
      return {
        label: "Legacy Content Rail",
        description: "Legacy rail block replaced by built-in Movies & TV shelves.",
      };
    case "featured_callout_card":
      return {
        label: "Featured Card",
        description: "Single highlighted promotional card on Movies & TV with a button to open an app screen or web page.",
      };
  }
}
