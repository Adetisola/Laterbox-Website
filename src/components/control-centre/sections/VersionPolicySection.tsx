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
import { LaterboxSelect } from "@/components/control-centre/ui/LaterboxPickers";

import {
  applyMonitorRecommendationToggle,
  applyVersionPolicyModeSelection,
  filterPublishedProductionReleases,
  findReleaseByVersionCode,
  resolveEffectiveVersionMode,
  validateVersionPolicyInline,
} from "@/lib/control-centre/version-policy-state";

import {
  createInitialVersionMessageDisclosureState,
  reconcileVersionMessageDisclosureState,
  type ValidationFocusRequest,
} from "@/lib/control-centre/validation-disclosure";

interface VersionPolicySectionProps {
  config: ConfigPayload;
  latestAndroidRelease: {
    tagName: string;
    version: string;
    versionCode: number | null;
    versionCodeVerified?: boolean;
    publishedDateFormatted: string;
    releaseUrl: string;
  };
  releases: ReleaseCatalogueEntry[];
  releasesLoading?: boolean;
  releasesError?: string | null;
  versionEnforcementSummary?: VersionEnforcementTelemetry | null;
  analyticsRange?: string;
  fieldErrors: Record<string, string>;
  focusRequest?: ValidationFocusRequest | null;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

function formatReleaseOptionLabel(release: ReleaseCatalogueEntry): string {
  const latestSuffix = release.isLatest ? " (Latest)" : "";
  return `${release.tagName}${latestSuffix} — Build ${release.versionCode}`;
}

export function VersionPolicySection({
  config,
  latestAndroidRelease,
  releases,
  releasesLoading = false,
  releasesError = null,
  versionEnforcementSummary,
  analyticsRange,
  fieldErrors,
  focusRequest = null,
  onChange,
}: VersionPolicySectionProps) {
  const vp = config.versionPolicy;
  const productionReleases = filterPublishedProductionReleases(releases);
  const inlineErrors = Object.fromEntries(
    validateVersionPolicyInline(vp, productionReleases).map((i) => [i.field, i.message])
  );
  const minErr =
    fieldErrors["versionPolicy.minimumSupportedVersionCode"] ||
    inlineErrors["versionPolicy.minimumSupportedVersionCode"];
  const recErr =
    fieldErrors["versionPolicy.recommendedVersionCode"] ||
    inlineErrors["versionPolicy.recommendedVersionCode"];
  const msgErr = fieldErrors["versionPolicy.updateMessage"];
  const modeErr = fieldErrors["versionPolicy.enforcementMode"];
  const [disclosureState, setDisclosureState] = React.useState(() =>
    createInitialVersionMessageDisclosureState(fieldErrors, focusRequest)
  );
  const disclosure = reconcileVersionMessageDisclosureState(disclosureState, fieldErrors, focusRequest);
  if (disclosure !== disclosureState) setDisclosureState(disclosure);
  const closeMessageDisclosure = () => setDisclosureState((prev) => ({ ...prev, open: false }));

  const effectiveMode: VersionEnforcementMode = resolveEffectiveVersionMode(vp);
  const autoRecommendation = effectiveMode === "monitor" && vp.recommendLatestRelease === true;
  const recommendationEnabled =
    effectiveMode === "enforce" ||
    (effectiveMode === "monitor" && (autoRecommendation || vp.recommendedVersionCode > 0));

  const matchedMinRelease = findReleaseByVersionCode(
    productionReleases,
    vp.minimumSupportedVersionCode
  );
  const matchedRecRelease = findReleaseByVersionCode(
    productionReleases,
    vp.recommendedVersionCode
  );

  const selectedMinValue =
    effectiveMode !== "disabled" && vp.minimumSupportedVersionCode > 0
      ? String(vp.minimumSupportedVersionCode)
      : "";

  const selectedRecValue =
    autoRecommendation ? "auto" :
      effectiveMode !== "disabled" && vp.recommendedVersionCode > 0
        ? String(vp.recommendedVersionCode)
        : "";

  const latestVerifiedCode =
    latestAndroidRelease.versionCode !== null && latestAndroidRelease.versionCode > 0
      ? latestAndroidRelease.versionCode
      : null;

  const wouldBlockLatestPublished =
    effectiveMode === "enforce" &&
    productionReleases.length > 0 &&
    latestVerifiedCode !== null &&
    vp.minimumSupportedVersionCode > latestVerifiedCode;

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

  const recTagDisplay = autoRecommendation ? "Auto · Latest production release" :
    matchedRecRelease?.tagName ||
    vp.recommendedTag ||
    (vp.recommendedVersionCode > 0
      ? `Build ${vp.recommendedVersionCode}`
      : "None");

  return (
    <div className="space-y-6 min-w-0">
      {releasesError && (
        <AlertBanner
          tone="warning"
          title="Could not refresh Android release catalogue"
          message={`${releasesError} Showing last known release metadata; verify exact build numbers before enforcing a minimum version.`}
        />
      )}

      {/* Latest Published App Summary */}
      <SectionCard
        title="Published Android Release"
        description="Minimum and recommended version rules match published production builds from the Laterbox release catalogue."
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
              {latestVerifiedCode !== null ? `Build ${latestVerifiedCode}` : "Build unverified"} ·{" "}
              {latestAndroidRelease.publishedDateFormatted}
            </p>
          </div>

          <div className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
                Minimum Supported Release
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
                : "Disabled (All allowed)"}
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {effectiveMode === "enforce"
                ? "Older builds receive HTTP 426 and see a non-dismissible Update Required modal."
                : effectiveMode === "monitor"
                ? "Older builds are logged for compatibility checks without blocking access."
                : "Version gating, monitoring, and update prompts are turned off."}
            </p>
          </div>

          <div className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
              Recommended Release
            </p>
            <p className="mt-1 text-base font-semibold text-[var(--text-primary)] break-words">
              {recommendationEnabled
                ? recTagDisplay
                : "Off"}
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {effectiveMode === "disabled"
                ? "No update modal is shown."
                : effectiveMode === "enforce"
                ? "Builds below this release see a non-dismissible Update Required modal targeting this build."
                : recommendationEnabled
                ? "Builds below this release see a dismissible Update Available modal targeting this build."
                : "Update recommendation prompt is switched off."}
            </p>
          </div>
        </div>
      </SectionCard>

      {/* Mode-Driven Release Policy Controls */}
      <SectionCard
        title="App Update & Backend Enforcement Rules"
        description="Choose how Laterbox handles minimum supported releases and in-app update prompts."
        tooltip="Disabled allows all versions. Monitor only logs older versions and can show a dismissible Update Available prompt. Enforce blocking rejects API calls below the minimum build with HTTP 426 and shows a required update modal."
      >
        <div className="space-y-5">
          {releasesLoading && productionReleases.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Loading published Laterbox releases…
            </p>
          ) : null}

