import {
  useCallback,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { isTauriRuntime } from "../../../core/ipc";
import type { MoodboardEntry, MoodboardItem } from "../../../core/types";
import { updateMoodboardViewport } from "../api";
import { MAX_ZOOM, MIN_ZOOM } from "../canvasHelpers";

interface UseCanvasViewportOptions {
  board: MoodboardEntry | null;
  canvasRef: RefObject<HTMLDivElement | null>;
  itemsRef: RefObject<MoodboardItem[]>;
  onDismissContextMenu: () => void;
}

export function useCanvasViewport({
  board,
  canvasRef,
  itemsRef,
  onDismissContextMenu,
}: UseCanvasViewportOptions) {
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [isPanning, setIsPanning] = useState(false);

  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const viewportSaveTimer = useRef<number | null>(null);
  const suppressNextContextMenuRef = useRef(false);
  const suppressContextTimerRef = useRef<number | null>(null);

  panRef.current = pan;
  zoomRef.current = zoom;

  const scheduleViewportSave = useCallback(
    (nextPan: { x: number; y: number }, nextZoom: number) => {
      if (!board || !isTauriRuntime()) return;
      if (viewportSaveTimer.current) {
        window.clearTimeout(viewportSaveTimer.current);
      }
      const boardId = board.id;
      viewportSaveTimer.current = window.setTimeout(() => {
        void updateMoodboardViewport(boardId, nextPan.x, nextPan.y, nextZoom).catch(
          console.error
        );
      }, 350);
    },
    [board]
  );

  const clientToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - panRef.current.x) / zoomRef.current,
        y: (clientY - rect.top - panRef.current.y) / zoomRef.current,
      };
    },
    [canvasRef]
  );

  const viewportCenter = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 120, y: 120 };
    return {
      x: (rect.width / 2 - panRef.current.x) / zoomRef.current,
      y: (rect.height / 2 - panRef.current.y) / zoomRef.current,
    };
  }, [canvasRef]);

  const adjustZoom = useCallback(
    (nextZoomRaw: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoomRaw));
      if (!rect) {
        setZoom(nextZoom);
        return;
      }
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const ratio = nextZoom / zoomRef.current;
      const nextPan = {
        x: cx - (cx - panRef.current.x) * ratio,
        y: cy - (cy - panRef.current.y) * ratio,
      };
      setZoom(nextZoom);
      setPan(nextPan);
      scheduleViewportSave(nextPan, nextZoom);
    },
    [canvasRef, scheduleViewportSave]
  );

  const fitItemsInView = useCallback(
    (targetItems: MoodboardItem[]) => {
      if (targetItems.length === 0) {
        setPan({ x: 0, y: 0 });
        setZoom(1);
        scheduleViewportSave({ x: 0, y: 0 }, 1);
        return;
      }
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const it of targetItems) {
        minX = Math.min(minX, it.x);
        minY = Math.min(minY, it.y);
        maxX = Math.max(maxX, it.x + it.width);
        maxY = Math.max(maxY, it.y + it.height);
      }
      const pad = 76;
      const bw = Math.max(1, maxX - minX + pad * 2);
      const bh = Math.max(1, maxY - minY + pad * 2);
      const nextZoom = Math.min(
        1.25,
        Math.max(MIN_ZOOM, Math.min(rect.width / bw, rect.height / bh))
      );
      const nextPan = {
        x: (rect.width - (maxX - minX) * nextZoom) / 2 - minX * nextZoom,
        y: (rect.height - (maxY - minY) * nextZoom) / 2 - minY * nextZoom,
      };
      setZoom(nextZoom);
      setPan(nextPan);
      scheduleViewportSave(nextPan, nextZoom);
    },
    [canvasRef, scheduleViewportSave]
  );

  const resetView = useCallback(() => {
    fitItemsInView(itemsRef.current);
  }, [fitItemsInView, itemsRef]);

  const handleWheel = useCallback(
    (e: ReactWheelEvent<HTMLDivElement>) => {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.tagName === "TEXTAREA" && !e.ctrlKey) return;
      e.preventDefault();
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;

      const factor = e.deltaY < 0 ? 1.09 : 1 / 1.09;
      const curZoom = zoomRef.current;
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, curZoom * factor));
      if (nextZoom === curZoom) return;

      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const curPan = panRef.current;
      const ratio = nextZoom / curZoom;
      const nextPan = {
        x: mx - (mx - curPan.x) * ratio,
        y: my - (my - curPan.y) * ratio,
      };
      setZoom(nextZoom);
      setPan(nextPan);
      scheduleViewportSave(nextPan, nextZoom);
    },
    [canvasRef, scheduleViewportSave]
  );

  const handleCanvasPointerDownCapture = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 2) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-mb-ui="true"]')) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origPan = { ...panRef.current };
      let panning = false;
      let moved = false;

      const enterRightPan = () => {
        if (panning) return;
        panning = true;
        suppressNextContextMenuRef.current = true;
        onDismissContextMenu();
        setIsPanning(true);
      };

      const holdTimer = window.setTimeout(enterRightPan, 220);

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!panning && Math.hypot(dx, dy) < 4) return;
        window.clearTimeout(holdTimer);
        enterRightPan();
        moved = true;
        setPan({ x: origPan.x + dx, y: origPan.y + dy });
      };

      const cleanup = (ev: PointerEvent) => {
        window.clearTimeout(holdTimer);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", cleanup);
        window.removeEventListener("pointercancel", cleanup);

        if (panning) {
          setIsPanning(false);
          suppressNextContextMenuRef.current = true;
          if (suppressContextTimerRef.current) {
            window.clearTimeout(suppressContextTimerRef.current);
          }
          suppressContextTimerRef.current = window.setTimeout(() => {
            suppressNextContextMenuRef.current = false;
            suppressContextTimerRef.current = null;
          }, 80);

          if (moved) {
            scheduleViewportSave(
              {
                x: origPan.x + (ev.clientX - startX),
                y: origPan.y + (ev.clientY - startY),
              },
              zoomRef.current
            );
          }
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", cleanup);
      window.addEventListener("pointercancel", cleanup);
    },
    [onDismissContextMenu, scheduleViewportSave]
  );

  const startPanDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsPanning(true);
      const startX = e.clientX;
      const startY = e.clientY;
      const origPan = { ...panRef.current };

      const onMove = (ev: PointerEvent) => {
        setPan({
          x: origPan.x + (ev.clientX - startX),
          y: origPan.y + (ev.clientY - startY),
        });
      };
      const onUp = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsPanning(false);
        scheduleViewportSave(
          {
            x: origPan.x + (ev.clientX - startX),
            y: origPan.y + (ev.clientY - startY),
          },
          zoomRef.current
        );
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [scheduleViewportSave]
  );

  return {
    pan,
    setPan,
    zoom,
    setZoom,
    isPanning,
    panRef,
    zoomRef,
    suppressNextContextMenuRef,
    scheduleViewportSave,
    clientToCanvas,
    viewportCenter,
    adjustZoom,
    fitItemsInView,
    resetView,
    handleWheel,
    handleCanvasPointerDownCapture,
    startPanDrag,
  };
}
