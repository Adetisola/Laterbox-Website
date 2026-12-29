"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getDateGroupLabel,
  validatePublicWebUrl,
  type CollectionRecord,
  type InboxContentType,
  type InboxQuickFilter,
  type InboxSubTab,
  type InboxViewMode,
  type SavedLinkRecord,
} from "@/lib/inbox-utils";
import {
  bulkUpsertInboxLinks,
  deleteInboxLinks,
  loadInboxState,
  setPref,
  upsertCollection,
  upsertInboxLink,
} from "@/lib/laterbox-db";
import { InboxReaderDrawer } from "./InboxReaderDrawer";
import { SaveLinkModal } from "./SaveLinkModal";

const VIEW_MODE_ORDER: InboxViewMode[] = ["hero", "editorial", "compact"];

const VIEW_MODE_LABEL: Record<InboxViewMode, string> = {
  hero: "Hero",
  editorial: "Editorial",
  compact: "Compact",
};

const QUICK_FILTERS: { id: InboxQuickFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "media", label: "Media Ready" },
  { id: "scheduled", label: "Scheduled" },
];

const TYPE_FILTERS: { id: InboxContentType; label: string }[] = [
  { id: "ARTICLE", label: "Articles" },
  { id: "VIDEO", label: "Videos" },
  { id: "DISCUSSION", label: "Discussions" },
  { id: "PRODUCT", label: "Products" },
];

