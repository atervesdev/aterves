import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export interface MarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface CachedItemRect<K extends string> {
  key: K;
  /** Coordinates relative to the scroll container's scroll-content origin */
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface UseMarqueeSelectOptions<K extends string = string> {
  containerRef: RefObject<HTMLDivElement | null>;
  selectedKeys: K[];
  anchorKey: K | null;
  onSelectKeys: (keys: K[], anchor?: K | null) => void;
  itemAttr?: string;
  enabled?: boolean;
  /**
   * Optional math-based virtual hit-tester (used when list/grid is virtualized so
   * marquee selection works smoothly with zero DOM reflows even across off-screen rows).
   */
  virtualHitTest?: (rect: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  }) => K[] | null;
}

/**
 * Reusable rubber-band / marquee drag-select hook.
 * Throttles hit-testing with `requestAnimationFrame` and caches DOM rects at drag start
 * (or delegates to O(rows) virtual geometry) to avoid per-pixel layout thrashing.
 */
export function useMarqueeSelect<K extends string = string>({
  containerRef,
  selectedKeys,
  anchorKey,
  onSelectKeys,
  itemAttr = "data-select-item-id",
  enabled = true,
  virtualHitTest,
}: UseMarqueeSelectOptions<K>) {
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const suppressNextClickRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const latestPointerRef = useRef<{ x: number; y: number } | null>(null);

  const sessionRef = useRef<{
    startX: number;
    startY: number;
    additive: boolean;
    initialKeys: K[];
    active: boolean;
    cachedRects: CachedItemRect<K>[] | null;
    lastSelectionSig: string;
  } | null>(null);

  const onSelectKeysRef = useRef(onSelectKeys);
  onSelectKeysRef.current = onSelectKeys;
  const anchorKeyRef = useRef(anchorKey);
  anchorKeyRef.current = anchorKey;
  const virtualHitTestRef = useRef(virtualHitTest);
  virtualHitTestRef.current = virtualHitTest;

  useEffect(() => {
    if (!enabled) {
      sessionRef.current = null;
      latestPointerRef.current = null;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      setMarqueeRect(null);
      return;
    }

    const flushHitTest = () => {
      rafIdRef.current = null;
      const session = sessionRef.current;
      const ptr = latestPointerRef.current;
      if (!session || !ptr) return;

      const left = Math.min(session.startX, ptr.x);
      const top = Math.min(session.startY, ptr.y);
      const right = Math.max(session.startX, ptr.x);
      const bottom = Math.max(session.startY, ptr.y);

      setMarqueeRect({
        left,
        top,
        width: right - left,
        height: bottom - top,
      });

      const container = containerRef.current;
      if (!container) return;

      let hitKeys: K[] | null = null;
      if (virtualHitTestRef.current) {
        hitKeys = virtualHitTestRef.current({ left, top, right, bottom });
      }

      if (hitKeys === null) {
        // Lazily snapshot item rects in scroll-content space once per drag gesture
        const cr = container.getBoundingClientRect();
        const scrollTop = container.scrollTop;
        const scrollLeft = container.scrollLeft;

        if (!session.cachedRects) {
          const snapshot: CachedItemRect<K>[] = [];
          const nodes = container.querySelectorAll<HTMLElement>(`[${itemAttr}]`);
          for (const el of nodes) {
            const val = el.getAttribute(itemAttr) as K | null;
            if (!val) continue;
            const r = el.getBoundingClientRect();
            snapshot.push({
              key: val,
              left: r.left - cr.left + scrollLeft,
              top: r.top - cr.top + scrollTop,
              right: r.right - cr.left + scrollLeft,
              bottom: r.bottom - cr.top + scrollTop,
            });
          }
          session.cachedRects = snapshot;
        }

        const cLeft = left - cr.left + scrollLeft;
        const cTop = top - cr.top + scrollTop;
        const cRight = right - cr.left + scrollLeft;
        const cBottom = bottom - cr.top + scrollTop;

        hitKeys = [];
        for (const item of session.cachedRects) {
          if (
            !(
              item.right < cLeft ||
              item.left > cRight ||
              item.bottom < cTop ||
              item.top > cBottom
            )
          ) {
            hitKeys.push(item.key);
          }
        }
      }

      const finalKeys = session.additive
        ? Array.from(new Set([...session.initialKeys, ...hitKeys]))
        : hitKeys;
      const sig = `${finalKeys.length}:${finalKeys[0] ?? ""}:${finalKeys[finalKeys.length - 1] ?? ""}`;
      if (sig === session.lastSelectionSig) return;
      session.lastSelectionSig = sig;

      if (session.additive) {
        onSelectKeysRef.current(
          finalKeys,
          hitKeys[hitKeys.length - 1] ?? anchorKeyRef.current
        );
      } else {
        onSelectKeysRef.current(finalKeys, finalKeys[0] ?? null);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const session = sessionRef.current;
      if (!session) return;

      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;
      if (!session.active && Math.hypot(dx, dy) < 4) return;

      session.active = true;
      suppressNextClickRef.current = true;
      latestPointerRef.current = { x: e.clientX, y: e.clientY };

      if (rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(flushHitTest);
      }
    };

    const endSession = () => {
      if (!sessionRef.current) return;
      sessionRef.current = null;
      latestPointerRef.current = null;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      setMarqueeRect(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        endSession();
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", endSession);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", endSession);
      window.removeEventListener("keydown", onKeyDown);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [containerRef, enabled, itemAttr]);

  const handleContainerPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled || e.button !== 0) return;
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl?.closest(`[${itemAttr}]`) ||
        targetEl?.closest("button, input, textarea, a, form")
      ) {
        return;
      }

      sessionRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        additive: e.ctrlKey || e.metaKey || e.shiftKey,
        initialKeys: selectedKeys,
        active: false,
        cachedRects: null,
        lastSelectionSig: "",
      };
    },
    [enabled, itemAttr, selectedKeys]
  );

  const handleContainerClick = useCallback(() => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    onSelectKeysRef.current([], null);
  }, []);

  return {
    marqueeRect,
    handleContainerPointerDown,
    handleContainerClick,
  };
}