          <FormField
            asGroup
            label="Minimum version rollout mode"
            labelId="field-versionPolicy.enforcementMode-label"
            errorId="field-versionPolicy.enforcementMode-error"
            helperId="field-versionPolicy.enforcementMode-helper"
            tooltip="Always start with Monitor only first to verify active version distribution in Analytics before enabling Enforce blocking."
            helperText="Start with Monitor only to verify version-header adoption before enforcing blocking updates."
            error={modeErr}
          >
            <div
              id="field-versionPolicy.enforcementMode"
              className="grid gap-2.5 sm:grid-cols-3"
            >
              {(
                [
                  {
                    value: "disabled",
                    title: "Disabled",
                    desc: "All versions allowed, no modal",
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
                    aria-pressed={selected}
                    aria-describedby={
                      modeErr
                        ? "field-versionPolicy.enforcementMode-error"
                        : "field-versionPolicy.enforcementMode-helper"
                    }
                    onClick={() => {
                      const nextMode = opt.value;
                      if (nextMode === "disabled") closeMessageDisclosure();
                      onChange((prev) => ({
                        ...prev,
                        versionPolicy: applyVersionPolicyModeSelection(
                          prev.versionPolicy,
                          nextMode,
                          productionReleases,
                          {
                            tagName: latestAndroidRelease.tagName,
                            versionCode: latestVerifiedCode ?? 0,
                          }
                        ),
                      }));
                    }}
                    className={`min-h-[44px] rounded-xl border p-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--surface-primary)] ${
                      selected
                        ? opt.value === "enforce"
                          ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)]/60"
                          : opt.value === "monitor"
                          ? "border-[var(--status-warning)] bg-[var(--status-warning-bg)]/60"
                          : "border-[var(--accent-primary)] bg-[var(--accent-container)]/40"
                        : "border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 hover:border-[var(--border-strong)] hover:bg-[var(--surface-secondary)]"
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

          {effectiveMode === "disabled" ? (
            <AlertBanner
              tone="info"
              title="Version policy is disabled"
              message="No minimum version or update recommendation is published. Previously selected version rules have been cleared cleanly."
            />
          ) : (
            <>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      In-app update recommendation prompt
                    </p>
                    <StatusBadge tone={recommendationEnabled ? "success" : "neutral"}>
                      {effectiveMode === "enforce"
                        ? "Required with Enforce"
                        : recommendationEnabled
                        ? "Enabled"
                        : "Off"}
                    </StatusBadge>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {effectiveMode === "enforce"
                      ? "Required in Enforce blocking mode. Builds below the Recommended release show a non-dismissible Update Required modal."
                      : recommendationEnabled
                      ? "Builds below the Recommended release see a dismissible Update Available modal (once per session)."
                      : "Switch on to prompt older versions with a dismissible Update Available modal, or leave off to monitor silently."}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={recommendationEnabled}
                  disabled={effectiveMode === "enforce"}
                  onClick={() => {
                    if (effectiveMode === "enforce") return;
                    if (recommendationEnabled) closeMessageDisclosure();
                    onChange((prev) => ({
                      ...prev,
                      versionPolicy: applyMonitorRecommendationToggle(
                        prev.versionPolicy,
                        !recommendationEnabled,
                        productionReleases,
                        {
                          tagName: latestAndroidRelease.tagName,
                          versionCode: latestVerifiedCode ?? 0,
                        }
                      ),
                    }));
                  }}
                  className={`shrink-0 self-start sm:self-center rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    effectiveMode === "enforce"
                      ? "border-[var(--border-subtle)] bg-[var(--surface-primary)] text-[var(--text-tertiary)] cursor-not-allowed"
                      : recommendationEnabled
                      ? "border-[var(--status-success)]/40 bg-[var(--status-success-bg)] text-[var(--status-success)] hover:opacity-90 cursor-pointer"
                      : "border-[var(--border-subtle)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] cursor-pointer"
                  }`}
                >
                  {effectiveMode === "enforce"
                    ? "Always active"
                    : recommendationEnabled
                    ? "Turn off"
                    : "Enable prompt"}
                </button>
              </div>

              <div className={`grid gap-4 ${recommendationEnabled ? "sm:grid-cols-2" : "sm:grid-cols-1"}`}>
                <FormField
                  label="Minimum supported release"
                  htmlFor="field-versionPolicy.minimumSupportedVersionCode"
                  helperText={
                    effectiveMode === "enforce"
                      ? "Builds below this release are rejected by the backend with HTTP 426."
                      : "Builds below this release are logged in backend monitoring telemetry."
                  }
                  error={minErr}
                >
                  <LaterboxSelect
                    id="field-versionPolicy.minimumSupportedVersionCode"
                    ariaLabel="Minimum supported release"
                    value={selectedMinValue}
                    placeholder="Select published production release…"
                    hasError={Boolean(minErr)}
                    options={[
                      ...(selectedMinValue !== "" &&
                      !findReleaseByVersionCode(productionReleases, Number(selectedMinValue))
                        ? [
                            {
                              value: selectedMinValue,
                              label: `${vp.minimumSupportedTag || `Build ${selectedMinValue}`} (Unavailable)`,
                            },
                          ]
                        : []),
                      ...productionReleases.map((rel) => ({
                        value: String(rel.versionCode),
                        label: formatReleaseOptionLabel(rel),
                      })),
                    ]}
                    onChange={(val) => {
                      const chosenCode = Number(val) || 0;
                      const rel = findReleaseByVersionCode(productionReleases, chosenCode);
                      onChange((prev) => ({
                        ...prev,
                        versionPolicy: {
                          ...prev.versionPolicy,
                          minimumSupportedVersionCode: chosenCode,
                          minimumSupportedTag: rel ? rel.tagName : "",
                        },
                      }));
                    }}
                  />
                </FormField>

                {recommendationEnabled && (
                  <FormField
                    label="Recommended release"
                    htmlFor="field-versionPolicy.recommendedVersionCode"
                    helperText={
                      effectiveMode === "enforce"
                        ? "Target release installed by the non-dismissible Update Required modal for builds below this version."
                        : "Choose a specific version or follow the latest production release automatically."
                    }
                    error={recErr}
                  >
                    <LaterboxSelect
                      id="field-versionPolicy.recommendedVersionCode"
                      ariaLabel="Recommended release"
                      value={selectedRecValue}
                      placeholder="Select published production release…"
                      hasError={Boolean(recErr)}
                      options={[
                        ...(effectiveMode === "monitor" ? [{ value: "auto", label: "Auto · Latest production release" }] : []),
                        ...(selectedRecValue !== "" && selectedRecValue !== "auto" &&
                        !findReleaseByVersionCode(productionReleases, Number(selectedRecValue))
                          ? [
                              {
                                value: selectedRecValue,
                                label: `${vp.recommendedTag || `Build ${selectedRecValue}`} (Unavailable)`,
                              },
                            ]
                          : []),
                        ...productionReleases.map((rel) => ({
                          value: String(rel.versionCode),
                          label: formatReleaseOptionLabel(rel),
                        })),
                      ]}
                      onChange={(val) => {
                        const isAuto = val === "auto";
                        const chosenCode = Number(val) || 0;
                        const rel = findReleaseByVersionCode(productionReleases, chosenCode);
                        if (isAuto) {
                          closeMessageDisclosure();
                        }
                        onChange((prev) => ({
                          ...prev,
                          versionPolicy: {
                            ...prev.versionPolicy,
                            recommendLatestRelease: isAuto,
                            recommendedVersionCode: isAuto ? 0 : chosenCode,
                            recommendedTag: isAuto ? "" : rel ? rel.tagName : "",
                            updateMessage: isAuto ? "" : prev.versionPolicy.updateMessage,
                          },
                        }));
                      }}
                    />
                  </FormField>
                )}
              </div>

              {autoRecommendation && (
                <p className="text-sm text-[var(--text-secondary)]">Older builds see the standard Update Available message when a new production release is ready.</p>
              )}
              {((recommendationEnabled && !autoRecommendation) || disclosure.open) && (
                <FormField
                  label="Update prompt message (optional)"
                  htmlFor="field-versionPolicy.updateMessage"
                  helperText={
                    effectiveMode === "enforce"
                      ? "Shown inside the non-dismissible Update Required modal."
                      : "Shown inside the dismissible Update Available modal."
                  }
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
              )}

              {effectiveMode === "enforce" && vp.minimumSupportedVersionCode > 0 && (
                <AlertBanner
                  tone="danger"
                  title="Blocking enforcement selected"
                  message={`API requests below ${minTagDisplay} will receive HTTP 426 Upgrade Required. Builds below ${recTagDisplay} will see a non-dismissible Update Required modal targeting ${recTagDisplay}. Update endpoints (/updates/*) and offline local libraries remain accessible.`}
                />
              )}

              {minExceedsRecommended && (
                <AlertBanner
                  tone="warning"
                  title="Minimum version cannot exceed Recommended version"
                  message="Choose a Recommended release equal to or newer than the Minimum supported release before publishing."
                />
              )}

              {wouldBlockLatestPublished && (
                <AlertBanner
                  tone="warning"
                  title="Warning: Minimum required build is newer than Latest public APK"
                  message={`The latest public APK is ${latestAndroidRelease.tagName} (${latestVerifiedCode !== null ? `Build ${latestVerifiedCode}` : "build unverified"}). Ensure a newer APK is published before requiring Build ${vp.minimumSupportedVersionCode}.`}
                />
              )}
            </>
          )}

          {/* Backend Monitoring Readiness Telemetry */}
          {versionEnforcementSummary && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Backend Version-Check Readout{analyticsRange ? ` (${analyticsRange})` : ""}
                </p>
                <StatusBadge tone="neutral">
                  Mode: {versionEnforcementSummary.mode || "unknown"}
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
                {autoRecommendation ? "Auto" : vp.recommendedVersionCode}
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
