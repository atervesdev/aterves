import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { dictionaries } from "./core/i18n";
import {
  getModulesSnapshot,
  getTitleBarActions,
  resolveEditorModule,
  setModuleRuntimeContextGetter,
  subscribeModules,
} from "./core/registry";
import { getHostEventBus } from "./core/pluginSdk";
import { PluginErrorBoundary } from "./core/components/PluginErrorBoundary";
import type { ActiveModal, ModuleRuntimeContext } from "./core/types";

// Core Shell Hooks & Modules
import { usePreferences } from "./core/hooks/usePreferences";
import { useWorkspace } from "./core/hooks/useWorkspace";
import { useTabs } from "./core/hooks/useTabs";
import { useBackgroundJobs } from "./core/hooks/useBackgroundJobs";
import { useViewportLayout } from "./core/shell/useViewportLayout";
import { useExternalDossier } from "./core/shell/useExternalDossier";
import { useVaultBridge } from "./core/shell/useVaultBridge";
import { useVpnBridge } from "./core/shell/useVpnBridge";
import { useLibraryFolders } from "./core/shell/useLibraryFolders";
import { useAiAutoTagAction } from "./core/shell/useAiAutoTagAction";
import { useShellDragAndDrop } from "./core/shell/useShellDragAndDrop";
import { useExternalOpenRouter } from "./core/shell/useExternalOpenRouter";
import { useShellNavigation } from "./core/shell/useShellNavigation";
import { useGlobalShortcuts } from "./core/shell/useGlobalShortcuts";
import { useShellLifecycles } from "./core/shell/useShellLifecycles";
import { useShellPalette } from "./core/shell/useShellPalette";
import { buildModuleRuntimeContext } from "./core/shell/buildModuleRuntimeContext";
import { deriveActiveTabState, hydrateShellPreferences } from "./core/shell/shellHelpers";
import { AppOnboardingScreen, AppSettingsScreen } from "./core/shell/AppScreenViews";
import { WorkspaceLayout } from "./core/shell/WorkspaceLayout";
import { ShellContextMenu, type ShellContextMenuState } from "./core/shell/ShellContextMenu";
import { ShellModalsAndOverlays } from "./core/shell/ShellModalsAndOverlays";

// Core Shell Chrome & Stores
import { TitleBar } from "./core/components/TitleBar";
import type { RequestedSubTab, SettingsPageId } from "./core/components/SettingsView";
import type { LibrarySidebarActions } from "./core/components/ExplorerShellHeader";
import { NotificationCenter } from "./core/components/NotificationCenter";
import { getUpdaterState, subscribeUpdater } from "./core/updater";
import { MiniAudioDeck } from "./modules/audio-player";
import { getAudioDeckState, subscribeAudioDeck } from "./modules/audio-player/store";
import { GLOBAL_SEARCH_MODAL_ID } from "./modules/global-search";

