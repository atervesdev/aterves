import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Copy,
  Flame,
  FolderOpen,
  MoreHorizontal,
  Scissors,
} from "lucide-react";
import {
  getExplorerBadgesForWorkspace,
  getExplorerBannersForWorkspace,
  getExplorerDecorationsRevision,
  subscribeExplorerDecorations,
} from "../../core/explorerDecorations";
import type { Dictionary } from "../../core/i18n";
import type {
  DragState,
  FileClipboardState,
  WorkspaceItem,
} from "../../core/types";
import { searchWorkspaceFiles, type WorkspaceSearchHit } from "./api";
import { useExplorerDisplayPrefs } from "../../core/hooks/useExplorerDisplayPrefs";
import { useMarqueeSelect } from "../../core/hooks/useMarqueeSelect";
import { useVirtualGrid } from "../../core/hooks/useVirtualGrid";
import {
  compareExplorerItems,
  isIconGridView,
} from "../../core/components/ExplorerCommandStrip";
import {
  ZineAmbientWatermark,
  ZineEmptyArt,
} from "../../core/components/ZineArt";
import {
  BatchDockButton,
  buildPathSet,
  FileBrowserBatchDock,
  normalizePathKey,
  searchHitToWorkspaceItem,
} from "../../core/file-browser";
import { ExplorerToolbar } from "./ExplorerToolbar";
import { ExplorerListView } from "./ExplorerListView";
import { ExplorerGridView } from "./ExplorerGridView";

interface ExplorerPaneProps {
  t: Dictionary;
  bilingual: boolean;
  workspaceName: string;
  workspaceJpLabel?: string;
  currentFullPath: string;
  activeRelDir: string;
  items: WorkspaceItem[];
  selectedIds: string[];
  selectionAnchorId: string | null;
  fileClipboard: FileClipboardState | null;
  onSelectIds: (ids: string[], anchorId?: string | null) => void;
  onOpenItem: (item: WorkspaceItem) => void;
  onOpenFileLocation: (item: WorkspaceItem) => void;
  onCopyItems?: (items: WorkspaceItem[]) => void;
  onCutItems?: (items: WorkspaceItem[]) => void;
  onFlickItemsToAshtray?: (items: WorkspaceItem[]) => void;
  onNavigateUp: () => void;
  onContextMenu: (e: React.MouseEvent, item: WorkspaceItem | null) => void;
  onRefresh: () => void;
  onStartDrag: (
    item: WorkspaceItem,
    e: React.PointerEvent,
    draggedItems?: WorkspaceItem[]
  ) => void;
  dragState: DragState | null;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  unlinkedCount?: number;
  onOpenUnlinkedModal?: () => void;
  workspaceId: string;
}

