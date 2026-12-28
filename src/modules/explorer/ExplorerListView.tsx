import type { Dictionary } from "../../core/i18n";
import type { DragState, ExplorerViewMode, WorkspaceItem } from "../../core/types";
import type {
  ExplorerSortDir,
  ExplorerSortValue as ExplorerSortBy,
} from "../../core/components/ExplorerCommandStrip";
import { FileItemIcon } from "../../core/file-browser";

export interface PluginBadge {
  pluginId: string;
  label: string;
  tone?: string;
  title?: string;
}

export interface ExplorerListViewProps {
  t: Dictionary;
  viewMode: ExplorerViewMode;
  visibleItems: WorkspaceItem[];
  selectedSet: Set<string>;
  draggedIdSet: Set<string>;
  dragState: DragState | null;
  pluginBadges: Record<string, PluginBadge[]>;
  sortBy: ExplorerSortBy;
  sortDir: ExplorerSortDir;
  onToggleColumnSort: (col: ExplorerSortBy) => void;
  isItemCut: (item: WorkspaceItem) => boolean;
  topSpacerPx: number;
  bottomSpacerPx: number;
  onItemPointerDown: (e: React.PointerEvent, item: WorkspaceItem) => void;
  onItemClick: (e: React.MouseEvent, item: WorkspaceItem) => void;
  onOpenItem: (item: WorkspaceItem) => void;
  onItemContextMenu: (e: React.MouseEvent, item: WorkspaceItem) => void;
}

function renderPluginBadges(
  badges: PluginBadge[] | undefined,
  compact: boolean
) {
  return badges?.map((b) => (
    <span
      key={`${b.pluginId}:${b.label}`}
      className={`font-mono-tech text-[9px] px-1 ${
        compact ? "" : "py-[0.5px]"
      } rounded-[2px] shrink-0`}
      style={{
        backgroundColor:
          b.tone === "warning"
            ? "rgba(217, 119, 6, 0.14)"
            : b.tone === "muted"
            ? "var(--bg-active)"
            : "var(--accent-soft)",
        color:
          b.tone === "warning"
            ? "#d97706"
            : b.tone === "muted"
            ? "var(--ink-muted)"
            : "var(--accent)",
      }}
      title={b.title || b.label}
    >
      {b.label}
    </span>
  ));
}

export function ExplorerListView({
  t,
  viewMode,
  visibleItems,
  selectedSet,
  draggedIdSet,
  dragState,
  pluginBadges,
  sortBy,
  sortDir,
  onToggleColumnSort,
  isItemCut,
  topSpacerPx,
  bottomSpacerPx,
  onItemPointerDown,
  onItemClick,
  onOpenItem,
  onItemContextMenu,
}: ExplorerListViewProps) {
  if (viewMode === "list") {
    return (
      <div
        className="px-3 space-y-[1px]"
        style={{
          paddingTop: 10 + topSpacerPx,
          paddingBottom: 10 + bottomSpacerPx,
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
              onPointerDown={(e) => onItemPointerDown(e, item)}
              onClick={(e) => onItemClick(e, item)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onOpenItem(item);
              }}
              onContextMenu={(e) => onItemContextMenu(e, item)}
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
                <FileItemIcon
                  category={item.category}
                  colorMode="inherit"
                  className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                />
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
              {renderPluginBadges(pluginBadges[item.relPath], true)}
            </div>
          );
        })}
      </div>
    );
  }

  return (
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
            onToggleColumnSort("name");
          }}
          className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
        >
          {t.colName} {sortBy === "name" ? (sortDir === "asc" ? "↑" : "↓") : ""}
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleColumnSort("type");
          }}
          className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
        >
          {t.colKind} {sortBy === "type" ? (sortDir === "asc" ? "↑" : "↓") : ""}
        </button>
        <span className="hidden md:inline truncate">{t.colTags}</span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleColumnSort("size");
          }}
          className="text-right hover:text-[var(--ink-primary)] cursor-pointer truncate"
        >
          {t.colSize} {sortBy === "size" ? (sortDir === "asc" ? "↑" : "↓") : ""}
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleColumnSort("modified");
          }}
          className="text-right hidden sm:inline hover:text-[var(--ink-primary)] cursor-pointer truncate"
        >
          {t.colModified} {sortBy === "modified" ? (sortDir === "asc" ? "↑" : "↓") : ""}
        </button>
      </div>

      <div
        className="px-2 space-y-[1px]"
        style={{
          paddingTop: 6 + topSpacerPx,
          paddingBottom: 6 + bottomSpacerPx,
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
              onPointerDown={(e) => onItemPointerDown(e, item)}
              onClick={(e) => onItemClick(e, item)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onOpenItem(item);
              }}
              onContextMenu={(e) => onItemContextMenu(e, item)}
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
                  <FileItemIcon
                    category={item.category}
                    colorMode="inherit"
                    className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                  />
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
                {renderPluginBadges(pluginBadges[item.relPath], false)}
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
  );
}
