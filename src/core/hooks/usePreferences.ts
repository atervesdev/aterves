import { useCallback, useEffect, useState } from "react";
import {
  applyThemeAttributes,
  DEFAULT_ACCENT_MODE,
  DEFAULT_THEME_MODE,
  getDefaultAccentForTheme,
  JP_STYLE_ORDER,
  parseThemeMode,
  type AccentMode,
  type CursorMode,
  type FontSizeMode,
  type JpStyleMode,
  type ThemeMode,
} from "../theme";
import type { Locale } from "../i18n";
import { setRegionalFormatting } from "../formatting";
import { DEFAULT_COMPARISON_CITY, DEFAULT_HOME_CURRENCIES, isCityPreference, isCurrencyPreference, normalizeCurrencyWatchlist, REGIONAL_CITIES, type CityPreference, type CurrencyPreference } from "../regional";
import { savePreference } from "../../modules/preferences/api";
import {
  DEFAULT_AI_SETTINGS,
  parseAiSettingsFromPrefs,
  type AiSettingsConfig,
} from "../../modules/ai/types";

export function usePreferences() {
  const [theme, setTheme] = useState<ThemeMode>(DEFAULT_THEME_MODE);
  const [accent, setAccent] = useState<AccentMode>(DEFAULT_ACCENT_MODE);
  const [fontSize, setFontSize] = useState<FontSizeMode>("normal");
  const [jpStyle, setJpStyle] = useState<JpStyleMode>("tokyo-editorial");
  const [cursorMode, setCursorMode] = useState<CursorMode>("aterves");
  const [locale, setLocale] = useState<Locale>("en");
  const [city, setCity] = useState<CityPreference>("jakarta");
  const [homeComparisonCity, setHomeComparisonCity] = useState<CityPreference>(DEFAULT_COMPARISON_CITY);
  const [homeCurrencies, setHomeCurrencies] = useState<CurrencyPreference[]>([...DEFAULT_HOME_CURRENCIES]);
  const [currency, setCurrency] = useState<CurrencyPreference>("IDR");
  const [dateFormat, setDateFormat] = useState<"system" | "mdy" | "dmy" | "ymd">("system");
  const [bilingual, setBilingual] = useState<boolean>(true);
  const [backgroundTexture, setBackgroundTexture] = useState<boolean>(true);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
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
    const parsedTheme = parseThemeMode(prefs.theme);
    if (parsedTheme) {
      setTheme(parsedTheme);
    }
    if (
      prefs.accent === "celadon" ||
      prefs.accent === "ember" ||
      prefs.accent === "amber" ||
      prefs.accent === "mono"
    ) {
      setAccent(prefs.accent);
    } else if (prefs.accent === "brass") {
      setAccent("amber");
    } else if (parsedTheme) {
      setAccent(getDefaultAccentForTheme(parsedTheme));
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
      prefs.cursorMode === "aterves" ||
      prefs.cursorMode === "aterves-large" ||
      prefs.cursorMode === "system"
    ) {
      setCursorMode(prefs.cursorMode);
    }
    if (prefs.locale === "en" || prefs.locale === "ja") {
      setLocale(prefs.locale);
    }
    const loadedCity = prefs.city && isCityPreference(prefs.city) ? prefs.city : "jakarta";
    setCity(loadedCity);
    const savedComparisonCity = prefs.homeComparisonCity && isCityPreference(prefs.homeComparisonCity) ? prefs.homeComparisonCity : DEFAULT_COMPARISON_CITY;
    setHomeComparisonCity(savedComparisonCity === loadedCity ? REGIONAL_CITIES.find((entry) => entry.id !== loadedCity)!.id : savedComparisonCity);
    const loadedCurrency = prefs.currency && isCurrencyPreference(prefs.currency) ? prefs.currency : "IDR";
    if (prefs.currency && isCurrencyPreference(prefs.currency)) setCurrency(prefs.currency);
    let loadedHomeCurrencies: CurrencyPreference[] = [...DEFAULT_HOME_CURRENCIES];
    if (prefs.homeCurrencies) {
      try { loadedHomeCurrencies = normalizeCurrencyWatchlist(JSON.parse(prefs.homeCurrencies)); } catch { /* use regional defaults */ }
    }
    setHomeCurrencies(normalizeCurrencyWatchlist([loadedCurrency, ...loadedHomeCurrencies.filter((code) => code !== loadedCurrency)]));
    if (prefs.dateFormat === "system" || prefs.dateFormat === "mdy" || prefs.dateFormat === "dmy" || prefs.dateFormat === "ymd") setDateFormat(prefs.dateFormat);
    if (prefs.bilingual === "true" || prefs.bilingual === "false") {
      setBilingual(prefs.bilingual === "true");
    }
    if (prefs.backgroundTexture === "true" || prefs.backgroundTexture === "false") {
      setBackgroundTexture(prefs.backgroundTexture === "true");
    }
    if (prefs.inspectorOpen === "true" || prefs.inspectorOpen === "false") {
      setInspectorOpen(prefs.inspectorOpen === "true");
    }
    if (prefs.sidebarCollapsed === "true" || prefs.sidebarCollapsed === "false") setSidebarCollapsed(prefs.sidebarCollapsed === "true");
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
    const nextAccent = getDefaultAccentForTheme(next);
    setTheme(next);
    setAccent(nextAccent);
    void savePreference("theme", next);
    void savePreference("accent", nextAccent);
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

  const setCityPersisted = useCallback((next: CityPreference) => { setCity(next); void savePreference("city", next); }, []);
  const setHomeComparisonCityPersisted = useCallback((next: CityPreference) => { setHomeComparisonCity(next); void savePreference("homeComparisonCity", next); }, []);
  const setHomeCurrenciesPersisted = useCallback((next: CurrencyPreference[]) => { const normalized = normalizeCurrencyWatchlist(next); setHomeCurrencies(normalized); void savePreference("homeCurrencies", JSON.stringify(normalized)); }, []);
  const setCurrencyPersisted = useCallback((next: CurrencyPreference) => {
    setCurrency(next);
    void savePreference("currency", next);
    const ordered = normalizeCurrencyWatchlist([next, ...homeCurrencies.filter((code) => code !== next && code !== currency)]);
    setHomeCurrencies(ordered);
    void savePreference("homeCurrencies", JSON.stringify(ordered));
  }, [currency, homeCurrencies]);
  const setDateFormatPersisted = useCallback((next: "system" | "mdy" | "dmy" | "ymd") => { setDateFormat(next); void savePreference("dateFormat", next); }, []);

  const setBilingualPersisted = useCallback((next: boolean) => {
    setBilingual(next);
    void savePreference("bilingual", String(next));
  }, []);

  const setBackgroundTexturePersisted = useCallback((next: boolean) => {
    setBackgroundTexture(next);
    void savePreference("backgroundTexture", String(next));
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

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      void savePreference("sidebarCollapsed", String(next));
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
      if (patch.includeAtervesContext !== undefined) {
        void savePreference("aiIncludeAtervesContext", String(next.includeAtervesContext));
      }
      if (patch.autoTagIncludeCode !== undefined) {
        void savePreference("aiAutoTagIncludeCode", String(next.autoTagIncludeCode));
      }
      if (patch.defaultParams !== undefined) {
        void savePreference("aiDefaultParams", JSON.stringify(next.defaultParams));
      }
      if (patch.enabledTools !== undefined) void savePreference("aiEnabledTools", JSON.stringify(next.enabledTools));
      if (patch.parameterPresets !== undefined) void savePreference("aiParameterPresets", JSON.stringify(next.parameterPresets));
      if (patch.defaultPresetId !== undefined) void savePreference("aiDefaultPresetId", next.defaultPresetId);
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
    homeComparisonCity,
    setHomeComparisonCityPersisted,
    homeCurrencies,
    setHomeCurrenciesPersisted,
    currency,
    dateFormat,
    bilingual,
    backgroundTexture,
    inspectorOpen,
    sidebarCollapsed,
    toggleSidebarCollapsed,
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
    setBackgroundTexturePersisted,
    openInspector,
    toggleInspector,
  };
}
