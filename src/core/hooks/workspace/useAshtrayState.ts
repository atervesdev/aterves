import { useCallback, useState } from "react";
import { isTauriRuntime } from "../../ipc";
import { notifyError, notifySuccess } from "../../notifications";
import type { AshtrayItem, WorkspaceEntry, WorkspaceItem } from "../../types";
import {
  burnAshtrayItem,
  clearAshtray,
  flickToAshtray,
  retrieveAshtrayToMoodboard,
  retrieveAshtrayToWorkspace,
  retrieveFromAshtray,
} from "../../../modules/ashtray/api";

interface UseAshtrayStateOptions {
  activeWorkspace: WorkspaceEntry | undefined;
  activeWorkspaceId: string;
  activeRelDir: string;
  runWithBatchGuard: <T>(fn: () => Promise<T>) => Promise<T>;
  pruneSelectedIds: (removedIds: Set<string>) => void;
  setItems: React.Dispatch<React.SetStateAction<WorkspaceItem[]>>;
  refreshWorkspaceFiles: (wsId: string, relDir: string) => Promise<void>;
  setActiveMoodboardId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useAshtrayState({
  activeWorkspace,
  activeWorkspaceId,
  activeRelDir,
  runWithBatchGuard,
  pruneSelectedIds,
  setItems,
  refreshWorkspaceFiles,
  setActiveMoodboardId,
}: UseAshtrayStateOptions) {
  const [ashtrayItems, setAshtrayItems] = useState<AshtrayItem[]>([]);

  const flickManyToAsh = useCallback(
    async (targets: WorkspaceItem[]) => {
      if (!activeWorkspaceId || targets.length === 0) return;
      const targetIds = new Set(targets.map((t) => t.id));
      pruneSelectedIds(targetIds);

      if (isTauriRuntime()) {
        let flickedCount = 0;
        await runWithBatchGuard(async () => {
          for (const item of targets) {
            try {
              await flickToAshtray(activeWorkspaceId, item.relPath);
              flickedCount += 1;
            } catch (err) {
              console.error("Failed to flick to ashtray:", err);
              notifyError(`Failed to flick "${item.name}" to Ashtray`, err, {
                category: "files",
                source: "PLG.05 Ashtray",
                workspaceId: activeWorkspaceId,
              });
            }
          }
        });
        if (flickedCount > 0) {
          notifySuccess(
            flickedCount === 1
              ? `Flicked "${targets[0].name}" to Ashtray`
              : `Flicked ${flickedCount} items to Ashtray`,
            {
              category: "files",
              source: "PLG.05 Ashtray",
              workspaceId: activeWorkspaceId,
              toast: false,
            }
          );
        }
        await refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
        return;
      }

      setItems((prev) => prev.filter((i) => !targetIds.has(i.id)));
      setAshtrayItems((prev) => [
        ...targets.map((item, idx) => ({
          id: `ASH-${Date.now()}-${idx}`,
          fileId: item.id,
          workspaceId: activeWorkspaceId,
          originalRelPath: item.relPath,
          name: item.name,
          ext: item.ext,
          category: item.category,
          sizeBytes: item.sizeBytes,
          sizeLabel: item.sizeLabel,
          tags: item.tags,
          note: item.note,
          deletedAt: "now",
        })),
        ...prev,
      ]);
    },
    [
      activeRelDir,
      activeWorkspaceId,
      pruneSelectedIds,
      refreshWorkspaceFiles,
      runWithBatchGuard,
      setItems,
    ]
  );

  const flickToAsh = useCallback(
    async (item: WorkspaceItem) => {
      await flickManyToAsh([item]);
    },
    [flickManyToAsh]
  );

  const retrieveAshtray = useCallback(
    async (ashtrayId: string) => {
      if (!activeWorkspace) return;
      if (isTauriRuntime()) {
        try {
          await retrieveFromAshtray(ashtrayId);
          await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
          notifySuccess("Retrieved item from Ashtray", {
            category: "files",
            source: "PLG.05 Ashtray",
            workspaceId: activeWorkspace.id,
          });
        } catch (err) {
          console.error("Retrieve failed:", err);
          notifyError("Failed to retrieve item from Ashtray", err, {
            category: "files",
            source: "PLG.05 Ashtray",
            workspaceId: activeWorkspace.id,
          });
        }
        return;
      }
      setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
    },
    [activeWorkspace, activeRelDir, refreshWorkspaceFiles]
  );

  const retrieveAshtrayToBoard = useCallback(
    async (ashtrayId: string) => {
      if (!activeWorkspace) return;
      if (isTauriRuntime()) {
        try {
          const boardId = await retrieveAshtrayToMoodboard(ashtrayId);
          await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
          setActiveMoodboardId(boardId);
        } catch (err) {
          console.error("Retrieve to moodboard failed:", err);
        }
        return;
      }
      setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
    },
    [activeWorkspace, activeRelDir, refreshWorkspaceFiles, setActiveMoodboardId]
  );

  const retrieveAshtrayToWs = useCallback(
    async (ashtrayId: string) => {
      if (!activeWorkspace) return;
      if (isTauriRuntime()) {
        try {
          await retrieveAshtrayToWorkspace(ashtrayId, activeRelDir, activeWorkspace.id);
          await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
        } catch (err) {
          console.error("Retrieve to workspace failed:", err);
        }
        return;
      }
      setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
    },
    [activeWorkspace, activeRelDir, refreshWorkspaceFiles]
  );

  const burnAshtray = useCallback(
    async (ashtrayId: string) => {
      if (!activeWorkspace) return;
      if (isTauriRuntime()) {
        try {
          await burnAshtrayItem(ashtrayId);
          await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
        } catch (err) {
          console.error("Burn failed:", err);
          notifyError("Failed to permanently burn item", err, {
            category: "files",
            source: "PLG.05 Ashtray",
            workspaceId: activeWorkspace.id,
          });
        }
        return;
      }
      setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
    },
    [activeWorkspace, activeRelDir, refreshWorkspaceFiles]
  );

  const emptyAshtray = useCallback(async () => {
    if (!activeWorkspace) return;
    if (isTauriRuntime()) {
      try {
        await clearAshtray(activeWorkspace.id);
        await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
        notifySuccess("Ashtray emptied", {
          category: "files",
          source: "PLG.05 Ashtray",
          workspaceId: activeWorkspace.id,
        });
      } catch (err) {
        console.error("Clear ashtray failed:", err);
        notifyError("Failed to clear Ashtray", err, {
          category: "files",
          source: "PLG.05 Ashtray",
          workspaceId: activeWorkspace.id,
        });
      }
      return;
    }
    setAshtrayItems([]);
  }, [activeWorkspace, activeRelDir, refreshWorkspaceFiles]);

  return {
    ashtrayItems,
    setAshtrayItems,
    flickToAsh,
    flickManyToAsh,
    retrieveAshtray,
    retrieveAshtrayToBoard,
    retrieveAshtrayToWs,
    burnAshtray,
    emptyAshtray,
  };
}
