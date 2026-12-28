import { useEffect, useMemo, useState } from "react";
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
import type { LibrarySidebarActions } from "../../core/components/ExplorerShellHeader";
import { ContextMenu } from "../../core/components/ContextMenu";
import { FileConflictModal } from "../../core/components/FileConflictModal";
import { ZineAmbientWatermark, ZineEmptyArt } from "../../core/components/ZineArt";
import { useFileBrowserShortcuts } from "../../core/file-browser";
import { Button, Modal } from "../../core/ui";
import { openInTerminal, revealInExplorer } from "../explorer/api";
import { BatchRenameModal } from "../explorer/BatchRenameModal";
import { NewFileModal } from "../quick-create/NewFileModal";
import {
  batchRenameLibraryItems,
  type OsIntakeSnapshot,
  type OsIntakeSweepResult,
} from "./api";
import {
  buildLibraryContextMenuActions,
  runLibraryContextAction,
} from "./LibraryContextMenu";
import { isCustomLibraryBucket, libraryItemToWorkspaceItem } from "./helpers";
import { LibraryGridView } from "./LibraryGridView";
import { LibraryHeaderBar } from "./LibraryHeaderBar";
import { LibraryListView } from "./LibraryListView";
import { LibrarySelectionDock } from "./LibrarySelectionDock";
import { useLibraryController } from "./useLibraryController";

interface LibraryPaneProps {
  t: Dictionary;
  bilingual: boolean;
  bucket: LibraryBucket;
  revision: number;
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
  onLibraryMutated: () => void;
  onRemoveCustomLibrary?: () => Promise<void>;
  onWorkspaceMutated: () => Promise<void>;
  onThisPcMutated?: () => void;
  onOpenInAterves: (item: WorkspaceItem, siblings?: WorkspaceItem[]) => void;
  onOpenImageStudio?: (items: WorkspaceItem[]) => void;
  onOpenMediaStudio?: (items: WorkspaceItem[]) => void;
  onOpenWaifu2x?: (items: WorkspaceItem[]) => void;
  onDossierSelectionChange?: (item: WorkspaceItem | null) => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  osIntake?: OsIntakeSnapshot;
  onSweepOsIntake?: () => Promise<OsIntakeSweepResult>;
  onOpenIntakeSettings?: () => void;
  onRegisterSidebarActions?: (actions: LibrarySidebarActions | null) => void;
  onReportJob?: (job: BackgroundJob) => void;
  isActive?: boolean;
}

