import type { Dictionary } from "../../core/i18n";
import type {
  BackgroundJob,
  ContextAction,
  LibraryBucket,
  WorkspaceItem,
} from "../../core/types";
import { ContextMenu } from "../../core/components/ContextMenu";
import { FileConflictModal } from "../../core/components/FileConflictModal";
import { BatchRenameModal } from "../explorer/BatchRenameModal";
import { NewFileModal } from "../quick-create/NewFileModal";
import { batchRenameLibraryItems } from "./api";
import { libraryItemToWorkspaceItem } from "./helpers";
import { runLibraryContextAction } from "./LibraryContextMenu";
import type { useLibraryController } from "./useLibraryController";

interface LibraryOverlaysProps {
  t: Dictionary;
  bucket: LibraryBucket;
  ctrl: ReturnType<typeof useLibraryController>;
  contextMenuActions: ContextAction[];
  onMoveToVault?: (items: WorkspaceItem[], copyMode?: boolean) => void;
  onLibraryMutated: () => void;
  onOpenImageStudio?: (items: WorkspaceItem[]) => void;
  onOpenMediaStudio?: (items: WorkspaceItem[]) => void;
  onOpenWaifu2x?: (items: WorkspaceItem[]) => void;
  onReportJob?: (job: BackgroundJob) => void;
}

export function LibraryOverlays({
  t,
  bucket,
  ctrl,
  contextMenuActions,
  onMoveToVault,
  onLibraryMutated,
  onOpenImageStudio,
  onOpenMediaStudio,
  onOpenWaifu2x,
  onReportJob,
}: LibraryOverlaysProps) {
  return (
    <>
      {ctrl.contextMenu && (
        <ContextMenu
          t={t}
          x={ctrl.contextMenu.x}
          y={ctrl.contextMenu.y}
          item={
            ctrl.contextMenu.item ? libraryItemToWorkspaceItem(ctrl.contextMenu.item) : null
          }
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
              ctrl.flashNotice(
                `Renamed ${res.renamedCount} item${res.renamedCount > 1 ? "s" : ""}`
              );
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
    </>
  );
}
