import { useCallback, useEffect, useRef, useState } from "react";
import type { DragState, WorkspaceItem } from "../types";

function detectDropTarget(
  x: number,
  y: number,
  draggedItems: WorkspaceItem[]
): { dropKind: "ashtray" | "folder" | "library" | "vault" | null; dropRelDir: string | null } {
  const elements = document.elementsFromPoint(x, y);
  for (const el of elements) {
    const htmlEl = el as HTMLElement;
    const kind = htmlEl.dataset?.dropKind;
    if (kind === "ashtray") {
      return { dropKind: "ashtray", dropRelDir: null };
    }
    if (kind === "vault") {
      const hasFile = draggedItems.some((item) => item.category !== "folder");
      if (hasFile) {
        return { dropKind: "vault", dropRelDir: null };
      }
      return { dropKind: null, dropRelDir: null };
    }
    if (kind === "library") {
      const bucket = htmlEl.dataset?.dropRel ?? "";
      if (bucket) {
        return { dropKind: "library", dropRelDir: bucket };
      }
    }
    if (kind === "folder") {
      const targetRel = htmlEl.dataset?.dropRel ?? "";
      // Block dropping any dragged folder onto itself or inside its own subtree
      const invalid = draggedItems.some(
        (draggedItem) =>
          draggedItem.category === "folder" &&
          (targetRel === draggedItem.relPath ||
            targetRel.startsWith(`${draggedItem.relPath}/`))
      );
      if (invalid) {
        return { dropKind: null, dropRelDir: null };
      }
      return { dropKind: "folder", dropRelDir: targetRel };
    }
  }
  return { dropKind: null, dropRelDir: null };
}

interface UseDragAndDropOptions {
  onDropAshtray: (items: WorkspaceItem[]) => void;
  onDropFolder: (items: WorkspaceItem[], targetRelDir: string, copyMode: boolean) => void;
  onDropLibrary?: (items: WorkspaceItem[], bucket: string, copyMode: boolean) => void;
  onDropVault?: (items: WorkspaceItem[], copyMode: boolean) => void;
}

export function useDragAndDrop({
  onDropAshtray,
  onDropFolder,
  onDropLibrary,
  onDropVault,
}: UseDragAndDropOptions) {
  const [dragState, setDragState] = useState<DragState | null>(null);
  const pendingDragRef = useRef<{
    item: WorkspaceItem;
    items: WorkspaceItem[];
    startX: number;
    startY: number;
  } | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  dragStateRef.current = dragState;

  const startDrag = useCallback(
    (item: WorkspaceItem, e: React.PointerEvent, draggedItems?: WorkspaceItem[]) => {
      const items = draggedItems && draggedItems.length > 0 ? draggedItems : [item];
      pendingDragRef.current = {
        item,
        items,
        startX: e.clientX,
        startY: e.clientY,
      };
    },
    []
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      const active = dragStateRef.current;

      if (!active && pending) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) > 6) {
          const hit = detectDropTarget(e.clientX, e.clientY, pending.items);
          setDragState({
            item: pending.item,
            items: pending.items,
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
        const hit = detectDropTarget(e.clientX, e.clientY, active.items);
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
        onDropAshtray(active.items);
      } else if (active.dropKind === "vault" && onDropVault) {
        onDropVault(active.items, active.copyMode);
      } else if (active.dropKind === "library" && active.dropRelDir && onDropLibrary) {
        onDropLibrary(active.items, active.dropRelDir, active.copyMode);
      } else if (active.dropKind === "folder" && active.dropRelDir !== null) {
        onDropFolder(active.items, active.dropRelDir, active.copyMode);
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
  }, [onDropAshtray, onDropFolder, onDropLibrary]);

  return { dragState, startDrag };
}
