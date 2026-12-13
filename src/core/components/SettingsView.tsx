import { useEffect, useState } from "react";
import { ArrowLeft, FolderOpen } from "lucide-react";
import type { AccentMode, ThemeMode } from "../theme";
import type { Dictionary, Locale } from "../i18n";
import { getSubLabel } from "../i18n";
import { checkMediaTools, type MediaToolsStatus } from "../../modules/media/api";
import { savePreference } from "../../modules/preferences/api";

interface SettingsViewProps {
  t: Dictionary;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  bilingual: boolean;
  onBilingualChange: (bilingual: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  accent: AccentMode;
  onAccentChange: (accent: AccentMode) => void;
  ffmpegPath: string;
  onFfmpegPathChange: (val: string) => void;
  ffprobePath: string;
  onFfprobePathChange: (val: string) => void;
  onBack: () => void;
  onOpenOnboarding: () => void;
}

const ACCENT_SWATCHES: Record<AccentMode, string> = {
  ember: "#d93829",
  brass: "#9c7844",
  mono: "#525256",
};

export function SettingsView({
  t,
  locale,
  onLocaleChange,
  bilingual,
  onBilingualChange,
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  ffmpegPath,
  onFfmpegPathChange,
  ffprobePath,
  onFfprobePathChange,
  onBack,
  onOpenOnboarding,
}: SettingsViewProps) {
  const [toolsStatus, setToolsStatus] = useState<MediaToolsStatus | null>(null);

  useEffect(() => {
    void checkMediaTools().then(setToolsStatus).catch(console.error);
  }, [ffmpegPath, ffprobePath]);

  const titleSub = getSubLabel("settingsTitle", locale, bilingual);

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

  return (
    <main
      className="flex-1 overflow-y-auto flex justify-center px-8 py-10"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <div className="w-full max-w-[560px]">
        {/* Header */}
        <div className="flex items-center justify-between pb-6 mb-8 border-b" style={{ borderColor: "var(--rule)" }}>
          <div className="flex items-baseline gap-3">
            <h1
              className="text-[18px] font-light tracking-[0.14em]"
              style={{ color: "var(--ink-primary)" }}
            >
              {t.settingsTitle}
            </h1>
            {titleSub && (
              <span
                className="text-[11px] font-extralight"
                style={{ color: "var(--ink-faint)" }}
              >
                {titleSub}
              </span>
            )}
          </div>

          <button
            onClick={onBack}
            className="h-7 px-2.5 flex items-center gap-1.5 text-[12px] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <ArrowLeft className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{t.settingsBack}</span>
          </button>
        </div>

        {/* Appearance */}
        <section className="mb-10 space-y-5">
          <div
            className="text-[10px] tracking-[0.18em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.settingsAppearance}
          </div>

          {/* Theme Mode */}
          <div className="flex items-center justify-between gap-4">
            <span className="text-[13px] font-light" style={{ color: "var(--ink-primary)" }}>
              {t.settingsTheme}
            </span>
            <div className="flex items-center gap-1">
              {themes.map((opt) => {
                const active = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => onThemeChange(opt.id)}
                    className="h-7 px-3 rounded-[2px] text-[11px] tracking-[0.08em] transition-colors cursor-pointer"
                    style={{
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

          {/* Accent */}
          <div className="flex items-center justify-between gap-4">
            <span className="text-[13px] font-light" style={{ color: "var(--ink-primary)" }}>
              {t.settingsAccent}
            </span>
            <div className="flex items-center gap-1">
              {accents.map((opt) => {
                const active = accent === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => onAccentChange(opt.id)}
                    className="h-7 px-3 rounded-[2px] text-[11px] tracking-[0.08em] flex items-center gap-2 transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? "var(--bg-active)" : "var(--bg-surface)",
                      color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                      fontWeight: active ? 400 : 300,
                    }}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: ACCENT_SWATCHES[opt.id] }}
                    />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Language */}
        <section
          className="pt-8 mb-10 border-t space-y-5"
          style={{ borderColor: "var(--rule)" }}
        >
          <div
            className="text-[10px] tracking-[0.18em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.settingsLanguage}
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-[13px] font-light" style={{ color: "var(--ink-primary)" }}>
              EN / 日本語
            </span>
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
                    className="h-7 px-3 rounded-[2px] text-[11.5px] transition-colors cursor-pointer"
                    style={{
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
              className="h-7 px-3 rounded-[2px] text-[11px] tracking-[0.08em] transition-colors cursor-pointer"
              style={{
                backgroundColor: bilingual ? "var(--accent-soft)" : "var(--bg-surface)",
                color: bilingual ? "var(--accent)" : "var(--ink-muted)",
              }}
            >
              {bilingual ? "ON" : "OFF"}
            </button>
          </div>
        </section>

        {/* Media Tools (FFmpeg / FFprobe) */}
        <section
          className="pt-8 mb-10 border-t space-y-4"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center justify-between">
            <span
              className="text-[10px] tracking-[0.18em]"
              style={{ color: "var(--ink-muted)" }}
            >
              {t.settingsMediaTools}
            </span>
            {toolsStatus && (
              <span
                className="font-mono-tech text-[10px]"
                style={{
                  color: toolsStatus.ffmpegFound
                    ? "var(--ink-secondary)"
                    : "var(--accent)",
                }}
              >
                {toolsStatus.ffmpegFound ? "ffmpeg ready" : "ffmpeg not found"}
              </span>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label
                className="block font-mono-tech text-[10px] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                FFMPEG PATH (blank = system PATH)
              </label>
              <input
                type="text"
                value={ffmpegPath}
                onChange={(e) => {
                  onFfmpegPathChange(e.target.value);
                  void savePreference("ffmpegPath", e.target.value);
                }}
                placeholder="ffmpeg"
                className="w-full h-8 px-2.5 rounded-[2px] border bg-transparent font-mono-tech text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>

            <div>
              <label
                className="block font-mono-tech text-[10px] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                FFPROBE PATH (blank = system PATH)
              </label>
              <input
                type="text"
                value={ffprobePath}
                onChange={(e) => {
                  onFfprobePathChange(e.target.value);
                  void savePreference("ffprobePath", e.target.value);
                }}
                placeholder="ffprobe"
                className="w-full h-8 px-2.5 rounded-[2px] border bg-transparent font-mono-tech text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>
          </div>
        </section>

        {/* Workspace */}
        <section
          className="pt-8 border-t space-y-4"
          style={{ borderColor: "var(--rule)" }}
        >
          <div
            className="text-[10px] tracking-[0.18em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.settingsWorkspace}
          </div>

          <button
            onClick={onOpenOnboarding}
            className="h-9 px-4 rounded-[2px] border flex items-center gap-2 text-[12px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          >
            <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{t.settingsChangeFolder}</span>
          </button>
        </section>
      </div>
    </main>
  );
}
