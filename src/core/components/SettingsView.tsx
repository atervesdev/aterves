import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type {
  AccentMode,
  CursorMode,
  FontSizeMode,
  ThemeMode,
  TypographyMode,
} from "../theme";
import type { Dictionary, Locale } from "../i18n";
import type { WorkspaceEntry, WorkspaceOrganizationMode } from "../types";
import type {
  OsIntakeMode,
  OsIntakeSnapshot,
  OsIntakeSweepResult,
  SortWorkspaceResult,
} from "../../modules/library/api";
import {
  getModulesSnapshot,
  getPluginSettingsSections,
  subscribeModules,
} from "../registry";
import { AppearancePage } from "./settings/AppearancePage";
import { WorkspacesPage } from "./settings/WorkspacesPage";
import { ToolsPage } from "./settings/ToolsPage";
import { ModulesPage } from "./settings/ModulesPage";
import { ShortcutsPage } from "./settings/ShortcutsPage";
import { AiPage } from "./settings/AiPage";
import { SettingsNavRail } from "./settings/shell/SettingsNavRail";
import { SettingsPageHeader } from "./settings/shell/SettingsPageHeader";
import {
  buildDynamicToolsSearchEntries,
  searchSettingsIndex,
  SETTINGS_PAGES,
  type RequestedSubTab,
  type SettingsPageId,
  type SettingsSearchEntry,
} from "./settings/shell/settingsNavigation";
import type { AiSettingsConfig } from "../../modules/ai/types";
import type { CityPreference, CurrencyPreference } from "../regional";
import { getUpdaterState, subscribeUpdater } from "../updater";

export type { RequestedSubTab, SettingsPageId };

