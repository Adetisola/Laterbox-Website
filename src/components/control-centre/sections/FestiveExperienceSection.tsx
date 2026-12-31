"use client";

import React from "react";
import type {
  ConfigPayload,
  FestiveExperienceConfig,
  PublishedConfigRecord,
} from "@/lib/control-centre/types";
import {
  computeFestiveScheduleStatus,
  describeSnowIntensityTier,
  resolveFestiveExperienceConfig,
} from "@/lib/control-centre/festive-state";
import {
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";
import {
  LaterboxMonthDayPicker,
  LaterboxSelect,
} from "@/components/control-centre/ui/LaterboxPickers";
import { formatDateTime } from "@/lib/control-centre/format-datetime";

const LEAD_DAYS_OPTIONS = [1, 2, 3, 5, 7, 10, 14, 21, 30].map((d) => ({
  value: String(d),
  label: `${d} ${d === 1 ? "day" : "days"}${d === 7 ? " (Default)" : ""}`,
}));

const HEADER_ROTATION_OPTIONS = [4, 5, 6, 8, 10, 12, 15, 20, 30].map((s) => ({
  value: String(s),
  label: `${s} seconds${s === 8 ? " (Default)" : ""}`,
}));

interface FestiveExperienceSectionProps {
  config: ConfigPayload;
  published: PublishedConfigRecord | null;
  dirty: boolean;
  backendSupportsFestive: boolean;
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
}

type PreviewKind = "christmas-modal" | "new-year-countdown" | "new-year-celebration" | null;

function ToggleRow({
  id,
  label,
  description,
  checked,
  disabled,
  onToggle,
}: {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-[var(--text-primary)] block">
          {label}
        </label>
        {description && (
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onToggle(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          checked
            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
            : "border-[var(--border-strong)] bg-[var(--surface-secondary)]"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-5" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

export function FestiveExperienceSection({
  config,
  published,
  dirty,
  backendSupportsFestive,
  fieldErrors,
  onChange,
}: FestiveExperienceSectionProps) {
  const fe = React.useMemo(
    () => resolveFestiveExperienceConfig(config.festiveExperience),
    [config.festiveExperience]
  );

  const [previewKind, setPreviewKind] = React.useState<PreviewKind>(null);
  const [countdownUnder24h, setCountdownUnder24h] = React.useState(false);

  React.useEffect(() => {
    if (previewKind === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPreviewKind(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewKind]);

  const scheduleStatus = React.useMemo(
    () => computeFestiveScheduleStatus(fe),
    [fe]
  );

  const updateFestive = React.useCallback(
    (mutator: (prev: FestiveExperienceConfig) => FestiveExperienceConfig) => {
      onChange((prev) => ({
        ...prev,
        festiveExperience: mutator(resolveFestiveExperienceConfig(prev.festiveExperience)),
      }));
    },
    [onChange]
  );

  const statusTone =
    previewKind !== null
      ? "info"
      : scheduleStatus.state === "active"
      ? "success"
      : scheduleStatus.state === "scheduled"
      ? "warning"
      : "neutral";

  const statusBadgeLabel =
    previewKind !== null
      ? "Preview-only"
      : dirty
      ? `Draft: ${scheduleStatus.stateLabel}`
      : scheduleStatus.stateLabel;

  const publishedDateFormatted = published?.publishedAt
    ? formatDateTime(published.publishedAt)
    : "Not yet published";

  return (
    <div className="space-y-6">
      {!backendSupportsFestive && (
        <div
          role="status"
          className="rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 px-4 py-3 text-xs text-[var(--text-primary)]"
        >
          <p className="font-semibold">Connected API does not yet advertise Festive Experience support</p>
          <p className="mt-1 text-[var(--text-secondary)]">
            You can preview Christmas and New Year designs locally here, and publishing unrelated settings
            remains safe. To publish Festive Experience remotely, open the staging Control Centre pointed at
            the staging API.
          </p>
        </div>
      )}

      {/* 1. Overview Card */}
      <SectionCard
        title="Festive Experience Overview"
        description="Centrally control seasonal atmospheres, Christmas branding, and New Year celebrations in Laterbox Android. All user-facing dates evaluate in each device's local timezone."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={statusTone}>{statusBadgeLabel}</StatusBadge>
            {!backendSupportsFestive ? (
              <StatusBadge tone="warning">Unsupported by API</StatusBadge>
            ) : (
              <StatusBadge tone={dirty ? "warning" : "success"}>
                {dirty ? "Unpublished draft" : "Published"}
              </StatusBadge>
            )}
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/60 px-4 py-1">
            <ToggleRow
              id="field-festiveExperience.enabled"
              label="Master Festive Experience"
              description="Global kill switch. When disabled, no snowfall, frost, logo hat, header rotations, or seasonal overlays appear on any device."
              checked={fe.enabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  enabled: next,
                }))
              }
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                Active Campaign
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {scheduleStatus.activeCampaignLabel}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                Next Scheduled Event
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {scheduleStatus.nextEventLabel}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                Last Published
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {published ? `Rev #${published.revision} · ${publishedDateFormatted}` : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                Timezone Rule
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                Device-local time
              </p>
            </div>
          </div>

          <p className="text-xs text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">Scheduled window:</span>{" "}
            {scheduleStatus.windowSummary}. Local previews below never change or publish global live configuration.
          </p>
        </div>
      </SectionCard>

      {/* 2. Christmas Campaign Card */}
      <SectionCard
        title="Christmas Campaign"
        description="Configure the winter atmosphere, frosted shell chrome, Christmas logo hat, header greeting rotation, and December 25 modal."
        actions={
          <StatusBadge tone={fe.enabled && fe.christmas.enabled ? "success" : "neutral"}>
            {fe.christmas.enabled ? "Campaign On" : "Campaign Off"}
          </StatusBadge>
        }
      >
        <div className="space-y-6">
          {/* Campaign Window */}
          <div className="space-y-3 border-b border-[var(--border-subtle)] pb-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Campaign
            </h3>
            <ToggleRow
              id="field-festiveExperience.christmas.enabled"
              label="Enable Christmas campaign"
              description="Allows Christmas branding, header greeting, and Christmas Day modal during their local calendar windows."
              checked={fe.christmas.enabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  christmas: { ...prev.christmas, enabled: next },
                }))
              }
            />
            <ToggleRow
              id="field-festiveExperience.christmas.visualEffectsEnabled"
              label="Enable Christmas-specific visual effects"
              description="Applies winter frost and snow atmosphere during the Christmas period."
              checked={fe.christmas.visualEffectsEnabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  christmas: { ...prev.christmas, visualEffectsEnabled: next },
                }))
              }
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="field-festiveExperience.christmas.startMonthDay"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Campaign Start
                </label>
                <LaterboxMonthDayPicker
                  id="field-festiveExperience.christmas.startMonthDay"
                  ariaLabel="Campaign Start date"
                  value={fe.christmas.startMonthDay}
                  disabled={!backendSupportsFestive}
                  hasError={Boolean(fieldErrors["festiveExperience.christmas.startMonthDay"])}
                  onChange={(nextVal) =>
                    updateFestive((prev) => ({
                      ...prev,
                      christmas: { ...prev.christmas, startMonthDay: nextVal },
                    }))
                  }
                />
                {fieldErrors["festiveExperience.christmas.startMonthDay"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.christmas.startMonthDay"]}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="field-festiveExperience.christmas.endMonthDay"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Campaign End (inclusive)
                </label>
                <LaterboxMonthDayPicker
                  id="field-festiveExperience.christmas.endMonthDay"
                  ariaLabel="Campaign End date"
                  value={fe.christmas.endMonthDay}
                  disabled={!backendSupportsFestive}
                  hasError={Boolean(fieldErrors["festiveExperience.christmas.endMonthDay"])}
                  onChange={(nextVal) =>
                    updateFestive((prev) => ({
                      ...prev,
                      christmas: { ...prev.christmas, endMonthDay: nextVal },
                    }))
                  }
                />
                {fieldErrors["festiveExperience.christmas.endMonthDay"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.christmas.endMonthDay"]}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Winter Atmosphere */}
          <div className="space-y-3 border-b border-[var(--border-subtle)] pb-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Winter Atmosphere
            </h3>
            <ToggleRow
              id="field-festiveExperience.winterAtmosphere.enabled"
              label="Enable winter atmosphere"
              description="Active across Home, Inbox, Watch, and Profile during the winter date window."
              checked={fe.winterAtmosphere.enabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  winterAtmosphere: { ...prev.winterAtmosphere, enabled: next },
                }))
              }
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="field-festiveExperience.winterAtmosphere.startMonthDay"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Winter Start
                </label>
                <LaterboxMonthDayPicker
                  id="field-festiveExperience.winterAtmosphere.startMonthDay"
                  ariaLabel="Winter Start date"
                  value={fe.winterAtmosphere.startMonthDay}
                  disabled={!backendSupportsFestive}
                  hasError={Boolean(fieldErrors["festiveExperience.winterAtmosphere.startMonthDay"])}
                  onChange={(nextVal) =>
                    updateFestive((prev) => ({
                      ...prev,
                      winterAtmosphere: { ...prev.winterAtmosphere, startMonthDay: nextVal },
                    }))
                  }
                />
                {fieldErrors["festiveExperience.winterAtmosphere.startMonthDay"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.winterAtmosphere.startMonthDay"]}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="field-festiveExperience.winterAtmosphere.endMonthDay"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Winter End (inclusive)
                </label>
                <LaterboxMonthDayPicker
                  id="field-festiveExperience.winterAtmosphere.endMonthDay"
                  ariaLabel="Winter End date"
                  value={fe.winterAtmosphere.endMonthDay}
                  disabled={!backendSupportsFestive}
                  hasError={Boolean(fieldErrors["festiveExperience.winterAtmosphere.endMonthDay"])}
                  onChange={(nextVal) =>
                    updateFestive((prev) => ({
                      ...prev,
                      winterAtmosphere: { ...prev.winterAtmosphere, endMonthDay: nextVal },
                    }))
                  }
                />
                {fieldErrors["festiveExperience.winterAtmosphere.endMonthDay"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.winterAtmosphere.endMonthDay"]}
                  </p>
                )}
              </div>
            </div>

            <ToggleRow
              id="field-festiveExperience.winterAtmosphere.snowEnabled"
              label="Enable falling snowfall"
              description="Delicate, non-interactive snowfall across the app shell. Respects Android reduced-motion settings."
              checked={fe.winterAtmosphere.snowEnabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  winterAtmosphere: { ...prev.winterAtmosphere, snowEnabled: next },
                }))
              }
            />

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="field-festiveExperience.winterAtmosphere.snowIntensity"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Snowfall Intensity (0–100%)
                </label>
                <span className="text-xs font-mono-meta text-[var(--text-secondary)]">
                  {fe.winterAtmosphere.snowIntensity}% · {describeSnowIntensityTier(fe.winterAtmosphere.snowIntensity)}
                </span>
              </div>
              <input
                id="field-festiveExperience.winterAtmosphere.snowIntensity"
                type="range"
                min={0}
                max={100}
                step={5}
                value={fe.winterAtmosphere.snowIntensity}
                disabled={!backendSupportsFestive || !fe.winterAtmosphere.snowEnabled}
                onChange={(e) =>
                  updateFestive((prev) => ({
                    ...prev,
                    winterAtmosphere: {
                      ...prev.winterAtmosphere,
                      snowIntensity: Number(e.target.value),
                    },
                  }))
                }
                className="mt-2 w-full accent-[var(--accent-primary)] cursor-pointer"
              />
              <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">
                Controls falling snow particles only. Accumulated bottom-dock snow and frost edges remain constant when enabled.
              </p>
            </div>

            <ToggleRow
              id="field-festiveExperience.winterAtmosphere.frostedHeaderEnabled"
              label="Frosted top header edges"
              description="Crystalline corner frost and delicate ice cracks along the top navigation bar."
              checked={fe.winterAtmosphere.frostedHeaderEnabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  winterAtmosphere: { ...prev.winterAtmosphere, frostedHeaderEnabled: next },
                }))
              }
            />
            <ToggleRow
              id="field-festiveExperience.winterAtmosphere.frostedDockEnabled"
              label="Frosted bottom dock & snow accumulation"
              description="Permanent snow banks and corner frost along the upper edge of the bottom navigation dock."
              checked={fe.winterAtmosphere.frostedDockEnabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  winterAtmosphere: { ...prev.winterAtmosphere, frostedDockEnabled: next },
                }))
              }
            />
          </div>

          {/* Branding */}
          <div className="space-y-3 border-b border-[var(--border-subtle)] pb-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Branding & Header Greeting
            </h3>
            <ToggleRow
              id="field-festiveExperience.christmas.santaHatEnabled"
              label="Christmas hat on Laterbox logo"
              description="Adds a vector Christmas hat overlay to the in-app Laterbox brand mark (never alters launcher icon)."
              checked={fe.christmas.santaHatEnabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  christmas: { ...prev.christmas, santaHatEnabled: next },
                }))
              }
            />
            <ToggleRow
              id="field-festiveExperience.christmas.greetingEnabled"
              label="Merry Christmas header greeting"
              description="Rotates with the Laterbox wordmark on Inbox, Watch, and Profile during the greeting window."
              checked={fe.christmas.greetingEnabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  christmas: { ...prev.christmas, greetingEnabled: next },
                }))
              }
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="field-festiveExperience.christmas.greetingText"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Greeting Text
                </label>
                <input
                  id="field-festiveExperience.christmas.greetingText"
                  type="text"
                  maxLength={48}
                  value={fe.christmas.greetingText}
                  disabled={!backendSupportsFestive}
                  onChange={(e) =>
                    updateFestive((prev) => ({
                      ...prev,
                      christmas: { ...prev.christmas, greetingText: e.target.value },
                    }))
                  }
                  className={inputClassName(Boolean(fieldErrors["festiveExperience.christmas.greetingText"]))}
                />
                {fieldErrors["festiveExperience.christmas.greetingText"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.christmas.greetingText"]}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="field-festiveExperience.christmas.greetingStartMonthDay"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Greeting Start
                </label>
                <LaterboxMonthDayPicker
                  id="field-festiveExperience.christmas.greetingStartMonthDay"
                  hasError={Boolean(fieldErrors["festiveExperience.christmas.greetingStartMonthDay"])}
                  ariaLabel="Greeting Start date"
                  value={fe.christmas.greetingStartMonthDay}
                  disabled={!backendSupportsFestive}
                  onChange={(nextVal) =>
                    updateFestive((prev) => ({
                      ...prev,
                      christmas: { ...prev.christmas, greetingStartMonthDay: nextVal },
                    }))
                  }
                />
                {fieldErrors["festiveExperience.christmas.greetingStartMonthDay"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.christmas.greetingStartMonthDay"]}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="field-festiveExperience.christmas.greetingEndMonthDay"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Greeting End
                </label>
                <LaterboxMonthDayPicker
                  id="field-festiveExperience.christmas.greetingEndMonthDay"
                  hasError={Boolean(fieldErrors["festiveExperience.christmas.greetingEndMonthDay"])}
                  ariaLabel="Greeting End date"
                  value={fe.christmas.greetingEndMonthDay}
                  disabled={!backendSupportsFestive}
                  onChange={(nextVal) =>
                    updateFestive((prev) => ({
                      ...prev,
                      christmas: { ...prev.christmas, greetingEndMonthDay: nextVal },
                    }))
                  }
                />
                {fieldErrors["festiveExperience.christmas.greetingEndMonthDay"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.christmas.greetingEndMonthDay"]}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Christmas Day Modal */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Christmas Day Modal (December 25 local)
              </h3>
              <button
                type="button"
                onClick={() => setPreviewKind("christmas-modal")}
                className="inline-flex items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                Preview Christmas Modal
              </button>
            </div>
            <ToggleRow
              id="field-festiveExperience.christmas.modal.enabled"
              label="Enable Christmas Day modal"
              description="Appears on December 25 in the user's local timezone without unsolicited audio."
              checked={fe.christmas.modal.enabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  christmas: {
                    ...prev.christmas,
                    modal: { ...prev.christmas.modal, enabled: next },
                  },
                }))
              }
            />
            <ToggleRow
              id="field-festiveExperience.christmas.modal.oncePerEventYear"
              label="Show once per device installation per Christmas year"
              description="Persists dismissal locally so the greeting never repeats across tab switches or restarts."
              checked={fe.christmas.modal.oncePerEventYear}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  christmas: {
                    ...prev.christmas,
                    modal: { ...prev.christmas.modal, oncePerEventYear: next },
                  },
                }))
              }
            />
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="field-festiveExperience.christmas.modal.headline"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Modal Headline
                </label>
                <input
                  id="field-festiveExperience.christmas.modal.headline"
                  type="text"
                  maxLength={80}
                  value={fe.christmas.modal.headline}
                  disabled={!backendSupportsFestive}
                  onChange={(e) =>
                    updateFestive((prev) => ({
                      ...prev,
                      christmas: {
                        ...prev.christmas,
                        modal: { ...prev.christmas.modal, headline: e.target.value },
                      },
                    }))
                  }
                  className={inputClassName(Boolean(fieldErrors["festiveExperience.christmas.modal.headline"]))}
                />
                {fieldErrors["festiveExperience.christmas.modal.headline"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.christmas.modal.headline"]}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="field-festiveExperience.christmas.modal.message"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Modal Message Body
                </label>
                <textarea
                  id="field-festiveExperience.christmas.modal.message"
                  rows={3}
                  maxLength={400}
                  value={fe.christmas.modal.message}
                  disabled={!backendSupportsFestive}
                  onChange={(e) =>
                    updateFestive((prev) => ({
                      ...prev,
                      christmas: {
                        ...prev.christmas,
                        modal: { ...prev.christmas.modal, message: e.target.value },
                      },
                    }))
                  }
                  className={inputClassName(Boolean(fieldErrors["festiveExperience.christmas.modal.message"]))}
                />
                {fieldErrors["festiveExperience.christmas.modal.message"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.christmas.modal.message"]}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* 3. New Year Campaign Card */}
      <SectionCard
        title="New Year Campaign"
        description="Configure the local-timezone countdown header rotation and the full-screen January 1 midnight celebration with restrained fireworks."
        actions={
          <StatusBadge tone={fe.enabled && fe.newYear.enabled ? "success" : "neutral"}>
            {fe.newYear.enabled ? "Campaign On" : "Campaign Off"}
          </StatusBadge>
        }
      >
        <div className="space-y-6">
          <ToggleRow
            id="field-festiveExperience.newYear.enabled"
            label="Enable New Year campaign"
            description="Activates countdown lead-in before local midnight and the January 1 celebration."
            checked={fe.newYear.enabled}
            disabled={!backendSupportsFestive}
            onToggle={(next) =>
              updateFestive((prev) => ({
                ...prev,
                newYear: { ...prev.newYear, enabled: next },
              }))
            }
          />

          {/* Countdown */}
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Countdown
              </h3>
              <button
                type="button"
                onClick={() => setPreviewKind("new-year-countdown")}
                className="inline-flex items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                Preview Countdown
              </button>
            </div>
            <ToggleRow
              id="field-festiveExperience.newYear.countdown.enabled"
              label="Enable New Year countdown"
              description="Calculates remaining time to January 1 00:00:00 in each device's local timezone."
              checked={fe.newYear.countdown.enabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  newYear: {
                    ...prev.newYear,
                    countdown: { ...prev.newYear.countdown, enabled: next },
                  },
                }))
              }
            />
            <ToggleRow
              id="field-festiveExperience.newYear.countdown.headerPresentationEnabled"
              label="Show countdown in app header rotation"
              description="Rotates smoothly in the top header across Home, Inbox, Watch, and Profile."
              checked={fe.newYear.countdown.headerPresentationEnabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  newYear: {
                    ...prev.newYear,
                    countdown: { ...prev.newYear.countdown, headerPresentationEnabled: next },
                  },
                }))
              }
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="field-festiveExperience.newYear.countdown.leadDays"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Countdown Lead Time
                </label>
                <LaterboxSelect
                  id="field-festiveExperience.newYear.countdown.leadDays"
                  hasError={Boolean(fieldErrors["festiveExperience.newYear.countdown.leadDays"])}
                  ariaLabel="Countdown Lead Time"
                  value={String(fe.newYear.countdown.leadDays)}
                  disabled={!backendSupportsFestive}
                  options={
                    LEAD_DAYS_OPTIONS.some((o) => o.value === String(fe.newYear.countdown.leadDays))
                      ? LEAD_DAYS_OPTIONS
                      : [
                          ...LEAD_DAYS_OPTIONS,
                          {
                            value: String(fe.newYear.countdown.leadDays),
                            label: `${fe.newYear.countdown.leadDays} days`,
                          },
                        ].sort((a, b) => Number(a.value) - Number(b.value))
                  }
                  onChange={(val) =>
                    updateFestive((prev) => ({
                      ...prev,
                      newYear: {
                        ...prev.newYear,
                        countdown: {
                          ...prev.newYear.countdown,
                          leadDays: Number(val) || 7,
                        },
                      },
                    }))
                  }
                />
                {fieldErrors["festiveExperience.newYear.countdown.leadDays"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.newYear.countdown.leadDays"]}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="field-festiveExperience.newYear.countdown.headerRotationIntervalSeconds"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Header Rotation Interval
                </label>
                <LaterboxSelect
                  id="field-festiveExperience.newYear.countdown.headerRotationIntervalSeconds"
                  hasError={Boolean(fieldErrors["festiveExperience.newYear.countdown.headerRotationIntervalSeconds"])}
                  ariaLabel="Header Rotation Interval"
                  value={String(fe.newYear.countdown.headerRotationIntervalSeconds)}
                  disabled={!backendSupportsFestive}
                  options={
                    HEADER_ROTATION_OPTIONS.some(
                      (o) => o.value === String(fe.newYear.countdown.headerRotationIntervalSeconds)
                    )
                      ? HEADER_ROTATION_OPTIONS
                      : [
                          ...HEADER_ROTATION_OPTIONS,
                          {
                            value: String(fe.newYear.countdown.headerRotationIntervalSeconds),
                            label: `${fe.newYear.countdown.headerRotationIntervalSeconds} seconds`,
                          },
                        ].sort((a, b) => Number(a.value) - Number(b.value))
                  }
                  onChange={(val) =>
                    updateFestive((prev) => ({
                      ...prev,
                      newYear: {
                        ...prev.newYear,
                        countdown: {
                          ...prev.newYear.countdown,
                          headerRotationIntervalSeconds: Number(val) || 8,
                        },
                      },
                    }))
                  }
                />
                {fieldErrors["festiveExperience.newYear.countdown.headerRotationIntervalSeconds"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.newYear.countdown.headerRotationIntervalSeconds"]}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Midnight Celebration */}
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Midnight Celebration (January 1 local)
              </h3>
              <button
                type="button"
                onClick={() => setPreviewKind("new-year-celebration")}
                className="inline-flex items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                Preview Celebration
              </button>
            </div>
            <ToggleRow
              id="field-festiveExperience.newYear.celebration.enabled"
              label="Enable full-screen midnight celebration"
              description="Launches an opaque Newsreader celebration overlay at local midnight (deferred during active playback)."
              checked={fe.newYear.celebration.enabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  newYear: {
                    ...prev.newYear,
                    celebration: { ...prev.newYear.celebration, enabled: next },
                  },
                }))
              }
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="field-festiveExperience.newYear.celebration.headlineLine1"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  First Headline Row (Newsreader)
                </label>
                <input
                  id="field-festiveExperience.newYear.celebration.headlineLine1"
                  type="text"
                  maxLength={24}
                  value={fe.newYear.celebration.headlineLine1}
                  disabled={!backendSupportsFestive}
                  onChange={(e) =>
                    updateFestive((prev) => ({
                      ...prev,
                      newYear: {
                        ...prev.newYear,
                        celebration: { ...prev.newYear.celebration, headlineLine1: e.target.value },
                      },
                    }))
                  }
                  className={inputClassName(Boolean(fieldErrors["festiveExperience.newYear.celebration.headlineLine1"]))}
                />
                {fieldErrors["festiveExperience.newYear.celebration.headlineLine1"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.newYear.celebration.headlineLine1"]}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="field-festiveExperience.newYear.celebration.headlineLine2"
                  className="block text-xs font-medium text-[var(--text-primary)] mb-1"
                >
                  Second Headline Row (Newsreader)
                </label>
                <input
                  id="field-festiveExperience.newYear.celebration.headlineLine2"
                  type="text"
                  maxLength={24}
                  value={fe.newYear.celebration.headlineLine2}
                  disabled={!backendSupportsFestive}
                  onChange={(e) =>
                    updateFestive((prev) => ({
                      ...prev,
                      newYear: {
                        ...prev.newYear,
                        celebration: { ...prev.newYear.celebration, headlineLine2: e.target.value },
                      },
                    }))
                  }
                  className={inputClassName(Boolean(fieldErrors["festiveExperience.newYear.celebration.headlineLine2"]))}
                />
                {fieldErrors["festiveExperience.newYear.celebration.headlineLine2"] && (
                  <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                    {fieldErrors["festiveExperience.newYear.celebration.headlineLine2"]}
                  </p>
                )}
              </div>
            </div>
            <div>
              <label
                htmlFor="field-festiveExperience.newYear.celebration.message"
                className="block text-xs font-medium text-[var(--text-primary)] mb-1"
              >
                Supporting Message
              </label>
              <textarea
                id="field-festiveExperience.newYear.celebration.message"
                rows={3}
                maxLength={400}
                value={fe.newYear.celebration.message}
                disabled={!backendSupportsFestive}
                onChange={(e) =>
                  updateFestive((prev) => ({
                    ...prev,
                    newYear: {
                      ...prev.newYear,
                      celebration: { ...prev.newYear.celebration, message: e.target.value },
                    },
                  }))
                }
                className={inputClassName(Boolean(fieldErrors["festiveExperience.newYear.celebration.message"]))}
              />
              {fieldErrors["festiveExperience.newYear.celebration.message"] && (
                <p role="alert" className="mt-1 text-xs text-[var(--status-danger)]">
                  {fieldErrors["festiveExperience.newYear.celebration.message"]}
                </p>
              )}
            </div>

            <ToggleRow
              id="field-festiveExperience.newYear.celebration.fireworksEnabled"
              label="Enable celebratory fireworks"
              description="Restrained night-sky fireworks bursts. Automatically simplified when reduced motion is enabled."
              checked={fe.newYear.celebration.fireworksEnabled}
              disabled={!backendSupportsFestive}
              onToggle={(next) =>
                updateFestive((prev) => ({
                  ...prev,
                  newYear: {
                    ...prev.newYear,
                    celebration: { ...prev.newYear.celebration, fireworksEnabled: next },
                  },
                }))
              }
            />
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="field-festiveExperience.newYear.celebration.fireworksIntensity"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Fireworks Intensity (0–100%)
                </label>
                <span className="text-xs font-mono-meta text-[var(--text-secondary)]">
                  {fe.newYear.celebration.fireworksIntensity}%
                </span>
              </div>
              <input
                id="field-festiveExperience.newYear.celebration.fireworksIntensity"
                type="range"
                min={0}
                max={100}
                step={5}
                value={fe.newYear.celebration.fireworksIntensity}
                disabled={!backendSupportsFestive || !fe.newYear.celebration.fireworksEnabled}
                onChange={(e) =>
                  updateFestive((prev) => ({
                    ...prev,
                    newYear: {
                      ...prev.newYear,
                      celebration: {
                        ...prev.newYear.celebration,
                        fireworksIntensity: Number(e.target.value),
                      },
                    },
                  }))
                }
                className="mt-2 w-full accent-[var(--accent-primary)] cursor-pointer"
              />
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Local-Only Admin Preview Modals */}
      {previewKind === "christmas-modal" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Christmas Day Modal Local Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setPreviewKind(null)}
        >
          <div
            className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-[#8E2424]/70 bg-[#1B1817] text-[#F5EFEA] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Upper Christmas-red festive framing */}
            <div className="relative h-16 bg-gradient-to-b from-[#9E2626] via-[#7E1D1D] to-transparent px-4 pt-3 flex items-start justify-between">
              <span className="rounded-full bg-black/35 px-2.5 py-0.5 text-[10px] font-mono-meta uppercase tracking-wider text-[#F7D78C] border border-[#F7D78C]/40">
                Local Preview Only
              </span>
              <span className="text-xs font-mono-meta text-[#F7D78C]">Dec 25 Local</span>
            </div>
            <div className="px-6 pb-6 pt-1 text-center space-y-3">
              <div className="mx-auto h-px w-20 bg-gradient-to-r from-transparent via-[#E6C067] to-transparent" />
              <h4 className="font-editorial text-2xl font-medium text-[#FDF9F5]">
                {fe.christmas.modal.headline || "Merry Christmas"}
              </h4>
              <p className="text-sm leading-relaxed text-[#D8CEC6]">
                {fe.christmas.modal.message}
              </p>
              <div className="pt-3">
                <button
                  type="button"
                  onClick={() => setPreviewKind(null)}
                  className="w-full rounded-xl bg-[#A42828] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#8E2020] cursor-pointer"
                >
                  Close preview
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {previewKind === "new-year-countdown" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="New Year Countdown Local Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setPreviewKind(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-primary)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                  Header Countdown Preview
                </h4>
                <p className="text-xs text-[var(--text-secondary)]">
                  Local admin preview · never publishes live
                </p>
              </div>
              <StatusBadge tone="info">Preview-only</StatusBadge>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCountdownUnder24h(false)}
                className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  !countdownUnder24h
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                &ge; 24h remaining
              </button>
              <button
                type="button"
                onClick={() => setCountdownUnder24h(true)}
                className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  countdownUnder24h
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                &lt; 24h remaining
              </button>
            </div>

            {/* Simulated Android header bar */}
            <div className="rounded-xl border border-sky-300/30 bg-[#141414] px-4 py-3 text-[#EDEDEA] flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 shrink-0 rounded-lg bg-[#E07048] flex items-center justify-center font-editorial font-semibold text-white">
                  L
                </div>
                <span className="font-mono-meta text-base font-semibold tracking-tight tabular-nums text-[#F4E6C8]">
                  {countdownUnder24h ? "00 : 14 : 38" : "06D : 14H : 22M"}
                </span>
              </div>
              <span className="text-[11px] font-mono-meta text-[#9E9B95]">
                Every {fe.newYear.countdown.headerRotationIntervalSeconds}s
              </span>
            </div>

            <button
              type="button"
              onClick={() => setPreviewKind(null)}
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            >
              Close preview
            </button>
          </div>
        </div>
      )}

      {previewKind === "new-year-celebration" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="New Year Celebration Local Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090B14] p-6 text-white"
          onClick={() => setPreviewKind(null)}
        >
          <div
            className="relative flex w-full max-w-md flex-col items-center justify-between rounded-3xl border border-amber-200/20 bg-gradient-to-b from-[#0E1326] via-[#13182E] to-[#0B0E1A] px-8 py-10 text-center shadow-2xl min-h-[480px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-amber-200/30 bg-amber-200/10 px-3 py-1 text-[10px] font-mono-meta uppercase tracking-widest text-amber-200">
                Local Preview · Fireworks {fe.newYear.celebration.fireworksEnabled ? `${fe.newYear.celebration.fireworksIntensity}%` : "Off"}
              </span>
            </div>

            <div className="my-auto py-8 space-y-4">
              <div className="font-editorial text-5xl sm:text-6xl font-medium leading-[1.02] tracking-tight text-[#FAF4E8]">
                <div>{fe.newYear.celebration.headlineLine1 || "HAPPY"}</div>
                <div>{fe.newYear.celebration.headlineLine2 || "NEW YEAR"}</div>
              </div>
              <p className="mx-auto max-w-xs text-sm leading-relaxed text-[#C9C6BE]">
                {fe.newYear.celebration.message}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setPreviewKind(null)}
              className="w-full rounded-xl bg-[#E07048] px-5 py-3 text-sm font-semibold text-white hover:bg-[#cc623d] cursor-pointer"
            >
              Let&apos;s go (Close preview)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
