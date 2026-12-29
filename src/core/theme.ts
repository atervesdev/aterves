export type ConcreteThemePalette =
  | "vesper-basalt"
  | "vesper-pearl"
  | "obsidian-smoke"
  | "alabaster-paper";

export type ThemeMode = ConcreteThemePalette | "system";

export type AccentMode = "celadon" | "ember" | "amber" | "mono";
export type FontSizeMode = "small" | "normal" | "large";
export type CursorMode = "aterves" | "aterves-large" | "system";
export type TypographyMode =
  | "tokyo-editorial"
  | "shibuya-street"
  | "kyoto-mincho"
  | "cyber-brutal";

export type ThemeTokenName =
  | "--bg-canvas"
  | "--bg-surface"
  | "--bg-elevated"
  | "--bg-glass"
  | "--bg-hover"
  | "--bg-active"
  | "--ink-primary"
  | "--ink-secondary"
  | "--ink-muted"
  | "--ink-faint"
  | "--rule"
  | "--rule-strong"
  | "--accent"
  | "--accent-soft"
  | "--accent-ink"
  | "--cursor-fill"
  | "--cursor-stroke"
  | "--cursor-shadow"
  | "--syn-keyword"
  | "--syn-string"
  | "--syn-func"
  | "--syn-number"
  | "--syn-type"
  | "--syn-comment"
  | "--font-sans"
  | "--font-mono"
  | "--font-display"
  | "--font-jp-display"
  | "--font-jp-serif"
  | "--font-ui-control"
  | "--ui-title-weight"
  | "--ui-title-tracking"
  | "--ui-title-transform"
  | "--ui-btn-tracking"
  | "--ui-btn-transform"
  | "--ui-radius"
  | "--ui-card-radius"
  | "--ui-border-style"
  | "--ui-border-width"
  | "--ui-btn-border-style"
  | "--ui-btn-border-width"
  | "--ui-card-border-style"
  | "--ui-card-border-width"
  | "--ui-modal-border-style"
  | "--ui-modal-border-width"
  | "--ui-modal-shadow"
  | "--ui-btn-shadow"
  | "--ui-btn-shadow-accent"
  | "--ui-card-shadow"
  | "--jp-stamp-border"
  | "--jp-stamp-bg"
  | "--jp-stamp-transform"
  | "--jp-slash-transform";

export type ThemeTokenOverrides = Partial<Record<ThemeTokenName, string>>;

export interface ThemePluginPayload {
  id: string;
  polarity?: "light" | "dark";
  tokens?: ThemeTokenOverrides;
  customCss?: string;
}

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
    labelEn: "Classic Noir",
    labelJa: "定番・黒",
    noteEn: "Quiet bar, deep charcoal & ember",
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
    labelEn: "Classic Blanc",
    labelJa: "定番・白",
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

export const TYPOGRAPHY_ORDER: TypographyMode[] = [
  "tokyo-editorial",
  "shibuya-street",
  "kyoto-mincho",
  "cyber-brutal",
];

export function parseTypographyMode(raw?: string | null): TypographyMode | null {
  switch (raw) {
    case "tokyo-editorial":
    case "shibuya-street":
    case "kyoto-mincho":
    case "cyber-brutal":
      return raw;
    default:
      return null;
  }
}

export function parseThemeMode(raw?: string | null): ThemeMode | null {
  switch (raw) {
    case "vesper-basalt":
    case "vesper-pearl":
    case "obsidian-smoke":
    case "alabaster-paper":
    case "system":
      return raw;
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
  typography: TypographyMode = "tokyo-editorial"
): void {
  const palette = resolveEffectivePalette(mode);
  const effective = resolveEffectiveTheme(mode);
  const root = document.documentElement;
  root.setAttribute("data-palette", palette);
  root.setAttribute("data-theme", effective);
  root.setAttribute("data-accent", accent);
  root.setAttribute("data-font-size", fontSize);
  root.setAttribute("data-typography", typography);
}

const THEME_PLUGIN_STYLE_ID = "aterves-theme-plugin";

export function applyThemePlugin(plugin: ThemePluginPayload | null): void {
  const root = document.documentElement;
  const existing = document.getElementById(THEME_PLUGIN_STYLE_ID);
  if (!plugin) {
    root.removeAttribute("data-theme-plugin");
    existing?.remove();
    return;
  }

  root.setAttribute("data-theme-plugin", plugin.id);
  if (plugin.polarity) {
    root.setAttribute("data-theme", plugin.polarity);
  }

  const lines: string[] = [];
  if (plugin.tokens) {
    const declarations = Object.entries(plugin.tokens)
      .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
      .map(([name, value]) => `  ${name}: ${value};`);
    if (declarations.length > 0) {
      lines.push(`:root[data-theme-plugin="${plugin.id}"] {\n${declarations.join("\n")}\n}`);
    }
  }
  if (plugin.customCss?.trim()) {
    lines.push(plugin.customCss.trim());
  }

  const styleEl = existing ?? document.createElement("style");
  styleEl.id = THEME_PLUGIN_STYLE_ID;
  styleEl.textContent = lines.join("\n\n");
  if (!existing) {
    document.head.appendChild(styleEl);
  }
}
