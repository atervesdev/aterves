import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { dictionaries } from "./core/i18n";
import {
  dispatchModuleAction,
  dispatchModuleKeyDown,
  dispatchQuickAction,
  getContextActionsFor,
  getEnabledModules,
  getQuickActions,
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
import { useAutoTagQueue } from "./core/hooks/useAutoTagQueue";
import { useDragAndDrop } from "./core/hooks/useDragAndDrop";

// Core Shell Components
import { TitleBar } from "./core/components/TitleBar";
import { OnboardingView } from "./core/components/OnboardingView";
import { SettingsView, type SettingsPageId } from "./core/components/SettingsView";
import { Sidebar } from "./core/components/Sidebar";
import { InspectorPane } from "./core/components/InspectorPane";
import { ContextMenu } from "./core/components/ContextMenu";
import { StatusBar } from "./core/components/StatusBar";
import { CommandPalette, type PaletteItem } from "./core/components/CommandPalette";
import { buildPaletteItems } from "./core/components/buildPaletteItems";

// Feature Module Panes & Helpers
import { ExplorerPane } from "./modules/explorer/ExplorerPane";
import { openInBrowser, openWithDefault } from "./modules/explorer/api";
import { AshtrayPane } from "./modules/ashtray/AshtrayPane";
import { EmbeddedYoutubePane } from "./modules/youtube/EmbeddedYoutubePane";
import { DownloadsPane } from "./modules/downloads/DownloadsPane";
import { MoodboardPane } from "./modules/moodboard/MoodboardPane";
import { NotesPane } from "./modules/notes/NotesPane";
import { AiChatPane } from "./modules/ai/AiChatPane";
import { autoTagWorkspaceItem, inspectAiModel } from "./modules/ai/api";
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
  const [settingsPage, setSettingsPage] = useState<SettingsPageId>("appearance");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recentCommandIds, setRecentCommandIds] = useState<string[]>([]);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: WorkspaceItem | null;
  } | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal | null>(null);
  const [sidebarOverride, setSidebarOverride] = useState<boolean | null>(null);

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
    setScreen("workspace");
    ws.setYoutubeOpen(true);
    ws.setAshtrayOpen(false);
    ws.setMoodboardOpen(false);
    ws.setNotesOpen(false);
    ws.setAiOpen(false);
    ws.setDownloadsOpen(false);
    ws.setEditingItemId(null);
    ws.setSelectedId(null);
  }, [
    ws.setYoutubeOpen,
    ws.setAshtrayOpen,
    ws.setMoodboardOpen,
    ws.setNotesOpen,
    ws.setAiOpen,
    ws.setDownloadsOpen,
    ws.setEditingItemId,
    ws.setSelectedId,
  ]);

  const openAshtray = useCallback(() => {
    setScreen("workspace");
    ws.setAshtrayOpen(true);
    ws.setYoutubeOpen(false);
    ws.setMoodboardOpen(false);
    ws.setNotesOpen(false);
    ws.setAiOpen(false);
    ws.setDownloadsOpen(false);
    ws.setEditingItemId(null);
    ws.setSelectedId(null);
  }, [
    ws.setAshtrayOpen,
    ws.setYoutubeOpen,
    ws.setMoodboardOpen,
    ws.setNotesOpen,
    ws.setAiOpen,
    ws.setDownloadsOpen,
    ws.setEditingItemId,
    ws.setSelectedId,
  ]);

  const openMoodboard = useCallback(() => {
    setScreen("workspace");
    ws.setActiveMoodboardId(null);
    ws.setMoodboardOpen(true);
    ws.setAshtrayOpen(false);
    ws.setYoutubeOpen(false);
    ws.setNotesOpen(false);
    ws.setAiOpen(false);
    ws.setDownloadsOpen(false);
    ws.setEditingItemId(null);
    ws.setSelectedId(null);
  }, [
    ws.setActiveMoodboardId,
    ws.setMoodboardOpen,
    ws.setAshtrayOpen,
    ws.setYoutubeOpen,
    ws.setNotesOpen,
    ws.setAiOpen,
    ws.setDownloadsOpen,
    ws.setEditingItemId,
    ws.setSelectedId,
  ]);

  const openNotes = useCallback(
    (noteId?: string | null) => {
      setScreen("workspace");
      if (noteId !== undefined) {
        ws.setActiveNoteId(noteId);
      }
      ws.setNotesOpen(true);
      ws.setAshtrayOpen(false);
      ws.setYoutubeOpen(false);
      ws.setMoodboardOpen(false);
      ws.setAiOpen(false);
      ws.setDownloadsOpen(false);
      ws.setEditingItemId(null);
      ws.setSelectedId(null);
    },
    [
      ws.setActiveNoteId,
      ws.setNotesOpen,
      ws.setAshtrayOpen,
      ws.setYoutubeOpen,
      ws.setMoodboardOpen,
      ws.setAiOpen,
      ws.setDownloadsOpen,
      ws.setEditingItemId,
      ws.setSelectedId,
    ]
  );

  const openAi = useCallback(
    (chatId?: string | null) => {
      setScreen("workspace");
      if (chatId !== undefined) {
        ws.setActiveAiChatId(chatId);
      }
      ws.setAiOpen(true);
      ws.setNotesOpen(false);
      ws.setAshtrayOpen(false);
      ws.setYoutubeOpen(false);
      ws.setMoodboardOpen(false);
      ws.setDownloadsOpen(false);
      ws.setEditingItemId(null);
      ws.setSelectedId(null);
    },
    [
      ws.setActiveAiChatId,
      ws.setAiOpen,
      ws.setNotesOpen,
      ws.setAshtrayOpen,
      ws.setYoutubeOpen,
      ws.setMoodboardOpen,
      ws.setDownloadsOpen,
      ws.setEditingItemId,
      ws.setSelectedId,
    ]
  );

  const openDownloads = useCallback(() => {
    setScreen("workspace");
    ws.setDownloadsOpen(true);
    ws.setAshtrayOpen(false);
    ws.setYoutubeOpen(false);
    ws.setMoodboardOpen(false);
    ws.setNotesOpen(false);
    ws.setAiOpen(false);
    ws.setEditingItemId(null);
    ws.setSelectedId(null);
    void ws.refreshDownloads();
  }, [
    ws.setDownloadsOpen,
    ws.setAshtrayOpen,
    ws.setYoutubeOpen,
    ws.setMoodboardOpen,
    ws.setNotesOpen,
    ws.setAiOpen,
    ws.setEditingItemId,
    ws.setSelectedId,
    ws.refreshDownloads,
  ]);

  const openExplorer = useCallback(() => {
    setScreen(ws.workspaces.length > 0 ? "workspace" : "onboarding");
    ws.setAshtrayOpen(false);
    ws.setYoutubeOpen(false);
    ws.setMoodboardOpen(false);
    ws.setNotesOpen(false);
    ws.setAiOpen(false);
    ws.setDownloadsOpen(false);
    ws.setEditingItemId(null);
  }, [
    ws.workspaces.length,
    ws.setAshtrayOpen,
    ws.setYoutubeOpen,
    ws.setMoodboardOpen,
    ws.setNotesOpen,
    ws.setAiOpen,
    ws.setDownloadsOpen,
    ws.setEditingItemId,
  ]);

  const openSettings = useCallback((page: SettingsPageId = "appearance") => {
    setSettingsPage(page);
    setScreen("settings");
  }, []);

  const [aiSupportsVision, setAiSupportsVision] = useState(false);
  const [aiAutoTaggingId, setAiAutoTaggingId] = useState<string | null>(null);
  const [aiChatStreaming, setAiChatStreaming] = useState(false);

  const handleAutoTagItemUpdated = useCallback(
    (
      itemId: string,
      patch: Partial<
        Pick<WorkspaceItem, "tags" | "note" | "aiTagStatus" | "aiTagError" | "aiTagAttempts">
      >
    ) => {
      ws.setItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
      );
    },
    [ws.setItems]
  );

  const autoTagQueue = useAutoTagQueue({
    workspace: ws.activeWorkspace,
    aiSettings: prefs.aiSettings,
    aiSupportsVision,
    aiChatBusy: aiChatStreaming,
    onItemUpdated: handleAutoTagItemUpdated,
  });

  useEffect(() => {
    const model = prefs.aiSettings.defaultModel.trim();
    if (!model) {
      setAiSupportsVision(false);
      return;
    }
    let cancelled = false;
    void inspectAiModel(
      prefs.aiSettings.baseUrl,
      prefs.aiSettings.apiKey,
      prefs.aiSettings.providerMode,
      model
    ).then((caps) => {
      if (!cancelled) setAiSupportsVision(caps.vision);
    });
    return () => {
      cancelled = true;
    };
  }, [
    prefs.aiSettings.baseUrl,
    prefs.aiSettings.apiKey,
    prefs.aiSettings.providerMode,
    prefs.aiSettings.defaultModel,
  ]);

  const aiAutoTagItems = useCallback(
    async (targets: WorkspaceItem[]) => {
      if (!ws.activeWorkspaceId || targets.length === 0) return;
      const jobId = `ai-tag-${Date.now()}`;
      let taggedCount = 0;
      let skippedCount = 0;
      let lastError: string | null = null;

      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        setAiAutoTaggingId(target.id);
        reportJob({
          id: jobId,
          moduleId: "ai",
          label: "AI AUTO-TAG",
          targetFile: target.name,
          progress: Math.round((i / targets.length) * 100),
          status: "running",
          detail: targets.length > 1 ? `${i + 1} / ${targets.length}` : undefined,
        });

        const res = await autoTagWorkspaceItem({
          workspaceId: ws.activeWorkspaceId,
          item: target,
          aiSettings: prefs.aiSettings,
        });

        if (res.ok && res.skipped) {
          skippedCount++;
        } else if (res.ok) {
          taggedCount++;
          ws.setItems((prev) =>
            prev.map((it) =>
              it.id === target.id
                ? {
                    ...it,
                    tags: res.tags ?? it.tags,
                    note: res.note !== undefined ? res.note : it.note,
                  }
                : it
            )
          );
        } else if (res.error) {
          lastError = res.error;
        }
      }

      setAiAutoTaggingId(null);

      if (lastError && taggedCount === 0) {
        reportJob({
          id: jobId,
          moduleId: "ai",
          label: "AI AUTO-TAG",
          targetFile: targets[0].name,
          progress: 100,
          status: "error",
          detail: lastError,
        });
      } else {
        const detailParts: string[] = [];
        if (taggedCount > 0) detailParts.push(`${taggedCount} tagged`);
        if (skippedCount > 0) detailParts.push(`${skippedCount} skipped`);
        reportJob({
          id: jobId,
          moduleId: "ai",
          label: "AI AUTO-TAG",
          targetFile:
            targets.length === 1 ? targets[0].name : `${targets.length} items`,
          progress: 100,
          status: "done",
          detail: detailParts.join(" · ") || "Done",
        });
      }
    },
    [ws.activeWorkspaceId, ws.setItems, prefs.aiSettings, reportJob]
  );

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
    moodboardOpen: ws.moodboardOpen,
    notesOpen: ws.notesOpen,
    aiOpen: ws.aiOpen,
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
    openNotes,
    addQuickNote: ws.addQuickNote,
    openAi,
    openInspector: prefs.openInspector,
    openModal,
    closeModal,
    reportJob,
    addTag: ws.addTag,
    aiAutoTagItems,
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

  // Global keyboard shortcuts: Ctrl+K palette, registered modules, then shell Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setContextMenu(null);
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (paletteOpen) return;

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

  const paletteItems = useMemo(() => {
    if (!paletteOpen) return [];
    return buildPaletteItems({
      screen,
      t,
      locale: prefs.locale,
      bilingual: prefs.bilingual,
      theme: prefs.theme,
      accent: prefs.accent,
      fontSize: prefs.fontSize,
      inspectorOpen: prefs.inspectorOpen,
      workspaces: ws.workspaces,
      activeWorkspace: ws.activeWorkspace,
      activeRelDir: ws.activeRelDir,
      folderTree: ws.folderTree,
      items: ws.items,
      selectedItem: ws.selectedItem,
      selectedCount: ws.selectedIds.length,
      ashtrayOpen: ws.ashtrayOpen,
      ashtrayCount: ws.ashtrayItems.length,
      youtubeOpen: ws.youtubeOpen,
      youtubeCount: ws.youtubeItems.length,
      notesOpen: ws.notesOpen,
      notesCount: ws.notes.length,
      aiOpen: ws.aiOpen,
      aiCount: ws.aiChats.length,
      editingItemId: ws.editingItemId,
      moduleCtx,
      onSelectWorkspace: ws.selectWorkspace,
      onAddWorkspace: () => void ws.pickWatchedFolder(),
      onNavigateDir: ws.navigateToDir,
      onNavigateUp: ws.navigateUp,
      onOpenExplorer: openExplorer,
      onOpenAshtray: openAshtray,
      onOpenYoutube: openYoutube,
      onOpenNotes: () => openNotes(),
      onOpenAi: () => openAi(),
      onOpenSettings: openSettings,
      onEmptyAshtray: () => void ws.emptyAshtray(),
      onRefreshWorkspace: () => void ws.refreshCurrent(),
      onOpenItem: openItem,
      onToggleInspector: prefs.toggleInspector,
      onThemeChange: prefs.setThemePersisted,
      onAccentChange: prefs.setAccentPersisted,
      onFontSizeChange: prefs.setFontSizePersisted,
      onLocaleChange: prefs.setLocalePersisted,
      onBilingualChange: prefs.setBilingualPersisted,
    });
  }, [
    paletteOpen,
    screen,
    t,
    prefs,
    ws,
    moduleCtx,
    openExplorer,
    openAshtray,
    openYoutube,
    openNotes,
    openAi,
    openSettings,
    openItem,
  ]);

  const handleExecutePaletteItem = useCallback((item: PaletteItem) => {
    setPaletteOpen(false);
    setRecentCommandIds((prev) => [
      item.id,
      ...prev.filter((id) => id !== item.id),
    ].slice(0, 5));
    item.run();
  }, []);

  const activeEditorModule = resolveEditorModule(ws.editingItem);
  const quickActions = getQuickActions();
  const hasLeftSubPanel = ws.aiOpen || (ws.notesOpen && ws.notes.length > 0);

  useEffect(() => {
    setSidebarOverride(null);
  }, [hasLeftSubPanel]);

  const sidebarCollapsed = sidebarOverride ?? hasLeftSubPanel;

  const showInspector =
    prefs.inspectorOpen &&
    !ws.ashtrayOpen &&
    !ws.youtubeOpen &&
    !ws.moodboardOpen &&
    !ws.notesOpen &&
    !ws.aiOpen &&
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
        bilingual={prefs.bilingual}
        jpStyle={prefs.jpStyle}
        onCycleJpStyle={prefs.cycleJpStyle}
        settingsOpen={screen === "settings"}
        onOpenPalette={() => {
          setContextMenu(null);
          setPaletteOpen(true);
        }}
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
          initialPage={settingsPage}
          onLocaleChange={prefs.setLocalePersisted}
          bilingual={prefs.bilingual}
          onBilingualChange={prefs.setBilingualPersisted}
          theme={prefs.theme}
          onThemeChange={prefs.setThemePersisted}
          accent={prefs.accent}
          onAccentChange={prefs.setAccentPersisted}
          fontSize={prefs.fontSize}
          onFontSizeChange={prefs.setFontSizePersisted}
          jpStyle={prefs.jpStyle}
          onJpStyleChange={prefs.setJpStylePersisted}
          ffmpegPath={prefs.ffmpegPath}
          onFfmpegPathChange={prefs.setFfmpegPath}
          ffprobePath={prefs.ffprobePath}
          onFfprobePathChange={prefs.setFfprobePath}
          ytDlpPath={prefs.ytDlpPath}
          onYtDlpPathChange={prefs.setYtDlpPath}
          aiSettings={prefs.aiSettings}
          onUpdateAiSettings={prefs.updateAiSettingsPersisted}
          workspaces={ws.workspaces}
          activeWorkspaceId={ws.activeWorkspaceId}
          onSelectWorkspace={ws.selectWorkspace}
          onRemoveWorkspace={(id) => void ws.deleteWorkspace(id)}
          onToggleWorkspaceAutoTag={(id, enabled) => void ws.toggleWorkspaceAutoTag(id, enabled)}
          onChangeWorkspaceMode={(id, mode) => void ws.changeWorkspaceOrganizationMode(id, mode)}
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
            moodboardOpen={ws.moodboardOpen}
            moodboardCount={ws.moodboards.length}
            onOpenMoodboard={openMoodboard}
            notesOpen={ws.notesOpen}
            notesCount={ws.notes.length}
            onOpenNotes={() => openNotes()}
            aiOpen={ws.aiOpen}
            aiCount={ws.aiChats.length}
            onOpenAi={() => openAi()}
            youtubeOpen={ws.youtubeOpen}
            youtubeCount={ws.youtubeItems.length}
            onOpenYoutube={openYoutube}
            downloadsOpen={ws.downloadsOpen}
            downloadsCount={ws.downloadItems.length}
            onOpenDownloads={openDownloads}
            ashtrayOpen={ws.ashtrayOpen}
            ashtrayCount={ws.ashtrayItems.length}
            onOpenAshtray={openAshtray}
            onOpenExplorer={openExplorer}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() =>
              setSidebarOverride((prev) => !(prev ?? hasLeftSubPanel))
            }
            dragState={dragState}
          />

          {ws.aiOpen ? (
            <AiChatPane
              t={t}
              locale={prefs.locale}
              bilingual={prefs.bilingual}
              aiSettings={prefs.aiSettings}
              workspaceId={ws.activeWorkspace.id}
              workspaceName={ws.activeWorkspace.name}
              activeRelDir={ws.activeRelDir}
              chats={ws.aiChats}
              activeChatId={ws.activeAiChatId}
              workspaceItems={ws.items}
              onWorkspaceMutated={() => void ws.refreshCurrent()}
              onStreamingChange={setAiChatStreaming}
              onSelectChat={ws.setActiveAiChatId}
              onCreateChat={ws.createNewAiChat}
              onUpdateChat={ws.saveAiChat}
              onDeleteChat={ws.removeAiChat}
              onRefreshChats={ws.refreshAiChats}
              onSaveToNote={async (title, content) => {
                await ws.addQuickNote(title, content);
              }}
              onExportChatToWorkspace={ws.exportAiChatToWorkspace}
              onSaveDefaults={prefs.updateAiSettingsPersisted}
              onOpenAiSettings={() => openSettings("ai")}
            />
          ) : ws.notesOpen ? (
            <NotesPane
              t={t}
              locale={prefs.locale}
              bilingual={prefs.bilingual}
              notes={ws.notes}
              activeNoteId={ws.activeNoteId}
              onSelectNote={ws.setActiveNoteId}
              onCreateNote={ws.addQuickNote}
              onUpdateNote={ws.saveNoteItem}
              onDeleteNote={ws.removeNoteItem}
              onExportNoteToWorkspace={ws.exportNoteToWorkspace}
            />
          ) : ws.moodboardOpen ? (
            <MoodboardPane
              t={t}
              locale={prefs.locale}
              bilingual={prefs.bilingual}
              boards={ws.moodboards}
              board={ws.activeMoodboard}
              onSelectBoard={(id) => ws.setActiveMoodboardId(id)}
              onBackToList={() => ws.setActiveMoodboardId(null)}
              onCreateBoard={(name) => ws.createNewMoodboard(name)}
              onRenameBoard={(id, name) => ws.renameActiveMoodboard(id, name)}
              onDeleteBoard={(id) => ws.deleteActiveMoodboard(id)}
              onItemsChanged={() => void ws.refreshCurrent()}
            />
          ) : ws.downloadsOpen ? (
            <DownloadsPane
              t={t}
              bilingual={prefs.bilingual}
              downloadsDir={ws.downloadsDir}
              items={ws.downloadItems}
              activeWorkspaceName={ws.activeWorkspace.name}
              activeRelDir={ws.activeRelDir}
              onRefresh={ws.refreshDownloads}
              onMoveToWorkspace={(item, strategy) => ws.transferDownload(item, false, strategy)}
              onCopyToWorkspace={(item, strategy) => ws.transferDownload(item, true, strategy)}
              onFlickToAshtray={(item) => ws.flickDownloadToAsh(item)}
            />
          ) : ws.youtubeOpen ? (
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
              onRetrieveToMoodboard={(id) => void ws.retrieveAshtrayToBoard(id)}
              onRetrieveToWorkspace={(id) => void ws.retrieveAshtrayToWs(id)}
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
              bilingual={prefs.bilingual}
              workspaceName={ws.activeWorkspace.name}
              workspaceJpLabel={ws.activeWorkspace.jpLabel}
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

          <InspectorPane
            open={showInspector}
            t={t}
            locale={prefs.locale}
            bilingual={prefs.bilingual}
            workspace={ws.activeWorkspace}
            itemCount={ws.items.length}
            workspaceMemo={ws.activeWorkspace.memo}
            onChangeWorkspaceMemo={ws.updateMemo}
            quickActions={quickActions}
            onRunQuickAction={(action) => dispatchQuickAction(action, moduleCtx)}
            recentNotes={ws.notes}
            onOpenNote={(id) => openNotes(id)}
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
            onAiAutoTag={(it) => aiAutoTagItems([it])}
            aiAutoTaggingId={aiAutoTaggingId}
            aiSupportsVision={aiSupportsVision}
            onTriggerMediaJob={(it) => runQuickCompress(it, 8, moduleCtx)}
          />
        </div>
      )}

      <StatusBar
        activeJob={activeJob}
        onDismiss={dismissJob}
        autoTagQueue={{
          state: autoTagQueue.queueState,
          onApproveBackfill: autoTagQueue.approveBackfill,
          onPause: autoTagQueue.pause,
          onResume: autoTagQueue.resume,
          onRetryFailed: () => void autoTagQueue.retryFailed(),
        }}
      />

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

      {paletteOpen && (
        <CommandPalette
          t={t}
          locale={prefs.locale}
          bilingual={prefs.bilingual}
          items={paletteItems}
          recentIds={recentCommandIds}
          selectionLabel={
            ws.selectedIds.length > 1 && ws.selectedItem
              ? `${ws.selectedItem.name} (+${ws.selectedIds.length - 1})`
              : ws.selectedItem?.name ?? null
          }
          onExecute={handleExecutePaletteItem}
          onClose={() => setPaletteOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
