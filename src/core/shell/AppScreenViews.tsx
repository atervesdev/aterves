import type { Dictionary } from "../i18n";
import {
  getDisabledModuleIds,
  getOptionalModuleIds,
  setModuleEnabled,
} from "../registry";
import { installRegistryPlugin } from "../pluginLoader";
import { savePreference } from "../../modules/preferences/api";
import { OnboardingView } from "../components/OnboardingView";
import {
  SettingsView,
  type RequestedSubTab,
  type SettingsPageId,
} from "../components/SettingsView";
import type { usePreferences } from "../hooks/usePreferences";
import type { useWorkspace } from "../hooks/useWorkspace";
import type { useTabs } from "../hooks/useTabs";
import type { useShellNavigation } from "./useShellNavigation";

interface AppSettingsScreenProps {
  t: Dictionary;
  settingsPage: SettingsPageId;
  settingsSubTab: RequestedSubTab | null;
  prefs: ReturnType<typeof usePreferences>;
  ws: ReturnType<typeof useWorkspace>;
  tabState: ReturnType<typeof useTabs>;
  pluginEvents: { emit: (event: string, payload?: unknown) => void };
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
  onAddWorkspace: () => void;
  onOpenOnboarding: () => void;
}

export function AppSettingsScreen({
  t,
  settingsPage,
  settingsSubTab,
  prefs,
  ws,
  tabState,
  pluginEvents,
  setScreen,
  onAddWorkspace,
  onOpenOnboarding,
}: AppSettingsScreenProps) {
  return (
    <SettingsView
      t={t}
      locale={prefs.locale}
      initialPage={settingsPage}
      initialSubTab={settingsSubTab}
      onLocaleChange={prefs.setLocalePersisted}
      city={prefs.city}
      homeComparisonCity={prefs.homeComparisonCity}
      homeCurrencies={prefs.homeCurrencies}
      currency={prefs.currency}
      dateFormat={prefs.dateFormat}
      onCityChange={prefs.setCityPersisted}
      onHomeComparisonCityChange={prefs.setHomeComparisonCityPersisted}
      onHomeCurrenciesChange={prefs.setHomeCurrenciesPersisted}
      onCurrencyChange={(value) => {
        prefs.setCurrencyPersisted(value);
        pluginEvents.emit("aterves:currency-changed", value);
      }}
      onDateFormatChange={prefs.setDateFormatPersisted}
      bilingual={prefs.bilingual}
      onBilingualChange={prefs.setBilingualPersisted}
      backgroundTexture={prefs.backgroundTexture}
      onBackgroundTextureChange={prefs.setBackgroundTexturePersisted}
      theme={prefs.theme}
      onThemeChange={prefs.setThemePersisted}
      accent={prefs.accent}
      onAccentChange={prefs.setAccentPersisted}
      fontSize={prefs.fontSize}
      onFontSizeChange={prefs.setFontSizePersisted}
      typography={prefs.typography}
      onTypographyChange={prefs.setTypographyPersisted}
      cursorMode={prefs.cursorMode}
      onCursorModeChange={prefs.setCursorModePersisted}
      ffmpegPath={prefs.ffmpegPath}
      onFfmpegPathChange={prefs.setFfmpegPath}
      ffprobePath={prefs.ffprobePath}
      onFfprobePathChange={prefs.setFfprobePath}
      ytDlpPath={prefs.ytDlpPath}
      onYtDlpPathChange={prefs.setYtDlpPath}
      waifu2xPath={prefs.waifu2xPath}
      onWaifu2xPathChange={prefs.setWaifu2xPath}
      aiSettings={prefs.aiSettings}
      onUpdateAiSettings={prefs.updateAiSettingsPersisted}
      rootDir={ws.rootStatus.rootDir}
      roots={ws.rootStatus.roots}
      onAddRoot={ws.addRoot}
      onSelectRoot={ws.switchRoot}
      onRemoveRoot={ws.removeRoot}
      workspaces={ws.workspaces}
      activeWorkspaceId={ws.activeWorkspaceId}
      onSelectWorkspace={ws.selectWorkspace}
      onRemoveWorkspace={(id) => void ws.deleteWorkspace(id)}
      onToggleWorkspaceAutoTag={(id, enabled) => void ws.toggleWorkspaceAutoTag(id, enabled)}
      onToggleWorkspaceAutoSort={(id, enabled) => void ws.toggleWorkspaceAutoSort(id, enabled)}
      onSortWorkspaceNow={(id) => ws.sortWorkspaceNow(id)}
      onChangeWorkspaceMode={(id, mode) => void ws.changeWorkspaceOrganizationMode(id, mode)}
      osIntake={ws.osIntake}
      onUpdateOsIntakeMode={ws.updateOsIntakeMode}
      onSweepOsIntakeNow={ws.sweepOsIntakeNow}
      onBack={() =>
        setScreen(
          ws.rootStatus.configured && ws.workspaces.length > 0 ? "workspace" : "onboarding"
        )
      }
      onAddWorkspace={onAddWorkspace}
      onOpenOnboarding={onOpenOnboarding}
      onPluginDisabled={(pluginId) => tabState.closePluginTabs(pluginId)}
    />
  );
}

