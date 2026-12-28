import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Dictionary, Locale } from "../../core/i18n";
import {
  REGIONAL_CITIES,
  REGIONAL_CURRENCIES,
  type CityPreference,
  type CurrencyPreference,
} from "../../core/regional";
import { formatDateTime, type DateFormatPreference } from "../../core/formatting";
import {
  getModulesSnapshot,
  getPluginHomeWidgets,
  subscribeModules,
} from "../../core/registry";
import {
  CURRENCY_STALE_SEC,
  WEATHER_STALE_SEC,
  fetchHomeCurrency,
  fetchHomeWeather,
  loadCachedCurrency,
  loadCachedWeather,
  loadTempUnit,
  saveTempUnit,
  subscribeHomePreferences,
  type CurrencyCode,
  type HomeCurrencyDto,
  type HomeWeatherDto,
} from "./api";
import {
  CITY_JA_NAMES,
  CURRENCY_META,
  formatKanjiVerticalDate,
  getEditorialGreeting,
  getZoneClock,
  type CityPanelData,
} from "./homeHelpers";
import {
  HomeMastheadRail,
  WorkspaceOverviewSection,
} from "./components/WorkspaceOverviewSection";
import { WorldClockSection } from "./components/WorldClockSection";
import { QuickLaunchSection } from "./components/QuickLaunchSection";
import { WeatherAndCurrencySection } from "./components/WeatherAndCurrencySection";

export interface HomePaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  city: CityPreference;
  comparisonCity: CityPreference;
  homeCurrencies: CurrencyPreference[];
  dateFormat: DateFormatPreference;
  workspaceId?: string;
  workspaceName: string;
  workspaceJpLabel: string;
  itemCount: number;
  notesCount: number;
  aiCount: number;
  onOpenExplorer: () => void;
  onOpenAi?: () => void;
  onOpenQuickNote?: () => void;
  onOpenNotesTab?: () => void;
  onOpenPluginTab?: (pluginId: string, state?: unknown) => void;
  isActive?: boolean;
}

