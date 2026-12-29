import { useCallback, useRef, useState } from "react";
import { isTauriRuntime } from "../../ipc";
import { notifyError, notifySuccess } from "../../notifications";
import type {
  DragSourceKind,
  FileClipboardState,
  FolderNode,
  LibraryBucket,
  WorkspaceEntry,
  WorkspaceItem,
} from "../../types";
import type { FileConflictChoice } from "../../components/FileConflictModal";
import {
  copyItem,
  listDirectory,
  listFolderTree,
  moveItem,
  type ExplorerConflictStrategy,
} from "../../../modules/explorer/api";
import { transferPcToWorkspace } from "../../../modules/this-pc/api";

export interface PendingExplorerConflictPrompt {
  existingName: string;
  suggestedName: string;
  targetLabel: string;
  remainingCount: number;
  resolve: (decision: { choice: FileConflictChoice; applyToAll: boolean } | null) => void;
}

interface UseExplorerDirectoryOptions {
  activeWorkspaceId: string;
  activeWorkspace: WorkspaceEntry | undefined;
  onLibrarySourceMoved: () => void;
}

export function useExplorerDirectory({
  activeWorkspaceId,
  activeWorkspace,
  onLibrarySourceMoved,
}: UseExplorerDirectoryOptions) {
  const [activeRelDir, setActiveRelDir] = useState<string>("");
  const [folderTree, setFolderTree] = useState<FolderNode[]>([]);
  const [items, setItems] = useState<WorkspaceItem[]>([]);
  const [selectedIds, setSelectedIdsState] = useState<string[]>([]);
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  const [fileClipboard, setFileClipboard] = useState<FileClipboardState | null>(null);
  const [conflictPrompt, setConflictPrompt] =
    useState<PendingExplorerConflictPrompt | null>(null);

  const askConflict = useCallback(
    (
      existingName: string,
      suggestedName: string,
      targetLabel: string,
      remainingCount: number
    ) =>
      new Promise<{ choice: FileConflictChoice; applyToAll: boolean } | null>(
        (resolve) => {
          setConflictPrompt({
            existingName,
            suggestedName,
            targetLabel,
            remainingCount,
            resolve,
          });
        }
      ),
    []
  );

  const selectedId = selectedIds.length > 0 ? selectedIds[selectedIds.length - 1] : null;
  const selectedItem = items.find((i) => i.id === selectedId) ?? null;

  const activeTargetRef = useRef<{ wsId: string; relDir: string }>({
    wsId: "",
    relDir: "",
  });
  activeTargetRef.current = { wsId: activeWorkspaceId, relDir: activeRelDir };

  const activeRelDirRef = useRef<string>(activeRelDir);
  activeRelDirRef.current = activeRelDir;

  const dirRefreshInFlightRef = useRef<boolean>(false);
  const dirRefreshPendingRef = useRef<{ wsId: string; relDir: string } | null>(null);
  const batchMutationDepthRef = useRef<number>(0);

  const setSelectedId = useCallback((id: string | null) => {
    setSelectedIdsState(id ? [id] : []);
    setSelectionAnchorId(id);
  }, []);

  const setSelectedIds = useCallback((ids: string[], anchorId?: string | null) => {
    const unique = Array.from(new Set(ids));
    setSelectedIdsState(unique);
    if (anchorId !== undefined) {
      setSelectionAnchorId(anchorId);
    } else if (unique.length === 0) {
      setSelectionAnchorId(null);
    }
  }, []);

  const pruneSelectedIds = useCallback((removedIds: Set<string>) => {
    setSelectedIdsState((prev) => prev.filter((id) => !removedIds.has(id)));
  }, []);

  const syncSelectedIdsWithItems = useCallback((dirItems: WorkspaceItem[]) => {
    const validIds = new Set(dirItems.map((it) => it.id));
    setSelectedIdsState((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, []);

  const swapMaterializedItemId = useCallback((oldId: string, persistedId: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === oldId ? { ...it, id: persistedId } : it))
    );
    setSelectedIdsState((prev) =>
      prev.includes(oldId)
        ? prev.map((id) => (id === oldId ? persistedId : id))
        : prev
    );
    setSelectionAnchorId((prev) => (prev === oldId ? persistedId : prev));
  }, []);

  const runWithBatchGuard = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    batchMutationDepthRef.current += 1;
    try {
      return await fn();
    } finally {
      batchMutationDepthRef.current = Math.max(0, batchMutationDepthRef.current - 1);
    }
  }, []);

  const refreshDirectoryAndTree = useCallback(
    async (wsId: string, relDir: string) => {
      if (!isTauriRuntime() || !wsId) return;
      if (dirRefreshInFlightRef.current) {
        dirRefreshPendingRef.current = { wsId, relDir };
        return;
      }

      dirRefreshInFlightRef.current = true;
      let nextTarget: { wsId: string; relDir: string } | null = { wsId, relDir };

      try {
        while (nextTarget) {
          const current = nextTarget;
          dirRefreshPendingRef.current = null;

          try {
            const [dirItems, tree] = await Promise.all([
              listDirectory(current.wsId, current.relDir),
              listFolderTree(current.wsId),
            ]);

            if (
              activeTargetRef.current.wsId === current.wsId &&
              activeTargetRef.current.relDir === current.relDir
            ) {
              setItems(dirItems);
              setFolderTree(tree);
              syncSelectedIdsWithItems(dirItems);
            }
          } catch (err) {
            console.error("Failed to refresh directory:", err);
          }

          nextTarget = dirRefreshPendingRef.current;
        }
      } finally {
        dirRefreshInFlightRef.current = false;
      }
    },
    [syncSelectedIdsWithItems]
  );

  const navigateToDir = useCallback(
    (rel: string) => {
      setActiveRelDir(rel);
      setSelectedId(null);
    },
    [setSelectedId]
  );

  const navigateUp = useCallback(() => {
    if (!activeRelDir) return;
    const parts = activeRelDir.split("/").filter(Boolean);
    parts.pop();
    setActiveRelDir(parts.join("/"));
    setSelectedId(null);
  }, [activeRelDir, setSelectedId]);

  const moveOrCopyItems = useCallback(
    async (targets: WorkspaceItem[], targetRelDir: string, copyMode: boolean) => {
      if (!activeWorkspaceId || targets.length === 0) return;

      const movedIds = new Set<string>();
      let changed = false;

      if (isTauriRuntime()) {
        const targetLabel = targetRelDir || activeWorkspace?.name || "workspace root";
        let defaultChoice: FileConflictChoice | null = null;

        await runWithBatchGuard(async () => {
          for (let i = 0; i < targets.length; i++) {
            const item = targets[i];
            const remaining = targets.length - i;
            const parentRel = item.relPath.includes("/")
              ? item.relPath.slice(0, item.relPath.lastIndexOf("/"))
              : "";
            if (!copyMode && parentRel === targetRelDir) continue;
            if (
              item.category === "folder" &&
              (targetRelDir === item.relPath ||
                targetRelDir.startsWith(`${item.relPath}/`))
            ) {
              continue;
            }
            if (defaultChoice === "skip") continue;

            const strategy: ExplorerConflictStrategy =
              defaultChoice === "replace"
                ? "replace"
                : defaultChoice === "rename"
                ? "rename"
                : copyMode
                ? "rename"
                : "ask";

            try {
              let res = copyMode
                ? await copyItem(activeWorkspaceId, item.relPath, targetRelDir, strategy)
                : await moveItem(activeWorkspaceId, item.relPath, targetRelDir, strategy);

              if (res.status === "conflict") {
                const decision = await askConflict(
                  res.existingName || item.name,
                  res.suggestedName || item.name,
                  targetLabel,
                  remaining
                );
                if (!decision) break;
                if (decision.applyToAll) defaultChoice = decision.choice;
                if (decision.choice === "skip") continue;

                res = copyMode
                  ? await copyItem(
                      activeWorkspaceId,
                      item.relPath,
                      targetRelDir,
                      decision.choice
                    )
                  : await moveItem(
                      activeWorkspaceId,
                      item.relPath,
                      targetRelDir,
                      decision.choice
                    );
              }

              if (res.status === "ok") {
                if (!copyMode) movedIds.add(item.id);
                changed = true;
              }
            } catch (err) {
              console.error(copyMode ? "Copy failed:" : "Move failed:", err);
              notifyError(
                `${copyMode ? "Copy" : "Move"} failed: ${item.name}`,
                err,
                {
                  category: "files",
                  source: "PLG.01 Explorer",
                  workspaceId: activeWorkspaceId,
                }
              );
            }
          }
        });
        if (movedIds.size > 0) {
          pruneSelectedIds(movedIds);
        }
        if (changed) {
          await refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
        }
      }
    },
    [
      activeRelDir,
      activeWorkspace?.name,
      activeWorkspaceId,
      askConflict,
      pruneSelectedIds,
      refreshDirectoryAndTree,
      runWithBatchGuard,
    ]
  );

  const moveOrCopyItem = useCallback(
    async (item: WorkspaceItem, targetRelDir: string, copyMode: boolean) => {
      await moveOrCopyItems([item], targetRelDir, copyMode);
    },
    [moveOrCopyItems]
  );

  const copyItemsToClipboard = useCallback(
    (
      targets: WorkspaceItem[],
      mode: "copy" | "cut",
      sourceMeta?: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
    ) => {
      if (targets.length === 0) return;
      const sourceKind = sourceMeta?.sourceKind ?? "workspace";
      if (sourceKind === "workspace" && !activeWorkspaceId) return;
      const copiedPathsText = targets.map((t) => t.path).join("\n");
      setFileClipboard({
        mode,
        sourceKind,
        workspaceId: sourceKind === "workspace" ? activeWorkspaceId : undefined,
        sourceBucket: sourceMeta?.sourceBucket,
        items: targets,
        copiedPathsText,
      });
      void navigator.clipboard?.writeText(copiedPathsText).catch(() => {});
    },
    [activeWorkspaceId]
  );

  const clearFileClipboard = useCallback(() => {
    setFileClipboard(null);
  }, []);

  const pasteFileClipboard = useCallback(async (): Promise<boolean> => {
    if (!fileClipboard || fileClipboard.items.length === 0) return false;
    if (!activeWorkspaceId) return false;

    const isCopy = fileClipboard.mode === "copy";

    if (
      fileClipboard.sourceKind === "workspace" &&
      fileClipboard.workspaceId === activeWorkspaceId
    ) {
      await moveOrCopyItems(fileClipboard.items, activeRelDir, isCopy);
      if (!isCopy) {
        setFileClipboard(null);
      }
      return true;
    }

    if (!isTauriRuntime()) return false;
    let okCount = 0;
    await runWithBatchGuard(async () => {
      for (const item of fileClipboard.items) {
        try {
          const res = await transferPcToWorkspace(
            item.path,
            activeWorkspaceId,
            activeRelDir,
            isCopy,
            "rename"
          );
          if (res.status === "ok") okCount += 1;
        } catch (err) {
          console.error("Cross-pane paste failed:", err);
          notifyError(`Failed to paste "${item.name}"`, err, {
            category: "files",
            source: "Explorer",
            workspaceId: activeWorkspaceId,
          });
        }
      }
    });
    if (okCount > 0) {
      await refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
      if (fileClipboard.sourceKind === "library") {
        onLibrarySourceMoved();
      }
      if (!isCopy) {
        setFileClipboard(null);
      }
      notifySuccess(
        `${isCopy ? "Copied" : "Moved"} ${okCount} item${okCount > 1 ? "s" : ""} into workspace`,
        {
          category: "files",
          source: "Explorer",
          workspaceId: activeWorkspaceId,
        }
      );
      return true;
    }
    return false;
  }, [
    activeRelDir,
    activeWorkspaceId,
    fileClipboard,
    moveOrCopyItems,
    onLibrarySourceMoved,
    refreshDirectoryAndTree,
    runWithBatchGuard,
  ]);

  const currentFullPath = activeWorkspace
    ? activeRelDir
      ? `${activeWorkspace.path}\\${activeRelDir.replace(/\//g, "\\")}`
      : activeWorkspace.path
    : "";

  return {
    activeRelDir,
    setActiveRelDir,
    activeRelDirRef,
    activeTargetRef,
    batchMutationDepthRef,
    currentFullPath,
    folderTree,
    setFolderTree,
    items,
    setItems,
    selectedId,
    setSelectedId,
    selectedIds,
    setSelectedIds,
    selectionAnchorId,
    selectedItem,
    pruneSelectedIds,
    syncSelectedIdsWithItems,
    swapMaterializedItemId,
    fileClipboard,
    copyItemsToClipboard,
    clearFileClipboard,
    pasteFileClipboard,
    runWithBatchGuard,
    refreshDirectoryAndTree,
    navigateToDir,
    navigateUp,
    moveOrCopyItem,
    moveOrCopyItems,
    conflictPrompt,
    setConflictPrompt,
  };
}
