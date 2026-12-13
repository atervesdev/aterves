import type { Dictionary, Locale } from "../../i18n";
import type { AccentMode, FontSizeMode, ThemeMode } from "../../theme";

interface AppearancePageProps {
  t: Dictionary;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  bilingual: boolean;
  onBilingualChange: (bilingual: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  accent: AccentMode;
  onAccentChange: (accent: AccentMode) => void;
  fontSize: FontSizeMode;
  onFontSizeChange: (size: FontSizeMode) => void;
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

const THEME_PREVIEW: Record<
  ThemeMode,
  { canvas: string; surface: string; ink: string; noteEn: string; noteJa: string }
> = {
  light: {
    canvas: "#F3F1EC",
    surface: "#EAE7E0",
    ink: "#171716",
    noteEn: "Zine paper & ash",
    noteJa: "紙面・白灰",
  },
  dark: {
    canvas: "#111110",
    surface: "#171716",
    ink: "#E8E5DE",
    noteEn: "Quiet bar & smoke",
    noteJa: "静夜・煙",
  },
  system: {
    canvas: "linear-gradient(135deg, #F3F1EC 50%, #111110 50%)",
    surface: "#848078",
    ink: "#D64B3A",
    noteEn: "Follow OS preference",
    noteJa: "OS設定に連動",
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

export function AppearancePage({
  t,
  locale,
  onLocaleChange,
  bilingual,
  onBilingualChange,
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  fontSize,
  onFontSizeChange,
}: AppearancePageProps) {
  const themes: { id: ThemeMode; label: string }[] = [
    { id: "light", label: t.themeLight },
    { id: "dark", label: t.themeDark },
    { id: "system", label: t.themeSystem },
  ];

  const accents: { id: AccentMode; label: string }[] = [
    { id: "ember", label: t.accentEmber },
    { id: "brass", label: t.accentBrass },
    { id: "mono", label: t.accentMono },
  ];

  const fontSizes: { id: FontSizeMode; label: string }[] = [
    { id: "small", label: t.fontSizeSmall },
    { id: "normal", label: t.fontSizeNormal },
    { id: "large", label: t.fontSizeLarge },
  ];

  return (
    <div className="space-y-9">
      {/* Theme Mode */}
      <section className="space-y-3.5">
        <div
          className="text-[10px] tracking-[0.18em] uppercase"
          style={{ color: "var(--ink-muted)" }}
        >
          {t.settingsTheme}
        </div>

        <div className="grid grid-cols-3 gap-3">
          {themes.map((opt) => {
            const active = theme === opt.id;
            const preview = THEME_PREVIEW[opt.id];
            return (
              <button
                key={opt.id}
                onClick={() => onThemeChange(opt.id)}
                className="p-3 rounded-[2px] border text-left transition-colors cursor-pointer space-y-2.5"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "var(--bg-surface)",
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                }}
              >
                <div
                  className="h-11 rounded-[2px] border flex items-end p-2"
                  style={{
                    background: preview.canvas,
                    borderColor: "var(--rule)",
                  }}
                >
                  <span
                    className="w-6 h-1 rounded-[1px]"
                    style={{ backgroundColor: preview.ink }}
                  />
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
                    {locale === "ja" ? preview.noteJa : preview.noteEn}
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
            const meta = ACCENT_META[opt.id];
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

      {/* Language & Bilingual Labels */}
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
