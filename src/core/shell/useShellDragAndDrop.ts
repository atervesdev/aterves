import { useDragAndDrop } from "../hooks/useDragAndDrop";
import type { Dictionary } from "../i18n";
import { notifyError } from "../notifications";
import type { DragState, LibraryBucket, WorkspaceItem } from "../types";
import {
  flickLibraryToAshtray,
  transferPathToLibraryDir,
} from "../../modules/library/api";
import {
  transferPathToPcDir,
  transferPcToLibrary,
  transferPcToWorkspace,
} from "../../modules/this-pc/api";

interface UseShellDragAndDropOptions {
  activeWorkspaceId: string;
  activeRelDir: string;
  runWithBatchGuard: <T>(fn: () => Promise<T>) => Promise<T>;
  refreshCurrent: () => Promise<void>;
  refreshDirectoryAndTree: (wsId: string, relDir: string) => Promise<void>;
  moveOrCopyItems: (
    targets: WorkspaceItem[],
    targetRelDir: string,
    copyMode: boolean
  ) => Promise<void>;
  sendItemsToLibrary: (
    targets: WorkspaceItem[],
    bucket?: LibraryBucket | null,
    copyMode?: boolean
  ) => Promise<void>;
  bumpLibrary: () => void;
  bumpThisPc: () => void;
  closeTabsForPaths: (paths: string[]) => void;
  flickManyToAshAndSyncTabs: (items: WorkspaceItem[]) => Promise<void>;
  moveItemsToVault: (items: WorkspaceItem[], copyMode?: boolean) => Promise<void>;
}

export function getDragBadgeLabel(dragState: DragState | null, t: Dictionary): string {
  if (!dragState) return "";
  if (dragState.dropKind === "ashtray") return t.dragAsh;
  if (dragState.dropKind === "vault") {
    return dragState.copyMode ? "COPY TO VAULT" : "MOVE TO VAULT";
  }
  if (dragState.dropKind === "library" || dragState.dropKind === "library-folder") {
    const label = (dragState.dropBucket || dragState.dropRelDir || "").toUpperCase();
    return `${dragState.copyMode ? t.dragCopy : t.dragLibrary} · ${label}`;
  }
  return dragState.copyMode ? t.dragCopy : t.dragMove;
}

export function useShellDragAndDrop({
  activeWorkspaceId,
  activeRelDir,
  runWithBatchGuard,
  refreshCurrent,
  refreshDirectoryAndTree,
  moveOrCopyItems,
  sendItemsToLibrary,
  bumpLibrary,
  bumpThisPc,
  closeTabsForPaths,
  flickManyToAshAndSyncTabs,
  moveItemsToVault,
}: UseShellDragAndDropOptions) {
  return useDragAndDrop({
    onDropAshtray: (items, meta) => {
      if (meta.sourceKind === "library" && meta.sourceBucket) {
        const bucket = meta.sourceBucket;
        void (async () => {
          for (const it of items) {
            try {
              await flickLibraryToAshtray(bucket, it.relPath, activeWorkspaceId || null);
            } catch (err) {
              console.error("Failed to flick library item to ashtray:", err);
            }
          }
          closeTabsForPaths(items.map((it) => it.path));
          bumpLibrary();
          await refreshCurrent();
        })();
        return;
      }
      void flickManyToAshAndSyncTabs(items);
    },
    onDropFolder: (items, targetRelDir, copyMode, meta) => {
      if (meta.sourceKind === "workspace") {
        void moveOrCopyItems(items, targetRelDir, copyMode);
        return;
      }
      if (!activeWorkspaceId) return;
      void (async () => {
        await runWithBatchGuard(async () => {
          for (const it of items) {
            try {
              await transferPcToWorkspace(
                it.path,
                activeWorkspaceId,
                targetRelDir,
                copyMode,
                "rename"
              );
            } catch (err) {
              console.error("Failed to drop item into workspace folder:", err);
              notifyError(`Failed to transfer "${it.name}"`, err, {
                category: "files",
                source: "Drag & Drop",
              });
            }
          }
        });
        if (!copyMode) {
          closeTabsForPaths(items.map((it) => it.path));
        }
        await refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
        if (meta.sourceKind === "library") bumpLibrary();
        if (meta.sourceKind === "this-pc") bumpThisPc();
      })();
    },
    onDropLibrary: (items, bucket, copyMode, meta) => {
      if (meta.sourceKind === "workspace") {
        void sendItemsToLibrary(items, bucket, copyMode).then(() => {
          if (!copyMode) {
            closeTabsForPaths(items.map((it) => it.path));
          }
        });
        return;
      }
      void (async () => {
        for (const it of items) {
          try {
            if (meta.sourceKind === "this-pc") {
              await transferPcToLibrary(it.path, bucket, copyMode);
            } else {
              await transferPathToLibraryDir(it.path, bucket, "", copyMode, "rename");
            }
          } catch (err) {
            console.error("Failed to drop item into library bucket:", err);
            notifyError(`Failed to transfer "${it.name}" to Library`, err, {
              category: "files",
              source: "Drag & Drop",
            });
          }
        }
        if (!copyMode) {
          closeTabsForPaths(items.map((it) => it.path));
        }
        bumpLibrary();
        if (meta.sourceKind === "this-pc") bumpThisPc();
      })();
    },
    onDropLibraryFolder: (items, bucket, targetRelDir, copyMode, meta) => {
      void (async () => {
        await runWithBatchGuard(async () => {
          for (const it of items) {
            try {
              await transferPathToLibraryDir(it.path, bucket, targetRelDir, copyMode, "rename");
            } catch (err) {
              console.error("Failed to drop item into library subfolder:", err);
              notifyError(`Failed to transfer "${it.name}"`, err, {
                category: "files",
                source: "Drag & Drop",
              });
            }
          }
        });
        if (!copyMode) {
          closeTabsForPaths(items.map((it) => it.path));
        }
        bumpLibrary();
        if (meta.sourceKind === "workspace" && activeWorkspaceId) {
          await refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
        }
        if (meta.sourceKind === "this-pc") bumpThisPc();
      })();
    },
    onDropPcFolder: (items, targetDirPath, copyMode, meta) => {
      void (async () => {
        await runWithBatchGuard(async () => {
          for (const it of items) {
            try {
              await transferPathToPcDir(it.path, targetDirPath, copyMode, "rename");
            } catch (err) {
              console.error("Failed to drop item into PC folder:", err);
              notifyError(`Failed to transfer "${it.name}"`, err, {
                category: "files",
                source: "Drag & Drop",
              });
            }
          }
        });
        if (!copyMode) {
          closeTabsForPaths(items.map((it) => it.path));
        }
        bumpThisPc();
        if (meta.sourceKind === "library") bumpLibrary();
        if (meta.sourceKind === "workspace" && activeWorkspaceId) {
          await refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
        }
      })();
    },
    onDropVault: (items, copyMode, meta) => {
      void moveItemsToVault(items, copyMode).then(() => {
        if (!copyMode) {
          if (meta.sourceKind === "library") bumpLibrary();
          if (meta.sourceKind === "this-pc") bumpThisPc();
        }
      });
    },
  });
}
