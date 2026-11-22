"use client";

import React, { useState } from "react";
import type { DraftValidationResult } from "@/lib/control-centre/types";
import {
  describeValidationIssue,
  normalizeThrownError,
} from "@/lib/control-centre/error-normalization";
import { AlertBanner, StatusBadge, inputClassName } from "@/components/control-centre/ui/AdminPrimitives";

interface PublishDiffModalProps {
  open: boolean;
  baseRevision: number;
  validation: DraftValidationResult | null;
  compatibilityNotes: string[];
  publishing: boolean;
  onClose: () => void;
  onConfirmPublish: (summary: string) => Promise<void>;
}

export function PublishDiffModal({
  open,
  baseRevision,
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

  if (!open) return null;

  const localError =
    errorState && errorState.baseRevision === baseRevision ? errorState.message : null;
  const isValid = Boolean(validation?.valid);
  const canPublish = isValid && !publishing;
  const describedIssues = (validation?.errors || []).map(describeValidationIssue);
  const fallbackSummary =
    (validation?.diff && validation.diff.length > 0
      ? validation.diff.slice(0, 2).join("; ").slice(0, 240)
      : `Publish revision #${baseRevision + 1}`);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canPublish || submittingRef.current) return;
    submittingRef.current = true;
    setErrorState(null);
    const effectiveSummary = summary.trim() || fallbackSummary;
    try {
      await onConfirmPublish(effectiveSummary);
      setSummary("");
    } catch (err) {
      const normalized = normalizeThrownError(err, "Failed to publish configuration.");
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
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-5 sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="min-w-0">
            <p className="text-[11px] font-mono-meta uppercase tracking-wider text-[var(--accent-primary)]">
              Publish Review
            </p>
            <h2
              id="publish-modal-title"
              className="font-editorial text-xl sm:text-2xl font-medium text-[var(--text-primary)] mt-1"
            >
              Publish Revision #{baseRevision + 1}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Current live revision: <span className="font-mono-meta font-semibold">#{baseRevision}</span> → Proposed:{" "}
              <span className="font-mono-meta font-semibold">#{baseRevision + 1}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={publishing}
            className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>

        {/* Validation & Diff Panel */}
        <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono-meta text-[var(--text-secondary)]">
              Validation & Diff Summary
            </span>
            {isValid ? (
              <StatusBadge tone="success">VALIDATION PASSED</StatusBadge>
            ) : (
              <StatusBadge tone="danger">VALIDATION FAILED</StatusBadge>
            )}
          </div>

          {!isValid && describedIssues.length > 0 ? (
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
                    Fix: {issue.fixHint}
                  </p>
                </li>
              ))}
            </ul>
          ) : validation?.diff && validation.diff.length > 0 ? (
            <ul className="space-y-1.5 text-xs font-mono-meta text-[var(--text-primary)]">
              {validation.diff.map((line, i) => (
                <li
                  key={i}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] px-3 py-2 break-words"
                >
                  {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              No effective differences from currently published revision #{baseRevision}.
            </p>
          )}
        </div>

        {/* Compatibility Warnings */}
        {compatibilityNotes.length > 0 && (
          <div className="mt-4 rounded-xl border border-[var(--status-warning)]/35 bg-[var(--status-warning-bg)] p-3.5 text-xs text-[var(--text-primary)] space-y-1">
            <p className="font-semibold text-[var(--status-warning)]">
              Android Compatibility Notice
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
              title="Publish failed (draft preserved)"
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
              Change Summary{" "}
              <span className="font-normal text-[var(--text-tertiary)]">(optional)</span>
            </label>
            <input
              id="publish-summary"
              type="text"
              maxLength={240}
              disabled={!isValid || publishing}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={`Auto: ${fallbackSummary}`}
              className={inputClassName(false)}
            />
            <p className="text-[11px] text-[var(--text-tertiary)]">
              Leave blank to auto-summarize from the diff, or enter a custom note for immutable revision history.
            </p>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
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
              {publishing ? "Publishing…" : `Publish Revision #${baseRevision + 1}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
