"use client";

import React from "react";
import type { DescribedValidationIssue } from "@/lib/control-centre/error-normalization";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "accent" | "info";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    "border-[var(--border-subtle)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]",
  success:
    "border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--status-success)]",
  warning:
    "border-[var(--status-warning)]/35 bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  danger:
    "border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
  accent:
    "border-[var(--accent-primary)]/35 bg-[var(--accent-container)] text-[var(--accent-primary)]",
  info:
    "border-[var(--status-info)]/35 bg-[var(--status-info-bg)] text-[var(--status-info)]",
};

export function StatusBadge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-mono-meta font-medium leading-tight ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function formatDurationHuman(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  if (s < 3600) {
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return rem === 0 ? `${mins} min${mins === 1 ? "" : "s"}` : `${mins}m ${rem}s`;
  }
  if (s < 86400) {
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    return mins === 0 ? `${hrs} hr${hrs === 1 ? "" : "s"}` : `${hrs}h ${mins}m`;
  }
  const days = Math.floor(s / 86400);
  const hrs = Math.floor((s % 86400) / 3600);
  return hrs === 0 ? `${days} day${days === 1 ? "" : "s"}` : `${days}d ${hrs}h`;
}

export function InfoTooltip({
  text,
  label = "More information",
  align = "center",
}: {
  text: string;
  label?: string;
  align?: "left" | "center" | "right";
}) {
  const [hovered, setHovered] = React.useState(false);
  const [pinned, setPinned] = React.useState(false);
  const open = hovered || pinned;
  const containerRef = React.useRef<HTMLSpanElement | null>(null);
  const tooltipId = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setPinned(false);
        setHovered(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPinned(false);
        setHovered(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside, { passive: true });
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const alignClasses =
    align === "left"
      ? "left-0"
      : align === "right"
      ? "right-0"
      : "left-1/2 -translate-x-1/2";

  return (
    <span
      ref={containerRef}
      className="relative inline-flex items-center align-middle"
      onClick={(e) => e.stopPropagation()}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setHovered(false);
      }}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((prev) => {
            const next = !prev;
            if (!next) setHovered(false);
            return next;
          });
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) {
            setHovered(true);
          }
        }}
        onBlur={(e) => {
          if (!containerRef.current?.contains(e.relatedTarget as Node)) {
            setHovered(false);
            setPinned(false);
          }
        }}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-secondary)] text-[10px] font-semibold leading-none text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer transition-colors"
      >
        ?
      </button>
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-full z-50 mb-2 w-64 max-w-[min(16rem,calc(100vw-2rem))] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-[11px] font-normal leading-relaxed text-[var(--text-primary)] shadow-lg ${alignClasses}`}
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  tooltip,
  disabled = false,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  tooltip?: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-3.5">
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-1.5">
          <label
            htmlFor={id}
            className="text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
          >
            {label}
          </label>
          {tooltip && <InfoTooltip text={tooltip} label={`About ${label}`} />}
        </div>
        {description && (
          <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
          checked
            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
            : "border-[var(--border-strong)] bg-[var(--surface-elevated)]"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
            checked ? "translate-x-5" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

export function SectionCard({
  title,
  description,
  tooltip,
  actions,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
  tooltip?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-4 sm:p-6 ${className}`}
    >
      {(title || description || actions) && (
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between border-b border-[var(--border-subtle)] pb-4">
          <div className="min-w-0 flex-1 sm:basis-[260px]">
            {title && (
              <div className="flex items-center gap-2">
                <h2 className="font-editorial text-lg sm:text-xl font-medium tracking-tight text-[var(--text-primary)] break-words">
                  {title}
                </h2>
                {tooltip && <InfoTooltip text={tooltip} label={`About ${title}`} />}
              </div>
            )}
            {description && (
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)] break-words">
                {description}
              </p>
            )}
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2 shrink-0 min-w-0 max-w-full">
              {actions}
            </div>
          )}
        </div>
      )}
      {children}
    </section>
  );
}

