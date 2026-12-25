import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Blocks,
  Compass,
  FolderOpen,
  Keyboard,
  Palette,
  Sparkles,
  Wrench,
} from "lucide-react";
import type {
  AccentMode,
  CursorMode,
  FontSizeMode,
  JpStyleMode,
  ThemeMode,
} from "../theme";
import type { Dictionary, Locale } from "../i18n";
import { getSubLabel } from "../i18n";
import type { WorkspaceEntry, WorkspaceOrganizationMode } from "../types";
import type {
  OsIntakeMode,
  OsIntakeSnapshot,
  OsIntakeSweepResult,
  SortWorkspaceResult,
} from "../../modules/library/api";
import { ZineKanjiStamp } from "./ZineArt";
import { AppearancePage } from "./settings/AppearancePage";
import { WorkspacesPage } from "./settings/WorkspacesPage";
import { ToolsPage } from "./settings/ToolsPage";
import { ModulesPage } from "./settings/ModulesPage";
import { ShortcutsPage } from "./settings/ShortcutsPage";
import { AiPage } from "./settings/AiPage";
import type { AiSettingsConfig } from "../../modules/ai/types";
import type { CityPreference, CurrencyPreference } from "../regional";

export type SettingsPageId = "appearance" | "workspaces" | "tools" | "ai" | "modules" | "shortcuts";

interface SettingsViewProps {
  t: Dictionary;
  locale: Locale;
  initialPage?: SettingsPageId;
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
  ffmpegPath: string;
  onFfmpegPathChange: (val: string) => void;
  ffprobePath: string;
  onFfprobePathChange: (val: string) => void;
  ytDlpPath: string;
  onYtDlpPathChange: (val: string) => void;
  waifu2xPath: string;
  onWaifu2xPathChange: (val: string) => void;
  aiSettings: AiSettingsConfig;
  onUpdateAiSettings: (patch: Partial<AiSettingsConfig>) => void;
  rootDir: string | null;
  roots: string[];
  onAddRoot: (path: string) => Promise<void>;
  onSelectRoot: (path: string) => Promise<void>;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onRemoveWorkspace: (id: string) => void;
  onToggleWorkspaceAutoTag: (id: string, enabled: boolean) => void;
  onToggleWorkspaceAutoSort: (id: string, enabled: boolean) => void;
  onSortWorkspaceNow: (id: string) => Promise<SortWorkspaceResult>;
  onChangeWorkspaceMode: (id: string, mode: WorkspaceOrganizationMode) => void;
  osIntake?: OsIntakeSnapshot;
  onUpdateOsIntakeMode?: (sourceId: string, mode: OsIntakeMode) => Promise<OsIntakeSnapshot>;
  onSweepOsIntakeNow?: (sourceId?: string | null) => Promise<OsIntakeSweepResult>;
  onBack: () => void;
  onAddWorkspace: () => void;
  onOpenOnboarding: () => void;
  onPluginDisabled?: (pluginId: string) => void;
}

const PAGES: {
  id: SettingsPageId;
  index: string;
  labelEn: string;
  labelJa: string;
  icon: typeof Palette;
}[] = [
  {
    id: "appearance",
    index: "01",
    labelEn: "Appearance",
    labelJa: "外観・言語",
    icon: Palette,
  },
  {
    id: "workspaces",
    index: "02",
    labelEn: "Workspaces",
    labelJa: "ワークスペース",
    icon: FolderOpen,
  },
  {
    id: "tools",
    index: "03",
    labelEn: "Tools & Binaries",
    labelJa: "外部ツール",
    icon: Wrench,
  },
  {
    id: "ai",
    index: "04",
    labelEn: "AI & Models",
    labelJa: "AI・モデル",
    icon: Sparkles,
  },
  {
    id: "modules",
    index: "05",
    labelEn: "Plugins",
    labelJa: "プラグイン",
    icon: Blocks,
  },
  {
    id: "shortcuts",
    index: "06",
    labelEn: "Shortcuts & About",
    labelJa: "操作・情報",
    icon: Keyboard,
  },
];

