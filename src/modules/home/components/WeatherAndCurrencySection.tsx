import { ArrowLeftRight, Droplets, Wind } from "lucide-react";
import type { Locale } from "../../../core/i18n";
import { ZineKanjiStamp } from "../../../core/components/ZineArt";
import {
  convertCurrency,
  decodeWmoWeather,
  formatCurrencyAmount,
  toDisplayTemp,
  type CityWeatherDto,
  type CurrencyCode,
  type HomeCurrencyDto,
} from "../api";
import { CURRENCY_META, WeatherGlyph, formatSyncTime } from "../homeHelpers";

interface CityWeatherTelemetryProps {
  weather: CityWeatherDto | null;
  tempUnit: "C" | "F";
  locale: Locale;
  bilingual: boolean;
  weatherLoading: boolean;
  weatherError: string | null;
  onRetryWeather: () => void;
}

export function CityWeatherTelemetry({
  weather,
  tempUnit,
  locale,
  bilingual,
  weatherLoading,
  weatherError,
  onRetryWeather,
}: CityWeatherTelemetryProps) {
  const desc = weather ? decodeWmoWeather(weather.weatherCode) : null;

  return (
    <div className="pt-1 flex items-center justify-between gap-3 relative z-10">
      {weather && desc ? (
        <>
          <div className="flex items-center gap-3 min-w-0">
            <span className="shrink-0" style={{ color: "var(--accent)" }}>
              <WeatherGlyph
                kind={desc.icon}
                isDay={weather.isDay}
                className="w-5 h-5 stroke-[1.25]"
              />
            </span>
            <span
              className="font-mono-tech text-[24px] leading-none font-light"
              style={{ color: "var(--ink-primary)" }}
            >
              {toDisplayTemp(weather.temperatureC, tempUnit)}°
              <span className="text-[11px] ml-0.5" style={{ color: "var(--ink-muted)" }}>
                {tempUnit}
              </span>
            </span>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span
                  className="text-[11.5px] font-light truncate"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {locale === "ja" ? desc.labelJa : desc.labelEn}
                </span>
                {bilingual && (
                  <span
                    className="font-jp-display text-[10px] font-extralight shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {locale === "ja" ? desc.labelEn : desc.kanji}
                  </span>
                )}
              </div>
              <div
                className="font-mono-tech text-[9.5px] tracking-[0.06em]"
                style={{ color: "var(--ink-faint)" }}
              >
                H {toDisplayTemp(weather.tempMaxC, tempUnit)}° · L{" "}
                {toDisplayTemp(weather.tempMinC, tempUnit)}°
              </div>
            </div>
          </div>

          <div
            className="flex flex-col items-end gap-0.5 font-mono-tech text-[9.5px] shrink-0"
            style={{ color: "var(--ink-muted)" }}
          >
            <span className="inline-flex items-center gap-1">
              <Droplets className="w-2.5 h-2.5 stroke-[1.35]" />
              {weather.humidity}%
            </span>
            <span className="inline-flex items-center gap-1">
              <Wind className="w-2.5 h-2.5 stroke-[1.35]" />
              {Math.round(weather.windKmh)} km/h
            </span>
          </div>
        </>
      ) : (
        <div className="w-full flex items-center justify-between">
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.14em]"
            style={{ color: "var(--ink-faint)" }}
          >
            {weatherLoading
              ? "SYNCING SKY TELEMETRY…"
              : weatherError
              ? "SKY OFFLINE"
              : "—"}
          </span>
          {!weatherLoading && (
            <button
              type="button"
              onClick={onRetryWeather}
              className="font-mono-tech text-[9.5px] tracking-[0.12em] underline cursor-pointer"
              style={{ color: "var(--accent)" }}
            >
              RETRY
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface WeatherAndCurrencySectionProps {
  locale: Locale;
  bilingual: boolean;
  currencies: CurrencyCode[];
  baseCurrency: CurrencyCode;
  amountInput: string;
  parsedAmount: number;
  currency: HomeCurrencyDto | null;
  currencyLoading: boolean;
  currencyError: string | null;
  onAmountChange: (value: string) => void;
  onSelectBase: (code: CurrencyCode, customAmount?: string) => void;
  onRetryCurrency: () => void;
}

export function WeatherAndCurrencySection({
  locale,
  bilingual,
  currencies,
  baseCurrency,
  amountInput,
  parsedAmount,
  currency,
  currencyLoading,
  currencyError,
  onAmountChange,
  onSelectBase,
  onRetryCurrency,
}: WeatherAndCurrencySectionProps) {
  const basePresets = CURRENCY_META[baseCurrency].presets;
  const presets = basePresets.some((p) => p.value === "1")
    ? basePresets
    : [{ label: "1", value: "1" }, ...basePresets];

  return (
    <section
      aria-label="Interconnected Currency Exchange"
      className="shrink-0 border-t"
      style={{
        borderColor: "var(--rule-strong)",
        backgroundColor: "var(--bg-canvas)",
      }}
    >
      {/* Home currency watchlist and live conversion panel */}
      <div
        className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x"
        style={{ borderColor: "var(--rule)" }}
      >
        {/* FX Header & Quick Presets Column */}
        <div
          className="lg:col-span-3 px-6 sm:px-7 py-4 flex flex-col justify-between gap-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="font-mono-tech text-[10px] tracking-[0.18em]"
                style={{ color: "var(--accent)" }}
              >
                04 //
              </span>
              <span
                className="aterves-title text-[11px]"
                style={{ color: "var(--ink-primary)" }}
              >
                FX WATCHLIST
              </span>
            </div>
            {bilingual && <ZineKanjiStamp kanji="為" label="為替" />}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {presets.map((preset) => {
              const isSelected = amountInput.replace(/,/g, "").trim() === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => onAmountChange(preset.value)}
                  className="aterves-control h-[22px] px-2 border font-mono-tech text-[9.5px] tracking-[0.06em] transition-colors duration-100 cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: isSelected ? "var(--accent)" : "var(--rule-strong)",
                    backgroundColor: isSelected ? "var(--accent-soft)" : "transparent",
                    color: isSelected ? "var(--accent)" : "var(--ink-muted)",
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive currency cells */}
        <div
          className="lg:col-span-9 grid divide-y sm:divide-y-0 sm:divide-x"
          style={{
            borderColor: "var(--rule)",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
          }}
        >
          {currencies.map((code) => {
            const meta = CURRENCY_META[code];
            const isBase = baseCurrency === code;
            const converted = currency
              ? convertCurrency(parsedAmount, baseCurrency, code, currency)
              : null;
            const unitCross =
              currency && !isBase
                ? convertCurrency(1, baseCurrency, code, currency)
                : null;

            return (
              <div
                key={code}
                onClick={() => {
                  if (!isBase) onSelectBase(code);
                }}
                className={`relative px-6 py-4 transition-colors duration-100 ${
                  isBase ? "" : "cursor-pointer hover:bg-[var(--bg-hover)]"
                }`}
                style={{
                  backgroundColor: isBase ? "var(--bg-elevated)" : "transparent",
                  borderColor: "var(--rule)",
                }}
              >
                {isBase && (
                  <span
                    className="absolute top-0 left-0 right-0 h-[2px]"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}

                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="font-mono-tech text-[11px] font-medium tracking-[0.14em]"
                      style={{
                        color: isBase ? "var(--accent)" : "var(--ink-primary)",
                      }}
                    >
                      {code}
                    </span>
                    <span
                      className="text-[10.5px] font-light truncate"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {locale === "ja" ? meta.nameJa : meta.nameEn}
                    </span>
                  </div>

                  {isBase ? (
                    <span
                      className="font-mono-tech text-[8.5px] tracking-[0.16em] px-1.5 py-[1px] border"
                      style={{
                        borderColor: "var(--accent)",
                        color: "var(--accent)",
                        backgroundColor: "var(--accent-soft)",
                      }}
                    >
                      BASE
                    </span>
                  ) : (
                    bilingual && (
                      <span
                        className="font-jp-display text-[10px] font-extralight"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {meta.kanji}
                      </span>
                    )
                  )}
                </div>

                <div className="flex items-baseline gap-1.5 min-h-[32px]">
                  <span
                    className="font-mono-tech text-[13px] shrink-0"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {meta.symbol}
                  </span>

                  {isBase ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={amountInput}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (/^[0-9.,]*$/.test(v)) {
                          onAmountChange(v);
                        }
                      }}
                      aria-label={`${code} base amount`}
                      className="w-full bg-transparent outline-none font-mono-tech text-[24px] leading-none font-normal select-text"
                      style={{ color: "var(--ink-primary)" }}
                      placeholder="0"
                    />
                  ) : (
                    <span
                      className="font-mono-tech text-[24px] leading-none font-light truncate"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {converted !== null
                        ? formatCurrencyAmount(converted, code)
                        : currencyLoading
                        ? "…"
                        : "—"}
                    </span>
                  )}
                </div>

                <div
                  className="mt-1.5 font-mono-tech text-[9.5px] tracking-[0.06em] truncate"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {isBase
                    ? "EDIT AMOUNT · CLICK ANY CELL TO SWITCH BASE"
                    : unitCross !== null
                    ? `1 ${baseCurrency} = ${meta.symbol} ${formatCurrencyAmount(
                        unitCross,
                        code
                      )}`
                    : currencyError
                    ? "RATES OFFLINE"
                    : "SYNCING…"}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Cross-rate shortcuts for selected currencies */}
      <div
        className="px-6 sm:px-7 py-2.5 border-t flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        {currency ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono-tech text-[10px]">
            {currencies.map((code) => {
              const meta = CURRENCY_META[code];
              const amount = Number(meta.defaultAmount);
              const targets = currencies.filter((target) => target !== code).slice(0, 2);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => onSelectBase(code, meta.defaultAmount)}
                  className="inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity cursor-pointer"
                  style={{
                    color:
                      baseCurrency === code
                        ? "var(--ink-primary)"
                        : "var(--ink-muted)",
                  }}
                >
                  <span style={{ color: "var(--accent)" }}>
                    {formatCurrencyAmount(amount, code)} {code}
                  </span>
                  {targets.map((target) => (
                    <span key={target} className="inline-flex items-center gap-1">
                      <ArrowLeftRight className="w-2.5 h-2.5 opacity-45" />
                      <span>
                        {CURRENCY_META[target].symbol}
                        {formatCurrencyAmount(
                          convertCurrency(amount, code, target, currency),
                          target
                        )}
                      </span>
                    </span>
                  ))}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <span
              className="font-mono-tech text-[9.5px] tracking-[0.14em]"
              style={{ color: "var(--ink-faint)" }}
            >
              {currencyLoading
                ? `SYNCING ${currencies.join(" · ")} RATES…`
                : "EXCHANGE RATES OFFLINE"}
            </span>
            {!currencyLoading && (
              <button
                type="button"
                onClick={onRetryCurrency}
                className="font-mono-tech text-[9.5px] tracking-[0.12em] underline cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                RETRY
              </button>
            )}
          </div>
        )}

        <span
          className="font-mono-tech text-[9px] tracking-[0.16em] shrink-0"
          style={{ color: "var(--ink-faint)" }}
        >
          OPEN.ER-API // {currency ? formatSyncTime(currency.fetchedAt) : "—"}
        </span>
      </div>
    </section>
  );
}
