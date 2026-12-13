import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CornerDownLeft, Search, X } from "lucide-react";
import { dictionaries, type Dictionary, type Locale } from "../i18n";
import type { ContextAction, FolderNode } from "../types";

export type PaletteSection =
  | "recent"
  | "selection"
  | "commands"
  | "navigation"
  | "files"
  | "appearance";

export interface PaletteItem {
  id: string;
  section: PaletteSection;
  label: string;
  subLabel?: string;
  keywords?: string[];
  badge?: string;
  shortcut?: string;
  accent?: boolean;
  /** Used by soft prefix filters (`>` commands, `@` places, `#` files) */
  filterKind?: "command" | "place" | "file";
  icon?: ReactNode;
  run: () => void;
}

export interface FlattenedContextAction {
  action: ContextAction;
  label: string;
  subLabel?: string;
  keywords: string[];
}

function resolveActionLabel(action: ContextAction, dict: Dictionary): string {
  if (action.labelKey) return dict[action.labelKey];
  return action.label ?? action.id;
}

/**
 * Flatten a module ContextAction tree into leaf actions with breadcrumb sub-labels
 * and bilingual EN/JA keywords for search.
 */
export function flattenContextActions(
  nodes: ContextAction[],
  locale: Locale,
  parentLabels: string[] = [],
  parentKeywords: string[] = []
): FlattenedContextAction[] {
  const dict = dictionaries[locale];
  const otherDict = dictionaries[locale === "en" ? "ja" : "en"];
  const results: FlattenedContextAction[] = [];

  for (const node of nodes) {
    const label = resolveActionLabel(node, dict);
    const otherLabel = resolveActionLabel(node, otherDict);
    const nextKeywords = [...parentKeywords, label, otherLabel, node.id, node.moduleId];

    if (node.children && node.children.length > 0) {
      results.push(
        ...flattenContextActions(
          node.children,
          locale,
          [...parentLabels, label],
          nextKeywords
        )
      );
    } else {
      results.push({
        action: node,
        label,
        subLabel: parentLabels.length > 0 ? parentLabels.join(" / ") : undefined,
        keywords: nextKeywords,
      });
    }
  }

  return results;
}

