export interface PaletteSwatch {
  hex: string;
  r: number;
  g: number;
  b: number;
  sharePct: number;
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

function colorDist(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number }
): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Extracts up to `maxSwatches` distinct dominant colors from a loaded HTMLImageElement.
 */
export function extractPaletteFromImage(
  img: HTMLImageElement,
  maxSwatches = 8
): PaletteSwatch[] {
  const sampleW = Math.min(img.naturalWidth || 1, 128);
  const sampleH = Math.min(img.naturalHeight || 1, 128);
  const canvas = document.createElement("canvas");
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];

  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const data = ctx.getImageData(0, 0, sampleW, sampleH).data;

  // Quantize into 5-bit buckets (step 16)
  const buckets = new Map<
    string,
    { rSum: number; gSum: number; bSum: number; count: number }
  >();
  let totalPixels = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 64) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = `${r >> 4}_${g >> 4}_${b >> 4}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count += 1;
    } else {
      buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1 });
    }
    totalPixels += 1;
  }

  if (totalPixels === 0) return [];

  const sorted = Array.from(buckets.values())
    .map((b) => ({
      r: b.rSum / b.count,
      g: b.gSum / b.count,
      b: b.bSum / b.count,
      count: b.count,
    }))
    .sort((a, b) => b.count - a.count);

  const picked: typeof sorted = [];
  for (const cand of sorted) {
    if (picked.length >= maxSwatches) break;
    if (picked.every((p) => colorDist(p, cand) >= 34)) {
      picked.push(cand);
    }
  }

  return picked.map((c) => ({
    hex: `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`,
    r: Math.round(c.r),
    g: Math.round(c.g),
    b: Math.round(c.b),
    sharePct: Math.max(1, Math.round((c.count / totalPixels) * 100)),
  }));
}

/**
 * Copies the current image (including optional mirror/rotate transforms) to the system clipboard as PNG.
 */
export async function copyImageToClipboard(
  img: HTMLImageElement,
  flipH: boolean,
  flipV: boolean,
  rotateDeg: number
): Promise<void> {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (!natW || !natH) throw new Error("Image not loaded");

  const rot = ((rotateDeg % 360) + 360) % 360;
  const swapDims = rot === 90 || rot === 270;
  const canvas = document.createElement("canvas");
  canvas.width = swapDims ? natH : natW;
  canvas.height = swapDims ? natW : natH;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  ctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Failed to encode PNG blob"));
    }, "image/png");
  });

  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}
