"use client";

import React from "react";
import type {
  ConfigPayload,
  ReleaseCatalogueEntry,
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
  fieldErrors,
  onChange,
}: VersionPolicySectionProps) {
  const vp = config.versionPolicy;
  const minErr = fieldErrors["versionPolicy.minimumSupportedVersionCode"];
  const recErr = fieldErrors["versionPolicy.recommendedVersionCode"];
  const msgErr = fieldErrors["versionPolicy.updateMessage"];

  const matchedMinRelease = findReleaseByCode(
    releases,
    vp.minimumSupportedVersionCode
  );
  const matchedRecRelease = findReleaseByCode(
    releases,
    vp.recommendedVersionCode
  );

  const selectedMinValue =
    vp.enforcementEnabled && vp.minimumSupportedVersionCode > 0
      ? String(vp.minimumSupportedVersionCode)
      : "0";

  const selectedRecValue =
    vp.recommendedVersionCode > 0 ? String(vp.recommendedVersionCode) : "0";

  const wouldBlockLatestPublished =
    vp.enforcementEnabled &&
    vp.minimumSupportedVersionCode > latestAndroidRelease.versionCode &&
    latestAndroidRelease.versionCode > 0;

  const minExceedsRecommended =
    vp.enforcementEnabled &&
    vp.minimumSupportedVersionCode > 0 &&
    vp.recommendedVersionCode > 0 &&
    vp.minimumSupportedVersionCode > vp.recommendedVersionCode;

  return (
    <div className="space-y-6">
      {/* Latest Published App Summary */}
      <SectionCard
        title="Published Android Release"
        description="Version rules match against verified release builds from the Laterbox distribution catalogue."
        actions={
          <StatusBadge tone="success">
            Latest: {latestAndroidRelease.tagName}
          </StatusBadge>
        }
      >
        <div className="grid gap-4 sm:grid-cols-3 text-xs">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
              Latest Public Release
            </p>
            <p className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              {latestAndroidRelease.tagName}
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              Build {latestAndroidRelease.versionCode} ·{" "}
              {latestAndroidRelease.publishedDateFormatted}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
              Required Minimum
            </p>
            <p className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              {vp.enforcementEnabled && vp.minimumSupportedVersionCode > 0
                ? matchedMinRelease?.tagName ||
                  `Build ${vp.minimumSupportedVersionCode}`
                : "Off (All allowed)"}
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {vp.enforcementEnabled
                ? "Older compatible versions see a blocking update dialog."
                : "Users on older builds are not blocked."}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
              Recommended Version
            </p>
            <p className="mt-1 text-base font-semibold text-[var(--text-primary)]">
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
        title="App Update & Version Rules"
        description="Choose releases directly from the Laterbox release list—no manual build numbers or tags needed."
      >
        <div className="space-y-5">
          {releasesLoading && releases.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Loading published Laterbox releases…
            </p>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Minimum required app version"
              htmlFor="field-versionPolicy.minimumSupportedVersionCode"
              helperText="Blocks compatible older versions until they update. Choose 'Off' to allow all versions."
              error={minErr}
            >
              <select
                id="field-versionPolicy.minimumSupportedVersionCode"
                value={selectedMinValue}
                onChange={(e) => {
                  const chosenCode = Number(e.target.value) || 0;
                  onChange((prev) => ({
                    ...prev,
                    versionPolicy: {
                      ...prev.versionPolicy,
                      minimumSupportedVersionCode: chosenCode,
                      enforcementEnabled: chosenCode > 0,
                    },
                  }));
                }}
                className={inputClassName(Boolean(minErr))}
              >
                <option value="0">Off — all versions allowed</option>
                {selectedMinValue !== "0" &&
                !findReleaseByCode(releases, Number(selectedMinValue)) ? (
                  <option value={selectedMinValue}>
                    Custom Build {selectedMinValue}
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
              label="Recommend updating to"
              htmlFor="field-versionPolicy.recommendedVersionCode"
              helperText="Shows an unobtrusive, dismissible update card to anyone on an earlier version."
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

          <details className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3.5 py-2.5 text-xs">
            <summary className="cursor-pointer font-medium text-[var(--text-secondary)]">
              Technical details
            </summary>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-3 text-[11px] font-mono-meta text-[var(--text-secondary)]">
              <div>
                <span className="text-[var(--text-tertiary)]">Min Build:</span>{" "}
                {vp.minimumSupportedVersionCode} (
                {vp.enforcementEnabled ? "enforced" : "off"})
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
