export type ConcreteThemePalette =
  | "vesper-basalt"
  | "vesper-pearl"
  | "obsidian-smoke"
  | "alabaster-paper";

export type ThemeMode = ConcreteThemePalette | "system";

export type AccentMode = "celadon" | "ember" | "brass" | "mono";
export type FontSizeMode = "small" | "normal" | "large";
export type CursorMode = "aterves" | "aterves-large" | "system";
export type JpStyleMode =
  | "tokyo-editorial"
  | "shibuya-street"
  | "kyoto-mincho"
  | "cyber-brutal";

export const DEFAULT_THEME_MODE: ThemeMode = "vesper-basalt";
export const DEFAULT_ACCENT_MODE: AccentMode = "celadon";

export interface ThemeMeta {
  id: ThemeMode;
  group: "brand" | "classic" | "auto";
  polarity: "dark" | "light" | "system";
  defaultAccent: AccentMode;
  labelEn: string;
  labelJa: string;
  noteEn: string;
  noteJa: string;
  canvas: string;
  surface: string;
  ink: string;
  accent: string;
}

export const THEME_CATALOG: ThemeMeta[] = [
  {
    id: "vesper-basalt",
    group: "brand",
    polarity: "dark",
    defaultAccent: "celadon",
    labelEn: "Vesper Basalt",
    labelJa: "宵・玄武",
    noteEn: "Basalt gray-brown, pearly ivory & pale green",
    noteJa: "玄武岩・真珠アイボリー・薄緑",
    canvas: "#161412",
    surface: "#1e1b18",
    ink: "#f4efe6",
    accent: "#a8c5ad",
  },
  {
    id: "vesper-pearl",
    group: "brand",
    polarity: "light",
    defaultAccent: "celadon",
    labelEn: "Vesper Pearl",
    labelJa: "宵・真珠",
    noteEn: "Pearly ivory, dark basalt & pale sage",
    noteJa: "真珠アイボリー・濃玄武岩・薄緑",
    canvas: "#f5f1ea",
    surface: "#ece6dc",
    ink: "#26211c",
    accent: "#8fb596",
  },
  {
    id: "obsidian-smoke",
    group: "classic",
    polarity: "dark",
    defaultAccent: "ember",
    labelEn: "Obsidian Smoke",
    labelJa: "黒曜・煙",
    noteEn: "Quiet bar, deep obsidian & ember",
    noteJa: "静夜・黒曜と熾火",
    canvas: "#0b0b0c",
    surface: "#101012",
    ink: "#f2f2f3",
    accent: "#ef4b3c",
  },
  {
    id: "alabaster-paper",
    group: "classic",
    polarity: "light",
    defaultAccent: "ember",
    labelEn: "Alabaster Paper",
    labelJa: "白磁・紙",
    noteEn: "Zine paper, cool ash & ember",
    noteJa: "紙面・白磁と熾火",
    canvas: "#fafafa",
    surface: "#f4f4f3",
    ink: "#111112",
    accent: "#d93829",
  },
  {
    id: "system",
    group: "auto",
    polarity: "system",
    defaultAccent: "celadon",
    labelEn: "System Sync",
    labelJa: "自動・宵",
    noteEn: "Follow OS with Vesper brand pair",
    noteJa: "OS設定に連動（宵ブランド）",
    canvas: "linear-gradient(135deg, #f5f1ea 50%, #161412 50%)",
    surface: "#877e72",
    ink: "#a8c5ad",
    accent: "#a8c5ad",
  },
];

export function getDefaultAccentForTheme(mode: ThemeMode): AccentMode {
  return (
    THEME_CATALOG.find((entry) => entry.id === mode)?.defaultAccent ??
    DEFAULT_ACCENT_MODE
  );
}

export const JP_STYLE_ORDER: JpStyleMode[] = [
  "tokyo-editorial",
  "shibuya-street",
  "kyoto-mincho",
  "cyber-brutal",
];

export function parseThemeMode(raw?: string | null): ThemeMode | null {
  switch (raw) {
    case "vesper-basalt":
    case "vesper-pearl":
    case "obsidian-smoke":
    case "alabaster-paper":
    case "system":
      return raw;
    case "dark":
      return "obsidian-smoke";
    case "light":
      return "alabaster-paper";
    default:
      return null;
  }
}

export function resolveEffectivePalette(mode: ThemeMode): ConcreteThemePalette {
  if (mode === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "vesper-basalt"
      : "vesper-pearl";
  }
  return mode;
}

export function resolveEffectiveTheme(mode: ThemeMode): "light" | "dark" {
  const palette = resolveEffectivePalette(mode);
  return palette === "vesper-pearl" || palette === "alabaster-paper"
    ? "light"
    : "dark";
}

export function applyThemeAttributes(
  mode: ThemeMode,
  accent: AccentMode,
  fontSize: FontSizeMode = "normal",
  jpStyle: JpStyleMode = "tokyo-editorial"
): void {
  const palette = resolveEffectivePalette(mode);
  const effective = resolveEffectiveTheme(mode);
  const root = document.documentElement;
  root.setAttribute("data-palette", palette);
  root.setAttribute("data-theme", effective);
  root.setAttribute("data-accent", accent);
  root.setAttribute("data-font-size", fontSize);
  root.setAttribute("data-jp-style", jpStyle);
}
