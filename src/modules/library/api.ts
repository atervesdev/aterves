import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type {
  AshtrayItem,
  LibraryBucket,
  LibraryCounts,
  LibraryItem,
} from "../../core/types";

export interface LibrarySnapshot {
  bucket: LibraryBucket;
  rootDir: string;
  currentDir: string;
  relDir: string;
  items: LibraryItem[];
}

export type LibraryConflictStrategy = "ask" | "replace" | "rename";

export interface TransferLibraryResult {
  status: "ok" | "conflict";
  relPath?: string | null;
  existingName?: string | null;
  suggestedName?: string | null;
}

export interface MovedToLibraryResult {
  bucket: LibraryBucket;
  finalName: string;
  destPath: string;
}

export interface SortedLibraryItem {
  name: string;
  finalName: string;
  bucket: LibraryBucket;
}

export interface SortWorkspaceResult {
  movedCount: number;
  skippedUnsettled: number;
  documents: number;
  pictures: number;
  audio: number;
  videos: number;
  items: SortedLibraryItem[];
}

export type OsIntakeMode = "off" | "manual" | "auto";

export interface OsIntakeSourceStatus {
  id: string;
  label: string;
  jpLabel: string;
  path: string;
  exists: boolean;
  mode: OsIntakeMode;
  pendingCount: number;
  targetHint: string;
  insideAtervesRoot: boolean;
}

export interface OsIntakeSnapshot {
  sources: OsIntakeSourceStatus[];
  totalPendingEnabled: number;
  autoActiveCount: number;
}

export interface OsIntakeSweepResult {
  movedCount: number;
  skippedUnsettled: number;
  documents: number;
  pictures: number;
  audio: number;
  videos: number;
  items: SortedLibraryItem[];
  errors: string[];
}

export async function listLibraryCounts(): Promise<LibraryCounts> {
  if (!isTauriRuntime()) {
    return { documents: 0, pictures: 0, audio: 0, videos: 0 };
  }
  return tauriInvoke<LibraryCounts>("list_library_counts");
}

export async function listLibraryFolders(): Promise<string[]> {
  if (!isTauriRuntime()) return ["Documents", "Pictures", "Audio", "Videos"];
  return tauriInvoke<string[]>("list_library_folders");
}

export async function createLibraryRootFolder(name: string): Promise<string> {
  if (!isTauriRuntime()) return name.trim();
  return tauriInvoke<string>("create_library_root_folder", { name });
}

export async function removeCustomLibraryFolder(name: string, activeWorkspaceId?: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("remove_custom_library_folder", {
    name,
    activeWorkspaceId: activeWorkspaceId ?? null,
  });
}

export async function listLibraryBucket(
  bucket: LibraryBucket,
  relDir = ""
): Promise<LibrarySnapshot> {
  if (!isTauriRuntime()) {
    return {
      bucket,
      rootDir: `D:\\Aterves\\Library\\${bucket}`,
      currentDir: `D:\\Aterves\\Library\\${bucket}`,
      relDir: "",
      items: [],
    };
  }
  return tauriInvoke<LibrarySnapshot>("list_library_bucket", { bucket, relDir });
}

export async function createLibraryFolder(
  bucket: LibraryBucket,
  relDir: string,
  name: string
): Promise<string> {
  return tauriInvoke<string>("create_library_folder", { bucket, relDir, name });
}

export async function createLibraryFile(
  bucket: LibraryBucket,
  relDir: string,
  filename: string
): Promise<string> {
  return tauriInvoke<string>("create_library_file", { bucket, relDir, filename });
}

export async function renameLibraryItem(
  bucket: LibraryBucket,
  relPath: string,
  newName: string
): Promise<string> {
  return tauriInvoke<string>("rename_library_item", { bucket, relPath, newName });
}

export interface LibraryBatchRenameEntry {
  oldRelPath: string;
  newName: string;
}

export interface LibraryBatchRenameResult {
  renamedCount: number;
  errors: string[];
}