export function FormField({
  label,
  htmlFor,
  labelId,
  errorId,
  helperId,
  asGroup = false,
  helperText,
  tooltip,
  error,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  labelId?: string;
  errorId?: string;
  helperId?: string;
  asGroup?: boolean;
  helperText?: string;
  tooltip?: string;
  error?: string | null;
  required?: boolean;
  children: React.ReactNode;
}) {
  const autoId = React.useId();
  const resolvedLabelId = labelId || `${autoId}-label`;
  const resolvedErrorId = errorId || `${autoId}-error`;
  const resolvedHelperId = helperId || `${autoId}-helper`;
  const groupDescribedBy = error
    ? resolvedErrorId
    : helperText
    ? resolvedHelperId
    : undefined;

  return (
    <div
      className="space-y-1.5 min-w-0"
      role={asGroup ? "group" : undefined}
      aria-labelledby={asGroup ? resolvedLabelId : undefined}
      aria-describedby={asGroup ? groupDescribedBy : undefined}
    >
      <div className="flex items-center gap-1.5">
        {asGroup ? (
          <span
            id={resolvedLabelId}
            className="flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)]"
          >
            <span>{label}</span>
            {required && (
              <span className="text-[var(--status-danger)]" aria-hidden="true">
                *
              </span>
            )}
          </span>
        ) : (
          <label
            id={resolvedLabelId}
            htmlFor={htmlFor}
            className="flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)]"
          >
            <span>{label}</span>
            {required && (
              <span className="text-[var(--status-danger)]" aria-hidden="true">
                *
              </span>
            )}
          </label>
        )}
        {tooltip && <InfoTooltip text={tooltip} label={`About ${label}`} />}
      </div>
      {children}
      {error ? (
        <p
          id={resolvedErrorId}
          role="alert"
          className="text-xs font-medium text-[var(--status-danger)]"
        >
          {error}
        </p>
      ) : helperText ? (
        <p
          id={resolvedHelperId}
          className="text-[11px] leading-relaxed text-[var(--text-tertiary)]"
        >
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

export function inputClassName(hasError = false): string {
  return `w-full min-h-[40px] rounded-lg border px-3 py-2 text-sm text-[var(--text-primary)] bg-[var(--surface-elevated)] placeholder:text-[var(--text-tertiary)] transition-colors focus-visible:outline-none focus-visible:ring-2 ${
    hasError
      ? "border-[var(--status-danger)] ring-1 ring-[var(--status-danger)]/30 focus-visible:ring-[var(--status-danger)]/50"
      : "border-[var(--border-strong)] focus:border-[var(--accent-primary)] focus-visible:ring-[var(--accent-primary)]/40"
  }`;
}

export function AlertBanner({
  tone,
  title,
  message,
  action,
  onDismiss,
}: {
  tone: "info" | "success" | "warning" | "danger";
  title?: string;
  message: string;
  action?: React.ReactNode;
  onDismiss?: () => void;
}) {
  const styles: Record<"info" | "success" | "warning" | "danger", string> = {
    info: "border-[var(--border-strong)] bg-[var(--surface-secondary)] text-[var(--text-primary)]",
    success: "border-[var(--status-success)]/35 bg-[var(--status-success-bg)] text-[var(--status-success)]",
    warning: "border-[var(--status-warning)]/35 bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
    danger: "border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
  };

  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-xs ${styles[tone]}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          {title && <p className="font-semibold">{title}</p>}
          <p className="leading-relaxed break-words">{message}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {action}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] rounded-md px-3 py-2 font-mono-meta text-[11px] opacity-80 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ValidationSummaryBanner({
  issues,
  onJumpToIssue,
  onDismiss,
}: {
  issues: DescribedValidationIssue[];
  onJumpToIssue: (issue: DescribedValidationIssue) => void;
  onDismiss?: () => void;
}) {
  if (issues.length === 0) return null;

  return (
    <div
      role="alert"
      className="rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger-bg)] p-4 text-xs text-[var(--text-primary)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <p className="font-semibold text-[var(--status-danger)]">
            Configuration validation failed ({issues.length}{" "}
            {issues.length === 1 ? "issue" : "issues"})
          </p>
          <p className="mt-0.5 text-[var(--text-secondary)]">
            Resolve the highlighted fields below before publishing.
          </p>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] rounded-md px-3 py-2 font-mono-meta text-[11px] text-[var(--text-secondary)] hover:bg-black/5 cursor-pointer"
          >
            Dismiss
          </button>
        )}
      </div>

      <ul className="space-y-2">
        {issues.map((issue, idx) => (
          <li
            key={`${issue.field}-${idx}`}
            className="rounded-lg border border-[var(--status-danger)]/25 bg-[var(--surface-primary)] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5 font-mono-meta text-[10px] text-[var(--text-secondary)]">
                  {issue.sectionLabel}
                </span>
                <span className="font-semibold text-[var(--status-danger)]">
                  {issue.fieldLabel}
                </span>
              </div>
              <p className="text-[var(--text-primary)]">{issue.message}</p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Fix: {issue.fixHint}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onJumpToIssue(issue)}
              className="min-h-[44px] shrink-0 self-start sm:self-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              Go to field →
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
