import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export interface MarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface UseMarqueeSelectOptions<K extends string = string> {
  containerRef: RefObject<HTMLDivElement | null>;
  selectedKeys: K[];
  anchorKey: K | null;
  onSelectKeys: (keys: K[], anchor?: K | null) => void;
  itemAttr?: string;
  enabled?: boolean;
}

/**
 * Reusable rubber-band / marquee drag-select hook matching ExplorerPane behavior.
 * Attach `handleContainerPointerDown` and `handleContainerClick` to the scrollable
 * file list container, and mark each selectable item with `[data-select-item-id]`.
 */
export function useMarqueeSelect<K extends string = string>({
  containerRef,
  selectedKeys,
  anchorKey,
  onSelectKeys,
  itemAttr = "data-select-item-id",
  enabled = true,
}: UseMarqueeSelectOptions<K>) {
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const suppressNextClickRef = useRef(false);
  const sessionRef = useRef<{
    startX: number;
    startY: number;
    additive: boolean;
    initialKeys: K[];
    active: boolean;
  } | null>(null);

  const onSelectKeysRef = useRef(onSelectKeys);
  onSelectKeysRef.current = onSelectKeys;
  const anchorKeyRef = useRef(anchorKey);
  anchorKeyRef.current = anchorKey;

  useEffect(() => {
    if (!enabled) {
      sessionRef.current = null;
      setMarqueeRect(null);
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      const session = sessionRef.current;
      if (!session) return;

      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;
      if (!session.active && Math.hypot(dx, dy) < 4) return;

      session.active = true;
      suppressNextClickRef.current = true;

      const left = Math.min(session.startX, e.clientX);
      const top = Math.min(session.startY, e.clientY);
      const right = Math.max(session.startX, e.clientX);
      const bottom = Math.max(session.startY, e.clientY);
      setMarqueeRect({
        left,
        top,
        width: right - left,
        height: bottom - top,
      });

      const container = containerRef.current;
      if (!container) return;

      const hitKeys: K[] = [];
      const nodes = container.querySelectorAll<HTMLElement>(`[${itemAttr}]`);
      for (const el of nodes) {
        const r = el.getBoundingClientRect();
        const intersects = !(
          r.right < left ||
          r.left > right ||
          r.bottom < top ||
          r.top > bottom
        );
        if (intersects) {
          const val = el.getAttribute(itemAttr) as K | null;
          if (val) hitKeys.push(val);
        }
      }

      if (session.additive) {
        const merged = Array.from(new Set([...session.initialKeys, ...hitKeys]));
        onSelectKeysRef.current(
          merged,
          hitKeys[hitKeys.length - 1] ?? anchorKeyRef.current
        );
      } else {
        onSelectKeysRef.current(hitKeys, hitKeys[0] ?? null);
      }
    };

    const onPointerUp = () => {
      if (!sessionRef.current) return;
      sessionRef.current = null;
      setMarqueeRect(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && sessionRef.current) {
        sessionRef.current = null;
        setMarqueeRect(null);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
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
