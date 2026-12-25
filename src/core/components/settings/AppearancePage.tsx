import type { Dictionary, Locale } from "../../i18n";
import {
  THEME_CATALOG,
  type AccentMode,
  type CursorMode,
  type FontSizeMode,
  type JpStyleMode,
  type ThemeMode,
} from "../../theme";
import { AtervesCursorGlyph } from "../AtervesCursor";
import { Dropdown } from "../../ui";
import { normalizeCurrencyWatchlist, REGIONAL_CITIES, REGIONAL_CURRENCIES, type CityPreference, type CurrencyPreference } from "../../regional";

interface AppearancePageProps {
  t: Dictionary;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  city: CityPreference;
  homeComparisonCity: CityPreference;
  homeCurrencies: CurrencyPreference[];
  currency: CurrencyPreference;
  dateFormat: "system" | "mdy" | "dmy" | "ymd";
  onCityChange: (city: CityPreference) => void;
  onHomeComparisonCityChange: (city: CityPreference) => void;
  onHomeCurrenciesChange: (currencies: CurrencyPreference[]) => void;
  onCurrencyChange: (currency: CurrencyPreference) => void;
  onDateFormatChange: (format: "system" | "mdy" | "dmy" | "ymd") => void;
  bilingual: boolean;
  onBilingualChange: (bilingual: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  accent: AccentMode;
  onAccentChange: (accent: AccentMode) => void;
  fontSize: FontSizeMode;
  onFontSizeChange: (size: FontSizeMode) => void;
  jpStyle: JpStyleMode;
  onJpStyleChange: (style: JpStyleMode) => void;
  cursorMode: CursorMode;
  onCursorModeChange: (mode: CursorMode) => void;
}

const ACCENT_META: Record<
  AccentMode,
  { color: string; descEn: string; descJa: string }
> = {
  ember: {
    color: "#d93829",
    descEn: "Matchstick vermilion",
    descJa: "熾火・朱",
  },
  brass: {
    color: "#9c7844",
    descEn: "Aged brass & amber",
    descJa: "真鍮・琥珀",
  },
  mono: {
    color: "#525256",
    descEn: "Sumi ink & ash",
    descJa: "墨・灰のみ",
  },
};

const FONT_SIZE_META: Record<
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

const CURSOR_META: Record<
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

const JP_STYLE_META: {
  id: JpStyleMode;
  code: string;
  labelEn: string;
  labelJa: string;
  titleSample: string;
  jpSample: string;
  kanji: string;
  displayFont: string;
  jpFont: string;
  btnRadius: string;
  btnShadow: string;
  btnBorder: string;
  descEn: string;
  descJa: string;
}[] = [
  {
    id: "tokyo-editorial",
    code: "01",
    labelEn: "Tokyo Editorial",
    labelJa: "東京・編集",
    titleSample: "ATERVES",
    jpSample: "アテルヴェス",
    kanji: "編",
    displayFont: '"Space Grotesk", "Zen Kaku Gothic New", sans-serif',
    jpFont: '"Zen Kaku Gothic New", "Noto Sans JP", sans-serif',
    btnRadius: "2px",
    btnShadow: "none",
    btnBorder: "1px solid var(--accent)",
    descEn: "Space Grotesk + Zen Kaku · razor hairlines",
    descJa: "端正なジオメトリック書体と建築的極細罫線",
  },
  {
    id: "shibuya-street",
    code: "02",
    labelEn: "Shibuya Street",
    labelJa: "渋谷・街角",
    titleSample: "ATERVES",
    jpSample: "アテルヴェス",
    kanji: "宵",
    displayFont: '"Syne", "Dela Gothic One", sans-serif',
    jpFont: '"Dela Gothic One", "Zen Kaku Gothic New", sans-serif',
    btnRadius: "0px",
    btnShadow: "2px 2px 0 var(--ink-primary)",
    btnBorder: "1.5px solid var(--ink-primary)",
    descEn: "Syne + Dela Gothic · 0px cuts & ink shadows",
    descJa: "極太ストリート書体・鋭角カットと版画影",
  },
  {
    id: "kyoto-mincho",
    code: "03",
    labelEn: "Kyoto Mincho",
    labelJa: "京都・明朝",
    titleSample: "Aterves",
    jpSample: "アテルヴェス",
    kanji: "間",
    displayFont: '"Cormorant Garamond", "Shippori Mincho", serif',
    jpFont: '"Shippori Mincho", "Yu Mincho", serif',
    btnRadius: "1px",
    btnShadow: "none",
    btnBorder: "3px double var(--accent)",
    descEn: "Cormorant + Shippori Mincho · double keisen",
    descJa: "明朝体セリフと二重罫線の文芸誌スタイル",
  },
  {
    id: "cyber-brutal",
    code: "04",
    labelEn: "Neo Blueprint",
    labelJa: "電脳・構造",
    titleSample: "[ATERVES]",
    jpSample: "アテルヴェス",
    kanji: "構",
    displayFont: '"DotGothic16", "JetBrains Mono", monospace',
    jpFont: '"DotGothic16", "JetBrains Mono", monospace',
    btnRadius: "0px",
    btnShadow: "none",
    btnBorder: "1px dashed var(--accent)",
    descEn: "DotGothic16 + Mono · dashed blueprint UI",
    descJa: "ドットゴシックと破線グリッドの電脳設計UI",
  },
];

export function AppearancePage({
  t,
  locale,
  onLocaleChange,
  city,
  homeComparisonCity,
  homeCurrencies,
  currency,
  dateFormat,
  onCityChange,
  onHomeComparisonCityChange,
  onHomeCurrenciesChange,
  onCurrencyChange,
  onDateFormatChange,
  bilingual,
  onBilingualChange,
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  fontSize,
  onFontSizeChange,
  jpStyle,
  onJpStyleChange,
  cursorMode,
  onCursorModeChange,
}: AppearancePageProps) {
  const orderedHomeCurrencies = normalizeCurrencyWatchlist([currency, ...homeCurrencies.filter((code) => code !== currency)]);
  const handleHomeCurrencySlotChange = (slot: number, nextCurrency: CurrencyPreference) => {
    if (slot === 0) {
      onCurrencyChange(nextCurrency);
      return;
    }
    const next = [...orderedHomeCurrencies];
    const previousSlot = next.indexOf(nextCurrency);
    const displaced = next[slot];
    next[slot] = nextCurrency;
    if (previousSlot >= 0) next[previousSlot] = displaced;
    onHomeCurrenciesChange(next);
  };
  const handlePrimaryCityChange = (nextCity: CityPreference) => {
    if (nextCity === homeComparisonCity) onHomeComparisonCityChange(city);
    onCityChange(nextCity);
  };
  const brandThemes = THEME_CATALOG.filter((item) => item.group === "brand");
  const secondaryThemes = THEME_CATALOG.filter((item) => item.group !== "brand");
  const isVesperBrand =
    theme === "vesper-basalt" || theme === "vesper-pearl" || theme === "system";

  const accents: { id: AccentMode; label: string }[] = [
    {
      id: "ember",
      label: isVesperBrand ? (locale === "ja" ? "青磁" : "CELADON") : t.accentEmber,
    },
    { id: "brass", label: t.accentBrass },
    { id: "mono", label: t.accentMono },
  ];

  const fontSizes: { id: FontSizeMode; label: string }[] = [
    { id: "small", label: t.fontSizeSmall },
    { id: "normal", label: t.fontSizeNormal },
    { id: "large", label: t.fontSizeLarge },
  ];

  const cursorOptions: { id: CursorMode; label: string }[] = [
    { id: "aterves", label: t.cursorAterves },
    { id: "aterves-large", label: t.cursorAtervesLarge },
    { id: "system", label: t.cursorSystem },
  ];

  return (
    <div className="space-y-9">
      {/* Theme Mode — Aterves Brand Pair + Studio Classics & System */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div
            className="text-[10px] tracking-[0.18em] uppercase"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.settingsTheme}
          </div>
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.12em]"
            style={{ color: "var(--ink-faint)" }}
          >
            {locale === "ja" ? "宵ブランド標準・クラシック切替" : "ATERVES BRAND DEFAULT · CLASSICS"}
          </span>
        </div>

        {/* Row 1: Aterves Signature Brand Pair (Vesper Basalt & Vesper Pearl) */}
        <div className="grid grid-cols-2 gap-3">
          {brandThemes.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onThemeChange(opt.id)}
                className="aterves-card p-3 border text-left transition-colors cursor-pointer space-y-2.5"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "var(--bg-surface)",
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                }}
              >
                <div
                  className="h-12 rounded-[2px] border flex items-end justify-between p-2"
                  style={{
                    background: opt.canvas,
                    borderColor: "var(--rule-strong)",
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-8 h-1.5 rounded-[1px]"
                      style={{ backgroundColor: opt.ink }}
                    />
                    <span
                      className="w-2.5 h-1.5 rounded-[1px]"
                      style={{ backgroundColor: opt.accent }}
                    />
                  </div>
                  <span
                    className="font-mono-tech text-[8.5px] tracking-[0.14em] uppercase opacity-75"
                    style={{ color: opt.ink }}
                  >
                    {opt.id === "vesper-basalt" ? "BRAND · DARK" : "BRAND · LIGHT"}
                  </span>
                </div>
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className="text-[12px] tracking-[0.08em]"
                      style={{
                        color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                        fontWeight: active ? 500 : 400,
                      }}
                    >
                      {locale === "ja" ? opt.labelJa : opt.labelEn}
                    </span>
                    <span
                      className="font-mono-tech text-[9.5px]"
                      style={{ color: active ? "var(--accent)" : "var(--ink-faint)" }}
                    >
                      {active ? "ACTIVE" : locale === "ja" ? opt.labelEn : opt.labelJa}
                    </span>
                  </div>
                  <div
                    className="text-[10.5px] font-light mt-0.5"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {locale === "ja" ? opt.noteJa : opt.noteEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Row 2: Studio Classics & System Sync */}
        <div className="grid grid-cols-3 gap-3">
          {secondaryThemes.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onThemeChange(opt.id)}
                className="aterves-card p-3 border text-left transition-colors cursor-pointer space-y-2.5"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "var(--bg-surface)",
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                }}
              >
                <div
                  className="h-10 rounded-[2px] border flex items-end p-2"
                  style={{
                    background: opt.canvas,
                    borderColor: "var(--rule)",
                  }}
                >
                  <div className="flex items-center gap-1">
                    <span
                      className="w-6 h-1 rounded-[1px]"
                      style={{ backgroundColor: opt.ink }}
                    />
                    <span
                      className="w-2 h-1 rounded-[1px]"
                      style={{ backgroundColor: opt.accent }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-baseline justify-between gap-1">
                    <span
                      className="text-[11.5px] tracking-[0.06em] truncate"
                      style={{
                        color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                        fontWeight: active ? 500 : 300,
                      }}
                    >
                      {locale === "ja" ? opt.labelJa : opt.labelEn}
                    </span>
                    {active && (
                      <span
                        className="font-mono-tech text-[9px] shrink-0"
                        style={{ color: "var(--accent)" }}
                      >
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <div
                    className="text-[10px] font-light mt-0.5 truncate"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {locale === "ja" ? opt.noteJa : opt.noteEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Accent Preset */}
      <section
        className="pt-8 border-t space-y-3.5"
        style={{ borderColor: "var(--rule)" }}
      >
        <div
          className="text-[10px] tracking-[0.18em] uppercase"
          style={{ color: "var(--ink-muted)" }}
        >
          {t.settingsAccent}
        </div>

        <div className="grid grid-cols-3 gap-3">
          {accents.map((opt) => {
            const active = accent === opt.id;
            const meta =
              opt.id === "ember" && isVesperBrand
                ? {
                    color: theme === "vesper-pearl" ? "#52785b" : "#a8c5ad",
                    descEn: "Pale celadon green",
                    descJa: "薄緑・青磁",
                  }
                : ACCENT_META[opt.id];
            return (
              <button
                key={opt.id}
                onClick={() => onAccentChange(opt.id)}
                className="p-3 rounded-[2px] border text-left transition-colors cursor-pointer space-y-2"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "var(--bg-surface)",
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: meta.color }}
                  />
                  {active && (
                    <span
                      className="font-mono-tech text-[9.5px]"
                      style={{ color: "var(--accent)" }}
                    >
                      ACTIVE
                    </span>
                  )}
                </div>
                <div>
                  <div
                    className="text-[11.5px] tracking-[0.1em]"
                    style={{
                      color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                      fontWeight: active ? 500 : 300,
                    }}
                  >
                    {opt.label}
                  </div>
                  <div
                    className="text-[10.5px] font-light"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {locale === "ja" ? meta.descJa : meta.descEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Font Size Preset */}
      <section className="pt-8 border-t border-rule space-y-3.5">
        <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted">
          {t.settingsFontSize}
        </div>

        <div className="grid grid-cols-3 gap-3">
          {fontSizes.map((opt) => {
            const active = fontSize === opt.id;
            const meta = FONT_SIZE_META[opt.id];
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onFontSizeChange(opt.id)}
                className="p-3 rounded-[2px] border text-left transition-colors cursor-pointer space-y-2"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "var(--bg-surface)",
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                }}
              >
                <div className="flex items-baseline justify-between h-6">
                  <span
                    className="font-light leading-none"
                    style={{
                      fontSize: `${meta.previewPx}px`,
                      color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                    }}
                  >
                    Aa
                  </span>
                  <span
                    className="font-mono-tech text-[9.5px]"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-faint)",
                    }}
                  >
                    {active ? "ACTIVE" : meta.scaleLabel}
                  </span>
                </div>
                <div>
                  <div
                    className="text-[11.5px] tracking-[0.1em]"
                    style={{
                      color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                      fontWeight: active ? 500 : 300,
                    }}
                  >
                    {opt.label}
                  </div>
                  <div className="text-[10.5px] font-light text-ink-muted">
                    {locale === "ja" ? meta.descJa : meta.descEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Cursor Mode */}
      <section className="pt-8 border-t border-rule space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted">
            {t.settingsCursor}
          </div>
          <span className="font-mono-tech text-[9.5px] text-ink-faint">
            {locale === "ja"
              ? "Win11 カーソル消失対策"
              : "SOFTWARE RENDERED · WIN11 FIX"}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3">
          {cursorOptions.map((opt) => {
            const active = cursorMode === opt.id;
            const meta = CURSOR_META[opt.id];
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onCursorModeChange(opt.id)}
                className="p-3 rounded-[2px] border text-left transition-colors cursor-pointer space-y-2"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "var(--bg-surface)",
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                }}
              >
                <div className="flex items-center justify-between h-6">
                  {opt.id === "system" ? (
                    <span
                      className="font-mono-tech text-[10px] px-1.5 py-0.5 rounded-[2px] border"
                      style={{
                        borderColor: "var(--rule-strong)",
                        color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                      }}
                    >
                      NATIVE
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <AtervesCursorGlyph
                        kind="default"
                        size={opt.id === "aterves-large" ? 20 : 16}
                      />
                      <AtervesCursorGlyph
                        kind="text"
                        size={opt.id === "aterves-large" ? 18 : 15}
                      />
                      <AtervesCursorGlyph
                        kind="pointer"
                        size={opt.id === "aterves-large" ? 20 : 16}
                      />
                    </div>
                  )}
                  <span
                    className="font-mono-tech text-[9.5px]"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-faint)",
                    }}
                  >
                    {active ? "ACTIVE" : meta.badge}
                  </span>
                </div>
                <div>
                  <div
                    className="text-[11.5px] tracking-[0.1em]"
                    style={{
                      color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                      fontWeight: active ? 500 : 300,
                    }}
                  >
                    {opt.label}
                  </div>
                  <div className="text-[10.5px] font-light text-ink-muted">
                    {locale === "ja" ? meta.descJa : meta.descEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Japanese Typography & Editorial Motif */}
      <section
        className="pt-8 border-t space-y-3.5"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center justify-between">
          <div
            className="aterves-title text-[10.5px]"
            style={{ color: "var(--ink-muted)" }}
          >
            {locale === "ja" ? "UIデザイン・日本語書体スタイル" : "UI Style & Japanese Typography"}
          </div>
          <span
            className="font-mono-tech text-[9.5px]"
            style={{ color: "var(--ink-faint)" }}
          >
            {locale === "ja" ? "タイトル・ボタン・枠線に反映" : "TITLES · BUTTONS · CARDS · ART"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {JP_STYLE_META.map((opt) => {
            const active = jpStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onJpStyleChange(opt.id)}
                className="aterves-card p-3 border text-left cursor-pointer space-y-2.5"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "var(--bg-surface)",
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                }}
              >
                <div
                  className="h-14 px-2.5 border flex items-center justify-between gap-2 overflow-hidden relative"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--rule)",
                    borderRadius: opt.btnRadius,
                  }}
                >
                  {/* Live mini specimen: Title font + JP font + styled mini button */}
                  <div className="min-w-0">
                    <div
                      className="text-[14px] leading-tight truncate"
                      style={{
                        fontFamily: opt.displayFont,
                        fontWeight: opt.id === "shibuya-street" ? 700 : 500,
                        fontStyle: opt.id === "kyoto-mincho" ? "italic" : "normal",
                        letterSpacing: opt.id === "cyber-brutal" ? "0.08em" : "0.04em",
                        color: "var(--ink-primary)",
                      }}
                    >
                      {opt.titleSample}
                    </div>
                    <div
                      className="text-[10px] tracking-[0.14em] mt-0.5 truncate"
                      style={{
                        fontFamily: opt.jpFont,
                        color: "var(--ink-muted)",
                      }}
                    >
                      {opt.jpSample}
                    </div>
                  </div>

                  {/* Mini button preview showing real button physics of each variant */}
                  <span
                    className="px-2 py-1 text-[9.5px] shrink-0"
                    style={{
                      fontFamily: opt.displayFont,
                      backgroundColor: active ? "var(--accent)" : "var(--bg-elevated)",
                      color: active ? "var(--accent-ink)" : "var(--ink-primary)",
                      borderRadius: opt.btnRadius,
                      border: opt.btnBorder,
                      boxShadow: opt.btnShadow,
                    }}
                  >
                    {opt.kanji}
                  </span>
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className="text-[12px]"
                      style={{
                        fontFamily: opt.displayFont,
                        color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                        fontWeight: active ? 600 : 400,
                      }}
                    >
                      {locale === "ja" ? opt.labelJa : opt.labelEn}
                    </span>
                    <span
                      className="text-[10px]"
                      style={{
                        fontFamily: opt.jpFont,
                        color: active ? "var(--accent)" : "var(--ink-faint)",
                      }}
                    >
                      {active ? "ACTIVE" : locale === "ja" ? opt.labelEn : opt.labelJa}
                    </span>
                  </div>
                  <div
                    className="text-[10.5px] font-light mt-0.5"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {locale === "ja" ? opt.descJa : opt.descEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Language & Bilingual Labels */}
      <section className="pt-8 border-t space-y-5" style={{ borderColor: "var(--rule)" }}>
        <div className="text-[10px] tracking-[0.18em] uppercase" style={{ color: "var(--ink-muted)" }}>
          Regional preferences
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-[11px] space-y-1" style={{ color: "var(--ink-secondary)" }}>
            Primary city / time zone
            <Dropdown<CityPreference> variant="field" size="md" value={city} options={REGIONAL_CITIES.map((option) => ({ value: option.id, label: `${option.name} / ${option.timezone}` }))} onChange={handlePrimaryCityChange} />
          </label>
          <label className="text-[11px] space-y-1" style={{ color: "var(--ink-secondary)" }}>
            Secondary city on Home
            <Dropdown<CityPreference> variant="field" size="md" value={homeComparisonCity} options={REGIONAL_CITIES.filter((option) => option.id !== city).map((option) => ({ value: option.id, label: `${option.name} / ${option.timezone}` }))} onChange={onHomeComparisonCityChange} />
          </label>
          {(["Primary currency · wallet default", "Second Home currency", "Third Home currency"] as const).map((label, slot) => (
            <label key={label} className="text-[11px] space-y-1" style={{ color: "var(--ink-secondary)" }}>
              {label}
              <Dropdown<CurrencyPreference> variant="field" size="md" value={orderedHomeCurrencies[slot]} options={REGIONAL_CURRENCIES.map((option) => ({ value: option.code, label: `${option.code} / ${option.name}`, disabled: slot > 0 && orderedHomeCurrencies.some((selected, index) => selected === option.code && index !== slot) }))} onChange={(value) => handleHomeCurrencySlotChange(slot, value)} />
            </label>
          ))}
          <label className="text-[11px] space-y-1" style={{ color: "var(--ink-secondary)" }}>
            Date format
            <Dropdown<"system" | "mdy" | "dmy" | "ymd"> variant="field" size="md" value={dateFormat} options={[{ value: "system", label: "Use city default" }, { value: "mdy", label: "MM/DD/YYYY" }, { value: "dmy", label: "DD/MM/YYYY" }, { value: "ymd", label: "YYYY-MM-DD" }]} onChange={onDateFormatChange} />
          </label>
        </div>
      </section>

      <section
        className="pt-8 border-t space-y-5"
        style={{ borderColor: "var(--rule)" }}
      >
        <div
          className="text-[10px] tracking-[0.18em] uppercase"
          style={{ color: "var(--ink-muted)" }}
        >
          {t.settingsLanguage}
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[13px] font-light" style={{ color: "var(--ink-primary)" }}>
              EN / 日本語
            </div>
            <div className="text-[11px] font-light" style={{ color: "var(--ink-muted)" }}>
              {locale === "ja" ? "インターフェース表示言語" : "Primary interface language"}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {(
              [
                { id: "en", label: "English" },
                { id: "ja", label: "日本語" },
              ] as const
            ).map((opt) => {
              const active = locale === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => onLocaleChange(opt.id)}
                  className="h-7 px-3 rounded-[2px] border text-[11.5px] transition-colors cursor-pointer"
                  style={{
                    borderColor: active ? "var(--ink-primary)" : "var(--rule)",
                    backgroundColor: active ? "var(--ink-primary)" : "var(--bg-surface)",
                    color: active ? "var(--bg-canvas)" : "var(--ink-secondary)",
                    fontWeight: active ? 400 : 300,
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[13px] font-light" style={{ color: "var(--ink-primary)" }}>
              {t.settingsBilingual}
            </div>
            <div className="text-[11px] font-light" style={{ color: "var(--ink-muted)" }}>
              {t.settingsBilingualDesc}
            </div>
          </div>
          <button
            onClick={() => onBilingualChange(!bilingual)}
            className="h-7 px-3 rounded-[2px] border font-mono-tech text-[10.5px] tracking-[0.1em] transition-colors cursor-pointer"
            style={{
              borderColor: bilingual ? "var(--accent)" : "var(--rule)",
              backgroundColor: bilingual ? "var(--accent-soft)" : "var(--bg-surface)",
              color: bilingual ? "var(--accent)" : "var(--ink-muted)",
            }}
          >
            {bilingual ? "ON" : "OFF"}
          </button>
        </div>
      </section>
    </div>
  );
}
