"use client";

import React from "react";
import type {
  ConfigPayload,
  ReleaseCatalogueEntry,
  VersionEnforcementMode,
  VersionEnforcementTelemetry,
} from "@/lib/control-centre/types";
import {
  AlertBanner,
  FormField,
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface VersionPolicySectionProps {
  config: ConfigPayload;
  latestAndroidRelease: {
    tagName: string;
    version: string;
    versionCode: number;
    publishedDateFormatted: string;
    releaseUrl: string;
  };
  releases: ReleaseCatalogueEntry[];
  releasesLoading?: boolean;
  versionEnforcementSummary?: VersionEnforcementTelemetry | null;
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

function formatReleaseOptionLabel(release: ReleaseCatalogueEntry): string {
  const latestSuffix = release.isLatest ? " (Latest)" : "";
  return `${release.tagName}${latestSuffix} — Build ${release.versionCode}`;
}

function findReleaseByCode(
  releases: ReleaseCatalogueEntry[],
  versionCode: number
): ReleaseCatalogueEntry | undefined {
  if (versionCode <= 0) return undefined;
  return releases.find((r) => r.versionCode === versionCode);
}

export function VersionPolicySection({
  config,
  latestAndroidRelease,
  releases,
  releasesLoading = false,
  versionEnforcementSummary,
  fieldErrors,
  onChange,
}: VersionPolicySectionProps) {
  const vp = config.versionPolicy;
  const minErr = fieldErrors["versionPolicy.minimumSupportedVersionCode"];
  const recErr = fieldErrors["versionPolicy.recommendedVersionCode"];
  const msgErr = fieldErrors["versionPolicy.updateMessage"];
  const modeErr = fieldErrors["versionPolicy.enforcementMode"];

  const effectiveMode: VersionEnforcementMode =
    vp.enforcementMode || (vp.enforcementEnabled ? "enforce" : "disabled");

  const matchedMinRelease = findReleaseByCode(
    releases,
    vp.minimumSupportedVersionCode
  );
  const matchedRecRelease = findReleaseByCode(
    releases,
    vp.recommendedVersionCode
  );

  const selectedMinValue =
    effectiveMode !== "disabled" && vp.minimumSupportedVersionCode > 0
      ? String(vp.minimumSupportedVersionCode)
      : vp.minimumSupportedVersionCode > 0
      ? String(vp.minimumSupportedVersionCode)
      : "0";

  const selectedRecValue =
    vp.recommendedVersionCode > 0 ? String(vp.recommendedVersionCode) : "0";

  const wouldBlockLatestPublished =
    effectiveMode === "enforce" &&
    vp.minimumSupportedVersionCode > latestAndroidRelease.versionCode &&
    latestAndroidRelease.versionCode > 0;

  const minExceedsRecommended =
    effectiveMode !== "disabled" &&
    vp.minimumSupportedVersionCode > 0 &&
    vp.recommendedVersionCode > 0 &&
    vp.minimumSupportedVersionCode > vp.recommendedVersionCode;

  const minTagDisplay =
    matchedMinRelease?.tagName ||
    vp.minimumSupportedTag ||
    (vp.minimumSupportedVersionCode > 0
      ? `Build ${vp.minimumSupportedVersionCode}`
      : "None selected");

  return (
    <div className="space-y-6 min-w-0">
      {/* Latest Published App Summary */}
      <SectionCard
        title="Published Android Release"
        description="Minimum version rules are matched against verified builds from the Laterbox distribution catalogue and enforced on backend API requests."
        actions={
          <StatusBadge tone="success">
            Latest: {latestAndroidRelease.tagName}
          </StatusBadge>
        }
      >
        <div className="grid gap-4 sm:grid-cols-3 text-xs">
          <div className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
              Latest Public Release
            </p>
            <p className="mt-1 text-base font-semibold text-[var(--text-primary)] break-words">
              {latestAndroidRelease.tagName}
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              Build {latestAndroidRelease.versionCode} ·{" "}
              {latestAndroidRelease.publishedDateFormatted}
            </p>
          </div>

          <div className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
                Minimum Supported Version
              </p>
              <StatusBadge
                tone={
                  effectiveMode === "enforce"
                    ? "danger"
                    : effectiveMode === "monitor"
                    ? "warning"
                    : "neutral"
                }
              >
                {effectiveMode === "enforce"
                  ? "Enforcing"
                  : effectiveMode === "monitor"
                  ? "Monitor only"
                  : "Disabled"}
              </StatusBadge>
            </div>
            <p className="mt-1 text-base font-semibold text-[var(--text-primary)] break-words">
              {effectiveMode !== "disabled" && vp.minimumSupportedVersionCode > 0
                ? minTagDisplay
                : "Off (All allowed)"}
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {effectiveMode === "enforce"
                ? "Older builds receive HTTP 426 and see a blocking update dialog."
                : effectiveMode === "monitor"
                ? "Older builds are logged for readiness checks without blocking access."
                : "Older builds are allowed without minimum version gating."}
            </p>
          </div>

          <div className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
              Recommended Version
            </p>
            <p className="mt-1 text-base font-semibold text-[var(--text-primary)] break-words">
              {vp.recommendedVersionCode > 0
                ? matchedRecRelease?.tagName ||
                  vp.recommendedTag ||
                  `Build ${vp.recommendedVersionCode}`
                : "None"}
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {vp.recommendedVersionCode > 0
                ? "Older versions see a dismissible update card across the app."
                : "No upgrade banner is shown."}
            </p>
          </div>
        </div>
      </SectionCard>

      {/* Dropdown-Driven Release Policy Controls */}
      <SectionCard
        title="App Update & Backend Enforcement Rules"
        description="Test compatibility safely in Monitor mode before enforcing HTTP 426 blocking for unsupported Android builds."
      >
        <div className="space-y-5">
          {releasesLoading && releases.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Loading published Laterbox releases…
            </p>
          ) : null}

          <FormField
            label="Minimum version rollout mode"
            htmlFor="field-versionPolicy.enforcementMode"
            helperText="Start with Monitor only to verify active installs and version-header adoption before enforcing blocking updates."
            error={modeErr}
          >
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(
                [
                  {
                    value: "disabled",
                    title: "Disabled",
                    desc: "All Android versions allowed",
                  },
                  {
                    value: "monitor",
                    title: "Monitor only",
                    desc: "Logs compatibility without blocking",
                  },
                  {
                    value: "enforce",
                    title: "Enforce blocking",
                    desc: "HTTP 426 + non-dismissible update",
                  },
                ] as const
              ).map((opt) => {
                const selected = effectiveMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      const nextMode = opt.value;
                      onChange((prev) => {
                        const fallbackCode =
                          nextMode !== "disabled" &&
                          prev.versionPolicy.minimumSupportedVersionCode <= 0 &&
                          latestAndroidRelease.versionCode > 0
                            ? latestAndroidRelease.versionCode
                            : prev.versionPolicy.minimumSupportedVersionCode;
                        const matched = findReleaseByCode(releases, fallbackCode);
                        return {
                          ...prev,
                          versionPolicy: {
                            ...prev.versionPolicy,
                            enforcementMode: nextMode,
                            enforcementEnabled: nextMode === "enforce",
                            minimumSupportedVersionCode:
                              nextMode === "disabled" ? 0 : fallbackCode,
                            minimumSupportedTag:
                              nextMode === "disabled"
                                ? ""
                                : matched?.tagName ||
                                  prev.versionPolicy.minimumSupportedTag ||
                                  (fallbackCode === latestAndroidRelease.versionCode
                                    ? latestAndroidRelease.tagName
                                    : ""),
                          },
                        };
                      });
                    }}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      selected
                        ? opt.value === "enforce"
                          ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)]/60"
                          : opt.value === "monitor"
                          ? "border-[var(--status-warning)] bg-[var(--status-warning-bg)]/60"
                          : "border-[var(--accent-primary)] bg-[var(--accent-container)]/40"
                        : "border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {opt.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Minimum supported release"
              htmlFor="field-versionPolicy.minimumSupportedVersionCode"
              helperText="Applies to Monitor and Enforce modes. Choose a verified release from the Laterbox catalogue."
              error={minErr}
            >
              <select
                id="field-versionPolicy.minimumSupportedVersionCode"
                value={selectedMinValue}
                onChange={(e) => {
                  const chosenCode = Number(e.target.value) || 0;
                  const rel = findReleaseByCode(releases, chosenCode);
                  onChange((prev) => {
                    const currentMode =
                      prev.versionPolicy.enforcementMode ||
                      (prev.versionPolicy.enforcementEnabled ? "enforce" : "disabled");
                    const nextMode: VersionEnforcementMode =
                      chosenCode === 0
                        ? "disabled"
                        : currentMode === "disabled"
                        ? "monitor"
                        : currentMode;
                    return {
                      ...prev,
                      versionPolicy: {
                        ...prev.versionPolicy,
                        minimumSupportedVersionCode: chosenCode,
                        minimumSupportedTag: rel ? rel.tagName : "",
                        enforcementMode: nextMode,
                        enforcementEnabled: nextMode === "enforce",
                      },
                    };
                  });
                }}
                className={inputClassName(Boolean(minErr))}
              >
                <option value="0">Off — all versions allowed</option>
                {selectedMinValue !== "0" &&
                !findReleaseByCode(releases, Number(selectedMinValue)) ? (
                  <option value={selectedMinValue}>
                    {vp.minimumSupportedTag || `Custom Build ${selectedMinValue}`}
                  </option>
                ) : null}
                {releases.map((rel) => (
                  <option key={rel.tagName} value={String(rel.versionCode)}>
                    {formatReleaseOptionLabel(rel)}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Recommend updating to (soft prompt)"
              htmlFor="field-versionPolicy.recommendedVersionCode"
              helperText="Shows a dismissible update card to users below this release without blocking access."
              error={recErr}
            >
              <select
                id="field-versionPolicy.recommendedVersionCode"
                value={selectedRecValue}
                onChange={(e) => {
                  const chosenCode = Number(e.target.value) || 0;
                  const rel = findReleaseByCode(releases, chosenCode);
                  onChange((prev) => ({
                    ...prev,
                    versionPolicy: {
                      ...prev.versionPolicy,
                      recommendedVersionCode: chosenCode,
                      recommendedTag: rel ? rel.tagName : "",
                    },
                  }));
                }}
                className={inputClassName(Boolean(recErr))}
              >
                <option value="0">None — do not show recommendation</option>
                {selectedRecValue !== "0" &&
                !findReleaseByCode(releases, Number(selectedRecValue)) ? (
                  <option value={selectedRecValue}>
                    {vp.recommendedTag || `Build ${selectedRecValue}`}
                  </option>
                ) : null}
                {releases.map((rel) => (
                  <option key={rel.tagName} value={String(rel.versionCode)}>
                    {formatReleaseOptionLabel(rel)}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <FormField
            label="Update prompt message (optional)"
            htmlFor="field-versionPolicy.updateMessage"
            helperText="Shown inside the floating update card or required-update dialog."
            error={msgErr}
          >
            <textarea
              id="field-versionPolicy.updateMessage"
              rows={2}
              maxLength={500}
              value={vp.updateMessage}
              onChange={(e) => {
                const updateMessage = e.target.value;
                onChange((prev) => ({
                  ...prev,
                  versionPolicy: { ...prev.versionPolicy, updateMessage },
                }));
              }}
              placeholder="A newer version of Laterbox is available with improvements and fixes."
              className={inputClassName(Boolean(msgErr))}
            />
          </FormField>

          {effectiveMode === "enforce" && vp.minimumSupportedVersionCode > 0 && (
            <AlertBanner
              tone="danger"
              title="Blocking enforcement selected"
              message={`Publishing with Enforce blocking active will reject online API requests below ${minTagDisplay} with HTTP 426 Upgrade Required and show a non-dismissible update dialog inside Laterbox Android. Update endpoints (/updates/*) and local offline libraries remain accessible.`}
            />
          )}

          {minExceedsRecommended && (
            <AlertBanner
              tone="warning"
              title="Minimum version cannot exceed Recommended version"
              message="Lower the minimum required version or choose a newer recommended release before publishing."
            />
          )}

          {wouldBlockLatestPublished && (
            <AlertBanner
              tone="warning"
              title="Warning: Minimum required build is newer than Latest public APK"
              message={`The latest public APK is ${latestAndroidRelease.tagName} (Build ${latestAndroidRelease.versionCode}). Ensure a newer APK is published before requiring Build ${vp.minimumSupportedVersionCode}.`}
            />
          )}

          {/* Backend Monitoring Readiness Telemetry */}
          {versionEnforcementSummary && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Backend Version-Check Readout
                </p>
                <StatusBadge tone="neutral">
                  Mode: {versionEnforcementSummary.mode || effectiveMode}
                </StatusBadge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <TelemetryStat
                  label="Supported"
                  value={versionEnforcementSummary.supported ?? 0}
                />
                <TelemetryStat
                  label="Below min"
                  value={versionEnforcementSummary.belowMinimum ?? 0}
                />
                <TelemetryStat
                  label="Missing hdr"
                  value={versionEnforcementSummary.missingVersion ?? 0}
                />
                <TelemetryStat
                  label="Malformed"
                  value={versionEnforcementSummary.malformedVersion ?? 0}
                />
                <TelemetryStat
                  label="Blocked (426)"
                  value={versionEnforcementSummary.blocked ?? 0}
                />
              </div>
              <p className="text-[11px] text-[var(--text-tertiary)]">
                Helps verify that installed builds report valid version headers before activating blocking enforcement.
              </p>
            </div>
          )}

          <details className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3.5 py-2.5 text-xs">
            <summary className="cursor-pointer font-medium text-[var(--text-secondary)]">
              Technical details
            </summary>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-3 text-[11px] font-mono-meta text-[var(--text-secondary)]">
              <div>
                <span className="text-[var(--text-tertiary)]">Min Build:</span>{" "}
                {vp.minimumSupportedVersionCode} ({effectiveMode})
              </div>
              <div>
                <span className="text-[var(--text-tertiary)]">Rec Build:</span>{" "}
                {vp.recommendedVersionCode}
              </div>
              <div>
                <span className="text-[var(--text-tertiary)]">Rec Tag:</span>{" "}
                {vp.recommendedTag || "—"}
              </div>
            </div>
          </details>
        </div>
      </SectionCard>
    </div>
  );
}

function TelemetryStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0 rounded-lg bg-[var(--surface-primary)] px-3 py-2 border border-[var(--border-subtle)]">
      <p className="text-[11px] text-[var(--text-tertiary)] truncate">{label}</p>
      <p className="text-sm font-semibold text-[var(--text-primary)]">
        {new Intl.NumberFormat("en-US").format(value)}
      </p>
    </div>
  );
}
