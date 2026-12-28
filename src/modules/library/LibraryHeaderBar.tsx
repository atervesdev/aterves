import { FileText, Film, Image as ImageIcon, Music } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { ExplorerViewMode, FileCategory, LibraryBucket } from "../../core/types";
import type {
  ExplorerSortDir,
  ExplorerSortValue as ExplorerSortBy,
} from "../../core/components/ExplorerCommandStrip";
import {
  BASE_FILTER_OPTIONS,
  ExplorerCommandStrip,
} from "../../core/components/ExplorerCommandStrip";
import {
  ExplorerMasthead,
  ExplorerShellHeader,
} from "../../core/components/ExplorerShellHeader";
import { InlineNewFolderRow } from "../../core/file-browser";
import type { LibraryBucketMeta } from "./helpers";

function BucketIcon({ bucket }: { bucket: LibraryBucket }) {
  const cls = "w-4 h-4 stroke-[1.4] shrink-0";
  const style = { color: "var(--accent)" };
  switch (bucket) {
    case "pictures":
      return <ImageIcon className={cls} style={style} />;
    case "audio":
      return <Music className={cls} style={style} />;
    case "videos":
      return <Film className={cls} style={style} />;
    default:
      return <FileText className={cls} style={style} />;
  }
}

export interface LibraryHeaderBarProps {
  t: Dictionary;
  bilingual: boolean;
  bucket: LibraryBucket;
  meta: LibraryBucketMeta;
  relDir: string;
  currentDir: string;
  targetLabel: string;
  selectedCount: number;
  query: string;
  onQueryChange: (value: string) => void;
  copiedPath: boolean;
  onCopyPath: () => void;
  onNavigateUp: () => void;
  onNavigateToRelDir: (relDir: string) => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  statusNotice: string | null;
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
  isFiltered: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  creatingFolder: boolean;
  newFolderName: string;
  onNewFolderNameChange: (value: string) => void;
  onCreateFolderSubmit: () => void;
  onCreateFolderCancel: () => void;
}

export function LibraryHeaderBar({
  t,
  bilingual,
  bucket,
  meta,
  relDir,
  currentDir,
  targetLabel,
  selectedCount,
  query,
  onQueryChange,
  copiedPath,
  onCopyPath,
  onNavigateUp,
  onNavigateToRelDir,
  inspectorOpen,
  onToggleInspector,
  statusNotice,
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
  isFiltered,
  refreshing,
  onRefresh,
  creatingFolder,
  newFolderName,
  onNewFolderNameChange,
  onCreateFolderSubmit,
  onCreateFolderCancel,
}: LibraryHeaderBarProps) {
  const breadcrumbs = relDir ? relDir.split("/").filter(Boolean) : [];

  return (
    <>
      <ExplorerShellHeader
        canNavigateUp={Boolean(relDir)}
        onNavigateUp={onNavigateUp}
        onCopyPath={onCopyPath}
        copiedPath={copiedPath}
        copyPathTitle={currentDir || `Library/${meta.title}`}
        copyPathLabel={t.copyPath}
        copiedLabel={t.copied}
        selectedCount={selectedCount}
        selectedCountLabel={t.selectedCount}
        query={query}
        onQueryChange={onQueryChange}
        searchPlaceholder={`Search ${meta.title.toLowerCase()}...`}
        inspectorOpen={inspectorOpen}
        onToggleInspector={onToggleInspector}
        inspectorTitle={t.inspectorTitle}
        rightExtra={
          statusNotice ? (
            <span
              className="font-mono-tech text-[10px] px-2 py-1 rounded-[2px] shrink-0"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {statusNotice}
            </span>
          ) : null
        }
      />

      <ExplorerCommandStrip
        filterValue={categoryFilter}
        onFilterChange={onCategoryFilterChange}
        filterOptions={BASE_FILTER_OPTIONS}
        sortBy={sortBy}
        onSortByChange={onSortByChange}
        sortDir={sortDir}
        onToggleSortDir={onToggleSortDir}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        filteredCount={filteredCount}
        totalCount={totalCount}
        isFiltered={isFiltered}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />

      <ExplorerMasthead
        title={meta.title}
        titleIcon={<BucketIcon bucket={bucket} />}
        bilingual={bilingual}
        kanji="庫"
        kanjiLabel={meta.jpLabel}
        subtitle={
          <>
            <button
              type="button"
              onClick={() => onNavigateToRelDir("")}
              className="hover:underline cursor-pointer"
            >
              Library/{meta.title}
            </button>
            {breadcrumbs.map((seg, idx) => {
              const target = breadcrumbs.slice(0, idx + 1).join("/");
              return (
                <span key={target} className="flex items-center gap-1.5">
                  <span>/</span>
                  <button
                    type="button"
                    onClick={() => onNavigateToRelDir(target)}
                    className="hover:underline cursor-pointer"
                  >
                    {seg}
                  </button>
                </span>
              );
            })}
            <span className="mx-1">·</span>
            <span className="truncate">target: {targetLabel}</span>
          </>
        }
        itemCount={filteredCount}
        itemsCountLabel={t.itemsCount}
      />

      {creatingFolder && (
        <InlineNewFolderRow
          value={newFolderName}
          onChange={onNewFolderNameChange}
          onSubmit={onCreateFolderSubmit}
          onCancel={onCreateFolderCancel}
          className="px-6 py-2"
        />
      )}
    </>
  );
}
