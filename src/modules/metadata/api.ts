import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { FileCategory, MediaSpecs } from "../../core/types";

export interface WorkspaceTagCount {
  tag: string;
  count: number;
}

export interface AppliedFileMetadata {
  id: string;
  relPath: string;
  tags: string[];
  note: string;
}

export interface AutoTagCandidate {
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
  aiTagStatus: string;
  aiTagAttempts: number;
}

export interface AutoTagQueueSnapshot {
  pending: AutoTagCandidate[];
  failedCount: number;
  skippedCount: number;
  doneCount: number;
}

export async function saveFileMetadata(
  fileId: string,
  tags: string[],
  note: string,
  media: MediaSpecs | null
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<string>("update_file_metadata", {
    fileId,
    tags,
    note,
    media,
  });
}

export async function listWorkspaceTags(
  workspaceId: string
): Promise<WorkspaceTagCount[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<WorkspaceTagCount[]>("list_workspace_tags", { workspaceId });
}

export async function applyFileMetadataByPath(
  workspaceId: string,
  relPath: string,
  tags: string[],
  note?: string | null,
  mergeTags = true
): Promise<AppliedFileMetadata> {
  return tauriInvoke<AppliedFileMetadata>("apply_file_metadata_by_path", {
    workspaceId,
    relPath,
    tags,
    note: note ?? null,
    mergeTags,
  });
}

export async function listAutoTagCandidates(
  workspaceId: string,
  includeCode: boolean,
  supportsVision: boolean
): Promise<AutoTagQueueSnapshot> {
  if (!isTauriRuntime()) {
    return { pending: [], failedCount: 0, skippedCount: 0, doneCount: 0 };
  }
  return tauriInvoke<AutoTagQueueSnapshot>("list_auto_tag_candidates", {
    workspaceId,
    includeCode,
    supportsVision,
  });
}

export async function setFileAiTagState(
  workspaceId: string,
  relPath: string,
  status: "none" | "running" | "done" | "skipped" | "failed",
  error?: string,
  incrementAttempts = false
): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return tauriInvoke<number>("set_file_ai_tag_state", {
    workspaceId,
    relPath,
    status,
    error: error ?? "",
    incrementAttempts,
  });
}

export async function resetFailedAiTags(workspaceId: string): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return tauriInvoke<number>("reset_failed_ai_tags", { workspaceId });
}
