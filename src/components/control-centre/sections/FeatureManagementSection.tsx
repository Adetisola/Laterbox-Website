"use client";

import React from "react";
import type { CapabilitiesCatalog, ConfigPayload } from "@/lib/control-centre/types";
import type { AdminSectionId } from "@/lib/control-centre/error-normalization";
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
  onOpenSection?: (sec: AdminSectionId) => void;
}

export function FeatureManagementSection({
  config,
  catalog,
  latestAndroidVersionCode,
  onChange,
}: FeatureManagementSectionProps) {
  return (
    <SectionCard
      title="Features & Online Services"
      description="Turn online services on or pause them when needed. Local Inbox, Reader, Collections, and saved Downloads always keep working."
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
                  <StatusBadge tone={enabled ? "success" : "warning"}>
                    {enabled ? "Active" : "Paused"}
                  </StatusBadge>
                  <StatusBadge
                    tone={
                      compat.tier === "supported_installed"
                        ? "neutral"
                        : "warning"
                    }
                  >
                    {compat.badgeLabel}
                  </StatusBadge>
                </div>

                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {spec.description}
                </p>

                <p className="text-[11px] text-[var(--text-tertiary)] leading-relaxed">
                  <span className="font-medium text-[var(--text-secondary)]">If paused:</span>{" "}
                  {spec.fallback_behaviour}
                </p>
              </div>

              <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                <button
                  type="button"
                  aria-pressed={enabled}
                  onClick={() => {
                    const nextEnabled = !enabled;
                    onChange((prev) => ({
                      ...prev,
                      features: { ...prev.features, [spec.key]: nextEnabled },
                    }));
                  }}
                  className={`min-h-[44px] min-w-[44px] rounded-lg px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    enabled
                      ? "border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                      : "bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-on)]"
                  }`}
                >
                  {enabled ? "Pause" : "Resume"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}
