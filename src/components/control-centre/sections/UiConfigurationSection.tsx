"use client";

import React, { useRef, useState } from "react";
import type {
  CapabilitiesCatalog,
  ConfigPayload,
  HeroAssetUploadResult,
  HeroSlideItem,
  UiComponentConfig,
} from "@/lib/control-centre/types";
import { APP_SURFACE_OPTIONS } from "@/lib/control-centre/maintenance-state";
import {
  FormField,
  SectionCard,
  StatusBadge,
  inputClassName,
} from "@/components/control-centre/ui/AdminPrimitives";
import { LaterboxSelect } from "@/components/control-centre/ui/LaterboxPickers";

interface UiConfigurationSectionProps {
  config: ConfigPayload;
  catalog: CapabilitiesCatalog;
  latestAndroidVersionCode: number;
  fieldErrors: Record<string, string>;
  onChange: (mutator: (prev: ConfigPayload) => ConfigPayload) => void;
  onEnsureSessionVerified?: () => Promise<boolean>;
}

const DESTINATION_LABELS: Array<{ value: string; label: string }> = [
  ...APP_SURFACE_OPTIONS.map((s) => ({
    value: s.id,
    label: s.label.endsWith("Tab") || s.label.endsWith("screen") ? s.label : `${s.label} screen`,
  })),
  { value: "settings", label: "Settings screen" },
];

function resolvePreviewImageUrl(rawUrl: string): string {
  const clean = (rawUrl || "").trim();
  if (!clean) return "";
  const match = clean.match(/^\/config\/v1\/assets\/(hero_[a-f0-9]{16,32})$/);
  if (match) {
    return `/api/admin/hero-assets?assetId=${encodeURIComponent(match[1])}`;
  }
  return clean;
}

function getDestinationLabel(dest: string): string {
  const found = DESTINATION_LABELS.find((d) => d.value === dest);
  return found ? found.label : dest || "No action";
}

