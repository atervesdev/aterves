import type { Dictionary, Locale } from "../i18n";
import type { DateFormatPreference } from "../formatting";
import type { CityPreference, CurrencyPreference } from "../regional";
import type { DragStartMeta } from "../hooks/useDragAndDrop";
import type {
  AshtrayItem,
  BackgroundJob,
  DragSourceKind,
  DragState,
  FileClipboardState,
  LibraryBucket,
  ModuleRuntimeContext,
  WorkspaceEntry,
  WorkspaceItem,
  WorkspaceTab,
} from "../types";
import type { LibrarySidebarActions } from "../components/ExplorerShellHeader";
import type { OsIntakeSnapshot, OsIntakeSweepResult } from "../../modules/library/api";
import type { SettingsPageId } from "../components/SettingsView";
import {
  getDisabledModuleIds,
  getModuleById,
  resolveEditorModule,
  setModuleEnabled,
} from "../registry";
import { PluginErrorBoundary } from "../components/PluginErrorBoundary";
import { savePreference } from "../../modules/preferences/api";
import { HomePane } from "../../modules/home/HomePane";
import { ExplorerPane } from "../../modules/explorer/ExplorerPane";
import { AshtrayPane } from "../../modules/ashtray/AshtrayPane";
import { LibraryPane } from "../../modules/library/LibraryPane";
import { ThisPcPane } from "../../modules/this-pc/ThisPcPane";
import { listLibraryFolders } from "../../modules/library/api";
import { spawnStickyNote } from "../../modules/notes";

