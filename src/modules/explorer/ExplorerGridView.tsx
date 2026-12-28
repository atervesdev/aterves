import type { DragState, ExplorerViewMode, WorkspaceItem } from "../../core/types";
import {
  getIconGridConfig,
  ImageThumbnailTile,
  VideoThumbnailTile,
} from "../../core/components/ExplorerCommandStrip";
import { FileItemIcon } from "../../core/file-browser";

export interface ExplorerGridViewProps {
  viewMode: ExplorerViewMode;
  visibleItems: WorkspaceItem[];
  selectedSet: Set<string>;
  draggedIdSet: Set<string>;
  dragState: DragState | null;
  isItemCut: (item: WorkspaceItem) => boolean;
  gridTemplateColumns?: string;
  topSpacerPx: number;
  bottomSpacerPx: number;
  onItemPointerDown: (e: React.PointerEvent, item: WorkspaceItem) => void;
  onItemClick: (e: React.MouseEvent, item: WorkspaceItem) => void;
  onOpenItem: (item: WorkspaceItem) => void;
  onItemContextMenu: (e: React.MouseEvent, item: WorkspaceItem) => void;
}

export function ExplorerGridView({
  viewMode,
  visibleItems,
  selectedSet,
  draggedIdSet,
  dragState,
  isItemCut,
  gridTemplateColumns,
  topSpacerPx,
  bottomSpacerPx,
  onItemPointerDown,
  onItemClick,
  onOpenItem,
  onItemContextMenu,
}: ExplorerGridViewProps) {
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
                <FileItemIcon
                  category={item.category}
                  colorMode="inherit"
                  className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                />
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
                <ImageThumbnailTile item={item} iconCls={gridConfig.iconCls} />
              ) : item.category === "video" ? (
                <VideoThumbnailTile item={item} iconCls={gridConfig.iconCls} />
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
                    <FileItemIcon
                      category={item.category}
                      colorMode="inherit"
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
  );
}