interface AppOnboardingScreenProps {
  t: Dictionary;
  initialStep: "root" | "workspace" | undefined;
  prefs: ReturnType<typeof usePreferences>;
  ws: ReturnType<typeof useWorkspace>;
  nav: ReturnType<typeof useShellNavigation>;
  pluginEvents: { emit: (event: string, payload?: unknown) => void };
  addLibraryFolder: (name: string) => Promise<string>;
  setOnboardingInitialStep: (step: "root" | "workspace" | undefined) => void;
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
}

export function AppOnboardingScreen({
  t,
  initialStep,
  prefs,
  ws,
  nav,
  pluginEvents,
  addLibraryFolder,
  setOnboardingInitialStep,
  setScreen,
}: AppOnboardingScreenProps) {
  return (
    <OnboardingView
      t={t}
      locale={prefs.locale}
      bilingual={prefs.bilingual}
      onBilingualChange={prefs.setBilingualPersisted}
      rootStatus={ws.rootStatus}
      initialStep={initialStep}
      hasWorkspaces={ws.workspaces.length > 0}
      onConfigureRoot={ws.configureRoot}
      onCreateWorkspace={async (name) => {
        if (ws.workspaces.length === 0) void savePreference("onboardingCompleted", "false");
        await ws.createNewWorkspace(name, false);
        setOnboardingInitialStep(undefined);
      }}
      city={prefs.city}
      comparisonCity={prefs.homeComparisonCity}
      homeCurrencies={prefs.homeCurrencies}
      currency={prefs.currency}
      dateFormat={prefs.dateFormat}
      onLocaleChange={prefs.setLocalePersisted}
      onCityChange={prefs.setCityPersisted}
      onComparisonCityChange={prefs.setHomeComparisonCityPersisted}
      onCurrencyChange={(value) => {
        prefs.setCurrencyPersisted(value);
        pluginEvents.emit("aterves:currency-changed", value);
      }}
      onHomeCurrenciesChange={prefs.setHomeCurrenciesPersisted}
      onDateFormatChange={prefs.setDateFormatPersisted}
      theme={prefs.theme}
      onThemeChange={prefs.setThemePersisted}
      typography={prefs.typography}
      onTypographyChange={prefs.setTypographyPersisted}
      backgroundTexture={prefs.backgroundTexture}
      onBackgroundTextureChange={prefs.setBackgroundTexturePersisted}
      onFinishSetup={async (options) => {
        for (const id of getOptionalModuleIds()) {
          setModuleEnabled(id, options.enabledPluginIds.includes(id));
        }
        void savePreference("disabledPlugins", JSON.stringify(getDisabledModuleIds()));
        if (options.installCatalogPluginIds?.length) {
          for (const pid of options.installCatalogPluginIds) {
            try {
              await installRegistryPlugin(pid);
            } catch (err) {
              console.warn(`[onboarding] failed installing catalog plugin ${pid}:`, err);
            }
          }
        }
        if (options.libraryFolder) await addLibraryFolder(options.libraryFolder);
        void savePreference("onboardingCompleted", "true");
        setOnboardingInitialStep(undefined);
        setScreen("workspace");
        if (options.openPluginsSettings) nav.openSettings("modules", "catalog");
        else if (options.openVault) nav.openVault();
        else if (options.openAi) nav.openSettings("ai");
      }}
      onEnterWorkspace={() => {
        void savePreference("onboardingCompleted", "true");
        setOnboardingInitialStep(undefined);
        setScreen("workspace");
      }}
    />
  );
}
