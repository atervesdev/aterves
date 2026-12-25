import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  Calculator,
  CheckSquare,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  FolderOpen,
  Moon,
  RefreshCw,
  Snowflake,
  Sparkles,
  StickyNote,
  Sun,
  Timer,
  Wallet,
  Wind,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { REGIONAL_CITIES, REGIONAL_CURRENCIES, type CityPreference, type CurrencyPreference } from "../../core/regional";
import { formatDateTime, type DateFormatPreference } from "../../core/formatting";
import { Kbd } from "../../core/ui";
import { ZineKanjiStamp } from "../../core/components/ZineArt";
import {
  CURRENCY_STALE_SEC,
  WEATHER_STALE_SEC,
  convertCurrency,
  decodeWmoWeather,
  fetchHomeCurrency,
  fetchHomeWeather,
  formatCurrencyAmount,
  loadCachedCurrency,
  loadCachedWeather,
  loadTempUnit,
  saveTempUnit,
  subscribeHomePreferences,
  toDisplayTemp,
  type CurrencyCode,
  type HomeCurrencyDto,
  type HomeWeatherDto,
  type WeatherIconKind,
} from "./api";

import { listTasks, type TaskItem } from "../tasks/api";

interface HomePaneProps {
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
  onOpenQuickCalculator?: () => void;
  onOpenCalculatorTab?: () => void;
  onOpenQuickFocus?: () => void;
  onOpenFocusTab?: () => void;
  onOpenExpenses?: () => void;
  onOpenTasks?: () => void;
  tasksRefreshTick?: number;
  isActive?: boolean;
}

interface ZoneClockParts {
  hh: string;
  mm: string;
  ss: string;
  hourNum: number;
  minuteNum: number;
  dayProgressPct: number;
  weekdayEn: string;
  weekdayJa: string;
  dateEn: string;
  dateJa: string;
  monthNum: number;
  dayNum: number;
  yearNum: number;
  isDaytime: boolean;
}

const JA_WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const KANJI_DIGITS = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

function toKanjiNumber(n: number): string {
  return String(n)
    .split("")
    .map((ch) => KANJI_DIGITS[Number(ch)] ?? ch)
    .join("");
}

