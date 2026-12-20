"use client";

import React from "react";
import type { ConfigPayload, PublishedConfigRecord } from "@/lib/control-centre/types";
import { formatDateTime } from "@/lib/control-centre/format-datetime";
import {
  FormField,
  SectionCard,
  formatDurationHuman,
} from "@/components/control-centre/ui/AdminPrimitives";
import {
  LaterboxDateTimePicker,
  LaterboxSelect,
} from "@/components/control-centre/ui/LaterboxPickers";

const REFRESH_INTERVAL_OPTIONS = [
  { value: "15", label: "15 seconds (15s)" },
  { value: "30", label: "30 seconds (30s)" },
  { value: "60", label: "1 minute (60s)" },
  { value: "300", label: "5 minutes (300s)" },
  { value: "900", label: "15 minutes (900s)" },
  { value: "1800", label: "30 minutes (1800s)" },
  { value: "3600", label: "1 hour (3600s)" },
  { value: "10800", label: "3 hours (10800s)" },
  { value: "21600", label: "6 hours (21600s)" },
  { value: "43200", label: "12 hours (43200s)" },
  { value: "86400", label: "24 hours (86400s)" },
];

const STALE_CACHE_OPTIONS = [
  { value: "300", label: "5 minutes" },
  { value: "3600", label: "1 hour" },
  { value: "21600", label: "6 hours" },
  { value: "86400", label: "1 day" },
  { value: "259200", label: "3 days" },
  { value: "604800", label: "7 days (Default)" },
  { value: "1209600", label: "14 days" },
  { value: "2592000", label: "30 days" },
];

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
            label="Minimum Refresh Interval"
            htmlFor="field-general.minRefreshIntervalSeconds"
            tooltip="Minimum time between automatic foreground remote-config fetches on each Android device. Lower values deliver changes faster but increase API reads."
            helperText={`Currently ${formatDurationHuman(config.general.minRefreshIntervalSeconds)} (allowed: 15s–24h).`}
            error={fieldErrors["general.minRefreshIntervalSeconds"]}
          >
            <LaterboxSelect
              id="field-general.minRefreshIntervalSeconds"
              ariaLabel="Minimum Refresh Interval"
              value={String(config.general.minRefreshIntervalSeconds)}
              hasError={Boolean(fieldErrors["general.minRefreshIntervalSeconds"])}
              options={
                REFRESH_INTERVAL_OPTIONS.some(
                  (o) => o.value === String(config.general.minRefreshIntervalSeconds)
                )
                  ? REFRESH_INTERVAL_OPTIONS
                  : [
                      ...REFRESH_INTERVAL_OPTIONS,
                      {
                        value: String(config.general.minRefreshIntervalSeconds),
                        label: `${formatDurationHuman(config.general.minRefreshIntervalSeconds)} (${config.general.minRefreshIntervalSeconds}s)`,
                      },
                    ].sort((a, b) => Number(a.value) - Number(b.value))
              }
              onChange={(val) => {
                const numVal = Number(val) || 60;
                onChange((prev) => ({
                  ...prev,
                  general: { ...prev.general, minRefreshIntervalSeconds: numVal },
                }));
              }}
            />
          </FormField>

          <FormField
            label="Stale Cache Max Age"
            htmlFor="field-general.staleCacheMaxAgeSeconds"
            tooltip="How long an offline Android device keeps using its last downloaded config before reverting to safe built-in app defaults."
            helperText={`Currently ${formatDurationHuman(config.general.staleCacheMaxAgeSeconds)} (allowed: 5m–30d).`}
            error={fieldErrors["general.staleCacheMaxAgeSeconds"]}
          >
            <LaterboxSelect
              id="field-general.staleCacheMaxAgeSeconds"
              ariaLabel="Stale Cache Max Age"
              value={String(config.general.staleCacheMaxAgeSeconds)}
              hasError={Boolean(fieldErrors["general.staleCacheMaxAgeSeconds"])}
              options={
                STALE_CACHE_OPTIONS.some(
                  (o) => o.value === String(config.general.staleCacheMaxAgeSeconds)
                )
                  ? STALE_CACHE_OPTIONS
                  : [
                      ...STALE_CACHE_OPTIONS,
                      {
                        value: String(config.general.staleCacheMaxAgeSeconds),
                        label: `${formatDurationHuman(config.general.staleCacheMaxAgeSeconds)} (${config.general.staleCacheMaxAgeSeconds}s)`,
                      },
                    ].sort((a, b) => Number(a.value) - Number(b.value))
              }
              onChange={(val) => {
                const numVal = Number(val) || 604800;
                onChange((prev) => ({
                  ...prev,
                  general: { ...prev.general, staleCacheMaxAgeSeconds: numVal },
                }));
              }}
            />
          </FormField>
        </div>

        <div className="mt-5">
          <FormField
            label="Optional Configuration Expiry (WAT)"
            htmlFor="field-expiresAt"
            tooltip="If set, Android clients automatically revert to bundled defaults after this timestamp unless a newer revision is published."
            helperText={
              config.expiresAt
                ? `Active expiry: ${formatDateTime(config.expiresAt)}. Clear to disable expiry.`
                : "Leave unset for non-expiring configuration."
            }
            error={fieldErrors["expiresAt"]}
          >
            <LaterboxDateTimePicker
              id="field-expiresAt"
              ariaLabel="Optional Configuration Expiry (WAT)"
              valueIso={config.expiresAt}
              placeholder="No expiry (select date & time in WAT)…"
              hasError={Boolean(fieldErrors["expiresAt"])}
              onChangeIso={(nextIso) =>
                onChange((prev) => ({ ...prev, expiresAt: nextIso }))
              }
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
            View current draft JSON snapshot
          </summary>
          <pre className="mt-3 max-h-80 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 text-[11px] font-mono-meta text-[var(--text-primary)]">
            {JSON.stringify(config, null, 2)}
          </pre>
        </details>
      </SectionCard>
    </div>
  );
}
