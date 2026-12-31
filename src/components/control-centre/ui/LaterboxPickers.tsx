"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  formatDateTime,
  formatMonthDayLabel,
  isoToLagosDateTimeInput,
  lagosDateTimeInputToIso,
} from "@/lib/control-centre/format-datetime";

export interface LaterboxSelectOption {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
}

interface LaterboxSelectProps {
  id?: string;
  value: string;
  options: LaterboxSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  hasError?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Custom single-select dropdown with a fixed scrollable max-height,
 * radio selection indicator, and full keyboard/click-outside support.
 */
export function LaterboxSelect({
  id,
  value,
  options,
  onChange,
  placeholder = "Select an option…",
  disabled = false,
  ariaLabel,
  ariaDescribedBy,
  hasError = false,
  compact = false,
  className = "",
}: LaterboxSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const generatedId = useId();
  const listboxId = `${id || generatedId}-listbox`;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-[var(--surface-primary)] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
          compact ? "min-h-[34px] px-2.5 py-1.5 text-xs" : "min-h-[40px] px-3 py-2 text-sm"
        } ${
          hasError
            ? "border-[var(--status-danger)]"
            : open
            ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/20"
            : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
        } ${
          disabled
            ? "cursor-not-allowed opacity-55"
            : "cursor-pointer"
        }`}
      >
        <span
          className={`truncate ${
            selectedOption
              ? "text-[var(--text-primary)]"
              : "text-[var(--text-tertiary)]"
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 text-[var(--text-tertiary)] transition-transform ${
            open ? "rotate-180" : ""
          }`}
        >
          <path
            d="M4 6L8 10L12 6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel || "Options"}
          className="absolute left-0 right-0 z-40 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] p-1 shadow-xl"
        >
          {options.length === 0 ? (
            <div className="px-3 py-3 text-center text-xs text-[var(--text-tertiary)]">
              No options available
            </div>
          ) : (
            options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    opt.disabled
                      ? "cursor-not-allowed opacity-45"
                      : isSelected
                      ? "bg-[var(--accent-container)] text-[var(--text-primary)] cursor-pointer"
                      : "text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                  }`}
                >
                  {/* Single-select radio indicator */}
                  <span
                    aria-hidden="true"
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      isSelected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
                        : "border-[var(--border-strong)] bg-transparent"
                    }`}
                  >
                    {isSelected && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-on)]" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">
                      {opt.label}
                    </span>
                    {opt.hint && (
                      <span className="block truncate text-[11px] text-[var(--text-tertiary)]">
                        {opt.hint}
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

interface LaterboxMultiSelectProps {
  id?: string;
  values: string[];
  options: LaterboxSelectOption[];
  onChange: (nextValues: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Custom multi-select dropdown with fixed scrollable max-height
 * and checkbox selection indicators.
 */
export function LaterboxMultiSelect({
  id,
  values,
  options,
  onChange,
  placeholder = "Select one or more…",
  disabled = false,
  ariaLabel,
  className = "",
}: LaterboxMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const generatedId = useId();
  const listboxId = `${id || generatedId}-multi-listbox`;

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const selectedSet = useMemo(() => new Set(values), [values]);
  const summaryLabel = useMemo(() => {
    if (values.length === 0) return placeholder;
    if (values.length <= 2) {
      return values
        .map((v) => options.find((o) => o.value === v)?.label ?? v)
        .join(", ");
    }
    return `${values.length} selected`;
  }, [options, placeholder, values]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border bg-[var(--surface-primary)] px-3 py-2 text-left text-sm transition-colors ${
          open
            ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/20"
            : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
        } ${disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"}`}
      >
        <span
          className={`truncate ${
            values.length > 0 ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]"
          }`}
        >
          {summaryLabel}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 text-[var(--text-tertiary)] transition-transform ${
            open ? "rotate-180" : ""
          }`}
        >
          <path
            d="M4 6L8 10L12 6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-multiselectable="true"
          aria-label={ariaLabel || "Options"}
          className="absolute left-0 right-0 z-40 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] p-1 shadow-xl"
        >
          {options.map((opt) => {
            const isChecked = selectedSet.has(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isChecked}
                disabled={opt.disabled}
                onClick={() => {
                  if (opt.disabled) return;
                  const next = isChecked
                    ? values.filter((v) => v !== opt.value)
                    : [...values, opt.value];
                  onChange(next);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                  opt.disabled
                    ? "cursor-not-allowed opacity-45"
                    : isChecked
                    ? "bg-[var(--accent-container)] text-[var(--text-primary)] cursor-pointer"
                    : "text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                }`}
              >
                {/* Multi-select checkbox indicator */}
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                    isChecked
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-on)]"
                      : "border-[var(--border-strong)] bg-transparent"
                  }`}
                >
                  {isChecked && (
                    <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                      <path
                        d="M2.5 6.2L5 8.7L9.5 3.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">{opt.label}</span>
                  {opt.hint && (
                    <span className="block truncate text-[11px] text-[var(--text-tertiary)]">
                      {opt.hint}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const CALENDAR_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

interface LaterboxMonthDayPickerProps {
  id?: string;
  value: string; // "MM-DD"
  onChange: (nextMmDd: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  hasError?: boolean;
}

/**
 * Custom built-in calendar picker for recurring annual dates ("MM-DD"),
 * replacing raw editable text inputs in Festive Experience scheduling.
 */
export function LaterboxMonthDayPicker({
  id,
  value,
  onChange,
  disabled = false,
  ariaLabel,
  hasError = false,
}: LaterboxMonthDayPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const parsed = useMemo(() => {
    const match = (value || "").trim().match(/^(\d{2})-(\d{2})$/);
    if (!match) return { month: 12, day: 1 };
    const m = Math.max(1, Math.min(12, Number(match[1])));
    const d = Math.max(1, Math.min(DAYS_IN_MONTH[m - 1], Number(match[2])));
    return { month: m, day: d };
  }, [value]);

  const [viewMonth, setViewMonth] = useState<number>(parsed.month);

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const daysCount = DAYS_IN_MONTH[viewMonth - 1];

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          if (!open) setViewMonth(parsed.month);
          setOpen((prev) => !prev);
        }}
        className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border bg-[var(--surface-primary)] px-3 py-2 text-left text-sm transition-colors ${
          hasError
            ? "border-[var(--status-danger)]"
            : open
            ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/20"
            : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
        } ${disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <svg
            width="15"
            height="15"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="shrink-0 text-[var(--accent-primary)]"
          >
            <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.4" />
            <path d="M5 1.8V4M11 1.8V4M2 6.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span className="truncate font-medium text-[var(--text-primary)]">
            {formatMonthDayLabel(value)}
          </span>
        </span>
        <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)] shrink-0">
          {value || "MM-DD"}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Select month and day"
          className="absolute left-0 z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] p-3 shadow-xl"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setViewMonth((m) => (m === 1 ? 12 : m - 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              ‹
            </button>
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {MONTH_NAMES[viewMonth - 1]}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setViewMonth((m) => (m === 12 ? 1 : m + 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              ›
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: daysCount }, (_, i) => i + 1).map((dayNum) => {
              const isSelected = viewMonth === parsed.month && dayNum === parsed.day;
              return (
                <button
                  key={dayNum}
                  type="button"
                  onClick={() => {
                    const mm = String(viewMonth).padStart(2, "0");
                    const dd = String(dayNum).padStart(2, "0");
                    onChange(`${mm}-${dd}`);
                    setOpen(false);
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[var(--accent-primary)] text-[var(--accent-on)] font-semibold"
                      : "text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface LaterboxDateTimePickerProps {
  id?: string;
  valueIso?: string | null;
  onChangeIso: (nextIso: string | null) => void;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  hasError?: boolean;
}

const HOUR_OPTIONS: LaterboxSelectOption[] = Array.from({ length: 12 }, (_, i) => {
  const h = i + 1;
  return { value: String(h), label: String(h).padStart(2, "0") };
});

const MINUTE_OPTIONS: LaterboxSelectOption[] = Array.from({ length: 12 }, (_, i) => {
  const m = i * 5;
  return { value: String(m), label: String(m).padStart(2, "0") };
});

const AMPM_OPTIONS: LaterboxSelectOption[] = [
  { value: "AM", label: "AM" },
  { value: "PM", label: "PM" },
];

/**
 * Custom built-in Calendar + Time picker in WAT (Africa/Lagos, UTC+1),
 * storing normalized UTC ISO-8601 strings ("...Z").
 */
export function LaterboxDateTimePicker({
  id,
  valueIso,
  onChangeIso,
  placeholder = "Select date & time (WAT)…",
  disabled = false,
  ariaLabel,
  hasError = false,
}: LaterboxDateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const parsedWat = useMemo(() => {
    const raw = isoToLagosDateTimeInput(valueIso);
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
    if (!match) return null;
    const hour24 = Number(match[4]);
    const ampm: "AM" | "PM" = hour24 >= 12 ? "PM" : "AM";
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    return {
      year: Number(match[1]),
      month: Number(match[2]), // 1..12
      day: Number(match[3]),
      hour12,
      minute: Number(match[5]),
      ampm,
    };
  }, [valueIso]);

  const nowWat = useMemo(() => {
    const raw = isoToLagosDateTimeInput(new Date().toISOString());
    const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
    if (!m) return { year: 2026, month: 12, day: 18, hour12: 12, minute: 0, ampm: "PM" as const };
    const h24 = Number(m[4]);
    return {
      year: Number(m[1]),
      month: Number(m[2]),
      day: Number(m[3]),
      hour12: h24 % 12 === 0 ? 12 : h24 % 12,
      minute: Math.floor(Number(m[5]) / 5) * 5,
      ampm: (h24 >= 12 ? "PM" : "AM") as "AM" | "PM",
    };
  }, []);

  const [viewYear, setViewYear] = useState<number>(parsedWat?.year ?? nowWat.year);
  const [viewMonth, setViewMonth] = useState<number>(parsedWat?.month ?? nowWat.month);

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function commitWat(
    year: number,
    month: number,
    day: number,
    hour12: number,
    minute: number,
    ampm: "AM" | "PM"
  ) {
    const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const safeDay = Math.max(1, Math.min(maxDay, day));
    let hour24 = hour12 % 12;
    if (ampm === "PM") hour24 += 12;
    const str = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}T${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    onChangeIso(lagosDateTimeInputToIso(str));
  }

  const daysInViewMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();

  const currentHour12 = parsedWat?.hour12 ?? nowWat.hour12;
  const currentMinute = parsedWat?.minute ?? nowWat.minute;
  const currentAmpm = parsedWat?.ampm ?? nowWat.ampm;

  const minuteOptionsWithCurrent = useMemo(() => {
    if (MINUTE_OPTIONS.some((o) => Number(o.value) === currentMinute)) return MINUTE_OPTIONS;
    return [
      ...MINUTE_OPTIONS,
      { value: String(currentMinute), label: String(currentMinute).padStart(2, "0") },
    ].sort((a, b) => Number(a.value) - Number(b.value));
  }, [currentMinute]);

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          if (!open) {
            setViewYear(parsedWat?.year ?? nowWat.year);
            setViewMonth(parsedWat?.month ?? nowWat.month);
          }
          setOpen((prev) => !prev);
        }}
        className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border bg-[var(--surface-primary)] px-3 py-2 text-left text-xs transition-colors ${
          hasError
            ? "border-[var(--status-danger)]"
            : open
            ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/20"
            : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
        } ${disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <svg
            width="15"
            height="15"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="shrink-0 text-[var(--accent-primary)]"
          >
            <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.4" />
            <path d="M5 1.8V4M11 1.8V4M2 6.5H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span
            className={`truncate ${
              valueIso ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-tertiary)]"
            }`}
          >
            {valueIso ? formatDateTime(valueIso) : placeholder}
          </span>
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Select date and time in WAT"
          className="absolute left-0 z-40 mt-1.5 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] p-3.5 shadow-xl space-y-3"
        >
          {/* Month & Year Navigation */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => {
                if (viewMonth === 1) {
                  setViewMonth(12);
                  setViewYear((y) => y - 1);
                } else {
                  setViewMonth((m) => m - 1);
                }
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              ‹
            </button>
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {MONTH_NAMES[viewMonth - 1]} {viewYear}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => {
                if (viewMonth === 12) {
                  setViewMonth(1);
                  setViewYear((y) => y + 1);
                } else {
                  setViewMonth((m) => m + 1);
                }
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              ›
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[var(--text-tertiary)]">
            {CALENDAR_WEEKDAYS.map((wd) => (
              <span key={wd}>{wd}</span>
            ))}
          </div>

          {/* Calendar Day Grid */}
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstWeekday }).map((_, i) => (
              <span key={`empty-${i}`} className="h-8 w-8" />
            ))}
            {Array.from({ length: daysInViewMonth }, (_, i) => i + 1).map((dayNum) => {
              const isSelected =
                parsedWat?.year === viewYear &&
                parsedWat?.month === viewMonth &&
                parsedWat?.day === dayNum;
              return (
                <button
                  key={dayNum}
                  type="button"
                  onClick={() =>
                    commitWat(viewYear, viewMonth, dayNum, currentHour12, currentMinute, currentAmpm)
                  }
                  className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[var(--accent-primary)] text-[var(--accent-on)] font-semibold"
                      : "text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          {/* Time Selector (WAT) */}
          <div className="border-t border-[var(--border-subtle)] pt-2.5 space-y-1.5">
            <p className="text-[11px] font-medium text-[var(--text-secondary)]">
              Time (WAT)
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <LaterboxSelect
                compact
                ariaLabel="Hour"
                value={String(currentHour12)}
                options={HOUR_OPTIONS}
                onChange={(val) =>
                  commitWat(
                    parsedWat?.year ?? viewYear,
                    parsedWat?.month ?? viewMonth,
                    parsedWat?.day ?? nowWat.day,
                    Number(val),
                    currentMinute,
                    currentAmpm
                  )
                }
              />
              <LaterboxSelect
                compact
                ariaLabel="Minute"
                value={String(currentMinute)}
                options={minuteOptionsWithCurrent}
                onChange={(val) =>
                  commitWat(
                    parsedWat?.year ?? viewYear,
                    parsedWat?.month ?? viewMonth,
                    parsedWat?.day ?? nowWat.day,
                    currentHour12,
                    Number(val),
                    currentAmpm
                  )
                }
              />
              <LaterboxSelect
                compact
                ariaLabel="AM or PM"
                value={currentAmpm}
                options={AMPM_OPTIONS}
                onChange={(val) =>
                  commitWat(
                    parsedWat?.year ?? viewYear,
                    parsedWat?.month ?? viewMonth,
                    parsedWat?.day ?? nowWat.day,
                    currentHour12,
                    currentMinute,
                    val === "PM" ? "PM" : "AM"
                  )
                }
              />
            </div>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2">
            <button
              type="button"
              onClick={() => {
                onChangeIso(null);
                setOpen(false);
              }}
              className="text-xs font-medium text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-on)] hover:bg-[var(--accent-hover)] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
