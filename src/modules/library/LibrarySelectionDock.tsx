import { Copy, Flame, FolderInput, Pencil, Scissors } from "lucide-react";
import { FloatingSelectionDock } from "../../core/components/ExplorerCommandStrip";
import type { LibraryItem } from "../../core/types";

interface LibrarySelectionDockProps {
  selectedItems: LibraryItem[];
  totalCount: number;
  activeWorkspaceId: string;
  busy: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onTransfer: (items: LibraryItem[], copyMode: boolean) => void;
  onCopyOrCut: (items: LibraryItem[], mode: "copy" | "cut") => void;
  onRenameSingle: (item: LibraryItem) => void;
  onBatchRename: (items: LibraryItem[]) => void;
  onFlickToAshtray: (items: LibraryItem[]) => void;
}

export function LibrarySelectionDock({
  selectedItems,
  totalCount,
  activeWorkspaceId,
  busy,
  onSelectAll,
  onClear,
  onTransfer,
  onCopyOrCut,
  onRenameSingle,
  onBatchRename,
  onFlickToAshtray,
}: LibrarySelectionDockProps) {
  return (
    <FloatingSelectionDock
      count={selectedItems.length}
      totalCount={totalCount}
      onSelectAll={onSelectAll}
      onClear={onClear}
    >
      {activeWorkspaceId && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => onTransfer(selectedItems, false)}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-normal cursor-pointer disabled:opacity-50"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <FolderInput className="w-3 h-3 stroke-[1.4]" />
            <span>Move to Workspace</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onTransfer(selectedItems, true)}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-primary)",
            }}
          >
            <Copy className="w-3 h-3 stroke-[1.35]" />
            <span>Copy</span>
          </button>
        </>
      )}
      <button
        type="button"
        onClick={() => onCopyOrCut(selectedItems, "copy")}
        className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-secondary)",
        }}
        title="Copy (Ctrl+C)"
      >
        <Copy className="w-3 h-3 stroke-[1.35]" />
      </button>
      <button
        type="button"
        onClick={() => onCopyOrCut(selectedItems, "cut")}
        className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-secondary)",
        }}
        title="Cut (Ctrl+X)"
      >
        <Scissors className="w-3 h-3 stroke-[1.35]" />
      </button>
      {selectedItems.length === 1 ? (
        <button
          type="button"
          onClick={() => onRenameSingle(selectedItems[0])}
          className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-secondary)",
          }}
          title="Rename (F2)"
        >
          <Pencil className="w-3 h-3 stroke-[1.35]" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onBatchRename(selectedItems)}
          className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-secondary)",
          }}
          title="Batch Rename (Ctrl+Shift+R)"
        >
          <Pencil className="w-3 h-3 stroke-[1.35]" />
          <span>Batch Rename</span>
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => onFlickToAshtray(selectedItems)}
        className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
        style={{
          borderColor: "var(--rule-strong)",
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-secondary)",
        }}
        title="Flick to Ashtray (Delete)"
      >
        <Flame className="w-3 h-3 stroke-[1.35]" />
        <span>Ashtray</span>
      </button>
    </FloatingSelectionDock>
  );
}
