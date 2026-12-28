import { Check, Flame, FolderOpen } from "lucide-react";
import type {
  ExplorerViewMode,
  LibraryBucket,
  LibraryItem,
} from "../../core/types";
import {
  getIconGridConfig,
  ImageThumbnailTile,
  VideoThumbnailTile,
} from "../../core/components/ExplorerCommandStrip";
import { FileItemIcon } from "../../core/file-browser";
import { revealInExplorer } from "../explorer/api";

export interface LibraryGridViewProps {
  bucket: LibraryBucket;
  viewMode: ExplorerViewMode;
  visibleItems: LibraryItem[];
  busyPaths: Set<string>;
  renamingPath: string | null;
  renameValue: string;
  isSelected: (relPath: string) => boolean;
  isItemCut: (item: LibraryItem) => boolean;
  isItemDragged: (item: LibraryItem) => boolean;
  isFolderDropTarget: (item: LibraryItem) => boolean;
  gridTemplateColumns?: string;
  topSpacerPx: number;
  bottomSpacerPx: number;
  attachRenameRef: (item: LibraryItem) => (el: HTMLInputElement | null) => void;
  onRenameValueChange: (val: string) => void;
  onCommitRename: (item: LibraryItem) => void;
  onCancelRename: () => void;
  onToggleSelect: (relPath: string) => void;
  onItemPointerDown: (e: React.PointerEvent, item: LibraryItem) => void;
  onItemClick: (e: React.MouseEvent, item: LibraryItem) => void;
  onOpenItem: (item: LibraryItem) => void;
  onItemContextMenu: (e: React.MouseEvent, item: LibraryItem) => void;
  onFlickItem: (item: LibraryItem) => void;
}

