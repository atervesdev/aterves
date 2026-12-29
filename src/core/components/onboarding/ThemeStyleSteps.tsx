import { Check } from "lucide-react";
import type { Locale } from "../../i18n";
import { TYPOGRAPHY_META } from "../../typographyMeta";
import { THEME_CATALOG, type ThemeMode, type TypographyMode } from "../../theme";

interface ThemeStepProps {
  locale: Locale;
  theme: ThemeMode;
  backgroundTexture: boolean;
  onThemeChange: (theme: ThemeMode) => void;
  onBackgroundTextureChange: (enabled: boolean) => void;
}

export function ThemeStep({
  locale,
  theme,
  backgroundTexture,
  onThemeChange,
  onBackgroundTextureChange,
}: ThemeStepProps) {
  return (
    <div className="grid grid-cols-1 gap-2">
      {THEME_CATALOG.map((opt) => {
        const selected = theme === opt.id;
        const badge =
          opt.id === "vesper-basalt"
            ? locale === "ja"
              ? "標準"
              : "Brand Default"
            : opt.id === "vesper-pearl"
            ? locale === "ja"
              ? "ブランド明"
              : "Brand Light"
            : opt.id === "obsidian-smoke"
            ? locale === "ja"
              ? "クラシック暗"
              : "Classic Dark"
            : opt.id === "alabaster-paper"
            ? locale === "ja"
              ? "クラシック明"
              : "Classic Light"
            : null;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onThemeChange(opt.id)}
            className="aterves-card group w-full min-h-[76px] p-3 border text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer flex items-center gap-3.5"
            style={{
              borderColor: selected ? "var(--accent)" : "var(--rule-strong)",
              backgroundColor: selected
                ? "var(--accent-soft)"
                : "var(--bg-surface)",
            }}
          >
            <div
              className="w-[74px] h-[48px] shrink-0 rounded-[2px] border flex flex-col justify-between p-1.5 overflow-hidden"
              style={{
                background: opt.canvas,
                borderColor: "var(--rule-strong)",
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="w-7 h-1.5 rounded-[1px]"
                  style={{ backgroundColor: opt.ink }}
                />
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: opt.accent }}
                />
              </div>
              <div className="flex items-center gap-1">
                <span
                  className="h-2.5 flex-1 rounded-[1px] border"
                  style={{
                    backgroundColor: opt.surface,
                    borderColor: "rgba(128,128,128,0.22)",
                  }}
                />
                <span
                  className="w-4 h-2.5 rounded-[1px]"
                  style={{ backgroundColor: opt.accent }}
                />
              </div>
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="text-[14px] font-light"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {locale === "ja" ? opt.labelJa : opt.labelEn}
                </span>
                {badge && (
                  <span
                    className="font-mono-tech text-[9px] uppercase tracking-[0.08em] px-1.5 py-[1px] rounded-[2px]"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      color: selected ? "var(--accent)" : "var(--ink-faint)",
                    }}
                  >
                    {badge}
                  </span>
                )}
              </div>
              <div
                className="mt-1 text-[10px] font-mono-tech truncate"
                style={{ color: "var(--ink-muted)" }}
              >
                {locale === "ja" ? opt.noteJa : opt.noteEn}
              </div>
            </div>

            <span
              className="w-4 h-4 rounded-full border flex items-center justify-center shrink-0"
              style={{
                borderColor: selected ? "var(--accent)" : "var(--rule-strong)",
              }}
            >
              {selected && (
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: "var(--accent)" }}
                />
              )}
            </span>
          </button>
        );
      })}

      <button
        type="button"
        onClick={() => onBackgroundTextureChange(!backgroundTexture)}
        className="aterves-card w-full mt-2 p-3.5 border flex items-center justify-between gap-4 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
        style={{
          borderColor: backgroundTexture
            ? "var(--accent)"
            : "var(--rule-strong)",
          backgroundColor: backgroundTexture
            ? "var(--accent-soft)"
            : "var(--bg-surface)",
        }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="text-[13.5px] font-light"
              style={{ color: "var(--ink-primary)" }}
            >
              {locale === "ja"
                ? "背景テクスチャ・粒子オーバーレイ"
                : "Background Texture & Grain"}
            </span>
            <span
              className="font-mono-tech text-[9px] uppercase tracking-[0.1em] px-1.5 py-[1px] rounded-[2px]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                color: backgroundTexture
                  ? "var(--accent)"
                  : "var(--ink-faint)",
              }}
            >
              {backgroundTexture ? "ON" : "OFF"}
            </span>
          </div>
          <div
            className="mt-1 text-[11px] font-light"
            style={{ color: "var(--ink-muted)" }}
          >
            {locale === "ja"
              ? "画面全体に微細なフィルム・紙質の粒子テクスチャを表示します。"
              : "Show subtle analog paper/film grain overlay across the workspace."}
          </div>
        </div>
        <span
          className="w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0"
          style={{
            backgroundColor: backgroundTexture
              ? "var(--accent)"
              : "var(--rule-strong)",
            justifyContent: backgroundTexture ? "flex-end" : "flex-start",
          }}
        >
          <span
            className="w-4 h-4 rounded-full"
            style={{ backgroundColor: "var(--bg-canvas)" }}
          />
        </span>
      </button>
    </div>
  );
}

interface StyleStepProps {
  locale: Locale;
  typography: TypographyMode;
  onTypographyChange: (typography: TypographyMode) => void;
}

export function StyleStep({
  locale,
  typography,
  onTypographyChange,
}: StyleStepProps) {
  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {TYPOGRAPHY_META.map((opt) => {
          const active = typography === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onTypographyChange(opt.id)}
              className="p-2.5 border text-left transition-colors cursor-pointer space-y-1.5 hover:bg-[var(--bg-hover)]"
              style={{
                borderRadius: "var(--ui-card-radius, 2px)",
                backgroundColor: active
                  ? "var(--accent-soft)"
                  : "var(--bg-surface)",
                borderColor: active ? "var(--accent)" : "var(--rule-strong)",
              }}
            >
              <div
                className="h-10 px-2.5 border flex items-center justify-between gap-2 overflow-hidden"
                style={{
                  backgroundColor: "var(--bg-canvas)",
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
                    color: active ? "var(--accent-ink)" : "var(--ink-primary)",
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
                  className="text-[10px] font-light mt-0.5 truncate"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {locale === "ja" ? opt.descJa : opt.descEn}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
