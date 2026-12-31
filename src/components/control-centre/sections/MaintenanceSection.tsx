"use client";

import React, { useState } from "react";
import {
  LaterboxDateTimePicker,
  LaterboxSelect,
} from "@/components/control-centre/ui/LaterboxPickers";
import type {
  AnnouncementItem,
  ConfigPayload,
  MaintenanceMode,
  ReleaseCatalogueEntry,
  UiSurface,
} from "@/lib/control-centre/types";
import {
  APP_SURFACE_OPTIONS,
  BANNER_TONE_OPTIONS,
  MAINTENANCE_MODE_DESCRIPTIONS,
  applyMaintenanceModeSelection,
  applyNoticeScheduleUpdate,
  formatNoticeVersionRangeShort,
  formatNoticeVersionRangeSummary,
  formatScheduleSummary,
  formatSurfaceList,
  getBannerToneOption,
  type NoticeScheduleFieldsState,
  resolveBannerTone,
  validateMaintenanceInline,
} from "@/lib/control-centre/maintenance-state";
import {
  FormField,
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";
import {
  createInitialMaintenanceDisclosureState,
  hasMaintenanceAnnouncementDisclosureError,
  isMaintenanceAnnouncementDisclosureOpen,
  reconcileMaintenanceDisclosureState,
  setMaintenanceAnnouncementDisclosureOpen,
  type ValidationFocusRequest,
} from "@/lib/control-centre/validation-disclosure";

interface MaintenanceSectionProps {
  config: ConfigPayload;
  destinations: string[];
  fieldErrors: Record<string, string>;
  focusRequest?: ValidationFocusRequest | null;
  releases?: ReleaseCatalogueEntry[];
  latestAndroidRelease?: { tagName: string; versionCode: number };
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

const MODE_OPTIONS: MaintenanceMode[] = ["none", "partial", "full"];

function getNoticeSurfaces(ann: AnnouncementItem): UiSurface[] {
  if (ann.surfaces && ann.surfaces.length > 0) return ann.surfaces;
  return [ann.surface || "inbox"];
}

interface NoticeScheduleFieldsProps {
  idPrefix: string;
  value: NoticeScheduleFieldsState;
  startsAtError?: string | null;
  endsAtError?: string | null;
  onPatch: (patch: Partial<NoticeScheduleFieldsState>) => void;
}

function NoticeScheduleFields({
  idPrefix,
  value,
  startsAtError,
  endsAtError,
  onPatch,
}: NoticeScheduleFieldsProps) {
  const hasSchedule = Boolean(
    value.starts_at || value.ends_at || (value.duration_hours ?? 0) > 0
  );

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)]/70 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Schedule
          </p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {formatScheduleSummary(value)}
          </p>
        </div>
        {hasSchedule ? (
          <button
            type="button"
            onClick={() =>
              onPatch({
                starts_at: null,
                ends_at: null,
                duration_hours: 0,
              })
            }
            className="min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-2 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Clear Schedule
          </button>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <FormField
          label="Starts at (WAT)"
          htmlFor={`${idPrefix}.starts_at`}
          helperText="West Africa Time — defaults to immediately"
          error={startsAtError}
        >
          <LaterboxDateTimePicker
            id={`${idPrefix}.starts_at`}
            ariaLabel="Starts at (WAT)"
            valueIso={value.starts_at}
            placeholder="Immediately"
            hasError={Boolean(startsAtError)}
            onChangeIso={(nextIso) => onPatch({ starts_at: nextIso })}
          />
        </FormField>

        <FormField
          label="Ends at (WAT)"
          htmlFor={`${idPrefix}.ends_at`}
          helperText="West Africa Time — defaults to no expiry"
          error={endsAtError}
        >
          <LaterboxDateTimePicker
            id={`${idPrefix}.ends_at`}
            ariaLabel="Ends at (WAT)"
            valueIso={value.ends_at}
            placeholder="No expiry"
            hasError={Boolean(endsAtError)}
            onChangeIso={(nextIso) => onPatch({ ends_at: nextIso })}
          />
        </FormField>

        <FormField
          label="Duration (hours)"
          htmlFor={`${idPrefix}.duration_hours`}
          helperText="0 = no expiry (ignored if Ends at set)"
        >
          <input
            id={`${idPrefix}.duration_hours`}
            type="number"
            min={0}
            step="0.5"
            placeholder="0"
            value={value.duration_hours ?? 0}
            onChange={(e) =>
              onPatch({
                duration_hours: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className={`${inputClassName(false)} font-mono-meta`}
          />
        </FormField>
      </div>
    </div>
  );
}

export function MaintenanceSection({
  config,
  destinations,
  fieldErrors,
  focusRequest = null,
  releases = [],
  latestAndroidRelease,
  onChange,
}: MaintenanceSectionProps) {
  const { maintenance, announcements } = config;

  const [disclosureState, setDisclosureState] = useState(() =>
    createInitialMaintenanceDisclosureState(announcements, fieldErrors, focusRequest)
  );
  const reconciledDisclosureState = reconcileMaintenanceDisclosureState(
    disclosureState,
    announcements,
    fieldErrors,
    focusRequest
  );
  if (reconciledDisclosureState !== disclosureState) {
    setDisclosureState(reconciledDisclosureState);
  }

  const inlineErrors = validateMaintenanceInline(maintenance);
  const inlineMap: Record<string, string> = {};
  for (const err of inlineErrors) {
    inlineMap[err.field] = err.message;
  }

  const modeError = fieldErrors["maintenance.mode"] || inlineMap["maintenance.mode"] || null;
  const messageError =
    fieldErrors["maintenance.message"] || inlineMap["maintenance.message"] || null;

  function selectMode(mode: MaintenanceMode) {
    onChange((prev) => ({
      ...prev,
      maintenance: applyMaintenanceModeSelection(prev.maintenance, mode),
    }));
  }

  function addAnnouncement() {
    let idx = announcements.length + 1;
    const existing = new Set(announcements.map((a) => a.id));
    while (existing.has(`notice-${idx}`)) {
      idx += 1;
    }
    const item: AnnouncementItem = {
      id: `notice-${idx}`,
      title: "",
      message: "New feature tip or service update for Laterbox users.",
      severity: "info",
      surface: "inbox",
      surfaces: ["inbox"],
      dismissible: true,
      actionLabel: "",
      actionDestination: "",
      minVersionCode: 0,
      maxVersionCode: 0,
      enabled: true,
    };
    onChange((prev) => ({ ...prev, announcements: [...prev.announcements, item] }));
  }

  const activeModeInfo = MAINTENANCE_MODE_DESCRIPTIONS[maintenance.mode];
  const selectedBannerTone = resolveBannerTone(maintenance.bannerTone);
  const selectedToneOption = getBannerToneOption(selectedBannerTone);
  const stripVisible =
    maintenance.enabled || Boolean(maintenance.showBannerInNormalMode);

  const stripTheme =
    maintenance.mode === "full"
      ? {
          bg: "bg-[#B71C1C]",
          badgeLabel: "Urgent maintenance",
          defaultText: "Laterbox online services are temporarily down for scheduled maintenance.",
        }
      : maintenance.mode === "partial"
      ? {
          bg: "bg-[#E65100]",
          badgeLabel: "Partial maintenance",
          defaultText: "Online streaming and Assistant are paused; saved items work offline.",
        }
      : {
          bg: selectedToneOption.previewBgClass,
          badgeLabel: `${selectedToneOption.label} — ${selectedToneOption.semanticLabel}`,
          defaultText: "Your announcement message will appear here.",
        };

  return (
    <div className="space-y-6">
      {/* Global Service Status & Top Strip Banner */}
      <SectionCard
        title="App Status & Top Strip Banner (Global)"
        description="Applies globally to all supported Android builds (no per-version targeting). Service availability controls and announcement banner presentation are configured independently. To target specific Android build ranges, use Screen Notices below."
        tooltip="Service Availability controls whether online services run or pause. Top Strip Announcement controls the persistent top banner message and colour without changing service health."
        actions={
          maintenance.enabled ? (
            <StatusBadge tone={maintenance.mode === "full" ? "danger" : "warning"}>
              {maintenance.mode === "full" ? "Full Maintenance" : "Partial Maintenance"}
            </StatusBadge>
          ) : maintenance.showBannerInNormalMode ? (
            <StatusBadge tone={selectedToneOption.badgeTone}>
              {selectedToneOption.label} Banner Active
            </StatusBadge>
          ) : (
            <StatusBadge tone="success">Normal Operation</StatusBadge>
          )
        }
      >
        <div className="space-y-6">
          {/* Sub-area 1: Service Availability */}
          <div className="space-y-4">
            <div className="space-y-0.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Service Availability
              </h4>
              <p className="text-xs text-[var(--text-secondary)]">
                Controls whether online streaming, catalogue lookups, and AI Assistant run normally or pause for maintenance.
              </p>
            </div>

            {/* 3-mode selector */}
            <div id="field-maintenance.mode" className="space-y-2">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Service Status Mode
              </p>
              <div className="grid gap-3 md:grid-cols-3">
                {MODE_OPTIONS.map((modeOption) => {
                  const desc = MAINTENANCE_MODE_DESCRIPTIONS[modeOption];
                  const selected = maintenance.mode === modeOption;
                  const swatch =
                    modeOption === "none"
                      ? "bg-[#1B5E20]"
                      : modeOption === "partial"
                      ? "bg-[#E65100]"
                      : "bg-[#B71C1C]";
                  const activeBorder =
                    modeOption === "none"
                      ? "border-emerald-600 bg-emerald-50/60 dark:border-emerald-500/70 dark:bg-emerald-950/25"
                      : modeOption === "partial"
                      ? "border-amber-600 bg-amber-50/70 dark:border-amber-500/70 dark:bg-amber-950/25"
                      : "border-rose-600 bg-rose-50/70 dark:border-rose-500/70 dark:bg-rose-950/25";

                  return (
                    <button
                      key={modeOption}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => selectMode(modeOption)}
                      className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                        selected
                          ? activeBorder
                          : "border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${swatch}`} />
                          {desc.label}
                        </span>
                        <span
                          className={`h-4 w-4 shrink-0 rounded-full border flex items-center justify-center ${
                            selected
                              ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
                              : "border-[var(--border-strong)]"
                          }`}
                        >
                          {selected ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-white" />
                          ) : null}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {desc.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
              {modeError ? (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {modeError}
                </p>
              ) : null}
            </div>

            {/* Local offline setting (only when maintenance is active) */}
            {maintenance.enabled ? (
              <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/40 p-3 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={maintenance.allowLocalOfflineAccess}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      maintenance: {
                        ...prev.maintenance,
                        allowLocalOfflineAccess: e.target.checked,
                      },
                    }))
                  }
                  className="mt-0.5 rounded border-[var(--border-strong)]"
                />
                <span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    Keep local library, Reader, and offline downloads usable
                  </span>{" "}
                  while remote streaming and AI Assistant are paused.
                </span>
              </label>
            ) : null}

            <ul className="space-y-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)]">
              {activeModeInfo.impact.map((line) => (
                <li key={line}>• {line}</li>
              ))}
            </ul>
          </div>

          <hr className="border-[var(--border-subtle)]" />

          {/* Sub-area 2: Top Strip Announcement */}
          <div className="space-y-4">
            <div className="space-y-0.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Top Strip Announcement
              </h4>
              <p className="text-xs text-[var(--text-secondary)]">
                Controls the persistent single-line top strip message, visual emphasis, and optional schedule.
              </p>
            </div>

            {/* Normal Mode Banner Toggle */}
            {!maintenance.enabled ? (
              <label className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-3.5 cursor-pointer">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Display announcement banner
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    Show a persistent scrolling strip at the top of the app while all services remain fully online.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(maintenance.showBannerInNormalMode)}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      maintenance: {
                        ...prev.maintenance,
                        showBannerInNormalMode: e.target.checked,
                      },
                    }))
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-primary)] rounded"
                />
              </label>
            ) : null}

            {/* Announcement Banner Appearance (shown when normal-mode banner is enabled, or dimmed while maintenance overrides it) */}
            {(maintenance.showBannerInNormalMode || maintenance.enabled) ? (
            <div id="field-maintenance.bannerTone" className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Announcement Banner Appearance
                </p>
                {maintenance.enabled ? (
                  <span className="text-[11px] text-[var(--text-tertiary)]">
                    Overridden by {maintenance.mode === "full" ? "Full" : "Partial"} Maintenance while active
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                    {selectedToneOption.label} · {selectedToneOption.semanticLabel}
                  </span>
                )}
              </div>

              <div
                role="radiogroup"
                aria-label="Announcement banner colour"
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
              >
                {BANNER_TONE_OPTIONS.map((option) => {
                  const selected = selectedBannerTone === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={maintenance.enabled}
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          maintenance: {
                            ...prev.maintenance,
                            bannerTone: option.id,
                          },
                        }))
                      }
                      className={`min-h-[44px] min-w-0 text-left rounded-xl border px-3 py-2.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                        maintenance.enabled
                          ? "opacity-55 cursor-not-allowed border-[var(--border-subtle)] bg-[var(--surface-secondary)]/30"
                          : selected
                          ? `${option.selectedCardClass} cursor-pointer`
                          : "border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 hover:border-[var(--border-strong)] cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] truncate">
                          <span
                            className={`h-3 w-3 shrink-0 rounded-full ${option.swatchClass} ring-1 ring-black/15 dark:ring-white/20`}
                          />
                          {option.label}
                        </span>
                        <span
                          className={`h-3.5 w-3.5 shrink-0 rounded-full border flex items-center justify-center ${
                            selected
                              ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
                              : "border-[var(--border-strong)]"
                          }`}
                        >
                          {selected ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-white" />
                          ) : null}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-[var(--text-secondary)]">
                        {option.semanticLabel}
                      </p>
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                The banner colour controls the announcement&apos;s visual emphasis only. It does not pause services or change platform health.
              </p>

              {!maintenance.enabled && selectedBannerTone !== "success" ? (
                <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
                  Compatibility note: Clients older than the next Android release (such as v1.0.97) will still show the default green strip until updated.
                </p>
              ) : null}
            </div>
            ) : null}

            {/* Notice message & Live Top Strip Preview */}
            <div className="space-y-3">
              <FormField
                label="Top strip message"
                htmlFor="field-maintenance.message"
                required={stripVisible}
                error={messageError}
                helperText="Scrolls gently across a compact single-line strip at the very top of every screen in Laterbox."
              >
                <textarea
                  id="field-maintenance.message"
                  rows={2}
                  placeholder="e.g. Streaming providers are temporarily undergoing maintenance. Saved links and downloads still work offline."
                  value={maintenance.message}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      maintenance: { ...prev.maintenance, message: e.target.value },
                    }))
                  }
                  className={inputClassName(Boolean(messageError))}
                />
              </FormField>

              {/* Live Top Strip Preview */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-tertiary)]">
                    App Top Strip Preview
                  </p>
                  {stripVisible ? (
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      {stripTheme.badgeLabel}
                    </span>
                  ) : null}
                </div>
                {stripVisible ? (
                  <div
                    className={`${stripTheme.bg} text-white rounded-lg px-3 py-2 flex items-center gap-2.5 shadow-xs overflow-hidden`}
                  >
                    <span className="shrink-0 inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[11px] font-bold">
                      !
                    </span>
                    <p className="min-w-0 text-xs font-medium truncate">
                      {maintenance.message.trim() || stripTheme.defaultText}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--text-tertiary)]">
                    Top strip is hidden while running normally.
                  </div>
                )}
              </div>
            </div>

            <NoticeScheduleFields
              idPrefix="field-maintenance"
              value={maintenance}
              startsAtError={fieldErrors["maintenance.starts_at"]}
              endsAtError={fieldErrors["maintenance.ends_at"] || inlineMap["maintenance.ends_at"]}
              onPatch={(patch) =>
                onChange((prev) => ({
                  ...prev,
                  maintenance: applyNoticeScheduleUpdate(prev.maintenance, patch),
                }))
              }
            />
          </div>
        </div>
      </SectionCard>

      {/* Targeted Screen Notices */}
      <SectionCard
        title={`Screen Notices (${announcements.length} / 5)`}
        description="Show non-intrusive floating notices anchored near the bottom of specific screens. Select one or more screens for each notice."
        actions={
          <button
            type="button"
            disabled={announcements.length >= 5}
            onClick={addAnnouncement}
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] disabled:opacity-40 cursor-pointer"
          >
            + Add Notice
          </button>
        }
      >
        {announcements.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center space-y-1.5">
            <p className="text-xs font-medium text-[var(--text-primary)]">
              No active screen notices
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Add a notice to share helpful tips or targeted updates on Home, Inbox, Watch Tab, Profile, Downloads, Collections, Archive, or Assistant.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {announcements.map((ann, idx) => {
              const targetSurfaces = getNoticeSurfaces(ann);
              const itemErr = fieldErrors[`announcements[${idx}]`];
              const actionLabelErr = fieldErrors[`announcements[${idx}].actionLabel`];
              const dismissibleErr = fieldErrors[`announcements[${idx}].dismissible`];
              const msgErr = fieldErrors[`announcements[${idx}].message`];
              const destErr = fieldErrors[`announcements[${idx}].actionDestination`];
              const minVerErr = fieldErrors[`announcements[${idx}].minVersionCode`];
              const titleErr = fieldErrors[`announcements[${idx}].title`];
              const maxVerErr = fieldErrors[`announcements[${idx}].maxVersionCode`];
              const rangeShortLabel = formatNoticeVersionRangeShort(
                ann.minVersionCode,
                ann.maxVersionCode
              );
              const rangeFullSummary = formatNoticeVersionRangeSummary(
                ann.minVersionCode,
                ann.maxVersionCode
              );
              const releaseReferenceItems =
                releases.length > 0
                  ? releases.slice(0, 4).map((rel) => ({
                      tagName: rel.tagName,
                      versionCode: rel.versionCode,
                    }))
                  : latestAndroidRelease
                  ? [latestAndroidRelease]
                  : [];

              function updateThis(patch: Partial<AnnouncementItem>) {
                onChange((prev) => {
                  const next = [...prev.announcements];
                  next[idx] = { ...next[idx], ...patch };
                  return { ...prev, announcements: next };
                });
              }

              function toggleSurface(surfaceId: UiSurface) {
                const exists = targetSurfaces.includes(surfaceId);
                let nextSurfaces: UiSurface[];
                if (exists) {
                  if (targetSurfaces.length <= 1) return; // Require at least 1 screen
                  nextSurfaces = targetSurfaces.filter((s) => s !== surfaceId);
                } else {
                  nextSurfaces = [...targetSurfaces, surfaceId];
                }
                updateThis({
                  surfaces: nextSurfaces,
                  surface: nextSurfaces[0],
                });
              }

              return (
                <div
                  key={ann.id}
                  id={`field-announcements[${idx}]`}
                  tabIndex={-1}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-4 space-y-4"
                >
                  {itemErr && <p role="alert" className="text-xs text-[var(--status-danger)]">{itemErr}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Notice #{idx + 1}
                      </span>
                      <StatusBadge tone={ann.enabled ? "success" : "neutral"}>
                        {ann.enabled ? "Active" : "Paused"}
                      </StatusBadge>
                      <StatusBadge tone={ann.minVersionCode > 0 || ann.maxVersionCode > 0 ? "accent" : "neutral"}>
                        {rangeShortLabel}
                      </StatusBadge>
                      <span className="text-[11px] text-[var(--text-tertiary)] break-words">
                        {formatSurfaceList(targetSurfaces)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateThis({ enabled: !ann.enabled })}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                      >
                        {ann.enabled ? "Pause" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChange((prev) => ({
                            ...prev,
                            announcements: prev.announcements.filter((_, i) => i !== idx),
                          }))
                        }
                        className="rounded-lg border border-rose-300 px-2.5 py-1 text-[11px] text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {/* Multi-surface selector */}
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-[var(--text-secondary)]">
                      Show on screens
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {APP_SURFACE_OPTIONS.map((surfaceOpt) => {
                        const checked = targetSurfaces.includes(surfaceOpt.id);
                        return (
                          <label
                            key={surfaceOpt.id}
                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                              checked
                                ? "border-[var(--accent-primary)] bg-[var(--surface-primary)] font-medium text-[var(--text-primary)]"
                                : "border-[var(--border-subtle)] bg-[var(--surface-secondary)]/40 text-[var(--text-secondary)]"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSurface(surfaceOpt.id)}
                              className="h-3.5 w-3.5 accent-[var(--accent-primary)] rounded"
                            />
                            <span>{surfaceOpt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Message + Priority */}
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px]">
                    <FormField
                      label="Notice text"
                      htmlFor={`field-announcements[${idx}].message`}
                      required
                      error={msgErr}
                    >
                      <textarea
                        id={`field-announcements[${idx}].message`}
                        rows={2}
                        placeholder="Write a concise notice shown near the bottom of the chosen screen(s)."
                        value={ann.message}
                        onChange={(e) => updateThis({ message: e.target.value })}
                        className={inputClassName(Boolean(msgErr))}
                      />
                    </FormField>

                    <FormField label="Importance">
                      <LaterboxSelect
                        ariaLabel="Announcement importance"
                        value={ann.severity}
                        options={[
                          { value: "info", label: "Info (Calm)" },
                          { value: "warning", label: "Warning (Amber)" },
                          { value: "critical", label: "Important (Red)" },
                        ]}
                        onChange={(val) =>
                          updateThis({
                            severity: val as AnnouncementItem["severity"],
                          })
                        }
                      />
                    </FormField>
                  </div>

                  {/* Floating Notice Preview */}
                  <div className="space-y-1.5">
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs ${
                        ann.severity === "critical"
                          ? "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800/80 dark:bg-rose-950/40 dark:text-rose-100"
                          : ann.severity === "warning"
                          ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-100"
                          : "border-[var(--border-subtle)] bg-[var(--surface-primary)] text-[var(--text-primary)]"
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        {ann.title.trim() ? (
                          <p className="font-semibold">{ann.title.trim()}</p>
                        ) : null}
                        <p className="opacity-90 break-words">
                          {ann.message.trim() || "Notice preview text"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {ann.actionDestination.trim() ? (
                          <span className="rounded-md border border-current/25 px-2.5 py-1 text-[11px] font-semibold">
                            {ann.actionLabel.trim() || "View"}
                          </span>
                        ) : null}
                        {ann.dismissible ? (
                          <span className="text-[11px] opacity-65">Dismiss ✕</span>
                        ) : null}
                      </div>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Target audience: <span className="font-medium text-[var(--text-primary)]">{formatSurfaceList(targetSurfaces)}</span> •{" "}
                      <span className="font-mono-meta">{rangeFullSummary}</span>
                    </p>
                  </div>

                  {/* Inline Schedule section */}
                  <NoticeScheduleFields
                    idPrefix={`field-announcements[${idx}]`}
                    value={ann}
                    startsAtError={fieldErrors[`announcements[${idx}].starts_at`]}
                    endsAtError={fieldErrors[`announcements[${idx}].ends_at`]}
                    onPatch={(patch) => {
                      const updated = applyNoticeScheduleUpdate(ann, patch);
                      updateThis({
                        starts_at: updated.starts_at,
                        ends_at: updated.ends_at,
                        duration_hours: updated.duration_hours,
                        expires_at: updated.expires_at,
                      });
                    }}
                  />

                  {/* Optional title, button, dismissal & version filter */}
                  <details
                    open={isMaintenanceAnnouncementDisclosureOpen(
                      reconciledDisclosureState,
                      ann,
                      hasMaintenanceAnnouncementDisclosureError(fieldErrors, idx)
                    )}
                    onToggle={(e) => {
                      const nextOpen = e.currentTarget.open;
                      setDisclosureState((prev) =>
                        setMaintenanceAnnouncementDisclosureOpen(prev, ann.id, nextOpen)
                      );
                    }}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)]/70 px-3 py-2 text-xs"
                  >
                    <summary className="cursor-pointer font-medium text-[var(--text-secondary)]">
                      Optional title, action button &amp; Android build (versionCode) limits
                    </summary>
                    <div className="mt-3 space-y-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <FormField
                          label="Optional Title"
                          htmlFor={`field-announcements[${idx}].title`}
                          error={titleErr}
                        >
                          <input
                            id={`field-announcements[${idx}].title`}
                            type="text"
                            placeholder="Leave blank for compact notice"
                            value={ann.title}
                            onChange={(e) => updateThis({ title: e.target.value })}
                            className={inputClassName(Boolean(titleErr))}
                          />
                        </FormField>
                        <FormField label="Button Label" htmlFor={`field-announcements[${idx}].actionLabel`} errorId={`field-announcements[${idx}].actionLabel-error`} error={actionLabelErr}>
                          <input
                            type="text"
                            id={`field-announcements[${idx}].actionLabel`}
                            aria-describedby={actionLabelErr ? `field-announcements[${idx}].actionLabel-error` : undefined}
                            placeholder="e.g. Open, Learn more"
                            value={ann.actionLabel}
                            onChange={(e) => updateThis({ actionLabel: e.target.value })}
                            className={inputClassName(Boolean(actionLabelErr))}
                          />
                        </FormField>
                        <FormField
                          label="Button Destination"
                          htmlFor={`field-announcements[${idx}].actionDestination`}
                          error={destErr}
                        >
                          <input
                            id={`field-announcements[${idx}].actionDestination`}
                            type="text"
                            list="maintenance-destinations"
                            placeholder="Screen name or https:// URL"
                            value={ann.actionDestination}
                            onChange={(e) =>
                              updateThis({ actionDestination: e.target.value })
                            }
                            className={inputClassName(Boolean(destErr))}
                          />
                        </FormField>
                      </div>

                      <div className="flex flex-wrap items-center gap-4">
                        <label htmlFor={`field-announcements[${idx}].dismissible`} className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                          <input
                            id={`field-announcements[${idx}].dismissible`}
                            aria-describedby={dismissibleErr ? `field-announcements[${idx}].dismissible-error` : undefined}
                            type="checkbox"
                            checked={ann.dismissible}
                            onChange={(e) => updateThis({ dismissible: e.target.checked })}
                            className={`${inputClassName(Boolean(dismissibleErr))} !w-4 !min-h-4 !p-0`}
                          />
                          Allow users to dismiss this notice
                        </label>
                        {dismissibleErr && <p id={`field-announcements[${idx}].dismissible-error`} role="alert" className="text-xs text-[var(--status-danger)]">{dismissibleErr}</p>}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <FormField
                          label="Minimum Android build (versionCode, inclusive)"
                          htmlFor={`field-announcements[${idx}].minVersionCode`}
                          helperText="Enter 0 for no lower limit. Must be an integer versionCode (not a version name like 1.0.68)."
                          error={minVerErr}
                        >
                          <input
                            id={`field-announcements[${idx}].minVersionCode`}
                            type="number"
                            min={0}
                            value={ann.minVersionCode}
                            onChange={(e) =>
                              updateThis({
                                minVersionCode: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className={`${inputClassName(Boolean(minVerErr))} font-mono-meta`}
                          />
                        </FormField>
                        <FormField
                          label="Maximum Android build (versionCode, inclusive)"
                          htmlFor={`field-announcements[${idx}].maxVersionCode`}
                          helperText="Enter 0 for no cap. Inclusive: max = 67 includes build 67 and excludes build 68+."
                          error={maxVerErr}
                        >
                          <input
                            id={`field-announcements[${idx}].maxVersionCode`}
                            type="number"
                            min={0}
                            value={ann.maxVersionCode}
                            onChange={(e) =>
                              updateThis({
                                maxVersionCode: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className={`${inputClassName(Boolean(maxVerErr))} font-mono-meta`}
                          />
                        </FormField>
                      </div>

                      {releaseReferenceItems.length > 0 && (
                        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                          <span className="font-medium text-[var(--text-primary)]">
                            Recent release versionCodes:
                          </span>{" "}
                          {releaseReferenceItems.map((rel, relIdx) => (
                            <span key={`${rel.tagName}-${rel.versionCode}`}>
                              {relIdx > 0 ? " • " : ""}
                              <span className="font-mono-meta">
                                {rel.tagName} → {rel.versionCode}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
        )}

        <datalist id="maintenance-destinations">
          {destinations.map((dest) => (
            <option key={dest} value={dest} />
          ))}
        </datalist>
      </SectionCard>
    </div>
  );
}
