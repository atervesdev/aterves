import { useEffect } from "react";
import {
  computeArrowDelta,
  isTextInputTarget,
  type ArrowDirectionKey,
} from "./fileBrowserHelpers";

export interface UseFileBrowserShortcutsOptions {
  /** Whether the pane is active and no blocking modal is open. */
  enabled: boolean;
  /** Ordered list of selectable item keys in the current view. */
  orderedKeys: string[];
  /** Number of currently selected items. */
  selectedCount: number;
  /** Whether a grid layout is active (enables Left/Right arrows and multi-column Up/Down). */
  isGrid?: boolean;
  /** Number of columns in the current grid layout (defaults to 1). */
  gridColumns?: number;
  /** Whether a parent directory exists for Backspace navigation. */
  canNavigateUp?: boolean;
  /** Whether clipboard paste is currently available. */
  canPaste?: boolean;
  /** Whether a cut clipboard session can be cancelled on Escape. */
  hasCutClipboard?: boolean;

  /** Ctrl+L — focus address bar (fires even while inside an input). */
  onFocusAddressBar?: () => void;
  /** Alt+ArrowLeft — navigate backward in history (fires even while inside an input). */
  onHistoryBack?: () => void;
  /** Alt+ArrowRight — navigate forward in history (fires even while inside an input). */
  onHistoryForward?: () => void;

  /** Ctrl+A — select all items. */
  onSelectAll?: (orderedKeys: string[]) => void;
  /** Ctrl+C — copy selected items. */
  onCopy?: () => void;
  /** Ctrl+X — cut selected items. */
  onCut?: () => void;
  /** Ctrl+V — paste clipboard items. */
  onPaste?: () => void;
  /** Ctrl+Shift+C — copy selected item path(s) or current directory path. */
  onCopyPath?: () => void;
  /** Ctrl+Shift+R — open batch rename modal. */
  onBatchRename?: () => void;
  /** Ctrl+N — create new file. */
  onNewFile?: () => void;
  /** Ctrl+Shift+N — create new folder. */
  onNewFolder?: () => void;
  /** Alt+R — reveal selected item or current directory in OS Explorer. */
  onRevealInExplorer?: () => void;
  /** Alt+T — open selected item or current directory in terminal. */
  onOpenInTerminal?: () => void;
  /** Backspace — navigate to parent directory. */
  onNavigateUp?: () => void;
  /** Arrow navigation handler receiving computed delta and Shift extend flag. */
  onNavigateArrow?: (delta: number, extendRange: boolean) => void;
  /** Enter — open the single selected item. */
  onOpenSelected?: () => void;
  /** F2 — rename single item (or batch rename when 2+ items selected). */
  onRename?: () => void;
  /** Delete — trash / flick selected items to Ashtray. */
  onDelete?: () => void;
  /**
   * Escape — return `true` if a pane-local transient state (context menu, inline rename,
   * confirm prompt, etc.) was dismissed; otherwise falls back to `onClearSelection` / `onCancelCut`.
   */
  onEscape?: () => boolean;
  onClearSelection?: () => void;
  onCancelCut?: () => void;
}

/**
 * Unified keyboard navigation and file-action shortcut hook for file browser panes
 * (This PC, Library, Downloads, Ashtray).
 */
