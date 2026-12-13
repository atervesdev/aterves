import { useCallback, useEffect, useRef, useState } from "react";
import type { DragState, WorkspaceItem } from "../types";

function detectDropTarget(
  x: number,
  y: number,
  draggedItem: WorkspaceItem
): { dropKind: "ashtray" | "folder" | null; dropRelDir: string | null } {
  const elements = document.elementsFromPoint(x, y);
  for (const el of elements) {
    const htmlEl = el as HTMLElement;
    const kind = htmlEl.dataset?.dropKind;
    if (kind === "ashtray") {
      return { dropKind: "ashtray", dropRelDir: null };
    }
    if (kind === "folder") {
      const targetRel = htmlEl.dataset?.dropRel ?? "";
      // Block dropping a folder onto itself or inside its own subtree
      if (
        draggedItem.category === "folder" &&
        (targetRel === draggedItem.relPath ||
          targetRel.startsWith(`${draggedItem.relPath}/`))
      ) {
        return { dropKind: null, dropRelDir: null };
      }
      return { dropKind: "folder", dropRelDir: targetRel };
    }
  }
  return { dropKind: null, dropRelDir: null };
}

interface UseDragAndDropOptions {
  onDropAshtray: (item: WorkspaceItem) => void;
  onDropFolder: (item: WorkspaceItem, targetRelDir: string, copyMode: boolean) => void;
}

export function useDragAndDrop({
  onDropAshtray,
  onDropFolder,
}: UseDragAndDropOptions) {
  const [dragState, setDragState] = useState<DragState | null>(null);
  const pendingDragRef = useRef<{
    item: WorkspaceItem;
    startX: number;
    startY: number;
  } | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  dragStateRef.current = dragState;

  const startDrag = useCallback((item: WorkspaceItem, e: React.PointerEvent) => {
    pendingDragRef.current = {
      item,
      startX: e.clientX,
      startY: e.clientY,
    };
  }, []);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      const active = dragStateRef.current;

      if (!active && pending) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) > 6) {
          const hit = detectDropTarget(e.clientX, e.clientY, pending.item);
          setDragState({
            item: pending.item,
            x: e.clientX,
            y: e.clientY,
            copyMode: e.ctrlKey,
            dropKind: hit.dropKind,
            dropRelDir: hit.dropRelDir,
          });
        }
        return;
      }

      if (active) {
        const hit = detectDropTarget(e.clientX, e.clientY, active.item);
        setDragState({
          ...active,
          x: e.clientX,
          y: e.clientY,
          copyMode: e.ctrlKey,
          dropKind: hit.dropKind,
          dropRelDir: hit.dropRelDir,
        });
      }
    };

    const onPointerUp = () => {
      const active = dragStateRef.current;
      pendingDragRef.current = null;
      if (!active) return;

      setDragState(null);
      if (active.dropKind === "ashtray") {
        onDropAshtray(active.item);
      } else if (active.dropKind === "folder" && active.dropRelDir !== null) {
        onDropFolder(active.item, active.dropRelDir, active.copyMode);
      }
    };

    const onKeyToggleCtrl = (e: KeyboardEvent) => {
      if (e.key === "Control" && dragStateRef.current) {
        setDragState((prev) => (prev ? { ...prev, copyMode: e.ctrlKey } : null));
      }
      if (e.key === "Escape" && (dragStateRef.current || pendingDragRef.current)) {
        pendingDragRef.current = null;
        setDragState(null);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyToggleCtrl);
    window.addEventListener("keyup", onKeyToggleCtrl);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyToggleCtrl);
      window.removeEventListener("keyup", onKeyToggleCtrl);
    };
  }, [onDropAshtray, onDropFolder]);

  return { dragState, startDrag };
}
