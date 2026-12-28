import type { CropRect } from "./api";

export type ToolTab = "export" | "crop" | "split" | "color" | "exif";
export type ImageFormat = "webp" | "jpg" | "png" | "avif";
export type CropDragMode =
  | "move"
  | "n"
  | "s"
  | "e"
  | "w"
  | "nw"
  | "ne"
  | "sw"
  | "se"
  | "draw";

export interface TrimEdges {
  t: number;
  r: number;
  b: number;
  l: number;
}

export function stemOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(0, dot) : filename;
}

export function cropToTrimEdges(
  crop: CropRect,
  natW: number,
  natH: number
): TrimEdges {
  return {
    t: crop.y,
    l: crop.x,
    b: Math.max(0, natH - (crop.y + crop.h)),
    r: Math.max(0, natW - (crop.x + crop.w)),
  };
}

export function trimEdgesToCrop(
  trim: TrimEdges,
  natW: number,
  natH: number
): CropRect | null {
  if (!natW || !natH) return null;
  const x = Math.max(0, Math.min(natW - 1, trim.l));
  const y = Math.max(0, Math.min(natH - 1, trim.t));
  const w = Math.max(1, natW - x - Math.max(0, trim.r));
  const h = Math.max(1, natH - y - Math.max(0, trim.b));
  if (x === 0 && y === 0 && w === natW && h === natH) return null;
  return { x, y, w, h };
}

export function computeAspectPresetCrop(
  ratio: number,
  natW: number,
  natH: number
): CropRect {
  const currentRatio = natW / natH;
  let w = natW;
  let h = natH;
  if (currentRatio > ratio) {
    w = Math.round(natH * ratio);
  } else {
    h = Math.round(natW / ratio);
  }
  return {
    x: Math.round((natW - w) / 2),
    y: Math.round((natH - h) / 2),
    w,
    h,
  };
}

export function computeCropPercent(
  crop: CropRect | null,
  natW: number,
  natH: number
): { left: number; top: number; width: number; height: number } | null {
  if (!crop || natW <= 0 || natH <= 0) return null;
  return {
    left: (crop.x / natW) * 100,
    top: (crop.y / natH) * 100,
    width: (crop.w / natW) * 100,
    height: (crop.h / natH) * 100,
  };
}

export function applyCropHandleDrag(params: {
  mode: CropDragMode;
  startCrop: CropRect;
  dx: number;
  dy: number;
  natW: number;
  natH: number;
  aspectLock: number | null;
  minPx?: number;
}): CropRect {
  const {
    mode,
    startCrop: sc,
    dx,
    dy,
    natW,
    natH,
    aspectLock,
    minPx = 16,
  } = params;

  if (mode === "move") {
    return {
      x: Math.max(0, Math.min(natW - sc.w, sc.x + dx)),
      y: Math.max(0, Math.min(natH - sc.h, sc.y + dy)),
      w: sc.w,
      h: sc.h,
    };
  }

  let left = sc.x;
  let top = sc.y;
  let right = sc.x + sc.w;
  let bottom = sc.y + sc.h;

  if (mode.includes("w")) left = Math.max(0, Math.min(right - minPx, sc.x + dx));
  if (mode.includes("e")) right = Math.min(natW, Math.max(left + minPx, sc.x + sc.w + dx));
  if (mode.includes("n")) top = Math.max(0, Math.min(bottom - minPx, sc.y + dy));
  if (mode.includes("s")) bottom = Math.min(natH, Math.max(top + minPx, sc.y + sc.h + dy));

  let w = right - left;
  let h = bottom - top;

  if (aspectLock) {
    if (mode === "n" || mode === "s") {
      w = Math.max(minPx, Math.round(h * aspectLock));
      const cx = sc.x + sc.w / 2;
      left = Math.max(0, Math.min(natW - w, Math.round(cx - w / 2)));
      w = Math.min(w, natW - left);
      h = Math.max(minPx, Math.round(w / aspectLock));
      if (mode === "n") top = Math.max(0, bottom - h);
      else bottom = Math.min(natH, top + h);
    } else {
      h = Math.max(minPx, Math.round(w / aspectLock));
      if (mode.includes("n")) {
        top = Math.max(0, bottom - h);
        h = bottom - top;
        w = Math.max(minPx, Math.round(h * aspectLock));
        if (mode.includes("w")) left = Math.max(0, right - w);
      } else {
        bottom = Math.min(natH, top + h);
        h = bottom - top;
        w = Math.max(minPx, Math.round(h * aspectLock));
        if (mode.includes("w")) left = Math.max(0, right - w);
      }
    }
  }

  return {
    x: Math.round(left),
    y: Math.round(top),
    w: Math.max(minPx, Math.round(w)),
    h: Math.max(minPx, Math.round(h)),
  };
}

export function computeCropDrawRect(params: {
  origin: { x: number; y: number };
  current: { x: number; y: number };
  natW: number;
  natH: number;
  aspectLock: number | null;
  minPx?: number;
}): CropRect {
  const { origin, current, natW, natH, aspectLock, minPx = 16 } = params;
  let x = Math.min(origin.x, current.x);
  let y = Math.min(origin.y, current.y);
  let w = Math.max(minPx, Math.abs(current.x - origin.x));
  let h = Math.max(minPx, Math.abs(current.y - origin.y));
  if (aspectLock) {
    h = Math.max(minPx, Math.round(w / aspectLock));
    if (y + h > natH) {
      h = natH - y;
      w = Math.max(minPx, Math.round(h * aspectLock));
    }
    if (current.x < origin.x) x = Math.max(0, origin.x - w);
    if (current.y < origin.y) y = Math.max(0, origin.y - h);
  }
  return {
    x: Math.min(x, natW - minPx),
    y: Math.min(y, natH - minPx),
    w: Math.min(w, natW - x),
    h: Math.min(h, natH - y),
  };
}
