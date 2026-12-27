import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Search, X } from "lucide-react";
import type { RequestedSubTab } from "../SettingsView";
import { getPluginShortcutDocs, subscribeModules } from "../../registry";
import { SettingsSubTabs } from "./SettingsPrimitives";
import { AboutSystemSection } from "./shortcuts/AboutSystemSection";
import { ShortcutCard } from "./shortcuts/ShortcutCard";
import {
  balanceShortcutColumns,
  filterShortcutCategories,
  mergePluginShortcuts,
  resolveShortcutsSubTab,
  SHORTCUT_CATEGORIES,
  type ShortcutCategory,
  type ShortcutsSubTab,
} from "./shortcuts/shortcutsData";

interface ShortcutsPageProps {
  requestedSubTab?: RequestedSubTab;
}

export function ShortcutsPage({ requestedSubTab }: ShortcutsPageProps) {
  const [subTab, setSubTab] = useState<ShortcutsSubTab>("all");
  const [query, setQuery] = useState("");
  const pluginShortcutCount = useSyncExternalStore(
    subscribeModules,
    () => getPluginShortcutDocs().length
  );

  const effectiveCategories = useMemo<ShortcutCategory[]>(
    () => mergePluginShortcuts(SHORTCUT_CATEGORIES, getPluginShortcutDocs()),
    [pluginShortcutCount]
  );

  const effectiveCategoryById = useMemo(
    () => new Map(effectiveCategories.map((c) => [c.id, c])),
    [effectiveCategories]
  );

  const effectiveTotalShortcuts = useMemo(
    () => effectiveCategories.reduce((sum, cat) => sum + cat.items.length, 0),
    [effectiveCategories]
  );

  useEffect(() => {
    const resolved = resolveShortcutsSubTab(requestedSubTab?.tab);
    if (resolved) setSubTab(resolved);
  }, [requestedSubTab]);

  const trimmedQuery = query.trim().toLowerCase();

  const searchMatches = useMemo(
    () => filterShortcutCategories(effectiveCategories, trimmedQuery),
    [trimmedQuery, effectiveCategories]
  );

  const totalMatches = searchMatches.reduce(
    (sum, cat) => sum + cat.items.length,
    0
  );

  const renderBalancedColumns = (categories: ShortcutCategory[]) => {
    if (categories.length === 1) {
      return <ShortcutCard category={categories[0]} />;
    }

    const { left, right } = balanceShortcutColumns(categories, !trimmedQuery);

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
          { id: "all", label: "All", count: effectiveTotalShortcuts },
          ...effectiveCategories.map((cat) => ({
            id: cat.id,
            label: cat.shortLabel,
            count: cat.items.length,
          })),
          { id: "about", label: "About" },
        ]}
      />

      {subTab === "about" ? (
        <AboutSystemSection />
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
                ? `${totalMatches} match${
                    totalMatches === 1 ? "" : "es"
                  } across all categories`
                : subTab === "all"
                ? `${effectiveTotalShortcuts} shortcuts`
                : `${
                    effectiveCategoryById.get(subTab)?.items.length ?? 0
                  } shortcuts`}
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
            renderBalancedColumns(effectiveCategories)
          ) : (
            <ShortcutCard category={effectiveCategoryById.get(subTab)!} />
          )}
        </div>
      )}
    </div>
  );
}
