import { useCallback, useEffect, useState } from "react";
import {
  applyThemeAttributes,
  JP_STYLE_ORDER,
  type AccentMode,
  type CursorMode,
  type FontSizeMode,
  type JpStyleMode,
  type ThemeMode,
} from "../theme";
import type { Locale } from "../i18n";
import { setRegionalFormatting } from "../formatting";
import { savePreference } from "../../modules/preferences/api";
import {
  DEFAULT_AI_SETTINGS,
  parseAiSettingsFromPrefs,
  type AiSettingsConfig,
} from "../../modules/ai/types";

export function usePreferences() {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [accent, setAccent] = useState<AccentMode>("ember");
  const [fontSize, setFontSize] = useState<FontSizeMode>("normal");
  const [jpStyle, setJpStyle] = useState<JpStyleMode>("tokyo-editorial");
  const [cursorMode, setCursorMode] = useState<CursorMode>("atelier");
  const [locale, setLocale] = useState<Locale>("en");
  const [city, setCity] = useState<"jakarta" | "tokyo">("jakarta");
  const [currency, setCurrency] = useState<"IDR" | "USD" | "JPY">("IDR");
  const [dateFormat, setDateFormat] = useState<"system" | "mdy" | "dmy" | "ymd">("system");
  const [bilingual, setBilingual] = useState<boolean>(true);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [ffmpegPath, setFfmpegPath] = useState<string>("");
  const [ffprobePath, setFfprobePath] = useState<string>("");
  const [ytDlpPath, setYtDlpPath] = useState<string>("");
  const [waifu2xPath, setWaifu2xPath] = useState<string>("");
  const [wireguardPath, setWireguardPath] = useState<string>("");
  const [aiSettings, setAiSettings] = useState<AiSettingsConfig>(DEFAULT_AI_SETTINGS);

  useEffect(() => {
    setRegionalFormatting({ locale, city, dateFormat });
  }, [locale, city, dateFormat]);

  const applyLoadedPreferences = useCallback((prefs: Record<string, string>) => {
    if (prefs.theme === "light" || prefs.theme === "dark" || prefs.theme === "system") {
      setTheme(prefs.theme);
    }
    if (prefs.accent === "ember" || prefs.accent === "brass" || prefs.accent === "mono") {
      setAccent(prefs.accent);
    }
    if (prefs.fontSize === "small" || prefs.fontSize === "normal" || prefs.fontSize === "large") {
      setFontSize(prefs.fontSize);
    }
    if (
      prefs.jpStyle === "tokyo-editorial" ||
      prefs.jpStyle === "shibuya-street" ||
      prefs.jpStyle === "kyoto-mincho" ||
      prefs.jpStyle === "cyber-brutal"
    ) {
      setJpStyle(prefs.jpStyle);
    }
    if (
      prefs.cursorMode === "atelier" ||
      prefs.cursorMode === "atelier-large" ||
      prefs.cursorMode === "system"
    ) {
      setCursorMode(prefs.cursorMode);
    }
    if (prefs.locale === "en" || prefs.locale === "ja") {
      setLocale(prefs.locale);
    }
    if (prefs.city === "jakarta" || prefs.city === "tokyo") setCity(prefs.city);
    if (prefs.currency === "IDR" || prefs.currency === "USD" || prefs.currency === "JPY") setCurrency(prefs.currency);
    if (prefs.dateFormat === "system" || prefs.dateFormat === "mdy" || prefs.dateFormat === "dmy" || prefs.dateFormat === "ymd") setDateFormat(prefs.dateFormat);
    if (prefs.bilingual === "true" || prefs.bilingual === "false") {
      setBilingual(prefs.bilingual === "true");
    }
    if (prefs.inspectorOpen === "true" || prefs.inspectorOpen === "false") {
      setInspectorOpen(prefs.inspectorOpen === "true");
    }
    if (prefs.ffmpegPath) setFfmpegPath(prefs.ffmpegPath);
    if (prefs.ffprobePath) setFfprobePath(prefs.ffprobePath);
    if (prefs.ytDlpPath) setYtDlpPath(prefs.ytDlpPath);
    if (prefs.waifu2xPath) setWaifu2xPath(prefs.waifu2xPath);
    if (prefs.wireguardPath) setWireguardPath(prefs.wireguardPath);
    setAiSettings(parseAiSettingsFromPrefs(prefs));
  }, []);

  // Apply theme, accent, font-size & Japanese style attributes to <html>
  useEffect(() => {
    applyThemeAttributes(theme, accent, fontSize, jpStyle);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () =>
      applyThemeAttributes("system", accent, fontSize, jpStyle);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [theme, accent, fontSize, jpStyle]);

  const setThemePersisted = useCallback((next: ThemeMode) => {
    setTheme(next);
    void savePreference("theme", next);
  }, []);

  const setAccentPersisted = useCallback((next: AccentMode) => {
    setAccent(next);
    void savePreference("accent", next);
  }, []);

  const setFontSizePersisted = useCallback((next: FontSizeMode) => {
    setFontSize(next);
    void savePreference("fontSize", next);
  }, []);

  const setJpStylePersisted = useCallback((next: JpStyleMode) => {
    setJpStyle(next);
    void savePreference("jpStyle", next);
  }, []);

  const setCursorModePersisted = useCallback((next: CursorMode) => {
    setCursorMode(next);
    void savePreference("cursorMode", next);
  }, []);

  const cycleJpStyle = useCallback(() => {
    setJpStyle((prev) => {
      const idx = JP_STYLE_ORDER.indexOf(prev);
      const next = JP_STYLE_ORDER[(idx + 1) % JP_STYLE_ORDER.length];
      void savePreference("jpStyle", next);
      return next;
    });
  }, []);

  const setLocalePersisted = useCallback((next: Locale) => {
    setLocale(next);
    void savePreference("locale", next);
  }, []);

  const setCityPersisted = useCallback((next: "jakarta" | "tokyo") => { setCity(next); void savePreference("city", next); }, []);
  const setCurrencyPersisted = useCallback((next: "IDR" | "USD" | "JPY") => { setCurrency(next); void savePreference("currency", next); }, []);
  const setDateFormatPersisted = useCallback((next: "system" | "mdy" | "dmy" | "ymd") => { setDateFormat(next); void savePreference("dateFormat", next); }, []);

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

  const updateAiSettingsPersisted = useCallback((patch: Partial<AiSettingsConfig>) => {
    setAiSettings((prev) => {
      const next: AiSettingsConfig = {
        ...prev,
        ...patch,
        defaultParams: patch.defaultParams
          ? { ...prev.defaultParams, ...patch.defaultParams }
          : prev.defaultParams,
      };
      if (patch.providerMode !== undefined) {
        void savePreference("aiProviderMode", next.providerMode);
      }
      if (patch.baseUrl !== undefined) {
        void savePreference("aiBaseUrl", next.baseUrl);
      }
      if (patch.apiKey !== undefined) {
        void savePreference("aiApiKey", next.apiKey);
      }
      if (patch.defaultModel !== undefined) {
        void savePreference("aiDefaultModel", next.defaultModel);
      }
      if (patch.defaultSystemPrompt !== undefined) {
        void savePreference("aiSystemPrompt", next.defaultSystemPrompt);
      }
      if (patch.customInstruction !== undefined) {
        void savePreference("aiCustomInstruction", next.customInstruction);
      }
      if (patch.userNickname !== undefined) {
        void savePreference("aiUserNickname", next.userNickname);
      }
      if (patch.userOccupation !== undefined) {
        void savePreference("aiUserOccupation", next.userOccupation);
      }
      if (patch.userAbout !== undefined) {
        void savePreference("aiUserAbout", next.userAbout);
      }
      if (patch.includeAtelierContext !== undefined) {
        void savePreference("aiIncludeAtelierContext", String(next.includeAtelierContext));
      }
      if (patch.autoTagIncludeCode !== undefined) {
        void savePreference("aiAutoTagIncludeCode", String(next.autoTagIncludeCode));
      }
      if (patch.defaultParams !== undefined) {
        void savePreference("aiDefaultParams", JSON.stringify(next.defaultParams));
      }
      return next;
    });
  }, []);

  return {
    theme,
    accent,
    fontSize,
    jpStyle,
    cursorMode,
    locale,
    city,
    currency,
    dateFormat,
    bilingual,
    inspectorOpen,
    ffmpegPath,
    ffprobePath,
    ytDlpPath,
    waifu2xPath,
    wireguardPath,
    aiSettings,
    setFfmpegPath,
    setFfprobePath,
    setYtDlpPath,
    setWaifu2xPath,
    setWireguardPath,
    updateAiSettingsPersisted,
    applyLoadedPreferences,
    setThemePersisted,
    setAccentPersisted,
    setFontSizePersisted,
    setJpStylePersisted,
    setCursorModePersisted,
    cycleJpStyle,
    setLocalePersisted,
    setCityPersisted,
    setCurrencyPersisted,
    setDateFormatPersisted,
    setBilingualPersisted,
    openInspector,
    toggleInspector,
  };
}
