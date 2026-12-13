import { tauriInvoke } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";

export async function createFile(
  workspaceId: string,
  relDir: string,
  filename: string
): Promise<WorkspaceItem> {
  return tauriInvoke<WorkspaceItem>("create_file", {
    workspaceId,
    relDir,
    filename,
  });
}

export async function createFolder(
  workspaceId: string,
  relDir: string,
  folderName: string
): Promise<WorkspaceItem> {
  return tauriInvoke<WorkspaceItem>("create_folder", {
    workspaceId,
    relDir,
    folderName,
  });
}
