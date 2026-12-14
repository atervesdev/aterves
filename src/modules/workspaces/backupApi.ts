import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface BackupCounts {
  workspaces: number;
  files: number;
  notes: number;
  moodboards: number;
  moodboardItems: number;
  youtube: number;
  tasks: number;
  palettes: number;
  bookmarks: number;
  focusSessions: number;
  expenses: number;
}

export interface BackupExportResult {
  path: string;
  format: string;
  sizeBytes: number;
  counts: BackupCounts;
}

export async function exportWorkspaceBackup(
  destPath: string,
  workspaceId?: string | null,
  format?: "json" | "zip"
): Promise<BackupExportResult> {
  if (!isTauriRuntime()) {
    throw new Error("Backup export requires desktop runtime");
  }
  return tauriInvoke<BackupExportResult>("export_workspace_backup", {
    workspaceId: workspaceId || null,
    destPath,
    format: format ?? null,
  });
}

export async function importWorkspaceBackup(sourcePath: string): Promise<BackupCounts> {
  if (!isTauriRuntime()) {
    throw new Error("Backup import requires desktop runtime");
  }
  return tauriInvoke<BackupCounts>("import_workspace_backup", { sourcePath });
}
