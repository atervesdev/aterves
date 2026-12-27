import type { Dictionary, Locale } from "../i18n";
import type { DateFormatPreference } from "../formatting";
import type { CityPreference } from "../regional";
import type {
  ActiveModal,
  BackgroundJob,
  LibraryBucket,
  ModuleRuntimeContext,
} from "../types";
import type { SettingsPageId } from "../components/SettingsView";
import type { usePreferences } from "../hooks/usePreferences";
import type { useWorkspace } from "../hooks/useWorkspace";
import type { useTabs } from "../hooks/useTabs";
import type { useVaultBridge } from "./useVaultBridge";
import type { useVpnBridge } from "./useVpnBridge";
import type { useShellNavigation } from "./useShellNavigation";
import type { useAiAutoTagAction } from "./useAiAutoTagAction";
import { notify } from "../notifications";
import { openInBrowser } from "../../modules/explorer/api";

export interface BuildModuleRuntimeContextInput {
  screen: "onboarding" | "workspace" | "settings";
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  city: CityPreference;
  currency: string;
  dateFormat: DateFormatPreference;
  activeModal: ActiveModal | null;
  editingItemId: string | null;
  activePluginId: string | null;
  explorerOpen: boolean;
  homeOpen: boolean;
  ashtrayOpen: boolean;
  moodboardOpen: boolean;
  notesOpen: boolean;
  aiOpen: boolean;
  downloadsOpen: boolean;
  thisPcOpen: boolean;
  vaultOpen: boolean;
  activeLibraryBucket: LibraryBucket | null;
  vpnOpen: boolean;
  prefs: ReturnType<typeof usePreferences>;
  ws: ReturnType<typeof useWorkspace>;
  tabState: ReturnType<typeof useTabs>;
  vault: ReturnType<typeof useVaultBridge>;
  vpn: ReturnType<typeof useVpnBridge>;
  nav: ReturnType<typeof useShellNavigation>;
  aiAutoTag: ReturnType<typeof useAiAutoTagAction>;
  pluginEvents: ModuleRuntimeContext["events"];
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
  openModal: (id: string, payload?: unknown) => void;
  closeModal: () => void;
  reportJob: (job: BackgroundJob | null) => void;
}

