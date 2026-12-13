import { Fragment, useCallback, useEffect, useState } from "react";
import { dictionaries } from "./core/i18n";
import {
  dispatchModuleAction,
  dispatchModuleKeyDown,
  getContextActionsFor,
  getEnabledModules,
  resolveEditorModule,
} from "./core/registry";
import type {
  ActiveModal,
  ModuleRuntimeContext,
  WorkspaceItem,
} from "./core/types";

// Core Shell Hooks
import { usePreferences } from "./core/hooks/usePreferences";
import { useWorkspace } from "./core/hooks/useWorkspace";
import { useBackgroundJobs } from "./core/hooks/useBackgroundJobs";
import { useDragAndDrop } from "./core/hooks/useDragAndDrop";

// Core Shell Components
import { TitleBar } from "./core/components/TitleBar";
import { OnboardingView } from "./core/components/OnboardingView";
import { SettingsView } from "./core/components/SettingsView";
import { Sidebar } from "./core/components/Sidebar";
import { InspectorPane } from "./core/components/InspectorPane";
import { ContextMenu } from "./core/components/ContextMenu";
import { StatusBar } from "./core/components/StatusBar";

// Feature Module Panes & Helpers
import { ExplorerPane } from "./modules/explorer/ExplorerPane";
import { openInBrowser, openWithDefault } from "./modules/explorer/api";
import { AshtrayPane } from "./modules/ashtray/AshtrayPane";
import { EmbeddedYoutubePane } from "./modules/youtube/EmbeddedYoutubePane";
import { downloadYoutubeVideo } from "./modules/youtube/api";
import { handleSmartPasteEvent } from "./modules/smart-clipboard";
import {
  IMAGE_STUDIO_MODAL_ID,
  MEDIA_STUDIO_MODAL_ID,
  runQuickCompress,
} from "./modules/media";

