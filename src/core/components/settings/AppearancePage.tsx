import { useEffect, useState } from "react";
import type { Dictionary, Locale } from "../../i18n";
import type {
  AccentMode,
  CursorMode,
  FontSizeMode,
  ThemeMode,
  TypographyMode,
} from "../../theme";
import type { CityPreference, CurrencyPreference } from "../../regional";
import type { RequestedSubTab } from "../SettingsView";
import { SettingsSubTabs } from "./SettingsPrimitives";
import {
  resolveAppearanceSubTab,
  type AppearanceSubTab,
} from "./appearance/appearanceHelpers";
import { DisplayAndInputSection } from "./appearance/DisplayAndInputSection";
import { LanguageAndRegionSection } from "./appearance/LanguageAndRegionSection";
import { ThemeAndStyleSection } from "./appearance/ThemeAndStyleSection";

interface AppearancePageProps {
  t: Dictionary;
  locale: Locale;
  requestedSubTab?: RequestedSubTab;
  onLocaleChange: (locale: Locale) => void;
  city: CityPreference;
  homeComparisonCity: CityPreference;
  homeCurrencies: CurrencyPreference[];
  currency: CurrencyPreference;
  dateFormat: "system" | "mdy" | "dmy" | "ymd";
  onCityChange: (city: CityPreference) => void;
  onHomeComparisonCityChange: (city: CityPreference) => void;
  onHomeCurrenciesChange: (currencies: CurrencyPreference[]) => void;
  onCurrencyChange: (currency: CurrencyPreference) => void;
  onDateFormatChange: (format: "system" | "mdy" | "dmy" | "ymd") => void;
  bilingual: boolean;
  onBilingualChange: (bilingual: boolean) => void;
  backgroundTexture: boolean;
  onBackgroundTextureChange: (enabled: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  accent: AccentMode;
  onAccentChange: (accent: AccentMode) => void;
  fontSize: FontSizeMode;
  onFontSizeChange: (size: FontSizeMode) => void;
  typography: TypographyMode;
  onTypographyChange: (typography: TypographyMode) => void;
  cursorMode: CursorMode;
  onCursorModeChange: (mode: CursorMode) => void;
}

export function AppearancePage({
  t,
  locale,
  requestedSubTab,
  onLocaleChange,
  city,
  homeComparisonCity,
  homeCurrencies,
  currency,
  dateFormat,
  onCityChange,
  onHomeComparisonCityChange,
  onHomeCurrenciesChange,
  onCurrencyChange,
  onDateFormatChange,
  bilingual,
  onBilingualChange,
  backgroundTexture,
  onBackgroundTextureChange,
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  fontSize,
  onFontSizeChange,
  typography,
  onTypographyChange,
  cursorMode,
  onCursorModeChange,
}: AppearancePageProps) {
  const [subTab, setSubTab] = useState<AppearanceSubTab>("theme");

  useEffect(() => {
    const resolved = resolveAppearanceSubTab(requestedSubTab?.tab);
    if (resolved) setSubTab(resolved);
  }, [requestedSubTab]);

  return (
    <div>
      <SettingsSubTabs<AppearanceSubTab>
        activeTab={subTab}
        onChange={setSubTab}
        tabs={[
          {
            id: "theme",
            label: locale === "ja" ? "テーマと書体" : "Theme & Typography",
          },
          {
            id: "display",
            label: locale === "ja" ? "表示と入力" : "Display & Input",
          },
          {
            id: "region",
            label: locale === "ja" ? "言語と地域" : "Language & Region",
          },
        ]}
      />

      {subTab === "theme" && (
        <ThemeAndStyleSection
          t={t}
          locale={locale}
          theme={theme}
          onThemeChange={onThemeChange}
          accent={accent}
          onAccentChange={onAccentChange}
          typography={typography}
          onTypographyChange={onTypographyChange}
        />
      )}

      {subTab === "display" && (
        <DisplayAndInputSection
          t={t}
          locale={locale}
          fontSize={fontSize}
          onFontSizeChange={onFontSizeChange}
          cursorMode={cursorMode}
          onCursorModeChange={onCursorModeChange}
          backgroundTexture={backgroundTexture}
          onBackgroundTextureChange={onBackgroundTextureChange}
        />
      )}

      {subTab === "region" && (
        <LanguageAndRegionSection
          t={t}
          locale={locale}
          onLocaleChange={onLocaleChange}
          bilingual={bilingual}
          onBilingualChange={onBilingualChange}
          city={city}
          homeComparisonCity={homeComparisonCity}
          homeCurrencies={homeCurrencies}
          currency={currency}
          dateFormat={dateFormat}
          onCityChange={onCityChange}
          onHomeComparisonCityChange={onHomeComparisonCityChange}
          onHomeCurrenciesChange={onHomeCurrenciesChange}
          onCurrencyChange={onCurrencyChange}
          onDateFormatChange={onDateFormatChange}
        />
      )}
    </div>
  );
}
