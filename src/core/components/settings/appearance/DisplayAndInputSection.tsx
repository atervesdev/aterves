import type { Dictionary, Locale } from "../../../i18n";
import type { CursorMode, FontSizeMode } from "../../../theme";
import { AtervesCursorGlyph } from "../../AtervesCursor";
import {
  SettingRow,
  SettingSection,
  SettingSegment,
  SettingSwitch,
} from "../SettingsPrimitives";
import { CURSOR_META, FONT_SIZE_META } from "./appearanceHelpers";

interface DisplayAndInputSectionProps {
  t: Dictionary;
  locale: Locale;
  fontSize: FontSizeMode;
  onFontSizeChange: (size: FontSizeMode) => void;
  cursorMode: CursorMode;
  onCursorModeChange: (mode: CursorMode) => void;
  backgroundTexture: boolean;
  onBackgroundTextureChange: (enabled: boolean) => void;
}

export function DisplayAndInputSection({
  t,
  locale,
  fontSize,
  onFontSizeChange,
  cursorMode,
  onCursorModeChange,
  backgroundTexture,
  onBackgroundTextureChange,
}: DisplayAndInputSectionProps) {
  const activeFontMeta = FONT_SIZE_META[fontSize];
  const activeCursorMeta = CURSOR_META[cursorMode];

  return (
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

        <SettingRow
          label={
            locale === "ja"
              ? "背景テクスチャ・粒子オーバーレイ"
              : "Background Texture & Grain"
          }
          description={
            locale === "ja"
              ? "画面全体に微細なフィルム・紙質の粒子テクスチャを表示します。"
              : "Show subtle analog paper/film grain overlay across the workspace."
          }
          control={
            <SettingSwitch
              checked={backgroundTexture}
              onChange={onBackgroundTextureChange}
              ariaLabel={
                locale === "ja"
                  ? "背景テクスチャ・粒子オーバーレイ"
                  : "Background Texture & Grain"
              }
            />
          }
        />
      </SettingSection>
    </div>
  );
}
