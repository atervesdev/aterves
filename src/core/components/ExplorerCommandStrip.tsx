import { useEffect, useRef, useState, type ReactNode } from "react";
import { FloatingBottomDock } from "./FloatingBottomDock";
import {
  ArrowDownWideNarrow,
  ArrowUpDown,
  ArrowUpNarrowWide,
  Film,
  Filter,
  Grid2x2,
  Grid3x3,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Play,
  Square,
  TableProperties,
  X,
  RefreshCw,
} from "lucide-react";
import type { ExplorerViewMode, FileCategory } from "../types";
import { Dropdown, type DropdownOption } from "../ui";
import { useVideoThumbnail } from "../../modules/video-player/thumbnails";
import { useImageThumbnail, type ImageThumbItem } from "../hooks/useImageThumbnail";

export type ExplorerFilterValue = "all" | FileCategory | "tagged";
export type ExplorerSortValue = "name" | "modified" | "size" | "type";
export type ExplorerSortDir = "asc" | "desc";

export const BASE_FILTER_OPTIONS: DropdownOption<ExplorerFilterValue>[] = [
  { value: "all", label: "All Items" },
  { value: "folder", label: "Folders" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
  { value: "audio", label: "Audio" },
  { value: "code", label: "Code" },
  { value: "text", label: "Text" },
];

export const EXPLORER_FILTER_OPTIONS: DropdownOption<ExplorerFilterValue>[] = [
  ...BASE_FILTER_OPTIONS,
  { value: "tagged", label: "Tagged" },
];

export const EXPLORER_SORT_OPTIONS: DropdownOption<ExplorerSortValue>[] = [
  { value: "name", label: "Name" },
  { value: "modified", label: "Modified" },
  { value: "size", label: "Size" },
  { value: "type", label: "Type" },
];

export const EXPLORER_VIEW_OPTIONS: DropdownOption<ExplorerViewMode>[] = [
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

export function isIconGridView(viewMode: ExplorerViewMode): boolean {
  return (
    viewMode === "extra-large" ||
    viewMode === "large" ||
    viewMode === "medium"
  );
}

export function getIconGridConfig(viewMode: ExplorerViewMode): {
  minCol: number;
  previewH: number;
  iconCls: string;
} {
  if (viewMode === "extra-large") {
    return { minCol: 204, previewH: 152, iconCls: "w-11 h-11 stroke-[1.1]" };
  }
  if (viewMode === "large") {
    return { minCol: 148, previewH: 104, iconCls: "w-8 h-8 stroke-[1.15]" };
  }
  return { minCol: 112, previewH: 72, iconCls: "w-6 h-6 stroke-[1.2]" };
}

export interface SortableExplorerItem {
  name: string;
  ext: string;
  category: FileCategory;
  isDir?: boolean;
  sizeBytes: number;
  modified: string;
  modifiedUnix?: number;
}

export function compareExplorerItems(
  a: SortableExplorerItem,
  b: SortableExplorerItem,
  sortBy: ExplorerSortValue,
  sortDir: ExplorerSortDir
): number {
  const aFolder = a.isDir || a.category === "folder" ? 0 : 1;
  const bFolder = b.isDir || b.category === "folder" ? 0 : 1;
  if (aFolder !== bFolder) return aFolder - bFolder;

  const dir = sortDir === "asc" ? 1 : -1;
  let cmp = 0;

  switch (sortBy) {
    case "size":
      cmp = a.sizeBytes - b.sizeBytes;
      break;
    case "modified":
      if (
        typeof a.modifiedUnix === "number" &&
        typeof b.modifiedUnix === "number"
      ) {
        cmp = a.modifiedUnix - b.modifiedUnix;
      } else {
        cmp = a.modified.localeCompare(b.modified);
      }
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
}

interface ExplorerCommandStripProps {
  filterValue: ExplorerFilterValue;
  onFilterChange: (value: ExplorerFilterValue) => void;
  filterOptions?: DropdownOption<ExplorerFilterValue>[];
  sortBy: ExplorerSortValue;
  onSortByChange: (value: ExplorerSortValue) => void;
  sortDir: ExplorerSortDir;
  onToggleSortDir: () => void;
  viewMode: ExplorerViewMode;
  onViewModeChange: (value: ExplorerViewMode) => void;
  filteredCount: number;
  totalCount: number;
  isFiltered: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  centerSlot?: ReactNode;
  className?: string;
}

export function ExplorerCommandStrip({
  filterValue,
  onFilterChange,
  filterOptions = BASE_FILTER_OPTIONS,
  sortBy,
  onSortByChange,
  sortDir,
  onToggleSortDir,
  viewMode,
  onViewModeChange,
  filteredCount,
  totalCount,
  isFiltered,
  onRefresh,
  refreshing = false,
  centerSlot,
  className = "",
}: ExplorerCommandStripProps) {
  return (
    <div
      className={`h-[38px] shrink-0 border-b px-4 flex items-center justify-between gap-3 ${className}`}
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="flex items-center gap-2 shrink-0">
        <Dropdown
          value={filterValue}
          options={filterOptions}
          onChange={onFilterChange}
          icon={<Filter className="w-3 h-3 stroke-[1.35]" />}
          prefix="FILTER"
          activeHighlight={filterValue !== "all"}
          ariaLabel="Filter items"
        />

        {isFiltered && (
          <span
            className="font-mono-tech text-[10px] shrink-0"
            style={{ color: "var(--ink-faint)" }}
          >
            {filteredCount} / {totalCount}
          </span>
        )}
      </div>

      {centerSlot && (
        <div className="flex-1 min-w-0 flex items-center justify-center">
          {centerSlot}
        </div>
      )}

      <div className="flex items-center gap-1.5 shrink-0">
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="w-[26px] h-[26px] rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
            title="Refresh"
            aria-label="Refresh"
          >
            <RefreshCw className={`w-3 h-3 stroke-[1.35] ${refreshing ? "animate-spin" : ""}`} />
          </button>
        )}
        <Dropdown
          value={sortBy}
          options={EXPLORER_SORT_OPTIONS}
          onChange={onSortByChange}
          icon={<ArrowUpDown className="w-3 h-3 stroke-[1.35]" />}
          prefix="SORT"
          align="right"
          ariaLabel="Sort items"
        />
        <button
          type="button"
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
          options={EXPLORER_VIEW_OPTIONS}
          onChange={onViewModeChange}
          prefix="VIEW"
          align="right"
          ariaLabel="View mode"
        />
      </div>
    </div>
  );
}

export interface VideoThumbnailTileItem {
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  sizeBytes: number;
  modified: string;
  media?: {
    duration?: string;
  };
}

export function VideoThumbnailTile({
  item,
  iconCls,
}: {
  item: VideoThumbnailTileItem;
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

export function ImageThumbnailTile({
  item,
  iconCls,
}: {
  item: ImageThumbItem & { name: string };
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
      { rootMargin: "160px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  const thumbUrl = useImageThumbnail(item, visible);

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
          decoding="async"
          draggable={false}
          className="w-full h-full object-cover pointer-events-none"
        />
      ) : (
        <ImageIcon
          style={{ color: "var(--ink-muted)" }}
          className={`${iconCls} stroke-[1.2] shrink-0`}
        />
      )}
    </div>
  );
}

interface FloatingSelectionDockProps {
  count: number;
  totalCount?: number;
  onSelectAll?: () => void;
  onClear: () => void;
  bottomClassName?: string;
  children: ReactNode;
}

/**
 * Floating bottom glass action dock for multi-select batch operations.
 * Renders as an overlay so selecting items never shifts the file list vertically.
 */
export function FloatingSelectionDock({
  count,
  totalCount,
  onSelectAll,
  onClear,
  bottomClassName,
  children,
}: FloatingSelectionDockProps) {
  if (count <= 0) return null;

  return (
    <FloatingBottomDock
      bottomClassName={bottomClassName}
      className="pointer-events-auto"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="min-h-[60px] px-2.5 py-2 rounded-[8px] border backdrop-blur-xl flex flex-wrap items-center justify-center gap-2 shadow-xl"
        style={{
          backgroundColor: "var(--bg-glass)",
          borderColor: "var(--rule-strong)",
        }}
      >
        <div className="flex items-center gap-2 shrink-0">
          <span
            className="px-2 py-0.5 rounded-[2px] font-mono-tech text-[10px] font-medium tracking-[0.06em]"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            {count} SELECTED
          </span>

          {onSelectAll && typeof totalCount === "number" && count < totalCount && (
            <button
              type="button"
              onClick={onSelectAll}
              className="font-mono-tech text-[10px] hover:underline cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              All ({totalCount})
            </button>
          )}

          <button
            type="button"
            onClick={onClear}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Clear selection (Esc)"
            aria-label="Clear selection"
          >
            <X className="w-3 h-3 stroke-[1.4]" />
          </button>
        </div>

        <div
          className="h-4 w-[1px] shrink-0"
          style={{ backgroundColor: "var(--rule-strong)" }}
        />

        <div className="flex flex-wrap items-center gap-1.5">{children}</div>
      </div>
    </FloatingBottomDock>
  );
}
