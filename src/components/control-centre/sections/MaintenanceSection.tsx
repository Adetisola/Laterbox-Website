"use client";

import React from "react";
import type {
  AnnouncementItem,
  ConfigPayload,
  MaintenanceMode,
} from "@/lib/control-centre/types";
import {
  MAINTENANCE_MODE_DESCRIPTIONS,
  applyMaintenanceModeSelection,
  validateMaintenanceInline,
} from "@/lib/control-centre/maintenance-state";
import {
  FormField,
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface MaintenanceSectionProps {
  config: ConfigPayload;
  destinations: string[];
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

const MODE_OPTIONS: MaintenanceMode[] = ["none", "partial", "full"];

export function MaintenanceSection({
  config,
  destinations,
  fieldErrors,
  onChange,
}: MaintenanceSectionProps) {
  const { maintenance, announcements } = config;

  // Combine inline maintenance checks with server validation errors
  const inlineErrors = validateMaintenanceInline(maintenance);
  const inlineMap: Record<string, string> = {};
  for (const err of inlineErrors) {
    inlineMap[err.field] = err.message;
  }

  const modeError = fieldErrors["maintenance.mode"] || inlineMap["maintenance.mode"] || null;
  const titleError = fieldErrors["maintenance.title"] || inlineMap["maintenance.title"] || null;
  const messageError = fieldErrors["maintenance.message"] || null;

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
      title: "Service Notice",
      message: "Local-first reading and saved downloads remain available offline.",
      severity: "info",
      surface: "inbox",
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

  return (
    <div className="space-y-6">
      {/* Global Maintenance Controls */}
      <SectionCard
        title="Global Maintenance Controls"
        description="Control global service maintenance banners and pause remote streaming/AI without disrupting local Inbox, Reader, Collections, or offline Downloads."
        actions={
          maintenance.enabled ? (
            <StatusBadge tone={maintenance.mode === "full" ? "danger" : "warning"}>
              {maintenance.mode === "full" ? "FULL MAINTENANCE" : "PARTIAL MAINTENANCE"}
            </StatusBadge>
          ) : (
            <StatusBadge tone="success">NORMAL OPERATION</StatusBadge>
          )
        }
      >
        <div className="space-y-5">
          {/* Unified 3-option mode selector */}
          <div id="field-maintenance.mode" className="space-y-2">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Maintenance State & Mode
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              {MODE_OPTIONS.map((mode) => {
                const info = MAINTENANCE_MODE_DESCRIPTIONS[mode];
                const selected = maintenance.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => selectMode(mode)}
                    aria-pressed={selected}
                    className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      selected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-container)]/65"
                        : "border-[var(--border-subtle)] bg-[var(--surface-secondary)]/40 hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {info.shortLabel}
                      </span>
                      <StatusBadge
                        tone={
                          mode === "none"
                            ? "success"
                            : mode === "partial"
                            ? "warning"
                            : "danger"
                        }
                      >
                        {mode === "none" ? "Inactive" : "Active"}
                      </StatusBadge>
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                      {info.summary}
                    </p>
                  </button>
                );
              })}
            </div>
            {modeError && (
              <p role="alert" className="text-xs font-medium text-[var(--status-danger)]">
                {modeError}
              </p>
            )}
          </div>

          {/* Contextual explanation of selected mode */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/50 p-4 space-y-1.5">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              What {activeModeInfo.shortLabel} affects:
            </p>
            <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
              {activeModeInfo.impact.map((line, i) => (
                <li key={i}>• {line}</li>
              ))}
            </ul>
          </div>

          {/* Banner Title & Message */}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Maintenance Banner Title"
              htmlFor="field-maintenance.title"
              required={maintenance.enabled}
              helperText="Shown at the top of the banner when maintenance is active."
              error={titleError}
            >
              <input
                id="field-maintenance.title"
                type="text"
                maxLength={120}
                value={maintenance.title}
                onChange={(e) => {
                  const title = e.target.value;
                  onChange((prev) => ({
                    ...prev,
                    maintenance: { ...prev.maintenance, title },
                  }));
                }}
                placeholder="Scheduled Streaming Maintenance"
                className={inputClassName(Boolean(titleError))}
              />
            </FormField>

            <FormField
              label="Maintenance Banner Message"
              htmlFor="field-maintenance.message"
              helperText="Plain text explanation shown inside the maintenance notice."
              error={messageError}
            >
              <input
                id="field-maintenance.message"
                type="text"
                maxLength={600}
                value={maintenance.message}
                onChange={(e) => {
                  const message = e.target.value;
                  onChange((prev) => ({
                    ...prev,
                    maintenance: { ...prev.maintenance, message },
                  }));
                }}
                placeholder="Online streaming will return shortly. Local Downloads remain available."
                className={inputClassName(Boolean(messageError))}
              />
            </FormField>
          </div>

          <label className="inline-flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={maintenance.allowLocalOfflineAccess}
              onChange={(e) => {
                const allow = e.target.checked;
                onChange((prev) => ({
                  ...prev,
                  maintenance: { ...prev.maintenance, allowLocalOfflineAccess: allow },
                }));
              }}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
            Preserve local Inbox, Reader, Collections, and offline Downloads access
          </label>

          {/* Live Android Notice Preview */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <p className="text-[11px] font-mono-meta uppercase tracking-wider text-[var(--text-tertiary)]">
              Android Banner Preview ({maintenance.enabled ? "Visible in App" : "Hidden in App"})
            </p>
            {maintenance.enabled ? (
              <div
                className={`rounded-xl border p-4 ${
                  maintenance.mode === "full"
                    ? "border-[var(--status-danger)]/40 bg-[var(--status-danger-bg)]"
                    : "border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)]"
                }`}
              >
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {maintenance.title.trim() || "Title required before saving"}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {maintenance.message.trim() ||
                    "Remote services are temporarily paused. Your local Inbox, Reader, Collections, and Downloads remain available offline."}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-3 text-xs text-[var(--text-tertiary)]">
                No maintenance banner will be displayed while mode is set to No Maintenance.
              </div>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Independent Targeted Announcements */}
      <SectionCard
        title={`Targeted Announcements (${announcements.length} / 5)`}
        description="Independent informational or warning notices rendered on a specific surface (Inbox or Movies & TV). Separate from global maintenance."
        actions={
          <button
            type="button"
            disabled={announcements.length >= 5}
            onClick={addAnnouncement}
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] disabled:opacity-40 cursor-pointer"
          >
            + Add Announcement
          </button>
        }
      >
        {announcements.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No announcements configured. Add one to surface a targeted notice in Inbox or Movies & TV.
          </p>
        ) : (
          <div className="space-y-4">
            {announcements.map((ann, idx) => {
              const titleErr = fieldErrors[`announcements[${idx}].title`];
              const msgErr = fieldErrors[`announcements[${idx}].message`];
              const destErr = fieldErrors[`announcements[${idx}].actionDestination`];
              const verErr = fieldErrors[`announcements[${idx}].minVersionCode`];

              return (
                <div
                  key={ann.id}
                  id={`field-announcements[${idx}]`}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {ann.title.trim() || `Announcement ${idx + 1}`}
                      </span>
                      <StatusBadge tone={ann.enabled ? "success" : "neutral"}>
                        {ann.enabled ? "Shown in app" : "Paused"}
                      </StatusBadge>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ann.enabled}
                          onChange={(e) => {
                            const enabled = e.target.checked;
                            onChange((prev) => {
                              const list = [...prev.announcements];
                              list[idx] = { ...list[idx], enabled };
                              return { ...prev, announcements: list };
                            });
                          }}
                          className="h-4 w-4 accent-[var(--accent-primary)]"
                        />
                        Enable notice
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          onChange((prev) => ({
                            ...prev,
                            announcements: prev.announcements.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-xs text-[var(--status-danger)] hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField
                      label="Title"
                      htmlFor={`field-announcements[${idx}].title`}
                      required
                      error={titleErr}
                    >
                      <input
                        id={`field-announcements[${idx}].title`}
                        type="text"
                        value={ann.title}
                        onChange={(e) => {
                          const title = e.target.value;
                          onChange((prev) => {
                            const list = [...prev.announcements];
                            list[idx] = { ...list[idx], title };
                            return { ...prev, announcements: list };
                          });
                        }}
                        className={inputClassName(Boolean(titleErr))}
                      />
                    </FormField>

                    <div className="grid grid-cols-2 gap-2">
                      <FormField label="Importance">
                        <select
                          value={ann.severity}
                          onChange={(e) => {
                            const severity = e.target.value as AnnouncementItem["severity"];
                            onChange((prev) => {
                              const list = [...prev.announcements];
                              list[idx] = { ...list[idx], severity };
                              return { ...prev, announcements: list };
                            });
                          }}
                          className={inputClassName(false)}
                        >
                          <option value="info">General info</option>
                          <option value="warning">Important notice</option>
                          <option value="critical">Urgent alert</option>
                        </select>
                      </FormField>

                      <FormField label="Where to show">
                        <select
                          value={ann.surface}
                          onChange={(e) => {
                            const surface = e.target.value as AnnouncementItem["surface"];
                            onChange((prev) => {
                              const list = [...prev.announcements];
                              list[idx] = { ...list[idx], surface };
                              return { ...prev, announcements: list };
                            });
                          }}
                          className={inputClassName(false)}
                        >
                          <option value="inbox">Inbox</option>
                          <option value="movies">Movies & TV</option>
                        </select>
                      </FormField>
                    </div>
                  </div>

                  <FormField
                    label="Message"
                    htmlFor={`field-announcements[${idx}].message`}
                    required
                    error={msgErr}
                  >
                    <textarea
                      id={`field-announcements[${idx}].message`}
                      rows={2}
                      value={ann.message}
                      onChange={(e) => {
                        const message = e.target.value;
                        onChange((prev) => {
                          const list = [...prev.announcements];
                          list[idx] = { ...list[idx], message };
                          return { ...prev, announcements: list };
                        });
                      }}
                      className={inputClassName(Boolean(msgErr))}
                    />
                  </FormField>

                  <details className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)]/70 p-3 text-xs">
                    <summary className="cursor-pointer select-none font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                      Advanced options (button link, dismiss control, version targeting)
                    </summary>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <FormField label="Action Button Label">
                        <input
                          type="text"
                          placeholder="Optional (e.g. Open)"
                          value={ann.actionLabel}
                          onChange={(e) => {
                            const actionLabel = e.target.value;
                            onChange((prev) => {
                              const list = [...prev.announcements];
                              list[idx] = { ...list[idx], actionLabel };
                              return { ...prev, announcements: list };
                            });
                          }}
                          className={inputClassName(false)}
                        />
                      </FormField>

                      <FormField
                        label="Action Destination"
                        htmlFor={`field-announcements[${idx}].actionDestination`}
                        error={destErr}
                      >
                        <input
                          id={`field-announcements[${idx}].actionDestination`}
                          type="text"
                          list="allowed-destinations"
                          placeholder="Screen or https:// URL"
                          value={ann.actionDestination}
                          onChange={(e) => {
                            const actionDestination = e.target.value;
                            onChange((prev) => {
                              const list = [...prev.announcements];
                              list[idx] = { ...list[idx], actionDestination };
                              return { ...prev, announcements: list };
                            });
                          }}
                          className={inputClassName(Boolean(destErr))}
                        />
                      </FormField>

                      <div className="flex items-end pb-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ann.dismissible}
                            onChange={(e) => {
                              const dismissible = e.target.checked;
                              onChange((prev) => {
                                const list = [...prev.announcements];
                                list[idx] = { ...list[idx], dismissible };
                                return { ...prev, announcements: list };
                              });
                            }}
                            className="h-4 w-4 accent-[var(--accent-primary)]"
                          />
                          Allow users to dismiss
                        </label>
                      </div>
                    </div>
                  </details>
                  {verErr && (
                    <p role="alert" className="text-xs font-medium text-[var(--status-danger)]">
                      {verErr}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <datalist id="allowed-destinations">
          {destinations.map((dest) => (
            <option key={dest} value={dest} />
          ))}
        </datalist>
      </SectionCard>
    </div>
  );
}
