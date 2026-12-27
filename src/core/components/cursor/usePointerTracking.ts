import { useEffect, useRef, useState } from "react";
import {
  DRAG_LOCKABLE_CURSORS,
  isInsideHiddenCursor,
  isInsideIframe,
  resolveCursorKind,
  type CursorKind,
} from "./cursorResolution";

// Tracks the last seen mouse/pen position even when System mode is active,
// so switching back to Aterves cursor appears immediately at the clicked spot.
let lastSeenPointer: { x: number; y: number; valid: boolean } = {
  x: -100,
  y: -100,
  valid: false,
};

export function usePointerTracking(enabled: boolean) {
  const [portalTarget, setPortalTarget] = useState<HTMLElement>(
    () => document.body
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const visibleRef = useRef(false);
  const kindRef = useRef<CursorKind>("default");
  const pressedRef = useRef(false);
  const lockedKindRef = useRef<CursorKind | null>(null);
  const lastPosRef = useRef<{ x: number; y: number }>({
    x: lastSeenPointer.x,
    y: lastSeenPointer.y,
  });
  const rafResolveRef = useRef<number | null>(null);

  const [kind, setKind] = useState<CursorKind>("default");
  const [pressed, setPressed] = useState(false);

  // Fullscreen content is rendered in the browser's top layer. Keep Aterves's
  // software cursor inside that subtree so it remains above the video surface.
  useEffect(() => {
    const updatePortalTarget = () => {
      setPortalTarget(
        (document.fullscreenElement as HTMLElement | null) ?? document.body
      );
    };
    document.addEventListener("fullscreenchange", updatePortalTarget);
    updatePortalTarget();
    return () =>
      document.removeEventListener("fullscreenchange", updatePortalTarget);
  }, []);

  // Moving the portal remounts its node. Restore its last known position so the
  // cursor does not disappear until the user moves the pointer again.
  useEffect(() => {
    const el = rootRef.current;
    if (!enabled || !el || !lastSeenPointer.valid) return;
    el.style.transform = `translate3d(${lastSeenPointer.x}px, ${lastSeenPointer.y}px, 0)`;
    el.style.opacity = "1";
    el.style.visibility = "visible";
  }, [enabled, portalTarget]);

  // Passively remember pointer coords while in system mode so toggling back is instant
  useEffect(() => {
    if (enabled) return;
    const onPassiveMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      lastSeenPointer = { x: e.clientX, y: e.clientY, valid: true };
    };
    window.addEventListener("pointermove", onPassiveMove, {
      capture: true,
      passive: true,
    });
    return () => {
      window.removeEventListener("pointermove", onPassiveMove, true);
    };
  }, [enabled]);

  useEffect(() => {
    const html = document.documentElement;

    const setOsCursorHidden = (hidden: boolean) => {
      const nextVal = hidden ? "on" : "off";
      if (html.getAttribute("data-custom-cursor") !== nextVal) {
        html.setAttribute("data-custom-cursor", nextVal);
      }
    };

    if (!enabled) {
      visibleRef.current = false;
      lockedKindRef.current = null;
      pressedRef.current = false;
      setOsCursorHidden(false);
      return;
    }

    const showAt = (x: number, y: number) => {
      lastPosRef.current.x = x;
      lastPosRef.current.y = y;
      lastSeenPointer = { x, y, valid: true };
      const el = rootRef.current;
      if (!el) return;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      if (el.style.opacity !== "1") {
        el.style.opacity = "1";
      }
      if (el.style.visibility !== "visible") {
        el.style.visibility = "visible";
      }
      visibleRef.current = true;
      setOsCursorHidden(true);
    };

    const updateKind = (next: CursorKind) => {
      if (kindRef.current !== next) {
        kindRef.current = next;
        setKind(next);
      }
    };

    const updatePressed = (next: boolean) => {
      if (pressedRef.current !== next) {
        pressedRef.current = next;
        setPressed(next);
      }
    };

    const hide = () => {
      visibleRef.current = false;
      lockedKindRef.current = null;
      updatePressed(false);
      const el = rootRef.current;
      if (el) {
        el.style.opacity = "0";
        el.style.visibility = "hidden";
      }
      setOsCursorHidden(false);
    };

    // If we already know where the pointer is (e.g., toggled from System -> Aterves
    // or after HMR remount), immediately place & reveal the custom cursor.
    if (lastSeenPointer.valid && rootRef.current) {
      const hit = document.elementFromPoint(
        lastSeenPointer.x,
        lastSeenPointer.y
      );
      if (!isInsideIframe(hit)) {
        showAt(lastSeenPointer.x, lastSeenPointer.y);
        const initialKind = resolveCursorKind(
          hit,
          lastSeenPointer.x,
          lastSeenPointer.y,
          false
        );
        kindRef.current = initialKind;
        setKind(initialKind);
      }
    } else {
      // Never hide the OS cursor until we have a real pointer coordinate to draw at
      setOsCursorHidden(false);
    }

    const hideGlyphOnly = () => {
      visibleRef.current = false;
      const el = rootRef.current;
      if (el) {
        el.style.opacity = "0";
        el.style.visibility = "hidden";
      }
    };

    const handleMove = (
      x: number,
      y: number,
      target: EventTarget | null,
      buttons: number
    ) => {
      if (isInsideIframe(target)) {
        hide();
        return;
      }

      if (isInsideHiddenCursor(target)) {
        hideGlyphOnly();
        return;
      }

      // Self-heal pressed/locked state if pointerup happened outside the WebView
      // (e.g., native Tauri titlebar drag or OS dialog)
      if (buttons === 0 && (pressedRef.current || lockedKindRef.current)) {
        lockedKindRef.current = null;
        updatePressed(false);
      }

      showAt(x, y);

      if (lockedKindRef.current) {
        updateKind(lockedKindRef.current);
        return;
      }

      const resolved = resolveCursorKind(target, x, y, buttons !== 0);
      updateKind(resolved);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        hide();
        return;
      }
      handleMove(e.clientX, e.clientY, e.target, e.buttons);
    };

    const onMouseMove = (e: MouseEvent) => {
      // Unconditional fallback in case WebView2 delivers mousemove without pointermove
      if (
        visibleRef.current &&
        lastPosRef.current.x === e.clientX &&
        lastPosRef.current.y === e.clientY
      ) {
        return;
      }
      handleMove(e.clientX, e.clientY, e.target, e.buttons);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        hide();
        return;
      }
      if (isInsideIframe(e.target)) {
        hide();
        return;
      }
      showAt(e.clientX, e.clientY);
      updatePressed(true);

      const resolved = resolveCursorKind(e.target, e.clientX, e.clientY, true);
      if (e.button === 0 && DRAG_LOCKABLE_CURSORS.has(resolved)) {
        const locked: CursorKind = resolved === "grab" ? "grabbing" : resolved;
        lockedKindRef.current = locked;
        updateKind(locked);
      } else {
        updateKind(resolved);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      lockedKindRef.current = null;
      updatePressed(false);
      if (visibleRef.current) {
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        if (isInsideIframe(hit)) {
          hide();
          return;
        }
        updateKind(resolveCursorKind(hit, e.clientX, e.clientY, false));
      }
    };

    const onPointerCancel = () => {
      lockedKindRef.current = null;
      updatePressed(false);
    };

    const onVisibilityChange = () => {
      if (document.hidden) hide();
    };

    const scheduleReResolve = () => {
      if (!visibleRef.current || lockedKindRef.current) return;
      if (rafResolveRef.current !== null) return;
      rafResolveRef.current = window.requestAnimationFrame(() => {
        rafResolveRef.current = null;
        if (!visibleRef.current || lockedKindRef.current) return;
        const { x, y } = lastPosRef.current;
        const hit = document.elementFromPoint(x, y);
        if (isInsideIframe(hit)) {
          hide();
          return;
        }
        updateKind(resolveCursorKind(hit, x, y, pressedRef.current));
      });
    };

    const onModifierKey = (e: KeyboardEvent) => {
      if (
        e.key === "Control" ||
        e.key === "Shift" ||
        e.key === "Alt" ||
        e.key === "Escape"
      ) {
        scheduleReResolve();
      }
    };

    window.addEventListener("pointermove", onPointerMove, {
      capture: true,
      passive: true,
    });
    window.addEventListener("mousemove", onMouseMove, {
      capture: true,
      passive: true,
    });
    window.addEventListener("pointerdown", onPointerDown, {
      capture: true,
      passive: true,
    });
    window.addEventListener("pointerup", onPointerUp, {
      capture: true,
      passive: true,
    });
    window.addEventListener("pointercancel", onPointerCancel, {
      capture: true,
      passive: true,
    });
    html.addEventListener("mouseleave", hide);
    window.addEventListener("blur", hide);
    window.addEventListener("aterves-cursor-hide", hideGlyphOnly);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("scroll", scheduleReResolve, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", onModifierKey, { passive: true });
    window.addEventListener("keyup", onModifierKey, { passive: true });

    return () => {
      if (rafResolveRef.current !== null) {
        window.cancelAnimationFrame(rafResolveRef.current);
        rafResolveRef.current = null;
      }
      visibleRef.current = false;
      lockedKindRef.current = null;
      pressedRef.current = false;
      setOsCursorHidden(false);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("mousemove", onMouseMove, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerCancel, true);
      html.removeEventListener("mouseleave", hide);
      window.removeEventListener("blur", hide);
      window.removeEventListener("aterves-cursor-hide", hideGlyphOnly);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("scroll", scheduleReResolve, true);
      window.removeEventListener("keydown", onModifierKey);
      window.removeEventListener("keyup", onModifierKey);
    };
  }, [enabled]);

  return { rootRef, portalTarget, kind, pressed };
}
