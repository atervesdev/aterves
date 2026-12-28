import {
  ArrowDownWideNarrow,
  ArrowUpDown,
  ArrowUpNarrowWide,
  Filter,
  Flame,
  Grid2x2,
  Grid3x3,
  LayoutGrid,
  List,
  Search,
  Square,
  TableProperties,
  X,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import type { ExplorerViewMode } from "../../core/types";
import { Dropdown, type DropdownOption } from "../../core/ui";
import { ZineKanjiStamp } from "../../core/components/ZineArt";
import {
  SORT_OPTIONS,
  SOURCE_OPTIONS,
  TYPE_OPTIONS,
  type AshtraySort,
  type SourceFilter,
  type TypeFilter,
} from "./ashtrayHelpers";

const VIEW_OPTIONS: DropdownOption<ExplorerViewMode>[] = [
  { value: "extra-large", label: "Extra Large", icon: <Square className="w-3 h-3 stroke-[1.35]" /> },
  { value: "large", label: "Large", icon: <Grid2x2 className="w-3 h-3 stroke-[1.35]" /> },
  { value: "medium", label: "Medium Icons", icon: <LayoutGrid className="w-3 h-3 stroke-[1.35]" /> },
  { value: "small", label: "Small Icons", icon: <Grid3x3 className="w-3 h-3 stroke-[1.35]" /> },
  { value: "list", label: "List", icon: <List className="w-3 h-3 stroke-[1.35]" /> },
  { value: "details", label: "Details", icon: <TableProperties className="w-3 h-3 stroke-[1.35]" /> },
];

export interface AshtrayToolbarProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  totalCount: number;
  filteredCount: number;
  query: string;
  onQueryChange: (value: string) => void;
  sourceFilter: SourceFilter;
  onSourceFilterChange: (value: SourceFilter) => void;
  categoryFilter: TypeFilter;
  onCategoryFilterChange: (value: TypeFilter) => void;
  sortBy: AshtraySort;
  onSortByChange: (value: AshtraySort) => void;
  sortDir: "asc" | "desc";
  onToggleSortDir: () => void;
  viewMode: ExplorerViewMode;
  onViewModeChange: (value: ExplorerViewMode) => void;
  hasActiveFilter: boolean;
  confirmClear: boolean;
  onConfirmClearChange: (value: boolean) => void;
  burningAll: boolean;
  onTriggerBurnAll: () => void;
}

export function AshtrayToolbar({
  t,
  locale,
  bilingual,
  totalCount,
  filteredCount,
  query,
  onQueryChange,
  sourceFilter,
  onSourceFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  sortBy,
  onSortByChange,
  sortDir,
  onToggleSortDir,
  viewMode,
  onViewModeChange,
  hasActiveFilter,
  confirmClear,
  onConfirmClearChange,
  burningAll,
  onTriggerBurnAll,
}: AshtrayToolbarProps) {
  const subLabel = getSubLabel("ashtrayTitle", locale, bilingual);

  return (
    <>
      {/* Top Bar (46px matching ExplorerPane) */}
      <div
        className="h-[46px] shrink-0 border-b px-4 grid grid-cols-[1fr_minmax(180px,380px)_1fr] items-center gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="aterves-title text-[12px] shrink-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.ashtrayTitle}
          </span>
          {bilingual && (
            <ZineKanjiStamp
              kanji="灰"
              label={subLabel}
              className="hidden md:inline-flex"
            />
          )}
          {totalCount > 0 && (
            <span
              className="font-mono-tech text-[10px] shrink-0"
              style={{ color: "var(--ink-muted)" }}
            >
              · {totalCount}
            </span>
          )}
        </div>

        {/* Center Search */}
        {totalCount > 0 ? (
          <div
            className="flex items-center gap-2 px-3 h-[30px] w-full rounded-[2px]"
            style={{ backgroundColor: "var(--bg-surface)" }}
          >
            <Search
              className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
              style={{ color: "var(--ink-muted)" }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full bg-transparent outline-none text-[12px] font-light placeholder:text-[var(--ink-faint)]"
              style={{ color: "var(--ink-primary)" }}
            />
            {query && (
              <button
                onClick={() => onQueryChange("")}
                className="w-4 h-4 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: "var(--ink-faint)" }}
              >
                <X className="w-3 h-3 stroke-[1.4]" />
              </button>
            )}
          </div>
        ) : (
          <div />
        )}

        {/* Right: Clear Ashtray */}
        <div className="flex items-center justify-end gap-2">
          {totalCount > 0 &&
            (confirmClear ? (
              <>
                <button
                  onClick={() => onConfirmClearChange(false)}
                  className="h-7 px-2.5 rounded-[2px] text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {t.newFileCancel}
                </button>
                <button
                  disabled={burningAll}
                  onClick={onTriggerBurnAll}
                  className="h-7 px-3 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <Flame className="w-3 h-3 stroke-[1.5]" />
                  <span>{t.ashtrayConfirmBurn}</span>
                </button>
              </>
            ) : (
              <button
                disabled={burningAll}
                onClick={() => onConfirmClearChange(true)}
                className="h-7 px-3 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-50"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                <Flame
                  className="w-3 h-3 stroke-[1.35]"
                  style={{ color: "var(--accent)" }}
                />
                <span>{t.ashtrayClear}</span>
              </button>
            ))}
        </div>
      </div>

      {/* File Explorer Command Strip: Source + Type Dropdowns | Sort Dropdown + Dir | View Dropdown */}
      {totalCount > 0 && (
        <div
          className="h-[38px] shrink-0 border-b px-4 flex items-center justify-between gap-3"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-1.5">
            <Dropdown
              value={sourceFilter}
              options={SOURCE_OPTIONS}
              onChange={onSourceFilterChange}
              icon={<Filter className="w-3 h-3 stroke-[1.35]" />}
              prefix="SOURCE"
              activeHighlight={sourceFilter !== "all"}
              ariaLabel="Filter by source"
            />
            <Dropdown
              value={categoryFilter}
              options={TYPE_OPTIONS}
              onChange={onCategoryFilterChange}
              prefix="TYPE"
              activeHighlight={categoryFilter !== "all"}
              ariaLabel="Filter by type"
            />
            {hasActiveFilter && (
              <span
                className="font-mono-tech text-[10px] ml-1"
                style={{ color: "var(--ink-faint)" }}
              >
                {filteredCount} / {totalCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Dropdown
              value={sortBy}
              options={SORT_OPTIONS}
              onChange={onSortByChange}
              icon={<ArrowUpDown className="w-3 h-3 stroke-[1.35]" />}
              prefix="SORT"
              align="right"
              ariaLabel="Sort ashtray items"
            />
            <button
              onClick={onToggleSortDir}
              className="w-[26px] h-[26px] rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
              title={sortDir === "asc" ? "Ascending" : "Descending"}
            >
              {sortDir === "asc" ? (
                <ArrowUpNarrowWide className="w-3 h-3 stroke-[1.35]" />
              ) : (
                <ArrowDownWideNarrow className="w-3 h-3 stroke-[1.35]" />
              )}
            </button>

            <div
              className="h-4 w-[1px] mx-1"
              style={{ backgroundColor: "var(--rule)" }}
            />

            <Dropdown
              value={viewMode}
              options={VIEW_OPTIONS}
              onChange={onViewModeChange}
              prefix="VIEW"
              align="right"
              ariaLabel="View mode"
            />
          </div>
        </div>
      )}
    </>
  );
}
