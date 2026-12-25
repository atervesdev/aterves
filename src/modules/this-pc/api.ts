import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { FileCategory, LibraryBucket } from "../../core/types";
import type { MovedToLibraryResult } from "../library/api";

export interface DriveInfo {
  letter: string;
  path: string;
  label: string;
  driveType: "fixed" | "removable" | "network" | "optical" | "ram" | "unknown";
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
  totalLabel: string;
  freeLabel: string;
}

export interface QuickLocation {
  id: string;
  name: string;
  path: string;
  exists: boolean;
  kind: "desktop" | "documents" | "downloads" | "pictures" | "videos" | "music" | "home" | "aterves";
}

export interface PinnedFolder {
  path: string;
  label: string;
}

export interface PcOverview {
  drives: DriveInfo[];
  quickAccess: QuickLocation[];
  pinnedFolders: PinnedFolder[];
}

export interface PcBreadcrumb {
  label: string;
  path: string;
}

export interface PcEntry {
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  isDir: boolean;
  isHidden: boolean;
  sizeBytes: number;
  sizeLabel: string;
  modified: string;
  modifiedUnix: number;
  libraryBucket?: LibraryBucket | null;
}

export interface PcDirectorySnapshot {
  path: string;
  parentPath?: string | null;
  breadcrumbs: PcBreadcrumb[];
  items: PcEntry[];
  hiddenCount: number;
  skippedUnreadable: number;
}

export type PcConflictStrategy = "ask" | "replace" | "rename";

export interface TransferPcToWorkspaceResult {
  status: "ok" | "conflict";
  relPath?: string | null;
  existingName?: string | null;
  suggestedName?: string | null;
}

export interface PcBatchOpResult {
  okCount: number;
  errors: string[];
}

export interface PcBatchRenameEntry {
  oldPath: string;
  newName: string;
}

export interface PcBatchRenameResult {
  renamedCount: number;
  errors: string[];
}

export interface TransferPcItemResult {
  status: "ok" | "conflict";
  destPath?: string | null;
  existingName?: string | null;
  suggestedName?: string | null;
}

export async function listPcOverview(): Promise<PcOverview> {
  if (!isTauriRuntime()) {
    return {
      drives: [
        {
          letter: "C:",
          path: "C:\\",
          label: "Windows",
          driveType: "fixed",
          totalBytes: 512_000_000_000,
          freeBytes: 180_000_000_000,
          usedBytes: 332_000_000_000,
          usedPercent: 64.8,
          totalLabel: "476.8 GB",
          freeLabel: "167.6 GB",
        },
        {
          letter: "D:",
          path: "D:\\",
          label: "Studio",
          driveType: "fixed",
          totalBytes: 1_000_000_000_000,
          freeBytes: 620_000_000_000,
          usedBytes: 380_000_000_000,
          usedPercent: 38.0,
          totalLabel: "931.3 GB",
          freeLabel: "577.4 GB",
        },
      ],
      quickAccess: [
        { id: "desktop", name: "Desktop", path: "C:\\Users\\User\\Desktop", exists: true, kind: "desktop" },
        { id: "documents", name: "Documents", path: "C:\\Users\\User\\Documents", exists: true, kind: "documents" },
        { id: "downloads", name: "Downloads", path: "C:\\Users\\User\\Downloads", exists: true, kind: "downloads" },
        { id: "pictures", name: "Pictures", path: "C:\\Users\\User\\Pictures", exists: true, kind: "pictures" },
        { id: "videos", name: "Videos", path: "C:\\Users\\User\\Videos", exists: true, kind: "videos" },
        { id: "music", name: "Music", path: "C:\\Users\\User\\Music", exists: true, kind: "music" },
      ],
      pinnedFolders: [],
    };
  }
  return tauriInvoke<PcOverview>("list_pc_overview");
}

export async function listPcDirectory(
  path: string,
  showHidden = false
): Promise<PcDirectorySnapshot> {
  if (!isTauriRuntime()) {
    return {
      path,
      parentPath: null,
      breadcrumbs: [{ label: path, path }],
      items: [],
      hiddenCount: 0,
      skippedUnreadable: 0,
    };
  }
  return tauriInvoke<PcDirectorySnapshot>("list_pc_directory", {
    path,
    showHidden,
  });
}

export async function createPcFolder(
  parentPath: string,
  name: string
): Promise<string> {
  return tauriInvoke<string>("create_pc_folder", { parentPath, name });
}

export async function createPcFile(
  parentPath: string,
  name: string
): Promise<string> {
  return tauriInvoke<string>("create_pc_file", { parentPath, name });
}

export async function renamePcItem(
  path: string,
  newName: string
): Promise<string> {
  return tauriInvoke<string>("rename_pc_item", { path, newName });
}

export async function batchRenamePcItems(
  entries: PcBatchRenameEntry[]
): Promise<PcBatchRenameResult> {
  return tauriInvoke<PcBatchRenameResult>("batch_rename_pc_items", { entries });
}

export async function copyOrMovePcItems(
  sourcePaths: string[],
  destDir: string,
  copyMode: boolean
): Promise<PcBatchOpResult> {
  return tauriInvoke<PcBatchOpResult>("copy_or_move_pc_items", {
    sourcePaths,
    destDir,
    copyMode,
  });
}

export async function transferPathToPcDir(
  sourcePath: string,
  destDir: string,
  copyMode: boolean,
  conflictStrategy: PcConflictStrategy = "ask"
): Promise<TransferPcItemResult> {
  return tauriInvoke<TransferPcItemResult>("transfer_path_to_pc_dir", {
    sourcePath,
    destDir,
    copyMode,
    conflictStrategy,
  });
}

export async function trashPcItems(paths: string[]): Promise<PcBatchOpResult> {
  return tauriInvoke<PcBatchOpResult>("trash_pc_items", { paths });
}

export async function transferPcToWorkspace(
  sourcePath: string,
  workspaceId: string,
  targetRelDir: string,
  copyMode: boolean,
  conflictStrategy: PcConflictStrategy = "ask"
): Promise<TransferPcToWorkspaceResult> {
  return tauriInvoke<TransferPcToWorkspaceResult>("transfer_pc_to_workspace", {
    sourcePath,
    workspaceId,
    targetRelDir,
    copyMode,
    conflictStrategy,
  });
}

export async function transferPcToLibrary(
  sourcePath: string,
  targetBucket?: LibraryBucket | null,
  copyMode = false
): Promise<MovedToLibraryResult> {
  return tauriInvoke<MovedToLibraryResult>("transfer_pc_to_library", {
    sourcePath,
    targetBucket: targetBucket ?? null,
    copyMode,
  });
}

export async function pinPcFolder(
  path: string,
  label?: string | null
): Promise<PinnedFolder[]> {
  return tauriInvoke<PinnedFolder[]>("pin_pc_folder", {
    path,
    label: label ?? null,
  });
}

export async function unpinPcFolder(path: string): Promise<PinnedFolder[]> {
  return tauriInvoke<PinnedFolder[]>("unpin_pc_folder", { path });
}
