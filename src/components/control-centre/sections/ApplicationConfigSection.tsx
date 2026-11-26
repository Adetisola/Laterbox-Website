"use client";

import React from "react";
import type { ConfigPayload, PublishedConfigRecord } from "@/lib/control-centre/types";
import { formatDateTime } from "@/lib/control-centre/format-datetime";
import { FormField, SectionCard, inputClassName } from "@/components/control-centre/ui/AdminPrimitives";

interface ApplicationConfigSectionProps {
  config: ConfigPayload;
  published?: PublishedConfigRecord | null;
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

export function ApplicationConfigSection({
  config,
  published,
  fieldErrors,
  onChange,
}: ApplicationConfigSectionProps) {
  return (
    <div className="space-y-6">
      <SectionCard
        title="Client Refresh & Cache Policy"
        description="Configure how frequently Laterbox Android polls for remote updates and how long cached configurations remain valid offline."
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField
            label="Minimum Refresh Interval (seconds)"
            htmlFor="field-general.minRefreshIntervalSeconds"
            helperText="Allowed range: 60–86400s. Android throttles foreground polling to this interval."
            error={fieldErrors["general.minRefreshIntervalSeconds"]}
          >
            <input
              id="field-general.minRefreshIntervalSeconds"
              type="number"
              min={60}
              max={86400}
              value={config.general.minRefreshIntervalSeconds}
              onChange={(e) => {
                const val = Math.max(60, Math.min(86400, Number(e.target.value) || 60));
                onChange((prev) => ({
                  ...prev,
                  general: { ...prev.general, minRefreshIntervalSeconds: val },
                }));
              }}
              className={`${inputClassName(Boolean(fieldErrors["general.minRefreshIntervalSeconds"]))} font-mono-meta`}
            />
          </FormField>

          <FormField
            label="Stale Cache Max Age (seconds)"
            htmlFor="field-general.staleCacheMaxAgeSeconds"
            helperText="Allowed range: 300–2592000s. Offline clients fall back to bundled defaults after this age."
            error={fieldErrors["general.staleCacheMaxAgeSeconds"]}
          >
            <input
              id="field-general.staleCacheMaxAgeSeconds"
              type="number"
              min={300}
              max={2592000}
              value={config.general.staleCacheMaxAgeSeconds}
              onChange={(e) => {
                const val = Math.max(300, Math.min(2592000, Number(e.target.value) || 604800));
                onChange((prev) => ({
                  ...prev,
                  general: { ...prev.general, staleCacheMaxAgeSeconds: val },
                }));
              }}
              className={`${inputClassName(Boolean(fieldErrors["general.staleCacheMaxAgeSeconds"]))} font-mono-meta`}
            />
          </FormField>
        </div>

        <div className="mt-5">
          <FormField
            label="Optional Configuration Expiry (ISO-8601 UTC)"
            htmlFor="field-expiresAt"
            helperText={
              config.expiresAt
                ? `Displays in WAT: ${formatDateTime(config.expiresAt)}. Leave blank for no expiry.`
                : "Leave blank for non-expiring configuration. Example: 2026-12-31T23:59:59Z"
            }
            error={fieldErrors["expiresAt"]}
          >
            <input
              id="field-expiresAt"
              type="text"
              value={config.expiresAt ?? ""}
              placeholder="2026-12-31T23:59:59Z"
              onChange={(e) => {
                const raw = e.target.value.trim();
                onChange((prev) => ({ ...prev, expiresAt: raw || null }));
              }}
              className={`${inputClassName(Boolean(fieldErrors["expiresAt"]))} font-mono-meta`}
            />
          </FormField>
        </div>
      </SectionCard>

      <SectionCard
        title="Developer Inspection (Advanced)"
        description="Read-only technical snapshot and internal identifiers for troubleshooting. Ordinary app management does not require inspecting this section."
      >
        {published && (
          <dl className="mb-4 grid gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-3.5 sm:grid-cols-3 text-xs font-mono-meta">
            <div className="min-w-0">
              <dt className="text-[10px] uppercase text-[var(--text-tertiary)]">Revision</dt>
              <dd className="text-[var(--text-primary)] break-all">#{published.revision}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] uppercase text-[var(--text-tertiary)]">Schema</dt>
              <dd className="text-[var(--text-primary)] break-all">v{published.schemaVersion}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] uppercase text-[var(--text-tertiary)]">ETag</dt>
              <dd className="text-[var(--text-primary)] break-all">{published.etag}</dd>
            </div>
          </dl>
        )}

        <details className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-3 text-xs">
          <summary className="cursor-pointer select-none font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            View read-only technical configuration snapshot
          </summary>
          <pre className="mt-3 max-h-80 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 text-[11px] font-mono-meta text-[var(--text-primary)]">
            {JSON.stringify(config, null, 2)}
          </pre>
        </details>
      </SectionCard>
    </div>
  );
}
