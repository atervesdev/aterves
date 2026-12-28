import type { Locale } from "../../../core/i18n";
import type { CityPanelData } from "../homeHelpers";
import { CityWeatherTelemetry } from "./WeatherAndCurrencySection";

interface WorldClockSectionProps {
  primaryCityName: string;
  secondCityName: string;
  cityPanels: CityPanelData[];
  locale: Locale;
  bilingual: boolean;
  tempUnit: "C" | "F";
  weatherLoading: boolean;
  weatherError: string | null;
  onRetryWeather: () => void;
}

export function WorldClockSection({
  primaryCityName,
  secondCityName,
  cityPanels,
  locale,
  bilingual,
  tempUnit,
  weatherLoading,
  weatherError,
  onRetryWeather,
}: WorldClockSectionProps) {
  return (
    <section
      aria-label={`${primaryCityName} and ${secondCityName} time and weather`}
      className="grid divide-y md:divide-y-0 md:divide-x relative"
      style={{
        borderColor: "var(--rule)",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
      }}
    >
      {cityPanels.map((c) => {
        const isDayPhase = c.weather ? c.weather.isDay : c.clock.isDaytime;

        return (
          <div
            key={c.code}
            className="relative px-7 sm:px-9 py-6 sm:py-7 flex flex-col justify-between gap-5 overflow-hidden transition-colors duration-150 hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--rule)" }}
          >
            {/* Ghosted City Kanji */}
            <span
              className="pointer-events-none select-none absolute right-3 top-2 font-jp-display text-[88px] leading-none font-extralight"
              style={{ color: "var(--ink-primary)", opacity: 0.03 }}
              aria-hidden="true"
            >
              {c.watermark}
            </span>

            {/* City Header Telemetry */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 relative z-10">
              <div className="flex items-baseline gap-2.5 min-w-0">
                <span
                  className="font-mono-tech text-[10px] tracking-[0.18em] shrink-0"
                  style={{ color: "var(--accent)" }}
                >
                  {c.index} //
                </span>
                <span
                  className="aterves-title text-[13px] truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {c.nameEn}
                </span>
                {bilingual && (
                  <span
                    className="font-jp-display text-[11px] font-extralight tracking-[0.14em] truncate"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {c.nameJa}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className="font-mono-tech text-[9.5px] tracking-[0.14em] whitespace-nowrap"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {c.deltaLabel}
                </span>
                <span
                  className={`jp-zine-stamp font-jp-display inline-flex items-center justify-center h-[18px] text-[9.5px] whitespace-nowrap ${
                    locale === "ja" ? "w-[18px]" : "px-1.5 tracking-[0.08em]"
                  }`}
                  title={isDayPhase ? "Daytime" : "Nighttime"}
                >
                  {isDayPhase
                    ? locale === "ja"
                      ? "昼"
                      : "DAY"
                    : locale === "ja"
                    ? "夜"
                    : "NIGHT"}
                </span>
              </div>
            </div>

            {/* Monumental Editorial Clock */}
            <div className="relative z-10">
              <div className="flex items-baseline gap-2">
                <span
                  className="font-mono-tech leading-[0.95] font-extralight tracking-[-0.04em]"
                  style={{
                    fontSize: "clamp(42px, 4.4vw, 62px)",
                    color: "var(--ink-primary)",
                  }}
                >
                  {c.clock.hh}
                  <span style={{ color: "var(--accent)", opacity: 0.85 }}>:</span>
                  {c.clock.mm}
                </span>
                <span
                  className="font-mono-tech text-[14px] sm:text-[16px] font-light tracking-[0.04em]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {c.clock.ss}
                </span>
              </div>

              {/* Localized Date Line + 24H Solar Position Hairline */}
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="font-mono-tech tracking-[0.06em] truncate"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {c.clock.dateEn}
                  </span>
                  {bilingual && (
                    <span
                      className="font-jp-display text-[10.5px] font-extralight tracking-[0.1em] truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {c.clock.dateJa}
                    </span>
                  )}
                </div>
                <span
                  className="font-mono-tech text-[9.5px] tracking-[0.12em] shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {c.tzLabel}
                </span>
              </div>

              {/* Whisper-Quiet 24h Progress Rail */}
              <div className="mt-3 relative h-[5px] flex items-center">
                <div
                  className="w-full h-[1px]"
                  style={{ backgroundColor: "var(--rule-strong)" }}
                />
                <span
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[5px] h-[5px] rounded-full transition-all duration-500"
                  style={{
                    left: `${Math.min(98, Math.max(2, c.clock.dayProgressPct))}%`,
                    backgroundColor: "var(--accent)",
                  }}
                  title={`${c.code} solar cycle: ${Math.round(c.clock.dayProgressPct)}%`}
                />
              </div>
            </div>

            {/* Live Weather Telemetry Row */}
            <CityWeatherTelemetry
              weather={c.weather}
              tempUnit={tempUnit}
              locale={locale}
              bilingual={bilingual}
              weatherLoading={weatherLoading}
              weatherError={weatherError}
              onRetryWeather={onRetryWeather}
            />
          </div>
        );
      })}
    </section>
  );
}
