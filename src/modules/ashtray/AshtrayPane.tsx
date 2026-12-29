import { useEffect, useMemo, useRef, useState } from "react";
import type { Dictionary, Locale } from "../../core/i18n";
import type {
  AshtrayItem,
  WorkspaceEntry,
  WorkspaceItem,
} from "../../core/types";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { useMarqueeSelect } from "../../core/hooks/useMarqueeSelect";
import { useAshtrayDisplayPrefs } from "../../core/hooks/useExplorerDisplayPrefs";
import { ZineEmptyArt } from "../../core/components/ZineArt";
import { useFileBrowserShortcuts } from "../../core/file-browser";
import {
  getAshtrayGridConfig,
  getAshtrayWorkspaceLabel,
} from "./ashtrayHelpers";
import { AshtrayToolbar } from "./AshtrayToolbar";
import { AshtrayItemCard } from "./AshtrayItemCard";
import {
  AshtrayIncinerateOverlay,
  AshtrayRestoreDialog,
} from "./AshtrayRestoreDialog";

interface AshtrayPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  items: AshtrayItem[];
  workspaces?: WorkspaceEntry[];
  onRetrieve: (id: string) => void;
  onRetrieveToMoodboard: (id: string) => void;
  onRetrieveToWorkspace: (id: string) => void;
  onBurn: (id: string) => void;
  onClearAll: () => Promise<void> | void;
  onOpenItem?: (item: WorkspaceItem) => void;
  isActive?: boolean;
}

