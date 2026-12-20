import type {
  CapabilitiesCatalog,
  ConfigPayload,
  FestiveExperienceConfig,
} from "./types.ts";

export const DEFAULT_CHRISTMAS_MODAL_MESSAGE =
  "Wishing you warmth, joy and unforgettable moments this Christmas. Thank you for making Laterbox part of your year.";

export const DEFAULT_NEW_YEAR_MESSAGE =
  "A new year, new memories and more moments worth keeping.";

export function defaultFestiveExperienceConfig(): FestiveExperienceConfig {
  return {
    enabled: false,
    winterAtmosphere: {
      enabled: true,
      snowEnabled: true,
      snowIntensity: 35,
      frostedHeaderEnabled: true,
      frostedDockEnabled: true,
      startMonthDay: "12-18",
      endMonthDay: "01-01",
    },
    christmas: {
      enabled: false,
      startMonthDay: "12-18",
      endMonthDay: "12-26",
      visualEffectsEnabled: true,
      santaHatEnabled: true,
      greetingEnabled: true,
      greetingText: "Merry Christmas",
      greetingStartMonthDay: "12-25",
      greetingEndMonthDay: "12-26",
      modal: {
        enabled: true,
        headline: "Merry Christmas",
        message: DEFAULT_CHRISTMAS_MODAL_MESSAGE,
        oncePerEventYear: true,
      },
    },
    newYear: {
      enabled: false,
      countdown: {
        enabled: true,
        leadDays: 7,
        headerPresentationEnabled: true,
        headerRotationIntervalSeconds: 8,
      },
      celebration: {
        enabled: true,
        headlineLine1: "HAPPY",
        headlineLine2: "NEW YEAR",
        message: DEFAULT_NEW_YEAR_MESSAGE,
        fireworksEnabled: true,
        fireworksIntensity: 50,
        oncePerEventYear: true,
      },
    },
  };
}

export function resolveFestiveExperienceConfig(
  raw?: Partial<FestiveExperienceConfig> | null
): FestiveExperienceConfig {
  const base = defaultFestiveExperienceConfig();
  if (!raw) return base;
  return {
    enabled: raw.enabled ?? base.enabled,
    winterAtmosphere: {
      ...base.winterAtmosphere,
      ...(raw.winterAtmosphere ?? {}),
    },
    christmas: {
      ...base.christmas,
      ...(raw.christmas ?? {}),
      modal: {
        ...base.christmas.modal,
        ...(raw.christmas?.modal ?? {}),
      },
    },
    newYear: {
      ...base.newYear,
      ...(raw.newYear ?? {}),
      countdown: {
        ...base.newYear.countdown,
        ...(raw.newYear?.countdown ?? {}),
      },
      celebration: {
        ...base.newYear.celebration,
        ...(raw.newYear?.celebration ?? {}),
      },
    },
  };
}

export function isFestiveBackendSupported(
  catalog?: CapabilitiesCatalog | null,
  published?: ConfigPayload | null
): boolean {
  if (catalog?.festiveExperience?.supported === true) return true;
  if (published && published.festiveExperience !== undefined) return true;
  return false;
}

/**
 * Strips `festiveExperience` when connected to a backend that does not yet
 * advertise festive support (preventing Pydantic extra="forbid" 422s on older APIs).
 */
export function buildPublishSafeConfigPayload(
  draft: ConfigPayload,
  backendSupportsFestive: boolean
): ConfigPayload {
  if (backendSupportsFestive) {
    return draft;
  }
  const rest = { ...draft };
  delete rest.festiveExperience;
  return rest;
}

const MONTH_DAY_RE = /^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;

