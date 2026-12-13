import type { CropRect } from "./api";

/**
 * Detects uniform borders (transparent or matching top-left corner color within `tolerance`)
 * and returns the trimmed CropRect in natural image pixel coordinates.
 */
export function detectAutoTrim(
  img: HTMLImageElement,
  tolerance = 22
): CropRect | null {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (!natW || !natH) return null;

  // Downscale slightly if huge (> 2048px) for instant responsiveness, then map back
  const scale = Math.min(1, 1600 / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  // Reference background from top-left pixel
  const bgR = data[0];
  const bgG = data[1];
  const bgB = data[2];
  const bgA = data[3];
  const transparentBg = bgA < 16;

  const isBgPixel = (x: number, y: number): boolean => {
    const idx = (y * w + x) * 4;
    const a = data[idx + 3];
    if (transparentBg) return a < 16;
    if (a < 16) return true;
    return (
      Math.abs(data[idx] - bgR) <= tolerance &&
      Math.abs(data[idx + 1] - bgG) <= tolerance &&
      Math.abs(data[idx + 2] - bgB) <= tolerance
    );
  };

  let top = 0;
  let bottom = h - 1;
  let left = 0;
  let right = w - 1;

  topLoop: while (top < bottom) {
    for (let x = 0; x < w; x++) {
      if (!isBgPixel(x, top)) break topLoop;
    }
    top++;
  }

  bottomLoop: while (bottom > top) {
    for (let x = 0; x < w; x++) {
      if (!isBgPixel(x, bottom)) break bottomLoop;
    }
    bottom--;
  }

  leftLoop: while (left < right) {
    for (let y = top; y <= bottom; y++) {
      if (!isBgPixel(left, y)) break leftLoop;
    }
    left++;
  }

  rightLoop: while (right > left) {
    for (let y = top; y <= bottom; y++) {
      if (!isBgPixel(right, y)) break rightLoop;
    }
    right--;
  }

  const rx = Math.round(left / scale);
  const ry = Math.round(top / scale);
  const rw = Math.min(natW - rx, Math.max(1, Math.round((right - left + 1) / scale)));
  const rh = Math.min(natH - ry, Math.max(1, Math.round((bottom - top + 1) / scale)));

  return { x: rx, y: ry, w: rw, h: rh };
}