export async function batchRenameLibraryItems(
  bucket: LibraryBucket,
  entries: LibraryBatchRenameEntry[]
): Promise<LibraryBatchRenameResult> {
  return tauriInvoke<LibraryBatchRenameResult>("batch_rename_library_items", {
    bucket,
    entries,
  });
}

export async function transferPathToLibraryDir(
  sourcePath: string,
  destBucket: LibraryBucket,
  destRelDir: string,
  copyMode: boolean,
  conflictStrategy: LibraryConflictStrategy = "ask"
): Promise<TransferLibraryResult> {
  return tauriInvoke<TransferLibraryResult>("transfer_path_to_library_dir", {
    sourcePath,
    destBucket,
    destRelDir,
    copyMode,
    conflictStrategy,
  });
}

export async function transferLibraryToWorkspace(
  bucket: LibraryBucket,
  relPath: string,
  workspaceId: string,
  targetRelDir: string,
  copyMode: boolean,
  conflictStrategy: LibraryConflictStrategy = "ask"
): Promise<TransferLibraryResult> {
  return tauriInvoke<TransferLibraryResult>("transfer_library_to_workspace", {
    bucket,
    relPath,
    workspaceId,
    targetRelDir,
    copyMode,
    conflictStrategy,
  });
}

export async function moveWorkspaceItemToLibrary(
  workspaceId: string,
  relPath: string,
  targetBucket?: LibraryBucket | null,
  copyMode = false
): Promise<MovedToLibraryResult> {
  return tauriInvoke<MovedToLibraryResult>("move_workspace_item_to_library", {
    workspaceId,
    relPath,
    targetBucket: targetBucket ?? null,
    copyMode,
  });
}

export async function flickLibraryToAshtray(
  bucket: LibraryBucket,
  relPath: string,
  activeWorkspaceId?: string | null
): Promise<AshtrayItem> {
  return tauriInvoke<AshtrayItem>("flick_library_to_ashtray", {
    bucket,
    relPath,
    activeWorkspaceId: activeWorkspaceId ?? null,
  });
}

export async function sortWorkspaceToLibrary(
  workspaceId: string,
  onlySettled = false
): Promise<SortWorkspaceResult> {
  if (!isTauriRuntime()) {
    return {
      movedCount: 0,
      skippedUnsettled: 0,
      documents: 0,
      pictures: 0,
      audio: 0,
      videos: 0,
      items: [],
    };
  }
  return tauriInvoke<SortWorkspaceResult>("sort_workspace_to_library", {
    workspaceId,
    onlySettled,
  });
}

export async function getOsIntakeStatus(): Promise<OsIntakeSnapshot> {
  if (!isTauriRuntime()) {
    return {
      sources: [],
      totalPendingEnabled: 0,
      autoActiveCount: 0,
    };
  }
  return tauriInvoke<OsIntakeSnapshot>("get_os_intake_status");
}

export async function setOsIntakeMode(
  sourceId: string,
  mode: OsIntakeMode
): Promise<OsIntakeSnapshot> {
  if (!isTauriRuntime()) {
    return {
      sources: [],
      totalPendingEnabled: 0,
      autoActiveCount: 0,
    };
  }
  return tauriInvoke<OsIntakeSnapshot>("set_os_intake_mode", {
    sourceId,
    mode,
  });
}

export async function syncOsIntakeWatcher(): Promise<OsIntakeSnapshot> {
  if (!isTauriRuntime()) {
    return {
      sources: [],
      totalPendingEnabled: 0,
      autoActiveCount: 0,
    };
  }
  return tauriInvoke<OsIntakeSnapshot>("sync_os_intake_watcher");
}

export async function runOsIntakeSweep(
  sourceId?: string | null,
  onlySettled = false
): Promise<OsIntakeSweepResult> {
  if (!isTauriRuntime()) {
    return {
      movedCount: 0,
      skippedUnsettled: 0,
      documents: 0,
      pictures: 0,
      audio: 0,
      videos: 0,
      items: [],
      errors: [],
    };
  }
  return tauriInvoke<OsIntakeSweepResult>("run_os_intake_sweep", {
    sourceId: sourceId ?? null,
    onlySettled,
  });
}