export function InboxWorkspace() {
  const [loaded, setLoaded] = useState(false);
  const [links, setLinks] = useState<SavedLinkRecord[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [subTab, setSubTab] = useState<InboxSubTab>("inbox");
  const [viewMode, setViewMode] = useState<InboxViewMode>("hero");
  const [quickFilter, setQuickFilter] = useState<InboxQuickFilter>("all");
  const [typeFilter, setTypeFilter] = useState<InboxContentType | null>(null);
  const [activeCollection, setActiveCollection] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [activeDrawerId, setActiveDrawerId] = useState<string | null>(null);

  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveModalInitialUrl, setSaveModalInitialUrl] = useState("");
  const [saveModalKey, setSaveModalKey] = useState(0);

  const [newCollectionName, setNewCollectionName] = useState("");
  const [clipBannerDismissed, setClipBannerDismissed] = useState(false);
  const [detectedClipboardUrl, setDetectedClipboardUrl] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2400);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const data = await loadInboxState();
      if (!active) return;
      setLinks(data.links);
      setCollections(data.collections);
      setViewMode(data.viewMode);
      setLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Listen for Cmd/Ctrl+V paste anywhere on the Inbox page to quick-open Save Link
  useEffect(() => {
    function handlePaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const text = e.clipboardData?.getData("text")?.trim() || "";
      const valid = validatePublicWebUrl(text);
      if (valid) {
        setSaveModalInitialUrl(valid.toString());
        setSaveModalKey((k) => k + 1);
        setSaveModalOpen(true);
      }
    }
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  function openSaveDialog(prefillUrl = "") {
    setSaveModalInitialUrl(prefillUrl);
    setSaveModalKey((k) => k + 1);
    setSaveModalOpen(true);
  }

  async function handleCheckClipboard() {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      showToast("Paste any URL with Ctrl/Cmd+V or tap + Save Link");
      return;
    }
    try {
      const raw = (await navigator.clipboard.readText()).trim();
      const valid = validatePublicWebUrl(raw);
      if (valid) {
        setDetectedClipboardUrl(valid.toString());
      } else {
        showToast("Clipboard does not contain a web URL right now");
      }
    } catch {
      showToast("Clipboard permission declined — press Ctrl/Cmd+V anytime");
    }
  }

  async function handleCycleViewMode() {
    const next =
      VIEW_MODE_ORDER[(VIEW_MODE_ORDER.indexOf(viewMode) + 1) % VIEW_MODE_ORDER.length];
    setViewMode(next);
    await setPref("inboxViewMode", next);
  }

  async function handleSaveNewLink(
    record: SavedLinkRecord,
    newColName?: string
  ) {
    const existingMatch = record.collection
      ? collections.find(
          (c) => c.name.toLowerCase() === record.collection!.toLowerCase()
        )
      : undefined;
    const normalizedRecord: SavedLinkRecord = existingMatch
      ? { ...record, collection: existingMatch.name }
      : record;

    await upsertInboxLink(normalizedRecord);
    setLinks((prev) => [normalizedRecord, ...prev]);

    if (
      newColName &&
      !collections.some(
        (c) => c.name.toLowerCase() === newColName.toLowerCase()
      )
    ) {
      const col: CollectionRecord = {
        id: `col-${Date.now()}`,
        name: newColName,
        createdAt: Date.now(),
      };
      await upsertCollection(col);
      setCollections((prev) => [...prev, col]);
    }

    setDetectedClipboardUrl(null);
    showToast("Saved to Today");
  }

  async function handleUpdateLink(updated: SavedLinkRecord) {
    await upsertInboxLink(updated);
    setLinks((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }

  async function handleDeleteOne(id: string) {
    await deleteInboxLinks([id]);
    setLinks((prev) => prev.filter((item) => item.id !== id));
    showToast("Deleted from Inbox");
  }

  async function handleCreateCollection(e: React.FormEvent) {
    e.preventDefault();
    const clean = newCollectionName.trim();
    if (!clean) return;
    if (collections.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
      showToast("Collection already exists");
      return;
    }
    const col: CollectionRecord = {
      id: `col-${Date.now()}`,
      name: clean,
      createdAt: Date.now(),
    };
    await upsertCollection(col);
    setCollections((prev) => [...prev, col]);
    setNewCollectionName("");
    showToast(`Created collection "${clean}"`);
  }

  const selectedIdList = useMemo(
    () => Object.keys(selectedIds).filter((id) => selectedIds[id]),
    [selectedIds]
  );

  async function handleBulkToggleRead() {
    const set = new Set(selectedIdList);
    const touched = links
      .filter((l) => set.has(l.id))
      .map((l) => ({ ...l, isUnread: !l.isUnread }));
    await bulkUpsertInboxLinks(touched);
    setLinks((prev) =>
      prev.map((l) => (set.has(l.id) ? { ...l, isUnread: !l.isUnread } : l))
    );
    setSelectMode(false);
    setSelectedIds({});
  }

  async function handleBulkArchiveToggle() {
    const set = new Set(selectedIdList);
    const targetArchive = subTab !== "archive";
    const touched = links
      .filter((l) => set.has(l.id))
      .map((l) => ({ ...l, isArchived: targetArchive }));
    await bulkUpsertInboxLinks(touched);
    setLinks((prev) =>
      prev.map((l) =>
        set.has(l.id) ? { ...l, isArchived: targetArchive } : l
      )
    );
    setSelectMode(false);
    setSelectedIds({});
    showToast(targetArchive ? "Archived selected" : "Restored to Inbox");
  }

  async function handleBulkDelete() {
    await deleteInboxLinks(selectedIdList);
    const set = new Set(selectedIdList);
    setLinks((prev) => prev.filter((l) => !set.has(l.id)));
    setSelectMode(false);
    setSelectedIds({});
    showToast("Deleted selected");
  }

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return links.filter((item) => {
      if (subTab === "archive" && !item.isArchived) return false;
      if (subTab === "inbox" && item.isArchived) return false;
      if (activeCollection && item.collection !== activeCollection) return false;
      if (quickFilter === "unread" && !item.isUnread) return false;
      if (quickFilter === "media" && !item.mediaReady) return false;
      if (quickFilter === "scheduled" && !item.scheduledLabel) return false;
      if (typeFilter && item.contentType !== typeFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.domain} ${item.description} ${item.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    links,
    subTab,
    activeCollection,
    quickFilter,
    typeFilter,
    searchQuery,
  ]);

  const groupedLinks = useMemo(() => {
    const order: ("Today" | "Yesterday" | "Earlier this week" | "Older")[] = [
      "Today",
      "Yesterday",
      "Earlier this week",
      "Older",
    ];
    return order
      .map((group) => ({
        group,
        items: filteredLinks.filter(
          (item) => getDateGroupLabel(item.savedAt) === group
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredLinks]);

  const activeDrawerItem = useMemo(
    () => links.find((l) => l.id === activeDrawerId) ?? null,
    [links, activeDrawerId]
  );

  return (
    <div className="mx-auto w-full max-w-[800px] px-4 pb-24 pt-24 sm:px-6 lg:pt-28">
      {toastMsg ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-[12px] border border-[var(--accent-primary)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] shadow-xl"
        >
          {toastMsg}
        </div>
      ) : null}

      {/* Top Header + Android Library Sub-tabs */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-editorial text-3xl font-medium leading-none text-[var(--text-primary)]">
            Inbox
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Local-first in this browser · Reads cleanly offline
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Inbox sections"
          className="inline-flex gap-0.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-1"
        >
          {(
            [
              ["inbox", "Inbox"],
              ["collections", "Collections"],
              ["archive", "Archive"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={subTab === id}
              onClick={() => {
                setSubTab(id);
                if (id === "collections") {
                  setSelectMode(false);
                  setSelectedIds({});
                }
              }}
              className={`rounded-[9px] px-3 py-1.5 text-xs font-medium transition-colors ${
                subTab === id
                  ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Search + Card View Mode + Select + Save Link */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              subTab === "collections"
                ? "Search collections..."
                : "Search links, titles, notes..."
            }
            aria-label={
              subTab === "collections" ? "Search collections" : "Search Inbox"
            }
            className="lb-input h-[42px] w-full pl-10 pr-4 text-[13.5px]"
          />
        </div>

        {subTab !== "collections" ? (
          <>
            <button
              type="button"
              onClick={() => void handleCycleViewMode()}
              className="btn-paper-secondary inline-flex h-[42px] items-center gap-1.5 px-3.5 text-xs font-medium"
            >
              <span className="text-[var(--text-secondary)]">View:</span>
              <strong>{VIEW_MODE_LABEL[viewMode]}</strong>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectMode((s) => !s);
                setSelectedIds({});
              }}
              className="btn-paper-secondary inline-flex h-[42px] items-center px-3.5 text-xs font-medium"
            >
              {selectMode ? "Done" : "Select"}
            </button>
          </>
        ) : null}

        <button
          type="button"
          onClick={() => openSaveDialog("")}
          className="btn-paper-primary inline-flex h-[42px] items-center px-4 text-xs font-semibold"
        >
          + Save Link
        </button>
      </div>

      {/* Filter Chips */}
      {subTab !== "collections" ? (
        <div className="no-scrollbar mb-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1">
          {QUICK_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              data-active={quickFilter === f.id}
              onClick={() => setQuickFilter(f.id)}
              className="lb-chip shrink-0 px-3 py-1.5 text-xs font-medium"
            >
              {f.label}
            </button>
          ))}

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px shrink-0 bg-[var(--border-subtle)]"
          />

          {TYPE_FILTERS.map((t) => (
            <button
              key={t.id}
              type="button"
              data-active={typeFilter === t.id}
              onClick={() =>
                setTypeFilter((cur) => (cur === t.id ? null : t.id))
              }
              className="lb-chip shrink-0 px-3 py-1.5 text-xs font-medium"
            >
              {t.label}
            </button>
          ))}

          {activeCollection ? (
            <button
              type="button"
              onClick={() => setActiveCollection(null)}
              className="shrink-0 rounded-[10px] border border-[var(--accent-primary)]/40 bg-[var(--accent-container)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)]"
            >
              {activeCollection} ×
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Bulk Selection Bar */}
      {selectMode ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--accent-primary)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-xs">
          <span>
            <strong>{selectedIdList.length}</strong> selected
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={selectedIdList.length === 0}
              onClick={() => void handleBulkToggleRead()}
              className="lb-chip px-2.5 py-1 text-[11.5px] font-medium disabled:opacity-50"
            >
              Toggle Read
            </button>
            <button
              type="button"
              disabled={selectedIdList.length === 0}
              onClick={() => void handleBulkArchiveToggle()}
              className="lb-chip px-2.5 py-1 text-[11.5px] font-medium disabled:opacity-50"
            >
              {subTab === "archive" ? "Restore" : "Archive"}
            </button>
            <button
              type="button"
              disabled={selectedIdList.length === 0}
              onClick={() => void handleBulkDelete()}
              className="rounded-[8px] border border-[var(--status-danger)]/35 bg-[var(--status-danger)]/10 px-2.5 py-1 text-[11.5px] font-medium text-[var(--status-danger)] disabled:opacity-50"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectMode(false);
                setSelectedIds({});
              }}
              className="lb-chip px-2.5 py-1 text-[11.5px] font-medium"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {/* Clipboard Quick-Save Banner */}
      {!clipBannerDismissed && subTab === "inbox" ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--accent-primary)]/35 bg-[var(--accent-container)] px-3.5 py-2.5 text-xs">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[var(--accent-primary)]">
              {detectedClipboardUrl
                ? "Clipboard Link Ready"
                : "Quick-Save From Clipboard"}
            </p>
            <p className="truncate text-[var(--text-primary)]">
              {detectedClipboardUrl ||
                "Copy a link anywhere or press Ctrl/Cmd+V on this page to save immediately."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {detectedClipboardUrl ? (
              <button
                type="button"
                onClick={() => openSaveDialog(detectedClipboardUrl)}
                className="rounded-[8px] bg-[var(--accent-primary)] px-2.5 py-1 text-[11.5px] font-semibold text-white"
              >
                + Save Link
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleCheckClipboard()}
                className="rounded-[8px] bg-[var(--accent-primary)] px-2.5 py-1 text-[11.5px] font-semibold text-white"
              >
                Paste from Clipboard
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setClipBannerDismissed(true);
                setDetectedClipboardUrl(null);
              }}
              className="lb-chip px-2.5 py-1 text-[11.5px] font-medium"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Content Area: Collections Grid vs Date-Grouped Feed */}
      {!loaded ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-[16px] border border-[var(--border-subtle)] bg-[var(--surface-secondary)]"
            />
          ))}
        </div>
      ) : subTab === "collections" ? (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleCreateCollection(e)}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              placeholder="New collection name..."
              className="lb-input h-10 flex-1 px-3 text-xs"
            />
            <button
              type="submit"
              className="btn-paper-secondary h-10 px-4 text-xs font-medium"
            >
              + Create Collection
            </button>
          </form>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {collections
              .filter((col) =>
                searchQuery.trim()
                  ? col.name
                      .toLowerCase()
                      .includes(searchQuery.trim().toLowerCase())
                  : true
              )
              .map((col) => {
              const count = links.filter(
                (l) => l.collection === col.name && !l.isArchived
              ).length;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    setActiveCollection(col.name);
                    setSubTab("inbox");
                  }}
                  className="lb-surface-card p-4 text-left transition-colors hover:border-[var(--border-strong)]"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                    Collection
                  </p>
                  <p className="font-editorial mt-1 text-xl font-medium text-[var(--text-primary)]">
                    {col.name}
                  </p>
                  <p className="font-mono-meta mt-1.5 text-xs text-[var(--text-secondary)]">
                    {count} saved {count === 1 ? "item" : "items"}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      ) : groupedLinks.length === 0 ? (
        <div className="lb-surface-card p-10 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            Nothing matches in {subTab} right now.
          </p>
          <button
            type="button"
            onClick={() => openSaveDialog("")}
            className="btn-paper-primary mt-4 inline-flex h-10 items-center px-4 text-xs font-semibold"
          >
            + Save Your First Link
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {groupedLinks.map(({ group, items }) => (
            <section key={group}>
              <div className="mb-2.5 flex items-center justify-between text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                <span>{group}</span>
                <span className="font-mono-meta">{items.length}</span>
              </div>

              <div className="space-y-3">
                {items.map((item) => {
                  const isChecked = !!selectedIds[item.id];
                  return (
                    <article
                      key={item.id}
                      className={`overflow-hidden rounded-[16px] border transition-colors ${
                        isChecked
                          ? "border-[var(--accent-primary)] bg-[var(--accent-container)]/30"
                          : "border-[var(--border-subtle)] bg-[var(--surface-primary)] hover:border-[var(--border-strong)]"
                      } shadow-[inset_0_1px_0_var(--specular-top),0_6px_20px_-10px_rgba(var(--ink-rgb),0.22)]`}
                    >
                      {viewMode === "hero" ? (
                        <div
                          onClick={() => setActiveDrawerId(item.id)}
                          className="relative flex aspect-[16/6.8] w-full cursor-pointer items-end overflow-hidden p-3.5"
                          style={{ background: item.accentGradient }}
                        >
                          {item.thumbnailUrl ? (
                            <>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={item.thumbnailUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="absolute inset-0 h-full w-full object-cover opacity-75"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                            </>
                          ) : null}
                          <span className="relative z-10 rounded-[6px] bg-black/75 px-2 py-0.5 text-[10.5px] font-semibold text-[#EDEDEA]">
                            {item.platform}
                          </span>
                          {item.mediaReady ? (
                            <span className="absolute right-3 top-3 z-10 rounded-[6px] bg-black/80 px-2 py-0.5 text-[10.5px] font-semibold text-[#4CAF50]">
                              Media Ready
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="flex items-start gap-3.5 p-4">
                        {selectMode ? (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            aria-label={`Select ${item.title}`}
                            onChange={(e) =>
                              setSelectedIds((prev) => ({
                                ...prev,
                                [item.id]: e.target.checked,
                              }))
                            }
                            className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[#E07048]"
                          />
                        ) : null}

                        {viewMode === "compact" ? (
                          <div
                            onClick={() => setActiveDrawerId(item.id)}
                            className="h-[72px] w-[72px] shrink-0 cursor-pointer overflow-hidden rounded-[10px]"
                            style={{ background: item.accentGradient }}
                          >
                            {item.thumbnailUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={item.thumbnailUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : null}
                          </div>
                        ) : null}

                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)]">
                            {item.isUnread ? (
                              <span
                                title="Unread"
                                className="h-2 w-2 rounded-full bg-[var(--accent-primary)]"
                              />
                            ) : null}
                            <span>{item.domain}</span>
                            <span className="rounded-[6px] bg-[var(--surface-secondary)] px-1.5 py-0.5 text-[10.5px] font-semibold">
                              {item.contentType}
                            </span>
                            {item.scheduledLabel ? (
                              <span className="rounded-[6px] bg-[var(--accent-container)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--accent-primary)]">
                                {item.scheduledLabel}
                              </span>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            onClick={() => setActiveDrawerId(item.id)}
                            className="block text-left text-[15.5px] font-semibold leading-snug text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
                          >
                            {item.title}
                          </button>

                          {viewMode !== "compact" && item.description ? (
                            <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                              {item.description}
                            </p>
                          ) : null}

                          {item.note ? (
                            <p className="mt-1.5 text-xs font-medium text-[var(--accent-primary)]">
                              Note: {item.note}
                            </p>
                          ) : null}

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => setActiveDrawerId(item.id)}
                                className="rounded-[8px] border border-[var(--accent-primary)]/35 bg-[var(--accent-container)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--accent-primary)]"
                              >
                                Read
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateLink({
                                    ...item,
                                    isUnread: !item.isUnread,
                                  })
                                }
                                className="lb-chip px-2.5 py-1 text-[11.5px] font-medium"
                              >
                                {item.isUnread ? "Mark Read" : "Unread"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextArchived = !item.isArchived;
                                  void handleUpdateLink({
                                    ...item,
                                    isArchived: nextArchived,
                                  });
                                  showToast(
                                    nextArchived
                                      ? "Archived"
                                      : "Restored to Inbox"
                                  );
                                }}
                                className="lb-chip px-2.5 py-1 text-[11.5px] font-medium"
                              >
                                {item.isArchived ? "Restore" : "Archive"}
                              </button>
                            </div>

                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="lb-chip inline-flex items-center px-2.5 py-1 text-[11.5px] font-medium"
                            >
                              View ↗
                            </a>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Floating Squircle Save Action */}
      <div className="sticky bottom-6 z-20 ml-auto mt-6 w-fit rounded-[14px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-1.5 shadow-[inset_0_1px_0_var(--specular-top),0_16px_36px_-10px_rgba(var(--ink-rgb),0.5)]">
        <button
          type="button"
          onClick={() => openSaveDialog("")}
          className="btn-paper-primary inline-flex h-9 items-center px-4 text-xs font-semibold"
        >
          + Save Link
        </button>
      </div>

      {activeDrawerItem ? (
        <InboxReaderDrawer
          key={activeDrawerItem.id}
          item={activeDrawerItem}
          collections={collections}
          onClose={() => setActiveDrawerId(null)}
          onUpdate={handleUpdateLink}
          onDelete={handleDeleteOne}
        />
      ) : null}

      {saveModalOpen ? (
        <SaveLinkModal
          key={saveModalKey}
          initialUrl={saveModalInitialUrl}
          collections={collections}
          onClose={() => setSaveModalOpen(false)}
          onSave={handleSaveNewLink}
        />
      ) : null}
    </div>
  );
}
