import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import { savePreference } from "../preferences/api";

export type CurrencyCode = "USD" | "JPY" | "IDR";

export interface CityWeatherDto {
  city: string;
  code: "JKT" | "TYO" | string;
  temperatureC: number;
  apparentTempC: number;
  humidity: number;
  windKmh: number;
  weatherCode: number;
  isDay: boolean;
  tempMaxC: number;
  tempMinC: number;
}

export interface HomeWeatherDto {
  jakarta: CityWeatherDto;
  tokyo: CityWeatherDto;
  fetchedAt: number;
}

export interface HomeCurrencyDto {
  base: "USD" | string;
  usd: number;
  jpy: number;
  idr: number;
  timeLastUpdateUtc: string;
  fetchedAt: number;
}

export type WeatherIconKind =
  | "clear"
  | "partly"
  | "cloud"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "storm";

export interface WeatherDescriptor {
  labelEn: string;
  labelJa: string;
  kanji: string;
  icon: WeatherIconKind;
}

const WEATHER_CACHE_KEY = "atelier:home:weather:v1";
const CURRENCY_CACHE_KEY = "atelier:home:currency:v1";
const UNIT_PREF_KEY = "atelier:home:tempUnit:v1";

const PREF_WEATHER_CACHE = "homeWeatherCache";
const PREF_CURRENCY_CACHE = "homeCurrencyCache";
const PREF_TEMP_UNIT = "homeTempUnit";

let cachedWeatherMem: HomeWeatherDto | null = null;
let cachedCurrencyMem: HomeCurrencyDto | null = null;
let cachedTempUnitMem: "C" | "F" | null = null;
const homePrefListeners = new Set<() => void>();

function notifyHomePrefListeners(): void {
  homePrefListeners.forEach((fn) => fn());
}

export function subscribeHomePreferences(listener: () => void): () => void {
  homePrefListeners.add(listener);
  return () => {
    homePrefListeners.delete(listener);
  };
}

