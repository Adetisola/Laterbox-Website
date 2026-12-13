"use client";

import React, { useEffect } from "react";

interface UnsavedChangesBottomSheetProps {
  open: boolean;
  publishing: boolean;
  targetLabel?: string;
  onPublishChanges: () => void;
  onDiscardChanges: () => void;
  onContinueEditing: () => void;
}

export function UnsavedChangesBottomSheet({
  open,
  publishing,
  targetLabel,
  onPublishChanges,
  onDiscardChanges,
  onContinueEditing,
}: UnsavedChangesBottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !publishing) {
        onContinueEditing();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, publishing, onContinueEditing]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-changes-title"
      aria-describedby="unsaved-changes-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget && !publishing) {
          onContinueEditing();
        }
      }}
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 shadow-xl space-y-4">
        <div className="space-y-1.5">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[var(--border-strong)] sm:hidden" />
          <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--status-warning)]">
            Unpublished changes
          </p>
          <h2
            id="unsaved-changes-title"
            className="font-editorial text-xl font-medium text-[var(--text-primary)]"
          >
            You have changes that have not been published
          </h2>
          <p id="unsaved-changes-desc" className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {targetLabel
              ? `Before leaving for ${targetLabel}, choose whether to review and publish your local edits, discard them, or stay here to keep editing.`
              : "Your edits are saved only in this browser session until published. Choose whether to publish now, discard them, or continue editing."}
          </p>
        </div>

        <div className="flex flex-col gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            disabled={publishing}
            onClick={onPublishChanges}
            className="w-full rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-4 py-2.5 text-sm font-medium text-[var(--accent-on)] disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            Publish changes
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={onDiscardChanges}
            className="w-full rounded-lg border border-[var(--status-danger)]/45 bg-[var(--status-danger-bg)] px-4 py-2.5 text-sm font-medium text-[var(--status-danger)] hover:opacity-90 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-danger)]"
          >
            Discard changes
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={onContinueEditing}
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            Continue editing
          </button>
        </div>
      </div>
    </div>
  );
}
