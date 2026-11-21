"use client";

import React from "react";
import type { ConfigPayload } from "@/lib/control-centre/types";
import { REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE } from "@/lib/control-centre/compatibility";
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
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

export function VersionPolicySection({
  config,
  latestAndroidRelease,
  fieldErrors,
  onChange,
}: VersionPolicySectionProps) {
  const vp = config.versionPolicy;
  const minErr = fieldErrors["versionPolicy.minimumSupportedVersionCode"];
  const recErr = fieldErrors["versionPolicy.recommendedVersionCode"];
  const msgErr = fieldErrors["versionPolicy.updateMessage"];

  const wouldBlockLatestPublished =
    vp.enforcementEnabled &&
    vp.minimumSupportedVersionCode > latestAndroidRelease.versionCode;

  return (
    <div className="space-y-6">
      {/* Grounded Latest Published Release Card */}
      <SectionCard
        title="Published Android Release & Compatibility Baseline"
        description="Version targeting uses Android versionCode (monotonic integer) and versionName (human-readable tag)."
        actions={
          <StatusBadge
            tone={
              latestAndroidRelease.versionCode >= REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE
                ? "success"
                : "warning"
            }
          >
            {latestAndroidRelease.versionCode >= REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE
              ? "Remote Config Supported"
              : `Predates Remote Config (vCode ${REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE}+)`}
          </StatusBadge>
        }
      >
        <div className="grid gap-4 sm:grid-cols-3 text-xs">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <p className="font-mono-meta text-[11px] uppercase text-[var(--text-tertiary)]">
              Latest Public APK
            </p>
            <p className="mt-1 font-mono-meta text-base font-semibold text-[var(--text-primary)]">
              {latestAndroidRelease.tagName} (vCode {latestAndroidRelease.versionCode})
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              Published {latestAndroidRelease.publishedDateFormatted}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <p className="font-mono-meta text-[11px] uppercase text-[var(--text-tertiary)]">
              Remote Control Plane Support
            </p>
            <p className="mt-1 font-mono-meta text-base font-semibold text-[var(--text-primary)]">
              vCode {REMOTE_CONFIG_MIN_ANDROID_VERSION_CODE}+
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              Implemented on Android main; older APKs ({latestAndroidRelease.tagName}) ignore remote policies.
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
            <p className="font-mono-meta text-[11px] uppercase text-[var(--text-tertiary)]">
              Active Policy Mode
            </p>
            <p className="mt-1 font-mono-meta text-base font-semibold text-[var(--text-primary)]">
              {vp.enforcementEnabled ? "Blocking Enforced" : "Advisory Prompt"}
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {vp.enforcementEnabled
                ? "Compatible clients below minimum version show Update Required."
                : "Shows a dismissible update banner in Inbox."}
            </p>
          </div>
        </div>
      </SectionCard>

      {/* Version Policy Controls */}
      <SectionCard
        title="Version & Release Policy"
        description="Configure advisory upgrade nudges and optional hard minimum version requirements for compatible Android installs."
      >
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              label="Minimum Supported Version Code"
              htmlFor="field-versionPolicy.minimumSupportedVersionCode"
              helperText="Integer versionCode (e.g. 62). Set 0 for unrestricted."
              error={minErr}
            >
              <input
                id="field-versionPolicy.minimumSupportedVersionCode"
                type="number"
                min={0}
                value={vp.minimumSupportedVersionCode}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  onChange((prev) => ({
                    ...prev,
                    versionPolicy: {
                      ...prev.versionPolicy,
                      minimumSupportedVersionCode: val,
                    },
                  }));
                }}
                className={`${inputClassName(Boolean(minErr))} font-mono-meta`}
              />
            </FormField>

            <FormField
              label="Recommended Version Code"
              htmlFor="field-versionPolicy.recommendedVersionCode"
              helperText="Clients below this receive a dismissible update prompt."
              error={recErr}
            >
              <input
                id="field-versionPolicy.recommendedVersionCode"
                type="number"
                min={0}
                value={vp.recommendedVersionCode}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  onChange((prev) => ({
                    ...prev,
                    versionPolicy: {
                      ...prev.versionPolicy,
                      recommendedVersionCode: val,
                    },
                  }));
                }}
                className={`${inputClassName(Boolean(recErr))} font-mono-meta`}
              />
            </FormField>

            <FormField
              label="Recommended Release Tag"
              htmlFor="field-versionPolicy.recommendedTag"
              helperText="Human-readable versionName tag (e.g. v1.0.62)."
            >
              <input
                id="field-versionPolicy.recommendedTag"
                type="text"
                placeholder="v1.0.62"
                maxLength={32}
                value={vp.recommendedTag}
                onChange={(e) => {
                  const recommendedTag = e.target.value;
                  onChange((prev) => ({
                    ...prev,
                    versionPolicy: { ...prev.versionPolicy, recommendedTag },
                  }));
                }}
                className={`${inputClassName(false)} font-mono-meta`}
              />
            </FormField>
          </div>

          <FormField
            label="Update Prompt Message"
            htmlFor="field-versionPolicy.updateMessage"
            helperText="Plain-text guidance shown in the update banner or blocking update dialog."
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
              placeholder="Please update Laterbox to receive the latest streaming and stability fixes."
              className={inputClassName(Boolean(msgErr))}
            />
          </FormField>

          <label className="flex items-start gap-3 rounded-xl border border-[var(--status-warning)]/35 bg-[var(--status-warning-bg)] p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={vp.enforcementEnabled}
              onChange={(e) => {
                const enforcementEnabled = e.target.checked;
                onChange((prev) => ({
                  ...prev,
                  versionPolicy: { ...prev.versionPolicy, enforcementEnabled },
                }));
              }}
              className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
            />
            <div className="text-xs space-y-1">
              <p className="font-semibold text-[var(--status-warning)]">
                Enforce Minimum Version (Blocking Update Required Dialog)
              </p>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                When enabled, compatible Android installs below{" "}
                <span className="font-mono-meta font-semibold">
                  vCode {vp.minimumSupportedVersionCode || "?"}
                </span>{" "}
                display a non-dismissible Update Required dialog until the user updates.
              </p>
            </div>
          </label>

          {wouldBlockLatestPublished && (
            <AlertBanner
              tone="warning"
              title="Warning: Minimum Supported Version exceeds latest published APK"
              message={`You are enabling blocking enforcement for vCode < ${vp.minimumSupportedVersionCode}, while the latest public APK is ${latestAndroidRelease.tagName} (vCode ${latestAndroidRelease.versionCode}). Ensure a newer APK is published before enforcing this threshold on users.`}
            />
          )}
        </div>
      </SectionCard>
    </div>
  );
}
