import { useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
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
  Grid2x2,
  Grid3x3,
  TableProperties,
  Square,
  PanelRight,
  Copy,
  Check,
  ArrowUp,
  ArrowUpDown,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  Filter,
  Play,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type {
  DragState,
  ExplorerViewMode,
  FileCategory,
  FileClipboardState,
  WorkspaceItem,
} from "../../core/types";
import { useVideoThumbnail } from "../video-player/thumbnails";

function VideoThumbnailTile({
  item,
  iconCls,
}: {
  item: WorkspaceItem;
  iconCls: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  const thumbUrl = useVideoThumbnail(item, visible);

  return (
    <div
      ref={hostRef}
      className="relative w-full h-full flex items-center justify-center overflow-hidden"
    >
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={item.name}
          loading="lazy"
          draggable={false}
          className="w-full h-full object-cover pointer-events-none"
        />
      ) : (
        <Film
          style={{ color: "var(--ink-muted)" }}
          className={`${iconCls} stroke-[1.25] shrink-0`}
        />
      )}

      {/* Top-left extension pill */}
      <span
        className="absolute top-1.5 left-1.5 font-mono-tech text-[8.5px] uppercase px-1.5 py-[1px] rounded-[2px] pointer-events-none"
        style={
          thumbUrl
            ? {
                backgroundColor: "rgba(10, 10, 12, 0.72)",
                color: "rgba(255, 255, 255, 0.88)",
              }
            : { color: "var(--ink-faint)" }
        }
      >
        {item.ext}
      </span>

      {/* Subtle play badge when thumbnail is loaded */}
      {thumbUrl && (
        <span
          className="absolute bottom-1.5 left-1.5 w-5 h-5 rounded-full flex items-center justify-center pointer-events-none"
          style={{
            backgroundColor: "rgba(10, 10, 12, 0.72)",
            color: "#ffffff",
          }}
        >
          <Play className="w-2.5 h-2.5 ml-[1px] fill-current stroke-[1.4]" />
        </span>
      )}

      {/* Duration pill */}
      {item.media?.duration && (
        <span
          className="absolute bottom-1.5 right-1.5 font-mono-tech text-[8.5px] px-1.5 py-[1px] rounded-[2px] pointer-events-none"
          style={
            thumbUrl
              ? {
                  backgroundColor: "rgba(10, 10, 12, 0.76)",
                  color: "rgba(255, 255, 255, 0.92)",
                }
              : {
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-muted)",
                }
          }
        >
          {item.media.duration}
        </span>
      )}
    </div>
  );
}
import { Dropdown, type DropdownOption } from "../../core/ui";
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
  gitFileBadges?: Record<string, string>;
}

interface MarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

type FilterValue = "all" | FileCategory | "tagged";
type SortValue = "name" | "modified" | "size" | "type";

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

