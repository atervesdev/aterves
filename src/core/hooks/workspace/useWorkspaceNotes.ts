import { useCallback, useState } from "react";
import { isTauriRuntime } from "../../ipc";
import { notifyError } from "../../notifications";
import type { NoteItem, WorkspaceItem } from "../../types";
import {
  createNote,
  deleteNote,
  deriveNoteTitle,
  updateNote as updateNoteApi,
} from "../../../modules/notes/api";
import { createFileWithContent } from "../../../modules/smart-clipboard/api";

interface UseWorkspaceNotesOptions {
  activeWorkspaceId: string;
  activeRelDir: string;
  refreshCurrent: () => Promise<void>;
}

export function useWorkspaceNotes({
  activeWorkspaceId,
  activeRelDir,
  refreshCurrent,
}: UseWorkspaceNotesOptions) {
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  const addQuickNote = useCallback(
    async (title: string, content: string, color?: string): Promise<NoteItem | null> => {
      if (!activeWorkspaceId) return null;
      const finalColor = color ?? "paper";
      if (isTauriRuntime()) {
        const created = await createNote(activeWorkspaceId, title, content, finalColor);
        setNotes((prev) => {
          const next = [created, ...prev.filter((n) => n.id !== created.id)];
          return next.sort(
            (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
          );
        });
        return created;
      }
      const now = Math.floor(Date.now() / 1000);
      const local: NoteItem = {
        id: `NT-${Date.now()}`,
        workspaceId: activeWorkspaceId,
        title: deriveNoteTitle(title, content),
        content,
        pinned: false,
        color: finalColor,
        createdAt: now,
        updatedAt: now,
      };
      setNotes((prev) => [local, ...prev]);
      return local;
    },
    [activeWorkspaceId]
  );

  const saveNoteItem = useCallback(
    async (
      id: string,
      title: string,
      content: string,
      pinned: boolean,
      color?: string
    ) => {
      const fallbackTitle = deriveNoteTitle(title, content);
      const now = Math.floor(Date.now() / 1000);
      setNotes((prev) =>
        prev
          .map((n) =>
            n.id === id
              ? {
                  ...n,
                  title: fallbackTitle,
                  content,
                  pinned,
                  color: color ?? n.color ?? "paper",
                  updatedAt: now,
                }
              : n
          )
          .sort(
            (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
          )
      );
      if (isTauriRuntime()) {
        const updated = await updateNoteApi(id, title, content, pinned, color).catch(
          (err) => {
            console.error(err);
            return null;
          }
        );
        if (updated) {
          setNotes((prev) =>
            prev
              .map((n) => (n.id === id ? updated : n))
              .sort(
                (a, b) =>
                  Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
              )
          );
        }
      }
    },
    []
  );

  const removeNoteItem = useCallback(
    async (id: string) => {
      if (isTauriRuntime()) {
        try {
          await deleteNote(id);
          setNotes((prev) => prev.filter((n) => n.id !== id));
        } catch (err) {
          notifyError("Failed to move note to Ashtray", err, {
            category: "files",
            source: "Notes",
            workspaceId: activeWorkspaceId,
          });
        }
        return;
      }
      setNotes((prev) => prev.filter((n) => n.id !== id));
    },
    [activeWorkspaceId]
  );

  const exportNoteToWorkspace = useCallback(
    async (note: NoteItem): Promise<WorkspaceItem | null> => {
      if (!activeWorkspaceId) return null;
      const safeBase =
        note.title
          .replace(/[<>:"/\\|?*]/g, "_")
          .replace(/\s+/g, "_")
          .slice(0, 64) || "note";
      const filename = safeBase.toLowerCase().endsWith(".md")
        ? safeBase
        : `${safeBase}.md`;
      const body = note.content.trim().startsWith("#")
        ? note.content
        : `# ${note.title}\n\n${note.content}`;
      if (isTauriRuntime()) {
        const created = await createFileWithContent(
          activeWorkspaceId,
          activeRelDir,
          filename,
          body
        );
        await refreshCurrent();
        return created;
      }
      return null;
    },
    [activeRelDir, activeWorkspaceId, refreshCurrent]
  );

  return {
    notes,
    setNotes,
    activeNoteId,
    setActiveNoteId,
    addQuickNote,
    saveNoteItem,
    removeNoteItem,
    exportNoteToWorkspace,
  };
}
