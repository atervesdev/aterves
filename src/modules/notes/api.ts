import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { NoteItem } from "../../core/types";

export async function listNotes(workspaceId: string): Promise<NoteItem[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<NoteItem[]>("list_notes", { workspaceId });
}

export async function createNote(
  workspaceId: string,
  title: string,
  content: string,
  color?: string
): Promise<NoteItem> {
  return tauriInvoke<NoteItem>("create_note", {
    workspaceId,
    title,
    content,
    color: color ?? "paper",
  });
}

export async function updateNote(
  id: string,
  title: string,
  content: string,
  pinned: boolean,
  color?: string
): Promise<NoteItem> {
  return tauriInvoke<NoteItem>("update_note", {
    id,
    title,
    content,
    pinned,
    color,
  });
}

export async function deleteNote(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return tauriInvoke<void>("delete_note", { id });
}

export function deriveNoteTitle(rawTitle: string, content: string): string {
  const trimmed = rawTitle.trim();
  if (trimmed) return trimmed;
  for (const line of content.split(/\r?\n/)) {
    const cleaned = line.trim().replace(/^#+\s*/, "").trim();
    if (cleaned) {
      return cleaned.length > 64 ? `${cleaned.slice(0, 64)}…` : cleaned;
    }
  }
  return "Untitled Note";
}