export interface WorkspacePaneRouterProps {
  tab: WorkspaceTab;
  isActive: boolean;
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  city: CityPreference;
  comparisonCity: CityPreference;
  homeCurrencies: CurrencyPreference[];
  dateFormat: DateFormatPreference;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  activeWorkspace: WorkspaceEntry;
  workspaces: WorkspaceEntry[];
  currentFullPath: string;
  activeRelDir: string;
  items: WorkspaceItem[];
  selectedIds: string[];
  selectionAnchorId: string | null;
  fileClipboard: FileClipboardState | null;
  unlinkedCount: number;
  notesCount: number;
  aiCount: number;
  ashtrayItems: AshtrayItem[];
  libraryRevision: number;
  thisPcRevision: number;
  osIntake: OsIntakeSnapshot;
  aiEnabled: boolean;
  notesEnabled: boolean;
  mediaPluginEnabled: boolean;
  waifu2xPluginEnabled: boolean;
  dragState: DragState | null;
  onStartDrag: (
    item: WorkspaceItem,
    e: React.PointerEvent,
    draggedItems?: WorkspaceItem[],
    meta?: DragStartMeta
  ) => void;
  moduleCtx: ModuleRuntimeContext;
  editorSiblingsMap: Map<string, WorkspaceItem[]>;
  pluginEvents: { emit: (event: string, payload?: unknown) => void };
  onSelectIds: (ids: string[], anchorId?: string | null) => void;
  onCopyItemsToClipboard: (
    targets: WorkspaceItem[],
    mode: "copy" | "cut",
    sourceMeta?: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  onClearFileClipboard: () => void;
  onFlickManyToAsh: (items: WorkspaceItem[]) => Promise<void>;
  onNavigateUp: () => void;
  onRefreshWorkspace: () => Promise<void>;
  onBumpLibrary: () => void;
  onBumpThisPc: () => void;
  onMoveItemsToVault: (items: WorkspaceItem[], copyMode?: boolean) => Promise<void>;
  onOpenExplorer: () => void;
  onOpenAi: () => void;
  onOpenNotes: () => void;
  onOpenPluginTab: (pluginId: string, state?: unknown) => void;
  onOpenItem: (item: WorkspaceItem, siblings?: WorkspaceItem[]) => void;
  onLocateRelPath: (relPath: string) => void;
  onOpenSettings: (page: SettingsPageId) => void;
  onRequestCloseTab: (tabId: string) => void;
  onClosePluginTabs: (pluginId: string) => void;
  onSetTabDirty: (tabId: string, dirty: boolean) => void;
  onOpenUnlinkedModal: () => void;
  onOpenContextMenu: (x: number, y: number, item: WorkspaceItem | null) => void;
  onExternalDossierSelection: (ownerTabId: string, item: WorkspaceItem | null) => void;
  onRegisterLibrarySidebarActions: (actions: LibrarySidebarActions | null) => void;
  onRemoveLibraryFolder: (name: string) => Promise<void>;
  onLibraryFoldersReloaded: (folders: string[]) => void;
  onSweepOsIntake: () => Promise<OsIntakeSweepResult>;
  onRetrieveAshtray: (id: string) => Promise<void>;
  onRetrieveAshtrayToBoard: (id: string) => Promise<void>;
  onRetrieveAshtrayToWs: (id: string) => Promise<void>;
  onBurnAshtray: (id: string) => Promise<void>;
  onEmptyAshtray: () => Promise<void>;
  onReportJob: (job: BackgroundJob | null) => void;
}

export function WorkspacePaneRouter({
  tab,
  isActive,
  t,
  locale,
  bilingual,
  city,
  comparisonCity,
  homeCurrencies,
  dateFormat,
  inspectorOpen,
  onToggleInspector,
  activeWorkspace,
  workspaces,
  currentFullPath,
  activeRelDir,
  items,
  selectedIds,
  selectionAnchorId,
  fileClipboard,
  unlinkedCount,
  notesCount,
  aiCount,
  ashtrayItems,
  libraryRevision,
  thisPcRevision,
  osIntake,
  aiEnabled,
  notesEnabled,
  mediaPluginEnabled,
  waifu2xPluginEnabled,
  dragState,
  onStartDrag,
  moduleCtx,
  editorSiblingsMap,
  pluginEvents,
  onSelectIds,
  onCopyItemsToClipboard,
  onClearFileClipboard,
  onFlickManyToAsh,
  onNavigateUp,
  onRefreshWorkspace,
  onBumpLibrary,
  onBumpThisPc,
  onMoveItemsToVault,
  onOpenExplorer,
  onOpenAi,
  onOpenNotes,
  onOpenPluginTab,
  onOpenItem,
  onLocateRelPath,
  onOpenSettings,
  onRequestCloseTab,
  onClosePluginTabs,
  onSetTabDirty,
  onOpenUnlinkedModal,
  onOpenContextMenu,
  onExternalDossierSelection,
  onRegisterLibrarySidebarActions,
  onRemoveLibraryFolder,
  onLibraryFoldersReloaded,
  onSweepOsIntake,
  onRetrieveAshtray,
  onRetrieveAshtrayToBoard,
  onRetrieveAshtrayToWs,
  onBurnAshtray,
  onEmptyAshtray,
  onReportJob,
}: WorkspacePaneRouterProps) {
  switch (tab.kind) {
    case "home":
      return (
        <HomePane
          t={t}
          locale={locale}
          bilingual={bilingual}
          city={city}
          comparisonCity={comparisonCity}
          homeCurrencies={homeCurrencies}
          dateFormat={dateFormat}
          workspaceId={activeWorkspace.id}
          workspaceName={activeWorkspace.name}
          workspaceJpLabel={activeWorkspace.jpLabel}
          itemCount={items.length}
          notesCount={notesCount}
          aiCount={aiCount}
          onOpenExplorer={onOpenExplorer}
          onOpenAi={aiEnabled ? onOpenAi : undefined}
          onOpenQuickNote={notesEnabled ? () => spawnStickyNote() : undefined}
          onOpenNotesTab={notesEnabled ? onOpenNotes : undefined}
          onOpenPluginTab={onOpenPluginTab}
          isActive={isActive}
        />
      );

    case "this-pc":
      return (
        <ThisPcPane
          t={t}
          bilingual={bilingual}
          revision={thisPcRevision}
          activeWorkspaceId={activeWorkspace.id}
          activeWorkspaceName={activeWorkspace.name}
          activeRelDir={activeRelDir}
          fileClipboard={fileClipboard}
          onCopyItemsToClipboard={onCopyItemsToClipboard}
          onClearFileClipboard={onClearFileClipboard}
          dragState={dragState}
          onStartDrag={onStartDrag}
          onMoveToVault={(targets, copyMode) =>
            void onMoveItemsToVault(targets, copyMode).then(() => {
              if (!copyMode) onBumpThisPc();
            })
          }
          onWorkspaceMutated={onRefreshWorkspace}
          onLibraryMutated={onBumpLibrary}
          onOpenInAterves={onOpenItem}
          onDossierSelectionChange={(item) => onExternalDossierSelection(tab.id, item)}
          inspectorOpen={inspectorOpen}
          onToggleInspector={onToggleInspector}
          onReportJob={onReportJob}
          isActive={isActive}
        />
      );

    case "library-documents":
    case "library-pictures":
    case "library-audio":
    case "library-videos":
    case "library-custom": {
      const isCustom = tab.kind === "library-custom";
      const bucket: LibraryBucket = isCustom
        ? tab.libraryFolder ?? ""
        : (tab.kind.replace("library-", "") as LibraryBucket);
      return (
        <LibraryPane
          t={t}
          bilingual={bilingual}
          bucket={bucket}
          revision={libraryRevision}
          activeWorkspaceId={activeWorkspace.id}
          activeWorkspaceName={activeWorkspace.name}
          activeRelDir={activeRelDir}
          fileClipboard={fileClipboard}
          onCopyItemsToClipboard={onCopyItemsToClipboard}
          onClearFileClipboard={onClearFileClipboard}
          dragState={dragState}
          onStartDrag={onStartDrag}
          onMoveToVault={(targets, copyMode) =>
            void onMoveItemsToVault(targets, copyMode).then(() => {
              if (!copyMode) onBumpLibrary();
            })
          }
          onLibraryMutated={onBumpLibrary}
          onRemoveCustomLibrary={isCustom ? () => onRemoveLibraryFolder(bucket) : undefined}
          onWorkspaceMutated={onRefreshWorkspace}
          onThisPcMutated={onBumpThisPc}
          onOpenInAterves={onOpenItem}
          onOpenImageStudio={
            mediaPluginEnabled
              ? (targets) =>
                  pluginEvents.emit("media:open-image-studio", {
                    item: targets[0],
                    items: targets,
                  })
              : undefined
          }
          onOpenMediaStudio={
            mediaPluginEnabled
              ? (targets) =>
                  pluginEvents.emit("media:open-studio", {
                    item: targets[0],
                    items: targets,
                  })
              : undefined
          }
          onOpenWaifu2x={
            waifu2xPluginEnabled
              ? (targets) => pluginEvents.emit("waifu2x:open", targets)
              : undefined
          }
          onDossierSelectionChange={(item) => onExternalDossierSelection(tab.id, item)}
          inspectorOpen={inspectorOpen}
          onToggleInspector={onToggleInspector}
          osIntake={isCustom ? undefined : osIntake}
          onSweepOsIntake={isCustom ? undefined : onSweepOsIntake}
          onOpenIntakeSettings={isCustom ? undefined : () => onOpenSettings("workspaces")}
          onRegisterSidebarActions={onRegisterLibrarySidebarActions}
          onReportJob={isCustom ? undefined : onReportJob}
          isActive={isActive}
        />
      );
    }

    case "ashtray":
      return (
        <AshtrayPane
          t={t}
          locale={locale}
          bilingual={bilingual}
          items={ashtrayItems}
          workspaces={workspaces}
          onRetrieve={async (id) => {
            const item = ashtrayItems.find((entry) => entry.id === id);
            await onRetrieveAshtray(id);
            if (item?.sourceKind === "library_root") {
              const folders = await listLibraryFolders();
              onLibraryFoldersReloaded(folders);
              onBumpLibrary();
            }
          }}
          onRetrieveToMoodboard={(id) => void onRetrieveAshtrayToBoard(id)}
          onRetrieveToWorkspace={(id) => void onRetrieveAshtrayToWs(id)}
          onBurn={(id) => void onBurnAshtray(id)}
          onClearAll={onEmptyAshtray}
          onOpenItem={onOpenItem}
          isActive={isActive}
        />
      );

    case "editor": {
      const editorMod = resolveEditorModule(tab.item);
      if (tab.item && editorMod?.renderEditor) {
        return (
          <PluginErrorBoundary
            pluginId={editorMod.id}
            pluginName={editorMod.name}
            canDisable={!editorMod.core}
            onDisable={(id) => {
              setModuleEnabled(id, false);
              void savePreference("disabledPlugins", JSON.stringify(getDisabledModuleIds()));
            }}
          >
            {editorMod.renderEditor({
              item: tab.item,
              t,
              inspectorOpen,
              onToggleInspector,
              onClose: () => onRequestCloseTab(tab.id),
              ctx: moduleCtx,
              siblings: editorSiblingsMap.get(tab.item.path),
              isActive,
              onDirtyChange: (dirty) => onSetTabDirty(tab.id, dirty),
            })}
          </PluginErrorBoundary>
        );
      }
      return null;
    }

    case "plugin": {
      const pluginMod = tab.pluginId ? getModuleById(tab.pluginId) : undefined;
      if (!pluginMod || !pluginMod.enabled || !pluginMod.renderPane) {
        return (
          <div
            className="flex-1 flex items-center justify-center text-[12px] font-light"
            style={{ color: "var(--ink-muted)" }}
          >
            Plugin &ldquo;{tab.pluginId}&rdquo; is disabled or unavailable.
          </div>
        );
      }
      return (
        <PluginErrorBoundary
          pluginId={pluginMod.id}
          pluginName={pluginMod.name}
          canDisable={!pluginMod.core}
          onDisable={(id) => {
            setModuleEnabled(id, false);
            void savePreference("disabledPlugins", JSON.stringify(getDisabledModuleIds()));
            onClosePluginTabs(id);
          }}
        >
          {pluginMod.renderPane({
            ctx: moduleCtx,
            tab,
            isActive,
            onClose: () => onRequestCloseTab(tab.id),
          })}
        </PluginErrorBoundary>
      );
    }

    case "explorer":
    default:
      return (
        <ExplorerPane
          t={t}
          bilingual={bilingual}
          workspaceId={activeWorkspace.id}
          workspaceName={activeWorkspace.name}
          workspaceJpLabel={activeWorkspace.jpLabel}
          currentFullPath={currentFullPath}
          activeRelDir={activeRelDir}
          items={items}
          selectedIds={selectedIds}
          selectionAnchorId={selectionAnchorId}
          fileClipboard={fileClipboard}
          onSelectIds={onSelectIds}
          onOpenItem={onOpenItem}
          onOpenFileLocation={(item) => onLocateRelPath(item.relPath)}
          onCopyItems={(selected) => onCopyItemsToClipboard(selected, "copy")}
          onCutItems={(selected) => onCopyItemsToClipboard(selected, "cut")}
          onFlickItemsToAshtray={(selected) => void onFlickManyToAsh(selected)}
          onNavigateUp={onNavigateUp}
          onRefresh={() => void onRefreshWorkspace()}
          onContextMenu={(e, item) => {
            e.preventDefault();
            e.stopPropagation();
            onOpenContextMenu(e.clientX, e.clientY, item);
          }}
          onStartDrag={onStartDrag}
          dragState={dragState}
          inspectorOpen={inspectorOpen}
          onToggleInspector={onToggleInspector}
          unlinkedCount={unlinkedCount}
          onOpenUnlinkedModal={onOpenUnlinkedModal}
        />
      );
  }
}
