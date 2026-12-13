import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { FolderNode, WorkspaceItem } from "../../core/types";

export async function listDirectory(
  workspaceId: string,
  relDir: string
): Promise<WorkspaceItem[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<WorkspaceItem[]>("list_directory", {
    workspaceId,
    relDir,
  });
}

export async function listFolderTree(workspaceId: string): Promise<FolderNode[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<FolderNode[]>("list_folder_tree", { workspaceId });
}

export async function openWithDefault(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("open_with_default", { path });
}

export async function openInBrowser(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("open_in_browser", { path });
}

export async function revealInExplorer(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("reveal_in_explorer", { path });
}

export async function openInTerminal(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("open_in_terminal", { path });
}

export async function renameItem(
  workspaceId: string,
  oldRelPath: string,
  newName: string
): Promise<string> {
  return tauriInvoke<string>("rename_item", {
    workspaceId,
    oldRelPath,
    newName,
  });
}

export async function moveItem(
  workspaceId: string,
  sourceRelPath: string,
  targetRelDir: string
): Promise<string> {
  return tauriInvoke<string>("move_item", {
    workspaceId,
    sourceRelPath,
    targetRelDir,
  });
}

export async function copyItem(
  workspaceId: string,
  sourceRelPath: string,
  targetRelDir: string
): Promise<string> {
  return tauriInvoke<string>("copy_item", {
    workspaceId,
    sourceRelPath,
    targetRelDir,
  });
}
