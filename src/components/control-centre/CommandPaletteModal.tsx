"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import type { AdminSectionId } from "@/lib/control-centre/error-normalization";

export interface CommandPaletteNavItem {
  id: AdminSectionId;
  group: string;
  label: string;
  description: string;
  icon: IconSvgElement;
  active: boolean;
  dirty: boolean;
  hasError: boolean;
}

export interface CommandPaletteActionItem {
  id: string;
  label: string;
  description: string;
  tone?: "accent" | "danger" | "neutral";
  onRun: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  items: CommandPaletteNavItem[];
  actions: CommandPaletteActionItem[];
  onClose: () => void;
  onSelectSection: (section: AdminSectionId) => void;
}

type CombinedEntry =
  | { kind: "action"; action: CommandPaletteActionItem }
  | { kind: "section"; item: CommandPaletteNavItem };

export function CommandPaletteModal(props: CommandPaletteModalProps) {
  if (!props.open) return null;
  return <CommandPaletteDialog {...props} />;
}

function CommandPaletteDialog({
  items,
  actions,
  onClose,
  onSelectSection,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const onCloseRef = useRef(onClose);
  const onSelectSectionRef = useRef(onSelectSection);

  useEffect(() => {
    onCloseRef.current = onClose;
    onSelectSectionRef.current = onSelectSection;
  }, [onClose, onSelectSection]);

  // Body scroll lock, initial input focus, and focus restoration on unmount
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  const entries = useMemo<CombinedEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const matchedActions = actions
      .filter(
        (a) =>
          !q ||
          a.label.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q)
      )
      .map((action): CombinedEntry => ({ kind: "action", action }));

    const matchedSections = items
      .filter(
        (item) =>
          !q ||
          item.label.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
      )
      .map((item): CombinedEntry => ({ kind: "section", item }));

    return [...matchedActions, ...matchedSections];
  }, [actions, items, query]);

  const activeIndex = entries.length === 0 ? 0 : Math.min(selectedIndex, entries.length - 1);

  useEffect(() => {
    optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          entries.length === 0 ? 0 : (Math.min(prev, entries.length - 1) + 1) % entries.length
        );
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          entries.length === 0
            ? 0
            : (Math.min(prev, entries.length - 1) - 1 + entries.length) % entries.length
        );
        return;
      }
      // Only intercept Enter when focus is inside the search input so Tab-focused buttons work normally
      if (e.key === "Enter" && document.activeElement === inputRef.current && entries[activeIndex]) {
        e.preventDefault();
        const chosen = entries[activeIndex];
        onCloseRef.current();
        if (chosen.kind === "action") {
          chosen.action.onRun();
        } else {
          onSelectSectionRef.current(chosen.item.id);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, entries]);

  const activeOptionId =
    entries.length > 0 ? `command-palette-option-${activeIndex}` : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 backdrop-blur-xs px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Quick jump command palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-primary)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Jump to section or action… (e.g. EI 3.0, Maintenance, Publish)"
            aria-label="Search Control Centre sections and actions"
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <HugeiconsIcon icon={Cancel01Icon} size={16} color="currentColor" strokeWidth={1.7} />
          </button>
        </div>

        <div
          id="command-palette-listbox"
          className="max-h-[58vh] overflow-y-auto p-2"
          role="listbox"
          aria-label="Quick jump results"
        >
          {entries.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--text-tertiary)]">
              No matching sections or actions for &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <div className="space-y-1">
              {entries.map((entry, idx) => {
                const isSelected = idx === activeIndex;
                const optionId = `command-palette-option-${idx}`;
                if (entry.kind === "action") {
                  return (
                    <button
                      key={`action:${entry.action.id}`}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      id={optionId}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        onClose();
                        entry.action.onRun();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[var(--accent-container)] text-[var(--text-primary)]"
                          : "hover:bg-[var(--surface-secondary)] text-[var(--text-primary)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{entry.action.label}</p>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">
                          {entry.action.description}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          entry.action.tone === "accent"
                            ? "bg-[var(--accent-primary)] text-[var(--accent-on)]"
                            : entry.action.tone === "danger"
                            ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                            : "bg-[var(--surface-secondary)] text-[var(--text-secondary)]"
                        }`}
                      >
                        Action
                      </span>
                    </button>
                  );
                }

                const { item } = entry;
                return (
                  <button
                    key={`section:${item.id}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    id={optionId}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      onClose();
                      onSelectSection(item.id);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[var(--accent-container)] text-[var(--text-primary)]"
                        : "hover:bg-[var(--surface-secondary)] text-[var(--text-primary)]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <HugeiconsIcon
                        icon={item.icon}
                        size={18}
                        color="currentColor"
                        strokeWidth={1.6}
                        className={
                          isSelected || item.active
                            ? "shrink-0 text-[var(--accent-primary)]"
                            : "shrink-0 text-[var(--text-tertiary)]"
                        }
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold truncate">{item.label}</span>
                          <span className="text-[10px] text-[var(--text-tertiary)]">
                            {item.group}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.active && (
                        <span className="rounded-md bg-[var(--surface-secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          Current
                        </span>
                      )}
                      {item.dirty && !item.hasError && (
                        <span
                          title="Unpublished edits"
                          className="h-2 w-2 rounded-full bg-[var(--status-warning)]"
                        />
                      )}
                      {item.hasError && (
                        <span
                          title="Validation errors"
                          className="h-2 w-2 rounded-full bg-[var(--status-danger)]"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--surface-secondary)]/45 px-4 py-2 text-[11px] text-[var(--text-tertiary)]">
          <span>↑↓ Navigate · ↵ Open · Esc Close</span>
          <span className="font-mono-meta">⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
