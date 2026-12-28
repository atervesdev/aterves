import { useMemo } from "react";
import { X } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type {
  BackgroundJob,
  DragSourceKind,
  DragState,
  FileClipboardState,
  LibraryBucket,
  WorkspaceItem,
} from "../../core/types";
import type { DragStartMeta } from "../../core/hooks/useDragAndDrop";
import {
  BASE_FILTER_OPTIONS,
  ExplorerCommandStrip,
} from "../../core/components/ExplorerCommandStrip";
import { ContextMenu } from "../../core/components/ContextMenu";
import { FileConflictModal } from "../../core/components/FileConflictModal";
import { InlineNewFolderRow, useFileBrowserShortcuts } from "../../core/file-browser";
import { openInTerminal, revealInExplorer } from "../explorer/api";
import { BatchRenameModal } from "../explorer/BatchRenameModal";
import { NewFileModal } from "../quick-create/NewFileModal";
import { batchRenamePcItems } from "./api";
import { toPseudoWorkspaceItem } from "./helpers";
import { ThisPcAddressBar } from "./ThisPcAddressBar";
import {
  buildThisPcContextMenuActions,
  runThisPcContextAction,
} from "./ThisPcContextMenu";
import { ThisPcDirectoryView } from "./ThisPcDirectoryView";
import { ThisPcOverviewView } from "./ThisPcOverviewView";
import { ThisPcSelectionDock } from "./ThisPcSelectionDock";
import { useThisPcController } from "./useThisPcController";

