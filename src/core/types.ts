import type { Dictionary } from "./i18n";

export type FileCategory = "folder" | "code" | "video" | "audio" | "image" | "text";

export interface MediaSpecs {
  resolution?: string;
  codec: string;
  fps?: string;
  duration?: string;
  bitrate: string;
  sampleRate?: string;
}

export interface WorkspaceItem {
  id: string;
  index: string;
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
  media?: MediaSpecs;
}

export interface WorkspaceEntry {
  id: string;
  name: string;
  jpLabel: string;
  path: string;
  memo: string;
  itemCount: number;
}

export interface FolderNode {
  name: string;
  relPath: string;
  path: string;
  children: FolderNode[];
}

export interface AshtrayItem {
  id: string;
  fileId: string;
  workspaceId: string;
  originalRelPath: string;
  name: string;
  ext: string;
  category: FileCategory;
  sizeBytes: number;
  sizeLabel: string;
  tags: string[];
  note: string;
  deletedAt: string;
}

export interface DragState {
  item: WorkspaceItem;
  x: number;
  y: number;
  copyMode: boolean;
  dropKind: "ashtray" | "folder" | null;
  dropRelDir: string | null;
}

export interface ContextAction {
  id: string;
  moduleId: string;
  labelKey?: keyof Dictionary;
  label?: string;
  shortcut?: string;
  accent?: boolean;
  target?: "item" | "background" | "both";
  categories?: FileCategory[];
  /** Optional file extensions (lowercase without dot, e.g. ["html", "htm"]) */
  extensions?: string[];
  group: "core" | "create" | "media" | "metadata" | "danger";
  children?: ContextAction[];
}

export interface AtelierModule {
  id: string;
  code: string;
  name: string;
  jpName: string;
  enabled: boolean;
  contextActions: ContextAction[];
}

export interface BackgroundJob {
  id: string;
  moduleId: string;
  label: string;
  targetFile: string;
  progress: number;
  status: "running" | "done" | "error";
  detail?: string;
}
