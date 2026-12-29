"use client";

import { useState } from "react";
import {
  LaterboxApiClientError,
  laterboxAuthenticatedFetch,
} from "@/lib/laterbox-api-client";
import {
  inferPlatformAndType,
  pickInboxGradient,
  validatePublicWebUrl,
  type CollectionRecord,
  type ExtractedLinkPreview,
  type InboxContentType,
  type SavedLinkRecord,
} from "@/lib/inbox-utils";

interface SaveLinkModalProps {
  initialUrl?: string;
  collections: CollectionRecord[];
  onClose: () => void;
  onSave: (link: SavedLinkRecord, newCollectionName?: string) => Promise<void>;
}

export function SaveLinkModal({
  initialUrl = "",
  collections,
  onClose,
  onSave,
}: SaveLinkModalProps) {
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [contentTypeOverride, setContentTypeOverride] =
    useState<InboxContentType | null>(null);
  const [collection, setCollection] = useState<string>(
    collections[0]?.name ?? ""
  );
  const [newCollection, setNewCollection] = useState("");
  const [extracted, setExtracted] = useState<ExtractedLinkPreview | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewValidatedUrl = validatePublicWebUrl(urlInput);
  const displayedContentType: InboxContentType =
    contentTypeOverride ??
    extracted?.contentType ??
    (previewValidatedUrl
      ? inferPlatformAndType(previewValidatedUrl).contentType
      : "ARTICLE");

  async function handleFetchMetadata(rawOverride?: string) {
    const raw = (rawOverride ?? urlInput).trim();
    if (!raw) return;
    setErrorMsg(null);
    setExtracting(true);
    try {
      const res = await laterboxAuthenticatedFetch("/api/inbox/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: raw }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        extracted?: ExtractedLinkPreview;
      };
      if (!res.ok || !data.extracted) {
        setErrorMsg(data.error || "Could not validate URL.");
        return;
      }
      setExtracted(data.extracted);
      setUrlInput(data.extracted.url);
      if (!title.trim()) setTitle(data.extracted.title);
      if (!contentTypeOverride) {
        // Keep auto-detected type reactive unless user explicitly overrode the selector
      }
    } catch (err) {
      if (err instanceof LaterboxApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Preview fetch timed out—you can still save directly.");
      }
    } finally {
      setExtracting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const validated = validatePublicWebUrl(urlInput);
    if (!validated) {
      setErrorMsg("Enter a valid public website URL (e.g. https://example.com/article).");
      return;
    }

    setSaving(true);
    try {
      let latestExtract = extracted;
      if (!latestExtract || latestExtract.url !== validated.toString()) {
        try {
          const res = await laterboxAuthenticatedFetch("/api/inbox/extract", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: validated.toString() }),
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              extracted?: ExtractedLinkPreview;
            };
            latestExtract = payload.extracted ?? null;
          }
        } catch {
          // Graceful local fallback below
        }
      }

      const inferred = inferPlatformAndType(validated);
      const chosenCollection = newCollection.trim()
        ? newCollection.trim()
        : collection.trim() || null;

      const finalTitle =
        title.trim() ||
        latestExtract?.title ||
        `Saved from ${inferred.domain}`;

      const resolvedContentType: InboxContentType =
        contentTypeOverride ?? latestExtract?.contentType ?? inferred.contentType;

      const record: SavedLinkRecord = {
        id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        url: validated.toString(),
        domain: latestExtract?.domain ?? inferred.domain,
        platform: latestExtract?.platform ?? inferred.platform,
        title: finalTitle,
        description:
          latestExtract?.description || validated.toString(),
        thumbnailUrl: latestExtract?.thumbnailUrl ?? null,
        contentType: resolvedContentType,
        isUnread: true,
        isArchived: false,
        mediaReady:
          resolvedContentType === "VIDEO" ||
          Boolean(latestExtract?.mediaReady) ||
          inferred.mediaReady,
        scheduledLabel: null,
        collection: chosenCollection,
        note: note.trim(),
        articleParagraphs: latestExtract?.articleParagraphs ?? [
          `Saved offline reference for ${finalTitle}.`,
          `Original link: ${validated.toString()}`,
        ],
        readMinutes: latestExtract?.readMinutes ?? 2,
        savedAt: Date.now(),
        accentGradient: pickInboxGradient(finalTitle + validated.toString()),
      };

      await onSave(record, newCollection.trim() || undefined);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Save to Inbox"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="surface-elevated w-full max-w-md rounded-[22px] border border-[var(--border-strong)] p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-editorial text-xl font-medium text-[var(--text-primary)]">
            Save to Inbox
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="lb-chip px-2.5 py-1 text-xs font-medium"
          >
            Close
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="url"
              required
              autoFocus
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/article-or-video"
              className="lb-input h-10 flex-1 px-3 text-[13px]"
            />
            <button
              type="button"
              disabled={extracting || !urlInput.trim()}
              onClick={() => void handleFetchMetadata()}
              className="btn-paper-secondary h-10 shrink-0 px-3 text-xs font-medium disabled:opacity-50"
            >
              {extracting ? "Fetching..." : "Fetch Info"}
            </button>
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (auto-extracted when empty)"
            className="lb-input h-10 w-full px-3 text-[13px]"
          />

          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Personal note (optional)"
            className="lb-input w-full px-3 py-2 text-[13px]"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={displayedContentType}
              onChange={(e) =>
                setContentTypeOverride(e.target.value as InboxContentType)
              }
              aria-label="Content type"
              className="lb-input h-10 px-2.5 text-[13px]"
            >
              <option value="ARTICLE">Article</option>
              <option value="VIDEO">Video</option>
              <option value="DISCUSSION">Discussion</option>
              <option value="PRODUCT">Product</option>
              <option value="LINK">Link</option>
            </select>

            <select
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
              aria-label="Collection"
              className="lb-input h-10 px-2.5 text-[13px]"
            >
              <option value="">No collection</option>
              {collections.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <input
            type="text"
            value={newCollection}
            onChange={(e) => setNewCollection(e.target.value)}
            placeholder="Or create a new collection (optional)"
            className="lb-input h-9 w-full px-3 text-xs"
          />

          {errorMsg ? (
            <p className="text-xs font-medium text-[var(--status-danger)]">
              {errorMsg}
            </p>
          ) : null}

          <div className="mt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-paper-secondary h-10 px-4 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-paper-primary h-10 px-4 text-xs font-semibold disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save to Today"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
