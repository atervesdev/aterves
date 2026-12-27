import { useCallback, useState } from "react";
import { isTauriRuntime } from "../../ipc";
import type { MoodboardEntry, WorkspaceEntry } from "../../types";
import {
  createMoodboard,
  deleteMoodboard,
  renameMoodboard,
} from "../../../modules/moodboard/api";

interface UseWorkspaceMoodboardsOptions {
  activeWorkspace: WorkspaceEntry | undefined;
  activeWorkspaceId: string;
  activeRelDir: string;
  setSelectedId: (id: string | null) => void;
  refreshWorkspaceFiles: (wsId: string, relDir: string) => Promise<void>;
}

export function useWorkspaceMoodboards({
  activeWorkspace,
  activeWorkspaceId,
  activeRelDir,
  setSelectedId,
  refreshWorkspaceFiles,
}: UseWorkspaceMoodboardsOptions) {
  const [moodboards, setMoodboards] = useState<MoodboardEntry[]>([]);
  const [activeMoodboardId, setActiveMoodboardId] = useState<string | null>(null);

  const activeMoodboard = activeMoodboardId
    ? moodboards.find((b) => b.id === activeMoodboardId) ?? null
    : null;

  const createNewMoodboard = useCallback(
    async (name?: string) => {
      if (!activeWorkspaceId) return;
      const finalName =
        name?.trim() || `Board ${String(moodboards.length + 1).padStart(2, "0")}`;
      if (isTauriRuntime()) {
        try {
          const created = await createMoodboard(activeWorkspaceId, finalName);
          setMoodboards((prev) => [created, ...prev]);
          setActiveMoodboardId(created.id);
          setSelectedId(null);
        } catch (err) {
          console.error("Create moodboard failed:", err);
        }
        return;
      }
      const mock: MoodboardEntry = {
        id: `MB-${Date.now()}`,
        workspaceId: activeWorkspaceId,
        name: finalName,
        panX: 0,
        panY: 0,
        zoom: 1,
        itemCount: 0,
        createdAt: Math.floor(Date.now() / 1000),
        updatedAt: Math.floor(Date.now() / 1000),
      };
      setMoodboards((prev) => [mock, ...prev]);
      setActiveMoodboardId(mock.id);
    },
    [activeWorkspaceId, moodboards.length, setSelectedId]
  );

  const renameActiveMoodboard = useCallback(async (boardId: string, name: string) => {
    setMoodboards((prev) =>
      prev.map((b) => (b.id === boardId ? { ...b, name } : b))
    );
    if (isTauriRuntime()) {
      await renameMoodboard(boardId, name).catch(console.error);
    }
  }, []);

  const deleteActiveMoodboard = useCallback(
    async (boardId: string) => {
      setActiveMoodboardId((prev) => (prev === boardId ? null : prev));
      if (isTauriRuntime()) {
        try {
          await deleteMoodboard(boardId);
          if (activeWorkspace) {
            await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
          }
        } catch (err) {
          console.error("Delete moodboard failed:", err);
        }
        return;
      }
      setMoodboards((prev) => prev.filter((b) => b.id !== boardId));
    },
    [activeRelDir, activeWorkspace, refreshWorkspaceFiles]
  );

  return {
    moodboards,
    setMoodboards,
    activeMoodboardId,
    setActiveMoodboardId,
    activeMoodboard,
    createNewMoodboard,
    renameActiveMoodboard,
    deleteActiveMoodboard,
  };
}
