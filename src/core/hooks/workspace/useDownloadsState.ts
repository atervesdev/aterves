import { useCallback, useState } from "react";
import { isTauriRuntime } from "../../ipc";
import type { DownloadItem } from "../../types";
import {
  flickDownloadToAshtray,
  listDownloads,
  transferDownloadToWorkspace,
  type DownloadConflictStrategy,
  type TransferDownloadResult,
} from "../../../modules/downloads/api";

interface UseDownloadsStateOptions {
  activeWorkspaceId: string;
  activeRelDir: string;
  setActiveRelDir: (relDir: string) => void;
  refreshWorkspaceFiles: (wsId: string, relDir: string) => Promise<void>;
}

export function useDownloadsState({
  activeWorkspaceId,
  activeRelDir,
  setActiveRelDir,
  refreshWorkspaceFiles,
}: UseDownloadsStateOptions) {
  const [downloadsDir, setDownloadsDir] = useState<string>("");
  const [downloadItems, setDownloadItems] = useState<DownloadItem[]>([]);

  const refreshDownloads = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const snap = await listDownloads();
      setDownloadsDir(snap.downloadsDir);
      setDownloadItems(snap.items);
    } catch (err) {
      console.error("Failed to refresh downloads:", err);
    }
  }, []);

  const transferDownload = useCallback(
    async (
      item: DownloadItem,
      copyMode: boolean,
      conflictStrategy: DownloadConflictStrategy = "ask"
    ): Promise<TransferDownloadResult | null> => {
      if (!activeWorkspaceId || !isTauriRuntime()) return null;
      const targetRelDir = "";
      const result = await transferDownloadToWorkspace(
        item.path,
        activeWorkspaceId,
        targetRelDir,
        copyMode,
        conflictStrategy
      );
      if (result.status === "ok") {
        const destinationRelDir =
          result.relPath?.split("/").slice(0, -1).join("/") ?? targetRelDir;
        setActiveRelDir(destinationRelDir);
        await refreshWorkspaceFiles(activeWorkspaceId, destinationRelDir);
      }
      return result;
    },
    [activeWorkspaceId, refreshWorkspaceFiles, setActiveRelDir]
  );

  const flickDownloadToAsh = useCallback(
    async (item: DownloadItem) => {
      if (!isTauriRuntime()) return;
      await flickDownloadToAshtray(item.path, activeWorkspaceId || undefined);
      if (activeWorkspaceId) {
        await refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
      } else {
        await refreshDownloads();
      }
    },
    [activeRelDir, activeWorkspaceId, refreshDownloads, refreshWorkspaceFiles]
  );

  return {
    downloadsDir,
    setDownloadsDir,
    downloadItems,
    setDownloadItems,
    refreshDownloads,
    transferDownload,
    flickDownloadToAsh,
  };
}
