export type ThemeMode = "light" | "dark" | "system";
export type AccentMode = "ember" | "brass" | "mono";
export type FontSizeMode = "small" | "normal" | "large";
export type CursorMode = "atelier" | "atelier-large" | "system";
export type JpStyleMode =
  | "tokyo-editorial"
  | "shibuya-street"
  | "kyoto-mincho"
  | "cyber-brutal";

export const JP_STYLE_ORDER: JpStyleMode[] = [
  "tokyo-editorial",
  "shibuya-street",
  "kyoto-mincho",
  "cyber-brutal",
];

export function resolveEffectiveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return mode;
}

export function applyThemeAttributes(
  mode: ThemeMode,
  accent: AccentMode,
  fontSize: FontSizeMode = "normal",
  jpStyle: JpStyleMode = "tokyo-editorial"
): void {
  const effective = resolveEffectiveTheme(mode);
  const root = document.documentElement;
  root.setAttribute("data-theme", effective);
  root.setAttribute("data-accent", accent);
  root.setAttribute("data-font-size", fontSize);
  root.setAttribute("data-jp-style", jpStyle);
}