export function SettingsView({
  t,
  locale,
  initialPage = "appearance",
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
  ffmpegPath,
  onFfmpegPathChange,
  ffprobePath,
  onFfprobePathChange,
  ytDlpPath,
  onYtDlpPathChange,
  waifu2xPath,
  onWaifu2xPathChange,
  aiSettings,
  onUpdateAiSettings,
  rootDir,
  roots,
  onAddRoot,
  onSelectRoot,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onRemoveWorkspace,
  onToggleWorkspaceAutoTag,
  onToggleWorkspaceAutoSort,
  onSortWorkspaceNow,
  onChangeWorkspaceMode,
  osIntake,
  onUpdateOsIntakeMode,
  onSweepOsIntakeNow,
  onBack,
  onAddWorkspace,
  onOpenOnboarding,
  onPluginDisabled,
}: SettingsViewProps) {
  const [activePage, setActivePage] = useState<SettingsPageId>(initialPage);
  useEffect(() => {
    setActivePage(initialPage);
  }, [initialPage]);
  const currentMeta = PAGES.find((p) => p.id === activePage) ?? PAGES[0];
  const titleSub = getSubLabel("settingsTitle", locale, bilingual);

  return (
    <div
      className="flex-1 flex min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Left Settings Navigation Rail */}
      <aside
        className="w-[216px] shrink-0 border-r flex flex-col overflow-hidden select-none"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        {/* 46px Top Back Header matching app rhythm */}
        <div
          className="h-[46px] shrink-0 px-3 border-b flex items-center"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            onClick={onBack}
            className="w-full h-8 px-2 flex items-center gap-2 text-[12px] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <ArrowLeft className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{t.settingsBack}</span>
          </button>
        </div>

        {/* Section Title */}
        <div className="px-4 pt-4 pb-2 flex items-center gap-2">
          <span
            className="text-[10px] tracking-[0.2em] uppercase"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.settingsTitle}
          </span>
          {bilingual && <ZineKanjiStamp kanji="設" label={titleSub} />}
        </div>

        {/* Page Links */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-0.5">
          {PAGES.map((page) => {
            const active = page.id === activePage;
            const Icon = page.icon;
            const primary = locale === "ja" ? page.labelJa : page.labelEn;
            const secondary = bilingual
              ? locale === "ja"
                ? page.labelEn
                : page.labelJa
              : null;

            return (
              <button
                key={page.id}
                onClick={() => setActivePage(page.id)}
                className="w-full px-2.5 py-2 rounded-[2px] flex items-center gap-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                <span
                  className="font-mono-tech text-[9.5px] shrink-0"
                  style={{
                    color: active ? "var(--accent)" : "var(--ink-faint)",
                  }}
                >
                  {page.index}
                </span>
                <Icon
                  className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
                  style={{
                    color: active ? "var(--ink-primary)" : "var(--ink-faint)",
                  }}
                />
                <div className="min-w-0">
                  <div
                    className="text-[12px] truncate"
                    style={{ fontWeight: active ? 400 : 300 }}
                  >
                    {primary}
                  </div>
                  {secondary && (
                    <div
                      className="font-jp-display text-[9.5px] tracking-[0.12em] font-extralight truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {secondary}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </nav>

        {/* Onboarding Screen Navigation */}
        <div
          className="px-2.5 py-2 border-t shrink-0"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            type="button"
            onClick={onOpenOnboarding}
            className="w-full px-2.5 py-2 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Compass
                className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <span className="min-w-0">
                <span
                  className="block text-[12px] font-light truncate"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {locale === "ja" ? "導入画面" : "Onboarding"}
                </span>
                {bilingual && (
                  <span
                    className="block font-jp-display text-[9.5px] tracking-[0.12em] font-extralight truncate"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {locale === "ja" ? "Onboarding" : "導入画面"}
                  </span>
                )}
              </span>
            </span>
            <ArrowUpRight
              className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            />
          </button>
        </div>

        {/* Bottom Colophon Footnote */}
        <div
          className="px-4 py-3 border-t font-mono-tech text-[9.5px] flex items-center justify-between"
          style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
        >
          <span>ATERVES</span>
          <span>v0.1.0</span>
        </div>
      </aside>

      {/* Right Content Pane */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* 46px Page Header Bar */}
        <div
          className="h-[46px] shrink-0 px-6 sm:px-10 border-b flex items-center"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="max-w-[740px] mx-auto w-full flex items-center justify-between gap-4">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span
                className="font-mono-tech text-[10.5px] shrink-0"
                style={{ color: "var(--accent)" }}
              >
                {currentMeta.index} //
              </span>
              <h1
                className="aterves-title text-[13px] truncate"
                style={{ color: "var(--ink-primary)" }}
              >
                {locale === "ja" ? currentMeta.labelJa : currentMeta.labelEn}
              </h1>
              {bilingual && (
                <span
                  className="font-jp-display text-[10.5px] tracking-[0.14em] font-extralight truncate"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {locale === "ja" ? currentMeta.labelEn : currentMeta.labelJa}
                </span>
              )}
            </div>

            <span
              className="font-mono-tech text-[10px] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              ESC TO RETURN
            </span>
          </div>
        </div>

        {/* Scrollable Page Body */}
        <div className="flex-1 overflow-y-auto px-6 sm:px-10 py-8 pb-14">
          <div className="max-w-[740px] mx-auto w-full">
            {activePage === "appearance" && (
              <AppearancePage
                t={t}
                locale={locale}
                onLocaleChange={onLocaleChange}
                city={city}
                homeComparisonCity={homeComparisonCity}
                homeCurrencies={homeCurrencies}
                currency={currency}
                dateFormat={dateFormat}
                onCityChange={onCityChange}
                onHomeComparisonCityChange={onHomeComparisonCityChange}
                onHomeCurrenciesChange={onHomeCurrenciesChange}
                onCurrencyChange={onCurrencyChange}
                onDateFormatChange={onDateFormatChange}
                bilingual={bilingual}
                onBilingualChange={onBilingualChange}
                theme={theme}
                onThemeChange={onThemeChange}
                accent={accent}
                onAccentChange={onAccentChange}
                fontSize={fontSize}
                onFontSizeChange={onFontSizeChange}
                jpStyle={jpStyle}
                onJpStyleChange={onJpStyleChange}
                cursorMode={cursorMode}
                onCursorModeChange={onCursorModeChange}
              />
            )}

            {activePage === "workspaces" && (
              <WorkspacesPage
                t={t}
                rootDir={rootDir}
                roots={roots}
                onAddRoot={onAddRoot}
                onSelectRoot={onSelectRoot}
                workspaces={workspaces}
                activeWorkspaceId={activeWorkspaceId}
                onSelectWorkspace={onSelectWorkspace}
                onAddWorkspace={onAddWorkspace}
                onChangeRoot={onOpenOnboarding}
                onRemoveWorkspace={onRemoveWorkspace}
                onToggleAutoTag={onToggleWorkspaceAutoTag}
                onToggleAutoSort={onToggleWorkspaceAutoSort}
                onSortWorkspaceNow={onSortWorkspaceNow}
                onChangeOrganizationMode={onChangeWorkspaceMode}
                osIntake={osIntake}
                onUpdateOsIntakeMode={onUpdateOsIntakeMode}
                onSweepOsIntakeNow={onSweepOsIntakeNow}
              />
            )}

            {activePage === "tools" && (
              <ToolsPage
                ffmpegPath={ffmpegPath}
                onFfmpegPathChange={onFfmpegPathChange}
                ffprobePath={ffprobePath}
                onFfprobePathChange={onFfprobePathChange}
                ytDlpPath={ytDlpPath}
                onYtDlpPathChange={onYtDlpPathChange}
                waifu2xPath={waifu2xPath}
                onWaifu2xPathChange={onWaifu2xPathChange}
              />
            )}

            {activePage === "ai" && (
              <AiPage
                aiSettings={aiSettings}
                onUpdateAiSettings={onUpdateAiSettings}
              />
            )}

            {activePage === "modules" && (
              <ModulesPage
                bilingual={bilingual}
                onPluginDisabled={onPluginDisabled}
              />
            )}

            {activePage === "shortcuts" && <ShortcutsPage />}
          </div>
        </div>
      </main>
    </div>
  );
}
