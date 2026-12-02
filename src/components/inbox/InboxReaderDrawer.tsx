"use client";

import { useEffect, useState } from "react";
import type {
  CollectionRecord,
  InboxContentType,
  SavedLinkRecord,
} from "@/lib/inbox-utils";

interface InboxReaderDrawerProps {
  item: SavedLinkRecord;
  collections: CollectionRecord[];
  onClose: () => void;
  onUpdate: (updated: SavedLinkRecord) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const REMINDER_OPTIONS = ["Tonight 8 PM", "Tomorrow 9 AM", "This Weekend"];

export function InboxReaderDrawer({
  item,
  collections,
  onClose,
  onUpdate,
  onDelete,
}: InboxReaderDrawerProps) {
  const [activeTab, setActiveTab] = useState<"reader" | "details">("reader");
  const [fontScale, setFontScale] = useState<number>(1);
  const [noteDraft, setNoteDraft] = useState<string>(item.note);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="h-full w-full max-w-[560px] overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-primary)] p-5 pb-12 sm:p-6">
        {/* Top Segmented Switcher */}
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="inline-flex gap-0.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-1">
            <button
              type="button"
              onClick={() => setActiveTab("reader")}
              className={`rounded-[9px] px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeTab === "reader"
                  ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Reader
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("details")}
              className={`rounded-[9px] px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeTab === "details"
                  ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Details &amp; Notes
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="lb-chip px-3 py-1.5 text-xs font-medium"
          >
            Close
          </button>
        </div>

        {activeTab === "reader" ? (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded-[8px] bg-[var(--surface-secondary)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                  {item.domain} · {item.platform}
                </span>
                <span className="font-mono-meta text-[11px] text-[var(--text-tertiary)]">
                  {item.readMinutes} min read
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Decrease reader text size"
                  onClick={() =>
                    setFontScale((s) => Math.max(0.85, Number((s - 0.1).toFixed(2))))
                  }
                  className="lb-chip px-2.5 py-1 text-xs font-medium"
                >
                  A-
                </button>
                <button
                  type="button"
                  aria-label="Increase reader text size"
                  onClick={() =>
                    setFontScale((s) => Math.min(1.35, Number((s + 0.1).toFixed(2))))
                  }
                  className="lb-chip px-2.5 py-1 text-xs font-medium"
                >
                  A+
                </button>
              </div>
            </div>

            <h2 className="font-editorial text-2xl font-medium leading-tight text-[var(--text-primary)] sm:text-[26px]">
              {item.title}
            </h2>

            {noteDraft ? (
              <div className="mt-3 rounded-[12px] border border-[var(--accent-primary)]/30 bg-[var(--accent-container)] px-3.5 py-2 text-xs text-[var(--accent-primary)]">
                Note: {noteDraft}
              </div>
            ) : null}

            <div
              className="font-editorial mt-5 space-y-4 leading-[1.68] text-[var(--text-primary)]"
              style={{ fontSize: `${(17 * fontScale).toFixed(1)}px` }}
            >
              {item.articleParagraphs.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>

            <div className="mt-7 flex flex-wrap gap-2.5 border-t border-[var(--border-subtle)] pt-5">
              <button
                type="button"
                onClick={async () => {
                  await onUpdate({
                    ...item,
                    note: noteDraft,
                    isUnread: false,
                    isArchived: !item.isArchived,
                  });
                  onClose();
                }}
                className="btn-paper-primary inline-flex h-10 items-center px-4 text-xs font-semibold"
              >
                {item.isArchived
                  ? "Restore to Inbox"
                  : "Mark Read & Archive"}
              </button>

              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-paper-secondary inline-flex h-10 items-center px-4 text-xs font-medium"
              >
                Open Original ↗
              </a>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <h2 className="font-editorial text-2xl font-medium leading-snug text-[var(--text-primary)]">
                {item.title}
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {item.domain} · {item.platform}
              </p>
            </div>

            <div>
              <label
                htmlFor="inbox-note-textarea"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]"
              >
                Personal Note
              </label>
              <textarea
                id="inbox-note-textarea"
                rows={4}
                value={noteDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setNoteDraft(val);
                  void onUpdate({ ...item, note: val });
                }}
                placeholder="Write a quick note, highlight, or why you saved this..."
                className="lb-input w-full bg-[var(--surface-secondary)] px-3 py-2.5 text-[13px]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="inbox-detail-collection"
                  className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]"
                >
                  Collection
                </label>
                <select
                  id="inbox-detail-collection"
                  value={item.collection ?? ""}
                  onChange={(e) =>
                    void onUpdate({
                      ...item,
                      note: noteDraft,
                      collection: e.target.value || null,
                    })
                  }
                  className="lb-input h-10 w-full px-3 text-xs"
                >
                  <option value="">Unfiled</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="inbox-detail-type"
                  className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]"
                >
                  Content Type
                </label>
                <select
                  id="inbox-detail-type"
                  value={item.contentType}
                  onChange={(e) =>
                    void onUpdate({
                      ...item,
                      note: noteDraft,
                      contentType: e.target.value as InboxContentType,
                    })
                  }
                  className="lb-input h-10 w-full px-3 text-xs"
                >
                  <option value="ARTICLE">Article</option>
                  <option value="VIDEO">Video</option>
                  <option value="DISCUSSION">Discussion</option>
                  <option value="PRODUCT">Product</option>
                  <option value="LINK">Link</option>
                </select>
              </div>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Schedule Reminder
              </p>
              <div className="flex flex-wrap gap-2">
                {REMINDER_OPTIONS.map((rem) => {
                  const active = item.scheduledLabel === rem;
                  return (
                    <button
                      key={rem}
                      type="button"
                      data-active={active}
                      onClick={() =>
                        void onUpdate({
                          ...item,
                          note: noteDraft,
                          scheduledLabel: active ? null : rem,
                        })
                      }
                      className="lb-chip px-3 py-1.5 text-xs font-medium"
                    >
                      {rem}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <button
                type="button"
                onClick={async () => {
                  await onDelete(item.id);
                  onClose();
                }}
                className="rounded-[10px] border border-[var(--status-danger)]/35 bg-[var(--status-danger)]/10 px-3.5 py-2 text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger)]/20"
              >
                Delete Link
              </button>

              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-paper-secondary inline-flex h-9 items-center px-3.5 text-xs font-medium"
              >
                Open Original ↗
              </a>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