const FILTER_OPTIONS: DropdownOption<FilterValue>[] = [
  { value: "all", label: "All Items" },
  { value: "folder", label: "Folders" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
  { value: "audio", label: "Audio" },
  { value: "code", label: "Code" },
  { value: "text", label: "Text" },
  { value: "tagged", label: "Tagged" },
];

const SORT_OPTIONS: DropdownOption<SortValue>[] = [
  { value: "name", label: "Name" },
  { value: "modified", label: "Modified" },
  { value: "size", label: "Size" },
  { value: "type", label: "Type" },
];

const VIEW_OPTIONS: DropdownOption<ExplorerViewMode>[] = [
  {
    value: "extra-large",
    label: "Extra Large",
    icon: <Square className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "large",
    label: "Large",
    icon: <Grid2x2 className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "medium",
    label: "Medium Icons",
    icon: <LayoutGrid className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "small",
    label: "Small Icons",
    icon: <Grid3x3 className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "list",
    label: "List",
    icon: <List className="w-3 h-3 stroke-[1.35]" />,
  },
  {
    value: "details",
    label: "Details",
    icon: <TableProperties className="w-3 h-3 stroke-[1.35]" />,
  },
];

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
  onNavigateUp,
  onContextMenu,
  onStartDrag,
  dragState,
  inspectorOpen,
  onToggleInspector,
  gitFileBadges,
}: ExplorerPaneProps) {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<FilterValue>("all");
  const [sortBy, setSortBy] = useState<SortValue>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [viewMode, setViewMode] = useState<ExplorerViewMode>("details");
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

    const dir = sortDir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      const aFolder = a.category === "folder" ? 0 : 1;
      const bFolder = b.category === "folder" ? 0 : 1;
      if (aFolder !== bFolder) return aFolder - bFolder;

      let cmp = 0;
      switch (sortBy) {
        case "size":
          cmp = a.sizeBytes - b.sizeBytes;
          break;
        case "modified":
          cmp = a.modified.localeCompare(b.modified);
          break;
        case "type":
          cmp = a.ext.localeCompare(b.ext, undefined, { sensitivity: "base" });
          break;
        case "name":
        default:
          cmp = a.name.localeCompare(b.name, undefined, {
            numeric: true,
            sensitivity: "base",
          });
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return a.name.localeCompare(b.name, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });
  }, [items, query, categoryFilter, sortBy, sortDir]);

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

  const toggleColumnSort = (col: SortValue) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  const isIconGrid =
    viewMode === "extra-large" || viewMode === "large" || viewMode === "medium";

  const gridConfig =
    viewMode === "extra-large"
      ? { minCol: 204, previewH: 152, iconCls: "w-11 h-11 stroke-[1.1]" }
      : viewMode === "large"
      ? { minCol: 148, previewH: 104, iconCls: "w-8 h-8 stroke-[1.15]" }
      : { minCol: 112, previewH: 72, iconCls: "w-6 h-6 stroke-[1.2]" };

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

        {/* Right: Inspector Toggle */}
        <div className="flex items-center justify-end gap-1">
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
      <div
        className="h-[38px] shrink-0 border-b px-4 flex items-center justify-between gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2">
          <Dropdown
            value={categoryFilter}
            options={FILTER_OPTIONS}
            onChange={setCategoryFilter}
            icon={<Filter className="w-3 h-3 stroke-[1.35]" />}
            prefix="FILTER"
            activeHighlight={categoryFilter !== "all"}
            ariaLabel="Filter items"
          />

          {(categoryFilter !== "all" || query.trim() !== "") && (
            <span
              className="font-mono-tech text-[10px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {filtered.length} / {items.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Dropdown
            value={sortBy}
            options={SORT_OPTIONS}
            onChange={setSortBy}
            icon={<ArrowUpDown className="w-3 h-3 stroke-[1.35]" />}
            prefix="SORT"
            align="right"
            ariaLabel="Sort items"
          />
          <button
            onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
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
            onChange={setViewMode}
            prefix="VIEW"
            align="right"
            ariaLabel="View mode"
          />
        </div>
      </div>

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
        {filtered.length === 0 ? (
          <div className="h-full flex items-center justify-center p-10">
            <ZineEmptyArt variant="explorer" compact />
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

            <div className="px-2 py-1.5 space-y-[1px]">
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
          <div className="px-3 py-2.5 space-y-[1px]">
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
          <div className="p-3.5 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-1.5">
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
            className="p-4 grid gap-3"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${gridConfig.minCol}px, 1fr))`,
            }}
          >
            {filtered.map((item) => {
              const selected = selectedSet.has(item.id);
              const isDraggingThis = draggedIdSet.has(item.id);
              const isCut = cutRelPathSet.has(item.relPath);
              const isFolderDrop =
                item.category === "folder" &&
                dragState?.dropKind === "folder" &&
                dragState.dropRelDir === item.relPath;
              const thumbUrl =
                item.category === "image" && isTauriRuntime()
                  ? convertFileSrc(item.path)
                  : null;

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
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={item.name}
                        loading="lazy"
                        draggable={false}
                        className="w-full h-full object-cover pointer-events-none"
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