function toKanjiMonthDay(n: number): string {
  if (n < 10) return KANJI_DIGITS[n] ?? String(n);
  if (n === 10) return "十";
  if (n < 20) return `十${KANJI_DIGITS[n - 10]}`;
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${KANJI_DIGITS[tens]}十${ones === 0 ? "" : KANJI_DIGITS[ones]}`;
}

const CURRENCY_META: Record<
  string,
  {
    symbol: string;
    nameEn: string;
    nameJa: string;
    kanji: string;
    defaultAmount: string;
    presets: { label: string; value: string }[];
  }
> = {
  USD: {
    symbol: "$",
    nameEn: "US Dollar",
    nameJa: "米ドル",
    kanji: "米",
    defaultAmount: "1",
    presets: [
      { label: "1", value: "1" },
      { label: "10", value: "10" },
      { label: "100", value: "100" },
      { label: "1K", value: "1000" },
    ],
  },
  JPY: {
    symbol: "¥",
    nameEn: "Japanese Yen",
    nameJa: "日本円",
    kanji: "円",
    defaultAmount: "1000",
    presets: [
      { label: "100", value: "100" },
      { label: "1K", value: "1000" },
      { label: "10K", value: "10000" },
      { label: "100K", value: "100000" },
    ],
  },
  IDR: {
    symbol: "Rp",
    nameEn: "Indonesian Rupiah",
    nameJa: "ルピア",
    kanji: "尼",
    defaultAmount: "100000",
    presets: [
      { label: "10K", value: "10000" },
      { label: "100K", value: "100000" },
      { label: "1M", value: "1000000" },
      { label: "10M", value: "10000000" },
    ],
  },
};
Object.assign(CURRENCY_META, Object.fromEntries(REGIONAL_CURRENCIES.map((entry) => [entry.code, {
  symbol: entry.symbol,
  nameEn: entry.name,
  nameJa: ({ USD: "米ドル", JPY: "日本円", IDR: "ルピア" } as Record<string, string>)[entry.code] ?? entry.name,
  kanji: entry.code.slice(0, 1),
  defaultAmount: entry.amount,
  presets: entry.presets.map((value) => ({ label: Number(value) >= 1_000_000 ? `${Number(value) / 1_000_000}M` : Number(value) >= 1_000 ? `${Number(value) / 1_000}K` : value, value })),
}])));

function getZoneClock(now: Date, timeZone: string, city: CityPreference, locale: Locale, dateFormat: DateFormatPreference): ZoneClockParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "short",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }

  const rawHour = Number(map.hour ?? "0") % 24;
  const rawMin = Number(map.minute ?? "0");
  const hh = String(rawHour).padStart(2, "0");
  const mm = map.minute ?? "00";
  const ss = map.second ?? "00";

  const jaParts = new Intl.DateTimeFormat("ja-JP", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(now);
  const jaMap: Record<string, string> = {};
  for (const p of jaParts) {
    if (p.type !== "literal") jaMap[p.type] = p.value;
  }

  const weekdayJa =
    jaMap.weekday && jaMap.weekday.length > 0
      ? jaMap.weekday
      : JA_WEEKDAYS[now.getDay()] ?? "";

  const dayProgressPct = ((rawHour * 60 + rawMin) / (24 * 60)) * 100;

  return {
    hh,
    mm,
    ss,
    hourNum: rawHour,
    minuteNum: rawMin,
    dayProgressPct,
    weekdayEn: (map.weekday ?? "").toUpperCase(),
    weekdayJa,
    dateEn: formatDateTime(now, locale, city, dateFormat, false),
    dateJa: `${jaMap.month ?? ""}月${jaMap.day ?? ""}日 (${weekdayJa})`,
    yearNum: Number(jaMap.year ?? now.getFullYear()),
    monthNum: Number(jaMap.month ?? now.getMonth() + 1),
    dayNum: Number(jaMap.day ?? now.getDate()),
    isDaytime: rawHour >= 6 && rawHour < 18,
  };
}

function getEditorialGreeting(hour: number): {
  en: string;
  subEn: string;
  ja: string;
  kanji: string;
} {
  if (hour >= 5 && hour < 12) {
    return {
      en: "Quiet Morning",
      subEn: "FIRST LIGHT IN THE STUDIO",
      ja: "静かな朝・始動",
      kanji: "朝",
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      en: "Midday Studio",
      subEn: "OPEN CANVAS & QUIET CRAFT",
      ja: "昼の工房・余白",
      kanji: "昼",
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      en: "Quiet Evening",
      subEn: "DUSK OVER THE ARCHIVE",
      ja: "静寂の夕刻・佇まい",
      kanji: "夕",
    };
  }
  return {
    en: "Midnight Hours",
    subEn: "AFTER HOURS ATERVES",
    ja: "深夜の記録・静謐",
    kanji: "夜",
  };
}

function WeatherGlyph({
  kind,
  isDay,
  className = "w-4 h-4 stroke-[1.3]",
}: {
  kind: WeatherIconKind;
  isDay: boolean;
  className?: string;
}) {
  switch (kind) {
    case "clear":
      return isDay ? <Sun className={className} /> : <Moon className={className} />;
    case "partly":
      return isDay ? <CloudSun className={className} /> : <Cloud className={className} />;
    case "fog":
      return <CloudFog className={className} />;
    case "drizzle":
      return <CloudDrizzle className={className} />;
    case "rain":
      return <CloudRain className={className} />;
    case "snow":
      return <Snowflake className={className} />;
    case "storm":
      return <CloudLightning className={className} />;
    case "cloud":
    default:
      return <Cloud className={className} />;
  }
}

function formatSyncTime(unixSec: number | undefined): string {
  if (!unixSec) return "—";
  const d = new Date(unixSec * 1000);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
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
  onOpenQuickCalculator,
  onOpenCalculatorTab,
  onOpenQuickFocus,
  onOpenFocusTab,
  onOpenExpenses,
  onOpenTasks,
  tasksRefreshTick = 0,
  isActive = true,
}: HomePaneProps) {
  const primaryCity = REGIONAL_CITIES.find((entry) => entry.id === city) ?? REGIONAL_CITIES[0];
  const secondCity = REGIONAL_CITIES.find((entry) => entry.id === comparisonCity && entry.id !== city) ?? REGIONAL_CITIES.find((entry) => entry.id !== city)!;
  const selectedCities = useMemo(() => [primaryCity, secondCity], [primaryCity, secondCity]);
  const selectedCurrencies = useMemo(() => [...new Set(homeCurrencies)].filter((code) => REGIONAL_CURRENCIES.some((item) => item.code === code)), [homeCurrencies]);
  const [upNextTasks, setUpNextTasks] = useState<TaskItem[]>([]);

  useEffect(() => {
    if (!workspaceId || !onOpenTasks) {
      setUpNextTasks([]);
      return;
    }
    void listTasks(workspaceId, "workspace")
      .then((list) =>
        setUpNextTasks(list.filter((tk) => tk.status !== "done").slice(0, 4))
      )
      .catch(() => setUpNextTasks([]));
  }, [workspaceId, onOpenTasks, tasksRefreshTick, isActive]);
  const [now, setNow] = useState<Date>(() => new Date());
  const [tempUnit, setTempUnit] = useState<"C" | "F">(() => loadTempUnit());

  const [weather, setWeather] = useState<HomeWeatherDto | null>(() => loadCachedWeather());
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [currency, setCurrency] = useState<HomeCurrencyDto | null>(() =>
    loadCachedCurrency()
  );
  const [currencyLoading, setCurrencyLoading] = useState<boolean>(false);
  const [currencyError, setCurrencyError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeHomePreferences(() => {
      setTempUnit(loadTempUnit());
      const w = loadCachedWeather();
      if (w) setWeather(w);
      const c = loadCachedCurrency();
      if (c) setCurrency(c);
    });
  }, []);

  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(homeCurrencies[0] ?? "IDR");
  const [amountInput, setAmountInput] = useState<string>(() => CURRENCY_META[homeCurrencies[0] ?? "IDR"]?.defaultAmount ?? "1");

  useEffect(() => {
    if (!isActive) return;
    setNow(new Date());
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, [isActive]);

  const refreshWeather = useCallback(async (force = false) => {
    const cached = loadCachedWeather();
    const nowSec = Math.floor(Date.now() / 1000);
    const hasSelectedCities = cached && selectedCities.every((entry) => Boolean(cached.cities[entry.id]));
    if (!force && cached && hasSelectedCities && nowSec - cached.fetchedAt < WEATHER_STALE_SEC) {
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
  }, [selectedCities]);

  const refreshCurrency = useCallback(async (force = false) => {
    const cached = loadCachedCurrency();
    const nowSec = Math.floor(Date.now() / 1000);
    const hasSelectedRates = cached && selectedCurrencies.every((code) => code === "USD" || Boolean(cached.rates[code]));
    if (!force && cached && hasSelectedRates && nowSec - cached.fetchedAt < CURRENCY_STALE_SEC) {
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
  }, [selectedCurrencies]);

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

  const primaryClock = useMemo(() => getZoneClock(now, primaryCity.timezone, primaryCity.id, locale, dateFormat), [now, primaryCity, locale, dateFormat]);
  const secondaryClock = useMemo(() => getZoneClock(now, secondCity.timezone, secondCity.id, locale, dateFormat), [now, secondCity, locale, dateFormat]);
  const greeting = useMemo(
    () => getEditorialGreeting(primaryClock.hourNum),
    [primaryClock.hourNum]
  );

  const issueNumber = useMemo(
    () =>
      `${String(primaryClock.monthNum).padStart(2, "0")}.${String(primaryClock.dayNum).padStart(
        2,
        "0"
      )}`,
    [primaryClock.monthNum, primaryClock.dayNum]
  );

  const heroDateEn = useMemo(
    () =>
      formatDateTime(now, locale, primaryCity.id, dateFormat, false)
        .toUpperCase(),
    [now, primaryCity.id, locale, dateFormat]
  );

  const kanjiVerticalDate = useMemo(
    () =>
      `${toKanjiNumber((secondaryClock ?? primaryClock).yearNum)}年${toKanjiMonthDay(
        (secondaryClock ?? primaryClock).monthNum
      )}月${toKanjiMonthDay((secondaryClock ?? primaryClock).dayNum)}日・${(secondaryClock ?? primaryClock).weekdayJa}`,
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
      if (customAmount !== undefined) {
        setAmountInput(customAmount);
      }
    },
    []
  );

  const isSyncing = weatherLoading || currencyLoading;
  const lastSyncedUnix = Math.max(weather?.fetchedAt ?? 0, currency?.fetchedAt ?? 0);

  const cityPanels = selectedCities.map((entry, index) => ({
    index: String(index + 1).padStart(2, "0"),
    code: entry.id,
    nameEn: entry.name,
    nameJa: ({ jakarta: "ジャカルタ", bangkok: "バンコク", singapore: "シンガポール", "kuala-lumpur": "クアラルンプール", manila: "マニラ", "ho-chi-minh-city": "ホーチミン", tokyo: "東京" } as Record<string, string>)[entry.id] ?? entry.name,
    watermark: entry.mark,
    countryCode: entry.countryCode,
    tzLabel: entry.zone,
    deltaLabel: index === 0 ? `${entry.countryCode} · LOCAL` : `${entry.countryCode} · ${entry.timezone.split("/").pop()}`,
    clock: index === 0 ? primaryClock : secondaryClock ?? primaryClock,
    weather: weather?.cities[entry.id] ?? null,
  }));

  const currencies: CurrencyCode[] = selectedCurrencies.length ? selectedCurrencies : ["IDR", "THB", "SGD"];
  useEffect(() => {
    if (!currencies.includes(baseCurrency)) {
      setBaseCurrency(currencies[0]);
      setAmountInput(CURRENCY_META[currencies[0]]?.defaultAmount ?? "1");
    }
  }, [baseCurrency, currencies]);

  return (
    <main
      className="flex-1 min-w-0 min-h-0 flex flex-col overflow-y-auto select-none relative"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* ====================================================================
          TOP EDITORIAL MASTHEAD RAIL (Full-Bleed Hairline Strip)
          ==================================================================== */}
      <div
        className="shrink-0 h-[38px] px-5 sm:px-7 border-b flex items-center justify-between gap-3 relative z-20"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-canvas)",
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-2 shrink-0">
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: "var(--accent)" }}
            />
            <span
              className="font-mono-tech text-[10px] tracking-[0.22em]"
              style={{ color: "var(--ink-secondary)" }}
            >
              ATERVES // NO.{issueNumber}
            </span>
          </span>
          {bilingual && <ZineKanjiStamp kanji="概" label="静寂の概観" showSlash />}
          <span
            className="hidden md:inline font-mono-tech text-[9.5px] tracking-[0.16em] truncate"
            style={{ color: "var(--ink-faint)" }}
          >
            {heroDateEn}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenExplorer}
            className="aterves-control h-[24px] px-2.5 border flex items-center gap-2 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title={`${t.homeOpenWorkspace}: ${workspaceName}`}
          >
            <FolderOpen
              className="w-3 h-3 stroke-[1.35] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span className="text-[11px] font-light truncate max-w-[140px]">
              {workspaceName.toLowerCase()}
            </span>
            <span
              className="font-mono-tech text-[9.5px]"
              style={{ color: "var(--ink-faint)" }}
            >
              /{String(itemCount).padStart(2, "0")}
            </span>
            <ArrowUpRight
              className="w-3 h-3 stroke-[1.3]"
              style={{ color: "var(--ink-faint)" }}
            />
          </button>

          <button
            type="button"
            onClick={handleToggleTempUnit}
            className="aterves-control h-[24px] px-2 border font-mono-tech text-[9.5px] tracking-[0.08em] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-muted)",
            }}
            title="Toggle °C / °F"
          >
            °{tempUnit}
          </button>

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={isSyncing}
            className="aterves-control h-[24px] px-2 border flex items-center gap-1.5 font-mono-tech text-[9.5px] tracking-[0.12em] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer disabled:opacity-50"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-muted)",
            }}
            title="Sync weather & FX rates"
          >
            <RefreshCw
              className={`w-3 h-3 stroke-[1.35] ${isSyncing ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">
              {lastSyncedUnix ? formatSyncTime(lastSyncedUnix) : "SYNC"}
            </span>
          </button>
        </div>
      </div>

      {/* ====================================================================
          MAIN FULL-BLEED ARCHITECTURAL SPREAD
          Left ~70%: Monumental Editorial Poster + Dual JKT/TYO Clock & Sky
          Right ~30%: Japanese Obi Strip (Zine Art + Vertical Kanji + Launch)
          ==================================================================== */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* LEFT EDITORIAL CANVAS */}
        <div
          className="flex-1 min-w-0 flex flex-col justify-between border-b lg:border-b-0 lg:border-r relative overflow-hidden"
          style={{ borderColor: "var(--rule)" }}
        >
          {/* Monumental Hero Poster Zone */}
          <section
            className="relative px-7 sm:px-10 lg:px-12 pt-8 sm:pt-10 pb-7 border-b overflow-hidden flex-1 flex flex-col justify-center min-h-[210px]"
            style={{ borderColor: "var(--rule)" }}
          >
            {/* Large Ghosted Kanji Watermark + Street-Zine Slash Composition */}
            <svg
              viewBox="0 0 680 240"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="pointer-events-none select-none absolute inset-0 w-full h-full z-0"
              preserveAspectRatio="xMaxYMid slice"
              style={{ color: "var(--ink-primary)" }}
              aria-hidden="true"
            >
              {/* Architectural Registration Crosshairs */}
              <path
                d="M24 30 H44 M34 20 V40"
                stroke="currentColor"
                strokeWidth="0.75"
                opacity="0.18"
              />
              <path
                d="M626 196 H646 M636 186 V206"
                stroke="currentColor"
                strokeWidth="0.75"
                opacity="0.15"
              />

              {/* Giant Ghosted Kanji Seal in Background */}
              <text
                x="560"
                y="188"
                textAnchor="middle"
                fontSize="176"
                fill="currentColor"
                opacity="0.036"
                style={{ fontFamily: "var(--font-jp-display)", fontWeight: 200 }}
              >
                {greeting.kanji}
              </text>

              {/* Sweeping Sumi-Wash Angular Street-Tag Slashes */}
              <path
                d="M270 170 L465 56 L402 162 L615 74"
                stroke="currentColor"
                strokeWidth="4.2"
                strokeLinecap="square"
                opacity="0.048"
              />
              <path
                d="M310 184 L488 94 L442 188"
                stroke="currentColor"
                strokeWidth="1.05"
                strokeLinecap="square"
                opacity="0.14"
              />
              {/* Delicate Rising Smoke Wisp */}
              <path
                d="M524 198 C524 162, 502 152, 508 122 C514 94, 546 86, 538 56 C532 36, 514 28, 520 14"
                stroke="currentColor"
                strokeWidth="0.9"
                strokeLinecap="round"
                opacity="0.18"
              />
              {/* Lit Vermilion Ember */}
              <circle cx="524" cy="200" r="2.2" fill="var(--accent)" opacity="0.85" />
              <circle
                cx="524"
                cy="200"
                r="6"
                stroke="var(--accent)"
                strokeWidth="0.65"
                opacity="0.28"
              />
              {/* Signature Accent Speed-Flick Underline */}
              <path
                d="M344 214 L528 192 L506 206 L646 184"
                stroke="var(--accent)"
                strokeWidth="1.25"
                strokeLinecap="square"
                opacity="0.62"
              />
            </svg>

            {/* Foreground Typographic Statement */}
            <div className="relative z-10 max-w-[680px]">
              <div className="flex items-center gap-2.5 mb-3">
                <span
                  className="font-mono-tech text-[10px] tracking-[0.24em]"
                  style={{ color: "var(--accent)" }}
                >
                  {greeting.subEn}
                </span>
                {bilingual && (
                  <>
                    <span
                      className="inline-block w-5 h-[1px]"
                      style={{ backgroundColor: "var(--rule-strong)" }}
                    />
                    <span
                      className="font-jp-display text-[11px] font-extralight tracking-[0.22em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {greeting.ja}
                    </span>
                  </>
                )}
              </div>

              <h1
                className="aterves-display aterves-masthead-title leading-[0.98]"
                style={{
                  fontSize: "clamp(38px, 4.6vw, 66px)",
                  color: "var(--ink-primary)",
                }}
              >
                {locale === "ja" ? greeting.ja.split("・")[0] : greeting.en}
              </h1>

              {/* Editorial Sub-caption & City Corridor Tag */}
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                <span
                  className="font-mono-tech text-[10.5px] tracking-[0.16em] inline-flex items-center gap-2"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <span>JAKARTA</span>
                  <span
                    className="inline-block w-6 h-[1px]"
                    style={{ backgroundColor: "var(--accent)", opacity: 0.7 }}
                  />
                  <span style={{ color: "var(--accent)" }}>+02H</span>
                  <span
                    className="inline-block w-6 h-[1px]"
                    style={{ backgroundColor: "var(--accent)", opacity: 0.7 }}
                  />
                  <span>TOKYO</span>
                </span>

                {workspaceJpLabel && bilingual && (
                  <span
                    className="font-jp-display text-[10.5px] font-extralight tracking-[0.18em]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {workspaceName.toUpperCase()} · {workspaceJpLabel}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* ================================================================
              DUAL MONOLITH CLOCK & WEATHER SPLIT (JAKARTA ID | TOKYO JP)
              ================================================================ */}
          <section
            aria-label={`${primaryCity.name} and ${secondCity.name} time and weather`}
            className="grid divide-y md:divide-y-0 md:divide-x relative"
            style={{ borderColor: "var(--rule)", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))" }}
          >
            {cityPanels.map((c) => {
              const w = c.weather;
              const desc = w ? decodeWmoWeather(w.weatherCode) : null;
              const isDayPhase = w ? w.isDay : c.clock.isDaytime;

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
                        {isDayPhase ? (locale === "ja" ? "昼" : "DAY") : (locale === "ja" ? "夜" : "NIGHT")}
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
                  <div className="pt-1 flex items-center justify-between gap-3 relative z-10">
                    {w && desc ? (
                      <>
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="shrink-0"
                            style={{ color: "var(--accent)" }}
                          >
                            <WeatherGlyph
                              kind={desc.icon}
                              isDay={w.isDay}
                              className="w-5 h-5 stroke-[1.25]"
                            />
                          </span>
                          <span
                            className="font-mono-tech text-[24px] leading-none font-light"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {toDisplayTemp(w.temperatureC, tempUnit)}°
                            <span
                              className="text-[11px] ml-0.5"
                              style={{ color: "var(--ink-muted)" }}
                            >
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
                              H {toDisplayTemp(w.tempMaxC, tempUnit)}° · L{" "}
                              {toDisplayTemp(w.tempMinC, tempUnit)}°
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex flex-col items-end gap-0.5 font-mono-tech text-[9.5px] shrink-0"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          <span className="inline-flex items-center gap-1">
                            <Droplets className="w-2.5 h-2.5 stroke-[1.35]" />
                            {w.humidity}%
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Wind className="w-2.5 h-2.5 stroke-[1.35]" />
                            {Math.round(w.windKmh)} km/h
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
                            onClick={() => void refreshWeather(true)}
                            className="font-mono-tech text-[9.5px] tracking-[0.12em] underline cursor-pointer"
                            style={{ color: "var(--accent)" }}
                          >
                            RETRY
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        </div>

        {/* ====================================================================
            RIGHT EDITORIAL OBI STRIP (Vertical Zine Art + Quick Launch Deck)
            ==================================================================== */}
        <aside
          className="w-full lg:w-[296px] xl:w-[324px] shrink-0 flex flex-col justify-between relative"
          style={{ backgroundColor: "var(--bg-surface)" }}
        >
          {/* Upper Obi Art & Vertical Kanji Colophon */}
          <div
            className="hidden lg:flex flex-1 flex-col justify-between p-6 border-b relative overflow-hidden min-h-[210px]"
            style={{ borderColor: "var(--rule)" }}
          >
            <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.18em]">
              <span style={{ color: "var(--ink-faint)" }}>EDITION // ARCHIVE</span>
              <span style={{ color: "var(--accent)" }}>宵</span>
            </div>

            {/* Center Vertical Japanese Typography + Street-Zine Graphic */}
            <div className="my-auto py-4 flex items-center justify-between gap-4 relative">
              {/* Abstract Architectural Smoke & Slash Composition (Empty-State DNA) */}
              <svg
                viewBox="0 0 150 156"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="w-[144px] h-[150px] shrink-0 pointer-events-none"
                style={{ color: "var(--ink-primary)" }}
                aria-hidden="true"
              >
                <path
                  d="M12 22 H26 M19 15 V29"
                  stroke="currentColor"
                  strokeWidth="0.75"
                  opacity="0.22"
                />
                <text
                  x="76"
                  y="102"
                  textAnchor="middle"
                  fontSize="68"
                  fill="currentColor"
                  opacity="0.05"
                  style={{ fontFamily: "var(--font-jp-display)", fontWeight: 200 }}
                >
                  間
                </text>
                {/* Rising Continuous Smoke Line */}
                <path
                  d="M72 132 C72 108, 56 102, 60 80 C64 58, 88 54, 82 32 C78 20, 68 14, 70 6"
                  stroke="currentColor"
                  strokeWidth="0.95"
                  strokeLinecap="round"
                  opacity="0.3"
                />
                <path
                  d="M76 132 C84 112, 92 104, 86 84 C80 68, 60 66, 64 46"
                  stroke="currentColor"
                  strokeWidth="0.6"
                  strokeLinecap="round"
                  opacity="0.14"
                />
                {/* Crisp Diagonal Street-Tag Slash */}
                <path
                  d="M20 104 L132 62"
                  stroke="currentColor"
                  strokeWidth="0.85"
                  opacity="0.24"
                />
                <path
                  d="M36 116 L112 88"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  opacity="0.08"
                />
                <line
                  x1="14"
                  y1="142"
                  x2="136"
                  y2="142"
                  stroke="currentColor"
                  strokeWidth="0.7"
                  opacity="0.16"
                />
                {/* Lit Ember Point */}
                <circle cx="72" cy="134" r="2.2" fill="var(--accent)" opacity="0.92" />
                <circle
                  cx="72"
                  cy="134"
                  r="5.5"
                  stroke="var(--accent)"
                  strokeWidth="0.65"
                  opacity="0.3"
                />
              </svg>

              {/* Vertical Kanji Date & Studio Spine */}
              <div className="flex items-start gap-3 pr-1">
                {(bilingual || locale === "ja") && <span
                  className="font-jp-display text-[10px] tracking-[0.3em] font-extralight leading-none"
                  style={{ writingMode: "vertical-rl", color: "var(--ink-muted)" }}
                >{kanjiVerticalDate}</span>}
                <div className="flex flex-col items-center gap-2.5">
                  <span className="jp-zine-stamp font-jp-display w-5 h-5 flex items-center justify-center text-[10px]">
                    宵
                  </span>
                  <span
                    className="w-[1px] h-5"
                    style={{ backgroundColor: "var(--rule-strong)" }}
                  />
                  <span
                    className="font-jp-display text-[9.5px] tracking-[0.34em] font-extralight"
                    style={{
                      writingMode: "vertical-rl",
                      color: "var(--ink-faint)",
                    }}
                  >
                    アテルヴェス工房
                  </span>
                </div>
              </div>
            </div>

            <div
              className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]"
              style={{ color: "var(--ink-faint)" }}
            >
              <span>JKT // TYO</span>
              <span>CTRL+K</span>
            </div>
          </div>

          {/* Lower Obi: Tactile Architectural Quick Launch Deck */}
          <section aria-label="Quick Launch" className="shrink-0">
            <div
              className="px-5 py-2.5 border-b flex items-center justify-between"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="font-mono-tech text-[9.5px] tracking-[0.18em]"
                  style={{ color: "var(--accent)" }}
                >
                  03 //
                </span>
                <span
                  className="aterves-title text-[10px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {t.homeQuickLaunch}
                </span>
              </div>
              {bilingual && (
                <span
                  className="font-jp-display text-[9.5px] font-extralight tracking-[0.14em]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  即時起動
                </span>
              )}
            </div>

            <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
              {(() => {
                let slot = 0;
                const nextSlot = () => `A${++slot}`;
                return (
                  <>
                    {/* AI Chat */}
                    {onOpenAi && (
                      <div className="group relative" style={{ borderColor: "var(--rule)" }}>
                        <button
                          type="button"
                          onClick={onOpenAi}
                          className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative"
                        >
                          <span
                            className="absolute left-0 top-0 bottom-0 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                            style={{ backgroundColor: "var(--accent)" }}
                          />
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="font-mono-tech text-[9.5px] shrink-0"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {nextSlot()}
                            </span>
                            <Sparkles
                              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                              style={{ color: "var(--accent)" }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2">
                                <span
                                  className="aterves-title text-[12px] truncate"
                                  style={{ color: "var(--ink-primary)" }}
                                >
                                  {t.aiTitle}
                                </span>
                                {bilingual && (
                                  <span
                                    className="font-jp-display text-[9.5px] font-extralight shrink-0"
                                    style={{ color: "var(--ink-faint)" }}
                                  >
                                    人工知能
                                  </span>
                                )}
                              </div>
                              <div
                                className="font-mono-tech text-[9.5px] truncate mt-0.5"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                {aiCount > 0
                                  ? `${String(aiCount).padStart(2, "0")} THREADS`
                                  : "STUDIO ASSISTANT"}
                              </div>
                            </div>
                          </div>
                          <Kbd>Ctrl+⇧+A</Kbd>
                        </button>
                      </div>
                    )}

                    {/* Quick Note (Floating Sticky Window + Full Tab Jump) */}
                    {onOpenQuickNote && (
                      <div className="group relative" style={{ borderColor: "var(--rule)" }}>
                        <button
                          type="button"
                          onClick={onOpenQuickNote}
                          className={`w-full pl-5 ${onOpenNotesTab ? "pr-11" : "pr-5"} py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative`}
                        >
                          <span
                            className="absolute left-0 top-0 bottom-0 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                            style={{ backgroundColor: "var(--accent)" }}
                          />
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="font-mono-tech text-[9.5px] shrink-0"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {nextSlot()}
                            </span>
                            <StickyNote
                              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                              style={{ color: "var(--accent)" }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2">
                                <span
                                  className="aterves-title text-[12px] truncate"
                                  style={{ color: "var(--ink-primary)" }}
                                >
                                  {t.notesQuickAdd}
                                </span>
                                {bilingual && (
                                  <span
                                    className="font-jp-display text-[9.5px] font-extralight shrink-0"
                                    style={{ color: "var(--ink-faint)" }}
                                  >
                                    付箋
                                  </span>
                                )}
                              </div>
                              <div
                                className="font-mono-tech text-[9.5px] truncate mt-0.5"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                {notesCount > 0
                                  ? `${String(notesCount).padStart(2, "0")} SAVED · QUICK WINDOW`
                                  : "FLOATING STICKY"}
                              </div>
                            </div>
                          </div>
                          <Kbd>Alt+N</Kbd>
                        </button>

                        {onOpenNotesTab && (
                          <button
                            type="button"
                            onClick={onOpenNotesTab}
                            title={t.notesOpenDesc}
                            aria-label={t.notesOpenDesc}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-[2px] opacity-55 hover:opacity-100 hover:bg-[var(--bg-active)] transition-all cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            <ArrowUpRight className="w-3 h-3 stroke-[1.4]" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Quick Calculator (Floating Window + Full Tab Jump) */}
                    {onOpenQuickCalculator && (
                      <div className="group relative" style={{ borderColor: "var(--rule)" }}>
                        <button
                          type="button"
                          onClick={onOpenQuickCalculator}
                          className={`w-full pl-5 ${onOpenCalculatorTab ? "pr-11" : "pr-5"} py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative`}
                        >
                          <span
                            className="absolute left-0 top-0 bottom-0 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                            style={{ backgroundColor: "var(--accent)" }}
                          />
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="font-mono-tech text-[9.5px] shrink-0"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {nextSlot()}
                            </span>
                            <Calculator
                              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                              style={{ color: "var(--accent)" }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2">
                                <span
                                  className="aterves-title text-[12px] truncate"
                                  style={{ color: "var(--ink-primary)" }}
                                >
                                  {t.calcQuickTitle}
                                </span>
                                {bilingual && (
                                  <span
                                    className="font-jp-display text-[9.5px] font-extralight shrink-0"
                                    style={{ color: "var(--ink-faint)" }}
                                  >
                                    電卓
                                  </span>
                                )}
                              </div>
                              <div
                                className="font-mono-tech text-[9.5px] truncate mt-0.5"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                QUICK WINDOW · MATH
                              </div>
                            </div>
                          </div>
                          <Kbd>Alt+C</Kbd>
                        </button>

                        {onOpenCalculatorTab && (
                          <button
                            type="button"
                            onClick={onOpenCalculatorTab}
                            title={t.calcOpenFullPage}
                            aria-label={t.calcOpenFullPage}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-[2px] opacity-55 hover:opacity-100 hover:bg-[var(--bg-active)] transition-all cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            <ArrowUpRight className="w-3 h-3 stroke-[1.4]" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Focus Timer */}
                    {onOpenQuickFocus && (
                      <div className="group relative" style={{ borderColor: "var(--rule)" }}>
                        <button
                          type="button"
                          onClick={onOpenQuickFocus}
                          className={`w-full pl-5 ${onOpenFocusTab ? "pr-11" : "pr-5"} py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative`}
                        >
                          <span
                            className="absolute left-0 top-0 bottom-0 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                            style={{ backgroundColor: "var(--accent)" }}
                          />
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="font-mono-tech text-[9.5px] shrink-0"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {nextSlot()}
                            </span>
                            <Timer
                              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                              style={{ color: "var(--accent)" }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2">
                                <span
                                  className="aterves-title text-[12px] truncate"
                                  style={{ color: "var(--ink-primary)" }}
                                >
                                  {t.focusTitle}
                                </span>
                                {bilingual && (
                                  <span
                                    className="font-jp-display text-[9.5px] font-extralight shrink-0"
                                    style={{ color: "var(--ink-faint)" }}
                                  >
                                    集中
                                  </span>
                                )}
                              </div>
                              <div
                                className="font-mono-tech text-[9.5px] truncate mt-0.5"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                POMODORO · SESSION LOG
                              </div>
                            </div>
                          </div>
                          <Kbd>Alt+P</Kbd>
                        </button>

                        {onOpenFocusTab && (
                          <button
                            type="button"
                            onClick={onOpenFocusTab}
                            title="Open Focus Studio (Alt+Shift+P)"
                            aria-label="Open Focus Studio"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-[2px] opacity-55 hover:opacity-100 hover:bg-[var(--bg-active)] transition-all cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            <ArrowUpRight className="w-3 h-3 stroke-[1.4]" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Expense Ledger */}
                    {onOpenExpenses && (
                      <div className="group relative" style={{ borderColor: "var(--rule)" }}>
                        <button
                          type="button"
                          onClick={onOpenExpenses}
                          className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative"
                        >
                          <span
                            className="absolute left-0 top-0 bottom-0 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                            style={{ backgroundColor: "var(--accent)" }}
                          />
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="font-mono-tech text-[9.5px] shrink-0"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {nextSlot()}
                            </span>
                            <Wallet
                              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                              style={{ color: "var(--accent)" }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2">
                                <span
                                  className="aterves-title text-[12px] truncate"
                                  style={{ color: "var(--ink-primary)" }}
                                >
                                  {t.expensesTitle}
                                </span>
                                {bilingual && (
                                  <span
                                    className="font-jp-display text-[9.5px] font-extralight shrink-0"
                                    style={{ color: "var(--ink-faint)" }}
                                  >
                                    出納帳
                                  </span>
                                )}
                              </div>
                              <div
                                className="font-mono-tech text-[9.5px] truncate mt-0.5"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                LEDGER · FX · BUDGETS
                              </div>
                            </div>
                          </div>
                          <Kbd>Alt+E</Kbd>
                        </button>
                      </div>
                    )}

                    {/* Tasks / Today & Up Next Strip */}
                    {onOpenTasks && (
                      <div className="group relative" style={{ borderColor: "var(--rule)" }}>
                        <button
                          type="button"
                          onClick={onOpenTasks}
                          className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer relative"
                        >
                          <span
                            className="absolute left-0 top-0 bottom-0 w-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-100"
                            style={{ backgroundColor: "var(--accent)" }}
                          />
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="font-mono-tech text-[9.5px] shrink-0"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {nextSlot()}
                            </span>
                            <CheckSquare
                              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                              style={{ color: "var(--accent)" }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2">
                                <span
                                  className="aterves-title text-[12px] truncate"
                                  style={{ color: "var(--ink-primary)" }}
                                >
                                  Today / Up Next
                                </span>
                                {bilingual && (
                                  <span
                                    className="font-jp-display text-[9.5px] font-extralight shrink-0"
                                    style={{ color: "var(--ink-faint)" }}
                                  >
                                    課題
                                  </span>
                                )}
                              </div>
                              <div
                                className="font-mono-tech text-[9.5px] truncate mt-0.5"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                {upNextTasks.length > 0
                                  ? upNextTasks.map((tk) => tk.title).slice(0, 2).join(" · ")
                                  : "KANBAN · TODO.MD SYNC"}
                              </div>
                            </div>
                          </div>
                          <span
                            className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px]"
                            style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-secondary)" }}
                          >
                            {upNextTasks.length}
                          </span>
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </section>
        </aside>
      </div>

      {/* ====================================================================
          HOME CURRENCY WATCHLIST
          ==================================================================== */}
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
              {(() => {
                const basePresets = CURRENCY_META[baseCurrency].presets;
                const presets = basePresets.some((p) => p.value === "1")
                  ? basePresets
                  : [{ label: "1", value: "1" }, ...basePresets];
                return presets.map((preset) => {
                const isSelected = amountInput.replace(/,/g, "").trim() === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setAmountInput(preset.value)}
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
                });
              })()}
            </div>
          </div>

          {/* Interactive currency cells */}
          <div
            className="lg:col-span-9 grid divide-y sm:divide-y-0 sm:divide-x"
            style={{ borderColor: "var(--rule)", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))" }}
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
                    if (!isBase) handleSelectBase(code);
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
                            setAmountInput(v);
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
                  <button key={code} type="button" onClick={() => handleSelectBase(code, meta.defaultAmount)} className="inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity cursor-pointer" style={{ color: baseCurrency === code ? "var(--ink-primary)" : "var(--ink-muted)" }}>
                    <span style={{ color: "var(--accent)" }}>{formatCurrencyAmount(amount, code)} {code}</span>
                    {targets.map((target) => <span key={target} className="inline-flex items-center gap-1"><ArrowLeftRight className="w-2.5 h-2.5 opacity-45" /><span>{CURRENCY_META[target].symbol}{formatCurrencyAmount(convertCurrency(amount, code, target, currency), target)}</span></span>)}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <span className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                {currencyLoading ? `SYNCING ${currencies.join(" ? ")} RATES?` : "EXCHANGE RATES OFFLINE"}
              </span>
              {!currencyLoading && <button type="button" onClick={() => void refreshCurrency(true)} className="font-mono-tech text-[9.5px] tracking-[0.12em] underline cursor-pointer" style={{ color: "var(--accent)" }}>RETRY</button>}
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
    </main>
  );
}
