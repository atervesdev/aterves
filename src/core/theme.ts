export type ThemeMode = "light" | "dark" | "system";
export type AccentMode = "ember" | "brass" | "mono";
export type FontSizeMode = "small" | "normal" | "large";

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
  fontSize: FontSizeMode = "normal"
): void {
  const effective = resolveEffectiveTheme(mode);
  const root = document.documentElement;
  root.setAttribute("data-theme", effective);
  root.setAttribute("data-accent", accent);
  root.setAttribute("data-font-size", fontSize);
}
