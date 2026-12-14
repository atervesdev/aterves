import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { FileCategory, FolderNode, MediaSpecs, WorkspaceItem } from "../../core/types";

export interface SearchWorkspaceFilesParams {
  workspaceId: string;
  query?: string;
  category?: FileCategory;
  extensions?: string[];
  tags?: string[];
  modifiedAfter?: string;
  modifiedBefore?: string;
  includeContent?: boolean;
  limit?: number;
}

export interface WorkspaceSearchHit {
  id: string;
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  relPath: string;
  sizeBytes: number;
  sizeLabel: string;
  modified: string;
  tags: string[];
  note: string;
  snippet?: string | null;
  score: number;
}

export interface WorkspaceFilePreview {
  id: string;
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  relPath: string;
  sizeBytes: number;
  modified: string;
  tags: string[];
  note: string;
  media?: MediaSpecs | null;
  content?: string | null;
  truncated: boolean;
}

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

export interface BatchRenameEntryInput {
  oldRelPath: string;
  newName: string;
}

export interface BatchRenameResult {
  renamedCount: number;
  errors: string[];
}

export async function batchRenameItems(
  workspaceId: string,
  entries: BatchRenameEntryInput[]
): Promise<BatchRenameResult> {
  return tauriInvoke<BatchRenameResult>("batch_rename_items", {
    workspaceId,
    entries,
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

export async function searchWorkspaceFiles(
  request: SearchWorkspaceFilesParams
): Promise<WorkspaceSearchHit[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<WorkspaceSearchHit[]>("search_workspace_files", { request });
}

export async function readWorkspaceFilePreview(
  workspaceId: string,
  relPath: string,
  maxBytes?: number
): Promise<WorkspaceFilePreview> {
  return tauriInvoke<WorkspaceFilePreview>("read_workspace_file_preview", {
    workspaceId,
    relPath,
    maxBytes,
  });
}
