export type FileCategory = "folder" | "code" | "video" | "audio" | "image" | "text";

export type ExplorerViewMode =
  | "extra-large"
  | "large"
  | "medium"
  | "small"
  | "list"
  | "details";

export interface MediaSpecs {
  format?: string;
  audio?: string;
  subtitleTracks?: string[];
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
  aiTagStatus?: "none" | "running" | "done" | "skipped" | "failed";
  aiTagError?: string;
  aiTagAttempts?: number;
}

export type WorkspaceOrganizationMode = "folder" | "virtual";

export type LibraryBucket = string;

export interface LibraryItem {
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  relPath: string;
  isDir: boolean;
  sizeBytes: number;
  sizeLabel: string;
  modified: string;
  modifiedUnix: number;
  bucket: LibraryBucket;
}

export interface LibraryCounts {
  documents: number;
  pictures: number;
  audio: number;
  videos: number;
  [bucket: string]: number;
}

export interface AtervesRootStatus {
  configured: boolean;
  rootDir: string | null;
  configuredHint: string | null;
  missingOnDisk: boolean;
  roots: string[];
}

export interface WorkspaceEntry {
  id: string;
  name: string;
  jpLabel: string;
  path: string;
  memo: string;
  itemCount: number;
  isProjectFolder?: boolean;
  isGitRepo?: boolean;
  autoTagEnabled?: boolean;
  autoSortEnabled?: boolean;
  organizationMode?: WorkspaceOrganizationMode;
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
  sourceKind?:
    | "workspace"
    | "moodboard"
    | "downloads"
    | "library"
    | "library_root"
    | "youtube"
    | "note";
  moodboardId?: string | null;
  moodboardName?: string | null;
  libraryBucket?: LibraryBucket | null;
  payloadJson?: string | null;
  trashPath?: string | null;
}

export interface DownloadItem {
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  isDir: boolean;
  sizeBytes: number;
  sizeLabel: string;
  modified: string;
  modifiedUnix: number;
}

export type MoodboardItemKind =
  | "text"
  | "note"
  | "draw"
  | "shape"
  | "image"
  | "video"
  | "audio"
  | "link"
  | "file";

export interface MoodboardEntry {
  id: string;
  workspaceId: string;
  name: string;
  panX: number;
  panY: number;
  zoom: number;
  itemCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface MoodboardItem {
  id: string;
  boardId: string;
  workspaceId: string;
  kind: MoodboardItemKind;
  title: string;
  content: string;
  assetPath: string;
  ext: string;
  sizeBytes: number;
  sizeLabel: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  metaJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface EmbeddedYoutubeItem {
  id: string;
  workspaceId: string;
  videoId: string;
  url: string;
  title: string;
  note: string;
  createdAt: number;
}

export interface NoteItem {
  id: string;
  workspaceId: string;
  title: string;
  content: string;
  pinned: boolean;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export type DragSourceKind = "workspace" | "library" | "this-pc";

export type DropTargetKind =
  | "ashtray"
  | "folder"
  | "library"
  | "library-folder"
  | "pc-folder"
  | "vault";

export interface DragState {
  item: WorkspaceItem;
  items: WorkspaceItem[];
  sourceKind: DragSourceKind;
  sourceBucket?: LibraryBucket;
  x: number;
  y: number;
  copyMode: boolean;
  dropKind: DropTargetKind | null;
  dropRelDir: string | null;
  dropBucket?: LibraryBucket | null;
}

export interface FileClipboardState {
  mode: "copy" | "cut";
  sourceKind: DragSourceKind;
  workspaceId?: string;
  sourceBucket?: LibraryBucket;
  items: WorkspaceItem[];
  copiedPathsText: string;
}

export type WorkspaceTabKind =
  | "home"
  | "explorer"
  | "editor"
  | "downloads"
  | "this-pc"
  | "library-documents"
  | "library-pictures"
  | "library-audio"
  | "library-videos"
  | "library-custom"
  | "ashtray"
  | "plugin";

export interface WorkspaceTab {
  id: string;
  kind: WorkspaceTabKind;
  workspaceId: string;
  relDir?: string;
  libraryFolder?: string;
  pluginId?: string;
  pluginState?: unknown;
  item?: WorkspaceItem;
  dirty?: boolean;
  pinned?: boolean;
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
