import { Folder } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { ExplorerViewMode } from "../../core/types";
import type {
  ExplorerSortDir,
  ExplorerSortValue,
} from "../../core/components/ExplorerCommandStrip";
import {
  ImageThumbnailTile,
  VideoThumbnailTile,
} from "../../core/components/ExplorerCommandStrip";
import { FileItemIcon } from "../../core/file-browser";
import type { PcEntry } from "./api";

interface ThisPcDirectoryViewProps {
  t: Dictionary;
  viewMode: ExplorerViewMode;
  loading: boolean;
  totalItemsCount: number;
  visibleItems: PcEntry[];
  isFiltered: boolean;
  sortBy: ExplorerSortValue;
  sortDir: ExplorerSortDir;
  onToggleColumnSort: (col: ExplorerSortValue) => void;
  gridTemplateColumns: string | undefined;
  gridConfig: { minCol: number; previewH: number; iconCls: string };
  topSpacerPx: number;
  bottomSpacerPx: number;
  selectedSet: Set<string>;
  renamingPath: string | null;
  renameDraft: string;
  isEntryCut: (entry: PcEntry) => boolean;
  isEntryDragged: (entry: PcEntry) => boolean;
  isFolderDropTarget: (entry: PcEntry) => boolean;
  attachRenameRef: (entry: PcEntry) => (el: HTMLInputElement | null) => void;
  onRenameDraftChange: (val: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onEntryPointerDown: (e: React.PointerEvent, entry: PcEntry) => void;
  onEntryClick: (e: React.MouseEvent, entry: PcEntry) => void;
  onOpenEntry: (entry: PcEntry) => void;
  onEntryContextMenu: (e: React.MouseEvent, entry: PcEntry) => void;
  onResetFilters: () => void;
}

export function ThisPcDirectoryView({
  t,
  viewMode,
  loading,
  totalItemsCount,
  visibleItems,
  isFiltered,
  sortBy,
  sortDir,
  onToggleColumnSort,
  gridTemplateColumns,
  gridConfig,
  topSpacerPx,
  bottomSpacerPx,
  selectedSet,
  renamingPath,
  renameDraft,
  isEntryCut,
  isEntryDragged,
  isFolderDropTarget,
  attachRenameRef,
  onRenameDraftChange,
  onCommitRename,
  onCancelRename,
  onEntryPointerDown,
  onEntryClick,
  onOpenEntry,
  onEntryContextMenu,
  onResetFilters,
}: ThisPcDirectoryViewProps) {
  if (loading && totalItemsCount === 0) {
    return (
      <div
        className="h-48 flex items-center justify-center font-mono-tech text-[11px]"
        style={{ color: "var(--ink-faint)" }}
      >
        READING DIRECTORY...
      </div>
    );
  }

  if (visibleItems.length === 0) {
    return (
      <div
        className="h-48 flex flex-col items-center justify-center gap-2.5 text-center"
        style={{ color: "var(--ink-faint)" }}
      >
        <Folder className="w-7 h-7 stroke-[1.1]" />
        <div className="font-mono-tech text-[11px]">
          {isFiltered ? "NO MATCHING ITEMS" : "FOLDER IS EMPTY"}
        </div>
        {totalItemsCount > 0 && isFiltered && (
          <button
            type="button"
            onClick={onResetFilters}
            className="h-7 px-3 rounded-[2px] border text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-secondary)" }}
          >
            Reset filters
          </button>
        )}
      </div>
    );
  }

  const renderRenameInput = (entry: PcEntry, inputCls: string) => (
    <form
      className="flex-1 min-w-0"
      onSubmit={(e) => {
        e.preventDefault();
        onCommitRename();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <input
        ref={attachRenameRef(entry)}
        type="text"
        value={renameDraft}
        onChange={(e) => onRenameDraftChange(e.target.value)}
        onBlur={onCommitRename}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onCancelRename();
          }
        }}
        className={inputCls}
        style={{ borderColor: "var(--accent)", color: "var(--ink-primary)" }}
      />
    </form>
  );

  const itemOpacity = (entry: PcEntry) =>
    isEntryDragged(entry) ? 0.42 : isEntryCut(entry) ? 0.48 : entry.isHidden ? 0.65 : 1;

  if (viewMode === "details") {
    return (
      <div className="min-w-0">
        <div
          className="sticky top-0 z-10 grid grid-cols-[minmax(180px,1fr)_72px_92px_132px] items-center gap-3 px-4 h-[28px] border-b font-mono-tech text-[9.5px] tracking-[0.08em]"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleColumnSort("name"); }}
            className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
          >
            {t.colName} {sortBy === "name" ? (sortDir === "asc" ? "↑" : "↓") : ""}
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleColumnSort("type"); }}
            className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
          >
            {t.colKind} {sortBy === "type" ? (sortDir === "asc" ? "↑" : "↓") : ""}
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleColumnSort("size"); }}
            className="text-right hover:text-[var(--ink-primary)] cursor-pointer truncate"
          >
            {t.colSize} {sortBy === "size" ? (sortDir === "asc" ? "↑" : "↓") : ""}
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleColumnSort("modified"); }}
            className="text-right hidden sm:inline hover:text-[var(--ink-primary)] cursor-pointer truncate"
          >
            {t.colModified} {sortBy === "modified" ? (sortDir === "asc" ? "↑" : "↓") : ""}
          </button>
        </div>

        <div
          className="px-2 space-y-[1px]"
          style={{ paddingTop: 6 + topSpacerPx, paddingBottom: 6 + bottomSpacerPx }}
        >
          {visibleItems.map((entry) => {
            const selected = selectedSet.has(entry.path);
            const isFolderDrop = isFolderDropTarget(entry);
            return (
              <div
                key={entry.path}
                data-select-item-id={entry.path}
                data-drop-kind={entry.isDir ? "pc-folder" : undefined}
                data-drop-rel={entry.isDir ? entry.path : undefined}
                onPointerDown={(e) => onEntryPointerDown(e, entry)}
                onClick={(e) => { e.stopPropagation(); onEntryClick(e, entry); }}
                onDoubleClick={(e) => { e.stopPropagation(); onOpenEntry(entry); }}
                onContextMenu={(e) => onEntryContextMenu(e, entry)}
                className="grid grid-cols-[minmax(180px,1fr)_72px_92px_132px] gap-3 px-2 h-[34px] rounded-[2px] items-center cursor-pointer select-none hover:bg-[var(--bg-hover)] transition-colors duration-100"
                style={{
                  backgroundColor: isFolderDrop ? "var(--accent-soft)" : selected ? "var(--bg-active)" : "transparent",
                  outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                  opacity: itemOpacity(entry),
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileItemIcon category={entry.category} className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
                  {renamingPath === entry.path ? (
                    renderRenameInput(entry, "w-full h-6 px-1.5 border rounded-[2px] text-[12px] bg-transparent outline-none")
                  ) : (
                    <span
                      className="text-[12.5px] truncate"
                      style={{ color: "var(--ink-primary)", fontWeight: selected || entry.isDir ? 400 : 300 }}
                      title={entry.name}
                    >
                      {entry.name}
                    </span>
                  )}
                </div>
                <span className="font-mono-tech text-[10px] uppercase truncate" style={{ color: "var(--ink-faint)" }}>
                  {entry.ext}
                </span>
                <span className="font-mono-tech text-[10.5px] font-light text-right tabular-nums truncate" style={{ color: "var(--ink-muted)" }}>
                  {entry.sizeLabel}
                </span>
                <span className="font-mono-tech text-[10px] font-light text-right hidden sm:inline tabular-nums truncate" style={{ color: "var(--ink-faint)" }}>
                  {entry.modified}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (viewMode === "list") {
    return (
      <div
        className="px-3 space-y-[1px]"
        style={{ paddingTop: 10 + topSpacerPx, paddingBottom: 10 + bottomSpacerPx }}
      >
        {visibleItems.map((entry) => {
          const selected = selectedSet.has(entry.path);
          const isFolderDrop = isFolderDropTarget(entry);
          return (
            <div
              key={entry.path}
              data-select-item-id={entry.path}
              data-drop-kind={entry.isDir ? "pc-folder" : undefined}
              data-drop-rel={entry.isDir ? entry.path : undefined}
              onPointerDown={(e) => onEntryPointerDown(e, entry)}
              onClick={(e) => { e.stopPropagation(); onEntryClick(e, entry); }}
              onDoubleClick={(e) => { e.stopPropagation(); onOpenEntry(entry); }}
              onContextMenu={(e) => onEntryContextMenu(e, entry)}
              className="flex items-center gap-2.5 px-2.5 h-[28px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor: isFolderDrop ? "var(--accent-soft)" : selected ? "var(--bg-active)" : "transparent",
                outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                opacity: itemOpacity(entry),
              }}
            >
              <FileItemIcon category={entry.category} className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
              {renamingPath === entry.path ? (
                renderRenameInput(entry, "h-5 px-1.5 border rounded-[2px] text-[12px] bg-transparent outline-none w-full max-w-[280px]")
              ) : (
                <span
                  className="text-[12.5px] truncate"
                  style={{ color: "var(--ink-primary)", fontWeight: selected || entry.isDir ? 400 : 300 }}
                  title={entry.name}
                >
                  {entry.name}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  if (viewMode === "small") {
    return (
      <div
        className="px-3.5 grid gap-1.5"
        style={{
          gridTemplateColumns: gridTemplateColumns ?? "repeat(auto-fill, minmax(170px, 1fr))",
          paddingTop: 14 + topSpacerPx,
          paddingBottom: 14 + bottomSpacerPx,
        }}
      >
        {visibleItems.map((entry) => {
          const selected = selectedSet.has(entry.path);
          const isFolderDrop = isFolderDropTarget(entry);
          return (
            <div
              key={entry.path}
              data-select-item-id={entry.path}
              data-drop-kind={entry.isDir ? "pc-folder" : undefined}
              data-drop-rel={entry.isDir ? entry.path : undefined}
              onPointerDown={(e) => onEntryPointerDown(e, entry)}
              onClick={(e) => { e.stopPropagation(); onEntryClick(e, entry); }}
              onDoubleClick={(e) => { e.stopPropagation(); onOpenEntry(entry); }}
              onContextMenu={(e) => onEntryContextMenu(e, entry)}
              className="flex items-center gap-2 px-2.5 h-[32px] rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                borderColor: isFolderDrop || selected ? "var(--accent)" : "transparent",
                backgroundColor: isFolderDrop ? "var(--accent-soft)" : selected ? "var(--bg-active)" : "transparent",
                opacity: itemOpacity(entry),
              }}
            >
              <FileItemIcon category={entry.category} className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
              {renamingPath === entry.path ? (
                renderRenameInput(entry, "w-full h-5 px-1 border rounded-[2px] text-[11.5px] bg-transparent outline-none")
              ) : (
                <span
                  className="text-[12px] truncate"
                  style={{ color: "var(--ink-primary)", fontWeight: selected ? 400 : 300 }}
                  title={entry.name}
                >
                  {entry.name}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // Medium / Large / Extra Large icon grid
  return (
    <div
      className="px-4 grid gap-3"
      style={{
        gridTemplateColumns: gridTemplateColumns ?? `repeat(auto-fill, minmax(${gridConfig.minCol}px, 1fr))`,
        paddingTop: 16 + topSpacerPx,
        paddingBottom: 16 + bottomSpacerPx,
      }}
    >
      {visibleItems.map((entry) => {
        const selected = selectedSet.has(entry.path);
        const isFolderDrop = isFolderDropTarget(entry);
        const isImage = !entry.isDir && entry.category === "image";
        const isVideo = !entry.isDir && entry.category === "video";
        return (
          <div
            key={entry.path}
            data-select-item-id={entry.path}
            data-drop-kind={entry.isDir ? "pc-folder" : undefined}
            data-drop-rel={entry.isDir ? entry.path : undefined}
            onPointerDown={(e) => onEntryPointerDown(e, entry)}
            onClick={(e) => { e.stopPropagation(); onEntryClick(e, entry); }}
            onDoubleClick={(e) => { e.stopPropagation(); onOpenEntry(entry); }}
            onContextMenu={(e) => onEntryContextMenu(e, entry)}
            className="rounded-[3px] border flex flex-col cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)] overflow-hidden"
            style={{
              borderColor: isFolderDrop || selected ? "var(--accent)" : "var(--rule)",
              backgroundColor: isFolderDrop ? "var(--accent-soft)" : selected ? "var(--bg-active)" : "var(--bg-elevated)",
              opacity: itemOpacity(entry),
            }}
          >
            <div
              className="relative flex items-center justify-center overflow-hidden"
              style={{ height: gridConfig.previewH, backgroundColor: "var(--bg-surface)" }}
            >
              {isImage ? (
                <ImageThumbnailTile item={entry} iconCls={gridConfig.iconCls} />
              ) : isVideo ? (
                <VideoThumbnailTile item={entry} iconCls={gridConfig.iconCls} />
              ) : (
                <>
                  <span className="absolute top-1.5 left-2 font-mono-tech text-[9px] uppercase" style={{ color: "var(--ink-faint)" }}>
                    {entry.ext}
                  </span>
                  <FileItemIcon category={entry.category} className={gridConfig.iconCls} />
                </>
              )}
            </div>
            <div className={viewMode === "medium" ? "px-2 py-1.5" : "px-2.5 py-2"}>
              {renamingPath === entry.path ? (
                renderRenameInput(entry, "w-full px-1 py-0.5 border rounded-[2px] text-[11px] bg-transparent outline-none")
              ) : (
                <>
                  <div
                    className={viewMode === "medium" ? "text-[11px] font-light truncate text-center" : "text-[12px] font-light truncate"}
                    style={{ color: "var(--ink-primary)" }}
                    title={entry.name}
                  >
                    {entry.name}
                  </div>
                  {viewMode !== "medium" && (
                    <div className="flex items-center justify-between text-[10px] mt-0.5">
                      <span className="font-mono-tech" style={{ color: "var(--ink-muted)" }}>{entry.sizeLabel}</span>
                      <span className="font-mono-tech uppercase truncate max-w-[60px]" style={{ color: "var(--ink-faint)" }}>{entry.ext}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
