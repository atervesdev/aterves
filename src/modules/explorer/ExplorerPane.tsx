import { useEffect, useMemo, useRef, useState } from "react";
import {
  Folder,
  FileCode2,
  Film,
  Music,
  Image as ImageIcon,
  FileText,
  Search,
  PanelRight,
  Copy,
  Check,
  ArrowUp,
  X,
  AlertTriangle,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type {
  DragState,
  FileCategory,
  FileClipboardState,
  WorkspaceItem,
} from "../../core/types";
import { searchWorkspaceFiles, type WorkspaceSearchHit } from "./api";
import { useExplorerDisplayPrefs } from "../../core/hooks/useExplorerDisplayPrefs";
import { useMarqueeSelect } from "../../core/hooks/useMarqueeSelect";
import { useVirtualGrid } from "../../core/hooks/useVirtualGrid";
import {
  compareExplorerItems,
  EXPLORER_FILTER_OPTIONS,
  ExplorerCommandStrip,
  getIconGridConfig,
  ImageThumbnailTile,
  isIconGridView,
  VideoThumbnailTile,
} from "../../core/components/ExplorerCommandStrip";
import {
  ZineAmbientWatermark,
  ZineEmptyArt,
  ZineKanjiStamp,
} from "../../core/components/ZineArt";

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
  gitFileBadges?: Record<string, string>;
  unlinkedCount?: number;
  onOpenUnlinkedModal?: () => void;
  workspaceId: string;
}

