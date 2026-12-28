import {
  Copy,
  ExternalLink,
  Flame,
  FolderInput,
  FolderOpen,
  Pencil,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type {
  ExplorerViewMode,
  LibraryBucket,
  LibraryItem,
} from "../../core/types";
import type {
  ExplorerSortDir,
  ExplorerSortValue as ExplorerSortBy,
} from "../../core/components/ExplorerCommandStrip";
import { FileItemIcon } from "../../core/file-browser";
import { openWithDefault, revealInExplorer } from "../explorer/api";

export interface LibraryListViewProps {
  t: Dictionary;
  bucket: LibraryBucket;
  viewMode: ExplorerViewMode;
  visibleItems: LibraryItem[];
  busyPaths: Set<string>;
  renamingPath: string | null;
  renameValue: string;
  activeWorkspaceId: string;
  targetLabel: string;
  sortBy: ExplorerSortBy;
  sortDir: ExplorerSortDir;
  onToggleColumnSort: (col: ExplorerSortBy) => void;
  isSelected: (relPath: string) => boolean;
  isItemCut: (item: LibraryItem) => boolean;
  isItemDragged: (item: LibraryItem) => boolean;
  isFolderDropTarget: (item: LibraryItem) => boolean;
  topSpacerPx: number;
  bottomSpacerPx: number;
  attachRenameRef: (item: LibraryItem) => (el: HTMLInputElement | null) => void;
  onRenameValueChange: (val: string) => void;
  onCommitRename: (item: LibraryItem) => void;
  onCancelRename: () => void;
  onStartRename: (item: LibraryItem) => void;
  onItemPointerDown: (e: React.PointerEvent, item: LibraryItem) => void;
  onItemClick: (e: React.MouseEvent, item: LibraryItem) => void;
  onOpenItem: (item: LibraryItem) => void;
  onItemContextMenu: (e: React.MouseEvent, item: LibraryItem) => void;
  onTransferItem: (item: LibraryItem, copyMode: boolean) => void;
  onFlickItem: (item: LibraryItem) => void;
}

export function LibraryListView({
  t,
  bucket,
  viewMode,
  visibleItems,
  busyPaths,
  renamingPath,
  renameValue,
  activeWorkspaceId,
  targetLabel,
  sortBy,
  sortDir,
  onToggleColumnSort,
  isSelected,
  isItemCut,
  isItemDragged,
  isFolderDropTarget,
  topSpacerPx,
  bottomSpacerPx,
  attachRenameRef,
  onRenameValueChange,
  onCommitRename,
  onCancelRename,
  onStartRename,
  onItemPointerDown,
  onItemClick,
  onOpenItem,
  onItemContextMenu,
  onTransferItem,
  onFlickItem,
}: LibraryListViewProps) {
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
              className="group flex items-center justify-between gap-2.5 px-2.5 h-[28px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor: isFolderDrop
                  ? "var(--accent-soft)"
                  : selected
                  ? "var(--bg-active)"
                  : "transparent",
                outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : isBusy ? 0.55 : 1,
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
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
                    className="h-5 px-1.5 rounded-[2px] border text-[12px] outline-none w-full max-w-[260px]"
                    style={{
                      borderColor: "var(--accent)",
                      backgroundColor: "var(--bg-canvas)",
                      color: "var(--ink-primary)",
                    }}
                  />
                ) : (
                  <span
                    className="text-[12.5px] truncate"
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

              <div
                className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                {activeWorkspaceId && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onTransferItem(item, false)}
                    className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                    style={{ color: "var(--ink-muted)" }}
                    title={`Move into ${targetLabel}`}
                  >
                    <FolderInput className="w-3 h-3 stroke-[1.35]" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onStartRename(item)}
                  className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--ink-muted)" }}
                  title="Rename"
                >
                  <Pencil className="w-3 h-3 stroke-[1.3]" />
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onFlickItem(item)}
                  className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--ink-muted)" }}
                  title="Flick to Ashtray"
                >
                  <Flame className="w-3 h-3 stroke-[1.3]" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <div
        className="sticky top-0 z-10 grid grid-cols-[minmax(180px,1fr)_68px_78px_124px_188px] items-center gap-3 px-4 h-[28px] border-b font-mono-tech text-[9.5px] tracking-[0.08em]"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--rule)",
          color: "var(--ink-faint)",
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleColumnSort("name");
          }}
          className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
        >
          {t.colName} {sortBy === "name" ? (sortDir === "asc" ? "↑" : "↓") : ""}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleColumnSort("type");
          }}
          className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
        >
          {t.colKind} {sortBy === "type" ? (sortDir === "asc" ? "↑" : "↓") : ""}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleColumnSort("size");
          }}
          className="text-right hover:text-[var(--ink-primary)] cursor-pointer truncate"
        >
          {t.colSize} {sortBy === "size" ? (sortDir === "asc" ? "↑" : "↓") : ""}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleColumnSort("modified");
          }}
          className="text-right hidden sm:inline hover:text-[var(--ink-primary)] cursor-pointer truncate"
        >
          {t.colModified} {sortBy === "modified" ? (sortDir === "asc" ? "↑" : "↓") : ""}
        </button>
        <span className="text-right pr-1">ACTIONS</span>
      </div>

      <div
        className="px-2 space-y-[1px]"
        style={{
          paddingTop: 6 + topSpacerPx,
          paddingBottom: 6 + bottomSpacerPx,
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
              className="group grid grid-cols-[minmax(180px,1fr)_68px_78px_124px_188px] items-center gap-3 px-2 h-[36px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor: isFolderDrop
                  ? "var(--accent-soft)"
                  : selected
                  ? "var(--bg-active)"
                  : "transparent",
                outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : isBusy ? 0.55 : 1,
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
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
                    className="h-6 px-1.5 rounded-[2px] border text-[12px] outline-none w-full max-w-[260px]"
                    style={{
                      borderColor: "var(--accent)",
                      backgroundColor: "var(--bg-canvas)",
                      color: "var(--ink-primary)",
                    }}
                  />
                ) : (
                  <span
                    className="text-[12.5px] truncate"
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

              <span
                className="font-mono-tech text-[10px] uppercase truncate"
                style={{ color: "var(--ink-faint)" }}
              >
                {item.ext}
              </span>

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

              <div
                className="flex items-center justify-end gap-0.5 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                {activeWorkspaceId && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onTransferItem(item, false)}
                      className="h-6 px-2 rounded-[2px] border flex items-center gap-1 text-[10px] font-light hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                      style={{
                        borderColor: "var(--rule-strong)",
                        color: "var(--ink-primary)",
                      }}
                      title={`Move into ${targetLabel}`}
                    >
                      <FolderInput className="w-3 h-3 stroke-[1.35]" />
                      <span>Move</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onTransferItem(item, true)}
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                      style={{ color: "var(--ink-muted)" }}
                      title={`Copy into ${targetLabel}`}
                    >
                      <Copy className="w-3 h-3 stroke-[1.3]" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onStartRename(item)}
                  className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--ink-muted)" }}
                  title="Rename"
                >
                  <Pencil className="w-3 h-3 stroke-[1.3]" />
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void openWithDefault(item.path)}
                  className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--ink-muted)" }}
                  title="Open with default app"
                >
                  <ExternalLink className="w-3 h-3 stroke-[1.3]" />
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void revealInExplorer(item.path)}
                  className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--ink-muted)" }}
                  title="Reveal in Windows Explorer"
                >
                  <FolderOpen className="w-3 h-3 stroke-[1.3]" />
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onFlickItem(item)}
                  className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--ink-muted)" }}
                  title="Flick to Ashtray"
                >
                  <Flame className="w-3 h-3 stroke-[1.3]" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
