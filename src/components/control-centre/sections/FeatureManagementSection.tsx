"use client";

import React from "react";
import type { CapabilitiesCatalog, ConfigPayload, FeatureSpec } from "@/lib/control-centre/types";
import type { AdminSectionId } from "@/lib/control-centre/error-normalization";
import {
  assessFeatureCompatibility,
  getFeaturePresentation,
} from "@/lib/control-centre/compatibility";
import {
  InfoTooltip,
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface FeatureManagementSectionProps {
  config: ConfigPayload;
  catalog: CapabilitiesCatalog;
  latestAndroidVersionCode: number;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
  onOpenSection?: (sec: AdminSectionId) => void;
}

type FeatureCategoryId = "core" | "providers" | "intelligence" | "playback";

const FEATURE_CATEGORIES: Array<{
  id: FeatureCategoryId;
  title: string;
  subtitle: string;
  keys: string[];
}> = [
  {
    id: "core",
    title: "Core Experience",
    subtitle: "Primary in-app hubs and assistant access.",
    keys: ["movies_tv_enabled", "movies_recommendations_enabled", "ai_assistant_enabled"],
  },
  {
    id: "providers",
    title: "Content Providers",
    subtitle: "External streaming and metadata data sources.",
    keys: [
      "provider_moviebox_enabled",
      "provider_internet_archive_enabled",
      "provider_tvmaze_enabled",
    ],
  },
  {
    id: "intelligence",
    title: "Intelligence & Automation",
    subtitle: "On-device personalization and proactive reminder governors.",
    keys: [
      "experience_intelligence_enabled",
      "smart_reminders_enabled",
      "contextual_notification_governor_enabled",
    ],
  },
  {
    id: "playback",
    title: "Playback & Utilities",
    subtitle: "Player skip markers and background extractor updates.",
    keys: [
      "player_intro_skip_enabled",
      "segments_introdb_enabled",
      "segments_skipdb_enabled",
      "ytdlp_auto_update_enabled",
    ],
  },
];

const FEATURE_CROSS_LINKS: Record<
  string,
  { section: AdminSectionId; label: string; scopeNote: string }
> = {
  experience_intelligence_enabled: {
    section: "intelligence",
    label: "Open EI 3.0 & Gateway →",
    scopeNote: "Controls on-device learning on Android. Cloud model budgets & kill switch live in EI 3.0.",
  },
  contextual_notification_governor_enabled: {
    section: "notifications",
    label: "Open Notification Intelligence →",
    scopeNote: "Master Android switch for Tier-3 nudges. Daily caps, spacing & relevance live in Notification Intelligence.",
  },
};

export function FeatureManagementSection({
  config,
  catalog,
  latestAndroidVersionCode,
  onChange,
  onOpenSection,
}: FeatureManagementSectionProps) {
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "paused">("all");

  const enabledCount = catalog.features.filter(
    (s) => config.features[s.key] ?? s.default_enabled
  ).length;
  const pausedCount = catalog.features.length - enabledCount;

  const filteredSpecs = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.features.filter((spec) => {
      const enabled = config.features[spec.key] ?? spec.default_enabled;
      if (statusFilter === "active" && !enabled) return false;
      if (statusFilter === "paused" && enabled) return false;
      if (!q) return true;
      const pres = getFeaturePresentation(spec.key);
      return (
        pres.displayName.toLowerCase().includes(q) ||
        spec.key.toLowerCase().includes(q) ||
        spec.description.toLowerCase().includes(q)
      );
    });
  }, [catalog.features, config.features, query, statusFilter]);

  const grouped = React.useMemo(() => {
    const knownKeys = new Set(FEATURE_CATEGORIES.flatMap((c) => c.keys));
    const sections: Array<{
      id: string;
      title: string;
      subtitle: string;
      items: FeatureSpec[];
    }> = [];

    for (const cat of FEATURE_CATEGORIES) {
      const items = filteredSpecs.filter((s) => cat.keys.includes(s.key));
      if (items.length > 0) {
        sections.push({ id: cat.id, title: cat.title, subtitle: cat.subtitle, items });
      }
    }
    const other = filteredSpecs.filter((s) => !knownKeys.has(s.key));
    if (other.length > 0) {
      sections.push({
        id: "other",
        title: "Other Services",
        subtitle: "Additional registered remote feature switches.",
        items: other,
      });
    }
    return sections;
  }, [filteredSpecs]);

  return (
    <div className="space-y-5">
      {/* Filter & Summary Bar */}
      <SectionCard
        title="Features & Online Services"
        description="Turn online services on or pause them when needed. Local Inbox, Reader, Collections, and saved Downloads always keep working."
        tooltip="Each switch is safe to pause at any time. Changes take effect on Android clients after you Publish Changes and devices refresh remote config."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="success">{enabledCount} Active</StatusBadge>
            {pausedCount > 0 && <StatusBadge tone="warning">{pausedCount} Paused</StatusBadge>}
          </div>
        }
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1 min-w-0">
            <input
              type="search"
              aria-label="Filter features"
              placeholder="Search features or providers…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={inputClassName(false)}
            />
          </div>
          <div
            role="group"
            aria-label="Filter by feature status"
            className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-0.5 self-start sm:self-auto"
          >
            {(
              [
                { id: "all", label: `All (${catalog.features.length})` },
                { id: "active", label: `Active (${enabledCount})` },
                { id: "paused", label: `Paused (${pausedCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={statusFilter === opt.id}
                onClick={() => setStatusFilter(opt.id)}
                className={`min-h-[36px] sm:min-h-[32px] rounded-md px-3 py-1 text-xs transition-colors cursor-pointer ${
                  statusFilter === opt.id
                    ? "bg-[var(--surface-primary)] text-[var(--text-primary)] font-semibold shadow-xs border border-[var(--border-subtle)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      {grouped.length === 0 ? (
        <SectionCard>
          <p className="text-xs text-[var(--text-secondary)]">
            No features match your current filter.
          </p>
        </SectionCard>
      ) : (
        grouped.map((group) => (
          <SectionCard key={group.id} title={group.title} description={group.subtitle}>
            <div className="divide-y divide-[var(--border-subtle)]">
              {group.items.map((spec) => {
                const enabled = config.features[spec.key] ?? spec.default_enabled;
                const presentation = getFeaturePresentation(spec.key);
                const compat = assessFeatureCompatibility(spec, latestAndroidVersionCode);
                const crossLink = FEATURE_CROSS_LINKS[spec.key];

                return (
                  <div
                    key={spec.key}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3.5"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {presentation.displayName}
                        </span>
                        <InfoTooltip
                          label={`Fallback details for ${presentation.displayName}`}
                          text={`If paused: ${spec.fallback_behaviour}`}
                        />
                        {enabled && compat.tier === "requires_newer_client" ? (
                          <StatusBadge tone="warning">
                            Pending vCode {spec.min_supported_version_code}+
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone={enabled ? "success" : "warning"}>
                            {enabled ? "Active" : "Paused"}
                          </StatusBadge>
                        )}
                        {(!enabled || compat.tier === "partial_client_support") &&
                          compat.tier !== "supported_installed" && (
                            <StatusBadge tone="warning">{compat.badgeLabel}</StatusBadge>
                          )}
                      </div>

                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {spec.description}
                      </p>

                      <p className="text-[11px] text-[var(--text-tertiary)] leading-relaxed">
                        <span className="font-medium text-[var(--text-secondary)]">If paused:</span>{" "}
                        {spec.fallback_behaviour}
                      </p>

                      {crossLink && onOpenSection && (
                        <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                          <span>{crossLink.scopeNote}</span>
                          <button
                            type="button"
                            onClick={() => onOpenSection(crossLink.section)}
                            className="font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                          >
                            {crossLink.label}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-0.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={`${enabled ? "Pause" : "Resume"} ${presentation.displayName}`}
                        onClick={() => {
                          const nextEnabled = !enabled;
                          onChange((prev) => ({
                            ...prev,
                            features: { ...prev.features, [spec.key]: nextEnabled },
                          }));
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                          enabled
                            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
                            : "border-[var(--border-strong)] bg-[var(--surface-elevated)]"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                            enabled ? "translate-x-5" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        ))
      )}
    </div>
  );
}