function CategoryIcon({
  category,
  className = "w-3.5 h-3.5 stroke-[1.25] shrink-0",
}: {
  category: FileCategory;
  className?: string;
}) {
  switch (category) {
    case "folder":
      return <Folder className={className} />;
    case "code":
      return <FileCode2 className={className} />;
    case "video":
      return <Film className={className} />;
    case "audio":
      return <Music className={className} />;
    case "image":
      return <ImageIcon className={className} />;
    default:
      return <FileText className={className} />;
  }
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
  onNavigateUp,
  onContextMenu,
  onRefresh,
  onStartDrag,
  dragState,
  inspectorOpen,
  onToggleInspector,
  gitFileBadges,
  unlinkedCount = 0,
  onOpenUnlinkedModal,
  workspaceId,
}: ExplorerPaneProps) {
  const [query, setQuery] = useState("");
  const [deepResults, setDeepResults] = useState<WorkspaceSearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (!q) { setDeepResults(null); setSearching(false); return; }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchWorkspaceFiles({ workspaceId, rootPath: activeRelDir, query: q, includeContent: true, limit: 60 })
        .then((hits) => { if (!cancelled) setDeepResults(hits); })
        .catch((err) => { console.error("Workspace search failed:", err); if (!cancelled) setDeepResults([]); })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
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
  const cutPathSet = useMemo(() => {
    if (fileClipboard?.mode !== "cut") return new Set<string>();
    return new Set(
      fileClipboard.items.map((it) => it.path.replace(/\//g, "\\").toLowerCase())
    );
  }, [fileClipboard]);
  const isItemCut = (item: WorkspaceItem) =>
    cutPathSet.has(item.path.replace(/\//g, "\\").toLowerCase());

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
  const gridConfig = getIconGridConfig(viewMode);

  return (
    <section
      className="flex-1 flex flex-col min-w-0 relative"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar: Up + Copy Path (left) | Search (center) | Inspector Toggle (right) */}
      <div
        className="h-[46px] shrink-0 border-b px-4 grid grid-cols-[1fr_minmax(240px,460px)_1fr] items-center gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-1 min-w-0">
          {activeRelDir !== "" && (
            <button
              onClick={onNavigateUp}
              className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
              style={{ color: "var(--ink-secondary)" }}
              title="Parent folder"
            >
              <ArrowUp className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>
          )}
          <button
            onClick={handleCopyCurrentPath}
            className="h-[28px] px-2.5 flex items-center gap-1.5 text-[11.5px] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer shrink-0"
            style={{
              color: copiedPath ? "var(--accent)" : "var(--ink-muted)",
            }}
            title={currentFullPath}
          >
            {copiedPath ? (
              <Check className="w-3.5 h-3.5 stroke-[1.4]" />
            ) : (
              <Copy className="w-3.5 h-3.5 stroke-[1.3]" />
            )}
            <span>{copiedPath ? t.copied : t.copyPath}</span>
          </button>
          {selectedIds.length > 1 && (
            <span
              className="ml-1.5 px-2 py-0.5 rounded-[2px] font-mono-tech text-[10px] tracking-[0.06em] shrink-0"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {selectedIds.length} {t.selectedCount}
            </span>
          )}
        </div>

        {/* Center Search */}
        <div
          className="atelier-input flex items-center gap-2.5 px-3 h-[30px] w-full border border-transparent"
          style={{ backgroundColor: "var(--bg-surface)" }}
        >
          <Search
            className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
            style={{ color: "var(--ink-muted)" }}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full bg-transparent outline-none text-[12px] font-light placeholder:text-[var(--ink-faint)]"
            style={{ color: "var(--ink-primary)" }}
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="w-4 h-4 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
              style={{ color: "var(--ink-faint)" }}
              aria-label="Clear search"
            >
              <X className="w-3 h-3 stroke-[1.4]" />
            </button>
          )}
        </div>

        {/* Right: Unlinked Records Pill (when > 0) + Inspector Toggle */}
        <div className="flex items-center justify-end gap-1.5">
          {unlinkedCount > 0 && onOpenUnlinkedModal && (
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
          )}
          <button
            onClick={onToggleInspector}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              backgroundColor: inspectorOpen
                ? "var(--bg-active)"
                : "transparent",
              color: inspectorOpen
                ? "var(--ink-primary)"
                : "var(--ink-muted)",
            }}
            title={t.inspectorTitle}
          >
            <PanelRight className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
        </div>
      </div>

      {/* File Explorer Command Strip: Filter Dropdown | Sort Dropdown + Dir | View Dropdown */}
      <ExplorerCommandStrip
        filterValue={categoryFilter}
        onFilterChange={setCategoryFilter}
        filterOptions={EXPLORER_FILTER_OPTIONS}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        sortDir={sortDir}
        onToggleSortDir={toggleSortDir}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        filteredCount={filtered.length}
        totalCount={items.length}
        isFiltered={categoryFilter !== "all" || query.trim() !== ""}
        onRefresh={onRefresh}
      />

      {/* Editorial Workspace / Folder Masthead (always visible — showcases active UI typography variant) */}
      <div
        className="shrink-0 px-5 py-3 border-b flex items-end justify-between gap-4 select-none"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1
              className="atelier-display atelier-masthead-title text-[20px] leading-none truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {activeRelDir
                ? activeRelDir.split(/[\\/]/).filter(Boolean).pop()
                : workspaceName.replace(/_/g, " ")}
            </h1>
            {bilingual && (
              <ZineKanjiStamp
                kanji="探"
                label={activeRelDir ? `/${activeRelDir}` : workspaceJpLabel || "アトリエ"}
                showSlash
              />
            )}
          </div>
          <div className="flex items-center gap-2 mt-1.5">
            <span
              className="jp-zine-slash inline-block w-7 h-[1.5px]"
              style={{ backgroundColor: "var(--accent)", opacity: 0.78 }}
              aria-hidden="true"
            />
            <span
              className="font-mono-tech text-[9.5px] tracking-[0.14em] truncate"
              style={{ color: "var(--ink-faint)" }}
            >
              {activeRelDir
                ? `${workspaceName.toUpperCase()} // ${activeRelDir}`
                : "WORKSPACE ROOT"}
            </span>
          </div>
        </div>

        <div className="flex items-baseline gap-3 shrink-0 font-mono-tech text-[10px] tracking-[0.14em]">
          <span style={{ color: "var(--ink-muted)" }}>
            <span style={{ color: "var(--accent)" }}>
              {String(filtered.length).padStart(2, "0")}
            </span>{" "}
            {t.itemsCount}
          </span>
        </div>
      </div>

      {/* Main Explorer Content */}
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
            spine={workspaceJpLabel ? `${workspaceJpLabel}・探索` : "アトリエ・探索"}
            bilingual={bilingual}
          />
        )}
        {query.trim() ? (
          <div className="p-4 space-y-1">
            {searching && <div className="px-2 py-3 text-xs opacity-60">Searching folders…</div>}
            {(deepResults ?? []).map((hit) => (
              <div key={hit.path} className="flex items-center gap-2 rounded px-2 py-2 hover:bg-[var(--bg-hover)]">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpenItem({ id: hit.id, index: "SEARCH", name: hit.name, ext: hit.ext, category: hit.category, path: hit.path, relPath: hit.relPath, sizeBytes: hit.sizeBytes, sizeLabel: hit.sizeLabel, modified: hit.modified, tags: hit.tags, note: hit.note })}>
                  <span className="block truncate text-xs">{hit.name}</span>
                  <span className="block truncate text-[10px] opacity-60">{hit.relPath}{hit.snippet ? ` · ${hit.snippet}` : ""}</span>
                </button>
                <button type="button" className="shrink-0 text-[10px] opacity-70 hover:opacity-100" onClick={() => onOpenFileLocation({ id: hit.id, index: "SEARCH", name: hit.name, ext: hit.ext, category: hit.category, path: hit.path, relPath: hit.relPath, sizeBytes: hit.sizeBytes, sizeLabel: hit.sizeLabel, modified: hit.modified, tags: hit.tags, note: hit.note })}>Open file location</button>
              </div>
            ))}
            {!searching && deepResults?.length === 0 && <div className="px-2 py-4 text-xs opacity-60">No matches found.</div>}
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
        ) : viewMode === "details" ? (
          /* DETAILS VIEW */
          <div className="min-w-0">
            <div
              className="sticky top-0 z-10 grid grid-cols-[minmax(180px,1fr)_70px_minmax(80px,160px)_74px_118px] items-center gap-3 px-4 h-[28px] border-b font-mono-tech text-[9.5px] tracking-[0.08em]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--rule)",
                color: "var(--ink-faint)",
              }}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleColumnSort("name");
                }}
                className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
              >
                {t.colName} {sortBy === "name" ? (sortDir === "asc" ? "↑" : "↓") : ""}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleColumnSort("type");
                }}
                className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
              >
                {t.colKind} {sortBy === "type" ? (sortDir === "asc" ? "↑" : "↓") : ""}
              </button>
              <span className="hidden md:inline truncate">{t.colTags}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleColumnSort("size");
                }}
                className="text-right hover:text-[var(--ink-primary)] cursor-pointer truncate"
              >
                {t.colSize} {sortBy === "size" ? (sortDir === "asc" ? "↑" : "↓") : ""}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleColumnSort("modified");
                }}
                className="text-right hidden sm:inline hover:text-[var(--ink-primary)] cursor-pointer truncate"
              >
                {t.colModified} {sortBy === "modified" ? (sortDir === "asc" ? "↑" : "↓") : ""}
              </button>
            </div>

            <div
              className="px-2 space-y-[1px]"
              style={{
                paddingTop: 6 + vGrid.topSpacerPx,
                paddingBottom: 6 + vGrid.bottomSpacerPx,
              }}
            >
              {visibleItems.map((item) => {
                const selected = selectedSet.has(item.id);
                const isDraggingThis = draggedIdSet.has(item.id);
                const isCut = isItemCut(item);
                const isFolderDrop =
                  item.category === "folder" &&
                  dragState?.dropKind === "folder" &&
                  dragState.dropRelDir === item.relPath;
                return (
                  <div
                    key={item.id}
                    data-explorer-item-id={item.id}
                    data-drop-kind={item.category === "folder" ? "folder" : undefined}
                    data-drop-rel={item.category === "folder" ? item.relPath : undefined}
                    onPointerDown={(e) => handleItemPointerDown(e, item)}
                    onClick={(e) => handleItemClick(e, item)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onOpenItem(item);
                    }}
                    onContextMenu={(e) => handleItemContextMenu(e, item)}
                    className="grid grid-cols-[minmax(180px,1fr)_70px_minmax(80px,160px)_74px_118px] items-center gap-3 px-2 h-[34px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                    style={{
                      backgroundColor: isFolderDrop
                        ? "var(--accent-soft)"
                        : selected
                        ? "var(--bg-active)"
                        : "transparent",
                      outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                      opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : 1,
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        style={{
                          color:
                            item.category === "folder"
                              ? "var(--accent)"
                              : selected
                              ? "var(--ink-primary)"
                              : "var(--ink-muted)",
                        }}
                      >
                        <CategoryIcon category={item.category} />
                      </span>
                      <span
                        className="text-[12.5px] truncate"
                        style={{
                          color: "var(--ink-primary)",
                          fontWeight: selected ? 400 : 300,
                        }}
                      >
                        {item.name}
                      </span>
                      {gitFileBadges?.[item.relPath] && (
                        <span
                          className="font-mono-tech text-[9px] px-1 py-[0.5px] rounded-[2px] shrink-0"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            color: "var(--accent)",
                          }}
                          title={`Git status: ${gitFileBadges[item.relPath]}`}
                        >
                          {gitFileBadges[item.relPath]}
                        </span>
                      )}
                    </div>

                    <span
                      className="font-mono-tech text-[10px] uppercase truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {item.ext}
                    </span>

                    <div className="hidden md:flex items-center gap-1 overflow-hidden">
                      {item.tags.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="text-[9.5px] px-1.5 py-[1px] rounded-[2px] tracking-[0.04em] font-light truncate"
                          style={{
                            backgroundColor:
                              tag === "NEEDS-CMP"
                                ? "var(--accent-soft)"
                                : "var(--bg-surface)",
                            color:
                              tag === "NEEDS-CMP"
                                ? "var(--accent)"
                                : "var(--ink-secondary)",
                          }}
                        >
                          {tag.toLowerCase()}
                        </span>
                      ))}
                    </div>

                    <span
                      className="font-mono-tech text-[10.5px] font-light text-right truncate"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {item.sizeLabel}
                    </span>

                    <span
                      className="font-mono-tech text-[10px] font-light text-right hidden sm:inline truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {item.modified}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : viewMode === "list" ? (
          /* LIST VIEW (compact dense rows, icon + name) */
          <div
            className="px-3 space-y-[1px]"
            style={{
              paddingTop: 10 + vGrid.topSpacerPx,
              paddingBottom: 10 + vGrid.bottomSpacerPx,
            }}
          >
            {visibleItems.map((item) => {
              const selected = selectedSet.has(item.id);
              const isDraggingThis = draggedIdSet.has(item.id);
              const isCut = isItemCut(item);
              const isFolderDrop =
                item.category === "folder" &&
                dragState?.dropKind === "folder" &&
                dragState.dropRelDir === item.relPath;
              return (
                <div
                  key={item.id}
                  data-explorer-item-id={item.id}
                  data-drop-kind={item.category === "folder" ? "folder" : undefined}
                  data-drop-rel={item.category === "folder" ? item.relPath : undefined}
                  onPointerDown={(e) => handleItemPointerDown(e, item)}
                  onClick={(e) => handleItemClick(e, item)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onOpenItem(item);
                  }}
                  onContextMenu={(e) => handleItemContextMenu(e, item)}
                  className="flex items-center gap-2.5 px-2.5 h-[28px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : selected
                      ? "var(--bg-active)"
                      : "transparent",
                    outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                    opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : 1,
                  }}
                >
                  <span
                    style={{
                      color:
                        item.category === "folder"
                          ? "var(--accent)"
                          : selected
                          ? "var(--ink-primary)"
                          : "var(--ink-muted)",
                    }}
                  >
                    <CategoryIcon category={item.category} />
                  </span>
                  <span
                    className="text-[12.5px] truncate"
                    style={{
                      color: "var(--ink-primary)",
                      fontWeight: selected ? 400 : 300,
                    }}
                  >
                    {item.name}
                  </span>
                  {gitFileBadges?.[item.relPath] && (
                    <span
                      className="font-mono-tech text-[9px] px-1 rounded-[2px] shrink-0"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      {gitFileBadges[item.relPath]}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ) : viewMode === "small" ? (
          /* SMALL ICONS VIEW */
          <div
            className="px-3.5 grid gap-1.5"
            style={{
              gridTemplateColumns: vGrid.gridTemplateColumns,
              paddingTop: 14 + vGrid.topSpacerPx,
              paddingBottom: 14 + vGrid.bottomSpacerPx,
            }}
          >
            {visibleItems.map((item) => {
              const selected = selectedSet.has(item.id);
              const isDraggingThis = draggedIdSet.has(item.id);
              const isCut = isItemCut(item);
              const isFolderDrop =
                item.category === "folder" &&
                dragState?.dropKind === "folder" &&
                dragState.dropRelDir === item.relPath;
              return (
                <div
                  key={item.id}
                  data-explorer-item-id={item.id}
                  data-drop-kind={item.category === "folder" ? "folder" : undefined}
                  data-drop-rel={item.category === "folder" ? item.relPath : undefined}
                  onPointerDown={(e) => handleItemPointerDown(e, item)}
                  onClick={(e) => handleItemClick(e, item)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onOpenItem(item);
                  }}
                  onContextMenu={(e) => handleItemContextMenu(e, item)}
                  className="flex items-center gap-2 px-2.5 h-[32px] rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    borderColor: isFolderDrop || selected ? "var(--accent)" : "transparent",
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : selected
                      ? "var(--bg-active)"
                      : "transparent",
                    opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : 1,
                  }}
                >
                  <span
                    style={{
                      color:
                        item.category === "folder"
                          ? "var(--accent)"
                          : selected
                          ? "var(--ink-primary)"
                          : "var(--ink-muted)",
                    }}
                  >
                    <CategoryIcon category={item.category} />
                  </span>
                  <span
                    className="text-[12px] truncate"
                    style={{
                      color: "var(--ink-primary)",
                      fontWeight: selected ? 400 : 300,
                    }}
                  >
                    {item.name}
                  </span>
                </div>
              );
            })}
          </div>
        ) : isIconGrid ? (
          /* MEDIUM / LARGE / EXTRA LARGE ICONS VIEW */
          <div
            className="px-4 grid gap-3"
            style={{
              gridTemplateColumns: vGrid.gridTemplateColumns,
              paddingTop: 16 + vGrid.topSpacerPx,
              paddingBottom: 16 + vGrid.bottomSpacerPx,
            }}
          >
            {visibleItems.map((item) => {
              const selected = selectedSet.has(item.id);
              const isDraggingThis = draggedIdSet.has(item.id);
              const isCut = isItemCut(item);
              const isFolderDrop =
                item.category === "folder" &&
                dragState?.dropKind === "folder" &&
                dragState.dropRelDir === item.relPath;

              return (
                <div
                  key={item.id}
                  data-explorer-item-id={item.id}
                  data-drop-kind={item.category === "folder" ? "folder" : undefined}
                  data-drop-rel={item.category === "folder" ? item.relPath : undefined}
                  onPointerDown={(e) => handleItemPointerDown(e, item)}
                  onClick={(e) => handleItemClick(e, item)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onOpenItem(item);
                  }}
                  onContextMenu={(e) => handleItemContextMenu(e, item)}
                  className="rounded-[3px] border flex flex-col cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)] overflow-hidden"
                  style={{
                    borderColor:
                      isFolderDrop || selected ? "var(--accent)" : "var(--rule)",
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : selected
                      ? "var(--bg-active)"
                      : "var(--bg-elevated)",
                    opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : 1,
                  }}
                >
                  <div
                    className="relative flex items-center justify-center overflow-hidden"
                    style={{
                      height: gridConfig.previewH,
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    {item.category === "image" ? (
                      <ImageThumbnailTile
                        item={item}
                        iconCls={gridConfig.iconCls}
                      />
                    ) : item.category === "video" ? (
                      <VideoThumbnailTile
                        item={item}
                        iconCls={gridConfig.iconCls}
                      />
                    ) : (
                      <>
                        <span
                          className="absolute top-1.5 left-2 font-mono-tech text-[9px] uppercase"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {item.ext}
                        </span>
                        <div
                          style={{
                            color:
                              item.category === "folder"
                                ? "var(--accent)"
                                : "var(--ink-muted)",
                          }}
                        >
                          <CategoryIcon
                            category={item.category}
                            className={gridConfig.iconCls}
                          />
                        </div>
                      </>
                    )}
                  </div>

                  <div className={viewMode === "medium" ? "px-2 py-1.5" : "px-2.5 py-2"}>
                    <div
                      className={
                        viewMode === "medium"
                          ? "text-[11px] font-light truncate text-center"
                          : "text-[12px] font-light truncate"
                      }
                      style={{ color: "var(--ink-primary)" }}
                      title={item.name}
                    >
                      {item.name}
                    </div>
                    {viewMode !== "medium" && (
                      <div className="flex items-center justify-between text-[10px] mt-0.5">
                        <span
                          className="font-mono-tech"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {item.sizeLabel}
                        </span>
                        <span
                          className="font-mono-tech uppercase truncate max-w-[60px]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {item.ext}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Marquee Selection Box */}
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
