export const REGIONAL_CITIES = [
  { id: "jakarta", name: "Jakarta", country: "Indonesia", countryCode: "ID", timezone: "Asia/Jakarta", zone: "WIB · UTC+07:00", lat: -6.2088, lon: 106.8456, mark: "南" },
  { id: "bangkok", name: "Bangkok", country: "Thailand", countryCode: "TH", timezone: "Asia/Bangkok", zone: "ICT · UTC+07:00", lat: 13.7563, lon: 100.5018, mark: "曼" },
  { id: "singapore", name: "Singapore", country: "Singapore", countryCode: "SG", timezone: "Asia/Singapore", zone: "SGT · UTC+08:00", lat: 1.3521, lon: 103.8198, mark: "星" },
  { id: "kuala-lumpur", name: "Kuala Lumpur", country: "Malaysia", countryCode: "MY", timezone: "Asia/Kuala_Lumpur", zone: "MYT · UTC+08:00", lat: 3.139, lon: 101.6869, mark: "吉" },
  { id: "manila", name: "Manila", country: "Philippines", countryCode: "PH", timezone: "Asia/Manila", zone: "PHT · UTC+08:00", lat: 14.5995, lon: 120.9842, mark: "馬" },
  { id: "ho-chi-minh-city", name: "Ho Chi Minh City", country: "Vietnam", countryCode: "VN", timezone: "Asia/Ho_Chi_Minh", zone: "ICT · UTC+07:00", lat: 10.8231, lon: 106.6297, mark: "胡" },
  { id: "tokyo", name: "Tokyo", country: "Japan", countryCode: "JP", timezone: "Asia/Tokyo", zone: "JST · UTC+09:00", lat: 35.6762, lon: 139.6503, mark: "東" },
] as const;

export type CityPreference = (typeof REGIONAL_CITIES)[number]["id"];
export const DEFAULT_COMPARISON_CITY: CityPreference = "bangkok";

export const REGIONAL_CURRENCIES = [
  { code: "IDR", name: "Indonesian rupiah", symbol: "Rp", amount: "100000", presets: ["10000", "100000", "1000000", "10000000"] },
  { code: "THB", name: "Thai baht", symbol: "฿", amount: "100", presets: ["100", "500", "1000", "5000"] },
  { code: "SGD", name: "Singapore dollar", symbol: "S$", amount: "10", presets: ["10", "50", "100", "500"] },
  { code: "MYR", name: "Malaysian ringgit", symbol: "RM", amount: "10", presets: ["10", "50", "100", "500"] },
  { code: "PHP", name: "Philippine peso", symbol: "₱", amount: "100", presets: ["100", "500", "1000", "5000"] },
  { code: "VND", name: "Vietnamese dong", symbol: "₫", amount: "100000", presets: ["100000", "500000", "1000000", "5000000"] },
  { code: "USD", name: "US dollar", symbol: "$", amount: "1", presets: ["1", "10", "100", "1000"] },
  { code: "JPY", name: "Japanese yen", symbol: "¥", amount: "1000", presets: ["100", "1000", "10000", "100000"] },
] as const;

export type CurrencyPreference = (typeof REGIONAL_CURRENCIES)[number]["code"];
export const DEFAULT_HOME_CURRENCIES: CurrencyPreference[] = ["IDR", "THB", "SGD"];

export function isCityPreference(value: string): value is CityPreference {
  return REGIONAL_CITIES.some((city) => city.id === value);
}

export function isCurrencyPreference(value: string): value is CurrencyPreference {
  return REGIONAL_CURRENCIES.some((currency) => currency.code === value);
}

export function normalizeCurrencyWatchlist(value: unknown): CurrencyPreference[] {
  if (!Array.isArray(value)) return [...DEFAULT_HOME_CURRENCIES];
  const normalized = [...new Set(value.filter((item): item is CurrencyPreference => typeof item === "string" && isCurrencyPreference(item)))];
  for (const currency of DEFAULT_HOME_CURRENCIES) {
    if (normalized.length >= 3) break;
    if (!normalized.includes(currency)) normalized.push(currency);
  }
  for (const { code } of REGIONAL_CURRENCIES) {
    if (normalized.length >= 3) break;
    if (!normalized.includes(code)) normalized.push(code);
  }
  return normalized.slice(0, 3);
}
