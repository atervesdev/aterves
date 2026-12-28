import { createElement } from "react";
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Moon,
  Snowflake,
  Sun,
} from "lucide-react";
import type { Locale } from "../../core/i18n";
import { REGIONAL_CURRENCIES, type CityPreference } from "../../core/regional";
import { formatDateTime, type DateFormatPreference } from "../../core/formatting";
import type { CityWeatherDto, WeatherIconKind } from "./api";

export interface ZoneClockParts {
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

export interface EditorialGreeting {
  en: string;
  subEn: string;
  ja: string;
  kanji: string;
}

export interface CurrencyMeta {
  symbol: string;
  nameEn: string;
  nameJa: string;
  kanji: string;
  defaultAmount: string;
  presets: { label: string; value: string }[];
}

export interface CityPanelData {
  index: string;
  code: CityPreference;
  nameEn: string;
  nameJa: string;
  watermark: string;
  countryCode: string;
  tzLabel: string;
  deltaLabel: string;
  clock: ZoneClockParts;
  weather: CityWeatherDto | null;
}

const JA_WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const KANJI_DIGITS = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

export const CITY_JA_NAMES: Record<string, string> = {
  jakarta: "ジャカルタ",
  bangkok: "バンコク",
  singapore: "シンガポール",
  "kuala-lumpur": "クアラルンプール",
  manila: "マニラ",
  "ho-chi-minh-city": "ホーチミン",
  tokyo: "東京",
};

export function toKanjiNumber(n: number): string {
  return String(n)
    .split("")
    .map((ch) => KANJI_DIGITS[Number(ch)] ?? ch)
    .join("");
}

export function toKanjiMonthDay(n: number): string {
  if (n < 10) return KANJI_DIGITS[n] ?? String(n);
  if (n === 10) return "十";
  if (n < 20) return `十${KANJI_DIGITS[n - 10]}`;
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${KANJI_DIGITS[tens]}十${ones === 0 ? "" : KANJI_DIGITS[ones]}`;
}

export function formatKanjiVerticalDate(
  clock: Pick<ZoneClockParts, "yearNum" | "monthNum" | "dayNum" | "weekdayJa">
): string {
  return `${toKanjiNumber(clock.yearNum)}年${toKanjiMonthDay(
    clock.monthNum
  )}月${toKanjiMonthDay(clock.dayNum)}日・${clock.weekdayJa}`;
}

export const CURRENCY_META: Record<string, CurrencyMeta> = {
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

Object.assign(
  CURRENCY_META,
  Object.fromEntries(
    REGIONAL_CURRENCIES.map((entry) => [
      entry.code,
      {
        symbol: entry.symbol,
        nameEn: entry.name,
        nameJa:
          ({ USD: "米ドル", JPY: "日本円", IDR: "ルピア" } as Record<string, string>)[
            entry.code
          ] ?? entry.name,
        kanji: entry.code.slice(0, 1),
        defaultAmount: entry.amount,
        presets: entry.presets.map((value) => ({
          label:
            Number(value) >= 1_000_000
              ? `${Number(value) / 1_000_000}M`
              : Number(value) >= 1_000
              ? `${Number(value) / 1_000}K`
              : value,
          value,
        })),
      },
    ])
  )
);

export function getZoneClock(
  now: Date,
  timeZone: string,
  city: CityPreference,
  locale: Locale,
  dateFormat: DateFormatPreference
): ZoneClockParts {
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

export function getEditorialGreeting(hour: number): EditorialGreeting {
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

export function WeatherGlyph({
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
      return createElement(isDay ? Sun : Moon, { className });
    case "partly":
      return createElement(isDay ? CloudSun : Cloud, { className });
    case "fog":
      return createElement(CloudFog, { className });
    case "drizzle":
      return createElement(CloudDrizzle, { className });
    case "rain":
      return createElement(CloudRain, { className });
    case "snow":
      return createElement(Snowflake, { className });
    case "storm":
      return createElement(CloudLightning, { className });
    case "cloud":
    default:
      return createElement(Cloud, { className });
  }
}

export function formatSyncTime(unixSec: number | undefined): string {
  if (!unixSec) return "—";
  const d = new Date(unixSec * 1000);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
