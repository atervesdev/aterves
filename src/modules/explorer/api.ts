import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { FileCategory, FolderNode, MediaSpecs, WorkspaceItem } from "../../core/types";

export interface SearchWorkspaceFilesParams {
  workspaceId: string;
  rootPath?: string;
  libraryBucket?: string;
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

export type ExplorerConflictStrategy = "ask" | "rename" | "replace" | "skip";

export interface ExplorerTransferResult {
  status: "ok" | "conflict" | "skipped";
  relPath?: string | null;
  existingName?: string | null;
  suggestedName?: string | null;
}

export async function moveItem(
  workspaceId: string,
  sourceRelPath: string,
  targetRelDir: string,
  conflictStrategy: ExplorerConflictStrategy = "ask"
): Promise<ExplorerTransferResult> {
  return tauriInvoke<ExplorerTransferResult>("move_item", {
    workspaceId,
    sourceRelPath,
    targetRelDir,
    conflictStrategy,
  });
}

export async function transferWorkspaceItem(
  sourceWorkspaceId: string,
  sourceRelPath: string,
  targetWorkspaceId: string
): Promise<string> {
  return tauriInvoke<string>("transfer_workspace_item", {
    sourceWorkspaceId,
    sourceRelPath,
    targetWorkspaceId,
  });
}

export async function copyItem(
  workspaceId: string,
  sourceRelPath: string,
  targetRelDir: string,
  conflictStrategy: ExplorerConflictStrategy = "rename"
): Promise<ExplorerTransferResult> {
  return tauriInvoke<ExplorerTransferResult>("copy_item", {
    workspaceId,
    sourceRelPath,
    targetRelDir,
    conflictStrategy,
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

export interface RelinkedRecord {
  fileId: string;
  workspaceId: string;
  oldRelPath: string;
  newRelPath: string;
  matchedBy: "watcher_rename" | "fs_id" | "content_hash" | "manual" | string;
}

export interface RelinkCandidate {
  workspaceId: string;
  workspaceName: string;
  relPath: string;
  name: string;
  matchKind: "fs_id" | "content_hash" | "same_name" | string;
  crossWorkspace: boolean;
}

export interface UnlinkedFileRecord {
  id: string;
  workspaceId: string;
  relPath: string;
  name: string;
  tags: string[];
  note: string;
  virtualFolder: string;
  missingSince: number;
  reason: "missing" | "ambiguous_duplicate" | "path_conflict" | string;
  newlyMissing: boolean;
  suggestions: RelinkCandidate[];
}

export interface ReconcileConflict {
  fileId: string;
  oldRelPath: string;
  targetRelPath: string;
  reason: string;
}

export interface ReconcileResult {
  workspaceId: string;
  relinked: RelinkedRecord[];
  unlinked: UnlinkedFileRecord[];
  conflicts: ReconcileConflict[];
  prunedEmptyCount: number;
}

export interface WatcherRenameSummaryEvent {
  workspaceId: string;
  relinked: RelinkedRecord[];
  conflicts: ReconcileConflict[];
}

export async function reconcileWorkspaceFiles(
  workspaceId: string
): Promise<ReconcileResult> {
  if (!isTauriRuntime()) {
    return {
      workspaceId,
      relinked: [],
      unlinked: [],
      conflicts: [],
      prunedEmptyCount: 0,
    };
  }
  return tauriInvoke<ReconcileResult>("reconcile_workspace_files", {
    workspaceId,
  });
}

export async function relinkFileRecord(
  fileId: string,
  targetWorkspaceId: string,
  targetRelPath: string,
  mergeIfExists = false
): Promise<RelinkedRecord> {
  return tauriInvoke<RelinkedRecord>("relink_file_record", {
    fileId,
    targetWorkspaceId,
    targetRelPath,
    mergeIfExists,
  });
}

export async function discardUnlinkedFileRecords(
  fileIds: string[]
): Promise<number> {
  if (!isTauriRuntime() || fileIds.length === 0) return 0;
  return tauriInvoke<number>("discard_unlinked_file_records", { fileIds });
}

export async function listWorkspaceRelPaths(
  workspaceId: string
): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<string[]>("list_workspace_rel_paths", { workspaceId });
}