interface SettingsViewProps {
  t: Dictionary;
  locale: Locale;
  initialPage?: SettingsPageId;
  initialSubTab?: RequestedSubTab | null;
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
  backgroundTexture: boolean;
  onBackgroundTextureChange: (enabled: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  accent: AccentMode;
  onAccentChange: (accent: AccentMode) => void;
  fontSize: FontSizeMode;
  onFontSizeChange: (size: FontSizeMode) => void;
  typography: TypographyMode;
  onTypographyChange: (typography: TypographyMode) => void;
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
  onRemoveRoot: (path: string) => Promise<void>;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onRemoveWorkspace: (id: string) => void;
  onToggleWorkspaceAutoTag: (id: string, enabled: boolean) => void;
  onToggleWorkspaceAutoSort: (id: string, enabled: boolean) => void;
  onSortWorkspaceNow: (id: string) => Promise<SortWorkspaceResult>;
  onChangeWorkspaceMode: (id: string, mode: WorkspaceOrganizationMode) => void;
  osIntake?: OsIntakeSnapshot;
  onUpdateOsIntakeMode?: (
    sourceId: string,
    mode: OsIntakeMode
  ) => Promise<OsIntakeSnapshot>;
  onSweepOsIntakeNow?: (
    sourceId?: string | null
  ) => Promise<OsIntakeSweepResult>;
  onBack: () => void;
  onAddWorkspace: () => void;
  onOpenOnboarding: () => void;
  onPluginDisabled?: (pluginId: string) => void;
}

export function SettingsView({
  t,
  locale,
  initialPage = "appearance",
  initialSubTab = null,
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
  backgroundTexture,
  onBackgroundTextureChange,
  theme,
  onThemeChange,
  accent,
  onAccentChange,
  fontSize,
  onFontSizeChange,
  typography,
  onTypographyChange,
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
  onRemoveRoot,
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
  const [requestedSubTab, setRequestedSubTab] =
    useState<RequestedSubTab | null>(initialSubTab);
  const [searchQuery, setSearchQuery] = useState("");
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const updaterState = useSyncExternalStore(subscribeUpdater, getUpdaterState);
  const modulesSnapshot = useSyncExternalStore(
    subscribeModules,
    getModulesSnapshot
  );

  useEffect(() => {
    setActivePage(initialPage);
  }, [initialPage]);

  useEffect(() => {
    if (initialSubTab) {
      setRequestedSubTab(initialSubTab);
    }
  }, [initialSubTab?.page, initialSubTab?.tab, initialSubTab?.nonce]);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [activePage, requestedSubTab?.nonce]);

  const currentMeta =
    SETTINGS_PAGES.find((p) => p.id === activePage) ?? SETTINGS_PAGES[0];

  const searchResults = useMemo(() => {
    const dynamicEntries = buildDynamicToolsSearchEntries(
      getPluginSettingsSections("tools")
    );
    return searchSettingsIndex(searchQuery, dynamicEntries);
  }, [searchQuery, modulesSnapshot]);

  const jumpToSearchResult = (entry: SettingsSearchEntry) => {
    setActivePage(entry.pageId);
    if (entry.subTab) {
      setRequestedSubTab((prev) => ({
        page: entry.pageId,
        tab: entry.subTab!,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
    }
    setSearchQuery("");
  };

  return (
    <div
      className="flex-1 flex min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <SettingsNavRail
        t={t}
        locale={locale}
        bilingual={bilingual}
        activePage={activePage}
        searchQuery={searchQuery}
        searchResults={searchResults}
        updateReady={updaterState.status.phase === "ready"}
        currentVersion={updaterState.status.currentVersion}
        onSelectPage={setActivePage}
        onSearchQueryChange={setSearchQuery}
        onJumpToSearchResult={jumpToSearchResult}
        onBack={onBack}
        onOpenOnboarding={onOpenOnboarding}
      />

      {/* Right Content Pane */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <SettingsPageHeader
          currentMeta={currentMeta}
          locale={locale}
          bilingual={bilingual}
        />

        {/* Scrollable Page Body */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto px-4 sm:px-6 md:px-10 py-4 sm:py-5 pb-10"
        >
          <div className="max-w-[840px] mx-auto w-full">
            {activePage === "appearance" && (
              <AppearancePage
                t={t}
                locale={locale}
                requestedSubTab={
                  requestedSubTab?.page === "appearance"
                    ? requestedSubTab
                    : undefined
                }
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
                backgroundTexture={backgroundTexture}
                onBackgroundTextureChange={onBackgroundTextureChange}
                theme={theme}
                onThemeChange={onThemeChange}
                accent={accent}
                onAccentChange={onAccentChange}
                fontSize={fontSize}
                onFontSizeChange={onFontSizeChange}
                typography={typography}
                onTypographyChange={onTypographyChange}
                cursorMode={cursorMode}
                onCursorModeChange={onCursorModeChange}
              />
            )}

            {activePage === "workspaces" && (
              <WorkspacesPage
                t={t}
                requestedSubTab={
                  requestedSubTab?.page === "workspaces"
                    ? requestedSubTab
                    : undefined
                }
                rootDir={rootDir}
                roots={roots}
                onAddRoot={onAddRoot}
                onSelectRoot={onSelectRoot}
                onRemoveRoot={onRemoveRoot}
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
                requestedSubTab={
                  requestedSubTab?.page === "tools"
                    ? requestedSubTab
                    : undefined
                }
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
                requestedSubTab={
                  requestedSubTab?.page === "ai" ? requestedSubTab : undefined
                }
                aiSettings={aiSettings}
                onUpdateAiSettings={onUpdateAiSettings}
              />
            )}

            {activePage === "modules" && (
              <ModulesPage
                bilingual={bilingual}
                requestedSubTab={
                  requestedSubTab?.page === "modules"
                    ? requestedSubTab
                    : undefined
                }
                onPluginDisabled={onPluginDisabled}
              />
            )}

            {activePage === "shortcuts" && (
              <ShortcutsPage
                requestedSubTab={
                  requestedSubTab?.page === "shortcuts"
                    ? requestedSubTab
                    : undefined
                }
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
