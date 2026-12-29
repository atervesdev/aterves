import { useCallback, useEffect, useRef } from "react";
import { isTauriRuntime } from "../ipc";
import { MOCK_FOLDERS, MOCK_ITEMS } from "../mockData";
import { notifyError } from "../notifications";
import type { LibraryCounts } from "../types";
import { savePreference } from "../../modules/preferences/api";
import { listDirectory, listFolderTree } from "../../modules/explorer/api";
import { listAshtray } from "../../modules/ashtray/api";
import { listMoodboards } from "../../modules/moodboard/api";
import { listNotes } from "../../modules/notes/api";
import { listAiChats } from "../../modules/ai/api";
import { listDownloads } from "../../modules/downloads/api";
import { listLibraryCounts } from "../../modules/library/api";
import { useRootAndWorkspaces } from "./workspace/useRootAndWorkspaces";
import { useExplorerDirectory } from "./workspace/useExplorerDirectory";
import { useLibraryState } from "./workspace/useLibraryState";
import { useFileMetadata } from "./workspace/useFileMetadata";
import { useWorkspaceReconcile } from "./workspace/useWorkspaceReconcile";
import { useAshtrayState } from "./workspace/useAshtrayState";
import { useWorkspaceNotes } from "./workspace/useWorkspaceNotes";
import { useWorkspaceMoodboards } from "./workspace/useWorkspaceMoodboards";
import { useWorkspaceAiChats } from "./workspace/useWorkspaceAiChats";
import { useDownloadsState } from "./workspace/useDownloadsState";

interface UseWorkspaceOptions {
  applyLoadedPreferences: (prefs: Record<string, string>) => void;
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
}

