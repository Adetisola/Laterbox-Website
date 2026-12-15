"use client";

import React from "react";
import type { AdminOverview, ConfigPayload, PublishedConfigRecord } from "@/lib/control-centre/types";
import { formatDateTime } from "@/lib/control-centre/format-datetime";
import {
  FormField,
  SectionCard,
  formatDurationHuman,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface ApplicationConfigSectionProps {
  config: ConfigPayload;
  published?: PublishedConfigRecord | null;
  overview?: AdminOverview | null;
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

export function ApplicationConfigSection({
  config,
  published,
  overview,
  fieldErrors,
  onChange,
}: ApplicationConfigSectionProps) {
  const [copied, setCopied] = React.useState(false);

  async function handleCopyJson() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(config, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="Client Refresh & Cache Policy"
        description="Configure how frequently Laterbox Android polls for remote updates and how long cached configurations remain valid offline."
        tooltip="These settings govern the Android RemoteConfigManager polling and offline fallback lifecycle."
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField
            label="Minimum Refresh Interval (seconds)"
            htmlFor="field-general.minRefreshIntervalSeconds"
            tooltip="Minimum time between automatic foreground remote-config fetches on each Android device. Pairs with the backend public config cache TTL (~45s) to bound end-to-end propagation."
            helperText={`Currently ${formatDurationHuman(config.general.minRefreshIntervalSeconds)} (allowed: 60s–24h). Backend public cache TTL: ~${Math.round(overview?.publicCacheTtlSec ?? 45)}s.`}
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
            tooltip="How long an offline Android device keeps using its last downloaded config before reverting to safe built-in app defaults."
            helperText={`Currently ${formatDurationHuman(config.general.staleCacheMaxAgeSeconds)} (allowed: 5m–30d).`}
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
            tooltip="If set, Android clients automatically revert to bundled defaults after this UTC timestamp unless a newer revision is published."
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
        actions={
          <button
            type="button"
            onClick={() => void handleCopyJson()}
            className="min-h-[36px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            {copied ? "Copied JSON ✓" : "Copy Draft JSON"}
          </button>
        }
      >
        {published && (
          <dl className="mb-4 grid gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-3.5 sm:grid-cols-3 text-xs font-mono-meta">
            <div className="min-w-0">
              <dt className="text-[10px] uppercase text-[var(--text-tertiary)]">Revision</dt>
              <dd className="text-[var(--text-primary)] break-all">#{published.revision}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] uppercase text-[var(--text-tertiary)]">Published At</dt>
              <dd className="text-[var(--text-primary)] break-all">{formatDateTime(published.publishedAt)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] uppercase text-[var(--text-tertiary)]">ETag</dt>
              <dd className="text-[var(--text-primary)] break-all">{published.etag}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] uppercase text-[var(--text-tertiary)]">Backend Public Cache TTL</dt>
              <dd className="text-[var(--text-primary)] break-all">
                {Math.round(overview?.publicCacheTtlSec ?? 45)}s
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] uppercase text-[var(--text-tertiary)]">Backend Policy Cache TTL</dt>
              <dd className="text-[var(--text-primary)] break-all">
                {Math.round(overview?.policyCacheTtlSec ?? 30)}s
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] uppercase text-[var(--text-tertiary)]">Android Foreground Poll</dt>
              <dd className="text-[var(--text-primary)] break-all">
                {formatDurationHuman(config.general.minRefreshIntervalSeconds)}
              </dd>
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
