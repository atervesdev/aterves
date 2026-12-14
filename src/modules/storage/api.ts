import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface StorageFolderStat {
  relPath: string;
  name: string;
  bytes: number;
  fileCount: number;
  sharePct: number;
}

export interface StorageCategoryStat {
  category: string;
  bytes: number;
  fileCount: number;
  sharePct: number;
}

export interface StorageFileStat {
  name: string;
  relPath: string;
  path: string;
  ext: string;
  category: string;
  bytes: number;
  modified: string;
}

export interface StorageAnalysis {
  workspaceId: string;
  totalBytes: number;
  totalFiles: number;
  totalFolders: number;
  folders: StorageFolderStat[];
  categories: StorageCategoryStat[];
  largestFiles: StorageFileStat[];
}

export interface DuplicateFile {
  name: string;
  relPath: string;
  path: string;
  ext: string;
  category: string;
  bytes: number;
  modifiedUnix: number;
  modified: string;
}

export interface DuplicateGroup {
  hash: string;
  sizeBytes: number;
  wastedBytes: number;
  files: DuplicateFile[];
}

export async function analyzeWorkspaceStorage(
  workspaceId: string,
  includeIgnored = false
): Promise<StorageAnalysis> {
  if (!isTauriRuntime()) {
    return {
      workspaceId,
      totalBytes: 0,
      totalFiles: 0,
      totalFolders: 0,
      folders: [],
      categories: [],
      largestFiles: [],
    };
  }
  return tauriInvoke<StorageAnalysis>("analyze_workspace_storage", {
    workspaceId,
    includeIgnored,
  });
}

export async function findWorkspaceDuplicates(
  workspaceId: string,
  minSizeBytes = 1024,
  includeIgnored = false
): Promise<DuplicateGroup[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<DuplicateGroup[]>("find_workspace_duplicates", {
    workspaceId,
    minSizeBytes,
    includeIgnored,
  });
}