export function buildModuleRuntimeContext({
  screen,
  t,
  locale,
  bilingual,
  city,
  currency,
  dateFormat,
  activeModal,
  editingItemId,
  activePluginId,
  explorerOpen,
  homeOpen,
  ashtrayOpen,
  moodboardOpen,
  notesOpen,
  aiOpen,
  downloadsOpen,
  thisPcOpen,
  vaultOpen,
  activeLibraryBucket,
  vpnOpen,
  prefs,
  ws,
  tabState,
  vault,
  vpn,
  nav,
  aiAutoTag,
  pluginEvents,
  setScreen,
  openModal,
  closeModal,
  reportJob,
}: BuildModuleRuntimeContextInput): ModuleRuntimeContext {
  return {
    screen,
    workspaces: ws.workspaces,
    activeWorkspace: ws.activeWorkspace,
    activeWorkspaceId: ws.activeWorkspaceId,
    activeRelDir: ws.activeRelDir,
    currentFullPath: ws.currentFullPath,
    items: ws.items,
    notes: ws.notes,
    selectedId: ws.selectedId,
    selectedIds: ws.selectedIds,
    selectionAnchorId: ws.selectionAnchorId,
    fileClipboard: ws.fileClipboard,
    editingItemId,
    activePluginId,
    isPluginOpen: (id) => activePluginId === id,
    explorerOpen,
    homeOpen,
    ashtrayOpen,
    moodboardOpen,
    notesOpen,
    aiOpen,
    downloadsOpen,
    thisPcOpen,
    vaultOpen,
    libraryBucketOpen: activeLibraryBucket,
    vpnOpen,
    activeModal,
    t,
    locale,
    bilingual,
    selectWorkspace: ws.selectWorkspace,
    refreshWorkspace: ws.refreshCurrent,
    setSelectedId: ws.setSelectedId,
    setSelectedIds: ws.setSelectedIds,
    setItems: ws.setItems,
    openInEditor: nav.openInEditor,
    closeEditor: nav.closeEditor,
    openItem: nav.openItem,
    openWorkspaceRelPath: nav.openWorkspaceRelPath,
    navigateToDir: nav.navigateToDir,
    navigateUp: nav.navigateUp,
    openHome: nav.openHome,
    openMoodboard: nav.openMoodboard,
    openNotes: nav.openNotes,
    addQuickNote: ws.addQuickNote,
    saveNoteItem: ws.saveNoteItem,
    openAi: nav.openAi,
    openThisPc: nav.openThisPc,
    openVault: nav.openVault,
    lockVault: vault.lockVault,
    moveItemsToVault: vault.moveItemsToVault,
    notifyVaultChanged: vault.notifyVaultChanged,
    openLibraryBucket: nav.openLibraryBucket,
    openVpn: nav.openVpn,
    disconnectVpn: vpn.disconnectVpn,
    openPluginTab: (pluginId: string, state?: unknown) => {
      setScreen("workspace");
      tabState.openPluginTab(pluginId, state);
    },
    openFilePath: nav.openReceiptPath,
    openSettings: (tab?: string, subTab?: string) =>
      nav.openSettings((tab as SettingsPageId) || "appearance", subTab),
    bumpLibrary: ws.bumpLibrary,
    rootDir: ws.rootStatus.rootDir,
    events: pluginEvents,
    city,
    currency,
    dateFormat,
    shell: {
      aiSettings: prefs.aiSettings,
      updateAiSettingsPersisted: prefs.updateAiSettingsPersisted,
      aiChats: ws.aiChats,
      activeAiChatId: ws.activeAiChatId,
      setActiveAiChatId: ws.setActiveAiChatId,
      setAiChatStreaming: aiAutoTag.setAiChatStreaming,
      createNewAiChat: ws.createNewAiChat,
      saveAiChat: ws.saveAiChat,
      removeAiChat: ws.removeAiChat,
      refreshAiChats: ws.refreshAiChats,
      exportAiChatToWorkspace: ws.exportAiChatToWorkspace,
      locateWorkspaceRelPath: nav.locateWorkspaceRelPath,
      revealWorkspaceRelPath: nav.revealWorkspaceRelPath,
      openSettings: nav.openSettings,
      rootDir: ws.rootStatus.rootDir,
      activeNoteId: ws.activeNoteId,
      setActiveNoteId: ws.setActiveNoteId,
      removeNoteItem: ws.removeNoteItem,
      exportNoteToWorkspace: ws.exportNoteToWorkspace,
      moodboards: ws.moodboards,
      activeMoodboard: ws.activeMoodboard,
      setActiveMoodboardId: ws.setActiveMoodboardId,
      createNewMoodboard: ws.createNewMoodboard,
      renameActiveMoodboard: ws.renameActiveMoodboard,
      deleteActiveMoodboard: ws.deleteActiveMoodboard,
      bumpLibrary: ws.bumpLibrary,
      openInBrowser,
      downloadsDir: ws.downloadsDir,
      downloadItems: ws.downloadItems,
      refreshDownloads: ws.refreshDownloads,
      transferDownload: ws.transferDownload,
      flickDownloadToAsh: ws.flickDownloadToAsh,
      openDownloadsDestination: (relPath: string) => {
        const parentRel = relPath.replace(/\\/g, "/").split("/").slice(0, -1).join("/");
        nav.navigateToDir(parentRel);
        setScreen("workspace");
        tabState.openExplorerTab(parentRel);
      },
      vaultStatus: vault.vaultStatus,
      vaultRefreshTick: vault.vaultRefreshTick,
      setVaultStatus: vault.setVaultStatus,
      vpnStatus: vpn.vpnStatus,
      setVpnStatus: vpn.setVpnStatus,
      wireguardPath: prefs.wireguardPath,
      setWireguardPath: prefs.setWireguardPath,
    },
    openInspector: prefs.openInspector,
    openModal,
    closeModal,
    reportJob,
    notify,
    addTag: ws.addTag,
    aiAutoTagItems: aiAutoTag.aiAutoTagItems,
    flickToAsh: nav.flickToAshAndSyncTabs,
    flickManyToAsh: nav.flickManyToAshAndSyncTabs,
    copyItemsToClipboard: ws.copyItemsToClipboard,
    clearFileClipboard: ws.clearFileClipboard,
    pasteFileClipboard: ws.pasteFileClipboard,
  };
}