export function useFileBrowserShortcuts({
  enabled,
  orderedKeys,
  selectedCount,
  isGrid = false,
  gridColumns = 1,
  canNavigateUp = false,
  canPaste = false,
  hasCutClipboard = false,
  onFocusAddressBar,
  onHistoryBack,
  onHistoryForward,
  onSelectAll,
  onCopy,
  onCut,
  onPaste,
  onCopyPath,
  onBatchRename,
  onNewFile,
  onNewFolder,
  onRevealInExplorer,
  onOpenInTerminal,
  onNavigateUp,
  onNavigateArrow,
  onOpenSelected,
  onRename,
  onDelete,
  onEscape,
  onClearSelection,
  onCancelCut,
}: UseFileBrowserShortcutsOptions) {
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();

      // Address bar focus & browser history shortcuts work even from inputs
      if (onFocusAddressBar && mod && !e.shiftKey && !e.altKey && keyLower === "l") {
        e.preventDefault();
        onFocusAddressBar();
        return;
      }
      if (onHistoryBack && e.altKey && !mod && !e.shiftKey && e.key === "ArrowLeft") {
        e.preventDefault();
        onHistoryBack();
        return;
      }
      if (onHistoryForward && e.altKey && !mod && !e.shiftKey && e.key === "ArrowRight") {
        e.preventDefault();
        onHistoryForward();
        return;
      }

      if (isTextInputTarget(e.target)) return;

      // Ctrl+A: Select all
      if (onSelectAll && mod && !e.shiftKey && !e.altKey && keyLower === "a") {
        if (orderedKeys.length > 0) {
          e.preventDefault();
          onSelectAll(orderedKeys);
        }
        return;
      }

      // Ctrl+Shift+C: Copy path(s)
      if (onCopyPath && mod && e.shiftKey && !e.altKey && keyLower === "c") {
        e.preventDefault();
        onCopyPath();
        return;
      }

      // Ctrl+C: Copy selected
      if (onCopy && mod && !e.shiftKey && !e.altKey && keyLower === "c") {
        if (selectedCount > 0) {
          e.preventDefault();
          onCopy();
        }
        return;
      }

      // Ctrl+X: Cut selected
      if (onCut && mod && !e.shiftKey && !e.altKey && keyLower === "x") {
        if (selectedCount > 0) {
          e.preventDefault();
          onCut();
        }
        return;
      }

      // Ctrl+V: Paste from unified clipboard
      if (onPaste && mod && !e.shiftKey && !e.altKey && keyLower === "v") {
        if (canPaste) {
          e.preventDefault();
          onPaste();
        }
        return;
      }

      // Ctrl+Shift+R: Batch Rename
      if (onBatchRename && mod && e.shiftKey && !e.altKey && keyLower === "r") {
        e.preventDefault();
        onBatchRename();
        return;
      }

      // Ctrl+N / Ctrl+Shift+N: New File / New Folder
      if (mod && !e.altKey && keyLower === "n") {
        if (e.shiftKey && onNewFolder) {
          e.preventDefault();
          onNewFolder();
          return;
        }
        if (!e.shiftKey && onNewFile) {
          e.preventDefault();
          onNewFile();
          return;
        }
      }

      // Alt+R: Reveal in OS Explorer
      if (onRevealInExplorer && e.altKey && !mod && !e.shiftKey && keyLower === "r") {
        e.preventDefault();
        onRevealInExplorer();
        return;
      }

      // Alt+T: Open in Terminal
      if (onOpenInTerminal && e.altKey && !mod && !e.shiftKey && keyLower === "t") {
        e.preventDefault();
        onOpenInTerminal();
        return;
      }

      // Backspace: Up to parent folder
      if (onNavigateUp && canNavigateUp && e.key === "Backspace" && !mod && !e.altKey) {
        e.preventDefault();
        onNavigateUp();
        return;
      }

      // Arrow navigation (Up/Down + Left/Right in grid views)
      const isArrowKey =
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        (isGrid && (e.key === "ArrowLeft" || e.key === "ArrowRight"));

      if (
        onNavigateArrow &&
        isArrowKey &&
        !mod &&
        !e.altKey &&
        orderedKeys.length > 0
      ) {
        e.preventDefault();
        const delta = computeArrowDelta(
          e.key as ArrowDirectionKey,
          isGrid,
          gridColumns
        );
        onNavigateArrow(delta, e.shiftKey);
        return;
      }

      // Enter: Open single selected item
      if (
        onOpenSelected &&
        e.key === "Enter" &&
        !mod &&
        !e.altKey &&
        selectedCount === 1
      ) {
        e.preventDefault();
        onOpenSelected();
        return;
      }

      // F2: Rename (or Batch Rename when 2+ selected)
      if (onRename && e.key === "F2" && selectedCount > 0) {
        e.preventDefault();
        onRename();
        return;
      }

      // Delete: Trash / Flick to Ashtray
      if (onDelete && e.key === "Delete" && selectedCount > 0) {
        e.preventDefault();
        onDelete();
        return;
      }

      // Escape: dismiss transient overlays -> clear selection -> cancel cut
      if (e.key === "Escape") {
        if (onEscape?.()) return;
        if (selectedCount > 0 && onClearSelection) {
          onClearSelection();
        } else if (hasCutClipboard && onCancelCut) {
          onCancelCut();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    enabled,
    orderedKeys,
    selectedCount,
    isGrid,
    gridColumns,
    canNavigateUp,
    canPaste,
    hasCutClipboard,
    onFocusAddressBar,
    onHistoryBack,
    onHistoryForward,
    onSelectAll,
    onCopy,
    onCut,
    onPaste,
    onCopyPath,
    onBatchRename,
    onNewFile,
    onNewFolder,
    onRevealInExplorer,
    onOpenInTerminal,
    onNavigateUp,
    onNavigateArrow,
    onOpenSelected,
    onRename,
    onDelete,
    onEscape,
    onClearSelection,
    onCancelCut,
  ]);
}
