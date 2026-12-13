import { useCallback, useEffect, useState } from "react";
import { applyThemeAttributes, type AccentMode, type ThemeMode } from "../theme";
import type { Locale } from "../i18n";
import { savePreference } from "../../modules/preferences/api";

export function usePreferences() {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [accent, setAccent] = useState<AccentMode>("ember");
  const [locale, setLocale] = useState<Locale>("en");
  const [bilingual, setBilingual] = useState<boolean>(true);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [ffmpegPath, setFfmpegPath] = useState<string>("");
  const [ffprobePath, setFfprobePath] = useState<string>("");
  const [ytDlpPath, setYtDlpPath] = useState<string>("");

  const applyLoadedPreferences = useCallback((prefs: Record<string, string>) => {
    if (prefs.theme === "light" || prefs.theme === "dark" || prefs.theme === "system") {
      setTheme(prefs.theme);
    }
    if (prefs.accent === "ember" || prefs.accent === "brass" || prefs.accent === "mono") {
      setAccent(prefs.accent);
    }
    if (prefs.locale === "en" || prefs.locale === "ja") {
      setLocale(prefs.locale);
    }
    if (prefs.bilingual === "true" || prefs.bilingual === "false") {
      setBilingual(prefs.bilingual === "true");
    }
    if (prefs.inspectorOpen === "true" || prefs.inspectorOpen === "false") {
      setInspectorOpen(prefs.inspectorOpen === "true");
    }
    if (prefs.ffmpegPath) setFfmpegPath(prefs.ffmpegPath);
    if (prefs.ffprobePath) setFfprobePath(prefs.ffprobePath);
    if (prefs.ytDlpPath) setYtDlpPath(prefs.ytDlpPath);
  }, []);

  // Apply theme & accent attributes to <html>
  useEffect(() => {
    applyThemeAttributes(theme, accent);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyThemeAttributes("system", accent);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [theme, accent]);

  const setThemePersisted = useCallback((next: ThemeMode) => {
    setTheme(next);
    void savePreference("theme", next);
  }, []);

  const setAccentPersisted = useCallback((next: AccentMode) => {
    setAccent(next);
    void savePreference("accent", next);
  }, []);

  const setLocalePersisted = useCallback((next: Locale) => {
    setLocale(next);
    void savePreference("locale", next);
  }, []);

  const setBilingualPersisted = useCallback((next: boolean) => {
    setBilingual(next);
    void savePreference("bilingual", String(next));
  }, []);

  const openInspector = useCallback(() => {
    setInspectorOpen(true);
    void savePreference("inspectorOpen", "true");
  }, []);

  const toggleInspector = useCallback(() => {
    setInspectorOpen((prev) => {
      const next = !prev;
      void savePreference("inspectorOpen", String(next));
      return next;
    });
  }, []);

  return {
    theme,
    accent,
    locale,
    bilingual,
    inspectorOpen,
    ffmpegPath,
    ffprobePath,
    ytDlpPath,
    setFfmpegPath,
    setFfprobePath,
    setYtDlpPath,
    applyLoadedPreferences,
    setThemePersisted,
    setAccentPersisted,
    setLocalePersisted,
    setBilingualPersisted,
    openInspector,
    toggleInspector,
  };
}
