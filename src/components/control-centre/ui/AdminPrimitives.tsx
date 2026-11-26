"use client";

import React from "react";
import type { DescribedValidationIssue } from "@/lib/control-centre/error-normalization";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "accent";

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

export function SectionCard({
  title,
  description,
  actions,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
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
              <h2 className="font-editorial text-lg sm:text-xl font-medium tracking-tight text-[var(--text-primary)] break-words">
                {title}
              </h2>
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
  helperText,
  error,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  helperText?: string;
  error?: string | null;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5 min-w-0">
      <label
        htmlFor={htmlFor}
        className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]"
      >
        <span>{label}</span>
        {required && (
          <span className="text-[var(--status-danger)]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs font-medium text-[var(--status-danger)]">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">{helperText}</p>
      ) : null}
    </div>
  );
}

export function inputClassName(hasError = false): string {
  return `w-full rounded-lg border px-3 py-2 text-sm text-[var(--text-primary)] bg-[var(--surface-elevated)] placeholder:text-[var(--text-tertiary)] transition-colors ${
    hasError
      ? "border-[var(--status-danger)] ring-1 ring-[var(--status-danger)]/30"
      : "border-[var(--border-strong)] focus:border-[var(--accent-primary)]"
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