export function LibraryGridView({
  bucket,
  viewMode,
  visibleItems,
  busyPaths,
  renamingPath,
  renameValue,
  isSelected,
  isItemCut,
  isItemDragged,
  isFolderDropTarget,
  gridTemplateColumns,
  topSpacerPx,
  bottomSpacerPx,
  attachRenameRef,
  onRenameValueChange,
  onCommitRename,
  onCancelRename,
  onToggleSelect,
  onItemPointerDown,
  onItemClick,
  onOpenItem,
  onItemContextMenu,
  onFlickItem,
}: LibraryGridViewProps) {
  if (viewMode === "small") {
    return (
      <div
        className="px-3.5 grid gap-1.5"
        style={{
          gridTemplateColumns,
          paddingTop: 14 + topSpacerPx,
          paddingBottom: 14 + bottomSpacerPx,
        }}
      >
        {visibleItems.map((item) => {
          const isBusy = busyPaths.has(item.relPath);
          const selected = isSelected(item.relPath);
          const isRenaming = renamingPath === item.relPath;
          const isCut = isItemCut(item);
          const isDraggingThis = isItemDragged(item);
          const isFolderDrop = isFolderDropTarget(item);
          return (
            <div
              key={item.relPath}
              data-select-item-id={item.relPath}
              data-drop-kind={item.isDir ? "library-folder" : undefined}
              data-drop-bucket={item.isDir ? bucket : undefined}
              data-drop-rel={item.isDir ? item.relPath : undefined}
              onPointerDown={(e) => onItemPointerDown(e, item)}
              onClick={(e) => onItemClick(e, item)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onOpenItem(item);
              }}
              onContextMenu={(e) => onItemContextMenu(e, item)}
              className="flex items-center gap-2 px-2.5 h-[32px] rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                borderColor: isFolderDrop || selected ? "var(--accent)" : "transparent",
                backgroundColor: isFolderDrop
                  ? "var(--accent-soft)"
                  : selected
                  ? "var(--bg-active)"
                  : "transparent",
                opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : isBusy ? 0.55 : 1,
              }}
            >
              <FileItemIcon
                category={item.category}
                className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
              />
              {isRenaming ? (
                <input
                  ref={attachRenameRef(item)}
                  type="text"
                  value={renameValue}
                  onChange={(e) => onRenameValueChange(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onBlur={() => onCommitRename(item)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onCommitRename(item);
                    if (e.key === "Escape") onCancelRename();
                  }}
                  className="h-5 px-1 rounded-[2px] border text-[11.5px] outline-none w-full min-w-0"
                  style={{
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--bg-canvas)",
                    color: "var(--ink-primary)",
                  }}
                />
              ) : (
                <span
                  className="text-[12px] truncate"
                  style={{
                    color: "var(--ink-primary)",
                    fontWeight: selected ? 400 : 300,
                  }}
                  title={item.name}
                >
                  {item.name}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  const gridConfig = getIconGridConfig(viewMode);

  return (
    <div
      className="px-4 grid gap-3"
      style={{
        gridTemplateColumns,
        paddingTop: 16 + topSpacerPx,
        paddingBottom: 16 + bottomSpacerPx,
      }}
    >
      {visibleItems.map((item) => {
        const isBusy = busyPaths.has(item.relPath);
        const selected = isSelected(item.relPath);
        const isRenaming = renamingPath === item.relPath;
        const isCut = isItemCut(item);
        const isDraggingThis = isItemDragged(item);
        const isFolderDrop = isFolderDropTarget(item);
        const isImage = !item.isDir && item.category === "image";
        const isVideo = !item.isDir && item.category === "video";

        return (
          <div
            key={item.relPath}
            data-select-item-id={item.relPath}
            data-drop-kind={item.isDir ? "library-folder" : undefined}
            data-drop-bucket={item.isDir ? bucket : undefined}
            data-drop-rel={item.isDir ? item.relPath : undefined}
            onPointerDown={(e) => onItemPointerDown(e, item)}
            onClick={(e) => onItemClick(e, item)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onOpenItem(item);
            }}
            onContextMenu={(e) => onItemContextMenu(e, item)}
            className="group rounded-[3px] border flex flex-col cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)] overflow-hidden"
            style={{
              borderColor: isFolderDrop || selected ? "var(--accent)" : "var(--rule)",
              backgroundColor: isFolderDrop
                ? "var(--accent-soft)"
                : selected
                ? "var(--bg-active)"
                : "var(--bg-elevated)",
              opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : isBusy ? 0.55 : 1,
            }}
          >
            <div
              className="relative flex items-center justify-center overflow-hidden"
              style={{
                height: gridConfig.previewH,
                backgroundColor: "var(--bg-surface)",
              }}
            >
              {isImage ? (
                <ImageThumbnailTile item={item} iconCls={gridConfig.iconCls} />
              ) : isVideo ? (
                <VideoThumbnailTile item={item} iconCls={gridConfig.iconCls} />
              ) : (
                <>
                  <span
                    className="absolute top-1.5 left-2 font-mono-tech text-[9px] uppercase"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {item.ext}
                  </span>
                  <FileItemIcon category={item.category} className={gridConfig.iconCls} />
                </>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSelect(item.relPath);
                }}
                className={`absolute top-1.5 right-1.5 w-4 h-4 rounded-[2px] border flex items-center justify-center transition-opacity cursor-pointer ${
                  selected ? "opacity-100" : "opacity-0 group-hover:opacity-90"
                }`}
                style={{
                  borderColor: selected ? "var(--accent)" : "rgba(255,255,255,0.65)",
                  backgroundColor: selected ? "var(--accent)" : "rgba(0,0,0,0.45)",
                  color: "var(--accent-ink)",
                }}
              >
                {selected && <Check className="w-2.5 h-2.5 stroke-[2]" />}
              </button>
            </div>

            <div className={viewMode === "medium" ? "px-2 py-1.5" : "px-2.5 py-2"}>
              {isRenaming ? (
                <input
                  ref={attachRenameRef(item)}
                  type="text"
                  value={renameValue}
                  onChange={(e) => onRenameValueChange(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onBlur={() => onCommitRename(item)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onCommitRename(item);
                    if (e.key === "Escape") onCancelRename();
                  }}
                  className="h-5 px-1 rounded-[2px] border text-[11px] outline-none w-full"
                  style={{
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--bg-canvas)",
                    color: "var(--ink-primary)",
                  }}
                />
              ) : (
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
              )}

              {viewMode !== "medium" && (
                <div
                  className="font-mono-tech text-[10px] mt-0.5 flex items-center justify-between gap-2"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <span>{item.sizeLabel}</span>
                  <div
                    className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => void revealInExplorer(item.path)}
                      className="p-0.5 hover:text-[var(--ink-primary)] cursor-pointer"
                      title="Reveal in Explorer"
                    >
                      <FolderOpen className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onFlickItem(item)}
                      className="p-0.5 hover:text-[var(--accent)] cursor-pointer"
                      title="Flick to Ashtray"
                    >
                      <Flame className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