interface ThisPcPaneProps {
  t: Dictionary;
  bilingual: boolean;
  revision?: number;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  activeRelDir: string;
  fileClipboard: FileClipboardState | null;
  onCopyItemsToClipboard: (
    items: WorkspaceItem[],
    mode: "copy" | "cut",
    sourceMeta?: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  onClearFileClipboard: () => void;
  dragState: DragState | null;
  onStartDrag: (
    item: WorkspaceItem,
    e: React.PointerEvent,
    draggedItems?: WorkspaceItem[],
    meta?: DragStartMeta
  ) => void;
  onMoveToVault?: (items: WorkspaceItem[], copyMode?: boolean) => void;
  onWorkspaceMutated: () => Promise<void>;
  onLibraryMutated: () => void;
  onOpenInAterves: (item: WorkspaceItem) => void;
  onDossierSelectionChange?: (item: WorkspaceItem | null) => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onReportJob?: (job: BackgroundJob) => void;
  isActive?: boolean;
}

export function ThisPcPane(props: ThisPcPaneProps) {
  const {
    t,
    bilingual,
    revision = 0,
    activeWorkspaceId,
    activeWorkspaceName,
    activeRelDir,
    fileClipboard,
    onClearFileClipboard,
    onMoveToVault,
    inspectorOpen,
    onToggleInspector,
    onReportJob,
    isActive = true,
  } = props;

  const ctrl = useThisPcController({ ...props, revision, isActive });

  useFileBrowserShortcuts({
    enabled:
      isActive &&
      !ctrl.newFileModalOpen &&
      !ctrl.batchRenameEntries &&
      !ctrl.conflictPrompt,
    orderedKeys: ctrl.orderedPaths,
    selectedCount: ctrl.selectedItems.length,
    isGrid: ctrl.isIconGrid || ctrl.display.viewMode === "small",
    gridColumns: ctrl.isIconGrid ? ctrl.vGrid.columns : 1,
    canNavigateUp: Boolean(ctrl.currentPath),
    canPaste: Boolean(ctrl.currentPath && fileClipboard && fileClipboard.items.length > 0),
    hasCutClipboard: fileClipboard?.mode === "cut",
    onFocusAddressBar: () => {
      ctrl.setAddressDraft(ctrl.currentPath ?? "");
      ctrl.setEditingAddress(true);
      window.setTimeout(() => ctrl.addressInputRef.current?.select(), 20);
    },
    onHistoryBack: ctrl.goBack,
    onHistoryForward: ctrl.goForward,
    onNavigateUp: ctrl.goUp,
    onSelectAll: (keys) => {
      if (ctrl.currentPath) ctrl.selection.selectAll(keys);
    },
    onCopyPath: () => {
      if (!ctrl.currentPath) return;
      const text =
        ctrl.selectedItems.length > 0
          ? ctrl.selectedItems.map((it) => it.path).join("\n")
          : ctrl.currentPath;
      void navigator.clipboard?.writeText(text);
      ctrl.flashNotice(
        ctrl.selectedItems.length > 1 ? `Copied ${ctrl.selectedItems.length} paths` : "Copied path"
      );
    },
    onCopy: () => ctrl.handleCopyOrCutSelected(ctrl.selectedItems, "copy"),
    onCut: () => ctrl.handleCopyOrCutSelected(ctrl.selectedItems, "cut"),
    onPaste: () => void ctrl.handlePasteClipboard(),
    onBatchRename: () => {
      if (!ctrl.currentPath) return;
      const list = ctrl.selectedItems.length > 0 ? ctrl.selectedItems : ctrl.filteredItems;
      if (list.length > 0) ctrl.setBatchRenameEntries(list);
    },
    onNewFile: () => {
      if (ctrl.currentPath) ctrl.setNewFileModalOpen(true);
    },
    onNewFolder: () => {
      if (ctrl.currentPath) {
        ctrl.setCreatingFolder(true);
        ctrl.setNewFolderName("");
      }
    },
    onRevealInExplorer: () => {
      if (!ctrl.currentPath) return;
      void revealInExplorer(ctrl.selectedItems[0]?.path ?? ctrl.currentPath);
    },
    onOpenInTerminal: () => {
      if (!ctrl.currentPath) return;
      void openInTerminal(ctrl.selectedItems[0]?.path ?? ctrl.currentPath);
    },
    onNavigateArrow: (delta, extend) => {
      if (ctrl.currentPath) ctrl.selection.navigateByDelta(ctrl.orderedPaths, delta, extend);
    },
    onOpenSelected: () => {
      if (ctrl.selectedItems.length === 1) ctrl.openEntry(ctrl.selectedItems[0]);
    },
    onRename: () => {
      if (ctrl.selectedItems.length > 1) ctrl.setBatchRenameEntries(ctrl.selectedItems);
      else if (ctrl.selectedItems.length === 1) {
        ctrl.setRenamingPath(ctrl.selectedItems[0].path);
        ctrl.setRenameDraft(ctrl.selectedItems[0].name);
      }
    },
    onDelete: () => ctrl.setConfirmTrash(true),
    onEscape: () => {
      if (ctrl.contextMenu) { ctrl.setContextMenu(null); return true; }
      if (ctrl.confirmTrash) { ctrl.setConfirmTrash(false); return true; }
      if (ctrl.renamingPath) { ctrl.setRenamingPath(null); return true; }
      if (ctrl.creatingFolder) { ctrl.setCreatingFolder(false); return true; }
      if (ctrl.libMenuOpen) { ctrl.setLibMenuOpen(false); return true; }
      return false;
    },
    onClearSelection: ctrl.selection.clearSelection,
    onCancelCut: () => {
      onClearFileClipboard();
      ctrl.flashNotice("Cancelled cut");
    },
  });

  const contextMenuActions = useMemo(
    () =>
      ctrl.contextMenu
        ? buildThisPcContextMenuActions({
            ctxEntry: ctrl.contextMenu.entry,
            currentPath: ctrl.currentPath,
            selectedSet: ctrl.selection.selectedSet,
            selectedItems: ctrl.selectedItems,
            fileClipboard,
            activeWorkspaceId,
            activeWorkspaceName,
            hasMoveToVault: Boolean(onMoveToVault),
          })
        : [],
    [
      activeWorkspaceId,
      activeWorkspaceName,
      ctrl.contextMenu,
      ctrl.currentPath,
      ctrl.selectedItems,
      ctrl.selection.selectedSet,
      fileClipboard,
      onMoveToVault,
    ]
  );

  return (
    <div
      className="relative flex-1 min-h-0 flex flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <ThisPcAddressBar
        t={t}
        bilingual={bilingual}
        currentPath={ctrl.currentPath}
        snapshot={ctrl.snapshot}
        historyIdx={ctrl.historyIdx}
        historyLength={ctrl.history.length}
        editingAddress={ctrl.editingAddress}
        addressDraft={ctrl.addressDraft}
        addressInputRef={ctrl.addressInputRef}
        query={ctrl.query}
        showHidden={ctrl.showHidden}
        isCurrentPinned={ctrl.isCurrentPinned}
        copiedPath={ctrl.copiedPath}
        loading={ctrl.loading}
        busy={ctrl.busy}
        inspectorOpen={inspectorOpen}
        fileClipboard={fileClipboard}
        onGoBack={ctrl.goBack}
        onGoForward={ctrl.goForward}
        onGoUp={ctrl.goUp}
        onNavigateTo={ctrl.navigateTo}
        onStartEditAddress={() => {
          ctrl.setAddressDraft(ctrl.currentPath ?? "");
          ctrl.setEditingAddress(true);
        }}
        onCancelEditAddress={() => ctrl.setEditingAddress(false)}
        onAddressDraftChange={ctrl.setAddressDraft}
        onToggleInspector={onToggleInspector}
        onQueryChange={ctrl.setQuery}
        onToggleShowHidden={() => ctrl.setShowHidden((v) => !v)}
        onTogglePinCurrent={() => void ctrl.handleTogglePinCurrent()}
        onCopyCurrentPath={ctrl.handleCopyCurrentPath}
        onNewFile={() => ctrl.setNewFileModalOpen(true)}
        onToggleCreatingFolder={() => {
          ctrl.setCreatingFolder((v) => !v);
          ctrl.setNewFolderName("");
        }}
        onPaste={() => void ctrl.handlePasteClipboard()}
        onRefresh={() => void ctrl.loadCurrent(ctrl.currentPath, ctrl.showHidden)}
      />

      {ctrl.currentPath && (
        <ExplorerCommandStrip
          filterValue={ctrl.display.categoryFilter}
          onFilterChange={ctrl.display.setCategoryFilter}
          filterOptions={BASE_FILTER_OPTIONS}
          sortBy={ctrl.display.sortBy}
          onSortByChange={ctrl.display.setSortBy}
          sortDir={ctrl.display.sortDir}
          onToggleSortDir={ctrl.display.toggleSortDir}
          viewMode={ctrl.display.viewMode}
          onViewModeChange={ctrl.display.setViewMode}
          filteredCount={ctrl.filteredItems.length}
          totalCount={ctrl.items.length}
          isFiltered={ctrl.isFiltered}
        />
      )}

      {ctrl.creatingFolder && ctrl.currentPath && (
        <InlineNewFolderRow
          value={ctrl.newFolderName}
          onChange={ctrl.setNewFolderName}
          onSubmit={() => void ctrl.handleCreateFolder()}
          onCancel={() => ctrl.setCreatingFolder(false)}
          disabled={ctrl.busy}
        />
      )}

      {(ctrl.statusNotice || ctrl.errorMsg) && (
        <div
          className="shrink-0 px-4 py-1.5 border-b font-mono-tech text-[10.5px] flex items-center justify-between gap-2"
          style={{
            borderColor: ctrl.errorMsg ? "var(--accent)" : "var(--rule)",
            backgroundColor: ctrl.errorMsg ? "var(--accent-soft)" : "var(--bg-surface)",
            color: ctrl.errorMsg ? "var(--accent)" : "var(--ink-secondary)",
          }}
        >
          <span className="truncate">{ctrl.errorMsg || ctrl.statusNotice}</span>
          <button
            type="button"
            onClick={() => {
              ctrl.setErrorMsg(null);
              ctrl.setStatusNotice(null);
            }}
            className="cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      <div
        ref={ctrl.containerRef}
        className={`flex-1 min-h-0 overflow-y-auto select-none relative ${
          !ctrl.currentPath ? "px-5 py-4" : "pb-20"
        }`}
        onPointerDown={ctrl.marquee.handleContainerPointerDown}
        onClick={() => {
          if (ctrl.currentPath) ctrl.marquee.handleContainerClick();
        }}
        onContextMenu={(e) => {
          if (!ctrl.currentPath) return;
          e.preventDefault();
          e.stopPropagation();
          ctrl.selection.clearSelection();
          ctrl.setContextMenu({ x: e.clientX, y: e.clientY, entry: null });
        }}
      >
        {!ctrl.currentPath ? (
          <ThisPcOverviewView
            overview={ctrl.overview}
            bilingual={bilingual}
            onNavigateTo={ctrl.navigateTo}
            onUnpin={(p) => void ctrl.handleUnpin(p)}
          />
        ) : (
          <ThisPcDirectoryView
            t={t}
            viewMode={ctrl.display.viewMode}
            loading={ctrl.loading}
            totalItemsCount={ctrl.items.length}
            visibleItems={ctrl.visibleItems}
            isFiltered={ctrl.isFiltered}
            sortBy={ctrl.display.sortBy}
            sortDir={ctrl.display.sortDir}
            onToggleColumnSort={ctrl.display.toggleColumnSort}
            gridTemplateColumns={ctrl.vGrid.gridTemplateColumns}
            gridConfig={ctrl.gridConfig}
            topSpacerPx={ctrl.vGrid.topSpacerPx}
            bottomSpacerPx={ctrl.vGrid.bottomSpacerPx}
            selectedSet={ctrl.selection.selectedSet}
            renamingPath={ctrl.renamingPath}
            renameDraft={ctrl.renameDraft}
            isEntryCut={ctrl.isEntryCut}
            isEntryDragged={ctrl.isEntryDragged}
            isFolderDropTarget={ctrl.isFolderDropTarget}
            attachRenameRef={ctrl.attachRenameRef}
            onRenameDraftChange={ctrl.setRenameDraft}
            onCommitRename={() => void ctrl.handleCommitRename()}
            onCancelRename={() => ctrl.setRenamingPath(null)}
            onEntryPointerDown={ctrl.handleEntryPointerDown}
            onEntryClick={(e, entry) => ctrl.selection.handleItemClick(entry.path, ctrl.orderedPaths, e)}
            onOpenEntry={ctrl.openEntry}
            onEntryContextMenu={ctrl.handleEntryContextMenu}
            onResetFilters={() => {
              ctrl.setQuery("");
              ctrl.display.setCategoryFilter("all");
            }}
          />
        )}
      </div>

      {ctrl.currentPath && (
        <ThisPcSelectionDock
          selectedItems={ctrl.selectedItems}
          totalCount={ctrl.filteredItems.length}
          activeWorkspaceId={activeWorkspaceId}
          activeWorkspaceName={activeWorkspaceName}
          busy={ctrl.busy}
          confirmTrash={ctrl.confirmTrash}
          libMenuOpen={ctrl.libMenuOpen}
          libMenuRef={ctrl.libMenuRef}
          onSelectAll={() => ctrl.selection.selectAll(ctrl.orderedPaths)}
          onClear={ctrl.selection.clearSelection}
          onOpenEntry={ctrl.openEntry}
          onTransferToWorkspace={(items, copyMode) => void ctrl.handleTransferToWorkspace(items, copyMode)}
          onTransferToLibrary={(items, bucket, copyMode) => void ctrl.handleTransferToLibrary(items, bucket, copyMode)}
          onToggleLibMenu={() => ctrl.setLibMenuOpen((v) => !v)}
          onCopyOrCut={ctrl.handleCopyOrCutSelected}
          onStartRename={(entry) => {
            ctrl.setRenamingPath(entry.path);
            ctrl.setRenameDraft(entry.name);
          }}
          onBatchRename={(entries) => ctrl.setBatchRenameEntries(entries)}
          onSetConfirmTrash={ctrl.setConfirmTrash}
          onConfirmTrash={() => void ctrl.handleTrashSelected()}
        />
      )}

      <div
        className="shrink-0 h-7 px-4 border-t flex items-center justify-between font-mono-tech text-[10px]"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-faint)",
        }}
      >
        <span className="truncate">
          {ctrl.currentPath
            ? `${ctrl.filteredItems.length} ITEMS${
                ctrl.snapshot?.skippedUnreadable
                  ? ` · ${ctrl.snapshot.skippedUnreadable} PROTECTED SKIPPED`
                  : ""
              }`
            : `${ctrl.overview?.drives.length ?? 0} DRIVES · NON-INDEXED OS VIEW`}
        </span>
        <span className="shrink-0">
          {fileClipboard && fileClipboard.items.length > 0
            ? `CLIPBOARD: ${fileClipboard.items.length} (${fileClipboard.mode.toUpperCase()})`
            : "DELETE → WINDOWS RECYCLE BIN"}
        </span>
      </div>

      {ctrl.marquee.marqueeRect && (
        <div
          className="fixed pointer-events-none z-40 rounded-[2px]"
          style={{
            left: ctrl.marquee.marqueeRect.left,
            top: ctrl.marquee.marqueeRect.top,
            width: ctrl.marquee.marqueeRect.width,
            height: ctrl.marquee.marqueeRect.height,
            backgroundColor: "var(--accent-soft)",
            border: "1px solid var(--accent)",
          }}
        />
      )}

      {ctrl.contextMenu && (
        <ContextMenu
          t={t}
          x={ctrl.contextMenu.x}
          y={ctrl.contextMenu.y}
          item={ctrl.contextMenu.entry ? toPseudoWorkspaceItem(ctrl.contextMenu.entry) : null}
          actions={contextMenuActions}
          onClose={() => ctrl.setContextMenu(null)}
          onAction={(action) => {
            const ctxEntry = ctrl.contextMenu?.entry ?? null;
            const targets = ctxEntry
              ? ctrl.selection.selectedSet.has(ctxEntry.path)
                ? ctrl.selectedItems
                : [ctxEntry]
              : [];
            runThisPcContextAction({
              action,
              ctxEntry,
              targets,
              filteredItems: ctrl.filteredItems,
              currentPath: ctrl.currentPath,
              selectedSet: ctrl.selection.selectedSet,
              onRefresh: () => ctrl.loadCurrent(ctrl.currentPath, ctrl.showHidden),
              onOpenEntry: ctrl.openEntry,
              onTransferToLibrary: ctrl.handleTransferToLibrary,
              onTransferToWorkspace: ctrl.handleTransferToWorkspace,
              onCopyOrCut: ctrl.handleCopyOrCutSelected,
              onPaste: ctrl.handlePasteClipboard,
              onNewFile: () => ctrl.setNewFileModalOpen(true),
              onNewFolder: () => {
                ctrl.setCreatingFolder(true);
                ctrl.setNewFolderName("");
              },
              onStartRename: (entry) => {
                ctrl.setRenamingPath(entry.path);
                ctrl.setRenameDraft(entry.name);
              },
              onOpenBatchRename: (entries) => ctrl.setBatchRenameEntries(entries),
              onMoveToVault,
              onSetSelection: ctrl.selection.setSelection,
              onRequestTrash: () => ctrl.setConfirmTrash(true),
              onReportJob,
              flashNotice: ctrl.flashNotice,
            });
          }}
        />
      )}

      {ctrl.newFileModalOpen && (
        <NewFileModal
          t={t}
          onClose={() => ctrl.setNewFileModalOpen(false)}
          onCreate={(filename) => void ctrl.handleCreateFile(filename)}
        />
      )}

      {ctrl.batchRenameEntries && (
        <BatchRenameModal
          t={t}
          items={ctrl.batchRenameEntries.map(toPseudoWorkspaceItem)}
          parentFolderName={
            ctrl.snapshot?.breadcrumbs[ctrl.snapshot.breadcrumbs.length - 1]?.label || "This PC"
          }
          onClose={() => ctrl.setBatchRenameEntries(null)}
          onConfirm={async (entries) => {
            const res = await batchRenamePcItems(
              entries.map((e) => ({ oldPath: e.oldRelPath, newName: e.newName }))
            );
            await ctrl.loadCurrent(ctrl.currentPath, ctrl.showHidden);
            if (res.renamedCount > 0) {
              ctrl.flashNotice(`Renamed ${res.renamedCount} item${res.renamedCount > 1 ? "s" : ""}`);
            }
            return res.errors;
          }}
        />
      )}

      {ctrl.conflictPrompt && (
        <FileConflictModal
          existingName={ctrl.conflictPrompt.existingName}
          suggestedName={ctrl.conflictPrompt.suggestedName}
          targetLabel={
            ctrl.conflictPrompt.targetLabel ||
            (activeRelDir ? `${activeWorkspaceName}/${activeRelDir}` : activeWorkspaceName)
          }
          remainingCount={ctrl.conflictPrompt.remainingCount + 1}
          onResolve={(choice, applyToAll) => {
            const resolver = ctrl.conflictPrompt!.resolve;
            ctrl.setConflictPrompt(null);
            resolver({ choice, applyToAll });
          }}
          onCancel={() => {
            const resolver = ctrl.conflictPrompt!.resolve;
            ctrl.setConflictPrompt(null);
            resolver(null);
          }}
        />
      )}
    </div>
  );
}
