import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CursorMode } from "../theme";

export type CursorKind =
  | "default"
  | "pointer"
  | "text"
  | "crosshair"
  | "cell"
  | "grab"
  | "grabbing"
  | "move"
  | "copy"
  | "ew-resize"
  | "ns-resize"
  | "nwse-resize"
  | "nesw-resize"
  | "not-allowed"
  | "zoom-in"
  | "zoom-out"
  | "wait";

interface AtervesCursorProps {
  mode: CursorMode;
  overrideCursor?: CursorKind | null;
}

const HOTSPOTS: Record<CursorKind, { x: number; y: number }> = {
  default: { x: 2.5, y: 2 },
  pointer: { x: 8.5, y: 2.5 },
  text: { x: 10, y: 11 },
  crosshair: { x: 12, y: 12 },
  cell: { x: 10, y: 10 },
  grab: { x: 11, y: 11 },
  grabbing: { x: 11, y: 11 },
  move: { x: 11, y: 11 },
  copy: { x: 2.5, y: 2 },
  "ew-resize": { x: 12, y: 12 },
  "ns-resize": { x: 12, y: 12 },
  "nwse-resize": { x: 12, y: 12 },
  "nesw-resize": { x: 12, y: 12 },
  "not-allowed": { x: 10, y: 10 },
  "zoom-in": { x: 9.5, y: 9.5 },
  "zoom-out": { x: 9.5, y: 9.5 },
  wait: { x: 2.5, y: 2 },
};

const CSS_CURSOR_MAP: Record<string, CursorKind> = {
  default: "default",
  auto: "default",
  pointer: "pointer",
  text: "text",
  "vertical-text": "text",
  crosshair: "crosshair",
  cell: "cell",
  grab: "grab",
  grabbing: "grabbing",
  move: "move",
  "all-scroll": "move",
  copy: "copy",
  alias: "copy",
  "ew-resize": "ew-resize",
  "e-resize": "ew-resize",
  "w-resize": "ew-resize",
  "col-resize": "ew-resize",
  "ns-resize": "ns-resize",
  "n-resize": "ns-resize",
  "s-resize": "ns-resize",
  "row-resize": "ns-resize",
  "nwse-resize": "nwse-resize",
  "nw-resize": "nwse-resize",
  "se-resize": "nwse-resize",
  "nesw-resize": "nesw-resize",
  "ne-resize": "nesw-resize",
  "sw-resize": "nesw-resize",
  "not-allowed": "not-allowed",
  "no-drop": "not-allowed",
  "zoom-in": "zoom-in",
  "zoom-out": "zoom-out",
  wait: "wait",
  progress: "wait",
};

const TW_CURSOR_CLASSES: [string, CursorKind][] = [
  ["cursor-not-allowed", "not-allowed"],
  ["cursor-grabbing", "grabbing"],
  ["cursor-grab", "grab"],
  ["cursor-move", "move"],
  ["cursor-copy", "copy"],
  ["cursor-crosshair", "crosshair"],
  ["cursor-cell", "cell"],
  ["cursor-col-resize", "ew-resize"],
  ["cursor-ew-resize", "ew-resize"],
  ["cursor-row-resize", "ns-resize"],
  ["cursor-ns-resize", "ns-resize"],
  ["cursor-nwse-resize", "nwse-resize"],
  ["cursor-nesw-resize", "nesw-resize"],
  ["cursor-zoom-in", "zoom-in"],
  ["cursor-zoom-out", "zoom-out"],
  ["cursor-wait", "wait"],
  ["cursor-progress", "wait"],
  ["cursor-text", "text"],
  ["cursor-pointer", "pointer"],
  ["cursor-default", "default"],
];

const POINTER_INPUT_TYPES = new Set([
  "button",
  "submit",
  "reset",
  "checkbox",
  "radio",
  "range",
  "color",
  "file",
]);

