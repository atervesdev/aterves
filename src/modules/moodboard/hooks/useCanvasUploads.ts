import { useCallback, type Dispatch, type RefObject, type SetStateAction } from "react";
import { isTauriRuntime } from "../../../core/ipc";
import type { MoodboardEntry, MoodboardItem } from "../../../core/types";
import type { MultiSelectController } from "../../../core/hooks/useMultiSelect";
import { retrieveAshtrayToMoodboard } from "../../ashtray/api";
import {
  addMoodboardBytesItem,
  addMoodboardFileItem,
  flickMoodboardItemToAshtray,
  listMoodboardItems,
  pickMoodboardFilesDialog,
} from "../api";

interface UseCanvasUploadsOptions {
  board: MoodboardEntry | null;
  itemsRef: RefObject<MoodboardItem[]>;
  setItems: Dispatch<SetStateAction<MoodboardItem[]>>;
  itemSelection: MultiSelectController<string>;
  viewportCenter: () => { x: number; y: number };
  fileInputRef: RefObject<HTMLInputElement | null>;
  onItemsChanged: () => void;
  history: {
    push: (entry: {
      label: string;
      undo: () => void | Promise<void>;
      redo: () => void | Promise<void>;
    }) => void;
  };
}

export function useCanvasUploads({
  board,
  itemsRef,
  setItems,
  itemSelection,
  viewportCenter,
  fileInputRef,
  onItemsChanged,
  history,
}: UseCanvasUploadsOptions) {
  const pushAddedFilesHistory = useCallback(
    (boardId: string, added: MoodboardItem[], errorLabel: string) => {
      const addedSnapshots = added.map((a) => ({ ...a }));
      let ashIds: string[] = [];
      history.push({
        label: added.length > 1 ? `Add ${added.length} files` : "Add file",
        undo: async () => {
          const ids = new Set(addedSnapshots.map((a) => a.id));
          setItems((prev) => prev.filter((it) => !ids.has(it.id)));
          if (isTauriRuntime()) {
            ashIds = [];
            for (const snap of addedSnapshots) {
              try {
                ashIds.push((await flickMoodboardItemToAshtray(snap.id)).id);
              } catch (err) {
                console.error(errorLabel, err);
              }
            }
            onItemsChanged();
          }
        },
        redo: async () => {
          if (isTauriRuntime()) {
            for (const ashId of ashIds) await retrieveAshtrayToMoodboard(ashId, boardId);
            setItems(await listMoodboardItems(boardId));
            onItemsChanged();
          } else {
            setItems((prev) => [...prev, ...addedSnapshots]);
          }
        },
      });
    },
    [history, onItemsChanged, setItems]
  );

  const addFilePathsAt = useCallback(
    async (paths: string[], baseX: number, baseY: number) => {
      if (!board || paths.length === 0) return;
      const added: MoodboardItem[] = [];
      for (let i = 0; i < paths.length; i++) {
        try {
          added.push(
            await addMoodboardFileItem(board.id, paths[i], baseX + i * 28, baseY + i * 28)
          );
        } catch (err) {
          console.error("Failed to add file to moodboard:", paths[i], err);
        }
      }
      if (added.length === 0) return;
      setItems((prev) => [...prev, ...added]);
      itemSelection.setSelection(added.map((a) => a.id));
      onItemsChanged();
      pushAddedFilesHistory(board.id, added, "Undo file add failed:");
    },
    [board, itemSelection, onItemsChanged, pushAddedFilesHistory, setItems]
  );

  const addBrowserFilesAt = useCallback(
    async (files: File[], baseX: number, baseY: number) => {
      if (!board || files.length === 0) return;
      const added: MoodboardItem[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        try {
          if (isTauriRuntime()) {
            const buf = await f.arrayBuffer();
            added.push(
              await addMoodboardBytesItem(
                board.id,
                f.name || `upload-${Date.now()}.bin`,
                new Uint8Array(buf),
                baseX + i * 28,
                baseY + i * 28
              )
            );
          } else {
            const url = URL.createObjectURL(f);
            const kind = f.type.startsWith("image/")
              ? "image"
              : f.type.startsWith("video/")
              ? "video"
              : f.type.startsWith("audio/")
              ? "audio"
              : "file";
            added.push({
              id: `MBI-${Date.now()}-${i}`,
              boardId: board.id,
              workspaceId: board.workspaceId,
              kind,
              title: f.name,
              content: "",
              assetPath: url,
              ext: f.name.split(".").pop()?.toUpperCase() || "FILE",
              sizeBytes: f.size,
              sizeLabel: `${Math.round(f.size / 1024)} KB`,
              x: baseX + i * 28,
              y: baseY + i * 28,
              width: kind === "video" ? 380 : kind === "image" ? 320 : 280,
              height: kind === "video" || kind === "image" ? 240 : 120,
              zIndex: itemsRef.current.reduce((m, it) => Math.max(m, it.zIndex), 0) + 1 + i,
              metaJson: "{}",
              createdAt: Date.now(),
              updatedAt: Date.now(),
            });
          }
        } catch (err) {
          console.error("Failed to add uploaded file:", f.name, err);
        }
      }
      if (added.length === 0) return;
      setItems((prev) => [...prev, ...added]);
      itemSelection.setSelection(added.map((a) => a.id));
      onItemsChanged();
      pushAddedFilesHistory(board.id, added, "Undo upload failed:");
    },
    [board, itemSelection, itemsRef, onItemsChanged, pushAddedFilesHistory, setItems]
  );

  const handleUploadClick = useCallback(async () => {
    if (!board) return;
    if (isTauriRuntime()) {
      const paths = await pickMoodboardFilesDialog();
      if (paths.length > 0) {
        const center = viewportCenter();
        await addFilePathsAt(paths, center.x - 140, center.y - 100);
      }
    } else {
      fileInputRef.current?.click();
    }
  }, [addFilePathsAt, board, fileInputRef, viewportCenter]);

  return { addFilePathsAt, addBrowserFilesAt, handleUploadClick };
}
