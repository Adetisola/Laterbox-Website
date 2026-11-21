"use client";

import React, { useState } from "react";
import type { DraftValidationResult } from "@/lib/control-centre/types";

interface PublishDiffModalProps {
  open: boolean;
  baseRevision: number;
  validation: DraftValidationResult | null;
  publishing: boolean;
  onClose: () => void;
  onConfirmPublish: (summary: string) => Promise<void>;
}

export function PublishDiffModal({
  open,
  baseRevision,
  validation,
  publishing,
  onClose,
  onConfirmPublish,
}: PublishDiffModalProps) {
  const [summary, setSummary] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  if (!open) return null;

  const canPublish = Boolean(validation?.valid) && !publishing;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (!canPublish) return;
    try {
      await onConfirmPublish(summary.trim() || "Updated remote configuration");
      setSummary("");
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to publish configuration.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-mono-meta uppercase tracking-wider text-[var(--accent-primary)]">
              Publish Review
            </p>
            <h2
              id="publish-modal-title"
              className="font-editorial text-2xl font-medium text-[var(--text-primary)] mt-1"
            >
              Publish Revision #{baseRevision + 1}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={publishing}
            className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-4">
          <div className="flex items-center justify-between text-xs font-mono-meta mb-2">
            <span className="text-[var(--text-secondary)]">Validation & Diff Preview</span>
            {validation?.valid ? (
              <span className="text-[var(--status-success)] font-medium">VALIDATED</span>
            ) : (
              <span className="text-[var(--status-danger)] font-medium">VALIDATION ERRORS</span>
            )}
          </div>

          {validation && !validation.valid ? (
            <ul className="space-y-1.5 text-xs text-[var(--status-danger)]">
              {validation.errors.map((err, i) => (
                <li key={`${err.field}-${i}`}>
                  <span className="font-mono-meta font-semibold">{err.field}:</span> {err.message}
                </li>
              ))}
            </ul>
          ) : validation?.diff && validation.diff.length > 0 ? (
            <ul className="space-y-1.5 text-xs font-mono-meta text-[var(--text-primary)]">
              {validation.diff.map((line, i) => (
                <li key={i} className="rounded bg-[var(--surface-primary)] px-2.5 py-1.5 border border-[var(--border-subtle)]">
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

        {localError && (
          <div className="mt-4 rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 p-3 text-xs text-[var(--status-danger)]">
            {localError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="publish-summary"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
            >
              Change Summary (recorded in immutable audit history)
            </label>
            <input
              id="publish-summary"
              type="text"
              maxLength={240}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="e.g. Enable partial MovieBox maintenance banner"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={publishing}
              className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canPublish}
              className="rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-on)] px-5 py-2 text-sm font-medium disabled:opacity-50 cursor-pointer"
            >
              {publishing ? "Publishing…" : "Confirm & Publish Live"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
