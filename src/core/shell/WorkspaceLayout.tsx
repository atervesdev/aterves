import type { Dictionary } from "../i18n";
import type {
  ActiveModal,
  BackgroundJob,
  DragState,
  LibraryBucket,
  ModuleRuntimeContext,
  WorkspaceEntry,
  WorkspaceItem,
} from "../types";
import {
  dispatchQuickAction,
  getInspectorActionsFor,
  getQuickActions,
  getStatusBarItems,
} from "../registry";
import { PluginErrorBoundary } from "../components/PluginErrorBoundary";
import { Sidebar } from "../components/Sidebar";
import { TabBar } from "../components/TabBar";
import { InspectorPane } from "../components/InspectorPane";
import { StatusBar } from "../components/StatusBar";
import type { LibrarySidebarActions } from "../components/ExplorerShellHeader";
import { openInBrowser } from "../../modules/explorer/api";
import type { DragStartMeta } from "../hooks/useDragAndDrop";
import type { usePreferences } from "../hooks/usePreferences";
import type { useWorkspace } from "../hooks/useWorkspace";
import type { useTabs } from "../hooks/useTabs";
import type { useViewportLayout } from "./useViewportLayout";
import type { useVaultBridge } from "./useVaultBridge";
import type { useVpnBridge } from "./useVpnBridge";
import type { useShellNavigation } from "./useShellNavigation";
import type { useAiAutoTagAction } from "./useAiAutoTagAction";
import { WorkspacePaneRouter } from "./WorkspacePaneRouter";

interface WorkspaceLayoutProps {
  t: Dictionary;
  screen: "onboarding" | "workspace" | "settings";
  activeWorkspace: WorkspaceEntry;
  prefs: ReturnType<typeof usePreferences>;
  ws: ReturnType<typeof useWorkspace>;
  tabState: ReturnType<typeof useTabs>;
  viewport: ReturnType<typeof useViewportLayout>;
  vault: ReturnType<typeof useVaultBridge>;
  vpn: ReturnType<typeof useVpnBridge>;
  nav: ReturnType<typeof useShellNavigation>;
  aiAutoTag: ReturnType<typeof useAiAutoTagAction>;
  moduleCtx: ModuleRuntimeContext;
  pluginEvents: { emit: (event: string, payload?: unknown) => void };
  gitPluginEnabled: boolean;
  aiEnabled: boolean;
  notesEnabled: boolean;
  mediaPluginEnabled: boolean;
  waifu2xPluginEnabled: boolean;
  homeOpen: boolean;
  thisPcOpen: boolean;
  ashtrayOpen: boolean;
  activePluginId: string | null;
  activeLibraryBucket: LibraryBucket | null;
  libraryFolders: string[];
  addLibraryFolder: (name: string) => Promise<string>;
  removeLibraryFolder: (name: string) => Promise<void>;
  setLibraryFolders: (folders: string[]) => void;
  librarySidebarActions: LibrarySidebarActions | null;
  setLibrarySidebarActions: (actions: LibrarySidebarActions | null) => void;
  thisPcRevision: number;
  bumpThisPc: () => void;
  dragState: DragState | null;
  startDrag: (
    item: WorkspaceItem,
    e: React.PointerEvent,
    draggedItems?: WorkspaceItem[],
    meta?: DragStartMeta
  ) => void;
  paletteOpen: boolean;
  activeModal: ActiveModal | null;
  pendingCloseTabId: string | null;
  showInspector: boolean;
  inspectedItem: WorkspaceItem | null;
  audioDeckBottomOffset: boolean;
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
  onAddWorkspace: () => void;
  onOpenUnlinkedModal: () => void;
  onOpenContextMenu: (x: number, y: number, item: WorkspaceItem | null) => void;
  onExternalDossierSelection: (ownerTabId: string, item: WorkspaceItem | null) => void;
  reportJob: (job: BackgroundJob | null) => void;
}

