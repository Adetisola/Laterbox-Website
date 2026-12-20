"use client";

import React, { useState } from "react";
import type {
  CapabilitiesCatalog,
  ConfigPayload,
  DraftValidationResult,
} from "@/lib/control-centre/types";
import {
  describeValidationIssue,
  normalizeThrownError,
} from "@/lib/control-centre/error-normalization";
import {
  buildAutoChangeSummaryText,
  formatPublishChangeHeadline,
  summarizePendingConfigChanges,
} from "@/lib/control-centre/publish-summary";
import {
  AlertBanner,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";

interface PublishDiffModalProps {
  open: boolean;
  baseRevision: number;
  publishedConfig: ConfigPayload | null;
  draftConfig: ConfigPayload | null;
  catalog: CapabilitiesCatalog | null;
  validation: DraftValidationResult | null;
  compatibilityNotes: string[];
  publishing: boolean;
  onClose: () => void;
  onConfirmPublish: (summary: string) => Promise<void>;
}

export function PublishDiffModal({
  open,
  baseRevision,
  publishedConfig,
  draftConfig,
  catalog,
  validation,
  compatibilityNotes,
  publishing,
  onClose,
  onConfirmPublish,
}: PublishDiffModalProps) {
  const [summary, setSummary] = useState("");
  const [errorState, setErrorState] = useState<{ baseRevision: number; message: string } | null>(
    null
  );
  const submittingRef = React.useRef(false);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !publishing) {
        setErrorState(null);
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, publishing, onClose]);

  if (!open) return null;

  const localError =
    errorState && errorState.baseRevision === baseRevision ? errorState.message : null;
  const isValid = Boolean(validation?.valid);
  const describedIssues = (validation?.errors || []).map(describeValidationIssue);
  const friendlyChanges = summarizePendingConfigChanges(
    publishedConfig,
    draftConfig,
    validation?.diff || [],
    catalog
  );
  const hasAnyDiff = friendlyChanges.length > 0 || (validation?.diff?.length ?? 0) > 0;
  const canPublish = isValid && hasAnyDiff && !publishing;
  const autoSummary = buildAutoChangeSummaryText(friendlyChanges, baseRevision + 1);

  function handleClose() {
    setErrorState(null);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canPublish || submittingRef.current) return;
    submittingRef.current = true;
    setErrorState(null);
    const effectiveSummary = summary.trim() || autoSummary;
    try {
      await onConfirmPublish(effectiveSummary);
      setSummary("");
    } catch (err) {
      const normalized = normalizeThrownError(err, "Failed to publish changes.");
      setErrorState({ baseRevision, message: normalized.message });
    } finally {
      submittingRef.current = false;
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !publishing) {
          handleClose();
        }
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="min-w-0">
            <p className="text-[11px] font-mono-meta uppercase tracking-wider text-[var(--accent-primary)]">
              Publish Changes
            </p>
            <h2
              id="publish-modal-title"
              className="font-editorial text-xl sm:text-2xl font-medium text-[var(--text-primary)] mt-1"
            >
              {formatPublishChangeHeadline(friendlyChanges.length)}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Review what will change in Laterbox before confirming.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={publishing}
            className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>

        {/* Friendly Change Summary */}
        <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/55 p-4 space-y-3">
          {!isValid && describedIssues.length > 0 ? (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[var(--status-danger)]">
                Please fix the items below before publishing:
              </p>
              <ul className="space-y-2 text-xs">
                {describedIssues.map((issue, idx) => (
                  <li
                    key={`${issue.field}-${idx}`}
                    className="rounded-lg border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-[var(--text-primary)]"
                  >
                    <p className="font-semibold text-[var(--status-danger)]">
                      {issue.sectionLabel} — {issue.fieldLabel}
                    </p>
                    <p className="mt-0.5">{issue.message}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      How to fix: {issue.fixHint}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : friendlyChanges.length > 0 ? (
            <ul className="space-y-2.5">
              {friendlyChanges.map((item, idx) => (
                <li
                  key={idx}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {item.title}
                    </span>
                    <StatusBadge tone={item.tone}>{item.category}</StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {item.effect}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              No functional differences were detected from the live settings.
            </p>
          )}

          {isValid && validation?.diff && validation.diff.length > 0 && (
            <details className="pt-1 text-xs text-[var(--text-tertiary)]">
              <summary className="cursor-pointer select-none hover:text-[var(--text-secondary)]">
                Technical details (for developers)
              </summary>
              <ul className="mt-2 space-y-1 font-mono-meta text-[11px] text-[var(--text-secondary)]">
                {validation.diff.map((line, idx) => (
                  <li key={idx} className="break-words">
                    {line}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        {/* Compatibility Warnings */}
        {compatibilityNotes.length > 0 && (
          <div className="mt-4 rounded-xl border border-[var(--status-warning)]/35 bg-[var(--status-warning-bg)] p-3.5 text-xs text-[var(--text-primary)] space-y-1">
            <p className="font-semibold text-[var(--status-warning)]">
              Heads up about Android app compatibility
            </p>
            <ul className="list-disc list-inside space-y-1 text-[var(--text-secondary)]">
              {compatibilityNotes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        )}

        {localError && (
          <div className="mt-4">
            <AlertBanner
              tone="danger"
              title="Couldn't publish changes (your edits are safe)"
              message={localError}
            />
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="publish-summary"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Optional note for your history{" "}
              <span className="font-normal text-[var(--text-tertiary)]">(optional)</span>
            </label>
            <input
              id="publish-summary"
              type="text"
              maxLength={240}
              disabled={!isValid || publishing}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={`Default note: ${autoSummary}`}
              className={inputClassName(false)}
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
            <span className="text-xs font-medium text-[var(--text-primary)]">
              Publish these changes?
            </span>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleClose}
                disabled={publishing}
                className="w-full sm:w-auto rounded-lg border border-[var(--border-strong)] px-4 py-2 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canPublish}
                className="w-full sm:w-auto rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-on)] px-5 py-2 text-sm font-medium disabled:opacity-50 cursor-pointer"
              >
                {publishing ? "Publishing…" : "Publish Changes"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
