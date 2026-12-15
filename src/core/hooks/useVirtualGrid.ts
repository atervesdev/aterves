import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { ExplorerViewMode } from "../types";

export interface UseVirtualGridOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  itemCount: number;
  viewMode: ExplorerViewMode;
  /** Height of fixed/sticky content above the list/grid inside the scroll container. */
  topOffset?: number;
  /** Extra height per row (e.g. if a pane's rows are slightly taller). */
  extraRowHeight?: number;
  /** Number of rows to render above & below the visible viewport. */
  overscan?: number;
  /** Only activate windowing above this item count (default 80). */
  threshold?: number;
}

export interface VirtualGridWindow {
  virtualized: boolean;
  columns: number;
  startIndex: number;
  endIndex: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
  /** Exact gridTemplateColumns CSS value when in grid mode (ensures virtualized rows align cleanly). */
  gridTemplateColumns: string | undefined;
  /** Fast math-based marquee hit-test in viewport coordinates (zero DOM layout reads). */
  getHitIndicesForViewportRect: (rect: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  }) => number[];
}

interface ViewMetrics {
  singleCol: boolean;
  minCol: number;
  rowHeight: number;
  gapX: number;
  gapY: number;
  padX: number;
  padY: number;
}

function getMetricsForViewMode(viewMode: ExplorerViewMode, extraRowHeight: number): ViewMetrics {
  switch (viewMode) {
    case "details":
      return {
        singleCol: true,
        minCol: 0,
        rowHeight: 34 + extraRowHeight,
        gapX: 0,
        gapY: 1,
        padX: 16,
        padY: 6,
      };
    case "list":
      return {
        singleCol: true,
        minCol: 0,
        rowHeight: 28 + extraRowHeight,
        gapX: 0,
        gapY: 1,
        padX: 24,
        padY: 10,
      };
    case "small":
      return {
        singleCol: false,
        minCol: 170,
        rowHeight: 32 + extraRowHeight,
        gapX: 6,
        gapY: 6,
        padX: 28,
        padY: 14,
      };
    case "medium":
      return {
        singleCol: false,
        minCol: 112,
        rowHeight: 104 + extraRowHeight,
        gapX: 12,
        gapY: 12,
        padX: 32,
        padY: 16,
      };
    case "large":
      return {
        singleCol: false,
        minCol: 148,
        rowHeight: 158 + extraRowHeight,
        gapX: 12,
        gapY: 12,
        padX: 32,
        padY: 16,
      };
    case "extra-large":
    default:
      return {
        singleCol: false,
        minCol: 204,
        rowHeight: 206 + extraRowHeight,
        gapX: 12,
        gapY: 12,
        padX: 32,
        padY: 16,
      };
  }
}

export function useVirtualGrid({
  containerRef,
  itemCount,
  viewMode,
  topOffset = 0,
  extraRowHeight = 0,
  overscan = 4,
  threshold = 80,
}: UseVirtualGridOptions): VirtualGridWindow {
  const [viewport, setViewport] = useState({ width: 0, height: 0, scrollTop: 0 });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const nextW = el.clientWidth;
      const nextH = el.clientHeight;
      const nextScroll = el.scrollTop;
      setViewport((prev) =>
        prev.width === nextW && prev.height === nextH && prev.scrollTop === nextScroll
          ? prev
          : { width: nextW, height: nextH, scrollTop: nextScroll }
      );
    };

    measure();

    const ro = new ResizeObserver(() => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        measure();
      });
    });
    ro.observe(el);

    const onScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const nextScroll = el.scrollTop;
        setViewport((prev) =>
          prev.scrollTop === nextScroll ? prev : { ...prev, scrollTop: nextScroll }
        );
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", onScroll);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [containerRef]);

  const metrics = useMemo(
    () => getMetricsForViewMode(viewMode, extraRowHeight),
    [viewMode, extraRowHeight]
  );

  const columns = useMemo(() => {
    if (metrics.singleCol) return 1;
    const innerWidth = Math.max(metrics.minCol, viewport.width - metrics.padX);
    return Math.max(1, Math.floor((innerWidth + metrics.gapX) / (metrics.minCol + metrics.gapX)));
  }, [metrics, viewport.width]);

  const rowStride = metrics.rowHeight + metrics.gapY;
  const totalRows = Math.ceil(itemCount / columns);
  const virtualized = itemCount > threshold && viewport.height > 0;

  let startRow = 0;
  let endRow = totalRows;

  if (virtualized) {
    const relScroll = Math.max(0, viewport.scrollTop - topOffset - metrics.padY);
    startRow = Math.max(0, Math.floor(relScroll / rowStride) - overscan);
    const visibleRows = Math.ceil(viewport.height / rowStride) + overscan * 2;
    endRow = Math.min(totalRows, startRow + visibleRows);
  }

  const startIndex = Math.min(itemCount, startRow * columns);
  const endIndex = Math.min(itemCount, endRow * columns);
  const topSpacerPx = virtualized ? startRow * rowStride : 0;
  const bottomSpacerPx = virtualized ? Math.max(0, (totalRows - endRow) * rowStride) : 0;

  const gridTemplateColumns = metrics.singleCol
    ? undefined
    : virtualized
    ? `repeat(${columns}, minmax(0, 1fr))`
    : `repeat(auto-fill, minmax(${metrics.minCol}px, 1fr))`;

  const getHitIndicesForViewportRect = useCallback(
    (rect: { left: number; top: number; right: number; bottom: number }): number[] => {
      const el = containerRef.current;
      if (!el || itemCount === 0) return [];
      const cr = el.getBoundingClientRect();
      const scrollTop = el.scrollTop;

      const contentTop = rect.top - cr.top + scrollTop - topOffset - metrics.padY;
      const contentBottom = rect.bottom - cr.top + scrollTop - topOffset - metrics.padY;
      const contentLeft = rect.left - cr.left - metrics.padX / 2;
      const contentRight = rect.right - cr.left - metrics.padX / 2;

      const firstRow = Math.max(0, Math.floor(contentTop / rowStride));
      const lastRow = Math.min(totalRows - 1, Math.floor(Math.max(0, contentBottom) / rowStride));
      if (firstRow > lastRow) return [];

      const innerWidth = Math.max(1, el.clientWidth - metrics.padX);
      const colWidth =
        columns === 1
          ? innerWidth
          : (innerWidth - metrics.gapX * (columns - 1)) / columns;
      const colStride = colWidth + metrics.gapX;

      const hits: number[] = [];
      for (let r = firstRow; r <= lastRow; r++) {
        const rowTop = r * rowStride;
        const rowBottom = rowTop + metrics.rowHeight;
        if (rowBottom < contentTop || rowTop > contentBottom) continue;

        for (let c = 0; c < columns; c++) {
          const idx = r * columns + c;
          if (idx >= itemCount) break;
          const colLeft = c * colStride;
          const colRight = colLeft + colWidth;
          if (colRight >= contentLeft && colLeft <= contentRight) {
            hits.push(idx);
          }
        }
      }
      return hits;
    },
    [containerRef, itemCount, topOffset, metrics, rowStride, totalRows, columns]
  );

  return {
    virtualized,
    columns,
    startIndex,
    endIndex,
    topSpacerPx,
    bottomSpacerPx,
    gridTemplateColumns,
    getHitIndicesForViewportRect,
  };
}
