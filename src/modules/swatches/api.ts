import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface ColorSwatchEntry {
  hex: string;
  name: string;
}

export interface ColorPalette {
  id: string;
  workspaceId: string;
  name: string;
  sourceFile: string;
  swatches: ColorSwatchEntry[];
  note: string;
  createdAt: number;
  updatedAt: number;
}

export async function listColorPalettes(
  workspaceId?: string,
  scope: "workspace" | "all" = "workspace"
): Promise<ColorPalette[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<ColorPalette[]>("list_color_palettes", {
    workspaceId: workspaceId ?? null,
    scope,
  });
}

export async function createColorPalette(input: {
  workspaceId: string;
  name: string;
  sourceFile?: string;
  swatches: ColorSwatchEntry[];
  note?: string;
}): Promise<ColorPalette> {
  return tauriInvoke<ColorPalette>("create_color_palette", { input });
}

export async function updateColorPalette(input: {
  id: string;
  name?: string;
  swatches?: ColorSwatchEntry[];
  note?: string;
}): Promise<ColorPalette> {
  return tauriInvoke<ColorPalette>("update_color_palette", { input });
}

export async function deleteColorPalette(id: string): Promise<void> {
  return tauriInvoke<void>("delete_color_palette", { id });
}

// Color math utilities: HEX -> RGB -> HSL -> OKLCH & WCAG Contrast
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 0, g: 0, b: 0 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function wcagContrast(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

export function hexToOklch(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bk = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const C = Math.sqrt(a * a + bk * bk);
  let H = (Math.atan2(bk, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${C < 0.0005 ? 0 : Math.round(H)})`;
}

export function formatRgb(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${r}, ${g}, ${b})`;
}
