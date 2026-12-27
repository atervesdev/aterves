import type { CursorMode } from "../../theme";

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

export const HOTSPOTS: Record<CursorKind, { x: number; y: number }> = {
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

export const CSS_CURSOR_MAP: Record<string, CursorKind> = {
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

export const TW_CURSOR_CLASSES: [string, CursorKind][] = [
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

export const DRAG_LOCKABLE_CURSORS = new Set<CursorKind>([
  "grab",
  "grabbing",
  "move",
  "ew-resize",
  "ns-resize",
  "nwse-resize",
  "nesw-resize",
  "crosshair",
]);

export function mapCssCursorToKind(raw: string): CursorKind | null {
  const key = raw.trim();
  return key in CSS_CURSOR_MAP ? CSS_CURSOR_MAP[key] : null;
}

export function getCursorHotspot(kind: CursorKind): { x: number; y: number } {
  return HOTSPOTS[kind];
}

export function computeCursorScale(
  mode: CursorMode,
  kind: CursorKind,
  pressed: boolean
): number {
  const baseScale = mode === "aterves-large" ? 1.28 : 1;
  const pressScale =
    pressed && (kind === "default" || kind === "pointer") ? 0.92 : 1;
  return baseScale * pressScale;
}

export function isElementDisabled(el: Element): boolean {
  if ("disabled" in el && Boolean((el as HTMLButtonElement).disabled)) {
    return true;
  }
  return el.getAttribute("aria-disabled") === "true";
}

export function isOverScrollbar(
  el: Element,
  clientX: number,
  clientY: number
): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const hasVert =
    el.offsetWidth > el.clientWidth + 1 && el.scrollHeight > el.clientHeight;
  const hasHoriz =
    el.offsetHeight > el.clientHeight + 1 && el.scrollWidth > el.clientWidth;
  if (!hasVert && !hasHoriz) return false;
  const rect = el.getBoundingClientRect();
  if (
    hasVert &&
    clientX >= rect.left + el.clientWidth &&
    clientX <= rect.right
  ) {
    return true;
  }
  if (
    hasHoriz &&
    clientY >= rect.top + el.clientHeight &&
    clientY <= rect.bottom
  ) {
    return true;
  }
  return false;
}

export function isInsideIframe(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === "IFRAME" || tag === "WEBVIEW") return true;
  return Boolean(target.closest("iframe, webview"));
}

export function isInsideHiddenCursor(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('[data-hide-cursor="true"]'));
}

export function resolveCursorKind(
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
    if (explicit) {
      const mapped = mapCssCursorToKind(explicit);
      if (mapped) return mapped;
    }

    // 2. Inline style.cursor (e.g., MoodboardPane, ImageEditorPane, dragState)
    if (cur instanceof HTMLElement && cur.style.cursor) {
      const mapped = mapCssCursorToKind(cur.style.cursor);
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
    if (
      tag === "LABEL" &&
      (cur.hasAttribute("for") || cur.querySelector("input, select"))
    ) {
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