export function useWorkspace({
  applyLoadedPreferences,
  setScreen,
}: UseWorkspaceOptions) {
  const fullRefreshSeqRef = useRef<number>(0);
  const lastLoadedWsRef = useRef<string>("");

  // Late-bound bridge refs break circular dependencies between sibling domain hooks cleanly.
  const bridgeRef = useRef<{
    onMockHydrate: () => void;
    setLibraryCounts: (counts: LibraryCounts) => void;
    bumpLibrary: () => void;
    refreshDir: (wsId: string) => void;
    resetExplorer: () => void;
    refreshWorkspaceFiles: (wsId: string, relDir: string) => Promise<void>;
    refreshDownloads: () => void;
    activeRelDirRef: React.MutableRefObject<string>;
  }>({
    onMockHydrate: () => {},
    setLibraryCounts: () => {},
    bumpLibrary: () => {},
    refreshDir: () => {},
    resetExplorer: () => {},
    refreshWorkspaceFiles: async () => {},
    refreshDownloads: () => {},
    activeRelDirRef: { current: "" },
  });

  const stableOnMockHydrate = useCallback(() => bridgeRef.current.onMockHydrate(), []);
  const stableOnLibraryCounts = useCallback(
    (counts: LibraryCounts) => bridgeRef.current.setLibraryCounts(counts),
    []
  );
  const stableOnLibraryMutated = useCallback(() => bridgeRef.current.bumpLibrary(), []);
  const stableOnDirChanged = useCallback(
    (wsId: string) => bridgeRef.current.refreshDir(wsId),
    []
  );
  const stableOnResetExplorer = useCallback(() => bridgeRef.current.resetExplorer(), []);
  const stableOnRefreshWorkspace = useCallback(
    (wsId: string, relDir: string) => bridgeRef.current.refreshWorkspaceFiles(wsId, relDir),
    []
  );
  const stableOnRefreshDownloads = useCallback(
    () => bridgeRef.current.refreshDownloads(),
    []
  );

  const root = useRootAndWorkspaces({
    applyLoadedPreferences,
    setScreen,
    onMockHydrate: stableOnMockHydrate,
    onLibraryCountsLoaded: stableOnLibraryCounts,
    onLibraryMutated: stableOnLibraryMutated,
    onDirectoryChanged: stableOnDirChanged,
    onResetExplorerSelection: stableOnResetExplorer,
    onRefreshWorkspace: stableOnRefreshWorkspace,
    activeRelDirRef: bridgeRef.current.activeRelDirRef,
  });

  const explorer = useExplorerDirectory({
    activeWorkspaceId: root.activeWorkspaceId,
    activeWorkspace: root.activeWorkspace,
    onLibrarySourceMoved: stableOnLibraryMutated,
  });

  const library = useLibraryState({
    hydrated: root.hydrated,
    rootConfigured: root.rootStatus.configured,
    rootDir: root.rootStatus.rootDir,
    activeWorkspaceId: root.activeWorkspaceId,
    activeRelDir: explorer.activeRelDir,
    runWithBatchGuard: explorer.runWithBatchGuard,
    refreshDirectoryAndTree: explorer.refreshDirectoryAndTree,
    pruneSelectedIds: explorer.pruneSelectedIds,
    onRefreshDownloads: stableOnRefreshDownloads,
  });

  const metadata = useFileMetadata({
    items: explorer.items,
    selectedId: explorer.selectedId,
    setItems: explorer.setItems,
    swapMaterializedItemId: explorer.swapMaterializedItemId,
  });

  const reconcile = useWorkspaceReconcile({
    activeWorkspaceId: root.activeWorkspaceId,
    autoSortEnabled: Boolean(root.activeWorkspace?.autoSortEnabled),
    activeTargetRef: explorer.activeTargetRef,
    batchMutationDepthRef: explorer.batchMutationDepthRef,
    refreshDirectoryAndTree: explorer.refreshDirectoryAndTree,
    scheduleAutoSort: root.scheduleAutoSort,
  });

  const refreshCurrent = useCallback(async () => {
    if (root.activeWorkspaceId) {
      await bridgeRef.current.refreshWorkspaceFiles(
        root.activeWorkspaceId,
        explorer.activeRelDir
      );
    }
  }, [root.activeWorkspaceId, explorer.activeRelDir]);

  const moodboards = useWorkspaceMoodboards({
    activeWorkspace: root.activeWorkspace,
    activeWorkspaceId: root.activeWorkspaceId,
    activeRelDir: explorer.activeRelDir,
    setSelectedId: explorer.setSelectedId,
    refreshWorkspaceFiles: stableOnRefreshWorkspace,
  });

  const ashtray = useAshtrayState({
    activeWorkspace: root.activeWorkspace,
    activeWorkspaceId: root.activeWorkspaceId,
    activeRelDir: explorer.activeRelDir,
    runWithBatchGuard: explorer.runWithBatchGuard,
    pruneSelectedIds: explorer.pruneSelectedIds,
    setItems: explorer.setItems,
    refreshWorkspaceFiles: stableOnRefreshWorkspace,
    setActiveMoodboardId: moodboards.setActiveMoodboardId,
  });

  const notes = useWorkspaceNotes({
    activeWorkspaceId: root.activeWorkspaceId,
    activeRelDir: explorer.activeRelDir,
    refreshCurrent,
  });

  const aiChats = useWorkspaceAiChats({
    activeWorkspaceId: root.activeWorkspaceId,
    activeRelDir: explorer.activeRelDir,
    refreshCurrent,
  });

  const downloads = useDownloadsState({
    activeWorkspaceId: root.activeWorkspaceId,
    activeRelDir: explorer.activeRelDir,
    setActiveRelDir: explorer.setActiveRelDir,
    refreshWorkspaceFiles: stableOnRefreshWorkspace,
  });

  const refreshWorkspaceFiles = useCallback(
    async (wsId: string, relDir: string) => {
      if (!isTauriRuntime() || !wsId) return;
      const seq = ++fullRefreshSeqRef.current;
      try {
        const [dirItems, tree, ash, boards, wsNotes, wsAiChats, dlSnap, libCounts] =
          await Promise.all([
            listDirectory(wsId, relDir),
            listFolderTree(wsId),
            listAshtray(wsId),
            listMoodboards(wsId),
            listNotes(wsId),
            listAiChats(wsId),
            listDownloads().catch(() => ({ downloadsDir: "", items: [] })),
            listLibraryCounts().catch(() => ({
              documents: 0,
              pictures: 0,
              audio: 0,
              videos: 0,
            })),
          ]);
        if (seq !== fullRefreshSeqRef.current) return;
        if (
          explorer.activeTargetRef.current.wsId !== wsId ||
          explorer.activeTargetRef.current.relDir !== relDir
        ) {
          return;
        }
        explorer.setItems(dirItems);
        explorer.setFolderTree(tree);
        ashtray.setAshtrayItems(ash);
        moodboards.setMoodboards(boards);
        notes.setNotes(wsNotes);
        aiChats.setAiChats(wsAiChats);
        downloads.setDownloadsDir(dlSnap.downloadsDir);
        downloads.setDownloadItems(dlSnap.items);
        library.setLibraryCounts(libCounts);
        notes.setActiveNoteId((prev) =>
          prev && wsNotes.some((n) => n.id === prev) ? prev : null
        );
        aiChats.setActiveAiChatId((prev) =>
          prev && wsAiChats.some((c) => c.id === prev) ? prev : null
        );
        moodboards.setActiveMoodboardId((prev) =>
          prev && boards.some((b) => b.id === prev) ? prev : null
        );
        explorer.syncSelectedIdsWithItems(dirItems);
      } catch (err) {
        console.error("Failed to refresh workspace files:", err);
        notifyError("Failed to refresh workspace", err, {
          category: "files",
          source: "Explorer",
          workspaceId: wsId,
        });
      }
    },
    [aiChats, ashtray, downloads, explorer, library, moodboards, notes]
  );

  bridgeRef.current.onMockHydrate = () => {
    explorer.setFolderTree(MOCK_FOLDERS);
    explorer.setItems(MOCK_ITEMS);
    explorer.setSelectedId("F-0002");
  };
  bridgeRef.current.setLibraryCounts = library.setLibraryCounts;
  bridgeRef.current.bumpLibrary = library.bumpLibrary;
  bridgeRef.current.refreshDir = (wsId: string) => {
    void explorer.refreshDirectoryAndTree(wsId, explorer.activeTargetRef.current.relDir);
  };
  bridgeRef.current.resetExplorer = () => {
    explorer.setActiveRelDir("");
    explorer.setSelectedId(null);
  };
  bridgeRef.current.refreshWorkspaceFiles = refreshWorkspaceFiles;
  bridgeRef.current.refreshDownloads = () => {
    void downloads.refreshDownloads();
  };
  bridgeRef.current.activeRelDirRef = explorer.activeRelDirRef;

  // Full hydration on workspace change; lightweight refresh on subfolder navigation
  useEffect(() => {
    if (
      !root.hydrated ||
      !root.rootStatus.configured ||
      !root.activeWorkspaceId ||
      !isTauriRuntime()
    ) {
      return;
    }
    if (lastLoadedWsRef.current !== root.activeWorkspaceId) {
      lastLoadedWsRef.current = root.activeWorkspaceId;
      reconcile.setUnlinkedRecords([]);
      void refreshWorkspaceFiles(root.activeWorkspaceId, explorer.activeRelDir);
      reconcile.scheduleWorkspaceReconcile(root.activeWorkspaceId, 500, false);
    } else {
      void explorer.refreshDirectoryAndTree(
        root.activeWorkspaceId,
        explorer.activeRelDir
      );
    }
    if (root.activeWorkspace?.autoSortEnabled) {
      root.scheduleAutoSort(root.activeWorkspaceId, 900);
    }
  }, [
    root.hydrated,
    root.rootStatus.configured,
    root.activeWorkspaceId,
    root.activeWorkspace?.autoSortEnabled,
    root.scheduleAutoSort,
    explorer.activeRelDir,
    explorer.refreshDirectoryAndTree,
    reconcile.scheduleWorkspaceReconcile,
    reconcile.setUnlinkedRecords,
    refreshWorkspaceFiles,
  ]);

  const selectWorkspace = useCallback(
    (wsId: string) => {
      root.setActiveWorkspaceId(wsId);
      explorer.setActiveRelDir("");
      explorer.setSelectedId(null);
      aiChats.setActiveAiChatId(null);
      void savePreference("activeWorkspaceId", wsId);
    },
    [aiChats.setActiveAiChatId, explorer.setActiveRelDir, explorer.setSelectedId, root.setActiveWorkspaceId]
  );

  return {
    // Root & Workspaces
    hydrated: root.hydrated,
    rootStatus: root.rootStatus,
    configureRoot: root.configureRoot,
    addRoot: root.addRoot,
    switchRoot: root.switchRoot,
    removeRoot: root.removeRoot,
    workspaces: root.workspaces,
    activeWorkspace: root.activeWorkspace,
    activeWorkspaceId: root.activeWorkspaceId,
    selectWorkspace,
    createNewWorkspace: root.createNewWorkspace,
    registerExistingWorkspace: root.registerExistingWorkspace,
    updateMemo: root.updateMemo,
    toggleWorkspaceAutoTag: root.toggleWorkspaceAutoTag,
    toggleWorkspaceAutoSort: root.toggleWorkspaceAutoSort,
    sortWorkspaceNow: root.sortWorkspaceNow,
    changeWorkspaceOrganizationMode: root.changeWorkspaceOrganizationMode,
    deleteWorkspace: root.deleteWorkspace,

    // Library & OS Intake
    libraryCounts: library.libraryCounts,
    libraryRevision: library.libraryRevision,
    refreshLibraryCounts: library.refreshLibraryCounts,
    bumpLibrary: library.bumpLibrary,
    sendItemsToLibrary: library.sendItemsToLibrary,
    osIntake: library.osIntake,
    refreshOsIntake: library.refreshOsIntake,
    updateOsIntakeMode: library.updateOsIntakeMode,
    sweepOsIntakeNow: library.sweepOsIntakeNow,

    // Explorer Directory, Selection & Clipboard
    activeRelDir: explorer.activeRelDir,
    currentFullPath: explorer.currentFullPath,
    folderTree: explorer.folderTree,
    items: explorer.items,
    setItems: explorer.setItems,
    selectedId: explorer.selectedId,
    setSelectedId: explorer.setSelectedId,
    selectedIds: explorer.selectedIds,
    setSelectedIds: explorer.setSelectedIds,
    selectionAnchorId: explorer.selectionAnchorId,
    selectedItem: explorer.selectedItem,
    fileClipboard: explorer.fileClipboard,
    copyItemsToClipboard: explorer.copyItemsToClipboard,
    clearFileClipboard: explorer.clearFileClipboard,
    pasteFileClipboard: explorer.pasteFileClipboard,
    refreshCurrent,
    refreshDirectoryAndTree: explorer.refreshDirectoryAndTree,
    runWithBatchGuard: explorer.runWithBatchGuard,
    navigateToDir: explorer.navigateToDir,
    navigateUp: explorer.navigateUp,
    moveOrCopyItem: explorer.moveOrCopyItem,
    moveOrCopyItems: explorer.moveOrCopyItems,
    explorerConflictPrompt: explorer.conflictPrompt,
    setExplorerConflictPrompt: explorer.setConflictPrompt,

    // Metadata
    updateMedia: metadata.updateMedia,
    updateNote: metadata.updateNote,
    addTag: metadata.addTag,
    removeTag: metadata.removeTag,

    // Reconciliation
    unlinkedRecords: reconcile.unlinkedRecords,
    reconcileActiveWorkspace: reconcile.reconcileActiveWorkspace,
    relinkRecord: reconcile.relinkRecord,
    discardUnlinkedRecords: reconcile.discardUnlinkedRecords,

    // Ashtray
    ashtrayItems: ashtray.ashtrayItems,
    flickToAsh: ashtray.flickToAsh,
    flickManyToAsh: ashtray.flickManyToAsh,
    retrieveAshtray: ashtray.retrieveAshtray,
    retrieveAshtrayToBoard: ashtray.retrieveAshtrayToBoard,
    retrieveAshtrayToWs: ashtray.retrieveAshtrayToWs,
    burnAshtray: ashtray.burnAshtray,
    emptyAshtray: ashtray.emptyAshtray,

    // Moodboards
    moodboards: moodboards.moodboards,
    activeMoodboardId: moodboards.activeMoodboardId,
    setActiveMoodboardId: moodboards.setActiveMoodboardId,
    activeMoodboard: moodboards.activeMoodboard,
    createNewMoodboard: moodboards.createNewMoodboard,
    renameActiveMoodboard: moodboards.renameActiveMoodboard,
    deleteActiveMoodboard: moodboards.deleteActiveMoodboard,

    // Notes
    notes: notes.notes,
    activeNoteId: notes.activeNoteId,
    setActiveNoteId: notes.setActiveNoteId,
    addQuickNote: notes.addQuickNote,
    saveNoteItem: notes.saveNoteItem,
    removeNoteItem: notes.removeNoteItem,
    exportNoteToWorkspace: notes.exportNoteToWorkspace,

    // AI Chats
    aiChats: aiChats.aiChats,
    activeAiChatId: aiChats.activeAiChatId,
    setActiveAiChatId: aiChats.setActiveAiChatId,
    refreshAiChats: aiChats.refreshAiChats,
    createNewAiChat: aiChats.createNewAiChat,
    saveAiChat: aiChats.saveAiChat,
    removeAiChat: aiChats.removeAiChat,
    exportAiChatToWorkspace: aiChats.exportAiChatToWorkspace,

    // Downloads
    downloadsDir: downloads.downloadsDir,
    downloadItems: downloads.downloadItems,
    refreshDownloads: downloads.refreshDownloads,
    transferDownload: downloads.transferDownload,
    flickDownloadToAsh: downloads.flickDownloadToAsh,
  };
}
