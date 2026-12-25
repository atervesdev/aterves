import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import type { Dictionary, Locale } from "../../i18n";
import {
  resolveEffectiveTheme,
  THEME_CATALOG,
  type AccentMode,
  type CursorMode,
  type FontSizeMode,
  type JpStyleMode,
  type ThemeMode,
} from "../../theme";
import { AtervesCursorGlyph } from "../AtervesCursor";
import { Dropdown } from "../../ui";
import {
  normalizeCurrencyWatchlist,
  REGIONAL_CITIES,
  REGIONAL_CURRENCIES,
  type CityPreference,
  type CurrencyPreference,
} from "../../regional";
import type { RequestedSubTab } from "../SettingsView";
import {
  SettingRow,
  SettingSection,
  SettingSegment,
  SettingsSubTabs,
  SettingSwitch,
} from "./SettingsPrimitives";

type AppearanceSubTab = "theme" | "display" | "region";

interface AppearancePageProps {
  t: Dictionary;
  locale: Locale;
  requestedSubTab?: RequestedSubTab;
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
  brass: {
    colorLight: "#9c7844",
    colorDark: "#cfb07c",
    descEn: "Aged brass & amber",
    descJa: "真鍮・琥珀",
  },
  mono: {
    colorLight: "#525256",
    colorDark: "#d4d4d8",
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
    descEn: "Space Grotesk + Zen Kaku · crisp hairlines",
    descJa: "端正なジオメトリック書体と建築的極細罫線",
  },
  {
    id: "shibuya-street",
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
  requestedSubTab,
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
  const [subTab, setSubTab] = useState<AppearanceSubTab>("theme");

  useEffect(() => {
    if (
      requestedSubTab?.tab === "theme" ||
      requestedSubTab?.tab === "display" ||
      requestedSubTab?.tab === "region"
    ) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);

  const orderedHomeCurrencies = normalizeCurrencyWatchlist([
    currency,
    ...homeCurrencies.filter((code) => code !== currency),
  ]);

  const handleHomeCurrencySlotChange = (
    slot: number,
    nextCurrency: CurrencyPreference
  ) => {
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
  const secondaryThemes = THEME_CATALOG.filter(
    (item) => item.group !== "brand"
  );
  const isDark = resolveEffectiveTheme(theme) === "dark";

  const formatAccentLabel = (raw: string) =>
    locale === "ja"
      ? raw
      : raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();

  const accents: { id: AccentMode; label: string }[] = [
    { id: "celadon", label: formatAccentLabel(t.accentCeladon) },
    { id: "ember", label: formatAccentLabel(t.accentEmber) },
    { id: "brass", label: formatAccentLabel(t.accentBrass) },
    { id: "mono", label: formatAccentLabel(t.accentMono) },
  ];

  const getAccentMeta = (id: AccentMode) => {
    const meta = ACCENT_META[id];
    return {
      color: isDark ? meta.colorDark : meta.colorLight,
      descEn: meta.descEn,
      descJa: meta.descJa,
    };
  };

  const activeAccentMeta = getAccentMeta(accent);
  const activeFontMeta = FONT_SIZE_META[fontSize];
  const activeCursorMeta = CURSOR_META[cursorMode];

  return (
    <div>
      <SettingsSubTabs<AppearanceSubTab>
        activeTab={subTab}
        onChange={setSubTab}
        tabs={[
          {
            id: "theme",
            label: locale === "ja" ? "テーマとスタイル" : "Theme & Style",
          },
          {
            id: "display",
            label: locale === "ja" ? "表示と入力" : "Display & Input",
          },
          {
            id: "region",
            label: locale === "ja" ? "言語と地域" : "Language & Region",
          },
        ]}
      />

      {subTab === "theme" && (
        <div className="space-y-4">
          {/* Palette + Accent unified section */}
          <SettingSection
            title={t.settingsTheme}
            description={
              locale === "ja"
                ? "宵ブランド標準テーマとクラシック配色を切り替えます。"
                : "Choose between Aterves brand palettes, studio classics, or OS sync."
            }
          >
            <div className="p-3 space-y-2.5">
              {/* Row 1: Brand Pair */}
              <div className="grid grid-cols-2 gap-2.5">
                {brandThemes.map((opt) => {
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onThemeChange(opt.id)}
                      className="p-2 border text-left transition-colors cursor-pointer space-y-1.5 hover:bg-[var(--bg-hover)]"
                      style={{
                        borderRadius: "var(--ui-card-radius, 2px)",
                        backgroundColor: active
                          ? "var(--bg-active)"
                          : "var(--bg-canvas)",
                        borderColor: active ? "var(--accent)" : "var(--rule)",
                      }}
                    >
                      <div
                        className="h-8 rounded-[2px] border flex items-end justify-between p-1.5"
                        style={{
                          background: opt.canvas,
                          borderColor: "var(--rule)",
                        }}
                      >
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <span
                            className="w-7 h-1.5 rounded-[1px]"
                            style={{ backgroundColor: opt.ink }}
                          />
                          <span
                            className="w-2.5 h-1.5 rounded-[1px]"
                            style={{ backgroundColor: opt.accent }}
                          />
                        </div>
                        {active && (
                          <span
                            className="w-4 h-4 rounded-full flex items-center justify-center"
                            style={{
                              backgroundColor: opt.accent,
                              color: opt.id === "vesper-pearl" ? "#fff" : "#161412",
                            }}
                          >
                            <Check className="w-2.5 h-2.5 stroke-[2.4]" />
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className="text-[12px] truncate"
                          style={{
                            color: active
                              ? "var(--ink-primary)"
                              : "var(--ink-secondary)",
                            fontWeight: active ? 500 : 400,
                          }}
                        >
                          {locale === "ja" ? opt.labelJa : opt.labelEn}
                        </span>
                        <span
                          className="text-[10.5px] font-light truncate"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {locale === "ja" ? opt.noteJa : opt.noteEn}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Row 2: Classics & System */}
              <div className="grid grid-cols-3 gap-2.5">
                {secondaryThemes.map((opt) => {
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onThemeChange(opt.id)}
                      className="p-2 border text-left transition-colors cursor-pointer space-y-1.5 hover:bg-[var(--bg-hover)]"
                      style={{
                        borderRadius: "var(--ui-card-radius, 2px)",
                        backgroundColor: active
                          ? "var(--bg-active)"
                          : "var(--bg-canvas)",
                        borderColor: active ? "var(--accent)" : "var(--rule)",
                      }}
                    >
                      <div
                        className="h-7 rounded-[2px] border flex items-end justify-between p-1.5"
                        style={{
                          background: opt.canvas,
                          borderColor: "var(--rule)",
                        }}
                      >
                        <div className="flex items-center gap-1">
                          <span
                            className="w-5 h-1 rounded-[1px]"
                            style={{ backgroundColor: opt.ink }}
                          />
                          <span
                            className="w-2 h-1 rounded-[1px]"
                            style={{ backgroundColor: opt.accent }}
                          />
                        </div>
                        {active && (
                          <Check
                            className="w-3 h-3 stroke-[2.2]"
                            style={{ color: opt.accent }}
                          />
                        )}
                      </div>
                      <div>
                        <div
                          className="text-[11.5px] truncate"
                          style={{
                            color: active
                              ? "var(--ink-primary)"
                              : "var(--ink-secondary)",
                            fontWeight: active ? 500 : 350,
                          }}
                        >
                          {locale === "ja" ? opt.labelJa : opt.labelEn}
                        </div>
                        <div
                          className="text-[10px] font-light truncate mt-0.5"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {locale === "ja" ? opt.noteJa : opt.noteEn}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inline Accent Row */}
            <SettingRow
              label={t.settingsAccent}
              description={
                locale === "ja"
                  ? activeAccentMeta.descJa
                  : activeAccentMeta.descEn
              }
              control={
                <div className="flex items-center justify-end gap-1.5 flex-wrap">
                  {accents.map((opt) => {
                    const active = accent === opt.id;
                    const meta = getAccentMeta(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onAccentChange(opt.id)}
                        className="h-7 px-2.5 border flex items-center gap-1.5 text-[11.5px] transition-colors cursor-pointer"
                        style={{
                          borderRadius: "var(--ui-radius, 2px)",
                          borderColor: active
                            ? "var(--accent)"
                            : "var(--rule)",
                          backgroundColor: active
                            ? "var(--bg-active)"
                            : "var(--bg-canvas)",
                          color: active
                            ? "var(--ink-primary)"
                            : "var(--ink-secondary)",
                          fontWeight: active ? 450 : 350,
                        }}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              }
            />
          </SettingSection>

          {/* UI Style & Japanese Typography */}
          <SettingSection
            title={
              locale === "ja"
                ? "UIデザイン・日本語書体スタイル"
                : "UI Style & Typography"
            }
            description={
              locale === "ja"
                ? "タイトル・ボタン・枠線・装飾の表現スタイルを選択します。"
                : "Shapes display fonts, border motifs, and editorial button feel."
            }
            padded
            bodyClassName="p-3"
          >
            <div className="grid grid-cols-2 gap-2.5">
              {JP_STYLE_META.map((opt) => {
                const active = jpStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onJpStyleChange(opt.id)}
                    className="p-2 border text-left transition-colors cursor-pointer space-y-1.5 hover:bg-[var(--bg-hover)]"
                    style={{
                      borderRadius: "var(--ui-card-radius, 2px)",
                      backgroundColor: active
                        ? "var(--bg-active)"
                        : "var(--bg-canvas)",
                      borderColor: active ? "var(--accent)" : "var(--rule)",
                    }}
                  >
                    <div
                      className="h-10 px-2.5 border flex items-center justify-between gap-2 overflow-hidden"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--rule)",
                        borderRadius: opt.btnRadius,
                      }}
                    >
                      <div className="min-w-0">
                        <div
                          className="text-[13px] leading-tight truncate"
                          style={{
                            fontFamily: opt.displayFont,
                            fontWeight: opt.id === "shibuya-street" ? 700 : 500,
                            fontStyle:
                              opt.id === "kyoto-mincho" ? "italic" : "normal",
                            letterSpacing:
                              opt.id === "cyber-brutal" ? "0.08em" : "0.04em",
                            color: "var(--ink-primary)",
                          }}
                        >
                          {opt.titleSample}
                        </div>
                        <div
                          className="text-[9.5px] tracking-[0.12em] mt-0.5 truncate"
                          style={{
                            fontFamily: opt.jpFont,
                            color: "var(--ink-muted)",
                          }}
                        >
                          {opt.jpSample}
                        </div>
                      </div>

                      <span
                        className="px-1.5 py-0.5 text-[9.5px] shrink-0"
                        style={{
                          fontFamily: opt.displayFont,
                          backgroundColor: active
                            ? "var(--accent)"
                            : "var(--bg-elevated)",
                          color: active
                            ? "var(--accent-ink)"
                            : "var(--ink-primary)",
                          borderRadius: opt.btnRadius,
                          border: opt.btnBorder,
                          boxShadow: opt.btnShadow,
                        }}
                      >
                        {opt.kanji}
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[12px] truncate"
                          style={{
                            fontFamily: opt.displayFont,
                            color: active
                              ? "var(--ink-primary)"
                              : "var(--ink-secondary)",
                            fontWeight: active ? 600 : 400,
                          }}
                        >
                          {locale === "ja" ? opt.labelJa : opt.labelEn}
                        </span>
                        {active && (
                          <Check
                            className="w-3.5 h-3.5 stroke-[2] shrink-0"
                            style={{ color: "var(--accent)" }}
                          />
                        )}
                      </div>
                      <div
                        className="text-[10.5px] font-light mt-0.5 truncate"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {locale === "ja" ? opt.descJa : opt.descEn}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </SettingSection>
        </div>
      )}

      {subTab === "display" && (
        <div className="space-y-6">
          <SettingSection
            title={locale === "ja" ? "表示とカーソル" : "Display & Pointer"}
            description={
              locale === "ja"
                ? "文字のスケールとソフトウェアカーソルの動作を調整します。"
                : "Adjust UI reading scale and pointer rendering."
            }
          >
            <SettingRow
              label={t.settingsFontSize}
              description={`${
                locale === "ja" ? activeFontMeta.descJa : activeFontMeta.descEn
              } · ${activeFontMeta.scaleLabel}`}
              control={
                <div className="flex items-center gap-3">
                  <span
                    className="w-8 h-7 rounded-[2px] border flex items-center justify-center font-light"
                    style={{
                      fontSize: `${activeFontMeta.previewPx}px`,
                      borderColor: "var(--rule)",
                      backgroundColor: "var(--bg-canvas)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    Aa
                  </span>
                  <SettingSegment<FontSizeMode>
                    value={fontSize}
                    onChange={onFontSizeChange}
                    options={[
                      { value: "small", label: t.fontSizeSmall },
                      { value: "normal", label: t.fontSizeNormal },
                      { value: "large", label: t.fontSizeLarge },
                    ]}
                  />
                </div>
              }
            />

            <SettingRow
              label={t.settingsCursor}
              description={
                locale === "ja"
                  ? `${activeCursorMeta.descJa}（Win11カーソル消失対策）`
                  : `${activeCursorMeta.descEn} · Prevents Windows 11 cursor disappearance.`
              }
              control={
                <div className="flex items-center gap-3">
                  <div
                    className="h-7 px-2 rounded-[2px] border flex items-center gap-1.5"
                    style={{
                      borderColor: "var(--rule)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    {cursorMode === "system" ? (
                      <span
                        className="font-mono-tech text-[10px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        OS
                      </span>
                    ) : (
                      <>
                        <AtervesCursorGlyph
                          kind="default"
                          size={cursorMode === "aterves-large" ? 18 : 15}
                        />
                        <AtervesCursorGlyph
                          kind="text"
                          size={cursorMode === "aterves-large" ? 16 : 14}
                        />
                        <AtervesCursorGlyph
                          kind="pointer"
                          size={cursorMode === "aterves-large" ? 18 : 15}
                        />
                      </>
                    )}
                  </div>
                  <SettingSegment<CursorMode>
                    value={cursorMode}
                    onChange={onCursorModeChange}
                    options={[
                      { value: "aterves", label: t.cursorAterves },
                      { value: "aterves-large", label: t.cursorAtervesLarge },
                      { value: "system", label: t.cursorSystem },
                    ]}
                  />
                </div>
              }
            />
          </SettingSection>
        </div>
      )}

      {subTab === "region" && (
        <div className="space-y-6">
          <SettingSection title={t.settingsLanguage}>
            <SettingRow
              label={locale === "ja" ? "表示言語" : "Interface language"}
              description={
                locale === "ja"
                  ? "メニューや見出しの基本言語を選択します。"
                  : "Primary language for navigation, labels, and dialogs."
              }
              control={
                <SettingSegment<Locale>
                  value={locale}
                  onChange={onLocaleChange}
                  options={[
                    { value: "en", label: "English" },
                    { value: "ja", label: "日本語" },
                  ]}
                />
              }
            />

            <SettingRow
              label={t.settingsBilingual}
              description={t.settingsBilingualDesc}
              control={
                <SettingSwitch
                  checked={bilingual}
                  onChange={onBilingualChange}
                  ariaLabel={t.settingsBilingual}
                />
              }
            />
          </SettingSection>

          <SettingSection
            title={locale === "ja" ? "地域・時刻・通貨" : "Regional & Home"}
            description={
              locale === "ja"
                ? "ホーム画面の時計・為替・日付形式とウォレット既定通貨を設定します。"
                : "Controls Home clocks, currency watchlist, wallet default, and date display."
            }
          >
            <SettingRow
              label="Primary city / time zone"
              description="Main local clock and default date convention."
              control={
                <Dropdown<CityPreference>
                  variant="field"
                  size="sm"
                  className="w-[240px]"
                  value={city}
                  options={REGIONAL_CITIES.map((option) => ({
                    value: option.id,
                    label: `${option.name} / ${option.timezone}`,
                  }))}
                  onChange={handlePrimaryCityChange}
                />
              }
            />

            <SettingRow
              label="Secondary city on Home"
              description="Comparison clock displayed beside your primary city."
              control={
                <Dropdown<CityPreference>
                  variant="field"
                  size="sm"
                  className="w-[240px]"
                  value={homeComparisonCity}
                  options={REGIONAL_CITIES.filter(
                    (option) => option.id !== city
                  ).map((option) => ({
                    value: option.id,
                    label: `${option.name} / ${option.timezone}`,
                  }))}
                  onChange={onHomeComparisonCityChange}
                />
              }
            />

            <SettingRow
              label="Date format"
              description="Applies across lists, notes, and ledger views."
              control={
                <SettingSegment<"system" | "mdy" | "dmy" | "ymd">
                  value={dateFormat}
                  onChange={onDateFormatChange}
                  size="xs"
                  options={[
                    { value: "system", label: "City default" },
                    { value: "mdy", label: "MM/DD/YYYY" },
                    { value: "dmy", label: "DD/MM/YYYY" },
                    { value: "ymd", label: "YYYY-MM-DD" },
                  ]}
                />
              }
            />

            <SettingRow
              label="Primary currency"
              description="Wallet and Expense Ledger default currency."
              control={
                <Dropdown<CurrencyPreference>
                  variant="field"
                  size="sm"
                  className="w-[240px]"
                  value={orderedHomeCurrencies[0]}
                  options={REGIONAL_CURRENCIES.map((option) => ({
                    value: option.code,
                    label: `${option.code} / ${option.name}`,
                  }))}
                  onChange={(value) => handleHomeCurrencySlotChange(0, value)}
                />
              }
            />

            <SettingRow
              label="Home currency watchlist"
              description="Second and third currencies tracked on the Home dashboard."
              control={
                <div className="flex items-center gap-2">
                  {([1, 2] as const).map((slot) => (
                    <Dropdown<CurrencyPreference>
                      key={slot}
                      variant="field"
                      size="sm"
                      className="w-[152px]"
                      value={orderedHomeCurrencies[slot]}
                      options={REGIONAL_CURRENCIES.map((option) => ({
                        value: option.code,
                        label: `${option.code} / ${option.name}`,
                        disabled: orderedHomeCurrencies.some(
                          (selected, index) =>
                            selected === option.code && index !== slot
                        ),
                      }))}
                      onChange={(value) =>
                        handleHomeCurrencySlotChange(slot, value)
                      }
                    />
                  ))}
                </div>
              }
            />
          </SettingSection>
        </div>
      )}
    </div>
  );
}
