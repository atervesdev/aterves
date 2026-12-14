import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { AshtrayItem, DownloadItem } from "../../core/types";

export interface DownloadsSnapshot {
  downloadsDir: string;
  items: DownloadItem[];
}

export async function listDownloads(): Promise<DownloadsSnapshot> {
  if (!isTauriRuntime()) {
    return { downloadsDir: "C:\\Users\\Demo\\Downloads", items: [] };
  }
  return tauriInvoke<DownloadsSnapshot>("list_downloads");
}

export type DownloadConflictStrategy = "ask" | "replace" | "rename";

export interface TransferDownloadResult {
  status: "ok" | "conflict";
  relPath?: string | null;
  existingName?: string | null;
  suggestedName?: string | null;
}

export async function transferDownloadToWorkspace(
  sourcePath: string,
  workspaceId: string,
  targetRelDir: string,
  copyMode: boolean,
  conflictStrategy: DownloadConflictStrategy = "ask"
): Promise<TransferDownloadResult> {
  return tauriInvoke<TransferDownloadResult>("transfer_download_to_workspace", {
    sourcePath,
    workspaceId,
    targetRelDir,
    copyMode,
    conflictStrategy,
  });
}

export async function flickDownloadToAshtray(
  sourcePath: string,
  activeWorkspaceId?: string
): Promise<AshtrayItem> {
  return tauriInvoke<AshtrayItem>("flick_download_to_ashtray", {
    sourcePath,
    activeWorkspaceId: activeWorkspaceId ?? null,
  });
}