function parseWeatherJson(raw: string): HomeWeatherDto | null {
  try {
    const parsed = JSON.parse(raw) as HomeWeatherDto;
    if (!parsed?.jakarta || !parsed?.tokyo) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCurrencyJson(raw: string): HomeCurrencyDto | null {
  try {
    const parsed = JSON.parse(raw) as HomeCurrencyDto;
    if (!parsed || typeof parsed.jpy !== "number" || typeof parsed.idr !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function hydrateHomeFromPreferences(
  prefs: Record<string, string>
): void {
  let changed = false;

  // Temperature unit
  const dbUnit = prefs[PREF_TEMP_UNIT];
  if (dbUnit === "C" || dbUnit === "F") {
    if (cachedTempUnitMem !== dbUnit) {
      cachedTempUnitMem = dbUnit;
      changed = true;
    }
  } else if (typeof window !== "undefined") {
    try {
      const legacyUnit = window.localStorage.getItem(UNIT_PREF_KEY);
      if (legacyUnit === "C" || legacyUnit === "F") {
        cachedTempUnitMem = legacyUnit;
        changed = true;
        if (isTauriRuntime()) {
          void savePreference(PREF_TEMP_UNIT, legacyUnit);
          window.localStorage.removeItem(UNIT_PREF_KEY);
        }
      }
    } catch {
      // ignore
    }
  }

  // Weather cache
  const dbWeather = prefs[PREF_WEATHER_CACHE];
  if (dbWeather) {
    const parsed = parseWeatherJson(dbWeather);
    if (parsed) {
      cachedWeatherMem = parsed;
      changed = true;
    }
  } else if (typeof window !== "undefined") {
    try {
      const legacyWeather = window.localStorage.getItem(WEATHER_CACHE_KEY);
      const parsed = legacyWeather ? parseWeatherJson(legacyWeather) : null;
      if (parsed) {
        cachedWeatherMem = parsed;
        changed = true;
        if (isTauriRuntime()) {
          void savePreference(PREF_WEATHER_CACHE, JSON.stringify(parsed));
          window.localStorage.removeItem(WEATHER_CACHE_KEY);
        }
      }
    } catch {
      // ignore
    }
  }

  // Currency cache
  const dbCurrency = prefs[PREF_CURRENCY_CACHE];
  if (dbCurrency) {
    const parsed = parseCurrencyJson(dbCurrency);
    if (parsed) {
      cachedCurrencyMem = parsed;
      changed = true;
    }
  } else if (typeof window !== "undefined") {
    try {
      const legacyCurrency = window.localStorage.getItem(CURRENCY_CACHE_KEY);
      const parsed = legacyCurrency ? parseCurrencyJson(legacyCurrency) : null;
      if (parsed) {
        cachedCurrencyMem = parsed;
        changed = true;
        if (isTauriRuntime()) {
          void savePreference(PREF_CURRENCY_CACHE, JSON.stringify(parsed));
          window.localStorage.removeItem(CURRENCY_CACHE_KEY);
        }
      }
    } catch {
      // ignore
    }
  }

  if (changed) notifyHomePrefListeners();
}

export const WEATHER_STALE_SEC = 15 * 60;
export const CURRENCY_STALE_SEC = 60 * 60;

export function decodeWmoWeather(code: number): WeatherDescriptor {
  if (code === 0) {
    return { labelEn: "Clear Sky", labelJa: "快晴", kanji: "晴", icon: "clear" };
  }
  if (code === 1 || code === 2) {
    return { labelEn: "Partly Cloudy", labelJa: "晴れ時々曇", kanji: "晴", icon: "partly" };
  }
  if (code === 3) {
    return { labelEn: "Overcast", labelJa: "曇天", kanji: "曇", icon: "cloud" };
  }
  if (code === 45 || code === 48) {
    return { labelEn: "Misty Fog", labelJa: "濃霧", kanji: "霧", icon: "fog" };
  }
  if (code >= 51 && code <= 57) {
    return { labelEn: "Light Drizzle", labelJa: "霧雨", kanji: "雨", icon: "drizzle" };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { labelEn: "Rain", labelJa: "降雨", kanji: "雨", icon: "rain" };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { labelEn: "Snow", labelJa: "降雪", kanji: "雪", icon: "snow" };
  }
  if (code >= 95 && code <= 99) {
    return { labelEn: "Thunderstorm", labelJa: "雷雨", kanji: "雷", icon: "storm" };
  }
  return { labelEn: "Cloudy", labelJa: "曇り", kanji: "曇", icon: "cloud" };
}

export function loadCachedWeather(): HomeWeatherDto | null {
  if (cachedWeatherMem) return cachedWeatherMem;
  if (!isTauriRuntime()) {
    try {
      const raw = window.localStorage.getItem(WEATHER_CACHE_KEY);
      const parsed = raw ? parseWeatherJson(raw) : null;
      if (parsed) {
        cachedWeatherMem = parsed;
        return parsed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function saveCachedWeather(data: HomeWeatherDto): void {
  cachedWeatherMem = data;
  notifyHomePrefListeners();
  if (isTauriRuntime()) {
    void savePreference(PREF_WEATHER_CACHE, JSON.stringify(data));
    return;
  }
  try {
    window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedCurrency(): HomeCurrencyDto | null {
  if (cachedCurrencyMem) return cachedCurrencyMem;
  if (!isTauriRuntime()) {
    try {
      const raw = window.localStorage.getItem(CURRENCY_CACHE_KEY);
      const parsed = raw ? parseCurrencyJson(raw) : null;
      if (parsed) {
        cachedCurrencyMem = parsed;
        return parsed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function saveCachedCurrency(data: HomeCurrencyDto): void {
  cachedCurrencyMem = data;
  notifyHomePrefListeners();
  if (isTauriRuntime()) {
    void savePreference(PREF_CURRENCY_CACHE, JSON.stringify(data));
    return;
  }
  try {
    window.localStorage.setItem(CURRENCY_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTempUnit(): "C" | "F" {
  if (cachedTempUnitMem) return cachedTempUnitMem;
  if (!isTauriRuntime()) {
    try {
      const unit = window.localStorage.getItem(UNIT_PREF_KEY) === "F" ? "F" : "C";
      cachedTempUnitMem = unit;
      return unit;
    } catch {
      return "C";
    }
  }
  return "C";
}

export function saveTempUnit(unit: "C" | "F"): void {
  cachedTempUnitMem = unit;
  notifyHomePrefListeners();
  if (isTauriRuntime()) {
    void savePreference(PREF_TEMP_UNIT, unit);
    return;
  }
  try {
    window.localStorage.setItem(UNIT_PREF_KEY, unit);
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchOpenMeteoCityBrowser(
  city: string,
  code: "JKT" | "TYO",
  lat: number,
  lon: number,
  timezone: string
): Promise<CityWeatherDto> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=${encodeURIComponent(
    timezone
  )}&forecast_days=1`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Weather HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    current: {
      temperature_2m: number;
      relative_humidity_2m: number;
      apparent_temperature: number;
      is_day: number;
      weather_code: number;
      wind_speed_10m: number;
    };
    daily?: {
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
    };
  };
  return {
    city,
    code,
    temperatureC: data.current.temperature_2m,
    apparentTempC: data.current.apparent_temperature,
    humidity: Math.round(data.current.relative_humidity_2m),
    windKmh: data.current.wind_speed_10m,
    weatherCode: data.current.weather_code,
    isDay: data.current.is_day === 1,
    tempMaxC: data.daily?.temperature_2m_max?.[0] ?? data.current.temperature_2m,
    tempMinC: data.daily?.temperature_2m_min?.[0] ?? data.current.temperature_2m,
  };
}

export async function fetchHomeWeather(): Promise<HomeWeatherDto> {
  let result: HomeWeatherDto;
  if (isTauriRuntime()) {
    result = await tauriInvoke<HomeWeatherDto>("fetch_home_weather");
  } else {
    const [jakarta, tokyo] = await Promise.all([
      fetchOpenMeteoCityBrowser("Jakarta", "JKT", -6.2088, 106.8456, "Asia/Jakarta"),
      fetchOpenMeteoCityBrowser("Tokyo", "TYO", 35.6762, 139.6503, "Asia/Tokyo"),
    ]);
    result = {
      jakarta,
      tokyo,
      fetchedAt: Math.floor(Date.now() / 1000),
    };
  }
  saveCachedWeather(result);
  return result;
}

export async function fetchHomeCurrency(): Promise<HomeCurrencyDto> {
  let result: HomeCurrencyDto;
  if (isTauriRuntime()) {
    result = await tauriInvoke<HomeCurrencyDto>("fetch_home_currency");
  } else {
    const resp = await fetch("https://open.er-api.com/v6/latest/USD");
    if (!resp.ok) {
      throw new Error(`Currency HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as {
      time_last_update_utc?: string;
      rates: Record<string, number>;
    };
    result = {
      base: "USD",
      usd: 1,
      jpy: data.rates.JPY,
      idr: data.rates.IDR,
      timeLastUpdateUtc: data.time_last_update_utc ?? "",
      fetchedAt: Math.floor(Date.now() / 1000),
    };
  }
  saveCachedCurrency(result);
  return result;
}

export function toDisplayTemp(tempC: number, unit: "C" | "F"): number {
  return unit === "F" ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
}

export function ratePerUsd(code: CurrencyCode, rates: HomeCurrencyDto): number {
  switch (code) {
    case "USD":
      return rates.usd || 1;
    case "JPY":
      return rates.jpy;
    case "IDR":
      return rates.idr;
  }
}

export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: HomeCurrencyDto
): number {
  if (!Number.isFinite(amount)) return 0;
  if (from === to) return amount;
  const fromPerUsd = ratePerUsd(from, rates);
  const toPerUsd = ratePerUsd(to, rates);
  if (!fromPerUsd) return 0;
  return (amount / fromPerUsd) * toPerUsd;
}

export function formatCurrencyAmount(value: number, code: CurrencyCode): string {
  if (!Number.isFinite(value)) return "—";
  if (code === "IDR") {
    return new Intl.NumberFormat("en-US", {
      maximumFractionDigits: value < 100 ? 2 : 0,
    }).format(value);
  }
  if (code === "JPY") {
    return new Intl.NumberFormat("en-US", {
      minimumFractionDigits: value < 10 ? 2 : 0,
      maximumFractionDigits: value < 1000 ? 2 : 1,
    }).format(value);
  }
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: value < 100 ? 2 : 2,
    maximumFractionDigits: value < 1 ? 4 : 2,
  }).format(value);
}