const DRAG_LOCKABLE_CURSORS = new Set<CursorKind>([
  "grab",
  "grabbing",
  "move",
  "ew-resize",
  "ns-resize",
  "nwse-resize",
  "nesw-resize",
  "crosshair",
]);

function isElementDisabled(el: Element): boolean {
  if ("disabled" in el && Boolean((el as HTMLButtonElement).disabled)) {
    return true;
  }
  return el.getAttribute("aria-disabled") === "true";
}

function isOverScrollbar(el: Element, clientX: number, clientY: number): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const hasVert = el.offsetWidth > el.clientWidth + 1 && el.scrollHeight > el.clientHeight;
  const hasHoriz = el.offsetHeight > el.clientHeight + 1 && el.scrollWidth > el.clientWidth;
  if (!hasVert && !hasHoriz) return false;
  const rect = el.getBoundingClientRect();
  if (hasVert && clientX >= rect.left + el.clientWidth && clientX <= rect.right) {
    return true;
  }
  if (hasHoriz && clientY >= rect.top + el.clientHeight && clientY <= rect.bottom) {
    return true;
  }
  return false;
}

function isInsideIframe(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === "IFRAME" || tag === "WEBVIEW") return true;
  return Boolean(target.closest("iframe, webview"));
}

function isInsideHiddenCursor(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('[data-hide-cursor="true"]'));
}

function resolveCursorKind(
  target: EventTarget | null,
  clientX: number,
  clientY: number,
  isPressed: boolean
): CursorKind {
  let cur: Element | null =
    target instanceof Element
      ? target
      : target instanceof Node
      ? target.parentElement
      : null;

  if (!cur) return "default";

  // Check if hovering directly on a scrollbar track/thumb first
  if (isOverScrollbar(cur, clientX, clientY)) {
    return "default";
  }

  let selectableTextAncestor = false;

  while (cur && cur !== document.documentElement) {
    // 1. Explicit data-cursor override attribute
    const explicit = cur.getAttribute("data-cursor");
    if (explicit && explicit in CSS_CURSOR_MAP) {
      return CSS_CURSOR_MAP[explicit];
    }

    // 2. Inline style.cursor (e.g., MoodboardPane, ImageEditorPane, dragState)
    if (cur instanceof HTMLElement && cur.style.cursor) {
      const mapped = CSS_CURSOR_MAP[cur.style.cursor.trim()];
      if (mapped) return mapped;
    }

    const cl = cur.classList;
    const disabled = isElementDisabled(cur);

    // 3. Disabled state handling takes precedence over cursor-pointer
    if (disabled) {
      if (cl.contains("disabled:cursor-not-allowed")) return "not-allowed";
      if (cl.contains("disabled:cursor-default")) return "default";
      if (
        cur.tagName === "BUTTON" ||
        cur.tagName === "INPUT" ||
        cur.tagName === "TEXTAREA" ||
        cur.tagName === "SELECT"
      ) {
        return "default";
      }
    }

    // 4. Active pressed cursor utilities (e.g., cursor-grab active:cursor-grabbing)
    if (isPressed && cl.contains("active:cursor-grabbing")) {
      return "grabbing";
    }

    // 5. Tailwind cursor-* utility classes
    for (let i = 0; i < TW_CURSOR_CLASSES.length; i++) {
      const [cls, kind] = TW_CURSOR_CLASSES[i];
      if (cl.contains(cls)) {
        return kind;
      }
    }

    // 6. CodeMirror & contentEditable specifics
    if (
      cl.contains("cm-md-checkbox-widget") ||
      cl.contains("cm-md-code-copy-btn") ||
      cl.contains("cm-md-link") ||
      cl.contains("cm-md-frontmatter-widget") ||
      cl.contains("cm-md-image-widget") ||
      cl.contains("cm-button")
    ) {
      return "pointer";
    }
    if (cl.contains("cm-gutters")) {
      return "default";
    }
    if (
      cl.contains("cm-content") ||
      cl.contains("cm-line") ||
      (cur instanceof HTMLElement && cur.isContentEditable)
    ) {
      return "text";
    }

    // 7. Native semantic HTML controls
    const tag = cur.tagName;
    if (tag === "TEXTAREA") {
      return "text";
    }
    if (tag === "INPUT") {
      const inputType = ((cur as HTMLInputElement).type || "text").toLowerCase();
      return POINTER_INPUT_TYPES.has(inputType) ? "pointer" : "text";
    }
    if (tag === "SELECT" || tag === "SUMMARY") {
      return "pointer";
    }
    if (tag === "A" && cur.hasAttribute("href")) {
      return "pointer";
    }
    if (tag === "BUTTON") {
      return "pointer";
    }
    if (tag === "LABEL" && (cur.hasAttribute("for") || cur.querySelector("input, select"))) {
      return "pointer";
    }

    const role = cur.getAttribute("role");
    if (
      role === "button" ||
      role === "link" ||
      role === "tab" ||
      role === "menuitem" ||
      role === "option" ||
      role === "switch" ||
      role === "checkbox" ||
      role === "radio"
    ) {
      return "pointer";
    }

    // Remember if we passed through a selectable text block (e.g. AI chat markdown)
    if (cl.contains("select-text") || cl.contains("aterves-markdown")) {
      selectableTextAncestor = true;
    }

    cur = cur.parentElement;
  }

  return selectableTextAncestor ? "text" : "default";
}

