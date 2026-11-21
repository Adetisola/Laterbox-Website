"use client";

import React from "react";
import type {
  CapabilitiesCatalog,
  ConfigPayload,
  UiComponentConfig,
  UiComponentType,
} from "@/lib/control-centre/types";
import {
  assessUiComponentCompatibility,
  getUiComponentTypeLabel,
} from "@/lib/control-centre/compatibility";
import {
  FormField,
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface UiConfigurationSectionProps {
  config: ConfigPayload;
  catalog: CapabilitiesCatalog;
  latestAndroidVersionCode: number;
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

export function UiConfigurationSection({
  config,
  catalog,
  latestAndroidVersionCode,
  fieldErrors,
  onChange,
}: UiConfigurationSectionProps) {
  const indexedComponents = config.ui.components
    .map((comp, originalIndex) => ({ comp, originalIndex }))
    .sort((a, b) => a.comp.order - b.comp.order);

  function addComponent(type: UiComponentType) {
    let idx = indexedComponents.length + 1;
    const existing = new Set(indexedComponents.map((c) => c.comp.id));
    while (existing.has(`${type}_${idx}`)) {
      idx += 1;
    }
    const maxOrder = indexedComponents[indexedComponents.length - 1]?.comp.order ?? 0;
    const newComp: UiComponentConfig = {
      id: `${type}_${idx}`,
      type,
      surface: type === "announcement_banner" ? "inbox" : "movies",
      visible: true,
      order: Math.min(500, maxOrder + 10),
      minVersionCode: 0,
      maxVersionCode: 0,
      railId: type === "content_rail" ? catalog.railIds[0] : null,
      title:
        type === "featured_callout_card"
          ? "Featured Collection"
          : type === "announcement_banner"
          ? "Notice"
          : "",
      subtitle: "",
      severity: "info",
      dismissible: true,
      maxItems: 12,
      autoAdvanceMs: 6000,
      actionLabel: type === "featured_callout_card" ? "Explore" : "",
      actionDestination: type === "featured_callout_card" ? "movies" : "",
    };
    onChange((prev) => ({
      ...prev,
      ui: { components: [...prev.ui.components, newComp] },
    }));
  }

  return (
    <SectionCard
      title={`Native UI Configuration (${indexedComponents.length} / 20)`}
      description="Control visibility, display order, custom headings, item caps, and destinations for allowlisted native Jetpack Compose components."
      actions={
        <div className="flex flex-wrap gap-1.5">
          {catalog.uiComponentTypes.map((type) => {
            const meta = getUiComponentTypeLabel(type);
            return (
              <button
                key={type}
                type="button"
                disabled={indexedComponents.length >= 20}
                onClick={() => addComponent(type)}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[11px] font-medium hover:bg-[var(--surface-secondary)] disabled:opacity-40 cursor-pointer"
              >
                + {meta.label}
              </button>
            );
          })}
        </div>
      }
    >
      {indexedComponents.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">
          No UI components configured. Default native layout ordering will be used.
        </p>
      ) : (
        <div className="space-y-4">
          {indexedComponents.map(({ comp, originalIndex }) => {
            const typeMeta = getUiComponentTypeLabel(comp.type);
            const compat = assessUiComponentCompatibility(comp, latestAndroidVersionCode);
            const titleErr = fieldErrors[`ui.components[${originalIndex}].title`];
            const destErr = fieldErrors[`ui.components[${originalIndex}].actionDestination`];
            const railErr = fieldErrors[`ui.components[${originalIndex}].railId`];
            const verErr = fieldErrors[`ui.components[${originalIndex}].minVersionCode`];

            const updateThis = (patch: Partial<UiComponentConfig>) => {
              onChange((prev) => ({
                ...prev,
                ui: {
                  components: prev.ui.components.map((c) =>
                    c.id === comp.id ? { ...c, ...patch } : c
                  ),
                },
              }));
            };

            return (
              <div
                key={comp.id}
                id={`field-ui.components[${originalIndex}]`}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/40 p-4 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {typeMeta.label}
                      </span>
                      <StatusBadge tone={comp.visible ? "success" : "neutral"}>
                        {comp.visible ? "Visible" : "Hidden"}
                      </StatusBadge>
                      <StatusBadge
                        tone={
                          compat.tier === "supported_installed"
                            ? "success"
                            : compat.tier === "partial_client_support"
                            ? "accent"
                            : "warning"
                        }
                      >
                        {compat.badgeLabel}
                      </StatusBadge>
                      <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">
                        #{comp.order} • {comp.id}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">{typeMeta.description}</p>
                    <p className="text-[11px] text-[var(--text-tertiary)]">{compat.explanation}</p>
                  </div>

                  <div className="flex items-center gap-3 text-xs shrink-0">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={comp.visible}
                        onChange={(e) => updateThis({ visible: e.target.checked })}
                        className="h-4 w-4 accent-[var(--accent-primary)]"
                      />
                      Visible
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          ui: {
                            components: prev.ui.components.filter((c) => c.id !== comp.id),
                          },
                        }))
                      }
                      className="text-[var(--status-danger)] hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <FormField label="Target Surface">
                    <select
                      value={comp.surface}
                      onChange={(e) =>
                        updateThis({ surface: e.target.value as UiComponentConfig["surface"] })
                      }
                      className={inputClassName(false)}
                    >
                      <option value="movies">Movies & TV</option>
                      <option value="inbox">Inbox</option>
                    </select>
                  </FormField>

                  <FormField label="Display Order (0–500)">
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={comp.order}
                      onChange={(e) =>
                        updateThis({
                          order: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                        })
                      }
                      className={`${inputClassName(false)} font-mono-meta`}
                    />
                  </FormField>

                  {comp.type === "content_rail" ? (
                    <FormField label="Target Rail" error={railErr}>
                      <select
                        value={comp.railId || ""}
                        onChange={(e) => updateThis({ railId: e.target.value })}
                        className={`${inputClassName(Boolean(railErr))} font-mono-meta`}
                      >
                        {catalog.railIds.map((rid) => (
                          <option key={rid} value={rid}>
                            {rid}
                          </option>
                        ))}
                      </select>
                    </FormField>
                  ) : (
                    <FormField label="Min Client Version Code" error={verErr}>
                      <input
                        type="number"
                        min={0}
                        value={comp.minVersionCode}
                        onChange={(e) =>
                          updateThis({
                            minVersionCode: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`${inputClassName(Boolean(verErr))} font-mono-meta`}
                      />
                    </FormField>
                  )}

                  {comp.type === "hero_carousel" ? (
                    <FormField
                      label="Auto-Advance (ms)"
                      helperText="Stored in schema (not yet animated in v1.0.62)."
                    >
                      <input
                        type="number"
                        min={2000}
                        max={30000}
                        step={500}
                        value={comp.autoAdvanceMs}
                        onChange={(e) =>
                          updateThis({
                            autoAdvanceMs: Math.max(
                              2000,
                              Math.min(30000, Number(e.target.value) || 6000)
                            ),
                          })
                        }
                        className={`${inputClassName(false)} font-mono-meta`}
                      />
                    </FormField>
                  ) : (
                    <FormField label="Max Items (1–50)">
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={comp.maxItems}
                        onChange={(e) =>
                          updateThis({
                            maxItems: Math.max(1, Math.min(50, Number(e.target.value) || 12)),
                          })
                        }
                        className={`${inputClassName(false)} font-mono-meta`}
                      />
                    </FormField>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <FormField
                    label="Heading / Title"
                    htmlFor={`field-ui.components[${originalIndex}].title`}
                    required={
                      comp.type === "announcement_banner" ||
                      comp.type === "featured_callout_card"
                    }
                    error={titleErr}
                  >
                    <input
                      id={`field-ui.components[${originalIndex}].title`}
                      type="text"
                      placeholder="Optional custom heading"
                      value={comp.title}
                      onChange={(e) => updateThis({ title: e.target.value })}
                      className={inputClassName(Boolean(titleErr))}
                    />
                  </FormField>

                  <FormField label="Subtitle">
                    <input
                      type="text"
                      placeholder="Optional subtitle"
                      value={comp.subtitle}
                      onChange={(e) => updateThis({ subtitle: e.target.value })}
                      className={inputClassName(false)}
                    />
                  </FormField>

                  <FormField
                    label="Action Destination"
                    htmlFor={`field-ui.components[${originalIndex}].actionDestination`}
                    required={comp.type === "featured_callout_card"}
                    error={destErr}
                  >
                    <input
                      id={`field-ui.components[${originalIndex}].actionDestination`}
                      type="text"
                      list="allowed-ui-destinations"
                      placeholder="Screen or https:// URL"
                      value={comp.actionDestination}
                      onChange={(e) => updateThis({ actionDestination: e.target.value })}
                      className={inputClassName(Boolean(destErr))}
                    />
                  </FormField>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <datalist id="allowed-ui-destinations">
        {catalog.destinations.map((dest) => (
          <option key={dest} value={dest} />
        ))}
      </datalist>
    </SectionCard>
  );
}
