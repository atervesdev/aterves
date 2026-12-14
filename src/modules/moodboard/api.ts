import { open } from "@tauri-apps/plugin-dialog";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { AshtrayItem, MoodboardEntry, MoodboardItem } from "../../core/types";

export async function listMoodboards(workspaceId: string): Promise<MoodboardEntry[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<MoodboardEntry[]>("list_moodboards", { workspaceId });
}

export async function createMoodboard(
  workspaceId: string,
  name: string
): Promise<MoodboardEntry> {
  return tauriInvoke<MoodboardEntry>("create_moodboard", { workspaceId, name });
}

export async function renameMoodboard(boardId: string, name: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("rename_moodboard", { boardId, name });
}

export async function updateMoodboardViewport(
  boardId: string,
  panX: number,
  panY: number,
  zoom: number
): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("update_moodboard_viewport", {
    boardId,
    panX,
    panY,
    zoom,
  });
}

export async function deleteMoodboard(boardId: string): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return tauriInvoke<number>("delete_moodboard", { boardId });
}

export async function listMoodboardItems(boardId: string): Promise<MoodboardItem[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<MoodboardItem[]>("list_moodboard_items", { boardId });
}

export async function addMoodboardTextItem(
  boardId: string,
  kind: "text" | "note" | "link" | "draw" | "shape",
  title: string,
  content: string,
  x: number,
  y: number,
  width?: number,
  height?: number,
  options?: {
    metaJson?: string;
    id?: string;
    zIndex?: number;
  }
): Promise<MoodboardItem> {
  return tauriInvoke<MoodboardItem>("add_moodboard_text_item", {
    boardId,
    kind,
    title,
    content,
    x,
    y,
    width: width ?? null,
    height: height ?? null,
    metaJson: options?.metaJson ?? null,
    id: options?.id ?? null,
    zIndex: options?.zIndex ?? null,
  });
}

export async function addMoodboardFileItem(
  boardId: string,
  sourcePath: string,
  x: number,
  y: number
): Promise<MoodboardItem> {
  return tauriInvoke<MoodboardItem>("add_moodboard_file_item", {
    boardId,
    sourcePath,
    x,
    y,
  });
}

export async function addMoodboardBytesItem(
  boardId: string,
  fileName: string,
  bytes: Uint8Array,
  x: number,
  y: number
): Promise<MoodboardItem> {
  return tauriInvoke<MoodboardItem>("add_moodboard_bytes_item", {
    boardId,
    fileName,
    bytes: Array.from(bytes),
    x,
    y,
  });
}

export async function updateMoodboardItem(
  itemId: string,
  patch: {
    title?: string;
    content?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    zIndex?: number;
    metaJson?: string;
  }
): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("update_moodboard_item", {
    itemId,
    title: patch.title ?? null,
    content: patch.content ?? null,
    x: patch.x ?? null,
    y: patch.y ?? null,
    width: patch.width ?? null,
    height: patch.height ?? null,
    zIndex: patch.zIndex ?? null,
    metaJson: patch.metaJson ?? null,
  });
}

export async function flickMoodboardItemToAshtray(
  itemId: string
): Promise<AshtrayItem> {
  return tauriInvoke<AshtrayItem>("flick_moodboard_item_to_ashtray", { itemId });
}

export async function deleteMoodboardItemPermanent(
  itemId: string
): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("delete_moodboard_item_permanent", { itemId });
}

export async function duplicateMoodboardItem(
  itemId: string,
  dx = 28,
  dy = 28
): Promise<MoodboardItem> {
  return tauriInvoke<MoodboardItem>("duplicate_moodboard_item", {
    itemId,
    dx,
    dy,
  });
}

export async function pickMoodboardFilesDialog(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  const selected = await open({
    multiple: true,
    directory: false,
    title: "Upload to Moodboard",
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}
