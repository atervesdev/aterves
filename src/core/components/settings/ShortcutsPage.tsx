import { Fragment, useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import type { RequestedSubTab } from "../SettingsView";
import { SettingRow, SettingSection, SettingsSubTabs } from "./SettingsPrimitives";

type ShortcutsSubTab = "all" | "navigation" | "search" | "files" | "studio" | "about";

interface ShortcutsPageProps {
  requestedSubTab?: RequestedSubTab;
}

interface ShortcutItem {
  keys: string;
  action: string;
}

interface ShortcutCategory {
  id: Exclude<ShortcutsSubTab, "all" | "about">;
  title: string;
  shortLabel: string;
  items: ShortcutItem[];
}

const SHORTCUT_CATEGORIES: ShortcutCategory[] = [
  {
    id: "navigation",
    title: "Navigation & Tabs",
    shortLabel: "Navigation",
    items: [
      { keys: "Ctrl + T", action: "New Explorer tab" },
      { keys: "Ctrl + W", action: "Close active tab" },
      { keys: "Ctrl + Tab", action: "Next tab (Shift for previous)" },
      { keys: "Ctrl + 1–9", action: "Jump directly to tab" },
      { keys: "Enter", action: "Open folder or inline editor" },
      { keys: "Backspace", action: "Navigate to parent folder" },
      { keys: "Esc", action: "Close modal, exit editor, or return" },
    ],
  },
  {
    id: "search",
    title: "Search, Clipboard & AI",
    shortLabel: "Search & AI",
    items: [
      { keys: "Ctrl + K", action: "Command Palette" },
      { keys: "Ctrl + Shift + F", action: "Unified Global Search" },
      { keys: "Ctrl + Shift + A", action: "Open AI Chat tab" },
      { keys: "Ctrl + V", action: "Smart Clipboard paste" },
      { keys: "Ctrl + Shift + V", action: "Clipboard History modal" },
    ],
  },
  {
    id: "files",
    title: "Files & Selection",
    shortLabel: "Files",
    items: [
      { keys: "Ctrl + N", action: "New file" },
      { keys: "Ctrl + Shift + N", action: "New folder" },
      { keys: "Ctrl + A", action: "Select all items" },
      { keys: "Ctrl + C / X", action: "Copy or cut items" },
      { keys: "Ctrl + Shift + C", action: "Copy item or folder path" },
      { keys: "Ctrl + Shift + R", action: "Batch Rename items" },
      { keys: "F2", action: "Rename (Batch for 2+)" },
      { keys: "Delete", action: "Move item to Ashtray" },
      { keys: "Ctrl + Drag", action: "Copy instead of move" },
      { keys: "Alt + R", action: "Reveal in Explorer" },
      { keys: "Alt + T", action: "Open in Terminal" },
    ],
  },
  {
    id: "studio",
    title: "Studio & Utilities",
    shortLabel: "Studio",
    items: [
      { keys: "Alt + U", action: "Dev Utility Belt" },
      { keys: "Alt + N", action: "Quick Note modal" },
      { keys: "Alt + Shift + N", action: "Notifications & Error Log" },
      { keys: "Alt + C", action: "Floating Quick Calculator" },
      { keys: "Alt + Shift + C", action: "Calculator & Scratchpad" },
      { keys: "Alt + P", action: "Floating Focus Timer" },
      { keys: "Alt + Shift + P", action: "Focus Studio & Log" },
      { keys: "Alt + E", action: "Expense Ledger" },
      { keys: "Ctrl + Shift + L", action: "Lock E2EE Vault" },
    ],
  },
];

const CATEGORY_BY_ID = new Map(SHORTCUT_CATEGORIES.map((c) => [c.id, c]));
const TOTAL_SHORTCUTS = SHORTCUT_CATEGORIES.reduce(
  (sum, cat) => sum + cat.items.length,
  0
);

function KeyCombo({ combo }: { combo: string }) {
  // Split chords like "Ctrl + Shift + F" or "Ctrl + C / X" into crisp individual keycaps.
  const tokens = combo.split(/\s+/).filter(Boolean);
  return (
    <span className="inline-flex items-center gap-[3px] shrink-0 whitespace-nowrap">
      {tokens.map((token, idx) => {
        if (token === "+" || token === "/") {
          return (
            <span
              key={idx}
              className="font-mono-tech text-[9.5px] px-[1px] select-none"
              style={{ color: "var(--ink-faint)" }}
            >
              {token}
            </span>
          );
        }
        return (
          <kbd
            key={idx}
            className="font-mono-tech text-[10px] leading-none min-w-[20px] px-1.5 py-[3px] border text-center"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-primary)",
              boxShadow: "0 1px 0 var(--rule-strong)",
            }}
          >
            {token}
          </kbd>
        );
      })}
    </span>
  );
}

