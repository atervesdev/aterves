import { Check } from "lucide-react";
import type { Dictionary, Locale } from "../../../i18n";
import { TYPOGRAPHY_META } from "../../../typographyMeta";
import {
  resolveEffectiveTheme,
  THEME_CATALOG,
  type AccentMode,
  type ThemeMode,
  type TypographyMode,
} from "../../../theme";
import { SettingRow, SettingSection } from "../SettingsPrimitives";
import {
  formatAccentLabel,
  getAccentMetaForTheme,
} from "./appearanceHelpers";

interface ThemeAndStyleSectionProps {
  t: Dictionary;
  locale: Locale;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  accent: AccentMode;
  onAccentChange: (accent: AccentMode) => void;
  typography: TypographyMode;
  onTypographyChange: (typography: TypographyMode) => void;
}

export function ThemeAndStyleSection({
  t,
  locale,
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  typography,
  onTypographyChange,
}: ThemeAndStyleSectionProps) {
  const brandThemes = THEME_CATALOG.filter((item) => item.group === "brand");
  const secondaryThemes = THEME_CATALOG.filter(
    (item) => item.group !== "brand"
  );
  const isDark = resolveEffectiveTheme(theme) === "dark";

  const accents: { id: AccentMode; label: string }[] = [
    { id: "celadon", label: formatAccentLabel(t.accentCeladon, locale) },
    { id: "ember", label: formatAccentLabel(t.accentEmber, locale) },
    { id: "amber", label: formatAccentLabel(t.accentAmber, locale) },
    { id: "mono", label: formatAccentLabel(t.accentMono, locale) },
  ];

  const activeAccentMeta = getAccentMetaForTheme(accent, isDark);

  return (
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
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
            locale === "ja" ? activeAccentMeta.descJa : activeAccentMeta.descEn
          }
          control={
            <div className="flex items-center justify-end gap-1.5 flex-wrap">
              {accents.map((opt) => {
                const active = accent === opt.id;
                const meta = getAccentMetaForTheme(opt.id, isDark);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onAccentChange(opt.id)}
                    className="h-7 px-2.5 border flex items-center gap-1.5 text-[11.5px] transition-colors cursor-pointer"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: active ? "var(--accent)" : "var(--rule)",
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

      {/* Typography */}
      <SettingSection
        title={locale === "ja" ? "書体スタイル" : "Typography"}
        description={
          locale === "ja"
            ? "見出しとUI全体に使用する書体ペアを選択します。"
            : "Choose the display and interface font pairing across Aterves."
        }
        padded
        bodyClassName="p-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {TYPOGRAPHY_META.map((opt) => {
            const active = typography === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onTypographyChange(opt.id)}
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
                    borderRadius: "var(--ui-radius, 2px)",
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
                    className="px-1.5 py-0.5 text-[9.5px] shrink-0 border"
                    style={{
                      fontFamily: opt.displayFont,
                      backgroundColor: active
                        ? "var(--accent)"
                        : "var(--bg-elevated)",
                      color: active
                        ? "var(--accent-ink)"
                        : "var(--ink-primary)",
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: active
                        ? "var(--accent)"
                        : "var(--rule-strong)",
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
  );
}
