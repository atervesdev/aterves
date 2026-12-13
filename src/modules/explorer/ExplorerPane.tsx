import { useEffect, useMemo, useRef, useState } from "react";
import {
  Folder,
  FileCode2,
  Film,
  Music,
  Image as ImageIcon,
  FileText,
  Search,
  List,
  LayoutGrid,
  PanelRight,
  Copy,
  Check,
  ArrowUp,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type {
  DragState,
  FileCategory,
  FileClipboardState,
  WorkspaceItem,
} from "../../core/types";

interface ExplorerPaneProps {
  t: Dictionary;
  currentFullPath: string;
  activeRelDir: string;
  items: WorkspaceItem[];
  selectedIds: string[];
  selectionAnchorId: string | null;
  fileClipboard: FileClipboardState | null;
  onSelectIds: (ids: string[], anchorId?: string | null) => void;
  onOpenItem: (item: WorkspaceItem) => void;
  onNavigateUp: () => void;
  onContextMenu: (e: React.MouseEvent, item: WorkspaceItem | null) => void;
  onStartDrag: (
    item: WorkspaceItem,
    e: React.PointerEvent,
    draggedItems?: WorkspaceItem[]
  ) => void;
  dragState: DragState | null;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}

interface MarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function CategoryIcon({ category }: { category: FileCategory }) {
  const cls = "w-3.5 h-3.5 stroke-[1.25] shrink-0";
  switch (category) {
    case "folder":
      return <Folder className={cls} />;
    case "code":
      return <FileCode2 className={cls} />;
    case "video":
      return <Film className={cls} />;
    case "audio":
      return <Music className={cls} />;
    case "image":
      return <ImageIcon className={cls} />;
    default:
      return <FileText className={cls} />;
  }
}

export function ExplorerPane({
  t,
  currentFullPath,
  activeRelDir,
  items,
  selectedIds,
  selectionAnchorId,
  fileClipboard,
  onSelectIds,
  onOpenItem,
  onNavigateUp,
  onContextMenu,
  onStartDrag,
  dragState,
  inspectorOpen,
  onToggleInspector,
}: ExplorerPaneProps) {
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [copiedPath, setCopiedPath] = useState(false);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const suppressNextClickRef = useRef(false);
  const marqueeSessionRef = useRef<{
    startX: number;
    startY: number;
    additive: boolean;
    initialIds: string[];
    active: boolean;
  } | null>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const draggedIdSet = useMemo(
    () => new Set(dragState?.items.map((it) => it.id) ?? []),
    [dragState]
  );
  const cutRelPathSet = useMemo(() => {
    if (fileClipboard?.mode !== "cut") return new Set<string>();
    return new Set(fileClipboard.items.map((it) => it.relPath));
  }, [fileClipboard]);

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        if (!query.trim()) return true;
        const q = query.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.ext.toLowerCase().includes(q) ||
          item.tags.some((tag) => tag.toLowerCase().includes(q))
        );
      }),
    [items, query]
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const session = marqueeSessionRef.current;
      if (!session) return;

      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;
      if (!session.active && Math.hypot(dx, dy) < 4) return;

      session.active = true;
      suppressNextClickRef.current = true;

      const left = Math.min(session.startX, e.clientX);
      const top = Math.min(session.startY, e.clientY);
      const right = Math.max(session.startX, e.clientX);
      const bottom = Math.max(session.startY, e.clientY);
      setMarqueeRect({
        left,
        top,
        width: right - left,
        height: bottom - top,
      });

      const container = containerRef.current;
      if (!container) return;

      const hitIds: string[] = [];
      const nodes = container.querySelectorAll<HTMLElement>("[data-explorer-item-id]");
      for (const el of nodes) {
        const r = el.getBoundingClientRect();
        const intersects = !(
          r.right < left ||
          r.left > right ||
          r.bottom < top ||
          r.top > bottom
        );
        if (intersects) {
          const id = el.dataset.explorerItemId;
          if (id) hitIds.push(id);
        }
      }

      if (session.additive) {
        const merged = Array.from(new Set([...session.initialIds, ...hitIds]));
        onSelectIds(merged, hitIds[hitIds.length - 1] ?? selectionAnchorId);
      } else {
        onSelectIds(hitIds, hitIds[0] ?? null);
      }
    };

    const onPointerUp = () => {
      if (!marqueeSessionRef.current) return;
      marqueeSessionRef.current = null;
      setMarqueeRect(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && marqueeSessionRef.current) {
        marqueeSessionRef.current = null;
        setMarqueeRect(null);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onSelectIds, selectionAnchorId]);

  const handleContainerPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest("[data-explorer-item-id]")) return;

    marqueeSessionRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      additive: e.ctrlKey || e.metaKey || e.shiftKey,
      initialIds: selectedIds,
      active: false,
    };
  };

  const handleContainerClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    onSelectIds([], null);
  };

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

  return (
    <section
      className="flex-1 flex flex-col min-w-0 relative"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar: Up + Copy Path (left) | Long Centered Search (center) | View & Dossier (right) */}
      <div
        className="h-[46px] shrink-0 border-b px-4 grid grid-cols-[1fr_minmax(240px,460px)_1fr] items-center gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        {/* Left: Up button (only in subfolders) + Copy Path + Selection badge */}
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

        {/* Center: Long Search Bar */}
        <div
          className="flex items-center gap-2.5 px-3 h-[30px] w-full rounded-[2px]"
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
        </div>

        {/* Right: List / Grid + Dossier Toggle */}
        <div className="flex items-center justify-end gap-0.5">
          <button
            onClick={() => setViewMode("list")}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              backgroundColor:
                viewMode === "list" ? "var(--bg-active)" : "transparent",
              color:
                viewMode === "list"
                  ? "var(--ink-primary)"
                  : "var(--ink-muted)",
            }}
            title={t.viewList}
          >
            <List className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
          <button
            onClick={() => setViewMode("grid")}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              backgroundColor:
                viewMode === "grid" ? "var(--bg-active)" : "transparent",
              color:
                viewMode === "grid"
                  ? "var(--ink-primary)"
                  : "var(--ink-muted)",
            }}
            title={t.viewGrid}
          >
            <LayoutGrid className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
          <button
            onClick={onToggleInspector}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer ml-1"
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

      {/* Main View */}
      {viewMode === "list" ? (
        <div
          ref={containerRef}
          className="flex-1 overflow-y-auto px-3 py-2.5 select-none"
          onPointerDown={handleContainerPointerDown}
          onClick={handleContainerClick}
          onContextMenu={(e) => {
            e.preventDefault();
            onSelectIds([], null);
            onContextMenu(e, null);
          }}
        >
          {filtered.length === 0 ? (
            <div
              className="h-full flex items-center justify-center text-[12px] font-light"
              style={{ color: "var(--ink-faint)" }}
            >
              —
            </div>
          ) : (
            <div className="space-y-[1px]">
              {filtered.map((item) => {
                const selected = selectedSet.has(item.id);
                const isDraggingThis = draggedIdSet.has(item.id);
                const isCut = cutRelPathSet.has(item.relPath);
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
                    className="flex items-center justify-between gap-4 px-3 h-[38px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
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
                    <div className="flex items-center gap-3 min-w-0">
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
                        className="text-[13px] truncate"
                        style={{
                          color: "var(--ink-primary)",
                          fontWeight: selected ? 400 : 300,
                        }}
                      >
                        {item.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="hidden sm:flex items-center gap-1.5">
                        {item.tags.map((tag) => (
                          <span
                            key={tag}
                            className="text-[10px] px-1.5 py-[1px] rounded-[2px] tracking-[0.04em] font-light"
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
                        className="font-mono-tech text-[11px] font-light w-[62px] text-right"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {item.sizeLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div
          ref={containerRef}
          className="flex-1 overflow-y-auto p-5 select-none"
          onPointerDown={handleContainerPointerDown}
          onClick={handleContainerClick}
          onContextMenu={(e) => {
            e.preventDefault();
            onSelectIds([], null);
            onContextMenu(e, null);
          }}
        >
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {filtered.map((item) => {
              const selected = selectedSet.has(item.id);
              const isDraggingThis = draggedIdSet.has(item.id);
              const isCut = cutRelPathSet.has(item.relPath);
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
                    className="h-[96px] relative flex items-center justify-center"
                    style={{ backgroundColor: "var(--bg-surface)" }}
                  >
                    <span
                      className="absolute top-2 left-2.5 font-mono-tech text-[9.5px] uppercase"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {item.ext}
                    </span>
                    {item.media?.resolution && (
                      <span
                        className="absolute bottom-2 right-2.5 font-mono-tech text-[9.5px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {item.media.resolution}
                      </span>
                    )}
                    <div
                      style={{
                        color:
                          item.category === "folder"
                            ? "var(--accent)"
                            : "var(--ink-muted)",
                      }}
                    >
                      <CategoryIcon category={item.category} />
                    </div>
                  </div>

                  <div className="px-3 py-2.5">
                    <div
                      className="text-[12.5px] font-light truncate mb-1"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.name}
                    </div>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span
                        className="font-mono-tech"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {item.sizeLabel}
                      </span>
                      <span style={{ color: "var(--ink-faint)" }}>
                        {item.tags[0]?.toLowerCase() ?? ""}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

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
