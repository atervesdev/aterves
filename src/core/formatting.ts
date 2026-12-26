import type { Locale } from "./i18n";
import { REGIONAL_CITIES, type CityPreference } from "./regional";

export type { CityPreference } from "./regional";
export type DateFormatPreference = "system" | "mdy" | "dmy" | "ymd";
let regional = { locale: "en" as Locale, city: "jakarta" as CityPreference, dateFormat: "system" as DateFormatPreference };

export function setRegionalFormatting(next: Partial<typeof regional>): void {
  regional = { ...regional, ...next };
}

export function formatUserDateTime(value: Date | number, withTime = true): string {
  return formatDateTime(value, regional.locale, regional.city, regional.dateFormat, withTime);
}

export function timeZoneForCity(city: CityPreference): string {
  return REGIONAL_CITIES.find((entry) => entry.id === city)?.timezone ?? "Asia/Jakarta";
}

export function formatDateTime(
  value: Date | number,
  locale: Locale,
  city: CityPreference,
  dateFormat: DateFormatPreference,
  withTime = true
): string {
  const date = value instanceof Date ? value : new Date(value);
  const region = REGIONAL_CITIES.find((entry) => entry.id === city)?.countryCode ?? "ID";
  const loc = `${locale === "ja" ? "ja" : "en"}-${region}`;
  const options: Intl.DateTimeFormatOptions = { timeZone: timeZoneForCity(city), year: "numeric", month: "2-digit", day: "2-digit" };
  if (withTime) { options.hour = "2-digit"; options.minute = "2-digit"; options.hour12 = locale !== "ja"; }
  if (dateFormat === "system") return new Intl.DateTimeFormat(loc, { ...options, calendar: "gregory", month: "short" }).format(date);
  const parts = new Intl.DateTimeFormat("en-GB", options).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";
  const year = part("year"); const month = part("month"); const day = part("day");
  const dateText = dateFormat === "ymd" ? `${year}-${month}-${day}` : dateFormat === "mdy" ? `${month}/${day}/${year}` : `${day}/${month}/${year}`;
  if (!withTime) return dateText;
  return `${dateText} ${part("hour")}:${part("minute")}${part("dayPeriod") ? ` ${part("dayPeriod")}` : ""}`;
}

/**
 * Focuses an input and selects the filename stem (excluding the final extension).
 * Folders and dotfiles (e.g. `.env`) select the entire name.
 */
export function selectFileNameStem(
  el: HTMLInputElement,
  name: string,
  isDir = false
): void {
  el.focus();
  if (isDir) {
    el.setSelectionRange(0, name.length);
    return;
  }
  const dot = name.lastIndexOf(".");
  el.setSelectionRange(0, dot > 0 ? dot : name.length);
}