export function HomePane({
  t,
  locale,
  bilingual,
  city,
  comparisonCity,
  homeCurrencies,
  dateFormat,
  workspaceId,
  workspaceName,
  workspaceJpLabel,
  itemCount,
  notesCount,
  aiCount,
  onOpenExplorer,
  onOpenAi,
  onOpenQuickNote,
  onOpenNotesTab,
  onOpenPluginTab,
  isActive = true,
}: HomePaneProps) {
  const primaryCity =
    REGIONAL_CITIES.find((entry) => entry.id === city) ?? REGIONAL_CITIES[0];
  const secondCity =
    REGIONAL_CITIES.find(
      (entry) => entry.id === comparisonCity && entry.id !== city
    ) ?? REGIONAL_CITIES.find((entry) => entry.id !== city)!;
  const selectedCities = useMemo(
    () => [primaryCity, secondCity],
    [primaryCity, secondCity]
  );
  const selectedCurrencies = useMemo(
    () =>
      [...new Set(homeCurrencies)].filter((code) =>
        REGIONAL_CURRENCIES.some((item) => item.code === code)
      ),
    [homeCurrencies]
  );

  useSyncExternalStore(subscribeModules, getModulesSnapshot);
  const pluginHomeWidgets = getPluginHomeWidgets();

  const [now, setNow] = useState<Date>(() => new Date());
  const [tempUnit, setTempUnit] = useState<"C" | "F">(() => loadTempUnit());
  const [weather, setWeather] = useState<HomeWeatherDto | null>(() =>
    loadCachedWeather()
  );
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [currency, setCurrency] = useState<HomeCurrencyDto | null>(() =>
    loadCachedCurrency()
  );
  const [currencyLoading, setCurrencyLoading] = useState<boolean>(false);
  const [currencyError, setCurrencyError] = useState<string | null>(null);
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(
    homeCurrencies[0] ?? "IDR"
  );
  const [amountInput, setAmountInput] = useState<string>(
    () => CURRENCY_META[homeCurrencies[0] ?? "IDR"]?.defaultAmount ?? "1"
  );

  useEffect(() => {
    return subscribeHomePreferences(() => {
      setTempUnit(loadTempUnit());
      const w = loadCachedWeather();
      if (w) setWeather(w);
      const c = loadCachedCurrency();
      if (c) setCurrency(c);
    });
  }, []);

  useEffect(() => {
    if (!isActive) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [isActive]);

  const refreshWeather = useCallback(
    async (force = false) => {
      const cached = loadCachedWeather();
      const nowSec = Math.floor(Date.now() / 1000);
      const hasSelectedCities =
        cached && selectedCities.every((entry) => Boolean(cached.cities[entry.id]));
      if (
        !force &&
        cached &&
        hasSelectedCities &&
        nowSec - cached.fetchedAt < WEATHER_STALE_SEC
      ) {
        setWeather(cached);
        return;
      }
      setWeatherLoading(true);
      setWeatherError(null);
      try {
        const fresh = await fetchHomeWeather(selectedCities.map((entry) => entry.id));
        setWeather(fresh);
      } catch (err) {
        setWeatherError(err instanceof Error ? err.message : String(err));
      } finally {
        setWeatherLoading(false);
      }
    },
    [selectedCities]
  );

  const refreshCurrency = useCallback(
    async (force = false) => {
      const cached = loadCachedCurrency();
      const nowSec = Math.floor(Date.now() / 1000);
      const hasSelectedRates =
        cached &&
        selectedCurrencies.every(
          (code) => code === "USD" || Boolean(cached.rates[code])
        );
      if (
        !force &&
        cached &&
        hasSelectedRates &&
        nowSec - cached.fetchedAt < CURRENCY_STALE_SEC
      ) {
        setCurrency(cached);
        return;
      }
      setCurrencyLoading(true);
      setCurrencyError(null);
      try {
        const fresh = await fetchHomeCurrency();
        setCurrency(fresh);
      } catch (err) {
        setCurrencyError(err instanceof Error ? err.message : String(err));
      } finally {
        setCurrencyLoading(false);
      }
    },
    [selectedCurrencies]
  );

  useEffect(() => {
    void refreshWeather(false);
    void refreshCurrency(false);
  }, [refreshWeather, refreshCurrency]);

  const handleToggleTempUnit = useCallback(() => {
    setTempUnit((prev) => {
      const next = prev === "C" ? "F" : "C";
      saveTempUnit(next);
      return next;
    });
  }, []);

  const handleRefreshAll = useCallback(() => {
    void refreshWeather(true);
    void refreshCurrency(true);
  }, [refreshWeather, refreshCurrency]);

  const primaryClock = useMemo(
    () => getZoneClock(now, primaryCity.timezone, primaryCity.id, locale, dateFormat),
    [now, primaryCity, locale, dateFormat]
  );
  const secondaryClock = useMemo(
    () => getZoneClock(now, secondCity.timezone, secondCity.id, locale, dateFormat),
    [now, secondCity, locale, dateFormat]
  );
  const greeting = useMemo(
    () => getEditorialGreeting(primaryClock.hourNum),
    [primaryClock.hourNum]
  );
  const issueNumber = useMemo(
    () =>
      `${String(primaryClock.monthNum).padStart(2, "0")}.${String(
        primaryClock.dayNum
      ).padStart(2, "0")}`,
    [primaryClock.monthNum, primaryClock.dayNum]
  );
  const heroDateEn = useMemo(
    () =>
      formatDateTime(now, locale, primaryCity.id, dateFormat, false).toUpperCase(),
    [now, primaryCity.id, locale, dateFormat]
  );
  const kanjiVerticalDate = useMemo(
    () => formatKanjiVerticalDate(secondaryClock ?? primaryClock),
    [secondaryClock, primaryClock]
  );
  const parsedAmount = useMemo(() => {
    const cleaned = amountInput.replace(/,/g, "").trim();
    if (!cleaned) return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [amountInput]);

  const handleSelectBase = useCallback(
    (code: CurrencyCode, customAmount?: string) => {
      setBaseCurrency(code);
      if (customAmount !== undefined) setAmountInput(customAmount);
    },
    []
  );

  const currencies: CurrencyCode[] = selectedCurrencies.length
    ? selectedCurrencies
    : ["IDR", "THB", "SGD"];

  useEffect(() => {
    if (!currencies.includes(baseCurrency)) {
      setBaseCurrency(currencies[0]);
      setAmountInput(CURRENCY_META[currencies[0]]?.defaultAmount ?? "1");
    }
  }, [baseCurrency, currencies]);

  const cityPanels: CityPanelData[] = selectedCities.map((entry, index) => ({
    index: String(index + 1).padStart(2, "0"),
    code: entry.id,
    nameEn: entry.name,
    nameJa: CITY_JA_NAMES[entry.id] ?? entry.name,
    watermark: entry.mark,
    countryCode: entry.countryCode,
    tzLabel: entry.zone,
    deltaLabel:
      index === 0
        ? `${entry.countryCode} · LOCAL`
        : `${entry.countryCode} · ${entry.timezone.split("/").pop()}`,
    clock: index === 0 ? primaryClock : secondaryClock ?? primaryClock,
    weather: weather?.cities[entry.id] ?? null,
  }));

  const isSyncing = weatherLoading || currencyLoading;
  const lastSyncedUnix = Math.max(weather?.fetchedAt ?? 0, currency?.fetchedAt ?? 0);

  return (
    <main
      className="flex-1 min-w-0 min-h-0 flex flex-col overflow-y-auto select-none relative"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <HomeMastheadRail
        t={t}
        bilingual={bilingual}
        issueNumber={issueNumber}
        heroDateEn={heroDateEn}
        workspaceName={workspaceName}
        itemCount={itemCount}
        tempUnit={tempUnit}
        isSyncing={isSyncing}
        lastSyncedUnix={lastSyncedUnix}
        onOpenExplorer={onOpenExplorer}
        onToggleTempUnit={handleToggleTempUnit}
        onRefreshAll={handleRefreshAll}
      />

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <div
          className="flex-1 min-w-0 flex flex-col justify-between border-b lg:border-b-0 lg:border-r relative overflow-hidden"
          style={{ borderColor: "var(--rule)" }}
        >
          <WorkspaceOverviewSection
            locale={locale}
            bilingual={bilingual}
            greeting={greeting}
            workspaceName={workspaceName}
            workspaceJpLabel={workspaceJpLabel}
          />
          <WorldClockSection
            primaryCityName={primaryCity.name}
            secondCityName={secondCity.name}
            cityPanels={cityPanels}
            locale={locale}
            bilingual={bilingual}
            tempUnit={tempUnit}
            weatherLoading={weatherLoading}
            weatherError={weatherError}
            onRetryWeather={() => void refreshWeather(true)}
          />
        </div>

        <QuickLaunchSection
          t={t}
          locale={locale}
          bilingual={bilingual}
          kanjiVerticalDate={kanjiVerticalDate}
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          notesCount={notesCount}
          aiCount={aiCount}
          pluginHomeWidgets={pluginHomeWidgets}
          onOpenAi={onOpenAi}
          onOpenQuickNote={onOpenQuickNote}
          onOpenNotesTab={onOpenNotesTab}
          onOpenPluginTab={onOpenPluginTab}
        />
      </div>

      <WeatherAndCurrencySection
        locale={locale}
        bilingual={bilingual}
        currencies={currencies}
        baseCurrency={baseCurrency}
        amountInput={amountInput}
        parsedAmount={parsedAmount}
        currency={currency}
        currencyLoading={currencyLoading}
        currencyError={currencyError}
        onAmountChange={setAmountInput}
        onSelectBase={handleSelectBase}
        onRetryCurrency={() => void refreshCurrency(true)}
      />
    </main>
  );
}