export function App() {
  const [screen, setScreen] = useState<"onboarding" | "workspace" | "settings">(
    "workspace"
  );
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: WorkspaceItem | null;
  } | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal | null>(null);

  const prefs = usePreferences();
  const ws = useWorkspace({
    applyLoadedPreferences: prefs.applyLoadedPreferences,
    setScreen,
  });

  const { activeJob, reportJob, dismissJob } = useBackgroundJobs(() => {
    void ws.refreshCurrent();
  });

  const { dragState, startDrag } = useDragAndDrop({
    onDropAshtray: (items) => void ws.flickManyToAsh(items),
    onDropFolder: (items, targetRelDir, copyMode) =>
      void ws.moveOrCopyItems(items, targetRelDir, copyMode),
  });

  const t = dictionaries[prefs.locale];

  const openInEditor = useCallback(
    (item: WorkspaceItem) => {
      ws.setSelectedId(item.id);
      ws.setEditingItemId(item.id);
    },
    [ws.setSelectedId, ws.setEditingItemId]
  );

  const openItem = useCallback(
    (item: WorkspaceItem) => {
      if (item.category === "folder") {
        ws.navigateToDir(item.relPath);
      } else if (resolveEditorModule(item)) {
        openInEditor(item);
      } else {
        void openWithDefault(item.path).catch(console.error);
      }
    },
    [ws.navigateToDir, openInEditor]
  );

  const openModal = useCallback((id: string, payload?: unknown) => {
    setContextMenu(null);
    setActiveModal({ id, payload });
  }, []);

  const closeModal = useCallback(() => {
    setActiveModal(null);
  }, []);

  const openYoutube = useCallback(() => {
    ws.setYoutubeOpen(true);
    ws.setAshtrayOpen(false);
    ws.setEditingItemId(null);
    ws.setSelectedId(null);
  }, [ws.setYoutubeOpen, ws.setAshtrayOpen, ws.setEditingItemId, ws.setSelectedId]);

  const moduleCtx: ModuleRuntimeContext = {
    screen,
    activeWorkspace: ws.activeWorkspace,
    activeWorkspaceId: ws.activeWorkspaceId,
    activeRelDir: ws.activeRelDir,
    currentFullPath: ws.currentFullPath,
    items: ws.items,
    selectedId: ws.selectedId,
    selectedIds: ws.selectedIds,
    selectionAnchorId: ws.selectionAnchorId,
    fileClipboard: ws.fileClipboard,
    editingItemId: ws.editingItemId,
    ashtrayOpen: ws.ashtrayOpen,
    youtubeOpen: ws.youtubeOpen,
    activeModal,
    t,
    locale: prefs.locale,
    bilingual: prefs.bilingual,
    refreshWorkspace: ws.refreshCurrent,
    setSelectedId: ws.setSelectedId,
    setSelectedIds: ws.setSelectedIds,
    setItems: ws.setItems,
    openInEditor,
    closeEditor: () => ws.setEditingItemId(null),
    openItem,
    navigateToDir: ws.navigateToDir,
    navigateUp: ws.navigateUp,
    openYoutube,
    addEmbeddedYoutubeItem: ws.addYoutubeItem,
    openInspector: prefs.openInspector,
    openModal,
    closeModal,
    reportJob,
    addTag: ws.addTag,
    flickToAsh: ws.flickToAsh,
    flickManyToAsh: ws.flickManyToAsh,
    copyItemsToClipboard: ws.copyItemsToClipboard,
    clearFileClipboard: ws.clearFileClipboard,
    pasteFileClipboard: ws.pasteFileClipboard,
  };

  // Global Smart Clipboard paste listener (Ctrl+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      void handleSmartPasteEvent(e, moduleCtx);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  // Global keyboard shortcuts: delegate to registered modules first, then shell Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      const inInput =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        Boolean(targetEl?.isContentEditable);

      if (dispatchModuleKeyDown(e, inInput, moduleCtx)) {
        return;
      }

      if (e.key === "Escape" && !inInput) {
        if (screen === "settings") {
          setScreen("workspace");
        } else if (ws.editingItemId) {
          ws.setEditingItemId(null);
        } else if (ws.selectedIds.length > 0) {
          ws.setSelectedIds([], null);
        } else if (ws.fileClipboard?.mode === "cut") {
          ws.clearFileClipboard();
        }
        setContextMenu(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const activeEditorModule = resolveEditorModule(ws.editingItem);
  const showInspector =
    prefs.inspectorOpen &&
    !ws.ashtrayOpen &&
    !ws.youtubeOpen &&
    !activeEditorModule?.hideInspectorWhenEditing;

  const dragBadgeLabel = dragState
    ? dragState.dropKind === "ashtray"
      ? t.dragAsh
      : dragState.copyMode
      ? t.dragCopy
      : t.dragMove
    : "";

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
      {/* Ultra-subtle analog matte grain */}
      <div className="atelier-grain" aria-hidden="true" />

      <TitleBar
        t={t}
        settingsOpen={screen === "settings"}
        onToggleSettings={() =>
          setScreen((prev) =>
            prev === "settings"
              ? ws.workspaces.length > 0
                ? "workspace"
                : "onboarding"
              : "settings"
          )
        }
      />

      {!ws.hydrated ? (
        <main className="flex-1" style={{ backgroundColor: "var(--bg-canvas)" }} />
      ) : screen === "onboarding" || !ws.activeWorkspace ? (
        <OnboardingView
          t={t}
          locale={prefs.locale}
          bilingual={prefs.bilingual}
          hasWorkspaces={ws.workspaces.length > 0}
          onPickFolder={() => void ws.pickWatchedFolder()}
          onEnterWorkspace={() => setScreen("workspace")}
        />
      ) : screen === "settings" ? (
        <SettingsView
          t={t}
          locale={prefs.locale}
          onLocaleChange={prefs.setLocalePersisted}
          bilingual={prefs.bilingual}
          onBilingualChange={prefs.setBilingualPersisted}
          theme={prefs.theme}
          onThemeChange={prefs.setThemePersisted}
          accent={prefs.accent}
          onAccentChange={prefs.setAccentPersisted}
          fontSize={prefs.fontSize}
          onFontSizeChange={prefs.setFontSizePersisted}
          ffmpegPath={prefs.ffmpegPath}
          onFfmpegPathChange={prefs.setFfmpegPath}
          ffprobePath={prefs.ffprobePath}
          onFfprobePathChange={prefs.setFfprobePath}
          ytDlpPath={prefs.ytDlpPath}
          onYtDlpPathChange={prefs.setYtDlpPath}
          workspaces={ws.workspaces}
          activeWorkspaceId={ws.activeWorkspaceId}
          onSelectWorkspace={ws.selectWorkspace}
          onRemoveWorkspace={(id) => void ws.deleteWorkspace(id)}
          onBack={() => setScreen("workspace")}
          onOpenOnboarding={() => void ws.pickWatchedFolder()}
        />
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <Sidebar
            t={t}
            bilingual={prefs.bilingual}
            workspaces={ws.workspaces}
            activeWorkspaceId={ws.activeWorkspace.id}
            onSelectWorkspace={ws.selectWorkspace}
            onAddWorkspace={() => void ws.pickWatchedFolder()}
            folderTree={ws.folderTree}
            activeRelDir={ws.activeRelDir}
            onNavigateDir={ws.navigateToDir}
            youtubeOpen={ws.youtubeOpen}
            youtubeCount={ws.youtubeItems.length}
            onOpenYoutube={openYoutube}
            ashtrayOpen={ws.ashtrayOpen}
            ashtrayCount={ws.ashtrayItems.length}
            onOpenAshtray={() => {
              ws.setAshtrayOpen(true);
              ws.setYoutubeOpen(false);
              ws.setEditingItemId(null);
              ws.setSelectedId(null);
            }}
            dragState={dragState}
          />

          {ws.youtubeOpen ? (
            <EmbeddedYoutubePane
              t={t}
              locale={prefs.locale}
              bilingual={prefs.bilingual}
              items={ws.youtubeItems}
              onAdd={(vid, url, title) => void ws.addYoutubeItem(vid, url, title)}
              onUpdate={(id, title, note) => void ws.updateYoutubeItem(id, title, note)}
              onRemove={(id) => void ws.removeYoutubeItem(id)}
              onDownload={(url, format) => {
                if (!ws.activeWorkspace) return;
                void downloadYoutubeVideo(
                  ws.activeWorkspace.id,
                  ws.activeRelDir,
                  url,
                  format
                ).catch((err) => {
                  reportJob({
                    id: `yt-err-${Date.now()}`,
                    moduleId: "youtube",
                    label: "error",
                    targetFile: `yt-dlp (${format})`,
                    progress: 0,
                    status: "error",
                    detail: typeof err === "string" ? err : String(err),
                  });
                });
              }}
              onOpenExternal={(url) => void openInBrowser(url).catch(console.error)}
            />
          ) : ws.ashtrayOpen ? (
            <AshtrayPane
              t={t}
              locale={prefs.locale}
              bilingual={prefs.bilingual}
              items={ws.ashtrayItems}
              onRetrieve={(id) => void ws.retrieveAshtray(id)}
              onBurn={(id) => void ws.burnAshtray(id)}
              onClearAll={() => void ws.emptyAshtray()}
            />
          ) : ws.editingItem && activeEditorModule?.renderEditor ? (
            activeEditorModule.renderEditor({
              item: ws.editingItem,
              t,
              inspectorOpen: prefs.inspectorOpen,
              onToggleInspector: prefs.toggleInspector,
              onClose: () => ws.setEditingItemId(null),
              ctx: moduleCtx,
            })
          ) : (
            <ExplorerPane
              t={t}
              currentFullPath={ws.currentFullPath}
              activeRelDir={ws.activeRelDir}
              items={ws.items}
              selectedIds={ws.selectedIds}
              selectionAnchorId={ws.selectionAnchorId}
              fileClipboard={ws.fileClipboard}
              onSelectIds={ws.setSelectedIds}
              onOpenItem={openItem}
              onNavigateUp={ws.navigateUp}
              onContextMenu={(e, item) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({ x: e.clientX, y: e.clientY, item });
              }}
              onStartDrag={startDrag}
              dragState={dragState}
              inspectorOpen={prefs.inspectorOpen}
              onToggleInspector={prefs.toggleInspector}
            />
          )}

          {showInspector && (
            <InspectorPane
              t={t}
              locale={prefs.locale}
              bilingual={prefs.bilingual}
              workspace={ws.activeWorkspace}
              itemCount={ws.items.length}
              workspaceMemo={ws.activeWorkspace.memo}
              onChangeWorkspaceMemo={ws.updateMemo}
              item={ws.selectedItem}
              onClose={prefs.toggleInspector}
              onOpenInEditor={openInEditor}
              onOpenInBrowser={(p) => void openInBrowser(p).catch(console.error)}
              onOpenMediaStudio={(it) => openModal(MEDIA_STUDIO_MODAL_ID, { item: it })}
              onOpenImageStudio={(it) => openModal(IMAGE_STUDIO_MODAL_ID, it)}
              onUpdateMedia={ws.updateMedia}
              onUpdateNote={ws.updateNote}
              onAddTag={ws.addTag}
              onRemoveTag={ws.removeTag}
              onTriggerMediaJob={(it) => runQuickCompress(it, 8, moduleCtx)}
            />
          )}
        </div>
      )}

      <StatusBar activeJob={activeJob} onDismiss={dismissJob} />

      {/* Sleek Floating Drag Pill */}
      {dragState && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-1.5 border rounded-[3px] backdrop-blur-xl flex items-center gap-2.5 select-none"
          style={{
            left: dragState.x + 14,
            top: dragState.y + 12,
            backgroundColor: "var(--bg-glass)",
            borderColor:
              dragState.dropKind !== null ? "var(--accent)" : "var(--rule-strong)",
          }}
        >
          <span
            className="text-[12px] font-light max-w-[180px] truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {dragState.items.length > 1
              ? `${dragState.item.name} (+${dragState.items.length - 1})`
              : dragState.item.name}
          </span>
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.12em] px-1.5 py-[1px] rounded-[2px]"
            style={{
              backgroundColor:
                dragState.dropKind !== null ? "var(--accent)" : "var(--bg-active)",
              color:
                dragState.dropKind !== null
                  ? "var(--accent-ink)"
                  : "var(--ink-muted)",
            }}
          >
            {dragBadgeLabel}
          </span>
        </div>
      )}

      {contextMenu && (
        <ContextMenu
          t={t}
          x={contextMenu.x}
          y={contextMenu.y}
          item={contextMenu.item}
          actions={getContextActionsFor(
            contextMenu.item ? "item" : "background",
            contextMenu.item?.category,
            contextMenu.item?.ext
          )}
          onClose={() => setContextMenu(null)}
          onAction={(action, item) => dispatchModuleAction(action, item, moduleCtx)}
        />
      )}

      {/* Module-owned modals */}
      {getEnabledModules().map((mod) =>
        mod.renderModal ? (
          <Fragment key={mod.id}>{mod.renderModal(moduleCtx)}</Fragment>
        ) : null
      )}
    </div>
  );
}

export default App;