export function WorkspaceLayout({
  t,
  screen,
  activeWorkspace,
  prefs,
  ws,
  tabState,
  viewport,
  vault,
  vpn,
  nav,
  aiAutoTag,
  moduleCtx,
  pluginEvents,
  gitPluginEnabled,
  aiEnabled,
  notesEnabled,
  mediaPluginEnabled,
  waifu2xPluginEnabled,
  homeOpen,
  thisPcOpen,
  ashtrayOpen,
  activePluginId,
  activeLibraryBucket,
  libraryFolders,
  addLibraryFolder,
  removeLibraryFolder,
  setLibraryFolders,
  librarySidebarActions,
  setLibrarySidebarActions,
  thisPcRevision,
  bumpThisPc,
  dragState,
  startDrag,
  paletteOpen,
  activeModal,
  pendingCloseTabId,
  showInspector,
  inspectedItem,
  audioDeckBottomOffset,
  setScreen,
  onAddWorkspace,
  onOpenUnlinkedModal,
  onOpenContextMenu,
  onExternalDossierSelection,
  reportJob,
}: WorkspaceLayoutProps) {
  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      <Sidebar
        t={t}
        bilingual={prefs.bilingual}
        workspaces={ws.workspaces}
        activeWorkspaceId={activeWorkspace.id}
        onSelectWorkspace={ws.selectWorkspace}
        onAddWorkspace={onAddWorkspace}
        onCloneWorkspace={
          gitPluginEnabled ? () => pluginEvents.emit("git:open-clone") : undefined
        }
        showGitIndicators={gitPluginEnabled}
        folderTree={ws.folderTree}
        activeRelDir={ws.activeRelDir}
        onNavigateDir={nav.navigateToDir}
        homeOpen={homeOpen}
        onOpenHome={nav.openHome}
        thisPcOpen={thisPcOpen}
        onOpenThisPc={nav.openThisPc}
        activeLibraryBucket={activeLibraryBucket}
        libraryCounts={ws.libraryCounts}
        libraryFolders={libraryFolders}
        onAddLibraryFolder={addLibraryFolder}
        onOpenLibraryBucket={nav.openLibraryBucket}
        vaultUnlocked={Boolean(vault.vaultStatus?.unlocked)}
        vpnConnected={vpn.vpnStatus?.connectionState === "connected"}
        ashtrayOpen={ashtrayOpen}
        ashtrayCount={ws.ashtrayItems.length}
        onOpenAshtray={nav.openAshtray}
        onOpenExplorer={nav.openExplorer}
        collapsed={
          viewport.isCompactViewport
            ? !viewport.compactSidebarExpanded
            : prefs.sidebarCollapsed
        }
        onToggleCollapse={() => {
          if (viewport.isCompactViewport) {
            viewport.setCompactSidebarExpanded((v) => !v);
          } else {
            prefs.toggleSidebarCollapsed();
          }
        }}
        dragState={dragState}
        activePluginId={activePluginId}
        onOpenPlugin={(pluginId) => {
          setScreen("workspace");
          tabState.openPluginTab(pluginId);
          if (pluginId === "downloads") void ws.refreshDownloads();
        }}
        pluginCounts={{
          ai: ws.aiChats.length,
          notes: ws.notes.length,
          moodboard: ws.moodboards.length,
          downloads: ws.downloadItems.length,
          vault: vault.vaultStatus?.itemCount ?? 0,
        }}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        <TabBar
          t={t}
          workspaceName={activeWorkspace.name}
          tabs={tabState.tabs}
          activeTabId={tabState.activeTabId}
          onActivate={tabState.activateTab}
          onClose={nav.requestCloseTab}
          onReorderTab={tabState.reorderTab}
          onCloseOthers={tabState.closeOtherTabs}
          onCloseToRight={tabState.closeTabsToRight}
          onCloseAll={tabState.closeAllTabs}
          onTogglePin={tabState.togglePinTab}
          onNewExplorerTab={() => tabState.openExplorerTab("", { newTab: true })}
        />

        <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
          <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
            {tabState.tabs.map((tab) => {
              const isActive = tab.id === tabState.activeTabId;
              const shortcutsBlocked =
                screen !== "workspace" ||
                paletteOpen ||
                Boolean(activeModal) ||
                Boolean(pendingCloseTabId);
              return (
                <div
                  key={tab.id}
                  className={
                    isActive ? "flex-1 flex min-w-0 min-h-0 overflow-hidden" : "hidden"
                  }
                >
                  <WorkspacePaneRouter
                    tab={tab}
                    isActive={!shortcutsBlocked && isActive}
                    t={t}
                    locale={prefs.locale}
                    bilingual={prefs.bilingual}
                    city={prefs.city}
                    comparisonCity={prefs.homeComparisonCity}
                    homeCurrencies={prefs.homeCurrencies}
                    dateFormat={prefs.dateFormat}
                    inspectorOpen={prefs.inspectorOpen}
                    onToggleInspector={prefs.toggleInspector}
                    activeWorkspace={activeWorkspace}
                    workspaces={ws.workspaces}
                    currentFullPath={ws.currentFullPath}
                    activeRelDir={ws.activeRelDir}
                    items={ws.items}
                    selectedIds={ws.selectedIds}
                    selectionAnchorId={ws.selectionAnchorId}
                    fileClipboard={ws.fileClipboard}
                    unlinkedCount={ws.unlinkedRecords.length}
                    notesCount={ws.notes.length}
                    aiCount={ws.aiChats.length}
                    ashtrayItems={ws.ashtrayItems}
                    libraryRevision={ws.libraryRevision}
                    thisPcRevision={thisPcRevision}
                    osIntake={ws.osIntake}
                    aiEnabled={aiEnabled}
                    notesEnabled={notesEnabled}
                    mediaPluginEnabled={mediaPluginEnabled}
                    waifu2xPluginEnabled={waifu2xPluginEnabled}
                    dragState={dragState}
                    onStartDrag={startDrag}
                    moduleCtx={moduleCtx}
                    editorSiblingsMap={nav.editorSiblingsRef.current}
                    pluginEvents={pluginEvents}
                    onSelectIds={ws.setSelectedIds}
                    onCopyItemsToClipboard={ws.copyItemsToClipboard}
                    onClearFileClipboard={ws.clearFileClipboard}
                    onFlickManyToAsh={nav.flickManyToAshAndSyncTabs}
                    onNavigateUp={nav.navigateUp}
                    onRefreshWorkspace={ws.refreshCurrent}
                    onBumpLibrary={ws.bumpLibrary}
                    onBumpThisPc={bumpThisPc}
                    onMoveItemsToVault={vault.moveItemsToVault}
                    onOpenExplorer={nav.openExplorer}
                    onOpenAi={() => nav.openAi()}
                    onOpenNotes={() => nav.openNotes()}
                    onOpenPluginTab={(pid, st) => {
                      setScreen("workspace");
                      tabState.openPluginTab(pid, st);
                    }}
                    onOpenItem={nav.openItem}
                    onLocateRelPath={nav.locateWorkspaceRelPath}
                    onOpenSettings={nav.openSettings}
                    onRequestCloseTab={nav.requestCloseTab}
                    onClosePluginTabs={tabState.closePluginTabs}
                    onSetTabDirty={tabState.setTabDirty}
                    onOpenUnlinkedModal={onOpenUnlinkedModal}
                    onOpenContextMenu={onOpenContextMenu}
                    onExternalDossierSelection={onExternalDossierSelection}
                    onRegisterLibrarySidebarActions={setLibrarySidebarActions}
                    onRemoveLibraryFolder={removeLibraryFolder}
                    onLibraryFoldersReloaded={setLibraryFolders}
                    onSweepOsIntake={() => ws.sweepOsIntakeNow()}
                    onRetrieveAshtray={ws.retrieveAshtray}
                    onRetrieveAshtrayToBoard={ws.retrieveAshtrayToBoard}
                    onRetrieveAshtrayToWs={ws.retrieveAshtrayToWs}
                    onBurnAshtray={ws.burnAshtray}
                    onEmptyAshtray={ws.emptyAshtray}
                    onReportJob={reportJob}
                  />
                </div>
              );
            })}
          </div>

          <InspectorPane
            open={showInspector}
            width={viewport.inspectorWidth}
            t={t}
            locale={prefs.locale}
            bilingual={prefs.bilingual}
            workspace={activeWorkspace}
            itemCount={ws.items.length}
            workspaceItems={ws.items}
            workspaceMemo={activeWorkspace.memo}
            onChangeWorkspaceMemo={ws.updateMemo}
            quickActions={getQuickActions()}
            onRunQuickAction={(action) => dispatchQuickAction(action, moduleCtx)}
            recentNotes={ws.notes}
            onOpenNote={(id) => nav.openNotes(id)}
            item={inspectedItem}
            readOnly={thisPcOpen || Boolean(activeLibraryBucket)}
            isHome={homeOpen}
            libraryActions={activeLibraryBucket ? librarySidebarActions : null}
            onClose={prefs.toggleInspector}
            onOpenInEditor={nav.openInEditor}
            onOpenInBrowser={(p) => void openInBrowser(p).catch(console.error)}
            inspectorActions={
              inspectedItem ? getInspectorActionsFor(inspectedItem, moduleCtx) : []
            }
            onRunInspectorAction={(action, it) => {
              void Promise.resolve(action.onClick(it, moduleCtx)).catch((err) => {
                console.error(`[inspector:${action.id}] failed:`, err);
              });
            }}
            onUpdateMedia={ws.updateMedia}
            onUpdateNote={ws.updateNote}
            onAddTag={ws.addTag}
            onRemoveTag={ws.removeTag}
            onAiAutoTag={(it) => aiAutoTag.aiAutoTagItems([it])}
            aiAutoTaggingId={aiAutoTag.aiAutoTaggingId}
            aiSupportsVision={aiAutoTag.aiSupportsVision}
          />
        </div>

        <StatusBar
          moduleCtx={moduleCtx}
          pluginLeftItems={getStatusBarItems("left").map(({ module, item }) => (
            <PluginErrorBoundary
              key={`${module.id}:${item.id}`}
              pluginId={module.id}
              pluginName={module.name}
            >
              {item.render(moduleCtx)}
            </PluginErrorBoundary>
          ))}
          pluginRightItems={getStatusBarItems("right").map(({ module, item }) => (
            <PluginErrorBoundary
              key={`${module.id}:${item.id}`}
              pluginId={module.id}
              pluginName={module.name}
            >
              {item.render(moduleCtx)}
            </PluginErrorBoundary>
          ))}
          bottomOffset={audioDeckBottomOffset}
        />
      </div>
    </div>
  );
}