export function ExplorerPane({
  t,
  bilingual,
  workspaceName,
  workspaceJpLabel,
  currentFullPath,
  activeRelDir,
  items,
  selectedIds,
  selectionAnchorId,
  fileClipboard,
  onSelectIds,
  onOpenItem,
  onOpenFileLocation,
  onCopyItems,
  onCutItems,
  onFlickItemsToAshtray,
  onNavigateUp,
  onContextMenu,
  onRefresh,
  onStartDrag,
  dragState,
  inspectorOpen,
  onToggleInspector,
  unlinkedCount = 0,
  onOpenUnlinkedModal,
  workspaceId,
}: ExplorerPaneProps) {
  const decorationRev = useSyncExternalStore(
    subscribeExplorerDecorations,
    getExplorerDecorationsRevision
  );
  const pluginBadges = useMemo(
    () => getExplorerBadgesForWorkspace(workspaceId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspaceId, decorationRev]
  );
  const pluginBanners = useMemo(
    () => getExplorerBannersForWorkspace(workspaceId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspaceId, decorationRev]
  );

  const [query, setQuery] = useState("");
  const [deepResults, setDeepResults] = useState<WorkspaceSearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setDeepResults(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchWorkspaceFiles({
        workspaceId,
        rootPath: activeRelDir,
        query: q,
        includeContent: true,
        limit: 60,
      })
        .then((hits) => {
          if (!cancelled) setDeepResults(hits);
        })
        .catch((err) => {
          console.error("Workspace search failed:", err);
          if (!cancelled) setDeepResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, workspaceId, activeRelDir]);

  const {
    categoryFilter,
    setCategoryFilter,
    sortBy,
    setSortBy,
    sortDir,
    toggleSortDir,
    toggleColumnSort,
    viewMode,
    setViewMode,
  } = useExplorerDisplayPrefs("explorer");
  const [copiedPath, setCopiedPath] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const draggedIdSet = useMemo(
    () => new Set(dragState?.items.map((it) => it.id) ?? []),
    [dragState]
  );
  const cutPathSet = useMemo(
    () => (fileClipboard?.mode === "cut" ? buildPathSet(fileClipboard.items) : new Set<string>()),
    [fileClipboard]
  );
  const isItemCut = (item: WorkspaceItem) =>
    cutPathSet.has(normalizePathKey(item.path));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = items.filter((item) => {
      if (categoryFilter === "tagged") {
        if (item.tags.length === 0) return false;
      } else if (categoryFilter !== "all") {
        if (item.category !== categoryFilter) return false;
      }

      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.ext.toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });

    return [...matched].sort((a, b) => compareExplorerItems(a, b, sortBy, sortDir));
  }, [items, query, categoryFilter, sortBy, sortDir]);

  const vGrid = useVirtualGrid({
    containerRef,
    itemCount: filtered.length,
    viewMode,
    topOffset: viewMode === "details" ? 28 : 0,
  });

  const visibleItems = useMemo(
    () => filtered.slice(vGrid.startIndex, vGrid.endIndex),
    [filtered, vGrid.startIndex, vGrid.endIndex]
  );

  const { marqueeRect, handleContainerPointerDown, handleContainerClick } =
    useMarqueeSelect<string>({
      containerRef,
      selectedKeys: selectedIds,
      anchorKey: selectionAnchorId,
      onSelectKeys: onSelectIds,
      itemAttr: "data-explorer-item-id",
      virtualHitTest: vGrid.virtualized
        ? (rect) =>
            vGrid
              .getHitIndicesForViewportRect(rect)
              .map((idx) => filtered[idx]?.id)
              .filter((id): id is string => Boolean(id))
        : undefined,
    });

  const handleItemClick = (e: React.MouseEvent, item: WorkspaceItem) => {
    e.stopPropagation();

    if (e.shiftKey) {
      const clickedIdx = filtered.findIndex((it) => it.id === item.id);
      const anchorIdx = selectionAnchorId
        ? filtered.findIndex((it) => it.id === selectionAnchorId)
        : 0;
      const start = Math.min(anchorIdx >= 0 ? anchorIdx : 0, clickedIdx);
      const end = Math.max(anchorIdx >= 0 ? anchorIdx : 0, clickedIdx);
      const rangeIds = filtered.slice(start, end + 1).map((it) => it.id);
      const nextAnchor = selectionAnchorId ?? filtered[start]?.id ?? item.id;
      if (e.ctrlKey || e.metaKey) {
        onSelectIds([...selectedIds, ...rangeIds], nextAnchor);
      } else {
        onSelectIds(rangeIds, nextAnchor);
      }
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      if (selectedSet.has(item.id)) {
        const next = selectedIds.filter((id) => id !== item.id);
        onSelectIds(next, next[next.length - 1] ?? null);
      } else {
        onSelectIds([...selectedIds, item.id], item.id);
      }
      return;
    }

    onSelectIds([item.id], item.id);
  };

  const handleItemPointerDown = (e: React.PointerEvent, item: WorkspaceItem) => {
    if (e.button !== 0) return;
    const draggedItems = selectedSet.has(item.id)
      ? items.filter((it) => selectedSet.has(it.id))
      : [item];
    onStartDrag(item, e, draggedItems);
  };

  const handleItemContextMenu = (e: React.MouseEvent, item: WorkspaceItem) => {
    e.stopPropagation();
    if (!selectedSet.has(item.id)) {
      onSelectIds([item.id], item.id);
    }
    onContextMenu(e, item);
  };

  const handleCopyCurrentPath = () => {
    void navigator.clipboard?.writeText(currentFullPath);
    setCopiedPath(true);
    window.setTimeout(() => setCopiedPath(false), 1400);
  };

  const isIconGrid = isIconGridView(viewMode);
  const singleSelected =
    selectedIds.length === 1
      ? items.find((it) => it.id === selectedIds[0]) ?? null
      : null;

  return (
    <section
      className="flex-1 flex flex-col min-w-0 relative"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <ExplorerToolbar
        t={t}
        bilingual={bilingual}
        workspaceName={workspaceName}
        workspaceJpLabel={workspaceJpLabel}
        currentFullPath={currentFullPath}
        activeRelDir={activeRelDir}
        selectedCount={selectedIds.length}
        query={query}
        onQueryChange={setQuery}
        copiedPath={copiedPath}
        onCopyPath={handleCopyCurrentPath}
        onNavigateUp={onNavigateUp}
        inspectorOpen={inspectorOpen}
        onToggleInspector={onToggleInspector}
        unlinkedCount={unlinkedCount}
        onOpenUnlinkedModal={onOpenUnlinkedModal}
        categoryFilter={categoryFilter}
        onCategoryFilterChange={setCategoryFilter}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        sortDir={sortDir}
        onToggleSortDir={toggleSortDir}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        filteredCount={filtered.length}
        totalCount={items.length}
        onRefresh={onRefresh}
        pluginBanners={pluginBanners}
      />

      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto select-none relative"
        onPointerDown={handleContainerPointerDown}
        onClick={handleContainerClick}
        onContextMenu={(e) => {
          e.preventDefault();
          onSelectIds([], null);
          onContextMenu(e, null);
        }}
      >
        {filtered.length > 0 && (
          <ZineAmbientWatermark
            kanji="探"
            spine={workspaceJpLabel ? `${workspaceJpLabel}・探索` : "アテルヴェス・探索"}
            bilingual={bilingual}
          />
        )}

        {query.trim() ? (
          <div className="p-4 space-y-1">
            {searching && (
              <div className="px-2 py-3 text-xs opacity-60">Searching folders…</div>
            )}
            {(deepResults ?? []).map((hit) => {
              const hitItem = searchHitToWorkspaceItem(hit);
              return (
                <div
                  key={hit.path}
                  className="flex items-center gap-2 rounded px-2 py-2 hover:bg-[var(--bg-hover)]"
                  onContextMenu={(e) => handleItemContextMenu(e, hitItem)}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => onOpenItem(hitItem)}
                  >
                    <span className="block truncate text-xs">{hit.name}</span>
                    <span className="block truncate text-[10px] opacity-60">
                      {hit.relPath}
                      {hit.snippet ? ` · ${hit.snippet}` : ""}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="shrink-0 text-[10px] opacity-70 hover:opacity-100"
                    onClick={() => onOpenFileLocation(hitItem)}
                  >
                    Open file location
                  </button>
                </div>
              );
            })}
            {!searching && deepResults?.length === 0 && (
              <div className="px-2 py-4 text-xs opacity-60">No matches found.</div>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-10 gap-4">
            <ZineEmptyArt variant="explorer" compact />
            {items.length > 0 && (categoryFilter !== "all" || query.trim() !== "") && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setQuery("");
                  setCategoryFilter("all");
                }}
                className="h-7 px-3 rounded-[2px] border text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                Reset filters
              </button>
            )}
          </div>
        ) : viewMode === "details" || viewMode === "list" ? (
          <ExplorerListView
            t={t}
            viewMode={viewMode}
            visibleItems={visibleItems}
            selectedSet={selectedSet}
            draggedIdSet={draggedIdSet}
            dragState={dragState}
            pluginBadges={pluginBadges}
            sortBy={sortBy}
            sortDir={sortDir}
            onToggleColumnSort={toggleColumnSort}
            isItemCut={isItemCut}
            topSpacerPx={vGrid.topSpacerPx}
            bottomSpacerPx={vGrid.bottomSpacerPx}
            onItemPointerDown={handleItemPointerDown}
            onItemClick={handleItemClick}
            onOpenItem={onOpenItem}
            onItemContextMenu={handleItemContextMenu}
          />
        ) : viewMode === "small" || isIconGrid ? (
          <ExplorerGridView
            viewMode={viewMode}
            visibleItems={visibleItems}
            selectedSet={selectedSet}
            draggedIdSet={draggedIdSet}
            dragState={dragState}
            isItemCut={isItemCut}
            gridTemplateColumns={vGrid.gridTemplateColumns}
            topSpacerPx={vGrid.topSpacerPx}
            bottomSpacerPx={vGrid.bottomSpacerPx}
            onItemPointerDown={handleItemPointerDown}
            onItemClick={handleItemClick}
            onOpenItem={onOpenItem}
            onItemContextMenu={handleItemContextMenu}
          />
        ) : null}
      </div>

      <FileBrowserBatchDock
        count={selectedIds.length}
        totalCount={filtered.length}
        onSelectAll={() => {
          const allIds = filtered.map((it) => it.id);
          onSelectIds(allIds, allIds[0] ?? null);
        }}
        onClear={() => onSelectIds([], null)}
      >
        {singleSelected && (
          <BatchDockButton
            variant="primary"
            onClick={() => onOpenItem(singleSelected)}
            icon={<FolderOpen className="w-3 h-3 stroke-[1.4]" />}
            label="Open"
          />
        )}

        {onCopyItems && (
          <BatchDockButton
            variant="default"
            onClick={() => {
              const selected = items.filter((it) => selectedIds.includes(it.id));
              if (selected.length > 0) onCopyItems(selected);
            }}
            icon={<Copy className="w-3 h-3 stroke-[1.35]" />}
            label="Copy"
          />
        )}

        {onCutItems && (
          <BatchDockButton
            variant="default"
            onClick={() => {
              const selected = items.filter((it) => selectedIds.includes(it.id));
              if (selected.length > 0) onCutItems(selected);
            }}
            icon={<Scissors className="w-3 h-3 stroke-[1.35]" />}
            label="Cut"
          />
        )}

        {onFlickItemsToAshtray && (
          <BatchDockButton
            variant="secondary"
            onClick={() => {
              const selected = items.filter((it) => selectedIds.includes(it.id));
              if (selected.length > 0) onFlickItemsToAshtray(selected);
            }}
            icon={<Flame className="w-3 h-3 stroke-[1.35]" />}
            label="Ashtray"
          />
        )}

        <BatchDockButton
          variant="default"
          onClick={(e) => {
            const target = items.find((it) => it.id === selectedIds[0]) ?? null;
            onContextMenu(e, target);
          }}
          icon={<MoreHorizontal className="w-3 h-3 stroke-[1.4]" />}
          label="More"
        />
      </FileBrowserBatchDock>

      {marqueeRect && (
        <div
          className="fixed pointer-events-none z-40 rounded-[2px]"
          style={{
            left: marqueeRect.left,
            top: marqueeRect.top,
            width: marqueeRect.width,
            height: marqueeRect.height,
            backgroundColor: "var(--accent-soft)",
            border: "1px solid var(--accent)",
          }}
        />
      )}
    </section>
  );
}