function ShortcutCard({
  category,
  compact = false,
}: {
  category: ShortcutCategory;
  compact?: boolean;
}) {
  return (
    <SettingSection title={category.title}>
      {category.items.map((row) => (
        <div
          key={row.keys}
          className={
            compact
              ? "px-3.5 py-[5px] flex items-center justify-between gap-2.5"
              : "px-4 py-2.5 flex items-center justify-between gap-4"
          }
        >
          <span
            className={
              compact
                ? "text-[11.5px] font-light leading-snug truncate"
                : "text-[12.5px] font-light leading-snug"
            }
            style={{ color: "var(--ink-secondary)" }}
          >
            {row.action}
          </span>
          <KeyCombo combo={row.keys} />
        </div>
      ))}
    </SettingSection>
  );
}

export function ShortcutsPage({ requestedSubTab }: ShortcutsPageProps) {
  const [subTab, setSubTab] = useState<ShortcutsSubTab>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const next = requestedSubTab?.tab;
    if (
      next === "all" ||
      next === "navigation" ||
      next === "search" ||
      next === "files" ||
      next === "studio" ||
      next === "about"
    ) {
      setSubTab(next);
    }
  }, [requestedSubTab]);

  const trimmedQuery = query.trim().toLowerCase();

  const searchMatches = useMemo(() => {
    if (!trimmedQuery) return [];
    return SHORTCUT_CATEGORIES.map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (item) =>
          item.keys.toLowerCase().includes(trimmedQuery) ||
          item.action.toLowerCase().includes(trimmedQuery) ||
          cat.title.toLowerCase().includes(trimmedQuery)
      ),
    })).filter((cat) => cat.items.length > 0);
  }, [trimmedQuery]);

  const totalMatches = searchMatches.reduce(
    (sum, cat) => sum + cat.items.length,
    0
  );

  const renderBalancedColumns = (categories: ShortcutCategory[]) => {
    if (categories.length === 1) {
      return <ShortcutCard category={categories[0]} />;
    }

    // For the unfiltered All view, pair (Files 11 + Search 5 = 16) vs (Studio 9 + Navigation 7 = 16)
    // so both columns terminate at the exact same baseline.
    let left: ShortcutCategory[] = [];
    let right: ShortcutCategory[] = [];

    if (!trimmedQuery && categories.length === 4) {
      left = [CATEGORY_BY_ID.get("files")!, CATEGORY_BY_ID.get("search")!];
      right = [CATEGORY_BY_ID.get("studio")!, CATEGORY_BY_ID.get("navigation")!];
    } else {
      let leftCount = 0;
      let rightCount = 0;
      for (const cat of [...categories].sort(
        (a, b) => b.items.length - a.items.length
      )) {
        if (leftCount <= rightCount) {
          left.push(cat);
          leftCount += cat.items.length;
        } else {
          right.push(cat);
          rightCount += cat.items.length;
        }
      }
    }

    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
        <div className="space-y-3.5">
          {left.map((cat) => (
            <ShortcutCard key={cat.id} category={cat} compact />
          ))}
        </div>
        <div className="space-y-3.5">
          {right.map((cat) => (
            <ShortcutCard key={cat.id} category={cat} compact />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div>
      <SettingsSubTabs<ShortcutsSubTab>
        activeTab={subTab}
        className="mb-3.5"
        onChange={(tab) => {
          setSubTab(tab);
          if (tab === "about") setQuery("");
        }}
        tabs={[
          { id: "all", label: "All", count: TOTAL_SHORTCUTS },
          ...SHORTCUT_CATEGORIES.map((cat) => ({
            id: cat.id,
            label: cat.shortLabel,
            count: cat.items.length,
          })),
          { id: "about", label: "About" },
        ]}
      />

      {subTab === "about" ? (
        <div className="space-y-5">
          <SettingSection padded>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-baseline gap-2.5">
                  <span
                    className="aterves-title text-[16px]"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    Aterves
                  </span>
                  <span
                    className="font-mono-tech text-[11px]"
                    style={{ color: "var(--accent)" }}
                  >
                    v0.1.0
                  </span>
                </div>
                <p
                  className="text-[12px] font-light max-w-[540px] leading-relaxed"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Small Core, Tiny Modules — a calm, local-first desktop workspace
                  combining file organization, media tools, notes, and studio
                  utilities without polluting watched folders.
                </p>
              </div>
              <span
                className="font-mono-tech text-[10px] px-2.5 py-1 border"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-canvas)",
                  color: "var(--ink-secondary)",
                }}
              >
                Apache-2.0
              </span>
            </div>
          </SettingSection>

          <SettingSection title="System Details">
            {(
              [
                {
                  label: "Architecture",
                  description: "Thin core shell with toggleable & external plugins",
                  value: "Modular Core",
                },
                {
                  label: "Runtime",
                  description: "Desktop shell and frontend interface stack",
                  value: "Tauri v2 · React 19 · Vite",
                },
                {
                  label: "Local Storage",
                  description:
                    "Metadata, tags, notes, and preferences live inside .aterves\\",
                  value: "SQLite Ledger",
                },
                {
                  label: "Watched Directories",
                  description:
                    "Aterves never writes hidden sidecar files into your folders",
                  value: "Zero Pollution",
                },
              ] as const
            ).map((item) => (
              <Fragment key={item.label}>
                <SettingRow
                  label={item.label}
                  description={item.description}
                  control={
                    <span
                      className="font-mono-tech text-[11px]"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {item.value}
                    </span>
                  }
                />
              </Fragment>
            ))}
          </SettingSection>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Compact Search Toolbar */}
          <div className="flex items-center justify-between gap-3">
            <div className="relative flex-1 max-w-[340px]">
              <Search
                className="w-3.5 h-3.5 stroke-[1.35] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--ink-faint)" }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && query) {
                    e.stopPropagation();
                    setQuery("");
                  }
                }}
                placeholder="Search all shortcuts (e.g. vault, rename, tab)…"
                className="w-full h-8 pl-8 pr-7 border text-[12px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-primary)",
                }}
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear shortcut filter"
                  onClick={() => setQuery("")}
                  className="w-5 h-5 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-faint)" }}
                >
                  <X className="w-3 h-3 stroke-[1.5]" />
                </button>
              )}
            </div>

            <span
              className="font-mono-tech text-[10px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {trimmedQuery
                ? `${totalMatches} match${totalMatches === 1 ? "" : "es"} across all categories`
                : subTab === "all"
                ? `${TOTAL_SHORTCUTS} shortcuts`
                : `${CATEGORY_BY_ID.get(subTab)?.items.length ?? 0} shortcuts`}
            </span>
          </div>

          {trimmedQuery ? (
            searchMatches.length === 0 ? (
              <div
                className="py-10 text-center text-[12px] font-light border"
                style={{
                  borderRadius: "var(--ui-card-radius, 2px)",
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-muted)",
                }}
              >
                No shortcuts match &ldquo;{query}&rdquo;.
              </div>
            ) : (
              renderBalancedColumns(searchMatches)
            )
          ) : subTab === "all" ? (
            renderBalancedColumns(SHORTCUT_CATEGORIES)
          ) : (
            <ShortcutCard category={CATEGORY_BY_ID.get(subTab)!} />
          )}
        </div>
      )}
    </div>
  );
}