export function LibraryPane(props: LibraryPaneProps) {
  const {
    t,
    bilingual,
    bucket,
    activeWorkspaceId,
    activeWorkspaceName,
    fileClipboard,
    onClearFileClipboard,
    onMoveToVault,
    onLibraryMutated,
    onRemoveCustomLibrary,
    onOpenImageStudio,
    onOpenMediaStudio,
    onOpenWaifu2x,
    inspectorOpen,
    onToggleInspector,
    osIntake,
    onSweepOsIntake,
    onOpenIntakeSettings,
    onRegisterSidebarActions,
    onReportJob,
    isActive = true,
  } = props;

  const ctrl = useLibraryController({ ...props, isActive });
  const [confirmRemoveLibrary, setConfirmRemoveLibrary] = useState(false);
  const [removingLibrary, setRemovingLibrary] = useState(false);
  const [removeLibraryError, setRemoveLibraryError] = useState<string | null>(null);

  useEffect(() => {
    if (!isActive || !onRegisterSidebarActions) return;
    onRegisterSidebarActions({
      bucketLabel: ctrl.meta.title,
      currentDir: ctrl.currentDir,
      copiedPath: ctrl.copiedPath,
      refreshing: ctrl.refreshing,
      busy: ctrl.busyPaths.size > 0,
      fileClipboardCount: fileClipboard?.items.length ?? 0,
      fileClipboardMode: fileClipboard?.mode,
      osIntakePendingCount: osIntake?.totalPendingEnabled ?? 0,
      hasOsIntake: Boolean(osIntake),
      isCustomLibrary: isCustomLibraryBucket(bucket),
      onNewFile: () => ctrl.setNewFileModalOpen(true),
      onNewFolder: () => ctrl.setCreatingFolder(true),
      onCopyPath: ctrl.handleCopyCurrentPath,
      onRevealInExplorer: () => {
        if (ctrl.currentDir) void revealInExplorer(ctrl.currentDir);
      },
      onOpenTerminal: () => {
        if (ctrl.currentDir) void openInTerminal(ctrl.currentDir);
      },
      onRefresh: ctrl.triggerRefresh,
      onPaste: fileClipboard?.items.length ? () => void ctrl.handlePasteClipboard() : undefined,
      onSweepOsIntake: onSweepOsIntake
        ? async () => {
            const res = await onSweepOsIntake();
            if (res.movedCount > 0) {
              ctrl.flashNotice(`Swept ${res.movedCount} item${res.movedCount > 1 ? "s" : ""}`);
              await ctrl.loadBucket();
            } else {
              ctrl.flashNotice("Intake already clean");
            }
          }
        : undefined,
      onOpenIntakeSettings,
      onRemoveCustomLibrary: onRemoveCustomLibrary
        ? () => {
            setRemoveLibraryError(null);
            setConfirmRemoveLibrary(true);
          }
        : undefined,
    });
    return () => onRegisterSidebarActions(null);
  }, [
    bucket,
    ctrl.busyPaths.size,
    ctrl.copiedPath,
    ctrl.currentDir,
    ctrl.meta.title,
    ctrl.refreshing,
    fileClipboard?.items.length,
    fileClipboard?.mode,
    isActive,
    onOpenIntakeSettings,
    onRegisterSidebarActions,
    onRemoveCustomLibrary,
    onSweepOsIntake,
    osIntake,
  ]);

  useFileBrowserShortcuts({
    enabled:
      isActive &&
      !ctrl.newFileModalOpen &&
      !ctrl.batchRenameItemsList &&
      !ctrl.conflictPrompt,
    orderedKeys: ctrl.orderedKeys,
    selectedCount: ctrl.selectedItems.length,
    isGrid: ctrl.isIconGrid,
    gridColumns: ctrl.isIconGrid ? ctrl.vGrid.columns : 1,
    canNavigateUp: Boolean(ctrl.relDir),
    canPaste: Boolean(fileClipboard?.items.length),
    hasCutClipboard: fileClipboard?.mode === "cut",
    onSelectAll: (keys) => ctrl.selection.selectAll(keys),
    onClearSelection: ctrl.selection.clearSelection,
    onCancelCut: () => {
      onClearFileClipboard();
      ctrl.flashNotice("Cancelled cut");
    },
    onEscape: () => {
      if (ctrl.contextMenu) {
        ctrl.setContextMenu(null);
        return true;
      }
      if (ctrl.renamingPath) {
        ctrl.setRenamingPath(null);
        return true;
      }
      if (ctrl.creatingFolder) {
        ctrl.setCreatingFolder(false);
        return true;
      }
      return false;
    },
    onCopy: () => ctrl.handleCopyOrCutSelected(ctrl.selectedItems, "copy"),
    onCut: () => ctrl.handleCopyOrCutSelected(ctrl.selectedItems, "cut"),
    onPaste: () => void ctrl.handlePasteClipboard(),
    onCopyPath: () => {
      const text =
        ctrl.selectedItems.length > 0
          ? ctrl.selectedItems.map((it) => it.path).join("\n")
          : ctrl.currentDir;
      if (text) {
        void navigator.clipboard?.writeText(text);
        ctrl.flashNotice(
          ctrl.selectedItems.length > 1 ? `Copied ${ctrl.selectedItems.length} paths` : "Copied path"
        );
      }
    },
    onBatchRename: () => {
      const list = ctrl.selectedItems.length > 0 ? ctrl.selectedItems : ctrl.filtered;
      if (list.length > 0) ctrl.setBatchRenameItemsList(list);
    },
    onNewFile: () => ctrl.setNewFileModalOpen(true),
    onNewFolder: () => ctrl.setCreatingFolder(true),
    onRevealInExplorer: () => {
      const p =
        ctrl.selectedItems.length > 0 ? ctrl.selectedItems[0].path : ctrl.currentDir;
      if (p) void revealInExplorer(p);
    },
    onOpenInTerminal: () => {
      const p =
        ctrl.selectedItems.length > 0 ? ctrl.selectedItems[0].path : ctrl.currentDir;
      if (p) void openInTerminal(p);
    },
    onNavigateUp: ctrl.relDir ? ctrl.handleNavigateUp : undefined,
    onNavigateArrow: (delta, extend) => {
      ctrl.selection.navigateByDelta(ctrl.orderedKeys, delta, extend);
    },
    onOpenSelected: () => {
      if (ctrl.selectedItems.length === 1) ctrl.handleOpenItem(ctrl.selectedItems[0]);
    },
    onRename: () => {
      if (ctrl.selectedItems.length > 1) {
        ctrl.setBatchRenameItemsList(ctrl.selectedItems);
      } else if (ctrl.selectedItems.length === 1) {
        ctrl.setRenamingPath(ctrl.selectedItems[0].relPath);
        ctrl.setRenameValue(ctrl.selectedItems[0].name);
      }
    },
    onDelete: () => void ctrl.flickBatchToAshtray(ctrl.selectedItems),
  });

  const contextMenuActions = useMemo(() => {
    if (!ctrl.contextMenu) return [];
    return buildLibraryContextMenuActions({
      item: ctrl.contextMenu.item,
      selectedSet: ctrl.selection.selectedSet,
      selectedItems: ctrl.selectedItems,
      fileClipboard,
      activeWorkspaceId,
      activeWorkspaceName,
      hasMoveToVault: Boolean(onMoveToVault),
      hasOpenImageStudio: Boolean(onOpenImageStudio),
      hasOpenMediaStudio: Boolean(onOpenMediaStudio),
      hasOpenWaifu2x: Boolean(onOpenWaifu2x),
    });
  }, [
    activeWorkspaceId,
    activeWorkspaceName,
    ctrl.contextMenu,
    ctrl.selectedItems,
    ctrl.selection.selectedSet,
    fileClipboard,
    onMoveToVault,
    onOpenImageStudio,
    onOpenMediaStudio,
    onOpenWaifu2x,
  ]);

  return (
    <section
      className="flex-1 flex flex-col min-w-0 relative overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <ZineAmbientWatermark
        kanji={ctrl.meta.jpLabel.charAt(0) || "書"}
        spine={ctrl.meta.jpLabel || ctrl.meta.title.toUpperCase()}
        bilingual={bilingual}
      />

      <LibraryHeaderBar
        t={t}
        bilingual={bilingual}
        bucket={bucket}
        meta={ctrl.meta}
        relDir={ctrl.relDir}
        currentDir={ctrl.currentDir}
        targetLabel={ctrl.targetLabel}
        selectedCount={ctrl.selectedItems.length}
        query={ctrl.query}
        onQueryChange={ctrl.setQuery}
        copiedPath={ctrl.copiedPath}
        onCopyPath={ctrl.handleCopyCurrentPath}
        onNavigateUp={ctrl.handleNavigateUp}
        onNavigateToRelDir={(nextRel) => {
          ctrl.setRelDir(nextRel);
          ctrl.selection.clearSelection();
        }}
        inspectorOpen={inspectorOpen}
        onToggleInspector={onToggleInspector}
        statusNotice={ctrl.statusNotice}
        categoryFilter={ctrl.display.categoryFilter}
        onCategoryFilterChange={ctrl.display.setCategoryFilter}
        sortBy={ctrl.display.sortBy}
        onSortByChange={ctrl.display.setSortBy}
        sortDir={ctrl.display.sortDir}
        onToggleSortDir={ctrl.display.toggleSortDir}
        viewMode={ctrl.display.viewMode}
        onViewModeChange={ctrl.display.setViewMode}
        filteredCount={ctrl.filtered.length}
        totalCount={ctrl.items.length}
        isFiltered={ctrl.isFiltered}
        refreshing={ctrl.refreshing}
        onRefresh={ctrl.triggerRefresh}
        creatingFolder={ctrl.creatingFolder}
        newFolderName={ctrl.newFolderName}
        onNewFolderNameChange={ctrl.setNewFolderName}
        onCreateFolderSubmit={() => void ctrl.handleCreateFolder()}
        onCreateFolderCancel={() => {
          ctrl.setCreatingFolder(false);
          ctrl.setNewFolderName("");
        }}
      />

      <div
        ref={ctrl.containerRef}
        onPointerDown={ctrl.marquee.handleContainerPointerDown}
        onClick={ctrl.marquee.handleContainerClick}
        onContextMenu={(e) => {
          e.preventDefault();
          ctrl.setContextMenu({ x: e.clientX, y: e.clientY, item: null });
        }}
        className="flex-1 min-h-0 overflow-y-auto relative"
      >
        {ctrl.filtered.length === 0 ? (
          <div className="h-full flex items-center justify-center p-10">
            <ZineEmptyArt
              variant="explorer"
              title={ctrl.isFiltered ? "No matching files" : `${ctrl.meta.title} is empty`}
              hint={ctrl.isFiltered ? "Try clearing the active filter or query." : ctrl.meta.hint}
              bilingual={bilingual}
            />
          </div>
        ) : ctrl.isIconGrid ? (
          <LibraryGridView
            bucket={bucket}
            viewMode={ctrl.display.viewMode}
            visibleItems={ctrl.visibleItems}
            busyPaths={ctrl.busyPaths}
            renamingPath={ctrl.renamingPath}
            renameValue={ctrl.renameValue}
            isSelected={(rp) => ctrl.selection.selectedSet.has(rp)}
            isItemCut={ctrl.isItemCut}
            isItemDragged={ctrl.isItemDragged}
            isFolderDropTarget={ctrl.isFolderDropTarget}
            gridTemplateColumns={
              ctrl.vGrid.gridTemplateColumns ??
              `repeat(auto-fill, minmax(${ctrl.gridConfig.minCol}px, 1fr))`
            }
            topSpacerPx={ctrl.vGrid.topSpacerPx}
            bottomSpacerPx={ctrl.vGrid.bottomSpacerPx}
            attachRenameRef={ctrl.attachRenameRef}
            onRenameValueChange={ctrl.setRenameValue}
            onCommitRename={(it) => void ctrl.handleCommitRename(it)}
            onCancelRename={() => ctrl.setRenamingPath(null)}
            onToggleSelect={(rp) => ctrl.selection.toggleKey(rp)}
            onItemPointerDown={ctrl.handleItemPointerDown}
            onItemClick={(e, it) => ctrl.selection.handleItemClick(it.relPath, ctrl.orderedKeys, e)}
            onOpenItem={ctrl.handleOpenItem}
            onItemContextMenu={ctrl.handleItemContextMenu}
            onFlickItem={(it) => void ctrl.flickBatchToAshtray([it])}
          />
        ) : (
          <LibraryListView
            t={t}
            bucket={bucket}
            viewMode={ctrl.display.viewMode}
            visibleItems={ctrl.visibleItems}
            busyPaths={ctrl.busyPaths}
            renamingPath={ctrl.renamingPath}
            renameValue={ctrl.renameValue}
            activeWorkspaceId={activeWorkspaceId}
            targetLabel={ctrl.targetLabel}
            sortBy={ctrl.display.sortBy}
            sortDir={ctrl.display.sortDir}
            onToggleColumnSort={ctrl.display.toggleColumnSort}
            isSelected={(rp) => ctrl.selection.selectedSet.has(rp)}
            isItemCut={ctrl.isItemCut}
            isItemDragged={ctrl.isItemDragged}
            isFolderDropTarget={ctrl.isFolderDropTarget}
            topSpacerPx={ctrl.vGrid.topSpacerPx}
            bottomSpacerPx={ctrl.vGrid.bottomSpacerPx}
            attachRenameRef={ctrl.attachRenameRef}
            onRenameValueChange={ctrl.setRenameValue}
            onCommitRename={(it) => void ctrl.handleCommitRename(it)}
            onCancelRename={() => ctrl.setRenamingPath(null)}
            onStartRename={(it) => {
              ctrl.setRenamingPath(it.relPath);
              ctrl.setRenameValue(it.name);
            }}
            onItemPointerDown={ctrl.handleItemPointerDown}
            onItemClick={(e, it) => ctrl.selection.handleItemClick(it.relPath, ctrl.orderedKeys, e)}
            onOpenItem={ctrl.handleOpenItem}
            onItemContextMenu={ctrl.handleItemContextMenu}
            onTransferItem={(it, copyMode) => void ctrl.transferBatch([it], copyMode)}
            onFlickItem={(it) => void ctrl.flickBatchToAshtray([it])}
          />
        )}
      </div>

      {confirmRemoveLibrary && (
        <Modal
          title={`Remove "${ctrl.meta.title}"?`}
          size="sm"
          onClose={() => setConfirmRemoveLibrary(false)}
        >
          <div className="p-5 space-y-4">
            <p className="text-[12.5px] font-light leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
              This moves the custom library folder to Ashtray so you can retrieve it later.
            </p>
            {removeLibraryError && (
              <p className="text-[11.5px]" style={{ color: "var(--accent)" }}>
                {removeLibraryError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmRemoveLibrary(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={removingLibrary}
                onClick={async () => {
                  if (!onRemoveCustomLibrary) return;
                  setRemovingLibrary(true);
                  setRemoveLibraryError(null);
                  try {
                    await onRemoveCustomLibrary();
                    setConfirmRemoveLibrary(false);
                  } catch (err) {
                    setRemoveLibraryError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setRemovingLibrary(false);
                  }
                }}
              >
                {removingLibrary ? "Removing..." : "Move to Ashtray"}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      <LibrarySelectionDock
        selectedItems={ctrl.selectedItems}
        totalCount={ctrl.filtered.length}
        activeWorkspaceId={activeWorkspaceId}
        busy={ctrl.busyPaths.size > 0}
        onSelectAll={() => ctrl.selection.selectAll(ctrl.orderedKeys)}
        onClear={ctrl.selection.clearSelection}
        onTransfer={(items, copyMode) => void ctrl.transferBatch(items, copyMode)}
        onCopyOrCut={ctrl.handleCopyOrCutSelected}
        onRenameSingle={(item) => {
          ctrl.setRenamingPath(item.relPath);
          ctrl.setRenameValue(item.name);
        }}
        onBatchRename={(items) => ctrl.setBatchRenameItemsList(items)}
        onFlickToAshtray={(items) => void ctrl.flickBatchToAshtray(items)}
      />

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
          item={ctrl.contextMenu.item ? libraryItemToWorkspaceItem(ctrl.contextMenu.item) : null}
          actions={contextMenuActions}
          onClose={() => ctrl.setContextMenu(null)}
          onAction={(action) => {
            if (!ctrl.contextMenu) return;
            const ctxItem = ctrl.contextMenu.item;
            const targets =
              ctxItem && ctrl.selection.selectedSet.has(ctxItem.relPath)
                ? ctrl.selectedItems
                : ctxItem
                ? [ctxItem]
                : [];
            ctrl.setContextMenu(null);
            runLibraryContextAction({
              action,
              ctxItem,
              targets,
              filtered: ctrl.filtered,
              currentDir: ctrl.currentDir,
              onOpenItem: ctrl.handleOpenItem,
              onOpenImageStudio,
              onOpenWaifu2x,
              onOpenMediaStudio,
              onReportJob,
              onRefresh: ctrl.loadBucket,
              onTransferBatch: ctrl.transferBatch,
              onCopyOrCut: ctrl.handleCopyOrCutSelected,
              onPaste: ctrl.handlePasteClipboard,
              onNewFile: () => ctrl.setNewFileModalOpen(true),
              onNewFolder: () => ctrl.setCreatingFolder(true),
              onStartRename: (it) => {
                ctrl.setRenamingPath(it.relPath);
                ctrl.setRenameValue(it.name);
              },
              onOpenBatchRename: (list) => ctrl.setBatchRenameItemsList(list),
              onMoveToVault,
              onFlickBatch: ctrl.flickBatchToAshtray,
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

      {ctrl.batchRenameItemsList && (
        <BatchRenameModal
          t={t}
          items={ctrl.batchRenameItemsList.map(libraryItemToWorkspaceItem)}
          parentFolderName={
            ctrl.relDir
              ? ctrl.relDir.split("/").filter(Boolean).pop() || ctrl.meta.title
              : ctrl.meta.title
          }
          onClose={() => ctrl.setBatchRenameItemsList(null)}
          onConfirm={async (entries) => {
            const res = await batchRenameLibraryItems(
              bucket,
              entries.map((e) => ({ oldRelPath: e.oldRelPath, newName: e.newName }))
            );
            await ctrl.loadBucket();
            onLibraryMutated();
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
          targetLabel={ctrl.conflictPrompt.targetLabel || ctrl.targetLabel}
          remainingCount={ctrl.conflictPrompt.remainingCount}
          onResolve={(choice, applyToAll) => {
            const { resolve } = ctrl.conflictPrompt!;
            ctrl.setConflictPrompt(null);
            resolve({ choice, applyToAll });
          }}
          onCancel={() => {
            const { resolve } = ctrl.conflictPrompt!;
            ctrl.setConflictPrompt(null);
            resolve(null);
          }}
        />
      )}
    </section>
  );
}
