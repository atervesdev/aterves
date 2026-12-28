import { useCallback, useEffect, useRef, useState } from "react";
import type { WorkspaceItem } from "../../../core/types";

export const MIN_IMAGE_ZOOM = 0.1;
export const MAX_IMAGE_ZOOM = 16;

interface UseImageViewportOptions {
  item: WorkspaceItem;
  siblingImages: WorkspaceItem[];
  onSelectImage?: (item: WorkspaceItem) => void;
  isActive: boolean;
}

export function useImageViewport({
  item,
  siblingImages,
  onSelectImage,
  isActive,
}: UseImageViewportOptions) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [panDragging, setPanDragging] = useState(false);

  const panDragRef = useRef<{
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [item.path]);

  const clampZoom = (val: number) =>
    Math.min(MAX_IMAGE_ZOOM, Math.max(MIN_IMAGE_ZOOM, Math.round(val * 1000) / 1000));

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const zoomAt = useCallback((rawNextZoom: number, clientX?: number, clientY?: number) => {
    const prevZoom = zoomRef.current;
    const nextZoom = clampZoom(rawNextZoom);
    if (nextZoom === prevZoom) return;

    if (
      Math.abs(nextZoom - 1) < 0.015 &&
      ((prevZoom > 1 && nextZoom < 1) || (prevZoom < 1 && nextZoom > 1))
    ) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }

    if (nextZoom <= 1) {
      setZoom(nextZoom);
      setPan({ x: 0, y: 0 });
      return;
    }

    const stage = stageRef.current;
    if (stage && clientX !== undefined && clientY !== undefined) {
      const rect = stage.getBoundingClientRect();
      const dx = clientX - (rect.left + rect.width / 2);
      const dy = clientY - (rect.top + rect.height / 2);
      const ratio = nextZoom / prevZoom;
      const prevPan = panRef.current;
      setPan({
        x: dx - (dx - prevPan.x) * ratio,
        y: dy - (dy - prevPan.y) * ratio,
      });
    } else {
      const ratio = nextZoom / prevZoom;
      const prevPan = panRef.current;
      setPan({ x: prevPan.x * ratio, y: prevPan.y * ratio });
    }
    setZoom(nextZoom);
  }, []);

  const stepZoom = useCallback(
    (factor: number) => zoomAt(zoomRef.current * factor),
    [zoomAt]
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        zoomAt(zoomRef.current * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
        return;
      }
      if (zoomRef.current > 1) {
        e.preventDefault();
        e.stopPropagation();
        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
        setPan((prev) => ({ x: prev.x - dx, y: prev.y - dy }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        siblingImages.length > 1 &&
        onSelectImage
      ) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
        ) {
          return;
        }
        const idx = siblingImages.findIndex((s) => s.path === item.path || s.id === item.id);
        const currentIdx = idx >= 0 ? idx : 0;
        const delta = e.key === "ArrowRight" ? 1 : -1;
        const next = siblingImages[(currentIdx + delta + siblingImages.length) % siblingImages.length];
        if (next) {
          e.preventDefault();
          e.stopPropagation();
          onSelectImage(next);
        }
        return;
      }

      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key === "+" || e.key === "=" || e.code === "Equal" || e.code === "NumpadAdd") {
        e.preventDefault();
        e.stopPropagation();
        stepZoom(1.25);
      } else if (e.key === "-" || e.key === "_" || e.code === "Minus" || e.code === "NumpadSubtract") {
        e.preventDefault();
        e.stopPropagation();
        stepZoom(1 / 1.25);
      } else if (e.key === "0" || e.code === "Digit0" || e.code === "Numpad0") {
        e.preventDefault();
        e.stopPropagation();
        resetZoom();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isActive, item.id, item.path, onSelectImage, resetZoom, siblingImages, stepZoom]);

  useEffect(() => {
    if (!panDragging) return;
    const onMove = (e: PointerEvent) => {
      const drag = panDragRef.current;
      if (!drag) return;
      setPan({
        x: drag.startPanX + (e.clientX - drag.startX),
        y: drag.startPanY + (e.clientY - drag.startY),
      });
    };
    const onUp = () => {
      panDragRef.current = null;
      setPanDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [panDragging]);

  const startPanDrag = (clientX: number, clientY: number) => {
    panDragRef.current = {
      startX: clientX,
      startY: clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
    setPanDragging(true);
  };

  return {
    stageRef,
    zoom,
    pan,
    panDragging,
    resetZoom,
    zoomAt,
    stepZoom,
    startPanDrag,
  };
}
