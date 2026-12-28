import type {
  AshtrayItem,
  FileCategory,
  LibraryItem,
  WorkspaceItem,
} from "../types";
import type { FileConflictChoice } from "../components/FileConflictModal";

export type ArrowDirectionKey =
  | "ArrowUp"
  | "ArrowDown"
  | "ArrowLeft"
  | "ArrowRight";

export interface PcEntryLike {
  name: string;
  ext: string;
  category: FileCategory;
  path: string;
  sizeBytes: number;
  sizeLabel: string;
  modified: string;
}

export interface SearchHitLike {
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
}

/** Normalize Windows/POSIX filesystem paths for case-insensitive comparison. */
export function normalizePathKey(path: string): string {
  return path.replace(/\//g, "\\").toLowerCase();
}

/** Build a normalized path lookup set for cut/dragged visual states. */
export function buildPathSet(
  items: readonly { path: string }[] | undefined | null
): Set<string> {
  if (!items || items.length === 0) return new Set<string>();
  return new Set(items.map((it) => normalizePathKey(it.path)));
}

/** Compute the number of grid columns that fit inside a container width. */
export function computeGridColumns(
  containerWidth: number,
  minColWidth: number,
  gapPx: number,
  padX = 0
): number {
  if (minColWidth <= 0) return 1;
  const innerWidth = Math.max(minColWidth, containerWidth - padX);
  const safeGap = Math.max(0, gapPx);
  return Math.max(
    1,
    Math.floor((innerWidth + safeGap) / (minColWidth + safeGap))
  );
}

/** Convert an arrow key into a linear index delta given layout geometry. */
export function computeArrowDelta(
  key: ArrowDirectionKey,
  isGrid: boolean,
  columns = 1
): number {
  const safeCols = Math.max(1, Math.floor(columns));
  if (key === "ArrowLeft") return -1;
  if (key === "ArrowRight") return 1;
  const stride = isGrid ? safeCols : 1;
  return key === "ArrowDown" ? stride : -stride;
}

/**
 * Compute the next focused index for keyboard arrow navigation in list or grid views.
 * Returns `-1` when `totalCount <= 0`.
 */
export function computeArrowNextIndex(
  currentIndex: number,
  totalCount: number,
  key: ArrowDirectionKey,
  columns = 1
): number {
  if (totalCount <= 0) return -1;
  const isGrid = columns > 1;
  const delta = computeArrowDelta(key, isGrid, columns);
  if (currentIndex < 0 || currentIndex >= totalCount) {
    return delta > 0 ? 0 : totalCount - 1;
  }
  const target = currentIndex + delta;
  if (target < 0) return 0;
  if (target >= totalCount) return totalCount - 1;
  return target;
}

/** True when the keyboard event originated from a text input, textarea, or contentEditable element. */
export function isTextInputTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    Boolean(el.isContentEditable)
  );
}

/** True if an extension represents an HTML document openable in a browser. */
export function isHtmlExtension(ext: string): boolean {
  const clean = ext.replace(/^\.+/, "").toLowerCase();
  return clean === "html" || clean === "htm";
}

/** Map a saved FileConflictChoice to the backend conflict strategy parameter. */
export function resolveConflictStrategy(
  appliedChoice: FileConflictChoice | null
): "ask" | "replace" | "rename" {
  if (appliedChoice === "replace") return "replace";
  if (appliedChoice === "rename") return "rename";
  return "ask";
}

/** Extract the parent relative directory from a slash- or backslash-delimited relPath. */
export function extractParentRelDir(relPath: string): string {
  const normalized = relPath.replace(/\\/g, "/");
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length <= 1) return "";
  return parts.slice(0, -1).join("/");
}

/** Convert a LibraryItem into a pseudo WorkspaceItem for editors, drag-drop, and context menus. */
export function libraryItemToWorkspaceItem(item: LibraryItem): WorkspaceItem {
  return {
    id: `lib:${item.bucket}:${item.relPath}`,
    index: "LIB",
    name: item.name,
    ext: item.ext,
    category: item.category,
    path: item.path,
    relPath: item.relPath,
    sizeBytes: item.sizeBytes,
    sizeLabel: item.sizeLabel,
    modified: item.modified,
    tags: [],
    note: "",
  };
}

/** Convert a This PC filesystem entry into a pseudo WorkspaceItem. */
export function pcEntryToWorkspaceItem(entry: PcEntryLike): WorkspaceItem {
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

/** Convert an openable AshtrayItem into a pseudo WorkspaceItem (returns null for folders or missing trash paths). */
export function ashtrayItemToWorkspaceItem(
  item: AshtrayItem
): WorkspaceItem | null {
  if (!item.trashPath || item.category === "folder") return null;
  return {
    index: "",
    id: item.fileId || item.id,
    name: item.name,
    ext: item.ext,
    category: item.category,
    relPath: item.originalRelPath,
    path: item.trashPath,
    sizeBytes: item.sizeBytes,
    sizeLabel: item.sizeLabel,
    modified: item.deletedAt,
    tags: item.tags,
    note: item.note,
  };
}

/** Convert a workspace/library deep-search hit into a WorkspaceItem. */
export function searchHitToWorkspaceItem(
  hit: SearchHitLike,
  indexLabel = "SEARCH"
): WorkspaceItem {
  return {
    id: hit.id,
    index: indexLabel,
    name: hit.name,
    ext: hit.ext,
    category: hit.category,
    path: hit.path,
    relPath: hit.relPath,
    sizeBytes: hit.sizeBytes,
    sizeLabel: hit.sizeLabel,
    modified: hit.modified,
    tags: hit.tags,
    note: hit.note,
  };
}
