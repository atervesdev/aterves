import { useCallback, useRef, type Dispatch, type RefObject, type SetStateAction } from "react";
import { isTauriRuntime } from "../../../core/ipc";
import type { MoodboardEntry, MoodboardItem } from "../../../core/types";
import type { MultiSelectController } from "../../../core/hooks/useMultiSelect";
import { retrieveAshtrayToMoodboard } from "../../ashtray/api";
import { setLastNoteColor } from "../../notes/colors";
import {
  addMoodboardTextItem,
  deleteMoodboardItemPermanent,
  duplicateMoodboardItem,
  flickMoodboardItemToAshtray,
  listMoodboardItems,
  updateMoodboardItem,
} from "../api";
import { useCanvasUploads } from "./useCanvasUploads";
import { INTERNAL_CLIPBOARD_MARKER, isVectorOrTextKind } from "../canvasHelpers";
import type { AlignMode } from "../FloatingToolbar";
import {
  parseItemMeta,
  patchItemMeta,
  serializeItemMeta,
  type MoodboardItemMeta,
  type MoodboardTool,
} from "../types";

interface HistoryController {
  push: (entry: {
    label: string;
    undo: () => void | Promise<void>;
    redo: () => void | Promise<void>;
  }) => void;
}

interface UseCanvasItemActionsOptions {
  board: MoodboardEntry | null;
  itemsRef: RefObject<MoodboardItem[]>;
  setItems: Dispatch<SetStateAction<MoodboardItem[]>>;
  selectedIdsRef: RefObject<string[]>;
  itemSelection: MultiSelectController<string>;
  editingItemId: string | null;
  setEditingItemId: Dispatch<SetStateAction<string | null>>;
  setTool: Dispatch<SetStateAction<MoodboardTool>>;
  setNoteColor: Dispatch<SetStateAction<string>>;
  history: HistoryController;
  viewportCenter: () => { x: number; y: number };
  fileInputRef: RefObject<HTMLInputElement | null>;
  onItemsChanged: () => void;
}

