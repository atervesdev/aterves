import type { MoodboardItem } from "../../core/types";
import { getRotatedItemBounds, parseItemMeta } from "./types";

export interface MarqueeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ActiveStrokePreview {
  points: [number, number][] | { x: number; y: number }[];
  color: string;
  width: number;
  opacity: number;
}

export interface ActiveShapePreview {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  kind: "rect" | "ellipse" | "line" | "arrow";
  color: string;
  strokeWidth: number;
  filled: boolean;
}

export interface CanvasContextMenuState {
  x: number;
  y: number;
  worldX: number;
  worldY: number;
  itemId: string | null;
}

export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 2.5;
export const INTERNAL_CLIPBOARD_MARKER = "__aterves_moodboard_copy__";

export function isLikelyUrl(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim());
}

export function isVectorOrTextKind(kind: MoodboardItem["kind"]): boolean {
  return (
    kind === "text" ||
    kind === "note" ||
    kind === "link" ||
    kind === "draw" ||
    kind === "shape"
  );
}

export function snapValue(v: number, enabled: boolean, step = 24): number {
  if (!enabled) return v;
  return Math.round(v / step) * step;
}

export function getCanvasCursor(isPanning: boolean, tool: string): string {
  if (isPanning) return "grabbing";
  if (tool === "hand") return "grab";
  if (tool === "text") return "text";
  if (tool === "pen" || tool === "marker" || tool === "eraser" || tool === "shape" || tool === "note") {
    return "crosshair";
  }
  return "default";
}

export function computeMultiSelectBounds(selectedItems: MoodboardItem[]) {
  if (selectedItems.length < 2) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let unlockedCount = 0;
  for (const it of selectedItems) {
    const b = getRotatedItemBounds(it);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
    if (!parseItemMeta(it.metaJson).locked) unlockedCount += 1;
  }
  return {
    x: minX - 6,
    y: minY - 6,
    width: maxX - minX + 12,
    height: maxY - minY + 12,
    canResize: unlockedCount >= 2,
  };
}