export function AtervesCursorGlyph({
  kind,
  size,
}: {
  kind: CursorKind;
  size?: number;
}) {
  switch (kind) {
    case "default":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 2.5 2 L 2.5 17.6 L 6.5 14 L 9.4 20 L 11.6 19 L 8.7 13 L 14.3 13 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.7"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "copy":
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 2.5 2 L 2.5 17.6 L 6.5 14 L 9.4 20 L 11.6 19 L 8.7 13 L 14.3 13 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.7"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
          <rect
            x="13"
            y="13"
            width="9.5"
            height="9.5"
            rx="1.5"
            fill="var(--accent)"
            stroke="var(--cursor-stroke)"
            strokeWidth="1.4"
          />
          <path
            d="M 17.75 15.4 V 20.1 M 15.4 17.75 H 20.1"
            stroke="var(--accent-ink)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case "wait":
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 2.5 2 L 2.5 16.4 L 6.1 13.1 L 8.7 18.5 L 10.7 17.6 L 8.1 12.2 L 13.1 12.2 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.6"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
          <circle
            cx="16.5"
            cy="16.5"
            r="4.5"
            fill="var(--cursor-stroke)"
            opacity="0.88"
          />
          <g className="aterves-cursor-spin">
            <circle
              cx="16.5"
              cy="16.5"
              r="3.2"
              stroke="var(--accent)"
              strokeWidth="1.6"
              strokeDasharray="12 8"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    case "pointer":
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 7.1 11.4 V 3.5 C 7.1 2.4 7.7 1.8 8.5 1.8 C 9.3 1.8 9.9 2.4 9.9 3.5 V 9.1 C 9.9 8.1 10.5 7.5 11.3 7.5 C 12.1 7.5 12.7 8.1 12.7 9.1 V 9.4 C 12.7 8.5 13.3 8 14.1 8 C 14.9 8 15.5 8.6 15.5 9.5 V 10 C 15.5 9.2 16 8.8 16.7 8.8 C 17.4 8.8 18 9.4 18 10.3 V 14.6 C 18 17.5 16.4 19.6 14.2 19.6 H 10.1 C 8.4 19.6 7.3 18.7 6.3 17.2 L 4.1 14 C 3.5 13.1 3.7 12.1 4.5 11.6 C 5.2 11.2 6.1 11.4 6.7 12.1 L 7.1 12.6 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.6"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
          {/* Subtle Aterves accent cuff bar */}
          <rect
            x="9.4"
            y="20.4"
            width="5.6"
            height="1.7"
            rx="0.85"
            fill="var(--accent)"
            stroke="var(--cursor-stroke)"
            strokeWidth="1.2"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "text":
      return (
        <svg
          width={size ?? 20}
          height={size ?? 22}
          viewBox="0 0 20 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          {/* High-contrast outer halo so I-beam NEVER vanishes on light or dark backgrounds */}
          <path
            d="M 6.2 3 H 13.8 M 10 3 V 19 M 6.2 19 H 13.8"
            stroke="var(--cursor-stroke)"
            strokeWidth="4.2"
            strokeLinecap="square"
          />
          <path
            d="M 6.5 3 H 13.5 M 10 3 V 19 M 6.5 19 H 13.5"
            stroke="var(--cursor-fill)"
            strokeWidth="1.65"
            strokeLinecap="square"
          />
          {/* Tiny center reference mark in accent for instant eye tracking */}
          <rect x="8.6" y="10.25" width="2.8" height="1.5" rx="0.4" fill="var(--accent)" />
        </svg>
      );

    case "crosshair":
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 12 2.5 V 9 M 12 15 V 21.5 M 2.5 12 H 9 M 15 12 H 21.5"
            stroke="var(--cursor-stroke)"
            strokeWidth="3.6"
            strokeLinecap="square"
          />
          <path
            d="M 12 2.8 V 8.8 M 12 15.2 V 21.2 M 2.8 12 H 8.8 M 15.2 12 H 21.2"
            stroke="var(--cursor-fill)"
            strokeWidth="1.4"
            strokeLinecap="square"
          />
          <circle
            cx="12"
            cy="12"
            r="1.4"
            fill="var(--accent)"
            stroke="var(--cursor-stroke)"
            strokeWidth="1"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "cell":
      return (
        <svg
          width={size ?? 20}
          height={size ?? 20}
          viewBox="0 0 20 20"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 8.5 3 H 11.5 V 8.5 H 17 V 11.5 H 11.5 V 17 H 8.5 V 11.5 H 3 V 8.5 H 8.5 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.4"
            strokeLinejoin="miter"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "grab":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 6.5 11.2 V 6.4 C 6.5 5.6 7.1 5.1 7.8 5.1 C 8.5 5.1 9.1 5.6 9.1 6.4 V 9.4 V 4.8 C 9.1 4 9.7 3.5 10.4 3.5 C 11.1 3.5 11.7 4 11.7 4.8 V 9.4 V 5.4 C 11.7 4.6 12.3 4.1 13 4.1 C 13.7 4.1 14.3 4.6 14.3 5.4 V 9.8 V 7.2 C 14.3 6.5 14.8 6 15.5 6 C 16.2 6 16.8 6.5 16.8 7.3 V 13.2 C 16.8 16.1 15.1 18.2 12.8 18.2 H 9.5 C 7.7 18.2 6.6 17.2 5.6 15.5 L 3.8 12.4 C 3.3 11.6 3.6 10.7 4.3 10.3 C 5 9.9 5.8 10.2 6.2 10.9 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "grabbing":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 6.3 10.5 C 6.3 9.2 7 8.4 8 8.4 C 8.7 8.4 9.2 8.8 9.4 9.2 C 9.6 8.3 10.3 7.8 11.1 7.8 C 11.9 7.8 12.5 8.3 12.7 9 C 13 8.3 13.6 8 14.3 8 C 15.2 8 15.8 8.6 15.9 9.5 C 16.5 9.3 17.2 9.8 17.2 10.8 V 13.4 C 17.2 16.1 15.4 18 13.1 18 H 9.5 C 7.5 18 6.2 16.9 5.3 15.2 L 4.1 12.8 C 3.7 11.9 4.1 11 4.9 10.7 C 5.5 10.5 6 10.7 6.3 11.1 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "move":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 11 2 L 8.2 5.2 H 10.1 V 10.1 H 5.2 V 8.2 L 2 11 L 5.2 13.8 V 11.9 H 10.1 V 16.8 H 8.2 L 11 20 L 13.8 16.8 H 11.9 V 11.9 H 16.8 V 13.8 L 20 11 L 16.8 8.2 V 10.1 H 11.9 V 5.2 H 13.8 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.3"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "ew-resize":
    case "ns-resize":
    case "nwse-resize":
    case "nesw-resize": {
      const rot =
        kind === "ns-resize"
          ? 90
          : kind === "nwse-resize"
          ? 45
          : kind === "nesw-resize"
          ? -45
          : 0;
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <g transform={rot ? `rotate(${rot} 12 12)` : undefined}>
            <path
              d="M 3 12 L 7.4 8.3 V 10.8 H 16.6 V 8.3 L 21 12 L 16.6 15.7 V 13.2 H 7.4 V 15.7 Z"
              fill="var(--cursor-fill)"
              stroke="var(--cursor-stroke)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              paintOrder="stroke fill"
            />
          </g>
        </svg>
      );
    }

    case "not-allowed":
      return (
        <svg
          width={size ?? 20}
          height={size ?? 20}
          viewBox="0 0 20 20"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <circle
            cx="10"
            cy="10"
            r="6.5"
            stroke="var(--cursor-stroke)"
            strokeWidth="4"
          />
          <path
            d="M 5.6 5.6 L 14.4 14.4"
            stroke="var(--cursor-stroke)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle
            cx="10"
            cy="10"
            r="6.5"
            stroke="var(--accent)"
            strokeWidth="1.8"
          />
          <path
            d="M 5.6 5.6 L 14.4 14.4"
            stroke="var(--accent)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case "zoom-in":
    case "zoom-out":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <circle
            cx="9.5"
            cy="9.5"
            r="6"
            fill="var(--cursor-stroke)"
            fillOpacity="0.88"
            stroke="var(--cursor-fill)"
            strokeWidth="1.8"
          />
          <path
            d="M 14 14 L 19 19"
            stroke="var(--cursor-stroke)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M 14 14 L 19 19"
            stroke="var(--cursor-fill)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d={kind === "zoom-in" ? "M 7 9.5 H 12 M 9.5 7 V 12" : "M 7 9.5 H 12"}
            stroke="var(--cursor-fill)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

// Tracks the last seen mouse/pen position even when System mode is active,
// so switching back to Aterves cursor appears immediately at the clicked spot.
let lastSeenPointer: { x: number; y: number; valid: boolean } = {
  x: -100,
  y: -100,
  valid: false,
};

export function AtervesCursor({ mode, overrideCursor = null }: AtervesCursorProps) {
  const enabled = mode !== "system";
  const baseScale = mode === "aterves-large" ? 1.28 : 1;
  const [portalTarget, setPortalTarget] = useState<HTMLElement>(() => document.body);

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
      setPortalTarget(document.fullscreenElement as HTMLElement | null ?? document.body);
    };
    document.addEventListener("fullscreenchange", updatePortalTarget);
    updatePortalTarget();
    return () => document.removeEventListener("fullscreenchange", updatePortalTarget);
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
      const hit = document.elementFromPoint(lastSeenPointer.x, lastSeenPointer.y);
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

  if (!enabled) return null;

  const effectiveKind = overrideCursor ?? kind;
  const hot = HOTSPOTS[effectiveKind];
  const pressScale =
    pressed && (effectiveKind === "default" || effectiveKind === "pointer")
      ? 0.92
      : 1;
  const totalScale = baseScale * pressScale;

  return createPortal(
    <div ref={rootRef} aria-hidden="true" className="aterves-cursor-root">
      <div
        className="aterves-cursor-glyph"
        style={{
          transform: `scale(${totalScale}) translate(${-hot.x}px, ${-hot.y}px)`,
        }}
      >
        <AtervesCursorGlyph kind={effectiveKind} />
      </div>
    </div>,
    portalTarget
  );
}
