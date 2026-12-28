import type { RefObject } from "react";
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FolderInput,
  Pencil,
  Scissors,
  Trash2,
} from "lucide-react";
import { FloatingSelectionDock } from "../../core/components/ExplorerCommandStrip";
import type { LibraryBucket } from "../../core/types";
import type { PcEntry } from "./api";
import { LIBRARY_BUCKETS } from "./helpers";

interface ThisPcSelectionDockProps {
  selectedItems: PcEntry[];
  totalCount: number;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  busy: boolean;
  confirmTrash: boolean;
  libMenuOpen: boolean;
  libMenuRef: RefObject<HTMLDivElement | null>;
  onSelectAll: () => void;
  onClear: () => void;
  onOpenEntry: (entry: PcEntry) => void;
  onTransferToWorkspace: (targets: PcEntry[], copyMode: boolean) => void;
  onTransferToLibrary: (targets: PcEntry[], bucket: LibraryBucket | null, copyMode: boolean) => void;
  onToggleLibMenu: () => void;
  onCopyOrCut: (targets: PcEntry[], mode: "copy" | "cut") => void;
  onStartRename: (entry: PcEntry) => void;
  onBatchRename: (entries: PcEntry[]) => void;
  onSetConfirmTrash: (val: boolean) => void;
  onConfirmTrash: () => void;
}

export function ThisPcSelectionDock({
  selectedItems,
  totalCount,
  activeWorkspaceId,
  activeWorkspaceName,
  busy,
  confirmTrash,
  libMenuOpen,
  libMenuRef,
  onSelectAll,
  onClear,
  onOpenEntry,
  onTransferToWorkspace,
  onTransferToLibrary,
  onToggleLibMenu,
  onCopyOrCut,
  onStartRename,
  onBatchRename,
  onSetConfirmTrash,
  onConfirmTrash,
}: ThisPcSelectionDockProps) {
  const anySortableToLibrary = selectedItems.some((it) => Boolean(it.libraryBucket));

  return (
    <FloatingSelectionDock
      count={selectedItems.length}
      totalCount={totalCount}
      onSelectAll={onSelectAll}
      onClear={onClear}
      bottomClassName="bottom-10"
    >
      {selectedItems.length === 1 && !selectedItems[0].isDir && (
        <button
          type="button"
          onClick={() => onOpenEntry(selectedItems[0])}
          className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-primary)",
          }}
        >
          <ExternalLink className="w-3 h-3 stroke-[1.35]" />
          <span>Open</span>
        </button>
      )}

      {activeWorkspaceId && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => onTransferToWorkspace(selectedItems, false)}
            className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal disabled:opacity-40 cursor-pointer"
            style={{ backgroundColor: "var(--accent)", color: "var(--bg-canvas)" }}
            title={`Move into workspace "${activeWorkspaceName}"`}
          >
            <FolderInput className="w-3 h-3 stroke-[1.4]" />
            <span>Move → {activeWorkspaceName}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onTransferToWorkspace(selectedItems, true)}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-primary)",
            }}
            title={`Copy into workspace "${activeWorkspaceName}"`}
          >
            <Copy className="w-3 h-3 stroke-[1.35]" />
            <span>Copy → WS</span>
          </button>
        </>
      )}

      <div ref={libMenuRef} className="relative">
        <div className="flex items-center">
          {anySortableToLibrary && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onTransferToLibrary(selectedItems, null, false)}
              className="h-7 px-2.5 rounded-l-[2px] border border-r-0 flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-primary)",
              }}
              title="Auto-route files into Aterves Library (Documents / Pictures / Audio / Videos)"
            >
              <BookOpen className="w-3 h-3 stroke-[1.35]" style={{ color: "var(--accent)" }} />
              <span>Move → Library</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onToggleLibMenu}
            className={`h-7 px-2 border flex items-center gap-1 text-[10.5px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer ${
              anySortableToLibrary ? "rounded-r-[2px]" : "rounded-[2px]"
            }`}
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-secondary)",
            }}
            title="Choose a specific Library bucket"
          >
            {!anySortableToLibrary && (
              <>
                <BookOpen className="w-3 h-3 stroke-[1.35]" style={{ color: "var(--accent)" }} />
                <span>Library</span>
              </>
            )}
            <span>▴</span>
          </button>
        </div>

        {libMenuOpen && (
          <div
            className="absolute right-0 bottom-[calc(100%+6px)] w-44 border rounded-[2px] py-1 z-40 backdrop-blur-xl shadow-[0_10px_28px_rgba(0,0,0,0.28)]"
            style={{
              backgroundColor: "var(--bg-glass)",
              borderColor: "var(--rule-strong)",
            }}
          >
            <div
              className="px-2.5 py-1 font-mono-tech text-[9.5px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-faint)" }}
            >
              Move to bucket
            </div>
            {LIBRARY_BUCKETS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onTransferToLibrary(selectedItems, b.id, false)}
                className="w-full px-2.5 py-1.5 text-left text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-primary)" }}
              >
                Library / {b.label}
              </button>
            ))}
          </div>
        )}
      </div>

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
          onClick={() => onStartRename(selectedItems[0])}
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

      {confirmTrash ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={onConfirmTrash}
            className="h-7 px-2.5 rounded-[2px] flex items-center gap-1 text-[10.5px] font-mono-tech cursor-pointer"
            style={{ backgroundColor: "var(--accent)", color: "var(--bg-canvas)" }}
          >
            <Check className="w-3 h-3" />
            <span>RECYCLE BIN ({selectedItems.length})</span>
          </button>
          <button
            type="button"
            onClick={() => onSetConfirmTrash(false)}
            className="h-7 px-2 rounded-[2px] border text-[10.5px] cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-muted)",
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onSetConfirmTrash(true)}
          className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-secondary)",
          }}
          title="Send to Windows Recycle Bin (Delete)"
        >
          <Trash2 className="w-3 h-3 stroke-[1.35]" />
          <span>Recycle Bin</span>
        </button>
      )}
    </FloatingSelectionDock>
  );
}