export function useCanvasItemActions({
  board,
  itemsRef,
  setItems,
  selectedIdsRef,
  itemSelection,
  editingItemId,
  setEditingItemId,
  setTool,
  setNoteColor,
  history,
  viewportCenter,
  fileInputRef,
  onItemsChanged,
}: UseCanvasItemActionsOptions) {
  const textSaveTimers = useRef<Map<string, number>>(new Map());
  const editOriginRef = useRef<{ id: string; title: string; content: string } | null>(null);
  const internalClipboardRef = useRef<{
    items: MoodboardItem[];
    pasteCount: number;
  } | null>(null);

  const restoreVectorOrTextItem = useCallback(
    async (snapshot: MoodboardItem) => {
      if (!board) return;
      if (!isTauriRuntime()) {
        setItems((prev) =>
          prev.some((i) => i.id === snapshot.id) ? prev : [...prev, snapshot]
        );
        return;
      }
      const kind = (isVectorOrTextKind(snapshot.kind) ? snapshot.kind : "text") as
        | "text"
        | "note"
        | "link"
        | "draw"
        | "shape";
      const restored = await addMoodboardTextItem(
        board.id,
        kind,
        snapshot.title,
        snapshot.content,
        snapshot.x,
        snapshot.y,
        snapshot.width,
        snapshot.height,
        { metaJson: snapshot.metaJson, id: snapshot.id, zIndex: snapshot.zIndex }
      );
      setItems((prev) =>
        prev.some((i) => i.id === restored.id) ? prev : [...prev, restored]
      );
      onItemsChanged();
    },
    [board, onItemsChanged, setItems]
  );

  const removeItemPermanent = useCallback(
    async (itemId: string) => {
      setItems((prev) => prev.filter((it) => it.id !== itemId));
      if (isTauriRuntime()) {
        await deleteMoodboardItemPermanent(itemId);
        onItemsChanged();
      }
    },
    [onItemsChanged, setItems]
  );

  const createCanvasItem = useCallback(
    async (
      kind: "text" | "note" | "link" | "draw" | "shape",
      params: {
        x: number;
        y: number;
        width?: number;
        height?: number;
        title?: string;
        content?: string;
        meta?: MoodboardItemMeta;
      },
      options?: {
        selectAfter?: boolean;
        editAfter?: boolean;
        historyLabel?: string;
      }
    ): Promise<MoodboardItem | null> => {
      if (!board) return null;
      const metaJson = params.meta ? serializeItemMeta(params.meta) : "{}";
      const title = params.title ?? "";
      const content = params.content ?? "";

      let created: MoodboardItem;
      if (!isTauriRuntime()) {
        const defaultW =
          kind === "link" ? 300 : kind === "note" ? 240 : kind === "text" ? 220 : kind === "shape" ? 180 : 120;
        const defaultH =
          kind === "link" ? 112 : kind === "note" ? 180 : kind === "text" ? 44 : kind === "shape" ? 120 : 120;
        created = {
          id: `MBI-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          boardId: board.id,
          workspaceId: board.workspaceId,
          kind,
          title,
          content,
          assetPath: "",
          ext: kind === "link" ? "URL" : kind === "note" ? "NOTE" : kind === "draw" ? "INK" : kind === "shape" ? "SVG" : "TXT",
          sizeBytes: content.length + metaJson.length,
          sizeLabel: `${content.length} B`,
          x: params.x,
          y: params.y,
          width: params.width ?? defaultW,
          height: params.height ?? defaultH,
          zIndex: itemsRef.current.reduce((m, i) => Math.max(m, i.zIndex), 0) + 1,
          metaJson,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setItems((prev) => [...prev, created]);
      } else {
        try {
          created = await addMoodboardTextItem(
            board.id,
            kind,
            title,
            content,
            params.x,
            params.y,
            params.width,
            params.height,
            { metaJson }
          );
          setItems((prev) => [...prev, created]);
          onItemsChanged();
        } catch (err) {
          console.error("Failed to create moodboard item:", err);
          return null;
        }
      }

      if (options?.selectAfter !== false) itemSelection.selectOne(created.id);
      if (options?.editAfter) {
        editOriginRef.current = { id: created.id, title: created.title, content: created.content };
        setEditingItemId(created.id);
      }

      const snapshot = { ...created };
      const label =
        options?.historyLabel ??
        (kind === "draw" ? "Draw stroke" : kind === "note" ? "Add note" : kind === "text" ? "Add text" : kind === "shape" ? "Add shape" : "Add link");

      history.push({
        label,
        undo: async () => { await removeItemPermanent(snapshot.id); },
        redo: async () => {
          await restoreVectorOrTextItem(snapshot);
          if (options?.selectAfter !== false) itemSelection.selectOne(snapshot.id);
        },
      });
      return created;
    },
    [board, history, itemSelection, itemsRef, onItemsChanged, removeItemPermanent, restoreVectorOrTextItem, setEditingItemId, setItems]
  );

  const { addFilePathsAt, addBrowserFilesAt, handleUploadClick } = useCanvasUploads({
    board,
    itemsRef,
    setItems,
    itemSelection,
    viewportCenter,
    fileInputRef,
    onItemsChanged,
    history,
  });

  const deleteItemsToAshtray = useCallback(
    async (idsToDelete: string[]) => {
      if (!board || idsToDelete.length === 0) return;
      const targetSet = new Set(idsToDelete);
      const snapshots = itemsRef.current.filter((it) => targetSet.has(it.id)).map((it) => ({ ...it }));
      if (snapshots.length === 0) return;
      setItems((prev) => prev.filter((it) => !targetSet.has(it.id)));
      itemSelection.clearSelection();
      if (editingItemId && targetSet.has(editingItemId)) setEditingItemId(null);

      const boardId = board.id;
      let ashIds: string[] = [];
      if (isTauriRuntime()) {
        for (const snap of snapshots) {
          try { ashIds.push((await flickMoodboardItemToAshtray(snap.id)).id); }
          catch (err) { console.error("Failed to flick moodboard item to ashtray:", err); }
        }
        onItemsChanged();
      }
      history.push({
        label: snapshots.length > 1 ? `Delete ${snapshots.length} items` : "Delete item",
        undo: async () => {
          if (isTauriRuntime()) {
            for (const ashId of ashIds) {
              try { await retrieveAshtrayToMoodboard(ashId, boardId); } catch (err) { console.error("Failed to undo delete:", err); }
            }
            setItems(await listMoodboardItems(boardId));
            itemSelection.setSelection(snapshots.map((s) => s.id));
            onItemsChanged();
          } else {
            setItems((prev) => [...prev, ...snapshots]);
            itemSelection.setSelection(snapshots.map((s) => s.id));
          }
        },
        redo: async () => {
          const ids = new Set(snapshots.map((s) => s.id));
          setItems((prev) => prev.filter((it) => !ids.has(it.id)));
          itemSelection.clearSelection();
          if (isTauriRuntime()) {
            ashIds = [];
            for (const snap of snapshots) {
              try { ashIds.push((await flickMoodboardItemToAshtray(snap.id)).id); } catch (err) { console.error("Failed to redo delete:", err); }
            }
            onItemsChanged();
          }
        },
      });
    },
    [board, editingItemId, history, itemSelection, itemsRef, onItemsChanged, setEditingItemId, setItems]
  );

  const duplicateItems = useCallback(
    async (sourceItems: MoodboardItem[], dx = 28, dy = 28) => {
      if (!board || sourceItems.length === 0) return;
      const createdList: MoodboardItem[] = [];
      for (const src of sourceItems) {
        if (isTauriRuntime()) {
          try {
            createdList.push(await duplicateMoodboardItem(src.id, dx, dy));
          } catch (err) {
            if (isVectorOrTextKind(src.kind)) {
              createdList.push(
                await addMoodboardTextItem(board.id, src.kind as "text" | "note" | "link" | "draw" | "shape", src.title, src.content, src.x + dx, src.y + dy, src.width, src.height, { metaJson: src.metaJson })
              );
            } else {
              console.error("Failed to duplicate item:", err);
            }
          }
        } else {
          const maxZ = itemsRef.current.reduce((m, it) => Math.max(m, it.zIndex), 0);
          createdList.push({
            ...src,
            id: `MBI-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            x: src.x + dx,
            y: src.y + dy,
            zIndex: maxZ + 1 + createdList.length,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
        }
      }
      if (createdList.length === 0) return;
      setItems((prev) => [...prev, ...createdList]);
      itemSelection.setSelection(createdList.map((c) => c.id));
      onItemsChanged();

      const boardId = board.id;
      const snapshots = createdList.map((c) => ({ ...c }));
      let ashIds: string[] = [];
      history.push({
        label: snapshots.length > 1 ? `Duplicate ${snapshots.length} items` : "Duplicate item",
        undo: async () => {
          const ids = new Set(snapshots.map((s) => s.id));
          setItems((prev) => prev.filter((it) => !ids.has(it.id)));
          itemSelection.clearSelection();
          if (isTauriRuntime()) {
            ashIds = [];
            for (const snap of snapshots) {
              if (isVectorOrTextKind(snap.kind)) await deleteMoodboardItemPermanent(snap.id);
              else ashIds.push((await flickMoodboardItemToAshtray(snap.id)).id);
            }
            onItemsChanged();
          }
        },
        redo: async () => {
          if (isTauriRuntime()) {
            for (const snap of snapshots) if (isVectorOrTextKind(snap.kind)) await restoreVectorOrTextItem(snap);
            for (const ashId of ashIds) await retrieveAshtrayToMoodboard(ashId, boardId);
            setItems(await listMoodboardItems(boardId));
            itemSelection.setSelection(snapshots.map((s) => s.id));
            onItemsChanged();
          } else {
            setItems((prev) => [...prev, ...snapshots]);
            itemSelection.setSelection(snapshots.map((s) => s.id));
          }
        },
      });
    },
    [board, history, itemSelection, itemsRef, onItemsChanged, restoreVectorOrTextItem, setItems]
  );

  const patchSelectedMeta = useCallback(
    (patch: Partial<MoodboardItemMeta>, label = "Update style") => {
      const idSet = new Set(selectedIdsRef.current);
      if (idSet.size === 0) return;
      const before = new Map<string, string>();
      const after = new Map<string, string>();
      for (const it of itemsRef.current) {
        if (!idSet.has(it.id)) continue;
        before.set(it.id, it.metaJson);
        after.set(it.id, patchItemMeta(it.metaJson, patch));
      }
      if (patch.noteColor) { setNoteColor(patch.noteColor); setLastNoteColor(patch.noteColor); }
      const applyMap = (map: Map<string, string>) => {
        setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, metaJson: map.get(it.id)! } : it)));
        for (const [id, metaJson] of map.entries()) void updateMoodboardItem(id, { metaJson }).catch(console.error);
      };
      applyMap(after);
      history.push({ label, undo: () => applyMap(before), redo: () => applyMap(after) });
    },
    [history, itemsRef, selectedIdsRef, setItems, setNoteColor]
  );

  const reorderSelectedZ = useCallback(
    (direction: "front" | "back") => {
      const idSet = new Set(selectedIdsRef.current);
      const targets = itemsRef.current.filter((it) => idSet.has(it.id)).sort((a, b) => a.zIndex - b.zIndex);
      if (targets.length === 0) return;
      const before = new Map<string, number>();
      const after = new Map<string, number>();
      if (direction === "front") {
        const maxZ = itemsRef.current.reduce((m, it) => Math.max(m, it.zIndex), 0);
        targets.forEach((it, idx) => { before.set(it.id, it.zIndex); after.set(it.id, maxZ + 1 + idx); });
      } else {
        const minZ = itemsRef.current.reduce((m, it) => Math.min(m, it.zIndex), Infinity);
        const baseZ = Math.min(0, minZ) - targets.length;
        targets.forEach((it, idx) => { before.set(it.id, it.zIndex); after.set(it.id, baseZ + idx); });
      }
      const applyZ = (map: Map<string, number>) => {
        setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, zIndex: map.get(it.id)! } : it)));
        for (const [id, zIndex] of map.entries()) void updateMoodboardItem(id, { zIndex }).catch(console.error);
      };
      applyZ(after);
      history.push({ label: direction === "front" ? "Bring to front" : "Send to back", undo: () => applyZ(before), redo: () => applyZ(after) });
    },
    [history, itemsRef, selectedIdsRef, setItems]
  );

  const toggleLockSelected = useCallback(() => {
    const idSet = new Set(selectedIdsRef.current);
    const targets = itemsRef.current.filter((it) => idSet.has(it.id));
    if (targets.length === 0) return;
    const allLocked = targets.every((it) => Boolean(parseItemMeta(it.metaJson).locked));
    patchSelectedMeta({ locked: !allLocked }, allLocked ? "Unlock items" : "Lock items");
  }, [itemsRef, patchSelectedMeta, selectedIdsRef]);

  const alignSelected = useCallback(
    (mode: AlignMode) => {
      const idSet = new Set(selectedIdsRef.current);
      const targets = itemsRef.current.filter((it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked);
      if (targets.length < 2) return;
      const before = new Map<string, { x: number; y: number }>();
      const after = new Map<string, { x: number; y: number }>();
      for (const it of targets) before.set(it.id, { x: it.x, y: it.y });
      const minX = Math.min(...targets.map((i) => i.x));
      const maxX = Math.max(...targets.map((i) => i.x + i.width));
      const minY = Math.min(...targets.map((i) => i.y));
      const maxY = Math.max(...targets.map((i) => i.y + i.height));
      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;

      if (mode === "distributeH" && targets.length >= 3) {
        const sorted = [...targets].sort((a, b) => a.x - b.x);
        const gap = (maxX - minX - sorted.reduce((acc, it) => acc + it.width, 0)) / (sorted.length - 1);
        let cursor = minX;
        for (const it of sorted) { after.set(it.id, { x: cursor, y: it.y }); cursor += it.width + gap; }
      } else if (mode === "distributeV" && targets.length >= 3) {
        const sorted = [...targets].sort((a, b) => a.y - b.y);
        const gap = (maxY - minY - sorted.reduce((acc, it) => acc + it.height, 0)) / (sorted.length - 1);
        let cursor = minY;
        for (const it of sorted) { after.set(it.id, { x: it.x, y: cursor }); cursor += it.height + gap; }
      } else {
        for (const it of targets) {
          let nx = it.x; let ny = it.y;
          if (mode === "left") nx = minX;
          if (mode === "centerX") nx = midX - it.width / 2;
          if (mode === "right") nx = maxX - it.width;
          if (mode === "top") ny = minY;
          if (mode === "centerY") ny = midY - it.height / 2;
          if (mode === "bottom") ny = maxY - it.height;
          after.set(it.id, { x: nx, y: ny });
        }
      }
      const applyPos = (map: Map<string, { x: number; y: number }>) => {
        setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, ...map.get(it.id)! } : it)));
        for (const [id, p] of map.entries()) void updateMoodboardItem(id, { x: p.x, y: p.y }).catch(console.error);
      };
      applyPos(after);
      history.push({ label: "Align items", undo: () => applyPos(before), redo: () => applyPos(after) });
    },
    [history, itemsRef, selectedIdsRef, setItems]
  );

  const handleSelectAll = useCallback(() => {
    if (itemsRef.current.length === 0) return;
    const unlocked = itemsRef.current.filter((it) => !parseItemMeta(it.metaJson).locked);
    itemSelection.selectAll((unlocked.length > 0 ? unlocked : itemsRef.current).map((it) => it.id));
    setTool("select");
  }, [itemSelection, itemsRef, setTool]);

  const handleCopySelected = useCallback(() => {
    const idSet = new Set(selectedIdsRef.current);
    const copied = itemsRef.current.filter((it) => idSet.has(it.id)).map((it) => ({ ...it }));
    if (copied.length === 0) return;
    internalClipboardRef.current = { items: copied, pasteCount: 0 };
    void navigator.clipboard?.writeText(INTERNAL_CLIPBOARD_MARKER).catch(() => {});
  }, [itemsRef, selectedIdsRef]);

  const handleStartEdit = useCallback((itemId: string) => {
    const found = itemsRef.current.find((it) => it.id === itemId);
    if (!found) return;
    if (editOriginRef.current?.id !== itemId) {
      editOriginRef.current = { id: found.id, title: found.title, content: found.content };
    }
    setEditingItemId(itemId);
  }, [itemsRef, setEditingItemId]);

  const handleEndEdit = useCallback((itemId: string) => {
    setEditingItemId((cur) => (cur === itemId ? null : cur));
    const origin = editOriginRef.current;
    if (!origin || origin.id !== itemId) return;
    editOriginRef.current = null;
    const cur = itemsRef.current.find((it) => it.id === itemId);
    if (!cur || (cur.title === origin.title && cur.content === origin.content)) return;
    const before = { title: origin.title, content: origin.content };
    const after = { title: cur.title, content: cur.content };
    history.push({
      label: "Edit text",
      undo: () => {
        setItems((prev) => prev.map((it) => (it.id === itemId ? { ...it, ...before } : it)));
        void updateMoodboardItem(itemId, before).catch(console.error);
      },
      redo: () => {
        setItems((prev) => prev.map((it) => (it.id === itemId ? { ...it, ...after } : it)));
        void updateMoodboardItem(itemId, after).catch(console.error);
      },
    });
  }, [history, itemsRef, setEditingItemId, setItems]);

  const handleItemTextChange = useCallback((itemId: string, patch: { title?: string; content?: string }) => {
    setItems((prev) => prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it)));
    const prevTimer = textSaveTimers.current.get(itemId);
    if (prevTimer) window.clearTimeout(prevTimer);
    textSaveTimers.current.set(
      itemId,
      window.setTimeout(() => {
        void updateMoodboardItem(itemId, patch).catch(console.error);
        textSaveTimers.current.delete(itemId);
      }, 350)
    );
  }, [setItems]);

  const handleAutoFitHeight = useCallback((itemId: string, height: number) => {
    setItems((prev) => prev.map((it) => (it.id === itemId ? { ...it, height } : it)));
    void updateMoodboardItem(itemId, { height }).catch(console.error);
  }, [setItems]);

  return {
    internalClipboardRef,
    restoreVectorOrTextItem,
    removeItemPermanent,
    createCanvasItem,
    addFilePathsAt,
    addBrowserFilesAt,
    handleUploadClick,
    deleteItemsToAshtray,
    duplicateItems,
    patchSelectedMeta,
    reorderSelectedZ,
    toggleLockSelected,
    alignSelected,
    handleSelectAll,
    handleCopySelected,
    handleStartEdit,
    handleEndEdit,
    handleItemTextChange,
    handleAutoFitHeight,
  };
}
