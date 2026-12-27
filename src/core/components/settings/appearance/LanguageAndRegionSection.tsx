import type { Dictionary, Locale } from "../../../i18n";
import {
  normalizeCurrencyWatchlist,
  REGIONAL_CITIES,
  REGIONAL_CURRENCIES,
  type CityPreference,
  type CurrencyPreference,
} from "../../../regional";
import { Dropdown } from "../../../ui";
import {
  SettingRow,
  SettingSection,
  SettingSegment,
  SettingSwitch,
} from "../SettingsPrimitives";
import { updateHomeCurrencyWatchlist } from "./appearanceHelpers";

interface LanguageAndRegionSectionProps {
  t: Dictionary;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  bilingual: boolean;
  onBilingualChange: (bilingual: boolean) => void;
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
}

export function LanguageAndRegionSection({
  t,
  locale,
  onLocaleChange,
  bilingual,
  onBilingualChange,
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
}: LanguageAndRegionSectionProps) {
  const orderedHomeCurrencies = normalizeCurrencyWatchlist([
    currency,
    ...homeCurrencies.filter((code) => code !== currency),
  ]);

  const handleHomeCurrencySlotChange = (
    slot: number,
    nextCurrency: CurrencyPreference
  ) => {
    if (slot === 0) {
      onCurrencyChange(nextCurrency);
      return;
    }
    onHomeCurrenciesChange(
      updateHomeCurrencyWatchlist(orderedHomeCurrencies, slot, nextCurrency)
    );
  };

  const handlePrimaryCityChange = (nextCity: CityPreference) => {
    if (nextCity === homeComparisonCity) onHomeComparisonCityChange(city);
    onCityChange(nextCity);
  };

  return (
    <div className="space-y-6">
      <SettingSection title={t.settingsLanguage}>
        <SettingRow
          label={locale === "ja" ? "表示言語" : "Interface language"}
          description={
            locale === "ja"
              ? "メニューや見出しの基本言語を選択します。"
              : "Primary language for navigation, labels, and dialogs."
          }
          control={
            <SettingSegment<Locale>
              value={locale}
              onChange={onLocaleChange}
              options={[
                { value: "en", label: "English" },
                { value: "ja", label: "日本語" },
              ]}
            />
          }
        />

        <SettingRow
          label={t.settingsBilingual}
          description={t.settingsBilingualDesc}
          control={
            <SettingSwitch
              checked={bilingual}
              onChange={onBilingualChange}
              ariaLabel={t.settingsBilingual}
            />
          }
        />
      </SettingSection>

      <SettingSection
        title={locale === "ja" ? "地域・時刻・通貨" : "Regional & Home"}
        description={
          locale === "ja"
            ? "ホーム画面の時計・為替・日付形式とウォレット既定通貨を設定します。"
            : "Controls Home clocks, currency watchlist, wallet default, and date display."
        }
      >
        <SettingRow
          label="Primary city / time zone"
          description="Main local clock and default date convention."
          control={
            <Dropdown<CityPreference>
              variant="field"
              size="sm"
              className="w-[240px]"
              value={city}
              options={REGIONAL_CITIES.map((option) => ({
                value: option.id,
                label: `${option.name} / ${option.timezone}`,
              }))}
              onChange={handlePrimaryCityChange}
            />
          }
        />

        <SettingRow
          label="Secondary city on Home"
          description="Comparison clock displayed beside your primary city."
          control={
            <Dropdown<CityPreference>
              variant="field"
              size="sm"
              className="w-[240px]"
              value={homeComparisonCity}
              options={REGIONAL_CITIES.filter(
                (option) => option.id !== city
              ).map((option) => ({
                value: option.id,
                label: `${option.name} / ${option.timezone}`,
              }))}
              onChange={onHomeComparisonCityChange}
            />
          }
        />

        <SettingRow
          label="Date format"
          description="Applies across lists, notes, and ledger views."
          control={
            <SettingSegment<"system" | "mdy" | "dmy" | "ymd">
              value={dateFormat}
              onChange={onDateFormatChange}
              size="xs"
              options={[
                { value: "system", label: "City default" },
                { value: "mdy", label: "MM/DD/YYYY" },
                { value: "dmy", label: "DD/MM/YYYY" },
                { value: "ymd", label: "YYYY-MM-DD" },
              ]}
            />
          }
        />

        <SettingRow
          label="Primary currency"
          description="Wallet and Expense Ledger default currency."
          control={
            <Dropdown<CurrencyPreference>
              variant="field"
              size="sm"
              className="w-[240px]"
              value={orderedHomeCurrencies[0]}
              options={REGIONAL_CURRENCIES.map((option) => ({
                value: option.code,
                label: `${option.code} / ${option.name}`,
              }))}
              onChange={(value) => handleHomeCurrencySlotChange(0, value)}
            />
          }
        />

        <SettingRow
          label="Home currency watchlist"
          description="Second and third currencies tracked on the Home dashboard."
          control={
            <div className="flex items-center gap-2">
              {([1, 2] as const).map((slot) => (
                <Dropdown<CurrencyPreference>
                  key={slot}
                  variant="field"
                  size="sm"
                  className="w-[152px]"
                  value={orderedHomeCurrencies[slot]}
                  options={REGIONAL_CURRENCIES.map((option) => ({
                    value: option.code,
                    label: `${option.code} / ${option.name}`,
                    disabled: orderedHomeCurrencies.some(
                      (selected, index) =>
                        selected === option.code && index !== slot
                    ),
                  }))}
                  onChange={(value) =>
                    handleHomeCurrencySlotChange(slot, value)
                  }
                />
              ))}
            </div>
          }
        />
      </SettingSection>
    </div>
  );
}
