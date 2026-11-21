"use client";

import React from "react";
import type { CapabilitiesCatalog, ConfigPayload } from "@/lib/control-centre/types";
import {
  assessFeatureCompatibility,
  getFeaturePresentation,
} from "@/lib/control-centre/compatibility";
import { SectionCard, StatusBadge } from "@/components/control-centre/ui/AdminPrimitives";

interface FeatureManagementSectionProps {
  config: ConfigPayload;
  catalog: CapabilitiesCatalog;
  latestAndroidVersionCode: number;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

export function FeatureManagementSection({
  config,
  catalog,
  latestAndroidVersionCode,
  onChange,
}: FeatureManagementSectionProps) {
  return (
    <SectionCard
      title="Feature Management"
      description="Toggle allowlisted Android capabilities remotely. Local Inbox, Reader, Collections, and offline Downloads always remain accessible."
    >
      <div className="divide-y divide-[var(--border-subtle)]">
        {catalog.features.map((spec) => {
          const enabled = config.features[spec.key] ?? spec.default_enabled;
          const presentation = getFeaturePresentation(spec.key);
          const compat = assessFeatureCompatibility(spec, latestAndroidVersionCode);

          return (
            <div
              key={spec.key}
              className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center md:justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {presentation.displayName}
                  </span>
                  <StatusBadge
                    tone={
                      compat.tier === "supported_installed"
                        ? "success"
                        : "warning"
                    }
                  >
                    {compat.badgeLabel}
                  </StatusBadge>
                  <StatusBadge tone="neutral">{presentation.category}</StatusBadge>
                </div>

                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {spec.description}
                </p>

                <p className="text-[11px] text-[var(--text-tertiary)] leading-relaxed">
                  <span className="font-medium text-[var(--text-secondary)]">Fallback when disabled:</span>{" "}
                  {spec.fallback_behaviour}
                </p>

                <p className="text-[11px] text-[var(--text-tertiary)] leading-relaxed">
                  <span className="font-medium text-[var(--text-secondary)]">Compatibility:</span>{" "}
                  {compat.explanation}{" "}
                  <span className="font-mono-meta text-[10px] opacity-80">
                    ({spec.key})
                  </span>
                </p>
              </div>

              <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 px-3.5 py-2">
                <span className="text-xs font-mono-meta text-[var(--text-secondary)]">
                  {enabled ? "ENABLED" : "DISABLED"}
                </span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    aria-label={`Toggle ${presentation.displayName}`}
                    checked={enabled}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onChange((prev) => ({
                        ...prev,
                        features: { ...prev.features, [spec.key]: checked },
                      }));
                    }}
                    className="h-4 w-4 accent-[var(--accent-primary)] cursor-pointer"
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}
