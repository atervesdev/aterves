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

export async function listLibraryCounts(): Promise<LibraryCounts> {
  if (!isTauriRuntime()) {
    return { documents: 0, pictures: 0, audio: 0, videos: 0 };
  }
  return tauriInvoke<LibraryCounts>("list_library_counts");
}

export async function listLibraryBucket(
  bucket: LibraryBucket,
  relDir = ""
): Promise<LibrarySnapshot> {
  if (!isTauriRuntime()) {
    return {
      bucket,
      rootDir: `D:\\Atelier\\Library\\${bucket}`,
      currentDir: `D:\\Atelier\\Library\\${bucket}`,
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

export async function renameLibraryItem(
  bucket: LibraryBucket,
  relPath: string,
  newName: string
): Promise<string> {
  return tauriInvoke<string>("rename_library_item", { bucket, relPath, newName });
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
