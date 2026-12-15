import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DragSourceKind,
  DragState,
  DropTargetKind,
  LibraryBucket,
  WorkspaceItem,
} from "../types";

function normDiskPath(p: string): string {
  return p.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

function detectDropTarget(
  x: number,
  y: number,
  draggedItems: WorkspaceItem[],
  sourceKind: DragSourceKind,
  sourceBucket?: LibraryBucket
): {
  dropKind: DropTargetKind | null;
  dropRelDir: string | null;
  dropBucket: LibraryBucket | null;
} {
  const elements = document.elementsFromPoint(x, y);
  for (const el of elements) {
    const htmlEl = el as HTMLElement;
    const kind = htmlEl.dataset?.dropKind;
    if (kind === "ashtray") {
      // Ashtray supports workspace & library items (This PC uses Windows Recycle Bin)
      if (sourceKind === "this-pc") {
        return { dropKind: null, dropRelDir: null, dropBucket: null };
      }
      return { dropKind: "ashtray", dropRelDir: null, dropBucket: null };
    }
    if (kind === "vault") {
      const hasFile = draggedItems.some((item) => item.category !== "folder");
      if (hasFile) {
        return { dropKind: "vault", dropRelDir: null, dropBucket: null };
      }
      return { dropKind: null, dropRelDir: null, dropBucket: null };
    }
    if (kind === "library") {
      const bucket = (htmlEl.dataset?.dropRel ?? "") as LibraryBucket | "";
      if (bucket) {
        return { dropKind: "library", dropRelDir: bucket, dropBucket: bucket };
      }
    }
    if (kind === "library-folder") {
      const bucket = (htmlEl.dataset?.dropBucket ?? "") as LibraryBucket | "";
      const targetRel = htmlEl.dataset?.dropRel ?? "";
      if (!bucket) return { dropKind: null, dropRelDir: null, dropBucket: null };
      if (sourceKind === "library" && sourceBucket === bucket) {
        const invalid = draggedItems.some(
          (draggedItem) =>
            draggedItem.category === "folder" &&
            (targetRel === draggedItem.relPath ||
              targetRel.startsWith(`${draggedItem.relPath}/`))
        );
        if (invalid) {
          return { dropKind: null, dropRelDir: null, dropBucket: null };
        }
      }
      return { dropKind: "library-folder", dropRelDir: targetRel, dropBucket: bucket };
    }
    if (kind === "pc-folder") {
      const targetPath = htmlEl.dataset?.dropRel ?? "";
      if (!targetPath) return { dropKind: null, dropRelDir: null, dropBucket: null };
      const targetNorm = normDiskPath(targetPath);
      const invalid = draggedItems.some((draggedItem) => {
        if (draggedItem.category !== "folder") return false;
        const srcNorm = normDiskPath(draggedItem.path);
        return targetNorm === srcNorm || targetNorm.startsWith(`${srcNorm}\\`);
      });
      if (invalid) {
        return { dropKind: null, dropRelDir: null, dropBucket: null };
      }
      return { dropKind: "pc-folder", dropRelDir: targetPath, dropBucket: null };
    }
    if (kind === "folder") {
      const targetRel = htmlEl.dataset?.dropRel ?? "";
      if (sourceKind === "workspace") {
        // Block dropping any dragged folder onto itself or inside its own subtree
        const invalid = draggedItems.some(
          (draggedItem) =>
            draggedItem.category === "folder" &&
            (targetRel === draggedItem.relPath ||
              targetRel.startsWith(`${draggedItem.relPath}/`))
        );
        if (invalid) {
          return { dropKind: null, dropRelDir: null, dropBucket: null };
        }
      }
      return { dropKind: "folder", dropRelDir: targetRel, dropBucket: null };
    }
  }
  return { dropKind: null, dropRelDir: null, dropBucket: null };
}

export interface DragStartMeta {
  sourceKind?: DragSourceKind;
  sourceBucket?: LibraryBucket;
}

interface UseDragAndDropOptions {
  onDropAshtray: (
    items: WorkspaceItem[],
    meta: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  onDropFolder: (
    items: WorkspaceItem[],
    targetRelDir: string,
    copyMode: boolean,
    meta: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  onDropLibrary?: (
    items: WorkspaceItem[],
    bucket: LibraryBucket,
    copyMode: boolean,
    meta: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  onDropLibraryFolder?: (
    items: WorkspaceItem[],
    bucket: LibraryBucket,
    targetRelDir: string,
    copyMode: boolean,
    meta: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  onDropPcFolder?: (
    items: WorkspaceItem[],
    targetDirPath: string,
    copyMode: boolean,
    meta: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  onDropVault?: (
    items: WorkspaceItem[],
    copyMode: boolean,
    meta: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
}

export function useDragAndDrop({
  onDropAshtray,
  onDropFolder,
  onDropLibrary,
  onDropLibraryFolder,
  onDropPcFolder,
  onDropVault,
}: UseDragAndDropOptions) {
  const [dragState, setDragState] = useState<DragState | null>(null);
  const pendingDragRef = useRef<{
    item: WorkspaceItem;
    items: WorkspaceItem[];
    sourceKind: DragSourceKind;
    sourceBucket?: LibraryBucket;
    startX: number;
    startY: number;
  } | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  dragStateRef.current = dragState;

  const callbacksRef = useRef({
    onDropAshtray,
    onDropFolder,
    onDropLibrary,
    onDropLibraryFolder,
    onDropPcFolder,
    onDropVault,
  });
  callbacksRef.current = {
    onDropAshtray,
    onDropFolder,
    onDropLibrary,
    onDropLibraryFolder,
    onDropPcFolder,
    onDropVault,
  };

  const startDrag = useCallback(
    (
      item: WorkspaceItem,
      e: React.PointerEvent,
      draggedItems?: WorkspaceItem[],
      meta?: DragStartMeta
    ) => {
      const items = draggedItems && draggedItems.length > 0 ? draggedItems : [item];
      pendingDragRef.current = {
        item,
        items,
        sourceKind: meta?.sourceKind ?? "workspace",
        sourceBucket: meta?.sourceBucket,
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
          const hit = detectDropTarget(
            e.clientX,
            e.clientY,
            pending.items,
            pending.sourceKind,
            pending.sourceBucket
          );
          setDragState({
            item: pending.item,
            items: pending.items,
            sourceKind: pending.sourceKind,
            sourceBucket: pending.sourceBucket,
            x: e.clientX,
            y: e.clientY,
            copyMode: e.ctrlKey,
            dropKind: hit.dropKind,
            dropRelDir: hit.dropRelDir,
            dropBucket: hit.dropBucket,
          });
        }
        return;
      }

      if (active) {
        const hit = detectDropTarget(
          e.clientX,
          e.clientY,
          active.items,
          active.sourceKind,
          active.sourceBucket
        );
        setDragState({
          ...active,
          x: e.clientX,
          y: e.clientY,
          copyMode: e.ctrlKey,
          dropKind: hit.dropKind,
          dropRelDir: hit.dropRelDir,
          dropBucket: hit.dropBucket,
        });
      }
    };

    const onPointerUp = () => {
      const active = dragStateRef.current;
      pendingDragRef.current = null;
      if (!active) return;

      setDragState(null);
      const meta = {
        sourceKind: active.sourceKind,
        sourceBucket: active.sourceBucket,
      };
      const cbs = callbacksRef.current;
      if (active.dropKind === "ashtray") {
        cbs.onDropAshtray(active.items, meta);
      } else if (active.dropKind === "vault" && cbs.onDropVault) {
        cbs.onDropVault(active.items, active.copyMode, meta);
      } else if (active.dropKind === "library" && active.dropBucket && cbs.onDropLibrary) {
        cbs.onDropLibrary(active.items, active.dropBucket, active.copyMode, meta);
      } else if (
        active.dropKind === "library-folder" &&
        active.dropBucket &&
        active.dropRelDir !== null &&
        cbs.onDropLibraryFolder
      ) {
        cbs.onDropLibraryFolder(
          active.items,
          active.dropBucket,
          active.dropRelDir,
          active.copyMode,
          meta
        );
      } else if (
        active.dropKind === "pc-folder" &&
        active.dropRelDir &&
        cbs.onDropPcFolder
      ) {
        cbs.onDropPcFolder(active.items, active.dropRelDir, active.copyMode, meta);
      } else if (active.dropKind === "folder" && active.dropRelDir !== null) {
        cbs.onDropFolder(active.items, active.dropRelDir, active.copyMode, meta);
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
  }, []);

  return { dragState, startDrag };
}