export function isValidMonthDay(value: string): boolean {
  const clean = (value || "").trim();
  if (!MONTH_DAY_RE.test(clean)) return false;
  const month = Number(clean.slice(0, 2));
  const day = Number(clean.slice(3, 5));
  const d = new Date(Date.UTC(2024, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function monthDayToOrd(md: string): number | null {
  if (!isValidMonthDay(md)) return null;
  return Number(md.slice(0, 2)) * 100 + Number(md.slice(3, 5));
}

export function isDateInMonthDayWindow(
  month: number,
  day: number,
  startMd: string,
  endMd: string
): boolean {
  const start = monthDayToOrd(startMd);
  const end = monthDayToOrd(endMd);
  if (start === null || end === null) return false;
  const current = month * 100 + day;
  if (start <= end) {
    return current >= start && current <= end;
  }
  // Year-wrapping window (e.g., 12-18 through 01-01)
  return current >= start || current <= end;
}

export function describeSnowIntensityTier(intensity: number): string {
  if (intensity <= 0) return "Off (no falling snow)";
  if (intensity <= 25) return "Very subtle";
  if (intensity <= 50) return "Atmospheric";
  if (intensity <= 75) return "Dense";
  return "Heavy (restrained)";
}

export interface FestiveScheduleStatus {
  state: "disabled" | "scheduled" | "active";
  stateLabel: string;
  activeCampaignLabel: string;
  nextEventLabel: string;
  windowSummary: string;
}

export function computeFestiveScheduleStatus(
  raw: FestiveExperienceConfig | undefined | null,
  now: Date = new Date()
): FestiveScheduleStatus {
  const fe = resolveFestiveExperienceConfig(raw);
  const windowSummary = `Winter ${fe.winterAtmosphere.startMonthDay}–${fe.winterAtmosphere.endMonthDay} · Christmas ${fe.christmas.startMonthDay}–${fe.christmas.endMonthDay} · New Year -${fe.newYear.countdown.leadDays}d to 01-01`;

  if (!fe.enabled || (!fe.christmas.enabled && !fe.newYear.enabled && !fe.winterAtmosphere.enabled)) {
    return {
      state: "disabled",
      stateLabel: "Disabled",
      activeCampaignLabel: "None",
      nextEventLabel: !fe.enabled
        ? "Master kill switch is off"
        : "No campaign enabled",
      windowSummary,
    };
  }

  const month = now.getMonth() + 1;
  const day = now.getDate();

  const winterActive =
    fe.winterAtmosphere.enabled &&
    isDateInMonthDayWindow(
      month,
      day,
      fe.winterAtmosphere.startMonthDay,
      fe.winterAtmosphere.endMonthDay
    );

  const xmasActive =
    fe.christmas.enabled &&
    isDateInMonthDayWindow(month, day, fe.christmas.startMonthDay, fe.christmas.endMonthDay);

  // Check New Year countdown or Jan 1 celebration
  const nextJan1 = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0, 0);
  const msUntilNewYear = nextJan1.getTime() - now.getTime();
  const leadMs = fe.newYear.countdown.leadDays * 24 * 60 * 60 * 1000;
  const isJan1 = month === 1 && day === 1;
  const nyCountdownActive =
    fe.newYear.enabled &&
    fe.newYear.countdown.enabled &&
    fe.newYear.countdown.headerPresentationEnabled !== false &&
    msUntilNewYear > 0 &&
    msUntilNewYear <= leadMs;
  const nyCelebrationActive =
    fe.newYear.enabled && fe.newYear.celebration.enabled && isJan1;
  const nyActive = nyCountdownActive || nyCelebrationActive;

  const activeNames: string[] = [];
  if (xmasActive) activeNames.push("Christmas");
  if (nyActive) activeNames.push(isJan1 ? "New Year Celebration" : "New Year Countdown");
  if (activeNames.length === 0 && winterActive) activeNames.push("Winter Atmosphere");

  if (activeNames.length > 0) {
    const winterEndLabel = `Winter ends after ${fe.winterAtmosphere.endMonthDay}`;
    return {
      state: "active",
      stateLabel: "Currently Active",
      activeCampaignLabel: activeNames.join(" + "),
      nextEventLabel: isJan1
        ? winterEndLabel
        : xmasActive && fe.newYear.enabled && !nyActive
        ? `New Year Countdown (-${fe.newYear.countdown.leadDays}d)`
        : nyCountdownActive
        ? "New Year Midnight (01-01 00:00 local)"
        : fe.christmas.enabled
        ? `Christmas (${fe.christmas.startMonthDay})`
        : fe.newYear.enabled
        ? `New Year Countdown (-${fe.newYear.countdown.leadDays}d)`
        : winterEndLabel,
      windowSummary,
    };
  }

  return {
    state: "scheduled",
    stateLabel: "Scheduled",
    activeCampaignLabel: "None (outside window)",
    nextEventLabel: fe.christmas.enabled
      ? `Christmas (${fe.christmas.startMonthDay})`
      : fe.newYear.enabled
      ? `New Year Countdown (-${fe.newYear.countdown.leadDays}d)`
      : `Winter Atmosphere (${fe.winterAtmosphere.startMonthDay})`,
    windowSummary,
  };
}
