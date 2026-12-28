import type { FileConflictChoice } from "../../core/components/FileConflictModal";
import type { LibraryBucket, WorkspaceItem } from "../../core/types";
import type { DriveInfo, PcEntry } from "./api";

export interface PendingConflictPrompt {
  existingName: string;
  suggestedName: string;
  targetLabel?: string;
  remainingCount: number;
  resolve: (decision: { choice: FileConflictChoice; applyToAll: boolean } | null) => void;
}

export const LIBRARY_BUCKETS: { id: LibraryBucket; label: string }[] = [
  { id: "documents", label: "Documents" },
  { id: "pictures", label: "Pictures" },
  { id: "audio", label: "Audio" },
  { id: "videos", label: "Videos" },
];

export function toPseudoWorkspaceItem(entry: PcEntry): WorkspaceItem {
  return {
    id: `pc:${entry.path}`,
    index: "PC",
    name: entry.name,
    ext: entry.ext,
    category: entry.category,
    path: entry.path,
    relPath: entry.path,
    sizeBytes: entry.sizeBytes,
    sizeLabel: entry.sizeLabel,
    modified: entry.modified,
    tags: [],
    note: "",
  };
}

export function driveTypeTag(type: DriveInfo["driveType"]): string {
  switch (type) {
    case "removable":
      return "USB";
    case "network":
      return "NET";
    case "optical":
      return "OPTICAL";
    case "ram":
      return "RAM";
    default:
      return "LOCAL";
  }
}
