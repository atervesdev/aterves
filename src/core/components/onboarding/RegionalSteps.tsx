import type { Locale } from "../../i18n";
import {
  REGIONAL_CITIES,
  REGIONAL_CURRENCIES,
  type CityPreference,
  type CurrencyPreference,
} from "../../regional";
import { Dropdown } from "../../ui";
import { OnboardingChoice } from "./OnboardingPrimitives";

interface LanguageStepProps {
  locale: Locale;
  bilingual: boolean;
  onLocaleChange: (locale: Locale) => void;
  onBilingualChange: (bilingual: boolean) => void;
}

export function LanguageStep({
  locale,
  bilingual,
  onLocaleChange,
  onBilingualChange,
}: LanguageStepProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5">
        <OnboardingChoice
          label="English"
          detail="EN · Primary English interface"
          selected={locale === "en"}
          onClick={() => onLocaleChange("en")}
        />
        <OnboardingChoice
          label="日本語"
          detail="JA · 日本語メインUI"
          selected={locale === "ja"}
          onClick={() => onLocaleChange("ja")}
        />
      </div>

      <button
        type="button"
        onClick={() => onBilingualChange(!bilingual)}
        className="w-full p-3.5 border rounded-[2px] flex items-center justify-between gap-4 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
        style={{
          borderColor: bilingual ? "var(--accent)" : "var(--rule-strong)",
          backgroundColor: bilingual
            ? "var(--accent-soft)"
            : "var(--bg-surface)",
        }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="text-[13.5px] font-light"
              style={{ color: "var(--ink-primary)" }}
            >
              {locale === "ja" ? "日英併記モード" : "Bilingual labels"}
            </span>
            <span
              className="font-mono-tech text-[9px] uppercase tracking-[0.1em] px-1.5 py-[1px] rounded-[2px]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                color: bilingual ? "var(--accent)" : "var(--ink-faint)",
              }}
            >
              {bilingual ? "EN/JP ON" : "SINGLE"}
            </span>
          </div>
          <div
            className="mt-1 text-[11px] font-light"
            style={{ color: "var(--ink-muted)" }}
          >
            {locale === "ja"
              ? "見出しやナビゲーションに英語と日本語を併記します。"
              : "Show subtle Japanese subtitles alongside English labels (and vice versa)."}
          </div>
        </div>
        <span
          className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
          style={{
            backgroundColor: bilingual ? "var(--accent)" : "var(--rule-strong)",
            justifyContent: bilingual ? "flex-end" : "flex-start",
          }}
        >
          <span
            className="w-4 h-4 rounded-full"
            style={{ backgroundColor: "var(--bg-canvas)" }}
          />
        </span>
      </button>

      <div
        className="p-3.5 border rounded-[2px] space-y-2.5"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div
          className="font-mono-tech text-[9px] tracking-[0.16em]"
          style={{ color: "var(--ink-faint)" }}
        >
          {locale === "ja" ? "プレビュー" : "LIVE EXAMPLE"}
        </div>
        <div className="flex items-baseline gap-2.5">
          <span
            className="aterves-display text-[15px] tracking-[0.1em]"
            style={{ color: "var(--ink-primary)" }}
          >
            {locale === "ja" ? "設定" : "SETTINGS"}
          </span>
          {bilingual && (
            <span
              className="font-jp-display text-[11px] font-extralight tracking-[0.12em]"
              style={{ color: "var(--ink-muted)" }}
            >
              {locale === "ja" ? "SETTINGS" : "設定"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {(
            [
              { en: "Workspaces", ja: "ワークスペース" },
              { en: "Library", ja: "書庫" },
              { en: "Focus Timer", ja: "集中タイマー" },
            ] as const
          ).map((item) => (
            <span
              key={item.en}
              className="px-2.5 py-1 rounded-[2px] border text-[11px] flex items-center gap-1.5"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-canvas)",
                color: "var(--ink-secondary)",
              }}
            >
              <span>{locale === "ja" ? item.ja : item.en}</span>
              {bilingual && (
                <span
                  className="text-[10px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {locale === "ja" ? item.en : item.ja}
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

interface CityStepProps {
  locale: Locale;
  city: CityPreference;
  comparisonCity: CityPreference;
  onSelectPrimaryCity: (city: CityPreference) => void;
  onComparisonCityChange: (city: CityPreference) => void;
}

export function CityStep({
  locale,
  city,
  comparisonCity,
  onSelectPrimaryCity,
  onComparisonCityChange,
}: CityStepProps) {
  return (
    <div className="grid grid-cols-1 gap-3.5">
      {(
        [
          {
            key: "main",
            label: locale === "ja" ? "メイン都市" : "MAIN CITY",
            value: city,
            options: REGIONAL_CITIES,
            onChange: onSelectPrimaryCity,
          },
          {
            key: "secondary",
            label: locale === "ja" ? "比較都市" : "SECONDARY CITY",
            value: comparisonCity,
            options: REGIONAL_CITIES.filter((option) => option.id !== city),
            onChange: onComparisonCityChange,
          },
        ] as const
      ).map((slot) => {
        const current = REGIONAL_CITIES.find((c) => c.id === slot.value);
        return (
          <div
            key={slot.key}
            className="p-3.5 border rounded-[2px] space-y-2"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[10px] font-mono-tech tracking-[0.14em]"
                style={{ color: "var(--ink-faint)" }}
              >
                {slot.label}
              </span>
              {current && (
                <span
                  className="text-[10.5px] font-mono-tech flex items-center gap-1.5"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <span
                    className="font-jp-display text-[10px] px-1 border rounded-[1px]"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {current.mark}
                  </span>
                  <span>{current.zone}</span>
                </span>
              )}
            </div>
            <Dropdown<CityPreference>
              variant="field"
              size="md"
              className="w-full"
              value={slot.value}
              options={slot.options.map((option) => ({
                value: option.id,
                label: `${option.name} — ${option.country} (${option.zone})`,
              }))}
              onChange={slot.onChange}
            />
          </div>
        );
      })}
    </div>
  );
}

interface CurrencyStepProps {
  locale: Locale;
  orderedHomeCurrencies: CurrencyPreference[];
  onSelectHomeCurrency: (slot: number, currency: CurrencyPreference) => void;
}

export function CurrencyStep({
  locale,
  orderedHomeCurrencies,
  onSelectHomeCurrency,
}: CurrencyStepProps) {
  return (
    <div className="grid grid-cols-1 gap-3">
      {(
        [
          {
            label:
              locale === "ja"
                ? "メイン通貨（既定）"
                : "MAIN CURRENCY · DEFAULT",
            slot: 0,
          },
          {
            label: locale === "ja" ? "第2通貨" : "SECOND CURRENCY",
            slot: 1,
          },
          {
            label: locale === "ja" ? "第3通貨" : "THIRD CURRENCY",
            slot: 2,
          },
        ] as const
      ).map(({ label, slot }) => {
        const selectedCode = orderedHomeCurrencies[slot];
        const current = REGIONAL_CURRENCIES.find(
          (c) => c.code === selectedCode
        );
        return (
          <div
            key={slot}
            className="p-3.5 border rounded-[2px] space-y-2"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[10px] font-mono-tech tracking-[0.14em]"
                style={{ color: "var(--ink-faint)" }}
              >
                {label}
              </span>
              {current && (
                <span
                  className="text-[11px] font-mono-tech"
                  style={{
                    color: slot === 0 ? "var(--accent)" : "var(--ink-muted)",
                  }}
                >
                  {current.symbol} · {current.code}
                </span>
              )}
            </div>
            <Dropdown<CurrencyPreference>
              variant="field"
              size="md"
              className="w-full"
              value={selectedCode}
              options={REGIONAL_CURRENCIES.map((option) => ({
                value: option.code,
                label: `${option.code} — ${option.name} (${option.symbol})`,
                disabled:
                  slot > 0 &&
                  orderedHomeCurrencies.some(
                    (selected, index) =>
                      selected === option.code && index !== slot
                  ),
              }))}
              onChange={(value) => onSelectHomeCurrency(slot, value)}
            />
          </div>
        );
      })}
    </div>
  );
}

interface DateTimeStepProps {
  dateFormat: "system" | "mdy" | "dmy" | "ymd";
  onDateFormatChange: (format: "system" | "mdy" | "dmy" | "ymd") => void;
}

export function DateTimeStep({
  dateFormat,
  onDateFormatChange,
}: DateTimeStepProps) {
  return (
    <div className="grid grid-cols-1 gap-2.5">
      <OnboardingChoice
        label="City default"
        detail="Use the selected city’s regional date format"
        selected={dateFormat === "system"}
        onClick={() => onDateFormatChange("system")}
      />
      <OnboardingChoice
        label="Month / day / year"
        detail="12/31/2026"
        selected={dateFormat === "mdy"}
        onClick={() => onDateFormatChange("mdy")}
      />
      <OnboardingChoice
        label="Day / month / year"
        detail="31/12/2026"
        selected={dateFormat === "dmy"}
        onClick={() => onDateFormatChange("dmy")}
      />
      <OnboardingChoice
        label="Year-month-day"
        detail="2026-12-31"
        selected={dateFormat === "ymd"}
        onClick={() => onDateFormatChange("ymd")}
      />
    </div>
  );
}
