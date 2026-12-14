import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface ClipboardHistoryEntry {
  id: string;
  workspaceId: string;
  kind: "text" | "code" | "url" | "path" | "image" | string;
  content: string;
  preview: string;
  imagePath: string;
  pinned: boolean;
  createdAt: number;
}

export async function listClipboardHistory(
  query?: string,
  kind?: string,
  limit = 120
): Promise<ClipboardHistoryEntry[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<ClipboardHistoryEntry[]>("list_clipboard_history", {
    query: query?.trim() || null,
    kind: kind && kind !== "all" ? kind : null,
    limit,
  });
}

export async function recordClipboardEntry(input: {
  workspaceId?: string;
  kind?: string;
  content: string;
  preview?: string;
  imageBase64?: string;
}): Promise<ClipboardHistoryEntry | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await tauriInvoke<ClipboardHistoryEntry>("record_clipboard_entry", { input });
  } catch {
    return null;
  }
}

export async function togglePinClipboardEntry(id: string): Promise<boolean> {
  return tauriInvoke<boolean>("toggle_pin_clipboard_entry", { id });
}

export async function deleteClipboardEntry(id: string): Promise<void> {
  return tauriInvoke<void>("delete_clipboard_entry", { id });
}

export async function clearClipboardHistory(keepPinned = true): Promise<void> {
  return tauriInvoke<void>("clear_clipboard_history", { keepPinned });
}