/** Flatten a recursive FolderNode tree into an ordered list of folders. */
export function flattenFolderTree(nodes: FolderNode[]): FolderNode[] {
  const out: FolderNode[] = [];
  const walk = (list: FolderNode[]) => {
    for (const node of list) {
      out.push(node);
      if (node.children.length > 0) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

function scoreMatch(item: PaletteItem, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 1;

  const label = item.label.toLowerCase();
  const sub = (item.subLabel ?? "").toLowerCase();
  const haystack = [label, sub, ...(item.keywords ?? []).map((k) => k.toLowerCase())].join(" ");

  const tokens = q.split(/\s+/).filter(Boolean);
  let total = 0;

  for (const tok of tokens) {
    if (label === tok) {
      total += 120;
    } else if (label.startsWith(tok)) {
      total += 90;
    } else if (label.includes(` ${tok}`) || label.includes(`/${tok}`) || label.includes(`-${tok}`)) {
      total += 70;
    } else if (label.includes(tok)) {
      total += 55;
    } else if (sub.includes(tok)) {
      total += 40;
    } else if (haystack.includes(tok)) {
      total += 30;
    } else {
      // Fuzzy subsequence check on label + subLabel
      const target = `${label} ${sub}`;
      let ti = 0;
      let qi = 0;
      while (ti < target.length && qi < tok.length) {
        if (target[ti] === tok[qi]) qi++;
        ti++;
      }
      if (qi === tok.length) {
        total += 12;
      } else {
        return 0;
      }
    }
  }

  // Slight boost for selection actions & commands when scores tie
  if (item.section === "selection") total += 6;
  else if (item.section === "commands") total += 3;

  return total;
}

interface CommandPaletteProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  items: PaletteItem[];
  recentIds: string[];
  selectionLabel?: string | null;
  onExecute: (item: PaletteItem) => void;
  onClose: () => void;
}

const SECTION_ORDER: PaletteSection[] = [
  "recent",
  "selection",
  "commands",
  "navigation",
  "files",
  "appearance",
];

function getSectionHeading(
  section: PaletteSection,
  t: Dictionary,
  locale: Locale,
  bilingual: boolean,
  selectionLabel?: string | null
): { primary: string; secondary: string | null } {
  const keyMap: Record<PaletteSection, keyof Dictionary> = {
    recent: "paletteSectionRecent",
    selection: "paletteSectionSelection",
    commands: "paletteSectionCommands",
    navigation: "paletteSectionNavigation",
    files: "paletteSectionFiles",
    appearance: "paletteSectionAppearance",
  };
  const key = keyMap[section];
  const otherLocale: Locale = locale === "en" ? "ja" : "en";
  const primary =
    section === "selection" && selectionLabel
      ? `${t[key]} — ${selectionLabel}`
      : t[key];
  const secondary = bilingual ? dictionaries[otherLocale][key] : null;
  return { primary, secondary };
}

export function CommandPalette({
  t,
  locale,
  bilingual,
  items,
  recentIds,
  selectionLabel,
  onExecute,
  onClose,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const { mode, cleanQuery } = useMemo(() => {
    const trimmed = query.trimStart();
    if (trimmed.startsWith(">")) {
      return { mode: "command" as const, cleanQuery: trimmed.slice(1).trim() };
    }
    if (trimmed.startsWith("@")) {
      return { mode: "place" as const, cleanQuery: trimmed.slice(1).trim() };
    }
    if (trimmed.startsWith("#")) {
      return { mode: "file" as const, cleanQuery: trimmed.slice(1).trim() };
    }
    return { mode: "all" as const, cleanQuery: trimmed.trim() };
  }, [query]);

  const grouped = useMemo(() => {
    const modeFiltered = items.filter((item) => {
      if (mode === "all") return true;
      const kind =
        item.filterKind ??
        (item.section === "files"
          ? "file"
          : item.section === "navigation"
          ? "place"
          : "command");
      return kind === mode;
    });

    // Empty query: show Recent + structured sections (with gentle caps on folders/files)
    if (!cleanQuery) {
      const bySection = new Map<PaletteSection, PaletteItem[]>();
      for (const sec of SECTION_ORDER) bySection.set(sec, []);

      if (mode === "all" && recentIds.length > 0) {
        const byId = new Map(modeFiltered.map((it) => [it.id, it]));
        const recents: PaletteItem[] = [];
        for (const id of recentIds) {
          const found = byId.get(id);
          if (found) recents.push({ ...found, section: "recent" });
        }
        if (recents.length > 0) bySection.set("recent", recents.slice(0, 4));
      }

      for (const item of modeFiltered) {
        const bucket = bySection.get(item.section);
        if (!bucket) continue;
        // Keep zero-query list tidy when there are many folders or files
        if (mode === "all" && item.section === "files" && bucket.length >= 8) continue;
        if (mode === "all" && item.section === "navigation" && bucket.length >= 14) continue;
        bucket.push(item);
      }

      return SECTION_ORDER.map((sec) => ({
        section: sec,
        items: bySection.get(sec) ?? [],
      })).filter((g) => g.items.length > 0);
    }

    // Active search: score, sort, and group (or flat-rank within sections)
    const scored = modeFiltered
      .map((item) => ({ item, score: scoreMatch(item, cleanQuery) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 40);

    const bySection = new Map<PaletteSection, PaletteItem[]>();
    for (const { item } of scored) {
      const list = bySection.get(item.section) ?? [];
      list.push(item);
      bySection.set(item.section, list);
    }

    // Order sections by their top match score
    const sectionRank = new Map<PaletteSection, number>();
    for (const { item, score } of scored) {
      const prev = sectionRank.get(item.section) ?? -1;
      if (score > prev) sectionRank.set(item.section, score);
    }

    return Array.from(bySection.entries())
      .sort((a, b) => (sectionRank.get(b[0]) ?? 0) - (sectionRank.get(a[0]) ?? 0))
      .map(([section, secItems]) => ({ section, items: secItems }));
  }, [items, mode, cleanQuery, recentIds]);

  const flatItems = useMemo(
    () => grouped.flatMap((g) => g.items),
    [grouped]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (activeIndex >= flatItems.length && flatItems.length > 0) {
      setActiveIndex(flatItems.length - 1);
    }
  }, [activeIndex, flatItems.length]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-palette-idx="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      }
    } else if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flatItems[activeIndex];
      if (target) {
        onExecute(target);
      }
    }
  };

  let runningIdx = 0;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center pt-[11vh] px-4 bg-black/26"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.paletteTitle}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[580px] border rounded-[3px] backdrop-blur-xl overflow-hidden flex flex-col shadow-2xl"
        style={{
          backgroundColor: "var(--bg-glass)",
          borderColor: "var(--rule-strong)",
          maxHeight: "70vh",
        }}
      >
        {/* Search Header */}
        <div
          className="px-4 py-3 border-b flex items-center gap-2.5 shrink-0"
          style={{ borderColor: "var(--rule)" }}
        >
          <Search
            className="w-4 h-4 stroke-[1.35] shrink-0"
            style={{ color: "var(--accent)" }}
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={t.palettePlaceholder}
            className="flex-1 bg-transparent text-[13.5px] font-light outline-none"
            style={{ color: "var(--ink-primary)" }}
          />
          {query && (
            <button
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="p-1 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              aria-label="Clear"
            >
              <X className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>
          )}
          <kbd
            className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border shrink-0"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-faint)",
            }}
          >
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          className="flex-1 overflow-y-auto py-1.5 min-h-[120px]"
        >
          {flatItems.length === 0 ? (
            <div
              className="px-5 py-10 text-center text-[12px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              {t.paletteEmpty}
            </div>
          ) : (
            grouped.map((group, groupIdx) => {
              const heading = getSectionHeading(
                group.section,
                t,
                locale,
                bilingual,
                selectionLabel
              );
              return (
                <div
                  key={group.section}
                  className={groupIdx > 0 ? "mt-1.5 pt-1.5 border-t" : ""}
                  style={groupIdx > 0 ? { borderColor: "var(--rule)" } : undefined}
                >
                  <div className="px-4 py-1 flex items-center justify-between gap-2 select-none">
                    <span
                      className="text-[9.5px] tracking-[0.18em] uppercase truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {heading.primary}
                    </span>
                    {heading.secondary && (
                      <span
                        className="text-[9.5px] font-light shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {heading.secondary}
                      </span>
                    )}
                  </div>

                  {group.items.map((item) => {
                    const idx = runningIdx++;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={`${group.section}:${item.id}`}
                        data-palette-idx={idx}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => onExecute(item)}
                        className="w-full px-4 py-1.5 flex items-center justify-between gap-3 text-left transition-colors duration-75 cursor-pointer relative"
                        style={{
                          backgroundColor: isActive ? "var(--bg-active)" : "transparent",
                        }}
                      >
                        {isActive && (
                          <span
                            className="absolute left-0 top-1 bottom-1 w-[2px]"
                            style={{ backgroundColor: "var(--accent)" }}
                          />
                        )}

                        <div className="min-w-0 flex items-center gap-2.5 flex-1">
                          {item.icon && (
                            <span
                              className="shrink-0"
                              style={{
                                color: item.accent
                                  ? "var(--accent)"
                                  : isActive
                                  ? "var(--ink-primary)"
                                  : "var(--ink-muted)",
                              }}
                            >
                              {item.icon}
                            </span>
                          )}
                          <span
                            className="text-[12.5px] font-light truncate"
                            style={{
                              color: item.accent
                                ? "var(--accent)"
                                : "var(--ink-primary)",
                            }}
                          >
                            {item.label}
                          </span>
                          {item.subLabel && (
                            <span
                              className="text-[11px] font-light truncate"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {item.subLabel}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.badge && (
                            <span
                              className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border"
                              style={{
                                borderColor: "var(--rule)",
                                color: "var(--ink-muted)",
                              }}
                            >
                              {item.badge}
                            </span>
                          )}
                          {item.shortcut && (
                            <kbd
                              className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border"
                              style={{
                                borderColor: "var(--rule-strong)",
                                backgroundColor: "var(--bg-elevated)",
                                color: "var(--ink-secondary)",
                              }}
                            >
                              {item.shortcut}
                            </kbd>
                          )}
                          {isActive && (
                            <CornerDownLeft
                              className="w-3 h-3 stroke-[1.35]"
                              style={{ color: "var(--ink-muted)" }}
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div
          className="px-4 py-2 border-t flex items-center justify-between gap-3 text-[10px] font-mono-tech select-none shrink-0"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-faint)",
          }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setQuery(mode === "command" ? cleanQuery : `> ${cleanQuery}`);
                inputRef.current?.focus();
              }}
              className="hover:underline cursor-pointer"
              style={{ color: mode === "command" ? "var(--accent)" : undefined }}
            >
              &gt; commands
            </button>
            <button
              type="button"
              onClick={() => {
                setQuery(mode === "place" ? cleanQuery : `@ ${cleanQuery}`);
                inputRef.current?.focus();
              }}
              className="hover:underline cursor-pointer"
              style={{ color: mode === "place" ? "var(--accent)" : undefined }}
            >
              @ folders
            </button>
            <button
              type="button"
              onClick={() => {
                setQuery(mode === "file" ? cleanQuery : `# ${cleanQuery}`);
                inputRef.current?.focus();
              }}
              className="hover:underline cursor-pointer"
              style={{ color: mode === "file" ? "var(--accent)" : undefined }}
            >
              # files
            </button>
          </div>
          <div className="flex items-center gap-2.5">
            <span>↑↓ navigate</span>
            <span>↵ run</span>
          </div>
        </div>
      </div>
    </div>
  );
}