export function AshtrayPane({
  t,
  locale,
  bilingual,
  items,
  workspaces = [],
  onRetrieve,
  onRetrieveToMoodboard,
  onRetrieveToWorkspace,
  onBurn,
  onClearAll,
  onOpenItem,
  isActive = true,
}: AshtrayPaneProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmBurnId, setConfirmBurnId] = useState<string | null>(null);
  const [confirmBatchBurn, setConfirmBatchBurn] = useState(false);
  const [burningAll, setBurningAll] = useState(false);
  const [optimisticallyCleared, setOptimisticallyCleared] = useState(false);
  const burnTimersRef = useRef<number[]>([]);
  const [query, setQuery] = useState("");
  const {
    sourceFilter,
    setSourceFilter,
    categoryFilter,
    setCategoryFilter,
    sortBy,
    setSortBy,
    sortDir,
    toggleSortDir,
    viewMode,
    setViewMode,
  } = useAshtrayDisplayPrefs();
  const containerRef = useRef<HTMLDivElement>(null);
  const selection = useMultiSelect<string>();
  const marquee = useMarqueeSelect<string>({
    containerRef,
    selectedKeys: selection.selectedKeys,
    anchorKey: selection.anchorKey,
    onSelectKeys: selection.setSelection,
    enabled: !confirmClear && !confirmBatchBurn && !burningAll,
  });

  const workspaceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const ws of workspaces) {
      map.set(ws.id, ws.name);
    }
    return map;
  }, [workspaces]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = (optimisticallyCleared ? [] : items).filter((item) => {
      const src = item.sourceKind === "moodboard" ? "moodboard" : "workspace";
      if (sourceFilter !== "all" && src !== sourceFilter) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (!q) return true;
      const wsLabel =
        item.sourceKind === "moodboard"
          ? item.moodboardName || t.ashtrayMoodboardBadge
          : item.sourceKind === "downloads"
          ? "Downloads"
          : workspaceNameMap.get(item.workspaceId) || "";
      return (
        item.name.toLowerCase().includes(q) ||
        item.originalRelPath.toLowerCase().includes(q) ||
        (item.payloadJson?.toLowerCase().includes(q) ?? false) ||
        item.ext.toLowerCase().includes(q) ||
        wsLabel.toLowerCase().includes(q) ||
        (item.moodboardName?.toLowerCase().includes(q) ?? false)
      );
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      if (sortBy === "name") {
        return (
          a.name.localeCompare(b.name, undefined, {
            numeric: true,
            sensitivity: "base",
          }) * dir
        );
      }
      const dateCmp = a.deletedAt.localeCompare(b.deletedAt);
      if (dateCmp !== 0) return dateCmp * dir;
      return a.id.localeCompare(b.id, undefined, { numeric: true }) * dir;
    });
  }, [
    items,
    optimisticallyCleared,
    query,
    sourceFilter,
    categoryFilter,
    sortBy,
    sortDir,
    workspaceNameMap,
    t.ashtrayMoodboardBadge,
  ]);

  const orderedIds = useMemo(() => filteredItems.map((it) => it.id), [filteredItems]);
  const selectedItems = useMemo(
    () => items.filter((it) => selection.selectedSet.has(it.id)),
    [items, selection.selectedSet]
  );

  useEffect(() => {
    const valid = new Set(items.map((it) => it.id));
    if (selection.selectedKeys.some((k) => !valid.has(k))) {
      selection.setSelection(selection.selectedKeys.filter((k) => valid.has(k)));
    }
  }, [items, selection]);

  useFileBrowserShortcuts({
    enabled: isActive,
    orderedKeys: orderedIds,
    selectedCount: selection.count,
    onSelectAll: selection.selectAll,
    onEscape: () => {
      if (selection.count > 0) {
        selection.clearSelection();
        setConfirmBatchBurn(false);
        return true;
      }
      return false;
    },
  });

  const handleBatchRetrieve = () => {
    for (const item of selectedItems) {
      if (item.sourceKind === "moodboard") {
        onRetrieveToMoodboard(item.id);
      } else {
        onRetrieve(item.id);
      }
    }
    selection.clearSelection();
    setConfirmBatchBurn(false);
  };

  const handleBatchBurn = () => {
    for (const item of selectedItems) {
      onBurn(item.id);
    }
    selection.clearSelection();
    setConfirmBatchBurn(false);
  };

  useEffect(() => {
    return () => {
      for (const timer of burnTimersRef.current) {
        window.clearTimeout(timer);
      }
      burnTimersRef.current = [];
    };
  }, []);

  const triggerBurnAll = () => {
    if (burningAll || items.length === 0) return;
    setConfirmClear(false);
    setConfirmBatchBurn(false);
    selection.clearSelection();
    setBurningAll(true);
    setOptimisticallyCleared(true);
    void Promise.resolve(onClearAll()).catch(() => setOptimisticallyCleared(false));
    const finishTimer = window.setTimeout(() => {
      setBurningAll(false);
    }, 550);
    burnTimersRef.current.push(finishTimer);
  };

  const hasActiveFilter =
    query.trim() !== "" || sourceFilter !== "all" || categoryFilter !== "all";
  const isIconGrid =
    viewMode === "extra-large" || viewMode === "large" || viewMode === "medium";
  const gridConfig = getAshtrayGridConfig(viewMode);
  const hasMoodboardInView = useMemo(
    () => filteredItems.some((item) => item.sourceKind === "moodboard"),
    [filteredItems]
  );
  const detailsGridCols = hasMoodboardInView
    ? "grid-cols-[minmax(180px,1fr)_64px_300px] sm:grid-cols-[minmax(180px,1fr)_140px_64px_300px] md:grid-cols-[minmax(180px,1fr)_140px_64px_124px_300px]"
    : "grid-cols-[minmax(180px,1fr)_64px_168px] sm:grid-cols-[minmax(180px,1fr)_140px_64px_168px] md:grid-cols-[minmax(180px,1fr)_140px_64px_124px_168px]";

  const sharedCardProps = {
    t,
    locale,
    confirmBurnId,
    onSetConfirmBurnId: setConfirmBurnId,
    onRetrieve,
    onRetrieveToMoodboard,
    onRetrieveToWorkspace,
    onBurn,
    onOpenItem,
  };

  return (
    <section
      className="relative flex-1 flex flex-col min-w-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <AshtrayToolbar
        t={t}
        locale={locale}
        bilingual={bilingual}
        totalCount={items.length}
        filteredCount={filteredItems.length}
        query={query}
        onQueryChange={setQuery}
        sourceFilter={sourceFilter}
        onSourceFilterChange={setSourceFilter}
        categoryFilter={categoryFilter}
        onCategoryFilterChange={setCategoryFilter}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        sortDir={sortDir}
        onToggleSortDir={toggleSortDir}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        hasActiveFilter={hasActiveFilter}
        confirmClear={confirmClear}
        onConfirmClearChange={setConfirmClear}
        burningAll={burningAll}
        onTriggerBurnAll={triggerBurnAll}
      />

      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 select-none">
          <ZineEmptyArt
            variant="ashtray"
            title={t.ashtrayEmpty}
            bilingual={bilingual}
          />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 gap-3 select-none">
          <p
            className="text-[12.5px] font-light tracking-[0.04em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.paletteEmpty}
          </p>
          <button
            onClick={() => {
              setQuery("");
              setSourceFilter("all");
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
        </div>
      ) : (
        <div
          ref={containerRef}
          className={`flex-1 overflow-y-auto select-none flex flex-col pb-20 relative ${
            burningAll ? "ashtray-incinerate" : ""
          }`}
          onPointerDown={marquee.handleContainerPointerDown}
          onClick={() => {
            marquee.handleContainerClick();
            setConfirmBatchBurn(false);
          }}
        >
          {viewMode === "details" ? (
            <div className="min-w-0">
              <div
                className={`sticky top-0 z-10 grid ${detailsGridCols} items-center gap-3 px-4 h-[28px] border-b font-mono-tech text-[9.5px] tracking-[0.08em]`}
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-faint)",
                }}
              >
                <span>{t.colName}</span>
                <span className="hidden sm:inline truncate">WORKSPACE</span>
                <span className="text-right">{t.colSize}</span>
                <span className="text-right hidden md:inline">DELETED</span>
                <span className="text-right pr-2">ACTIONS</span>
              </div>
              <div className="px-2 py-1.5 space-y-[1px]">
                {filteredItems.map((item) => (
                  <AshtrayItemCard
                    key={item.id}
                    {...sharedCardProps}
                    variant="details"
                    detailsGridCols={detailsGridCols}
                    item={item}
                    isSelected={selection.isSelected(item.id)}
                    workspaceLabel={getAshtrayWorkspaceLabel(
                      item,
                      workspaceNameMap,
                      t.ashtrayMoodboardBadge
                    )}
                    onClick={(e) => selection.handleItemClick(item.id, orderedIds, e)}
                    onToggleSelect={() => selection.toggleKey(item.id)}
                  />
                ))}
              </div>
            </div>
          ) : viewMode === "list" ? (
            <div className="px-3 py-2 space-y-[1px]">
              {filteredItems.map((item) => (
                <AshtrayItemCard
                  key={item.id}
                  {...sharedCardProps}
                  variant="list"
                  item={item}
                  isSelected={selection.isSelected(item.id)}
                  workspaceLabel={getAshtrayWorkspaceLabel(
                    item,
                    workspaceNameMap,
                    t.ashtrayMoodboardBadge
                  )}
                  onClick={(e) => selection.handleItemClick(item.id, orderedIds, e)}
                  onToggleSelect={() => selection.toggleKey(item.id)}
                />
              ))}
            </div>
          ) : viewMode === "small" ? (
            <div className="p-3.5 grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-1.5">
              {filteredItems.map((item) => (
                <AshtrayItemCard
                  key={item.id}
                  {...sharedCardProps}
                  variant="small"
                  item={item}
                  isSelected={selection.isSelected(item.id)}
                  workspaceLabel={getAshtrayWorkspaceLabel(
                    item,
                    workspaceNameMap,
                    t.ashtrayMoodboardBadge
                  )}
                  onClick={(e) => selection.handleItemClick(item.id, orderedIds, e)}
                  onToggleSelect={() => selection.toggleKey(item.id)}
                />
              ))}
            </div>
          ) : isIconGrid ? (
            <div
              className="p-4 grid gap-3"
              style={{
                gridTemplateColumns: `repeat(auto-fill, minmax(${gridConfig.minCol}px, 1fr))`,
              }}
            >
              {filteredItems.map((item) => (
                <AshtrayItemCard
                  key={item.id}
                  {...sharedCardProps}
                  variant="grid"
                  gridConfig={gridConfig}
                  item={item}
                  isSelected={selection.isSelected(item.id)}
                  workspaceLabel={getAshtrayWorkspaceLabel(
                    item,
                    workspaceNameMap,
                    t.ashtrayMoodboardBadge
                  )}
                  onClick={(e) => selection.handleItemClick(item.id, orderedIds, e)}
                  onToggleSelect={() => selection.toggleKey(item.id)}
                />
              ))}
            </div>
          ) : null}
        </div>
      )}

      {marquee.marqueeRect && (
        <div
          className="fixed pointer-events-none z-40 rounded-[2px]"
          style={{
            left: marquee.marqueeRect.left,
            top: marquee.marqueeRect.top,
            width: marquee.marqueeRect.width,
            height: marquee.marqueeRect.height,
            backgroundColor: "var(--accent-soft)",
            border: "1px solid var(--accent)",
          }}
        />
      )}

      <AshtrayRestoreDialog
        t={t}
        selectedCount={selectedItems.length}
        totalFilteredCount={filteredItems.length}
        confirmBatchBurn={confirmBatchBurn}
        onSetConfirmBatchBurn={setConfirmBatchBurn}
        onSelectAll={() => selection.selectAll(orderedIds)}
        onClearSelection={selection.clearSelection}
        onBatchRetrieve={handleBatchRetrieve}
        onBatchBurn={handleBatchBurn}
      />

      {burningAll && <AshtrayIncinerateOverlay bilingual={bilingual} />}
    </section>
  );
}