export function App() {
  const registeredModules = useSyncExternalStore(subscribeModules, getModulesSnapshot);
  const isEnabled = (id: string) => registeredModules.some((m) => m.id === id && m.enabled);
  const gitPluginEnabled = isEnabled("aterves.git");
  const mediaPluginEnabled = isEnabled("aterves.media");
  const waifu2xPluginEnabled = isEnabled("aterves.waifu2x");
  const aiEnabled = isEnabled("ai");
  const notesEnabled = isEnabled("notes");
  const vaultEnabled = isEnabled("vault");
  const vpnEnabled = isEnabled("vpn");
  const pluginEvents = useMemo(() => getHostEventBus(), []);

  const [screen, setScreen] = useState<"onboarding" | "workspace" | "settings">("workspace");
  const [settingsPage, setSettingsPage] = useState<SettingsPageId>("appearance");
  const [settingsSubTab, setSettingsSubTab] = useState<RequestedSubTab | null>(null);
  const [updateRestartModalOpen, setUpdateRestartModalOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ShellContextMenuState | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal | null>(null);
  const [pendingCloseTabId, setPendingCloseTabId] = useState<string | null>(null);
  const [librarySidebarActions, setLibrarySidebarActions] =
    useState<LibrarySidebarActions | null>(null);
  const [newWorkspaceModalOpen, setNewWorkspaceModalOpen] = useState(false);
  const [unlinkedModalOpen, setUnlinkedModalOpen] = useState(false);
  const [onboardingInitialStep, setOnboardingInitialStep] = useState<
    "root" | "workspace" | undefined
  >(undefined);
  const [thisPcRevision, setThisPcRevision] = useState(0);

  const updaterState = useSyncExternalStore(subscribeUpdater, getUpdaterState);
  const audioDeck = useSyncExternalStore(subscribeAudioDeck, getAudioDeckState);
  const viewport = useViewportLayout();
  const { externalDossier, handleExternalDossierSelection } = useExternalDossier();
  const clearContextMenu = useCallback(() => setContextMenu(null), []);
  const bumpThisPc = useCallback(() => setThisPcRevision((v) => v + 1), []);
  const openUnlinkedModal = useCallback(() => setUnlinkedModalOpen(true), []);
  const openUpdateRestartModal = useCallback(() => setUpdateRestartModalOpen(true), []);
  const openNewWorkspaceModal = useCallback(() => setNewWorkspaceModalOpen(true), []);

  const prefs = usePreferences();
  const handleLoadedPreferences = useCallback(
    (loaded: Record<string, string>) => {
      hydrateShellPreferences(loaded, prefs.applyLoadedPreferences);
    },
    [prefs.applyLoadedPreferences]
  );

  const ws = useWorkspace({
    applyLoadedPreferences: handleLoadedPreferences,
    setScreen,
  });
  const tabState = useTabs(ws.activeWorkspaceId, ws.hydrated);
  const { reportJob } = useBackgroundJobs(() => void ws.refreshCurrent());

  const activeTab = tabState.activeTab;
  const {
    activePluginId,
    explorerOpen,
    homeOpen,
    aiOpen,
    notesOpen,
    moodboardOpen,
    downloadsOpen,
    thisPcOpen,
    vaultOpen,
    vpnOpen,
    ashtrayOpen,
    activeLibraryBucket,
    editingItem,
    editingItemId,
  } = deriveActiveTabState(activeTab);

  const { libraryFolders, setLibraryFolders, addLibraryFolder, removeLibraryFolder } =
    useLibraryFolders({
      hydrated: ws.hydrated,
      rootConfigured: ws.rootStatus.configured,
      rootDir: ws.rootStatus.rootDir,
      activeWorkspaceId: ws.activeWorkspaceId,
      tabs: tabState.tabs,
      activeTab,
      closeTab: tabState.closeTab,
      openExplorerTab: tabState.openExplorerTab,
      setScreen,
      refreshCurrent: ws.refreshCurrent,
      bumpLibrary: ws.bumpLibrary,
    });

  const vault = useVaultBridge({
    vaultEnabled,
    rootDir: ws.rootStatus.rootDir,
    activeWorkspaceId: ws.activeWorkspaceId,
    closeTabsForPaths: tabState.closeTabsForPaths,
    refreshCurrent: ws.refreshCurrent,
    reportJob,
    setActiveModal,
    clearContextMenu,
  });

  const vpn = useVpnBridge({
    vpnEnabled,
    vpnOpen,
    rootDir: ws.rootStatus.rootDir,
  });

  const nav = useShellNavigation({
    workspaces: ws.workspaces,
    activeWorkspace: ws.activeWorkspace,
    activeWorkspaceId: ws.activeWorkspaceId,
    activeRelDir: ws.activeRelDir,
    items: ws.items,
    activeTab,
    selectWorkspace: ws.selectWorkspace,
    setSelectedId: ws.setSelectedId,
    wsNavigateToDir: ws.navigateToDir,
    wsNavigateUp: ws.navigateUp,
    setActiveMoodboardId: ws.setActiveMoodboardId,
    setActiveNoteId: ws.setActiveNoteId,
    setActiveAiChatId: ws.setActiveAiChatId,
    refreshLibraryCounts: ws.refreshLibraryCounts,
    flickToAsh: ws.flickToAsh,
    flickManyToAsh: ws.flickManyToAsh,
    closeTab: tabState.closeTab,
    activateTab: tabState.activateTab,
    closeTabsForPaths: tabState.closeTabsForPaths,
    openHomeTab: tabState.openHomeTab,
    openExplorerTab: tabState.openExplorerTab,
    openEditorTab: tabState.openEditorTab,
    openModuleTab: tabState.openModuleTab,
    openPluginTab: tabState.openPluginTab,
    setScreen,
    setSettingsPage,
    setSettingsSubTab,
    setPendingCloseTabId,
    pluginEvents,
  });

  const { dragState, startDrag } = useShellDragAndDrop({
    activeWorkspaceId: ws.activeWorkspaceId,
    activeRelDir: ws.activeRelDir,
    runWithBatchGuard: ws.runWithBatchGuard,
    refreshCurrent: ws.refreshCurrent,
    refreshDirectoryAndTree: ws.refreshDirectoryAndTree,
    moveOrCopyItems: ws.moveOrCopyItems,
    sendItemsToLibrary: ws.sendItemsToLibrary,
    bumpLibrary: ws.bumpLibrary,
    bumpThisPc,
    closeTabsForPaths: tabState.closeTabsForPaths,
    flickManyToAshAndSyncTabs: nav.flickManyToAshAndSyncTabs,
    moveItemsToVault: vault.moveItemsToVault,
  });

  const aiAutoTag = useAiAutoTagAction({
    activeWorkspace: ws.activeWorkspace,
    activeWorkspaceId: ws.activeWorkspaceId,
    aiSettings: prefs.aiSettings,
    setItems: ws.setItems,
    reportJob,
  });

  useShellLifecycles({
    hydrated: ws.hydrated,
    rootConfigured: ws.rootStatus.configured,
    rootDir: ws.rootStatus.rootDir,
    activeWorkspace: ws.activeWorkspace,
    activeWorkspaceId: ws.activeWorkspaceId,
    activeRelDir: ws.activeRelDir,
    items: ws.items,
    screen,
    tabs: tabState.tabs,
    activeTab,
    vpnConnected: vpn.vpnStatus?.connectionState === "connected",
    pluginEvents,
    registerExistingWorkspace: ws.registerExistingWorkspace,
    syncWorkspaceItems: tabState.syncWorkspaceItems,
    navigateToDir: ws.navigateToDir,
    onOpenUnlinkedModal: openUnlinkedModal,
    onOpenUpdateRestartModal: openUpdateRestartModal,
  });

  const openModal = useCallback((id: string, payload?: unknown) => {
    setContextMenu(null);
    setActiveModal({ id, payload });
  }, []);
  const closeModal = useCallback(() => setActiveModal(null), []);

  const t = dictionaries[prefs.locale];
  const moduleCtx = buildModuleRuntimeContext({
    screen,
    t,
    locale: prefs.locale,
    bilingual: prefs.bilingual,
    city: prefs.city,
    currency: prefs.currency,
    dateFormat: prefs.dateFormat,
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
  });

  const moduleCtxRef = useRef<ModuleRuntimeContext>(moduleCtx);
  moduleCtxRef.current = moduleCtx;
  useExternalOpenRouter(pluginEvents, moduleCtxRef, ws.hydrated);
  useEffect(() => {
    setModuleRuntimeContextGetter(() => moduleCtxRef.current);
    return () => setModuleRuntimeContextGetter(null);
  }, []);

  const palette = useShellPalette({
    screen,
    t,
    prefs,
    ws,
    vault,
    vpn,
    nav,
    updaterState,
    homeOpen,
    ashtrayOpen,
    notesOpen,
    aiOpen,
    thisPcOpen,
    vaultOpen,
    editingItemId,
    moduleCtx,
    onAddWorkspace: openNewWorkspaceModal,
  });

  useGlobalShortcuts({
    screen,
    hasWorkspaces: ws.workspaces.length > 0,
    activeWorkspaceId: ws.activeWorkspaceId,
    activeTab,
    activeModal,
    paletteOpen: palette.paletteOpen,
    pendingCloseTabId,
    explorerOpen,
    vaultOpen,
    vaultUnlocked: Boolean(vault.vaultStatus?.unlocked),
    editingItemId,
    selectedIdsCount: ws.selectedIds.length,
    fileClipboard: ws.fileClipboard,
    moduleCtxRef,
    setScreen,
    setPaletteOpen: palette.setPaletteOpen,
    clearContextMenu,
    lockVault: vault.lockVault,
    cycleTab: tabState.cycleTab,
    requestCloseTab: nav.requestCloseTab,
    openExplorerTab: tabState.openExplorerTab,
    activateTabByIndex: tabState.activateTabByIndex,
    closeEditor: nav.closeEditor,
    clearSelection: () => ws.setSelectedIds([], null),
    clearFileClipboard: ws.clearFileClipboard,
  });

  const dirtyTabsForUpdate = useMemo(
    () => tabState.tabs.filter((tab) => tab.dirty),
    [tabState.tabs]
  );

  const activeEditorModule = resolveEditorModule(editingItem);
  const inspectedItem =
    editingItem ??
    (thisPcOpen || Boolean(activeLibraryBucket)
      ? externalDossier?.ownerTabId === activeTab?.id
        ? externalDossier.item
        : null
      : ws.selectedItem);

  const showInspector =
    prefs.inspectorOpen &&
    !homeOpen &&
    !ashtrayOpen &&
    activeTab?.kind !== "plugin" &&
    !activeEditorModule?.hideInspectorWhenEditing;

  const pendingCloseTab = pendingCloseTabId
    ? tabState.tabs.find((tab) => tab.id === pendingCloseTabId) ?? null
    : null;

  return (
    <div
      onContextMenu={(e) => {
        const targetEl = e.target as HTMLElement | null;
        const tag = targetEl?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && !targetEl?.isContentEditable) {
          e.preventDefault();
          setContextMenu(null);
        }
      }}
      className="h-screen w-screen flex flex-col border overflow-hidden relative"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--rule-strong)",
        cursor: dragState ? (dragState.copyMode ? "copy" : "grabbing") : undefined,
      }}
    >
      {prefs.backgroundTexture && <div className="aterves-grain" aria-hidden="true" />}

      <TitleBar
        t={t}
        bilingual={prefs.bilingual}
        typography={prefs.typography}
        onCycleTypography={prefs.cycleTypography}
        settingsOpen={screen === "settings"}
        minimal={
          !ws.hydrated ||
          (screen !== "settings" &&
            (screen === "onboarding" || !ws.rootStatus.configured || !ws.activeWorkspace))
        }
        pluginActions={getTitleBarActions().map(({ module, action }) => (
          <PluginErrorBoundary
            key={`${module.id}:${action.id}`}
            pluginId={module.id}
            pluginName={module.name}
          >
            {action.render(moduleCtx)}
          </PluginErrorBoundary>
        ))}
        onOpenGlobalSearch={() => {
          setContextMenu(null);
          openModal(GLOBAL_SEARCH_MODAL_ID);
        }}
        onOpenPalette={() => {
          setContextMenu(null);
          palette.setPaletteOpen(true);
        }}
        onOpenUpdates={() => nav.openSettings("shortcuts", "about")}
        onToggleSettings={() =>
          setScreen((prev) =>
            prev === "settings" ? (ws.workspaces.length > 0 ? "workspace" : "onboarding") : "settings"
          )
        }
      />

      {!ws.hydrated ? (
        <main className="flex-1" style={{ backgroundColor: "var(--bg-canvas)" }} />
      ) : screen === "settings" ? (
        <AppSettingsScreen
          t={t}
          settingsPage={settingsPage}
          settingsSubTab={settingsSubTab}
          prefs={prefs}
          ws={ws}
          tabState={tabState}
          pluginEvents={pluginEvents}
          setScreen={setScreen}
          onAddWorkspace={openNewWorkspaceModal}
          onOpenOnboarding={() => {
            setOnboardingInitialStep("root");
            setScreen("onboarding");
          }}
        />
      ) : screen === "onboarding" || !ws.rootStatus.configured || !ws.activeWorkspace ? (
        <AppOnboardingScreen
          t={t}
          initialStep={onboardingInitialStep}
          prefs={prefs}
          ws={ws}
          nav={nav}
          pluginEvents={pluginEvents}
          addLibraryFolder={addLibraryFolder}
          setOnboardingInitialStep={setOnboardingInitialStep}
          setScreen={setScreen}
        />
      ) : (
        <WorkspaceLayout
          t={t}
          screen={screen}
          activeWorkspace={ws.activeWorkspace}
          prefs={prefs}
          ws={ws}
          tabState={tabState}
          viewport={viewport}
          vault={vault}
          vpn={vpn}
          nav={nav}
          aiAutoTag={aiAutoTag}
          moduleCtx={moduleCtx}
          pluginEvents={pluginEvents}
          gitPluginEnabled={gitPluginEnabled}
          aiEnabled={aiEnabled}
          notesEnabled={notesEnabled}
          mediaPluginEnabled={mediaPluginEnabled}
          waifu2xPluginEnabled={waifu2xPluginEnabled}
          homeOpen={homeOpen}
          thisPcOpen={thisPcOpen}
          ashtrayOpen={ashtrayOpen}
          activePluginId={activePluginId}
          activeLibraryBucket={activeLibraryBucket}
          libraryFolders={libraryFolders}
          addLibraryFolder={addLibraryFolder}
          removeLibraryFolder={removeLibraryFolder}
          setLibraryFolders={setLibraryFolders}
          librarySidebarActions={librarySidebarActions}
          setLibrarySidebarActions={setLibrarySidebarActions}
          thisPcRevision={thisPcRevision}
          bumpThisPc={bumpThisPc}
          dragState={dragState}
          startDrag={startDrag}
          paletteOpen={palette.paletteOpen}
          activeModal={activeModal}
          pendingCloseTabId={pendingCloseTabId}
          showInspector={showInspector}
          inspectedItem={inspectedItem}
          audioDeckBottomOffset={Boolean(
            audioDeck.track && editingItem?.path !== audioDeck.track.path
          )}
          setScreen={setScreen}
          onAddWorkspace={openNewWorkspaceModal}
          onOpenUnlinkedModal={openUnlinkedModal}
          onOpenContextMenu={(x, y, item) => setContextMenu({ x, y, item })}
          onExternalDossierSelection={handleExternalDossierSelection}
          reportJob={reportJob}
        />
      )}

      <MiniAudioDeck
        activeEditingPath={editingItem?.path ?? null}
        onOpenTrack={(track) => nav.openInEditor(track)}
      />

      <NotificationCenter
        t={t}
        bilingual={prefs.bilingual}
        autoTagQueue={{
          state: aiAutoTag.autoTagQueue.queueState,
          onApproveBackfill: aiAutoTag.autoTagQueue.approveBackfill,
          onPause: aiAutoTag.autoTagQueue.pause,
          onResume: aiAutoTag.autoTagQueue.resume,
          onRetryFailed: () => void aiAutoTag.autoTagQueue.retryFailed(),
        }}
      />

      {contextMenu && (
        <ShellContextMenu
          t={t}
          state={contextMenu}
          activeWorkspace={ws.activeWorkspace}
          activeWorkspaceId={ws.activeWorkspaceId}
          workspaces={ws.workspaces}
          items={ws.items}
          selectedIds={ws.selectedIds}
          moduleCtx={moduleCtx}
          onClose={clearContextMenu}
        />
      )}

      <ShellModalsAndOverlays
        t={t}
        locale={prefs.locale}
        bilingual={prefs.bilingual}
        cursorMode={prefs.cursorMode}
        dragState={dragState}
        moduleCtx={moduleCtx}
        pendingCloseTab={pendingCloseTab}
        onCancelCloseTab={() => setPendingCloseTabId(null)}
        onConfirmCloseTab={(id) => {
          setPendingCloseTabId(null);
          tabState.closeTab(id, { force: true });
        }}
        updateRestartModalOpen={updateRestartModalOpen}
        updaterState={updaterState}
        dirtyTabsForUpdate={dirtyTabsForUpdate}
        vpnStatus={vpn.vpnStatus}
        onCloseUpdateRestartModal={() => setUpdateRestartModalOpen(false)}
        newWorkspaceModalOpen={newWorkspaceModalOpen}
        rootDir={ws.rootStatus.rootDir}
        onCreateWorkspace={async (name) => {
          await ws.createNewWorkspace(name);
        }}
        onCloseNewWorkspaceModal={() => setNewWorkspaceModalOpen(false)}
        unlinkedModalOpen={unlinkedModalOpen}
        activeWorkspace={ws.activeWorkspace}
        unlinkedRecords={ws.unlinkedRecords}
        onCloseUnlinkedModal={() => setUnlinkedModalOpen(false)}
        onRescanUnlinked={ws.reconcileActiveWorkspace}
        onRelinkRecord={ws.relinkRecord}
        onDiscardUnlinked={ws.discardUnlinkedRecords}
        paletteOpen={palette.paletteOpen}
        paletteItems={palette.paletteItems}
        recentCommandIds={palette.recentCommandIds}
        selectedIdsCount={ws.selectedIds.length}
        selectedItem={ws.selectedItem}
        onExecutePaletteItem={palette.handleExecutePaletteItem}
        onClosePalette={() => palette.setPaletteOpen(false)}
        explorerConflictPrompt={ws.explorerConflictPrompt}
        onClearExplorerConflictPrompt={() => ws.setExplorerConflictPrompt(null)}
      />
    </div>
  );
}

export default App;
