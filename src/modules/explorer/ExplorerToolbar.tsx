import { AlertTriangle, Download } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { ExplorerViewMode, FileCategory } from "../../core/types";
import type {
  ExplorerSortDir,
  ExplorerSortValue as ExplorerSortBy,
} from "../../core/components/ExplorerCommandStrip";
import {
  EXPLORER_FILTER_OPTIONS,
  ExplorerCommandStrip,
} from "../../core/components/ExplorerCommandStrip";
import {
  ExplorerMasthead,
  ExplorerShellHeader,
} from "../../core/components/ExplorerShellHeader";

export interface ExplorerPluginBanner {
  pluginId: string;
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  tone?: string;
  actionLabel?: string;
  actionTitle?: string;
  onAction?: () => void;
}

export interface ExplorerToolbarProps {
  t: Dictionary;
  bilingual: boolean;
  workspaceName: string;
  workspaceJpLabel?: string;
  currentFullPath: string;
  activeRelDir: string;
  selectedCount: number;
  query: string;
  onQueryChange: (value: string) => void;
  copiedPath: boolean;
  onCopyPath: () => void;
  onNavigateUp: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  unlinkedCount: number;
  onOpenUnlinkedModal?: () => void;
  categoryFilter: "all" | "tagged" | FileCategory;
  onCategoryFilterChange: (value: "all" | "tagged" | FileCategory) => void;
  sortBy: ExplorerSortBy;
  onSortByChange: (value: ExplorerSortBy) => void;
  sortDir: ExplorerSortDir;
  onToggleSortDir: () => void;
  viewMode: ExplorerViewMode;
  onViewModeChange: (value: ExplorerViewMode) => void;
  filteredCount: number;
  totalCount: number;
  onRefresh: () => void;
  pluginBanners: ExplorerPluginBanner[];
}

export function ExplorerToolbar({
  t,
  bilingual,
  workspaceName,
  workspaceJpLabel,
  currentFullPath,
  activeRelDir,
  selectedCount,
  query,
  onQueryChange,
  copiedPath,
  onCopyPath,
  onNavigateUp,
  inspectorOpen,
  onToggleInspector,
  unlinkedCount,
  onOpenUnlinkedModal,
  categoryFilter,
  onCategoryFilterChange,
  sortBy,
  onSortByChange,
  sortDir,
  onToggleSortDir,
  viewMode,
  onViewModeChange,
  filteredCount,
  totalCount,
  onRefresh,
  pluginBanners,
}: ExplorerToolbarProps) {
  return (
    <>
      <ExplorerShellHeader
        canNavigateUp={activeRelDir !== ""}
        onNavigateUp={onNavigateUp}
        onCopyPath={onCopyPath}
        copiedPath={copiedPath}
        copyPathTitle={currentFullPath}
        copyPathLabel={t.copyPath}
        copiedLabel={t.copied}
        selectedCount={selectedCount}
        selectedCountLabel={t.selectedCount}
        query={query}
        onQueryChange={onQueryChange}
        searchPlaceholder={t.searchPlaceholder}
        inspectorOpen={inspectorOpen}
        onToggleInspector={onToggleInspector}
        inspectorTitle={t.inspectorTitle}
        rightExtra={
          unlinkedCount > 0 && onOpenUnlinkedModal ? (
            <button
              onClick={onOpenUnlinkedModal}
              className="h-[26px] px-2 flex items-center gap-1.5 rounded-[2px] border font-mono-tech text-[10.5px] tracking-[0.04em] transition-colors cursor-pointer shrink-0 hover:opacity-90"
              style={{
                backgroundColor: "rgba(217, 119, 6, 0.10)",
                borderColor: "rgba(217, 119, 6, 0.35)",
                color: "#d97706",
              }}
              title="Some saved file records (tags/notes) lost their files on disk. Click to review and relink."
            >
              <AlertTriangle className="w-3 h-3 stroke-[1.6] shrink-0" />
              <span>{unlinkedCount} unlinked</span>
            </button>
          ) : null
        }
      />

      <ExplorerCommandStrip
        filterValue={categoryFilter}
        onFilterChange={onCategoryFilterChange}
        filterOptions={EXPLORER_FILTER_OPTIONS}
        sortBy={sortBy}
        onSortByChange={onSortByChange}
        sortDir={sortDir}
        onToggleSortDir={onToggleSortDir}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        filteredCount={filteredCount}
        totalCount={totalCount}
        isFiltered={categoryFilter !== "all" || query.trim() !== ""}
        onRefresh={onRefresh}
      />

      <ExplorerMasthead
        title={
          activeRelDir
            ? activeRelDir.split(/[\\/]/).filter(Boolean).pop() ?? workspaceName.replace(/_/g, " ")
            : workspaceName.replace(/_/g, " ")
        }
        bilingual={bilingual}
        kanji="探"
        kanjiLabel={activeRelDir ? `/${activeRelDir}` : workspaceJpLabel || "アテルヴェス"}
        subtitle={
          activeRelDir
            ? `${workspaceName.toUpperCase()} // ${activeRelDir}`
            : "WORKSPACE ROOT"
        }
        itemCount={filteredCount}
        itemsCountLabel={t.itemsCount}
      />

      {pluginBanners.map((banner) => {
        const isWarn = banner.tone === "warning";
        const accentColor = isWarn ? "#d97706" : "var(--accent)";
        return (
          <div
            key={`${banner.pluginId}:${banner.id}`}
            className="mx-4 mt-2 px-3 py-1.5 rounded-[3px] border flex items-center justify-between gap-3 shrink-0"
            style={{
              backgroundColor: isWarn
                ? "rgba(217, 119, 6, 0.08)"
                : "var(--accent-soft)",
              borderColor: isWarn
                ? "rgba(217, 119, 6, 0.32)"
                : "var(--rule-strong)",
            }}
          >
            <div className="flex items-center gap-2 min-w-0 font-mono-tech text-[10.5px]">
              <AlertTriangle
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: accentColor }}
              />
              <span className="truncate" style={{ color: "var(--ink-primary)" }}>
                {banner.title}
              </span>
              {banner.badge && (
                <span
                  className="text-[9.5px] uppercase px-1.5 py-[1px] rounded-[2px] border shrink-0"
                  style={{
                    borderColor: isWarn ? "rgba(217, 119, 6, 0.3)" : "var(--rule-strong)",
                    color: accentColor,
                  }}
                >
                  {banner.badge}
                </span>
              )}
              {banner.subtitle && (
                <span
                  className="text-[9.5px] truncate hidden sm:inline"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {banner.subtitle}
                </span>
              )}
            </div>
            {banner.actionLabel && banner.onAction && (
              <button
                type="button"
                onClick={banner.onAction}
                className="h-6 px-2.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[10px] shrink-0 cursor-pointer hover:opacity-90"
                style={{
                  borderColor: accentColor,
                  backgroundColor: accentColor,
                  color: "#fff",
                }}
                title={banner.actionTitle || banner.actionLabel}
              >
                <Download className="w-3 h-3 stroke-[1.8]" />
                <span>{banner.actionLabel}</span>
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
