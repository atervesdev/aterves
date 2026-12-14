export type MoodboardTool =
  | "select"
  | "hand"
  | "text"
  | "note"
  | "pen"
  | "marker"
  | "eraser"
  | "shape";

export type ShapeKind = "rect" | "ellipse" | "arrow" | "line";

export type TextFontFamily = "sans" | "display" | "mono";
export type TextAlign = "left" | "center" | "right";

export interface MoodboardItemMeta {
  // Sticky note styling (reuses NOTE_COLORS ids from modules/notes/colors.ts)
  noteColor?: string;

  // Pure text styling (no note background)
  textColor?: string; // "auto" or hex
  fontSize?: number;
  fontWeight?: "normal" | "bold";
  fontStyle?: "normal" | "italic";
  textAlign?: TextAlign;
  fontFamily?: TextFontFamily;

  // Freehand pen / marker stroke data
  drawTool?: "pen" | "marker";
  strokeColor?: string; // "auto" or hex
  strokeWidth?: number;
  strokeOpacity?: number;
  pad?: number;
  points?: [number, number][]; // normalized [0..1, 0..1] inside padded bbox

  // Vector shape data
  shapeKind?: ShapeKind;
  fillColor?: string; // "transparent" or hex
  /** For line/arrow direction: true if drawn from bottom-left to top-right or right-to-left */
  flipX?: boolean;
  flipY?: boolean;

  // Transform & lock state
  rotation?: number; // degrees
  locked?: boolean;
}

export interface MoodboardColorSwatch {
  id: string;
  label: string;
  value: string; // "auto" or hex
  preview: string; // CSS color for swatch circle
}

export const MOODBOARD_COLOR_SWATCHES: MoodboardColorSwatch[] = [
  { id: "auto", label: "Ink", value: "auto", preview: "var(--ink-primary)" },
  { id: "ember", label: "Ember", value: "#d93829", preview: "#d93829" },
  { id: "ochre", label: "Amber", value: "#e5a93c", preview: "#e5a93c" },
  { id: "matcha", label: "Matcha", value: "#4d9e66", preview: "#4d9e66" },
  { id: "cobalt", label: "Cobalt", value: "#3b82c4", preview: "#3b82c4" },
  { id: "plum", label: "Plum", value: "#8b5cf6", preview: "#8b5cf6" },
  { id: "sakura", label: "Sakura", value: "#e26d8a", preview: "#e26d8a" },
  { id: "paper", label: "White", value: "#f4f4f3", preview: "#f4f4f3" },
  { id: "ink", label: "Charcoal", value: "#18181b", preview: "#18181b" },
];

export const PEN_SIZES = [2, 4, 7, 12];
export const MARKER_SIZES = [12, 18, 26, 36];
export const SHAPE_STROKE_SIZES = [1.5, 2.5, 4, 6];
export const TEXT_FONT_SIZES = [13, 16, 20, 26, 34, 46];

export const GRID_SNAP_STEP = 24;

export function parseItemMeta(metaJson?: string | null): MoodboardItemMeta {
  if (!metaJson || metaJson === "{}") return {};
  try {
    const parsed = JSON.parse(metaJson);
    if (parsed && typeof parsed === "object") {
      return parsed as MoodboardItemMeta;
    }
  } catch {
    // ignore malformed metaJson
  }
  return {};
}

export function serializeItemMeta(meta: MoodboardItemMeta): string {
  return JSON.stringify(meta);
}

export function patchItemMeta(
  metaJson: string | undefined | null,
  patch: Partial<MoodboardItemMeta>
): string {
  const prev = parseItemMeta(metaJson);
  return serializeItemMeta({ ...prev, ...patch });
}

export function resolveStrokeColor(color?: string): string {
  if (!color || color === "auto") return "var(--ink-primary)";
  return color;
}

export function normalizeDegrees(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return mod > 180 ? mod - 360 : mod;
}

export function getRotatedItemBounds(item: {
  x: number;
  y: number;
  width: number;
  height: number;
  metaJson?: string;
}): { minX: number; minY: number; maxX: number; maxY: number } {
  const rot = parseItemMeta(item.metaJson).rotation ?? 0;
  if (!rot) {
    return {
      minX: item.x,
      minY: item.y,
      maxX: item.x + item.width,
      maxY: item.y + item.height,
    };
  }
  const rad = (rot * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  const hw = (item.width * absCos + item.height * absSin) / 2;
  const hh = (item.width * absSin + item.height * absCos) / 2;
  return {
    minX: cx - hw,
    minY: cy - hh,
    maxX: cx + hw,
    maxY: cy + hh,
  };
}

export function resolveFontFamily(family?: TextFontFamily): string {
  switch (family) {
    case "display":
      return "var(--font-display)";
    case "mono":
      return "var(--font-mono)";
    case "sans":
    default:
      return "var(--font-sans)";
  }
}
