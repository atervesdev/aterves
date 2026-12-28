import type { FileConflictChoice } from "../../core/components/FileConflictModal";
import { pcEntryToWorkspaceItem } from "../../core/file-browser";
import type { LibraryBucket } from "../../core/types";
import type { DriveInfo } from "./api";

export { pcEntryToWorkspaceItem as toPseudoWorkspaceItem };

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
