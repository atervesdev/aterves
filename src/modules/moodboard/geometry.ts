import type { MoodboardItem } from "../../core/types";
import {
  GRID_SNAP_STEP,
  getRotatedItemBounds,
  normalizeDegrees,
  parseItemMeta,
  patchItemMeta,
} from "./types";

export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 2.5;
export const INTERNAL_CLIPBOARD_MARKER = "__aterves_moodboard_copy__";

export type ResizeCorner = "nw" | "ne" | "sw" | "se";

export type AlignMode =
  | "left"
  | "centerX"
  | "right"
  | "top"
  | "centerY"
  | "bottom"
  | "distributeH"
  | "distributeV";

export interface Point2D {
  x: number;
  y: number;
}

export interface Rect2D {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Bounds2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface GroupBounds extends Bounds2D {
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export interface MultiSelectFrame extends Rect2D {
  canResize: boolean;
}

export interface RotatedResizeInput {
  orig: Rect2D;
  corner: ResizeCorner;
  worldDx: number;
  worldDy: number;
  rotationDeg: number;
  minW: number;
  minH: number;
  lockAspect: boolean;
  snapToGrid: boolean;
}

export interface GroupScaleItemOrigin {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  metaJson: string;
  kind: MoodboardItem["kind"];
  origFontSize?: number;
  origStrokeWidth?: number;
}

export interface GroupScaleItemUpdate {
  x: number;
  y: number;
  width: number;
  height: number;
  metaJson: string;
}

export function isLikelyUrl(text: string): boolean {
  const trimmed = text.trim();
  return /^https?:\/\/\S+$/i.test(trimmed);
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

export function snapValue(
  v: number,
  enabled: boolean,
  step = GRID_SNAP_STEP
): number {
  if (!enabled) return v;
  return Math.round(v / step) * step;
}

/**
 * Snaps an angle in degrees:
 * - When Shift is held, snaps to 15° increments.
 * - Otherwise applies magnetic snapping within ±2.5° of cardinals (0°, ±90°, 180°).
 */
export function snapRotationAngle(rawDeg: number, shiftHeld: boolean): number {
  let nextRot = normalizeDegrees(rawDeg);
  if (shiftHeld) {
    return normalizeDegrees(Math.round(nextRot / 15) * 15);
  }
  for (const cardinal of [0, 90, -90, 180, -180]) {
    if (Math.abs(nextRot - cardinal) <= 2.5) {
      nextRot = cardinal === -180 ? 180 : cardinal;
      break;
    }
  }
  return Number(nextRot.toFixed(1));
}

export function clientToWorld(
  clientX: number,
  clientY: number,
  rectLeft: number,
  rectTop: number,
  pan: Point2D,
  zoom: number
): Point2D {
  return {
    x: (clientX - rectLeft - pan.x) / zoom,
    y: (clientY - rectTop - pan.y) / zoom,
  };
}

export function worldToClient(
  worldX: number,
  worldY: number,
  rectLeft: number,
  rectTop: number,
  pan: Point2D,
  zoom: number
): Point2D {
  return {
    x: rectLeft + pan.x + worldX * zoom,
    y: rectTop + pan.y + worldY * zoom,
  };
}

export function getViewportCenterWorld(
  rectWidth: number,
  rectHeight: number,
  pan: Point2D,
  zoom: number
): Point2D {
  return {
    x: (rectWidth / 2 - pan.x) / zoom,
    y: (rectHeight / 2 - pan.y) / zoom,
  };
}

export function computeZoomAtPoint(
  currentPan: Point2D,
  currentZoom: number,
  targetZoomRaw: number,
  anchorLocalX: number,
  anchorLocalY: number,
  minZoom = MIN_ZOOM,
  maxZoom = MAX_ZOOM
): { pan: Point2D; zoom: number } {
  const nextZoom = Math.min(maxZoom, Math.max(minZoom, targetZoomRaw));
  const ratio = nextZoom / currentZoom;
  return {
    zoom: nextZoom,
    pan: {
      x: anchorLocalX - (anchorLocalX - currentPan.x) * ratio,
      y: anchorLocalY - (anchorLocalY - currentPan.y) * ratio,
    },
  };
}

export function computeFitViewport(
  items: ReadonlyArray<Rect2D>,
  rectWidth: number,
  rectHeight: number,
  pad = 76
): { pan: Point2D; zoom: number } {
  if (items.length === 0) {
    return { pan: { x: 0, y: 0 }, zoom: 1 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const it of items) {
    minX = Math.min(minX, it.x);
    minY = Math.min(minY, it.y);
    maxX = Math.max(maxX, it.x + it.width);
    maxY = Math.max(maxY, it.y + it.height);
  }
  const bw = Math.max(1, maxX - minX + pad * 2);
  const bh = Math.max(1, maxY - minY + pad * 2);
  const nextZoom = Math.min(
    1.25,
    Math.max(MIN_ZOOM, Math.min(rectWidth / bw, rectHeight / bh))
  );
  return {
    zoom: nextZoom,
    pan: {
      x: (rectWidth - (maxX - minX) * nextZoom) / 2 - minX * nextZoom,
      y: (rectHeight - (maxY - minY) * nextZoom) / 2 - minY * nextZoom,
    },
  };
}

export function computeAxisAlignedBounds(
  items: ReadonlyArray<Rect2D>
): GroupBounds | null {
  if (items.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const it of items) {
    minX = Math.min(minX, it.x);
    minY = Math.min(minY, it.y);
    maxX = Math.max(maxX, it.x + it.width);
    maxY = Math.max(maxY, it.y + it.height);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function computeGroupBounds(
  items: ReadonlyArray<{
    x: number;
    y: number;
    width: number;
    height: number;
    metaJson?: string;
  }>
): GroupBounds | null {
  if (items.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const it of items) {
    const b = getRotatedItemBounds(it);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function computeMultiSelectFrame(
  selectedItems: ReadonlyArray<MoodboardItem>,
  pad = 6
): MultiSelectFrame | null {
  if (selectedItems.length < 2) return null;
  const bounds = computeGroupBounds(selectedItems);
  if (!bounds) return null;
  let unlockedCount = 0;
  for (const it of selectedItems) {
    if (!parseItemMeta(it.metaJson).locked) unlockedCount += 1;
  }
  return {
    x: bounds.minX - pad,
    y: bounds.minY - pad,
    width: bounds.width + pad * 2,
    height: bounds.height + pad * 2,
    canResize: unlockedCount >= 2,
  };
}

export function rectIntersectsItem(
  box: Rect2D,
  item: { x: number; y: number; width: number; height: number; metaJson?: string }
): boolean {
  const b = getRotatedItemBounds(item);
  return !(
    b.maxX < box.x ||
    b.minX > box.x + box.width ||
    b.maxY < box.y ||
    b.minY > box.y + box.height
  );
}

/**
 * Projects a world-space drag delta into a rotated item's local frame and shifts
 * the center so the opposite corner stays fixed in world space.
 */
export function computeRotatedResize({
  orig,
  corner,
  worldDx,
  worldDy,
  rotationDeg,
  minW,
  minH,
  lockAspect,
  snapToGrid,
}: RotatedResizeInput): Rect2D {
  const naturalAspect = orig.height > 0 ? orig.width / orig.height : 1;
  const rad = (rotationDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);
  const sx = corner === "nw" || corner === "sw" ? -1 : 1;
  const sy = corner === "nw" || corner === "ne" ? -1 : 1;
  const origCx = orig.x + orig.width / 2;
  const origCy = orig.y + orig.height / 2;

  const localDx = worldDx * cosR + worldDy * sinR;
  const localDy = -worldDx * sinR + worldDy * cosR;

  let nw = Math.max(minW, orig.width + sx * localDx);
  let nh = lockAspect
    ? Math.max(minH, nw / naturalAspect)
    : Math.max(minH, orig.height + sy * localDy);

  if (snapToGrid && !lockAspect && !rotationDeg) {
    nw = Math.max(minW, snapValue(nw, true));
    nh = Math.max(minH, snapValue(nh, true));
  }

  const lcx = (sx * (nw - orig.width)) / 2;
  const lcy = (sy * (nh - orig.height)) / 2;
  const wcx = lcx * cosR - lcy * sinR;
  const wcy = lcx * sinR + lcy * cosR;

  return {
    x: origCx + wcx - nw / 2,
    y: origCy + wcy - nh / 2,
    width: nw,
    height: nh,
  };
}

export function computeGroupItemRotation(
  orig: { x: number; y: number; width: number; height: number; rot: number },
  groupCenter: Point2D,
  deltaDeg: number
): { x: number; y: number; rotation: number } {
  const rad = (deltaDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const icx = orig.x + orig.width / 2;
  const icy = orig.y + orig.height / 2;
  const relX = icx - groupCenter.x;
  const relY = icy - groupCenter.y;
  const newCx = groupCenter.x + relX * cosA - relY * sinA;
  const newCy = groupCenter.y + relX * sinA + relY * cosA;
  return {
    x: newCx - orig.width / 2,
    y: newCy - orig.height / 2,
    rotation: normalizeDegrees(orig.rot + deltaDeg),
  };
}

export function computeGroupScaleUpdates(params: {
  origins: ReadonlyMap<string, GroupScaleItemOrigin>;
  origBox: Bounds2D;
  corner: ResizeCorner;
  worldDx: number;
  worldDy: number;
  freeStretch: boolean;
  minScale: number;
  maxScale?: number;
}): Map<string, GroupScaleItemUpdate> {
  const {
    origins,
    origBox,
    corner,
    worldDx,
    worldDy,
    freeStretch,
    minScale,
    maxScale = 12,
  } = params;
  const origBoxW = Math.max(1, origBox.maxX - origBox.minX);
  const origBoxH = Math.max(1, origBox.maxY - origBox.minY);
  const anchorX = corner === "nw" || corner === "sw" ? origBox.maxX : origBox.minX;
  const anchorY = corner === "nw" || corner === "ne" ? origBox.maxY : origBox.minY;
  const signX = corner === "nw" || corner === "sw" ? -1 : 1;
  const signY = corner === "nw" || corner === "ne" ? -1 : 1;

  const rawW = origBoxW + signX * worldDx;
  const rawH = origBoxH + signY * worldDy;
  const rawScaleX = Math.max(minScale, Math.min(maxScale, rawW / origBoxW));
  const rawScaleY = Math.max(minScale, Math.min(maxScale, rawH / origBoxH));

  let scaleX = rawScaleX;
  let scaleY = rawScaleY;
  if (!freeStretch) {
    const uniform =
      Math.abs(rawScaleX - 1) >= Math.abs(rawScaleY - 1) ? rawScaleX : rawScaleY;
    scaleX = uniform;
    scaleY = uniform;
  }

  const avgScale = (scaleX + scaleY) / 2;
  const updates = new Map<string, GroupScaleItemUpdate>();

  for (const [id, orig] of origins.entries()) {
    const nx = anchorX + (orig.x - anchorX) * scaleX;
    const ny = anchorY + (orig.y - anchorY) * scaleY;
    const nw = Math.max(16, orig.width * scaleX);
    const nh = Math.max(16, orig.height * scaleY);

    let nextMeta = orig.metaJson;
    if (orig.kind === "text" && orig.origFontSize !== undefined) {
      const scaledFont = Math.max(
        8,
        Math.min(160, Math.round(orig.origFontSize * avgScale))
      );
      nextMeta = patchItemMeta(orig.metaJson, { fontSize: scaledFont });
    } else if (
      (orig.kind === "draw" || orig.kind === "shape") &&
      orig.origStrokeWidth !== undefined
    ) {
      const scaledStroke = Math.max(
        1,
        Math.min(72, Number((orig.origStrokeWidth * avgScale).toFixed(2)))
      );
      nextMeta = patchItemMeta(orig.metaJson, { strokeWidth: scaledStroke });
    }

    updates.set(id, { x: nx, y: ny, width: nw, height: nh, metaJson: nextMeta });
  }

  return updates;
}

export function computeAlignedPositions(
  targets: ReadonlyArray<{ id: string } & Rect2D>,
  mode: AlignMode
): Map<string, Point2D> {
  const after = new Map<string, Point2D>();
  if (targets.length < 2) return after;

  const minX = Math.min(...targets.map((i) => i.x));
  const maxX = Math.max(...targets.map((i) => i.x + i.width));
  const minY = Math.min(...targets.map((i) => i.y));
  const maxY = Math.max(...targets.map((i) => i.y + i.height));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  if (mode === "distributeH" && targets.length >= 3) {
    const sorted = [...targets].sort((a, b) => a.x - b.x);
    const totalItemW = sorted.reduce((acc, it) => acc + it.width, 0);
    const gap = (maxX - minX - totalItemW) / (sorted.length - 1);
    let cursor = minX;
    for (const it of sorted) {
      after.set(it.id, { x: cursor, y: it.y });
      cursor += it.width + gap;
    }
    return after;
  }

  if (mode === "distributeV" && targets.length >= 3) {
    const sorted = [...targets].sort((a, b) => a.y - b.y);
    const totalItemH = sorted.reduce((acc, it) => acc + it.height, 0);
    const gap = (maxY - minY - totalItemH) / (sorted.length - 1);
    let cursor = minY;
    for (const it of sorted) {
      after.set(it.id, { x: it.x, y: cursor });
      cursor += it.height + gap;
    }
    return after;
  }

  for (const it of targets) {
    let nx = it.x;
    let ny = it.y;
    if (mode === "left") nx = minX;
    if (mode === "centerX") nx = midX - it.width / 2;
    if (mode === "right") nx = maxX - it.width;
    if (mode === "top") ny = minY;
    if (mode === "centerY") ny = midY - it.height / 2;
    if (mode === "bottom") ny = maxY - it.height;
    after.set(it.id, { x: nx, y: ny });
  }
  return after;
}
