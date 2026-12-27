import type { WorkspaceEntry } from "../../../types";

export type WorkspacesSubTab = "folders" | "intake" | "backup";

export interface MediaSortCounts {
  documents: number;
  pictures: number;
  audio: number;
  videos: number;
}

export function resolveWorkspacesSubTab(tab?: string): WorkspacesSubTab | null {
  if (tab === "folders" || tab === "intake" || tab === "backup") {
    return tab;
  }
  return null;
}

export function getWorkspaceSummaryFlags(
  ws: Pick<
    WorkspaceEntry,
    "organizationMode" | "autoSortEnabled" | "autoTagEnabled"
  >
): string[] {
  const flags: string[] = [];
  if ((ws.organizationMode ?? "folder") === "virtual") flags.push("Virtual");
  if (ws.autoSortEnabled) flags.push("Auto-Sort");
  if (ws.autoTagEnabled) flags.push("Auto-Tag");
  return flags;
}

export function formatSortBreakdown(counts: MediaSortCounts): string {
  const parts: string[] = [];
  if (counts.documents > 0) parts.push(`${counts.documents} Doc`);
  if (counts.pictures > 0) parts.push(`${counts.pictures} Pic`);
  if (counts.audio > 0) parts.push(`${counts.audio} Audio`);
  if (counts.videos > 0) parts.push(`${counts.videos} Video`);
  return parts.join(", ");
}

export function formatBackupExportFilename(
  scope: "active" | "all",
  format: "json" | "zip",
  dateStamp: string
): string {
  const ext = format === "zip" ? "zip" : "aterves.json";
  const scopeTag = scope === "all" ? "all" : "workspace";
  return `aterves-backup-${scopeTag}-${dateStamp}.${ext}`;
}
