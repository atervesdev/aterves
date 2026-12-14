import type { MoodboardItem } from "../../core/types";
import type { MoodboardItemMeta } from "./types";

export interface WorldPoint {
  x: number;
  y: number;
}

/**
 * Distance-filters consecutive points so strokes stay light yet responsive.
 */
export function filterPointsByDistance(
  points: WorldPoint[],
  minDist: number
): WorldPoint[] {
  if (points.length <= 2) return points;
  const out: WorldPoint[] = [points[0]];
  let last = points[0];
  const minDistSq = minDist * minDist;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const dx = p.x - last.x;
    const dy = p.y - last.y;
    if (dx * dx + dy * dy >= minDistSq) {
      out.push(p);
      last = p;
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Converts a sequence of 2D coordinates into a smooth quadratic-bezier SVG path.
 */
export function buildSmoothSvgPath(points: [number, number][]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${x.toFixed(2)} ${y.toFixed(2)} L ${(x + 0.1).toFixed(2)} ${(y + 0.1).toFixed(2)}`;
  }
  if (points.length === 2) {
    const [x0, y0] = points[0];
    const [x1, y1] = points[1];
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} L ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }

  let d = `M ${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    const mx = (cx + nx) / 2;
    const my = (cy + ny) / 2;
    d += ` Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last[0].toFixed(2)} ${last[1].toFixed(2)}`;
  return d;
}

export interface StrokeGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  pad: number;
  normalizedPoints: [number, number][];
}

/**
 * Computes tight padded bounding box + normalized [0..1] stroke coordinates.
 */
export function computeStrokeGeometry(
  rawPoints: WorldPoint[],
  strokeWidth: number
): StrokeGeometry {
  const simplified = filterPointsByDistance(
    rawPoints,
    Math.max(1.2, strokeWidth * 0.25)
  );
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of simplified) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const pad = Math.max(8, Math.ceil(strokeWidth * 0.75 + 4));
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const width = Math.max(pad * 2, spanX + pad * 2);
  const height = Math.max(pad * 2, spanY + pad * 2);

  const normalizedPoints: [number, number][] = simplified.map((p) => [
    spanX > 0.001 ? Number(((p.x - minX) / spanX).toFixed(4)) : 0.5,
    spanY > 0.001 ? Number(((p.y - minY) / spanY).toFixed(4)) : 0.5,
  ]);

  return {
    x: minX - pad,
    y: minY - pad,
    width,
    height,
    pad,
    normalizedPoints,
  };
}

/**
 * Converts stored normalized [0..1] coordinates back to local SVG coordinates.
 */
export function denormalizeStrokePoints(
  points: [number, number][],
  width: number,
  height: number,
  pad: number
): [number, number][] {
  const safePadX = Math.min(pad, width / 2);
  const safePadY = Math.min(pad, height / 2);
  const innerW = Math.max(0, width - safePadX * 2);
  const innerH = Math.max(0, height - safePadY * 2);
  return points.map(([nx, ny]) => [
    safePadX + nx * innerW,
    safePadY + ny * innerH,
  ]);
}

function distToSegmentSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ex = px - x1;
    const ey = py - y1;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

/**
 * Accurate hit-test for Eraser tool against a drawn stroke in world coordinates.
 */
export function pointHitsDrawItem(
  worldX: number,
  worldY: number,
  item: MoodboardItem,
  meta: MoodboardItemMeta,
  eraserRadius = 10
): boolean {
  const strokeWidth = meta.strokeWidth ?? 4;
  const hitRadius = eraserRadius + strokeWidth * 0.6;
  if (
    worldX < item.x - hitRadius ||
    worldX > item.x + item.width + hitRadius ||
    worldY < item.y - hitRadius ||
    worldY > item.y + item.height + hitRadius
  ) {
    return false;
  }

  const normPts = meta.points;
  if (!normPts || normPts.length === 0) return false;

  const pad = meta.pad ?? Math.max(8, Math.ceil(strokeWidth * 0.75 + 4));
  const localPts = denormalizeStrokePoints(normPts, item.width, item.height, pad);
  const lx = worldX - item.x;
  const ly = worldY - item.y;
  const hitRadiusSq = hitRadius * hitRadius;

  if (localPts.length === 1) {
    const dx = lx - localPts[0][0];
    const dy = ly - localPts[0][1];
    return dx * dx + dy * dy <= hitRadiusSq;
  }

  for (let i = 0; i < localPts.length - 1; i++) {
    const [x1, y1] = localPts[i];
    const [x2, y2] = localPts[i + 1];
    if (distToSegmentSq(lx, ly, x1, y1, x2, y2) <= hitRadiusSq) {
      return true;
    }
  }
  return false;
}