export function UiConfigurationSection({
  config,
  fieldErrors,
  onChange,
  onEnsureSessionVerified,
}: UiConfigurationSectionProps) {
  const [uploadingSlideId, setUploadingSlideId] = useState<string | null>(null);
  const [uploadErrorBySlide, setUploadErrorBySlide] = useState<Record<string, string>>({});
  const [uploadedDimensionsByUrl, setUploadedDimensionsByUrl] = useState<
    Record<string, { width: number; height: number; sizeBytes: number }>
  >({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const heroEntry = config.ui.components
    .map((comp, index) => ({ comp, index }))
    .find((item) => item.comp.type === "hero_carousel");

  const featuredEntry = config.ui.components
    .map((comp, index) => ({ comp, index }))
    .find((item) => item.comp.type === "featured_callout_card");

  const legacyBlocks = config.ui.components.filter(
    (c) => c.type === "content_rail" || c.type === "announcement_banner"
  );

  function ensureHeroComponent(): UiComponentConfig {
    if (heroEntry) return heroEntry.comp;
    return {
      id: "movies_hero_default",
      type: "hero_carousel",
      surface: "movies",
      visible: true,
      order: 10,
      minVersionCode: 0,
      maxVersionCode: 0,
      railId: null,
      title: "",
      subtitle: "",
      severity: "info",
      dismissible: true,
      maxItems: 8,
      autoAdvanceMs: 6000,
      actionLabel: "",
      actionDestination: "",
      slides: [],
    };
  }

  function buildDefaultHeroComponent(): UiComponentConfig {
    return {
      id: "movies_hero_carousel",
      type: "hero_carousel",
      surface: "movies",
      visible: true,
      order: 10,
      minVersionCode: 62,
      maxVersionCode: 0,
      railId: null,
      title: "",
      subtitle: "",
      severity: "info",
      dismissible: false,
      maxItems: 8,
      autoAdvanceMs: 6000,
      actionLabel: "",
      actionDestination: "",
      slides: [],
    };
  }

  function updateHeroComponent(patch: Partial<UiComponentConfig>) {
    onChange((prev) => {
      const idx = prev.ui.components.findIndex((c) => c.type === "hero_carousel");
      const current = idx >= 0 ? prev.ui.components[idx] : buildDefaultHeroComponent();
      const updated = { ...current, ...patch };
      if (idx >= 0) {
        const next = [...prev.ui.components];
        next[idx] = updated;
        return { ...prev, ui: { components: next } };
      }
      return { ...prev, ui: { components: [updated, ...prev.ui.components] } };
    });
  }

  function updateSlides(mutator: (slides: HeroSlideItem[]) => HeroSlideItem[]) {
    onChange((prev) => {
      const idx = prev.ui.components.findIndex((c) => c.type === "hero_carousel");
      const current = idx >= 0 ? prev.ui.components[idx] : buildDefaultHeroComponent();
      const currentSlides = [...(current.slides || [])].sort((a, b) => a.order - b.order);
      const nextSlides = mutator(currentSlides).map((s, slideIdx) => ({
        ...s,
        order: (slideIdx + 1) * 10,
      }));
      const updated = { ...current, slides: nextSlides };
      if (idx >= 0) {
        const next = [...prev.ui.components];
        next[idx] = updated;
        return { ...prev, ui: { components: next } };
      }
      return { ...prev, ui: { components: [updated, ...prev.ui.components] } };
    });
  }

  function addSlide() {
    updateSlides((slides) => {
      if (slides.length >= 12) return slides;
      const existingIds = new Set(slides.map((s) => s.id));
      let n = slides.length + 1;
      while (existingIds.has(`slide_${n}`)) n += 1;
      return [
        ...slides,
        {
          id: `slide_${n}`,
          imageUrl: "",
          heading: "Featured Spotlight",
          subtitle: "Curated movies and series picked for you.",
          actionLabel: "Explore",
          actionDestination: "movies",
          enabled: true,
          order: (slides.length + 1) * 10,
        },
      ];
    });
  }

const HERO_MAX_WIDTH = 1920;
const HERO_MAX_HEIGHT = 1080;
const HERO_TARGET_BYTES = 300 * 1024;

async function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

async function downscaleHeroImageIfNeeded(file: File): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode_failed"));
      el.src = objectUrl;
    });

    const scale = Math.min(
      1,
      HERO_MAX_WIDTH / Math.max(1, img.naturalWidth || img.width),
      HERO_MAX_HEIGHT / Math.max(1, img.naturalHeight || img.height)
    );
    if (scale === 1 && file.size <= HERO_TARGET_BYTES) {
      return file;
    }

    const targetW = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    const targetH = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetW, targetH);

    let blob = await canvasToJpegBlob(canvas, 0.85);
    if (blob && blob.size > HERO_TARGET_BYTES) {
      const tighter = await canvasToJpegBlob(canvas, 0.72);
      if (tighter) blob = tighter;
    }
    if (!blob) return file;

    const baseName = file.name.replace(/\.[^/.]+$/, "") || "hero-slide";
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

  async function handleSlideImageUpload(slideId: string, file: File) {
    setUploadingSlideId(slideId);
    setUploadErrorBySlide((prev) => {
      const copy = { ...prev };
      delete copy[slideId];
      return copy;
    });
    try {
      const preparedFile = await downscaleHeroImageIfNeeded(file);
      if (onEnsureSessionVerified) {
        const verified = await onEnsureSessionVerified();
        if (!verified) {
          throw new Error(
            "Another tab changed your session. Actions are paused until session verification succeeds."
          );
        }
      }
      const formData = new FormData();
      formData.append("file", preparedFile);
      const res = await fetch("/api/admin/hero-assets", {
        method: "POST",
        body: formData,
      });
      const rawText = await res.text();
      let json: Record<string, unknown> | null = null;
      try {
        json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        const detail = json?.detail;
        const msg =
          typeof detail === "string"
            ? detail
            : detail &&
              typeof detail === "object" &&
              typeof (detail as { message?: unknown }).message === "string"
            ? String((detail as { message: string }).message)
            : res.status === 401
            ? "Your administrator session expired. Please refresh and sign in again."
            : res.status === 413
            ? "Image file size exceeds the 650 KB limit."
            : "Could not upload image.";
        throw new Error(msg);
      }
      const meta = json as Partial<HeroAssetUploadResult> | null;
      if (!meta || typeof meta.url !== "string" || !meta.url.trim()) {
        throw new Error("Server did not return a valid uploaded image URL.");
      }
      const uploadedUrl = meta.url.trim();
      if (
        typeof meta.width === "number" &&
        typeof meta.height === "number" &&
        typeof meta.sizeBytes === "number"
      ) {
        setUploadedDimensionsByUrl((prev) => ({
          ...prev,
          [uploadedUrl]: {
            width: meta.width!,
            height: meta.height!,
            sizeBytes: meta.sizeBytes!,
          },
        }));
      }
      updateSlides((slides) =>
        slides.map((s) => (s.id === slideId ? { ...s, imageUrl: uploadedUrl } : s))
      );
    } catch (err) {
      setUploadErrorBySlide((prev) => ({
        ...prev,
        [slideId]: err instanceof Error ? err.message : "Image upload failed.",
      }));
    } finally {
      setUploadingSlideId((prev) => (prev === slideId ? null : prev));
    }
  }

  function addFeaturedCard() {
    onChange((prev) => {
      if (prev.ui.components.some((c) => c.type === "featured_callout_card")) {
        return prev;
      }
      const card: UiComponentConfig = {
        id: "home_featured_card",
        type: "featured_callout_card",
        surface: "movies",
        visible: true,
        order: 20,
        minVersionCode: 0,
        maxVersionCode: 0,
        railId: null,
        title: "Discover Something New",
        subtitle: "Explore curated collections and offline favorites.",
        severity: "info",
        dismissible: false,
        maxItems: 1,
        autoAdvanceMs: 6000,
        actionLabel: "Open",
        actionDestination: "collections",
      };
      return {
        ...prev,
        ui: { components: [...prev.ui.components, card] },
      };
    });
  }

  function updateFeaturedCard(patch: Partial<UiComponentConfig>) {
    onChange((prev) => {
      const next = prev.ui.components.map((comp) =>
        comp.type === "featured_callout_card" ? { ...comp, ...patch } : comp
      );
      return { ...prev, ui: { components: next } };
    });
  }

  function removeFeaturedCard() {
    onChange((prev) => ({
      ...prev,
      ui: {
        components: prev.ui.components.filter(
          (comp) => comp.type !== "featured_callout_card"
        ),
      },
    }));
  }

  function removeLegacyBlocks() {
    onChange((prev) => ({
      ...prev,
      ui: {
        components: prev.ui.components.filter(
          (comp) =>
            comp.type === "hero_carousel" || comp.type === "featured_callout_card"
        ),
      },
    }));
  }

  const hero = ensureHeroComponent();
  const orderedSlides = (hero.slides || [])
    .map((slide, rawIndex) => ({ slide, rawIndex }))
    .sort((a, b) => a.slide.order - b.slide.order);
  const slides = orderedSlides.map((entry) => entry.slide);
  const firstActiveSlide = slides.find((s) => s.enabled) || null;
  const featured = featuredEntry?.comp || null;
  const featuredPrefix = featuredEntry ? `ui.components[${featuredEntry.index}]` : "";
  const featuredTitleErr = featuredPrefix
    ? fieldErrors[`${featuredPrefix}.title`]
    : undefined;
  const featuredActionLabelErr = featuredPrefix
    ? fieldErrors[`${featuredPrefix}.actionLabel`]
    : undefined;
  const featuredSubtitleErr = featuredPrefix
    ? fieldErrors[`${featuredPrefix}.subtitle`]
    : undefined;
  const featuredDestErr = featuredPrefix
    ? fieldErrors[`${featuredPrefix}.actionDestination`]
    : undefined;

  return (
    <div className="space-y-6">
      {/* 1. Hero Carousel Card */}
      <SectionCard
        title="Hero Carousel (Watch Tab)"
        description="Configure the Watch Tab rotating spotlight carousel. Default trending catalogue banners are always preserved; any enabled custom slides you add here are appended to the same rotating carousel at the selected rotation speed."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={hero.visible ? "success" : "neutral"}>
              {hero.visible ? "Visible in app" : "Hidden"}
            </StatusBadge>
            <button
              type="button"
              onClick={() => updateHeroComponent({ visible: !hero.visible })}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              {hero.visible ? "Hide Carousel" : "Show Carousel"}
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Carousel timing & add slide action */}
          <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 p-3.5">
            <div className="w-full sm:w-56">
              <FormField label="Slide rotation speed">
                <LaterboxSelect
                  ariaLabel="Slide rotation speed"
                  value={String(hero.autoAdvanceMs)}
                  options={[
                    { value: "4000", label: "Every 4 seconds" },
                    { value: "6000", label: "Every 6 seconds (Default)" },
                    { value: "8000", label: "Every 8 seconds" },
                    { value: "10000", label: "Every 10 seconds" },
                    { value: "15000", label: "Every 15 seconds" },
                    ...([4000, 6000, 8000, 10000, 15000].includes(hero.autoAdvanceMs)
                      ? []
                      : [
                          {
                            value: String(hero.autoAdvanceMs),
                            label: `Every ${Math.max(1, Math.round(hero.autoAdvanceMs / 1000))} seconds (Custom)`,
                          },
                        ]),
                  ]}
                  onChange={(val) =>
                    updateHeroComponent({
                      autoAdvanceMs: Number(val) || 6000,
                    })
                  }
                />
              </FormField>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[var(--text-tertiary)]">
                {slides.filter((s) => s.enabled).length} of {slides.length} custom slide(s) appended (+ default trending)
              </span>
              <button
                type="button"
                disabled={slides.length >= 12}
                onClick={addSlide}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-40 cursor-pointer"
              >
                + Add Slide
              </button>
            </div>
          </div>

          {/* Live Hero Preview */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-tertiary)]">
              Live Android Preview
            </p>
            {!hero.visible ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-secondary)]/30 p-4 text-xs text-[var(--text-secondary)]">
                Hero Carousel is currently hidden on the Watch Tab (active Android builds vCode 62+).
              </div>
            ) : firstActiveSlide ? (
              <div className="relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 min-h-[156px] flex items-end p-5 text-white">
                {firstActiveSlide.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolvePreviewImageUrl(firstActiveSlide.imageUrl)}
                    alt={firstActiveSlide.heading || "Hero banner preview"}
                    className="absolute inset-0 h-full w-full object-cover opacity-65"
                  />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                <div className="relative z-10 max-w-xl space-y-1.5">
                  <span className="inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-medium backdrop-blur">
                    Combined Carousel · Default Trending + {slides.filter((s) => s.enabled).length} Appended Slide(s)
                  </span>
                  {firstActiveSlide.heading ? (
                    <h4 className="text-base font-semibold leading-snug">
                      {firstActiveSlide.heading}
                    </h4>
                  ) : null}
                  {firstActiveSlide.subtitle ? (
                    <p className="text-xs text-white/85 line-clamp-2">
                      {firstActiveSlide.subtitle}
                    </p>
                  ) : null}
                  {firstActiveSlide.actionDestination ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-slate-900 mt-1">
                      {firstActiveSlide.actionLabel.trim() || "Open"} →{" "}
                      {getDestinationLabel(firstActiveSlide.actionDestination)}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-gradient-to-r from-slate-900 to-slate-800 p-4 text-xs text-white/90">
                <p className="font-semibold">Default Trending Catalogue Carousel</p>
                <p className="text-white/75 mt-1">
                  No custom slides added yet. The Watch Tab Hero Carousel rotates featured movies and series from the catalogue every {Math.round(hero.autoAdvanceMs / 1000)} seconds; any custom slides you add append to this carousel.
                </p>
              </div>
            )}
          </div>

          {/* Slide Editors */}
          {slides.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-5 text-center space-y-2">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Showing default trending catalogue slides only
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Add a slide whenever you want to append your own graphic banner, announcement spotlight, or direct deep-link promotion to the trending carousel.
              </p>
              <button
                type="button"
                onClick={addSlide}
                className="mt-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                Create Custom Slide
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {orderedSlides.map(({ slide, rawIndex }, sIdx) => {
                const slidePrefix = heroEntry
                  ? `ui.components[${heroEntry.index}].slides[${rawIndex}]`
                  : "";
                const slideImgErr = slidePrefix
                  ? fieldErrors[`${slidePrefix}.imageUrl`]
                  : undefined;
                const slideHeadErr = slidePrefix
                  ? fieldErrors[`${slidePrefix}.heading`]
                  : undefined;
                const slideActionLabelErr = slidePrefix
                  ? fieldErrors[`${slidePrefix}.actionLabel`]
                  : undefined;
                const slideSubtitleErr = slidePrefix
                  ? fieldErrors[`${slidePrefix}.subtitle`]
                  : undefined;
                const slideDestErr = slidePrefix
                  ? fieldErrors[`${slidePrefix}.actionDestination`]
                  : undefined;
                const uploadErr = uploadErrorBySlide[slide.id];
                const slideImgErrorId =
                  slidePrefix && slideImgErr
                    ? `field-${slidePrefix}.imageUrl-error`
                    : undefined;
                const slideUploadErrorId =
                  slidePrefix && uploadErr
                    ? `field-${slidePrefix}.imageUrl-upload-error`
                    : undefined;
                const slideImgDescribedBy =
                  [slideImgErrorId, slideUploadErrorId].filter(Boolean).join(" ") ||
                  undefined;
                const dims = uploadedDimensionsByUrl[slide.imageUrl];
                const isUploading = uploadingSlideId === slide.id;

                return (
                  <div
                    key={slide.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/35 p-4 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          Slide #{sIdx + 1}
                        </span>
                        <StatusBadge tone={slide.enabled ? "success" : "neutral"}>
                          {slide.enabled ? "Active" : "Paused"}
                        </StatusBadge>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={sIdx === 0}
                          onClick={() =>
                            updateSlides((list) => {
                              const next = [...list];
                              [next[sIdx - 1], next[sIdx]] = [next[sIdx], next[sIdx - 1]];
                              return next;
                            })
                          }
                          className="rounded border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] disabled:opacity-40 cursor-pointer"
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          disabled={sIdx === slides.length - 1}
                          onClick={() =>
                            updateSlides((list) => {
                              const next = [...list];
                              [next[sIdx], next[sIdx + 1]] = [next[sIdx + 1], next[sIdx]];
                              return next;
                            })
                          }
                          className="rounded border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] disabled:opacity-40 cursor-pointer"
                        >
                          Down
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSlides((list) =>
                              list.map((item) =>
                                item.id === slide.id
                                  ? { ...item, enabled: !item.enabled }
                                  : item
                              )
                            )
                          }
                          className="rounded border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                        >
                          {slide.enabled ? "Pause" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSlides((list) =>
                              list.filter((item) => item.id !== slide.id)
                            )
                          }
                          className="rounded border border-rose-300 px-2.5 py-1 text-[11px] text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    {/* Graphic upload + preview row */}
                    <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] items-start">
                      <div className="space-y-2">
                        <div className="aspect-video w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-primary)] flex items-center justify-center text-[11px] text-[var(--text-tertiary)]">
                          {slide.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={resolvePreviewImageUrl(slide.imageUrl)}
                              alt={slide.heading || `Slide ${sIdx + 1}`}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span>No graphic uploaded</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            id={slidePrefix ? `field-${slidePrefix}.imageUrl` : undefined}
                            type="button"
                            disabled={isUploading}
                            aria-describedby={slideImgDescribedBy}
                            aria-label={`${
                              isUploading
                                ? "Uploading graphic"
                                : slide.imageUrl
                                ? "Replace graphic"
                                : "Upload graphic"
                            } for Slide ${sIdx + 1}`}
                            onClick={() => fileInputRefs.current[slide.id]?.click()}
                            className={`inline-flex cursor-pointer items-center rounded-lg border bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                              slideImgErr
                                ? "border-[var(--status-danger)] ring-1 ring-[var(--status-danger)]/30 focus-visible:ring-[var(--status-danger)]/50"
                                : "border-[var(--border-strong)] focus-visible:ring-[var(--accent-primary)]/40"
                            }`}
                          >
                            {isUploading
                              ? "Uploading…"
                              : slide.imageUrl
                              ? "Replace Graphic"
                              : "Upload Graphic"}
                          </button>
                          <input
                            ref={(el) => {
                              fileInputRefs.current[slide.id] = el;
                            }}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={isUploading}
                            aria-hidden="true"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void handleSlideImageUpload(slide.id, file);
                              }
                              e.currentTarget.value = "";
                            }}
                          />
                          {slide.imageUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                updateSlides((list) =>
                                  list.map((item) =>
                                    item.id === slide.id ? { ...item, imageUrl: "" } : item
                                  )
                                )
                              }
                              className="text-[11px] text-[var(--text-tertiary)] hover:underline cursor-pointer"
                            >
                              Clear image
                            </button>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-[var(--text-tertiary)]">
                          PNG, JPEG, or WebP up to 650 KB (16:9 wide works best).
                        </p>
                        {dims ? (
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            {dims.width} × {dims.height} px · {Math.round(dims.sizeBytes / 1024)} KB
                          </p>
                        ) : null}
                        {uploadErr ? (
                          <p
                            id={slideUploadErrorId}
                            role="alert"
                            className="text-[11px] font-medium text-rose-600 dark:text-rose-400"
                          >
                            {uploadErr}
                          </p>
                        ) : null}
                        {slideImgErr ? (
                          <p
                            id={slideImgErrorId}
                            role="alert"
                            className="text-[11px] font-medium text-rose-600 dark:text-rose-400"
                          >
                            {slideImgErr}
                          </p>
                        ) : null}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2 min-w-0">
                        <FormField
                          label="Slide Heading"
                          htmlFor={slidePrefix ? `field-${slidePrefix}.heading` : undefined}
                          error={slideHeadErr}
                          errorId={slidePrefix ? `field-${slidePrefix}.heading-error` : undefined}
                        >
                          <input
                            id={slidePrefix ? `field-${slidePrefix}.heading` : undefined}
                            type="text"
                            aria-invalid={Boolean(slideHeadErr) || undefined}
                            aria-describedby={
                              slideHeadErr && slidePrefix
                                ? `field-${slidePrefix}.heading-error`
                                : undefined
                            }
                            placeholder="Optional if graphic shows the title"
                            value={slide.heading}
                            onChange={(e) =>
                              updateSlides((list) =>
                                list.map((item) =>
                                  item.id === slide.id
                                    ? { ...item, heading: e.target.value }
                                    : item
                                )
                              )
                            }
                            className={inputClassName(Boolean(slideHeadErr))}
                          />
                        </FormField>

                        <FormField
                          label="Button Label"
                          htmlFor={slidePrefix ? `field-${slidePrefix}.actionLabel` : undefined}
                          error={slideActionLabelErr}
                          errorId={slidePrefix ? `field-${slidePrefix}.actionLabel-error` : undefined}
                        >
                          <input
                            id={slidePrefix ? `field-${slidePrefix}.actionLabel` : undefined}
                            type="text"
                            aria-invalid={Boolean(slideActionLabelErr) || undefined}
                            aria-describedby={
                              slideActionLabelErr && slidePrefix
                                ? `field-${slidePrefix}.actionLabel-error`
                                : undefined
                            }
                            placeholder="e.g. Watch Now, Open"
                            value={slide.actionLabel}
                            onChange={(e) =>
                              updateSlides((list) =>
                                list.map((item) =>
                                  item.id === slide.id
                                    ? { ...item, actionLabel: e.target.value }
                                    : item
                                )
                              )
                            }
                            className={inputClassName(Boolean(slideActionLabelErr))}
                          />
                        </FormField>

                        <div className="sm:col-span-2">
                          <FormField
                            label="Short Description"
                            htmlFor={slidePrefix ? `field-${slidePrefix}.subtitle` : undefined}
                            error={slideSubtitleErr}
                            errorId={slidePrefix ? `field-${slidePrefix}.subtitle-error` : undefined}
                          >
                            <input
                              id={slidePrefix ? `field-${slidePrefix}.subtitle` : undefined}
                              type="text"
                              aria-invalid={Boolean(slideSubtitleErr) || undefined}
                              aria-describedby={
                                slideSubtitleErr && slidePrefix
                                  ? `field-${slidePrefix}.subtitle-error`
                                  : undefined
                              }
                              placeholder="Optional supporting line shown beneath the heading"
                              value={slide.subtitle}
                              onChange={(e) =>
                                updateSlides((list) =>
                                  list.map((item) =>
                                    item.id === slide.id
                                      ? { ...item, subtitle: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className={inputClassName(Boolean(slideSubtitleErr))}
                            />
                          </FormField>
                        </div>

                        <div className="sm:col-span-2">
                          <FormField
                            asGroup
                            label="When user taps button, open"
                            error={slideDestErr}
                            errorId={slidePrefix ? `field-${slidePrefix}.actionDestination-error` : undefined}
                          >
                            <div className="grid gap-2 sm:grid-cols-2">
                              <LaterboxSelect
                                ariaLabel="Slide button destination"
                                ariaDescribedBy={
                                  slideDestErr && slidePrefix
                                    ? `field-${slidePrefix}.actionDestination-error`
                                    : undefined
                                }
                                hasError={Boolean(slideDestErr)}
                                value={
                                  DESTINATION_LABELS.some(
                                    (d) => d.value === slide.actionDestination
                                  )
                                    ? slide.actionDestination
                                    : slide.actionDestination
                                    ? "__custom__"
                                    : ""
                                }
                                options={[
                                  { value: "", label: "No destination button" },
                                  ...DESTINATION_LABELS.map((d) => ({
                                    value: d.value,
                                    label: d.label,
                                  })),
                                  { value: "__custom__", label: "External web link (https://)" },
                                ]}
                                onChange={(val) => {
                                  const nextDest =
                                    val === "__custom__"
                                      ? slide.actionDestination.startsWith("https://")
                                        ? slide.actionDestination
                                        : "https://"
                                      : val;
                                  updateSlides((list) =>
                                    list.map((item) =>
                                      item.id === slide.id
                                        ? { ...item, actionDestination: nextDest }
                                        : item
                                    )
                                  );
                                }}
                              />
                              <input
                                id={slidePrefix ? `field-${slidePrefix}.actionDestination` : undefined}
                                type="text"
                                aria-label="Slide button custom destination URL"
                                aria-invalid={Boolean(slideDestErr) || undefined}
                                aria-describedby={
                                  slideDestErr && slidePrefix
                                    ? `field-${slidePrefix}.actionDestination-error`
                                    : undefined
                                }
                                placeholder="Or paste https:// link"
                                value={slide.actionDestination}
                                onChange={(e) =>
                                  updateSlides((list) =>
                                    list.map((item) =>
                                      item.id === slide.id
                                        ? { ...item, actionDestination: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className={inputClassName(Boolean(slideDestErr))}
                              />
                            </div>
                          </FormField>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SectionCard>

      {/* 2. Single Featured Card */}
      <SectionCard
        title="Featured Card (Max 1)"
        description="Highlight one special collection, feature, or web link on the Watch Tab. Only one Featured Card can be active at a time so the screen stays uncluttered."
        actions={
          featured ? (
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={featured.visible ? "success" : "neutral"}>
                {featured.visible ? "Visible in app" : "Paused"}
              </StatusBadge>
              <button
                type="button"
                onClick={() => updateFeaturedCard({ visible: !featured.visible })}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                {featured.visible ? "Pause Card" : "Show Card"}
              </button>
              <button
                type="button"
                onClick={removeFeaturedCard}
                className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                Remove
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={addFeaturedCard}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              + Add Featured Card
            </button>
          )
        }
      >
        {!featured ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No Featured Card is currently shown on the Watch Tab. Click &ldquo;+ Add Featured Card&rdquo; above if you want to highlight one call-to-action card.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                label="Card Heading"
                htmlFor={featuredPrefix ? `field-${featuredPrefix}.title` : undefined}
                required
                error={featuredTitleErr}
                errorId={featuredPrefix ? `field-${featuredPrefix}.title-error` : undefined}
              >
                <input
                  id={featuredPrefix ? `field-${featuredPrefix}.title` : undefined}
                  type="text"
                  aria-invalid={Boolean(featuredTitleErr) || undefined}
                  aria-describedby={
                    featuredTitleErr && featuredPrefix
                      ? `field-${featuredPrefix}.title-error`
                      : undefined
                  }
                  placeholder="e.g. Offline Weekend Watchlist"
                  value={featured.title}
                  onChange={(e) => updateFeaturedCard({ title: e.target.value })}
                  className={inputClassName(Boolean(featuredTitleErr))}
                />
              </FormField>

              <FormField
                label="Action Button Label"
                htmlFor={featuredPrefix ? `field-${featuredPrefix}.actionLabel` : undefined}
                error={featuredActionLabelErr}
                errorId={featuredPrefix ? `field-${featuredPrefix}.actionLabel-error` : undefined}
              >
                <input
                  id={featuredPrefix ? `field-${featuredPrefix}.actionLabel` : undefined}
                  type="text"
                  aria-invalid={Boolean(featuredActionLabelErr) || undefined}
                  aria-describedby={
                    featuredActionLabelErr && featuredPrefix
                      ? `field-${featuredPrefix}.actionLabel-error`
                      : undefined
                  }
                  placeholder="e.g. Browse, Open"
                  value={featured.actionLabel}
                  onChange={(e) => updateFeaturedCard({ actionLabel: e.target.value })}
                  className={inputClassName(Boolean(featuredActionLabelErr))}
                />
              </FormField>

              <div className="sm:col-span-2">
                <FormField
                  label="Supporting Text"
                  htmlFor={featuredPrefix ? `field-${featuredPrefix}.subtitle` : undefined}
                  error={featuredSubtitleErr}
                  errorId={featuredPrefix ? `field-${featuredPrefix}.subtitle-error` : undefined}
                >
                  <input
                    id={featuredPrefix ? `field-${featuredPrefix}.subtitle` : undefined}
                    type="text"
                    aria-invalid={Boolean(featuredSubtitleErr) || undefined}
                    aria-describedby={
                      featuredSubtitleErr && featuredPrefix
                        ? `field-${featuredPrefix}.subtitle-error`
                        : undefined
                    }
                    placeholder="Short explanation shown under the card heading"
                    value={featured.subtitle}
                    onChange={(e) => updateFeaturedCard({ subtitle: e.target.value })}
                    className={inputClassName(Boolean(featuredSubtitleErr))}
                  />
                </FormField>
              </div>

              <div className="sm:col-span-2">
                <FormField
                  asGroup
                  label="Destination when tapped"
                  required
                  error={featuredDestErr}
                  errorId={featuredPrefix ? `field-${featuredPrefix}.actionDestination-error` : undefined}
                >
                  <div className="grid gap-2 sm:grid-cols-2">
                    <LaterboxSelect
                      ariaLabel="Featured card destination"
                      ariaDescribedBy={
                        featuredDestErr && featuredPrefix
                          ? `field-${featuredPrefix}.actionDestination-error`
                          : undefined
                      }
                      hasError={Boolean(featuredDestErr)}
                      value={
                        DESTINATION_LABELS.some(
                          (d) => d.value === featured.actionDestination
                        )
                          ? featured.actionDestination
                          : "__custom__"
                      }
                      options={[
                        ...DESTINATION_LABELS.map((d) => ({
                          value: d.value,
                          label: d.label,
                        })),
                        { value: "__custom__", label: "External web link (https://)" },
                      ]}
                      onChange={(val) => {
                        const nextDest =
                          val === "__custom__"
                            ? featured.actionDestination.startsWith("https://")
                              ? featured.actionDestination
                              : "https://"
                            : val;
                        updateFeaturedCard({ actionDestination: nextDest });
                      }}
                    />
                    <input
                      id={featuredPrefix ? `field-${featuredPrefix}.actionDestination` : undefined}
                      type="text"
                      aria-label="Featured card destination URL or screen name"
                      aria-invalid={Boolean(featuredDestErr) || undefined}
                      aria-describedby={
                        featuredDestErr && featuredPrefix
                          ? `field-${featuredPrefix}.actionDestination-error`
                          : undefined
                      }
                      placeholder="Screen name or https:// URL"
                      value={featured.actionDestination}
                      onChange={(e) =>
                        updateFeaturedCard({ actionDestination: e.target.value })
                      }
                      className={inputClassName(Boolean(featuredDestErr))}
                    />
                  </div>
                </FormField>
              </div>
            </div>

            {/* Preview */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/60 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-tertiary)]">
                  Card Preview
                </p>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {featured.title.trim() || "Untitled Featured Card"}
                </p>
                {featured.subtitle ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {featured.subtitle}
                  </p>
                ) : null}
              </div>
              <span className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-slate-900">
                {featured.actionLabel.trim() || "Open"} →{" "}
                {getDestinationLabel(featured.actionDestination)}
              </span>
            </div>
          </div>
        )}
      </SectionCard>

      {/* Legacy Cleanup Bar (only if an older saved revision still contains legacy blocks) */}
      {legacyBlocks.length > 0 ? (
        <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 dark:border-amber-800/60 dark:bg-amber-950/30">
          <div className="text-xs text-amber-900 dark:text-amber-100">
            <span className="font-semibold">
              {legacyBlocks.length} legacy layout block(s)
            </span>{" "}
            from an earlier configuration version are still stored in this config. Removing them keeps the Watch Tab clean.
          </div>
          <button
            type="button"
            onClick={removeLegacyBlocks}
            className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-100 dark:border-amber-700 cursor-pointer"
          >
            Clean up legacy blocks
          </button>
        </div>
      ) : null}
    </div>
  );
}
