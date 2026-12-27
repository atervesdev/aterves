import type { Locale } from "../../../i18n";
import type { CurrencyPreference } from "../../../regional";
import type {
  AccentMode,
  CursorMode,
  FontSizeMode,
} from "../../../theme";

export type AppearanceSubTab = "theme" | "display" | "region";

export const ACCENT_META: Record<
  AccentMode,
  { colorLight: string; colorDark: string; descEn: string; descJa: string }
> = {
  celadon: {
    colorLight: "#52785b",
    colorDark: "#a8c5ad",
    descEn: "Pale celadon green",
    descJa: "薄緑・青磁",
  },
  ember: {
    colorLight: "#d93829",
    colorDark: "#ef4b3c",
    descEn: "Matchstick vermilion",
    descJa: "熾火・朱",
  },
  amber: {
    colorLight: "#a8620c",
    colorDark: "#e5a93c",
    descEn: "Warm honey amber",
    descJa: "温かな琥珀",
  },
  mono: {
    colorLight: "#525256",
    colorDark: "#d4d4d8",
    descEn: "Sumi ink & ash",
    descJa: "墨・灰のみ",
  },
};

export const FONT_SIZE_META: Record<
  FontSizeMode,
  { previewPx: number; scaleLabel: string; descEn: string; descJa: string }
> = {
  small: {
    previewPx: 13,
    scaleLabel: "100%",
    descEn: "Compact density",
    descJa: "コンパクト表示",
  },
  normal: {
    previewPx: 15,
    scaleLabel: "112%",
    descEn: "Balanced default",
    descJa: "標準バランス",
  },
  large: {
    previewPx: 17,
    scaleLabel: "125%",
    descEn: "Comfortable reading",
    descJa: "読みやすい大きめ",
  },
};

export const CURSOR_META: Record<
  CursorMode,
  { badge: string; descEn: string; descJa: string }
> = {
  aterves: {
    badge: "1×",
    descEn: "Always-visible software cursor",
    descJa: "消失バグを防ぐ独自カーソル",
  },
  "aterves-large": {
    badge: "1.28×",
    descEn: "High-visibility software cursor",
    descJa: "視認性の高い大きめ独自カーソル",
  },
  system: {
    badge: "OS",
    descEn: "Native Windows pointer",
    descJa: "OS標準カーソルを使用",
  },
};

export function resolveAppearanceSubTab(
  tab?: string
): AppearanceSubTab | null {
  if (tab === "theme" || tab === "display" || tab === "region") {
    return tab;
  }
  return null;
}

export function formatAccentLabel(raw: string, locale: Locale): string {
  if (locale === "ja" || !raw) return raw;
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function getAccentMetaForTheme(id: AccentMode, isDark: boolean) {
  const meta = ACCENT_META[id];
  return {
    color: isDark ? meta.colorDark : meta.colorLight,
    descEn: meta.descEn,
    descJa: meta.descJa,
  };
}

export function updateHomeCurrencyWatchlist(
  ordered: CurrencyPreference[],
  slot: number,
  nextCurrency: CurrencyPreference
): CurrencyPreference[] {
  const next = [...ordered];
  const previousSlot = next.indexOf(nextCurrency);
  const displaced = next[slot];
  next[slot] = nextCurrency;
  if (previousSlot >= 0) next[previousSlot] = displaced;
  return next;
}
