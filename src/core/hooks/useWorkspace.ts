import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime } from "../ipc";
import { MOCK_FOLDERS, MOCK_ITEMS, MOCK_WORKSPACES } from "../mockData";
import { notifyError, notifyInfo, notifySuccess, notifyWarning } from "../notifications";
import type {
  AshtrayItem,
  AtervesRootStatus,
  DownloadItem,
  DragSourceKind,
  EmbeddedYoutubeItem,
  FileClipboardState,
  FolderNode,
  LibraryBucket,
  LibraryCounts,
  MediaSpecs,
  MoodboardEntry,
  NoteItem,
  WorkspaceEntry,
  WorkspaceItem,
  WorkspaceOrganizationMode,
} from "../types";
import { loadPreferences, savePreference } from "../../modules/preferences/api";
import {
  configureAtervesRoot,
  createWorkspace,
  getAtervesRootStatus,
  activateAtervesRoot,
  registerAtervesRoot,
  listWorkspaces,
  removeWorkspace,
  setWorkspaceAutoSort,
  setWorkspaceAutoTag,
  setWorkspaceOrganizationMode,
  updateWorkspaceMemo,
  watchWorkspace,
  watchLibrary,
} from "../../modules/workspaces/api";
import {
  getOsIntakeStatus,
  listLibraryCounts,
  moveWorkspaceItemToLibrary,
  runOsIntakeSweep,
  setOsIntakeMode,
  sortWorkspaceToLibrary,
  syncOsIntakeWatcher,
  type OsIntakeMode,
  type OsIntakeSnapshot,
  type OsIntakeSweepResult,
  type SortWorkspaceResult,
} from "../../modules/library/api";
import { transferPcToWorkspace } from "../../modules/this-pc/api";
import {
  copyItem,
  discardUnlinkedFileRecords,
  listDirectory,
  listFolderTree,
  moveItem,
  reconcileWorkspaceFiles,
  relinkFileRecord,
  type UnlinkedFileRecord,
  type WatcherRenameSummaryEvent,
} from "../../modules/explorer/api";
import {
  burnAshtrayItem,
  clearAshtray,
  flickToAshtray,
  listAshtray,
  retrieveAshtrayToMoodboard,
  retrieveAshtrayToWorkspace,
  retrieveFromAshtray,
} from "../../modules/ashtray/api";
import {
  createMoodboard,
  deleteMoodboard,
  listMoodboards,
  renameMoodboard,
} from "../../modules/moodboard/api";
import { saveFileMetadata } from "../../modules/metadata/api";
import { probeMedia } from "../../modules/media/api";
import {
  addEmbeddedYoutube,
  listEmbeddedYoutube,
  removeEmbeddedYoutube,
  updateEmbeddedYoutube,
} from "../../modules/youtube/api";
import {
  createNote,
  deleteNote,
  deriveNoteTitle,
  listNotes,
  updateNote as updateNoteApi,
} from "../../modules/notes/api";
import { createFileWithContent } from "../../modules/smart-clipboard/api";
import {
  flickDownloadToAshtray,
  listDownloads,
  transferDownloadToWorkspace,
  type DownloadConflictStrategy,
  type TransferDownloadResult,
} from "../../modules/downloads/api";
import {
  createAiChat,
  deleteAiChat,
  listAiChats,
  updateAiChat,
} from "../../modules/ai/api";
import {
  DEFAULT_AI_GEN_PARAMS,
  type AiChatDto,
  type AiGenParams,
} from "../../modules/ai/types";

interface UseWorkspaceOptions {
  applyLoadedPreferences: (prefs: Record<string, string>) => void;
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
}

export function useWorkspace({
  applyLoadedPreferences,
  setScreen,
}: UseWorkspaceOptions) {
  const [hydrated, setHydrated] = useState(false);
  const [rootStatus, setRootStatus] = useState<AtervesRootStatus>({
    configured: false,
    rootDir: null,
    configuredHint: null,
    missingOnDisk: false,
    hasLegacyAppdata: false,
    roots: [],
  });
  const [libraryCounts, setLibraryCounts] = useState<LibraryCounts>({
    documents: 0,
    pictures: 0,
    audio: 0,
    videos: 0,
  });
  const [libraryRevision, setLibraryRevision] = useState<number>(0);
  const [osIntake, setOsIntake] = useState<OsIntakeSnapshot>({
    sources: [],
    totalPendingEnabled: 0,
    autoActiveCount: 0,
  });
  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>("");
  const [activeRelDir, setActiveRelDir] = useState<string>("");
  const [folderTree, setFolderTree] = useState<FolderNode[]>([]);
  const [items, setItems] = useState<WorkspaceItem[]>([]);
  const [ashtrayItems, setAshtrayItems] = useState<AshtrayItem[]>([]);
  const [ashtrayOpen, setAshtrayOpen] = useState<boolean>(false);
  const [youtubeItems, setYoutubeItems] = useState<EmbeddedYoutubeItem[]>([]);
  const [youtubeOpen, setYoutubeOpen] = useState<boolean>(false);
  const [moodboards, setMoodboards] = useState<MoodboardEntry[]>([]);
  const [activeMoodboardId, setActiveMoodboardId] = useState<string | null>(null);
  const [moodboardOpen, setMoodboardOpen] = useState<boolean>(false);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState<boolean>(false);
  const [aiChats, setAiChats] = useState<AiChatDto[]>([]);
  const [activeAiChatId, setActiveAiChatId] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [downloadsDir, setDownloadsDir] = useState<string>("");
  const [downloadItems, setDownloadItems] = useState<DownloadItem[]>([]);
  const [downloadsOpen, setDownloadsOpen] = useState<boolean>(false);
  const [selectedIds, setSelectedIdsState] = useState<string[]>([]);
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  const [fileClipboard, setFileClipboard] = useState<FileClipboardState | null>(null);
  const [unlinkedRecords, setUnlinkedRecords] = useState<UnlinkedFileRecord[]>([]);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  const selectedId = selectedIds.length > 0 ? selectedIds[selectedIds.length - 1] : null;

  const setSelectedId = useCallback((id: string | null) => {
    setSelectedIdsState(id ? [id] : []);
    setSelectionAnchorId(id);
  }, []);

  const setSelectedIds = useCallback((ids: string[], anchorId?: string | null) => {
    const unique = Array.from(new Set(ids));
    setSelectedIdsState(unique);
    if (anchorId !== undefined) {
      setSelectionAnchorId(anchorId);
    } else if (unique.length === 0) {
      setSelectionAnchorId(null);
    }
  }, []);

  const metaSaveTimer = useRef<number | null>(null);
  const memoSaveTimer = useRef<number | null>(null);
  const autoSortTimerRef = useRef<number | null>(null);
  const autoSortBusyRef = useRef<boolean>(false);
  const osIntakeTimerRef = useRef<number | null>(null);
  const osIntakeBusyRef = useRef<boolean>(false);
  const probedIdsRef = useRef<Set<string>>(new Set());

  // Single-flight coalescing & batch-mutation guards to prevent refresh storms
  const activeTargetRef = useRef<{ wsId: string; relDir: string }>({
    wsId: "",
    relDir: "",
  });
  activeTargetRef.current = { wsId: activeWorkspaceId, relDir: activeRelDir };
  const dirRefreshInFlightRef = useRef<boolean>(false);
  const dirRefreshPendingRef = useRef<{ wsId: string; relDir: string } | null>(null);
  const fullRefreshSeqRef = useRef<number>(0);
  const batchMutationDepthRef = useRef<number>(0);
  const reconcileBusyRef = useRef<boolean>(false);
  const reconcilePendingWsRef = useRef<string | null>(null);
  const reconcileTimerRef = useRef<number | null>(null);

  const runWithBatchGuard = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    batchMutationDepthRef.current += 1;
    try {
      return await fn();
    } finally {
      batchMutationDepthRef.current = Math.max(0, batchMutationDepthRef.current - 1);
    }
  }, []);

  const refreshLibraryCounts = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const counts = await listLibraryCounts();
      setLibraryCounts(counts);
    } catch {
      // Ignore before root is configured
    }
  }, []);

  const refreshOsIntake = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const snap = await getOsIntakeStatus();
      setOsIntake(snap);
    } catch {
      // Ignore before root is configured
    }
  }, []);

  const bumpLibrary = useCallback(() => {
    setLibraryRevision((v) => v + 1);
    void refreshLibraryCounts();
    void refreshOsIntake();
  }, [refreshLibraryCounts, refreshOsIntake]);

  // Lightweight single-flight refresh for filesystem watcher events & folder navigation:
  // only reloads the active directory listing + folder tree (never scans OS Downloads or unrelated tables).
  const refreshDirectoryAndTree = useCallback(async (wsId: string, relDir: string) => {
    if (!isTauriRuntime() || !wsId) return;
    if (dirRefreshInFlightRef.current) {
      dirRefreshPendingRef.current = { wsId, relDir };
      return;
    }

    dirRefreshInFlightRef.current = true;
    let nextTarget: { wsId: string; relDir: string } | null = { wsId, relDir };

    try {
      while (nextTarget) {
        const current = nextTarget;
        dirRefreshPendingRef.current = null;

        try {
          const [dirItems, tree] = await Promise.all([
            listDirectory(current.wsId, current.relDir),
            listFolderTree(current.wsId),
          ]);

          // Discard stale response if user switched workspace or folder while in flight
          if (
            activeTargetRef.current.wsId === current.wsId &&
            activeTargetRef.current.relDir === current.relDir
          ) {
            setItems(dirItems);
            setFolderTree(tree);
            const validIds = new Set(dirItems.map((it) => it.id));
            setSelectedIdsState((prev) => {
              const next = prev.filter((id) => validIds.has(id));
              return next.length === prev.length ? prev : next;
            });
          }
        } catch (err) {
          console.error("Failed to refresh directory:", err);
        }

        nextTarget = dirRefreshPendingRef.current;
      }
    } finally {
      dirRefreshInFlightRef.current = false;
    }
  }, []);

  const refreshWorkspaceFiles = useCallback(async (wsId: string, relDir: string) => {
    if (!isTauriRuntime() || !wsId) return;
    const seq = ++fullRefreshSeqRef.current;
    try {
      const [dirItems, tree, ash, yt, boards, wsNotes, wsAiChats, dlSnap, libCounts] =
        await Promise.all([
          listDirectory(wsId, relDir),
          listFolderTree(wsId),
          listAshtray(wsId),
          listEmbeddedYoutube(wsId),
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
      // Ignore superseded full refresh results
      if (seq !== fullRefreshSeqRef.current) return;
      if (
        activeTargetRef.current.wsId !== wsId ||
        activeTargetRef.current.relDir !== relDir
      ) {
        return;
      }
      setItems(dirItems);
      setFolderTree(tree);
      setAshtrayItems(ash);
      setYoutubeItems(yt);
      setMoodboards(boards);
      setNotes(wsNotes);
      setAiChats(wsAiChats);
      setDownloadsDir(dlSnap.downloadsDir);
      setDownloadItems(dlSnap.items);
      setLibraryCounts(libCounts);
      setActiveNoteId((prev) =>
        prev && wsNotes.some((n) => n.id === prev) ? prev : null
      );
      setActiveAiChatId((prev) =>
        prev && wsAiChats.some((c) => c.id === prev) ? prev : null
      );
      setActiveMoodboardId((prev) =>
        prev && boards.some((b) => b.id === prev) ? prev : null
      );
      const validIds = new Set(dirItems.map((it) => it.id));
      setSelectedIdsState((prev) => {
        const next = prev.filter((id) => validIds.has(id));
        return next.length === prev.length ? prev : next;
      });
    } catch (err) {
      console.error("Failed to refresh workspace files:", err);
      notifyError("Failed to refresh workspace", err, {
        category: "files",
        source: "Explorer",
        workspaceId: wsId,
      });
    }
  }, []);

  const refreshCurrent = useCallback(async () => {
    if (activeWorkspaceId) {
      await refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
    }
  }, [activeWorkspaceId, activeRelDir, refreshWorkspaceFiles]);

  // Initial Hydration from Bootstrap + SQLite
  const hydrateFromConfiguredRoot = useCallback(async () => {
    const [prefs, wsList, libCounts] = await Promise.all([
      loadPreferences(),
      listWorkspaces(),
      listLibraryCounts().catch(() => ({
        documents: 0,
        pictures: 0,
        audio: 0,
        videos: 0,
      })),
    ]);

    applyLoadedPreferences(prefs);
    setWorkspaces(wsList);
    setLibraryCounts(libCounts);

    if (wsList.length === 0) {
      setActiveWorkspaceId("");
      setScreen("onboarding");
    } else {
      const preferredId =
        prefs.activeWorkspaceId &&
        wsList.some((w) => w.id === prefs.activeWorkspaceId)
          ? prefs.activeWorkspaceId
          : wsList[0].id;
      setActiveWorkspaceId(preferredId);
      setScreen(prefs.onboardingCompleted === "false" ? "onboarding" : "workspace");
    }
  }, [applyLoadedPreferences, setScreen]);

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      if (!isTauriRuntime()) {
        setRootStatus({
          configured: true,
          rootDir: "D:\\Aterves",
          configuredHint: "D:\\Aterves",
          missingOnDisk: false,
          hasLegacyAppdata: false,
          roots: ["D:\\Aterves"],
        });
        setWorkspaces(MOCK_WORKSPACES);
        setActiveWorkspaceId(MOCK_WORKSPACES[0].id);
        setFolderTree(MOCK_FOLDERS);
        setItems(MOCK_ITEMS);
        setSelectedId("F-0002");
        setHydrated(true);
        return;
      }

      try {
        const status = await getAtervesRootStatus();
        if (cancelled) return;
        setRootStatus(status);

        if (!status.configured) {
          setScreen("onboarding");
        } else {
          await hydrateFromConfiguredRoot();
        }
      } catch (err) {
        console.error("SQLite hydration failed:", err);
        notifyError("Workspace hydration failed", err, {
          category: "system",
          source: "SQLite",
        });
      } finally {
        if (!cancelled) setHydrated(true);
      }
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [hydrateFromConfiguredRoot, setScreen, setSelectedId]);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

  const scheduleAutoSort = useCallback(
    (wsId: string, delayMs = 750) => {
      if (!isTauriRuntime() || !wsId) return;
      if (autoSortTimerRef.current) {
        window.clearTimeout(autoSortTimerRef.current);
      }
      autoSortTimerRef.current = window.setTimeout(() => {
        autoSortTimerRef.current = null;
        if (autoSortBusyRef.current) return;
        autoSortBusyRef.current = true;
        void sortWorkspaceToLibrary(wsId, true)
          .then((res) => {
            if (res.movedCount > 0) {
              setLibraryRevision((v) => v + 1);
              void refreshDirectoryAndTree(wsId, activeTargetRef.current.relDir);
              void refreshLibraryCounts();
              notifySuccess(
                `Auto-sorted ${res.movedCount} file${res.movedCount > 1 ? "s" : ""} to Library`,
                {
                  category: "files",
                  source: "Auto-Sort",
                  workspaceId: wsId,
                }
              );
            }
            if (res.skippedUnsettled > 0) {
              scheduleAutoSort(wsId, 1500);
            }
          })
          .catch((err) => {
            console.error("Auto-sort failed:", err);
            notifyError("Workspace auto-sort failed", err, {
              category: "files",
              source: "Auto-Sort",
              workspaceId: wsId,
            });
          })
          .finally(() => {
            autoSortBusyRef.current = false;
          });
      }, delayMs);
    },
    [refreshDirectoryAndTree, refreshLibraryCounts]
  );

  // Start recursive OS watcher only when active workspace changes (NOT on every subfolder navigation)
  useEffect(() => {
    if (!hydrated || !rootStatus.configured || !activeWorkspaceId || !isTauriRuntime()) return;
    void watchWorkspace(activeWorkspaceId).catch(console.error);
  }, [hydrated, rootStatus.configured, activeWorkspaceId]);

  useEffect(() => {
    if (!hydrated || !rootStatus.configured || !isTauriRuntime()) return;
    void watchLibrary().catch(console.error);
  }, [hydrated, rootStatus.configured, rootStatus.rootDir]);

  // Reconcile externally moved/renamed/missing SQLite file records (single-flight, never blocks UI)
  const runWorkspaceReconcile = useCallback(
    async (
      wsId: string,
      opts?: { notifyIfExistingMissing?: boolean }
    ) => {
      if (!isTauriRuntime() || !wsId) return;
      if (reconcileBusyRef.current) {
        reconcilePendingWsRef.current = wsId;
        return;
      }

      reconcileBusyRef.current = true;
      let nextWs: string | null = wsId;
      let notifyExisting = Boolean(opts?.notifyIfExistingMissing);

      try {
        while (nextWs) {
          const currentWs = nextWs;
          reconcilePendingWsRef.current = null;
          try {
            const res = await reconcileWorkspaceFiles(currentWs);
            if (activeTargetRef.current.wsId !== currentWs) {
              continue;
            }
            setUnlinkedRecords(res.unlinked);

            if (res.relinked.length > 0) {
              const { relDir } = activeTargetRef.current;
              void refreshDirectoryAndTree(currentWs, relDir);
              const detailLines = res.relinked
                .slice(0, 12)
                .map((r) => `${r.oldRelPath} -> ${r.newRelPath} (${r.matchedBy})`)
                .join("\n");
              notifyInfo(
                `Reconnected ${res.relinked.length} externally moved file${
                  res.relinked.length > 1 ? "s" : ""
                }`,
                {
                  category: "files",
                  source: "File Identity",
                  workspaceId: currentWs,
                  message: "Preserved original SQLite IDs, tags, and notes.",
                  detail: detailLines,
                  dedupeKey: `files-relinked:${currentWs}`,
                }
              );
            }

            if (res.conflicts.length > 0) {
              const detailLines = res.conflicts
                .slice(0, 12)
                .map((c) => `${c.oldRelPath} -> ${c.targetRelPath}: ${c.reason}`)
                .join("\n");
              notifyWarning(
                `${res.conflicts.length} file relink conflict${
                  res.conflicts.length > 1 ? "s" : ""
                } need review`,
                {
                  category: "files",
                  source: "File Identity",
                  workspaceId: currentWs,
                  message:
                    "Destination paths already had saved metadata so Aterves skipped overwriting.",
                  detail: detailLines,
                  dedupeKey: `unlinked-files:${currentWs}`,
                  actions: [
                    {
                      label: "Review & Relink",
                      accent: true,
                      run: () => {
                        window.dispatchEvent(new CustomEvent("aterves:open-unlinked-modal"));
                      },
                    },
                  ],
                }
              );
            } else if (res.unlinked.length > 0) {
              const hasNewlyMissing = res.unlinked.some((u) => u.newlyMissing);
              if (hasNewlyMissing || notifyExisting) {
                const ambiguousCount = res.unlinked.filter(
                  (u) => u.reason === "ambiguous_duplicate"
                ).length;
                const detailLines = res.unlinked
                  .slice(0, 12)
                  .map((u) => {
                    const tagHint = u.tags.length > 0 ? ` [${u.tags.join(", ")}]` : "";
                    return `${u.relPath}${tagHint} (${u.reason})`;
                  })
                  .join("\n");
                notifyWarning(
                  `${res.unlinked.length} unlinked file record${
                    res.unlinked.length > 1 ? "s" : ""
                  } in workspace`,
                  {
                    category: "files",
                    source: "File Identity",
                    workspaceId: currentWs,
                    message:
                      ambiguousCount > 0
                        ? "Some files had identical duplicates or moved outside this workspace. Tags & notes are kept safe until you review."
                        : "Files with saved tags or notes were moved or deleted outside Aterves. Metadata is preserved until you relink or discard.",
                    detail: detailLines,
                    dedupeKey: `unlinked-files:${currentWs}`,
                    actions: [
                      {
                        label: "Review & Relink",
                        accent: true,
                        run: () => {
                          window.dispatchEvent(new CustomEvent("aterves:open-unlinked-modal"));
                        },
                      },
                    ],
                  }
                );
              }
            }
          } catch (err) {
            console.error("Workspace file reconciliation failed:", err);
          }

          notifyExisting = false;
          nextWs = reconcilePendingWsRef.current;
        }
      } finally {
        reconcileBusyRef.current = false;
      }
    },
    [refreshDirectoryAndTree]
  );

  const scheduleWorkspaceReconcile = useCallback(
    (wsId: string, delayMs = 350, notifyIfExistingMissing = false) => {
      if (!isTauriRuntime() || !wsId) return;
      if (reconcileTimerRef.current) {
        window.clearTimeout(reconcileTimerRef.current);
      }
      reconcileTimerRef.current = window.setTimeout(() => {
        reconcileTimerRef.current = null;
        void runWorkspaceReconcile(wsId, { notifyIfExistingMissing });
      }, delayMs);
    },
    [runWorkspaceReconcile]
  );

  const reconcileActiveWorkspace = useCallback(async () => {
    if (!activeWorkspaceId) return;
    await runWorkspaceReconcile(activeWorkspaceId, { notifyIfExistingMissing: false });
  }, [activeWorkspaceId, runWorkspaceReconcile]);

  const relinkRecord = useCallback(
    async (
      fileId: string,
      targetWorkspaceId: string,
      targetRelPath: string,
      mergeIfExists = false
    ) => {
      const res = await relinkFileRecord(
        fileId,
        targetWorkspaceId,
        targetRelPath,
        mergeIfExists
      );
      notifySuccess(`Relinked ${res.oldRelPath} -> ${res.newRelPath}`, {
        category: "files",
        source: "File Identity",
        workspaceId: targetWorkspaceId,
      });
      if (activeWorkspaceId) {
        const { relDir } = activeTargetRef.current;
        await Promise.all([
          refreshDirectoryAndTree(activeWorkspaceId, relDir),
          runWorkspaceReconcile(activeWorkspaceId, { notifyIfExistingMissing: false }),
        ]);
      }
    },
    [activeWorkspaceId, refreshDirectoryAndTree, runWorkspaceReconcile]
  );

  const discardUnlinkedRecords = useCallback(
    async (fileIds: string[]) => {
      if (fileIds.length === 0) return;
      const count = await discardUnlinkedFileRecords(fileIds);
      if (count > 0) {
        notifyInfo(
          `Discarded ${count} unlinked record${count > 1 ? "s" : ""}`,
          {
            category: "files",
            source: "File Identity",
            workspaceId: activeWorkspaceId,
          }
        );
      }
      if (activeWorkspaceId) {
        await runWorkspaceReconcile(activeWorkspaceId, { notifyIfExistingMissing: false });
      }
    },
    [activeWorkspaceId, runWorkspaceReconcile]
  );

  // Full workspace hydration when active workspace changes; lightweight directory refresh on subfolder navigation
  const lastLoadedWsRef = useRef<string>("");
  useEffect(() => {
    if (!hydrated || !rootStatus.configured || !activeWorkspaceId || !isTauriRuntime()) return;
    if (lastLoadedWsRef.current !== activeWorkspaceId) {
      lastLoadedWsRef.current = activeWorkspaceId;
      setUnlinkedRecords([]);
      void refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
      scheduleWorkspaceReconcile(activeWorkspaceId, 500, false);
    } else {
      void refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
    }
    if (activeWorkspace?.autoSortEnabled) {
      scheduleAutoSort(activeWorkspaceId, 900);
    }
  }, [
    hydrated,
    rootStatus.configured,
    activeWorkspaceId,
    activeRelDir,
    activeWorkspace?.autoSortEnabled,
    refreshWorkspaceFiles,
    refreshDirectoryAndTree,
    scheduleAutoSort,
    scheduleWorkspaceReconcile,
  ]);

  // Schedule settled automatic OS Intake sweep (Downloads/Screenshots/Pictures/etc. -> Library)
  const scheduleOsIntakeAutoSweep = useCallback(
    (delayMs = 850) => {
      if (!isTauriRuntime()) return;
      if (osIntakeTimerRef.current) {
        window.clearTimeout(osIntakeTimerRef.current);
      }
      osIntakeTimerRef.current = window.setTimeout(() => {
        osIntakeTimerRef.current = null;
        if (osIntakeBusyRef.current) return;
        osIntakeBusyRef.current = true;
        void runOsIntakeSweep(null, true)
          .then((res) => {
            if (res.movedCount > 0) {
              setLibraryRevision((v) => v + 1);
              void refreshLibraryCounts();
              void listDownloads()
                .then((snap) => {
                  setDownloadsDir(snap.downloadsDir);
                  setDownloadItems(snap.items);
                })
                .catch(() => {});
              notifySuccess(
                `OS Intake swept ${res.movedCount} file${res.movedCount > 1 ? "s" : ""} to Library`,
                {
                  category: "downloads",
                  source: "OS Intake",
                }
              );
            }
            void refreshOsIntake();
            if (res.skippedUnsettled > 0) {
              scheduleOsIntakeAutoSweep(1600);
            }
          })
          .catch((err) => {
            console.error("OS Intake auto-sweep failed:", err);
            notifyError("OS Intake sweep failed", err, {
              category: "downloads",
              source: "OS Intake",
            });
          })
          .finally(() => {
            osIntakeBusyRef.current = false;
          });
      }, delayMs);
    },
    [refreshLibraryCounts, refreshOsIntake]
  );

  // Sync OS Intake non-recursive watcher on boot / root switch + run initial settled sweep
  useEffect(() => {
    if (!hydrated || !rootStatus.configured || !isTauriRuntime()) return;
    let active = true;
    void syncOsIntakeWatcher()
      .then((snap) => {
        if (!active) return;
        setOsIntake(snap);
        if (snap.autoActiveCount > 0) {
          scheduleOsIntakeAutoSweep(1100);
        }
      })
      .catch(console.error);
    return () => {
      active = false;
    };
  }, [hydrated, rootStatus.configured, rootStatus.rootDir, scheduleOsIntakeAutoSweep]);

  // Listen to Rust OS Intake non-recursive watcher events (disposal-safe)
  useEffect(() => {
    if (!hydrated || !rootStatus.configured || !isTauriRuntime()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen("aterves://os-intake-changed", () => {
      scheduleOsIntakeAutoSweep(850);
    }).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlisten = fn;
      }
    });
    return () => {
      disposed = true;
      unlisten?.();
      if (osIntakeTimerRef.current) {
        window.clearTimeout(osIntakeTimerRef.current);
        osIntakeTimerRef.current = null;
      }
    };
  }, [hydrated, rootStatus.configured, scheduleOsIntakeAutoSweep]);

  const updateOsIntakeMode = useCallback(
    async (sourceId: string, mode: OsIntakeMode): Promise<OsIntakeSnapshot> => {
      const snap = await setOsIntakeMode(sourceId, mode);
      setOsIntake(snap);
      if (mode === "auto") {
        scheduleOsIntakeAutoSweep(700);
      }
      return snap;
    },
    [scheduleOsIntakeAutoSweep]
  );

  const sweepOsIntakeNow = useCallback(
    async (sourceId?: string | null): Promise<OsIntakeSweepResult> => {
      const res = await runOsIntakeSweep(sourceId ?? null, false);
      if (res.movedCount > 0) {
        setLibraryRevision((v) => v + 1);
        void refreshLibraryCounts();
        void listDownloads()
          .then((snap) => {
            setDownloadsDir(snap.downloadsDir);
            setDownloadItems(snap.items);
          })
          .catch(() => {});
      }
      await refreshOsIntake();
      return res;
    },
    [refreshLibraryCounts, refreshOsIntake]
  );

  // Listen to live Rust filesystem watcher events (targeted single-flight refresh + reconciliation)
  useEffect(() => {
    if (!isTauriRuntime() || !activeWorkspaceId) return;
    let disposed = false;
    let unlistenChanged: (() => void) | undefined;
    let unlistenReconciled: (() => void) | undefined;

    void listen("aterves://workspace-changed", () => {
      // Skip mid-batch watcher refreshes while an in-app multi-item transfer is actively running;
      // the batch handler triggers a clean refresh when it completes.
      if (batchMutationDepthRef.current > 0) {
        return;
      }
      const { wsId, relDir } = activeTargetRef.current;
      if (wsId) {
        void refreshDirectoryAndTree(wsId, relDir);
        scheduleWorkspaceReconcile(wsId, 550, false);
      }
      if (activeWorkspace?.autoSortEnabled) {
        scheduleAutoSort(activeWorkspaceId, 900);
      }
    }).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlistenChanged = fn;
      }
    });

    void listen<WatcherRenameSummaryEvent>("aterves://files-reconciled", (event) => {
      const summary = event.payload;
      if (!summary || summary.workspaceId !== activeTargetRef.current.wsId) return;
      if (summary.relinked.length > 0) {
        const detailLines = summary.relinked
          .slice(0, 12)
          .map((r) => `${r.oldRelPath} -> ${r.newRelPath} (live watcher)`)
          .join("\n");
        notifyInfo(
          `Tracked ${summary.relinked.length} external rename${
            summary.relinked.length > 1 ? "s" : ""
          }`,
          {
            category: "files",
            source: "File Identity",
            workspaceId: summary.workspaceId,
            message: "Updated SQLite paths while preserving original IDs, tags, and notes.",
            detail: detailLines,
            dedupeKey: `files-relinked:${summary.workspaceId}`,
          }
        );
      }
      if (summary.conflicts.length > 0) {
        const detailLines = summary.conflicts
          .slice(0, 12)
          .map((c) => `${c.oldRelPath} -> ${c.targetRelPath}: ${c.reason}`)
          .join("\n");
        notifyWarning(
          `${summary.conflicts.length} external move conflict${
            summary.conflicts.length > 1 ? "s" : ""
          } skipped`,
          {
            category: "files",
            source: "File Identity",
            workspaceId: summary.workspaceId,
            message:
              "Destination already had saved metadata so Aterves refused to overwrite.",
            detail: detailLines,
            dedupeKey: `unlinked-files:${summary.workspaceId}`,
            actions: [
              {
                label: "Review & Relink",
                accent: true,
                run: () => {
                  window.dispatchEvent(new CustomEvent("aterves:open-unlinked-modal"));
                },
              },
            ],
          }
        );
      }
    }).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlistenReconciled = fn;
      }
    });

    return () => {
      disposed = true;
      unlistenChanged?.();
      unlistenReconciled?.();
      if (reconcileTimerRef.current) {
        window.clearTimeout(reconcileTimerRef.current);
        reconcileTimerRef.current = null;
      }
    };
  }, [
    activeWorkspaceId,
    activeWorkspace?.autoSortEnabled,
    refreshDirectoryAndTree,
    scheduleAutoSort,
    scheduleWorkspaceReconcile,
  ]);

  useEffect(() => {
    if (!isTauriRuntime() || !rootStatus.configured) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen("aterves://library-changed", () => {
      setLibraryRevision((v) => v + 1);
      void refreshLibraryCounts();
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [rootStatus.configured, refreshLibraryCounts]);

  // Auto-probe media telemetry via ffprobe when selecting a media file with empty codec
  useEffect(() => {
    if (!isTauriRuntime() || !selectedId) return;
    const item = items.find((i) => i.id === selectedId);
    if (!item) return;
    if (
      item.category !== "video" &&
      item.category !== "audio" &&
      item.category !== "image"
    ) {
      return;
    }
    if (item.media?.codec || probedIdsRef.current.has(item.id)) return;
    probedIdsRef.current.add(item.id);

    void probeMedia(item.id, item.path)
      .then((res) => {
        if (!res) return;
        setItems((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, media: res.media } : it))
        );
      })
      .catch(console.error);
  }, [selectedId, items]);

  const selectedItem = items.find((i) => i.id === selectedId) ?? null;
  const editingItem = items.find((i) => i.id === editingItemId) ?? null;
  const activeMoodboard = activeMoodboardId
    ? moodboards.find((b) => b.id === activeMoodboardId) ?? null
    : null;

  const currentFullPath = activeWorkspace
    ? activeRelDir
      ? `${activeWorkspace.path}\\${activeRelDir.replace(/\//g, "\\")}`
      : activeWorkspace.path
    : "";

  const selectWorkspace = useCallback((wsId: string) => {
    setActiveWorkspaceId(wsId);
    setActiveRelDir("");
    setSelectedId(null);
    setEditingItemId(null);
    setActiveAiChatId(null);
    void savePreference("activeWorkspaceId", wsId);
  }, []);

  const navigateToDir = useCallback((rel: string) => {
    setAshtrayOpen(false);
    setYoutubeOpen(false);
    setMoodboardOpen(false);
    setNotesOpen(false);
    setAiOpen(false);
    setDownloadsOpen(false);
    setActiveRelDir(rel);
    setSelectedId(null);
    setEditingItemId(null);
  }, []);

  const navigateUp = useCallback(() => {
    if (!activeRelDir) return;
    const parts = activeRelDir.split("/").filter(Boolean);
    parts.pop();
    setActiveRelDir(parts.join("/"));
    setSelectedId(null);
    setEditingItemId(null);
  }, [activeRelDir]);

  const configureRoot = useCallback(
    async (rootPath: string, migrateLegacy = true): Promise<AtervesRootStatus> => {
      const status = await configureAtervesRoot(rootPath, migrateLegacy);
      setRootStatus(status);
      setActiveRelDir("");
      setSelectedId(null);
      setEditingItemId(null);
      if (isTauriRuntime()) {
        await hydrateFromConfiguredRoot();
      }
      setLibraryRevision((v) => v + 1);
      return status;
    },
    [hydrateFromConfiguredRoot, setSelectedId]
  );

  const addRoot = useCallback(async (rootPath: string) => {
    const roots = await registerAtervesRoot(rootPath);
    setRootStatus((current) => ({ ...current, roots }));
  }, []);

  const switchRoot = useCallback(async (rootPath: string) => {
    const status = await activateAtervesRoot(rootPath);
    setRootStatus(status);
    setActiveRelDir("");
    setSelectedId(null);
    setEditingItemId(null);
    await hydrateFromConfiguredRoot();
    setLibraryRevision((v) => v + 1);
  }, [hydrateFromConfiguredRoot, setSelectedId]);

  const createNewWorkspace = useCallback(
    async (name: string, enterAfterCreate = true): Promise<WorkspaceEntry | null> => {
      const clean = name.trim();
      if (!clean) return null;
      if (!isTauriRuntime()) {
        const mockWs: WorkspaceEntry = {
          id: `ws-${Date.now()}`,
          name: clean,
          jpLabel: "作業空間",
          path: `D:\\Aterves\\Workspaces\\${clean}`,
          memo: "",
          itemCount: 0,
          autoSortEnabled: false,
          organizationMode: "folder",
        };
        setWorkspaces((prev) => [...prev, mockWs]);
        setActiveWorkspaceId(mockWs.id);
        if (enterAfterCreate) setScreen("workspace");
        return mockWs;
      }
      const ws = await createWorkspace(clean);
      const updated = await listWorkspaces();
      setWorkspaces(updated);
      setActiveWorkspaceId(ws.id);
      setActiveRelDir("");
      setSelectedId(null);
      setAshtrayOpen(false);
      if (enterAfterCreate) setScreen("workspace");
      void savePreference("activeWorkspaceId", ws.id);
      return ws;
    },
    [setScreen, setSelectedId]
  );

  const registerExistingWorkspace = useCallback(
    async (ws: WorkspaceEntry, enterAfterRegister = true): Promise<void> => {
      if (isTauriRuntime()) {
        const updated = await listWorkspaces();
        setWorkspaces(updated);
      } else {
        setWorkspaces((prev) =>
          prev.some((item) => item.id === ws.id) ? prev : [...prev, ws]
        );
      }
      setActiveWorkspaceId(ws.id);
      setActiveRelDir("");
      setSelectedId(null);
      setAshtrayOpen(false);
      if (enterAfterRegister) setScreen("workspace");
      void savePreference("activeWorkspaceId", ws.id);
    },
    [setScreen, setSelectedId]
  );

  const persistFileMeta = useCallback((item: WorkspaceItem, immediate = false) => {
    if (!isTauriRuntime()) return;
    const run = () => {
      void saveFileMetadata(item.id, item.tags, item.note, item.media ?? null)
        .then((persistedId) => {
          // If a lazily-indexed item was materialized into SQLite, seamlessly swap its ID in state
          if (persistedId && persistedId !== item.id) {
            setItems((prev) =>
              prev.map((it) => (it.id === item.id ? { ...it, id: persistedId } : it))
            );
            setSelectedIdsState((prev) =>
              prev.includes(item.id)
                ? prev.map((id) => (id === item.id ? persistedId : id))
                : prev
            );
            setSelectionAnchorId((prev) => (prev === item.id ? persistedId : prev));
          }
        })
        .catch((err) => {
          console.error(err);
          notifyError("Failed to save file metadata", err, {
            category: "files",
            source: "Metadata",
            message: item.name,
          });
        });
    };
    if (metaSaveTimer.current) {
      window.clearTimeout(metaSaveTimer.current);
      metaSaveTimer.current = null;
    }
    if (immediate) {
      run();
    } else {
      metaSaveTimer.current = window.setTimeout(run, 300);
    }
  }, []);

  const updateMedia = useCallback(
    (id: string, patch: Partial<MediaSpecs>) => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id || !it.media) return it;
          const next: WorkspaceItem = { ...it, media: { ...it.media, ...patch } };
          persistFileMeta(next, false);
          return next;
        })
      );
    },
    [persistFileMeta]
  );

  const updateNote = useCallback(
    (id: string, note: string) => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id) return it;
          const next: WorkspaceItem = { ...it, note };
          persistFileMeta(next, false);
          return next;
        })
      );
    },
    [persistFileMeta]
  );

  const addTag = useCallback(
    (id: string, tag: string) => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id || it.tags.includes(tag)) return it;
          const next: WorkspaceItem = { ...it, tags: [...it.tags, tag] };
          persistFileMeta(next, true);
          return next;
        })
      );
    },
    [persistFileMeta]
  );

  const removeTag = useCallback(
    (id: string, tag: string) => {
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id) return it;
          const next: WorkspaceItem = {
            ...it,
            tags: it.tags.filter((tg) => tg !== tag),
          };
          persistFileMeta(next, true);
          return next;
        })
      );
    },
    [persistFileMeta]
  );

  const updateMemo = useCallback(
    (memo: string) => {
      if (!activeWorkspace) return;
      const wsId = activeWorkspace.id;
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === wsId ? { ...w, memo } : w))
      );
      if (memoSaveTimer.current) window.clearTimeout(memoSaveTimer.current);
      memoSaveTimer.current = window.setTimeout(() => {
        void updateWorkspaceMemo(wsId, memo).catch(console.error);
      }, 350);
    },
    [activeWorkspace]
  );

  const flickManyToAsh = useCallback(
    async (targets: WorkspaceItem[]) => {
      if (!activeWorkspaceId || targets.length === 0) return;
      const targetIds = new Set(targets.map((t) => t.id));
      if (editingItemId && targetIds.has(editingItemId)) setEditingItemId(null);
      setSelectedIdsState((prev) => prev.filter((id) => !targetIds.has(id)));

      if (isTauriRuntime()) {
        let flickedCount = 0;
        await runWithBatchGuard(async () => {
          for (const item of targets) {
            try {
              await flickToAshtray(activeWorkspaceId, item.relPath);
              flickedCount += 1;
            } catch (err) {
              console.error("Failed to flick to ashtray:", err);
              notifyError(`Failed to flick "${item.name}" to Ashtray`, err, {
                category: "files",
                source: "PLG.05 Ashtray",
                workspaceId: activeWorkspaceId,
              });
            }
          }
        });
        if (flickedCount > 0) {
          notifySuccess(
            flickedCount === 1
              ? `Flicked "${targets[0].name}" to Ashtray`
              : `Flicked ${flickedCount} items to Ashtray`,
            {
              category: "files",
              source: "PLG.05 Ashtray",
              workspaceId: activeWorkspaceId,
              toast: false,
            }
          );
        }
        await refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
        return;
      }

      setItems((prev) => prev.filter((i) => !targetIds.has(i.id)));
      setAshtrayItems((prev) => [
        ...targets.map((item, idx) => ({
          id: `ASH-${Date.now()}-${idx}`,
          fileId: item.id,
          workspaceId: activeWorkspaceId,
          originalRelPath: item.relPath,
          name: item.name,
          ext: item.ext,
          category: item.category,
          sizeBytes: item.sizeBytes,
          sizeLabel: item.sizeLabel,
          tags: item.tags,
          note: item.note,
          deletedAt: "now",
        })),
        ...prev,
      ]);
    },
    [activeWorkspaceId, activeRelDir, editingItemId, refreshWorkspaceFiles]
  );

  const flickToAsh = useCallback(
    async (item: WorkspaceItem) => {
      await flickManyToAsh([item]);
    },
    [flickManyToAsh]
  );

  const moveOrCopyItems = useCallback(
    async (targets: WorkspaceItem[], targetRelDir: string, copyMode: boolean) => {
      if (!activeWorkspaceId || targets.length === 0) return;

      const movedIds = new Set<string>();
      let changed = false;

      if (isTauriRuntime()) {
        await runWithBatchGuard(async () => {
          for (const item of targets) {
            const parentRel = item.relPath.includes("/")
              ? item.relPath.slice(0, item.relPath.lastIndexOf("/"))
              : "";
            if (!copyMode && parentRel === targetRelDir) continue;
            if (
              item.category === "folder" &&
              (targetRelDir === item.relPath ||
                targetRelDir.startsWith(`${item.relPath}/`))
            ) {
              continue;
            }
            try {
              if (copyMode) {
                await copyItem(activeWorkspaceId, item.relPath, targetRelDir);
              } else {
                await moveItem(activeWorkspaceId, item.relPath, targetRelDir);
                movedIds.add(item.id);
              }
              changed = true;
            } catch (err) {
              console.error(copyMode ? "Copy failed:" : "Move failed:", err);
              notifyError(
                `${copyMode ? "Copy" : "Move"} failed: ${item.name}`,
                err,
                {
                  category: "files",
                  source: "PLG.01 Explorer",
                  workspaceId: activeWorkspaceId,
                }
              );
            }
          }
        });
        if (movedIds.size > 0) {
          setSelectedIdsState((prev) => prev.filter((id) => !movedIds.has(id)));
          if (editingItemId && movedIds.has(editingItemId)) setEditingItemId(null);
        }
        if (changed) {
          await refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
        }
      }
    },
    [activeWorkspaceId, activeRelDir, editingItemId, refreshDirectoryAndTree, runWithBatchGuard]
  );

  const moveOrCopyItem = useCallback(
    async (item: WorkspaceItem, targetRelDir: string, copyMode: boolean) => {
      await moveOrCopyItems([item], targetRelDir, copyMode);
    },
    [moveOrCopyItems]
  );

  const copyItemsToClipboard = useCallback(
    (
      targets: WorkspaceItem[],
      mode: "copy" | "cut",
      sourceMeta?: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
    ) => {
      if (targets.length === 0) return;
      const sourceKind = sourceMeta?.sourceKind ?? "workspace";
      if (sourceKind === "workspace" && !activeWorkspaceId) return;
      const copiedPathsText = targets.map((t) => t.path).join("\n");
      setFileClipboard({
        mode,
        sourceKind,
        workspaceId: sourceKind === "workspace" ? activeWorkspaceId : undefined,
        sourceBucket: sourceMeta?.sourceBucket,
        items: targets,
        copiedPathsText,
      });
      void navigator.clipboard?.writeText(copiedPathsText).catch(() => {});
    },
    [activeWorkspaceId]
  );

  const clearFileClipboard = useCallback(() => {
    setFileClipboard(null);
  }, []);

  const pasteFileClipboard = useCallback(async (): Promise<boolean> => {
    if (!fileClipboard || fileClipboard.items.length === 0) return false;
    if (!activeWorkspaceId) return false;

    const isCopy = fileClipboard.mode === "copy";

    if (
      fileClipboard.sourceKind === "workspace" &&
      fileClipboard.workspaceId === activeWorkspaceId
    ) {
      await moveOrCopyItems(fileClipboard.items, activeRelDir, isCopy);
      if (!isCopy) {
        setFileClipboard(null);
      }
      return true;
    }

    // Cross-pane paste (from Library, This PC, or another workspace) into active workspace
    if (!isTauriRuntime()) return false;
    let okCount = 0;
    await runWithBatchGuard(async () => {
      for (const item of fileClipboard.items) {
        try {
          const res = await transferPcToWorkspace(
            item.path,
            activeWorkspaceId,
            activeRelDir,
            isCopy,
            "rename"
          );
          if (res.status === "ok") okCount += 1;
        } catch (err) {
          console.error("Cross-pane paste failed:", err);
          notifyError(`Failed to paste "${item.name}"`, err, {
            category: "files",
            source: "Explorer",
            workspaceId: activeWorkspaceId,
          });
        }
      }
    });
    if (okCount > 0) {
      await refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
      if (fileClipboard.sourceKind === "library") {
        setLibraryRevision((v) => v + 1);
        void refreshLibraryCounts();
      }
      if (!isCopy) {
        setFileClipboard(null);
      }
      notifySuccess(
        `${isCopy ? "Copied" : "Moved"} ${okCount} item${okCount > 1 ? "s" : ""} into workspace`,
        {
          category: "files",
          source: "Explorer",
          workspaceId: activeWorkspaceId,
        }
      );
      return true;
    }
    return false;
  }, [
    fileClipboard,
    activeWorkspaceId,
    activeRelDir,
    moveOrCopyItems,
    refreshDirectoryAndTree,
    refreshLibraryCounts,
    runWithBatchGuard,
  ]);

  const retrieveAshtray = useCallback(
    async (ashtrayId: string) => {
      if (!activeWorkspace) return;
      if (isTauriRuntime()) {
        try {
          await retrieveFromAshtray(ashtrayId);
          await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
          notifySuccess("Retrieved item from Ashtray", {
            category: "files",
            source: "PLG.05 Ashtray",
            workspaceId: activeWorkspace.id,
          });
        } catch (err) {
          console.error("Retrieve failed:", err);
          notifyError("Failed to retrieve item from Ashtray", err, {
            category: "files",
            source: "PLG.05 Ashtray",
            workspaceId: activeWorkspace.id,
          });
        }
        return;
      }
      setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
    },
    [activeWorkspace, activeRelDir, refreshWorkspaceFiles]
  );

  const retrieveAshtrayToBoard = useCallback(
    async (ashtrayId: string) => {
      if (!activeWorkspace) return;
      if (isTauriRuntime()) {
        try {
          const boardId = await retrieveAshtrayToMoodboard(ashtrayId);
          await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
          setActiveMoodboardId(boardId);
        } catch (err) {
          console.error("Retrieve to moodboard failed:", err);
        }
        return;
      }
      setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
    },
    [activeWorkspace, activeRelDir, refreshWorkspaceFiles]
  );

  const retrieveAshtrayToWs = useCallback(
    async (ashtrayId: string) => {
      if (!activeWorkspace) return;
      if (isTauriRuntime()) {
        try {
          await retrieveAshtrayToWorkspace(ashtrayId, activeRelDir, activeWorkspace.id);
          await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
        } catch (err) {
          console.error("Retrieve to workspace failed:", err);
        }
        return;
      }
      setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
    },
    [activeWorkspace, activeRelDir, refreshWorkspaceFiles]
  );

  const createNewMoodboard = useCallback(
    async (name?: string) => {
      if (!activeWorkspaceId) return;
      const finalName =
        name?.trim() || `Board ${String(moodboards.length + 1).padStart(2, "0")}`;
      if (isTauriRuntime()) {
        try {
          const created = await createMoodboard(activeWorkspaceId, finalName);
          setMoodboards((prev) => [created, ...prev]);
          setActiveMoodboardId(created.id);
          setMoodboardOpen(true);
          setAshtrayOpen(false);
          setYoutubeOpen(false);
          setNotesOpen(false);
          setEditingItemId(null);
          setSelectedId(null);
        } catch (err) {
          console.error("Create moodboard failed:", err);
        }
        return;
      }
      const mock: MoodboardEntry = {
        id: `MB-${Date.now()}`,
        workspaceId: activeWorkspaceId,
        name: finalName,
        panX: 0,
        panY: 0,
        zoom: 1,
        itemCount: 0,
        createdAt: Math.floor(Date.now() / 1000),
        updatedAt: Math.floor(Date.now() / 1000),
      };
      setMoodboards((prev) => [mock, ...prev]);
      setActiveMoodboardId(mock.id);
      setMoodboardOpen(true);
      setAshtrayOpen(false);
      setYoutubeOpen(false);
      setNotesOpen(false);
    },
    [activeWorkspaceId, moodboards.length, setSelectedId]
  );

  const renameActiveMoodboard = useCallback(async (boardId: string, name: string) => {
    setMoodboards((prev) =>
      prev.map((b) => (b.id === boardId ? { ...b, name } : b))
    );
    if (isTauriRuntime()) {
      await renameMoodboard(boardId, name).catch(console.error);
    }
  }, []);

  const deleteActiveMoodboard = useCallback(
    async (boardId: string) => {
      setActiveMoodboardId((prev) => (prev === boardId ? null : prev));
      if (isTauriRuntime()) {
        try {
          await deleteMoodboard(boardId);
          if (activeWorkspace) {
            await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
          }
        } catch (err) {
          console.error("Delete moodboard failed:", err);
        }
        return;
      }
      setMoodboards((prev) => prev.filter((b) => b.id !== boardId));
    },
    [activeWorkspace, activeRelDir, refreshWorkspaceFiles]
  );

  const burnAshtray = useCallback(
    async (ashtrayId: string) => {
      if (!activeWorkspace) return;
      if (isTauriRuntime()) {
        try {
          await burnAshtrayItem(ashtrayId);
          await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
        } catch (err) {
          console.error("Burn failed:", err);
          notifyError("Failed to permanently burn item", err, {
            category: "files",
            source: "PLG.05 Ashtray",
            workspaceId: activeWorkspace.id,
          });
        }
        return;
      }
      setAshtrayItems((prev) => prev.filter((a) => a.id !== ashtrayId));
    },
    [activeWorkspace, activeRelDir, refreshWorkspaceFiles]
  );

  const emptyAshtray = useCallback(async () => {
    if (!activeWorkspace) return;
    if (isTauriRuntime()) {
      try {
        await clearAshtray(activeWorkspace.id);
        await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
        notifySuccess("Ashtray emptied", {
          category: "files",
          source: "PLG.05 Ashtray",
          workspaceId: activeWorkspace.id,
        });
      } catch (err) {
        console.error("Clear ashtray failed:", err);
        notifyError("Failed to clear Ashtray", err, {
          category: "files",
          source: "PLG.05 Ashtray",
          workspaceId: activeWorkspace.id,
        });
      }
      return;
    }
    setAshtrayItems([]);
  }, [activeWorkspace, activeRelDir, refreshWorkspaceFiles]);

  const addYoutubeItem = useCallback(
    async (videoId: string, url: string, title: string) => {
      if (!activeWorkspaceId) return;
      if (isTauriRuntime()) {
        const added = await addEmbeddedYoutube(
          activeWorkspaceId,
          videoId,
          url,
          title
        );
        setYoutubeItems((prev) => [added, ...prev]);
        return added;
      }
      const fallback: EmbeddedYoutubeItem = {
        id: `YT-${Date.now()}`,
        workspaceId: activeWorkspaceId,
        videoId,
        url,
        title: title || `YouTube (${videoId})`,
        note: "",
        createdAt: Math.floor(Date.now() / 1000),
      };
      setYoutubeItems((prev) => [fallback, ...prev]);
      return fallback;
    },
    [activeWorkspaceId]
  );

  const updateYoutubeItem = useCallback(
    async (id: string, title: string, note: string) => {
      setYoutubeItems((prev) =>
        prev.map((it) => (it.id === id ? { ...it, title, note } : it))
      );
      if (isTauriRuntime()) {
        await updateEmbeddedYoutube(id, title, note).catch(console.error);
      }
    },
    []
  );

  const removeYoutubeItem = useCallback(async (id: string) => {
    if (isTauriRuntime()) {
      try {
        await removeEmbeddedYoutube(id);
        setYoutubeItems((prev) => prev.filter((it) => it.id !== id));
        if (activeWorkspace) await refreshWorkspaceFiles(activeWorkspace.id, activeRelDir);
      } catch (err) {
        notifyError("Failed to move YouTube bookmark to Ashtray", err, { category: "files", source: "YouTube", workspaceId: activeWorkspaceId });
      }
      return;
    }
    setYoutubeItems((prev) => prev.filter((it) => it.id !== id));
  }, [activeWorkspace, activeWorkspaceId, activeRelDir, refreshWorkspaceFiles]);

  const addQuickNote = useCallback(
    async (title: string, content: string, color?: string): Promise<NoteItem | null> => {
      if (!activeWorkspaceId) return null;
      const finalColor = color ?? "paper";
      if (isTauriRuntime()) {
        const created = await createNote(activeWorkspaceId, title, content, finalColor);
        setNotes((prev) => {
          const next = [created, ...prev.filter((n) => n.id !== created.id)];
          return next.sort(
            (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
          );
        });
        return created;
      }
      const now = Math.floor(Date.now() / 1000);
      const local: NoteItem = {
        id: `NT-${Date.now()}`,
        workspaceId: activeWorkspaceId,
        title: deriveNoteTitle(title, content),
        content,
        pinned: false,
        color: finalColor,
        createdAt: now,
        updatedAt: now,
      };
      setNotes((prev) => [local, ...prev]);
      return local;
    },
    [activeWorkspaceId]
  );

  const saveNoteItem = useCallback(
    async (
      id: string,
      title: string,
      content: string,
      pinned: boolean,
      color?: string
    ) => {
      const fallbackTitle = deriveNoteTitle(title, content);
      const now = Math.floor(Date.now() / 1000);
      setNotes((prev) =>
        prev
          .map((n) =>
            n.id === id
              ? {
                  ...n,
                  title: fallbackTitle,
                  content,
                  pinned,
                  color: color ?? n.color ?? "paper",
                  updatedAt: now,
                }
              : n
          )
          .sort(
            (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
          )
      );
      if (isTauriRuntime()) {
        const updated = await updateNoteApi(id, title, content, pinned, color).catch(
          (err) => {
            console.error(err);
            return null;
          }
        );
        if (updated) {
          setNotes((prev) =>
            prev
              .map((n) => (n.id === id ? updated : n))
              .sort(
                (a, b) =>
                  Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
              )
          );
        }
      }
    },
    []
  );

  const removeNoteItem = useCallback(async (id: string) => {
    if (isTauriRuntime()) {
      try {
        await deleteNote(id);
        setNotes((prev) => prev.filter((n) => n.id !== id));
      } catch (err) {
        notifyError("Failed to move note to Ashtray", err, { category: "files", source: "Notes", workspaceId: activeWorkspaceId });
      }
      return;
    }
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }, [activeWorkspaceId]);

  const exportNoteToWorkspace = useCallback(
    async (note: NoteItem): Promise<WorkspaceItem | null> => {
      if (!activeWorkspaceId) return null;
      const safeBase =
        note.title
          .replace(/[<>:"/\\|?*]/g, "_")
          .replace(/\s+/g, "_")
          .slice(0, 64) || "note";
      const filename = safeBase.toLowerCase().endsWith(".md")
        ? safeBase
        : `${safeBase}.md`;
      const body = note.content.trim().startsWith("#")
        ? note.content
        : `# ${note.title}\n\n${note.content}`;
      if (isTauriRuntime()) {
        const created = await createFileWithContent(
          activeWorkspaceId,
          activeRelDir,
          filename,
          body
        );
        await refreshCurrent();
        return created;
      }
      return null;
    },
    [activeWorkspaceId, activeRelDir, refreshCurrent]
  );

  const refreshAiChats = useCallback(async () => {
    if (!isTauriRuntime() || !activeWorkspaceId) return;
    const rows = await listAiChats(activeWorkspaceId).catch(() => []);
    setAiChats(rows);
  }, [activeWorkspaceId]);

  const createNewAiChat = useCallback(
    async (
      title = "New Chat",
      model = "",
      systemPrompt = "",
      params: AiGenParams = DEFAULT_AI_GEN_PARAMS
    ): Promise<AiChatDto | null> => {
      if (!activeWorkspaceId) return null;
      const paramsJson = JSON.stringify(params);
      if (isTauriRuntime()) {
        const created = await createAiChat(
          activeWorkspaceId,
          title,
          model,
          systemPrompt,
          paramsJson
        ).catch((err) => {
          console.error("Failed to create AI chat:", err);
          return null;
        });
        if (created) {
          setAiChats((prev) =>
            [created, ...prev].sort(
              (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
            )
          );
          setActiveAiChatId(created.id);
        }
        return created;
      }
      const now = Math.floor(Date.now() / 1000);
      const local: AiChatDto = {
        id: `AI-${Date.now().toString().slice(-4)}`,
        workspaceId: activeWorkspaceId,
        title,
        model,
        systemPrompt,
        paramsJson,
        pinned: false,
        messageCount: 0,
        lastPreview: "",
        createdAt: now,
        updatedAt: now,
      };
      setAiChats((prev) => [local, ...prev]);
      setActiveAiChatId(local.id);
      return local;
    },
    [activeWorkspaceId]
  );

  const saveAiChat = useCallback(
    async (
      id: string,
      title: string,
      model: string,
      systemPrompt: string,
      params: AiGenParams,
      pinned: boolean
    ) => {
      const paramsJson = JSON.stringify(params);
      const now = Math.floor(Date.now() / 1000);
      setAiChats((prev) =>
        prev
          .map((c) =>
            c.id === id
              ? { ...c, title, model, systemPrompt, paramsJson, pinned, updatedAt: now }
              : c
          )
          .sort(
            (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
          )
      );
      if (isTauriRuntime()) {
        const updated = await updateAiChat(
          id,
          title,
          model,
          systemPrompt,
          paramsJson,
          pinned
        ).catch((err) => {
          console.error(err);
          return null;
        });
        if (updated) {
          setAiChats((prev) =>
            prev
              .map((c) => (c.id === id ? updated : c))
              .sort(
                (a, b) =>
                  Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
              )
          );
        }
      }
    },
    []
  );

  const removeAiChat = useCallback(async (id: string) => {
    setAiChats((prev) => prev.filter((c) => c.id !== id));
    setActiveAiChatId((prev) => (prev === id ? null : prev));
    if (isTauriRuntime()) {
      await deleteAiChat(id).catch(console.error);
    }
  }, []);

  const exportAiChatToWorkspace = useCallback(
    async (title: string, markdown: string) => {
      if (!activeWorkspaceId) return;
      const safeBase =
        title
          .replace(/[<>:"/\\|?*]/g, "_")
          .replace(/\s+/g, "_")
          .slice(0, 64) || "ai-chat";
      const filename = safeBase.toLowerCase().endsWith(".md")
        ? safeBase
        : `${safeBase}.md`;
      if (isTauriRuntime()) {
        await createFileWithContent(activeWorkspaceId, activeRelDir, filename, markdown);
        await refreshCurrent();
      }
    },
    [activeWorkspaceId, activeRelDir, refreshCurrent]
  );

  const refreshDownloads = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const snap = await listDownloads();
      setDownloadsDir(snap.downloadsDir);
      setDownloadItems(snap.items);
    } catch (err) {
      console.error("Failed to refresh downloads:", err);
    }
  }, []);

  const transferDownload = useCallback(
    async (
      item: DownloadItem,
      copyMode: boolean,
      conflictStrategy: DownloadConflictStrategy = "ask"
    ): Promise<TransferDownloadResult | null> => {
      if (!activeWorkspaceId || !isTauriRuntime()) return null;
      const targetRelDir = "";
      const result = await transferDownloadToWorkspace(
        item.path,
        activeWorkspaceId,
        targetRelDir,
        copyMode,
        conflictStrategy
      );
      if (result.status === "ok") {
        const destinationRelDir = result.relPath?.split("/").slice(0, -1).join("/") ?? targetRelDir;
        setActiveRelDir(destinationRelDir);
        await refreshWorkspaceFiles(activeWorkspaceId, destinationRelDir);
      }
      return result;
    },
    [activeWorkspaceId, refreshWorkspaceFiles]
  );

  const flickDownloadToAsh = useCallback(
    async (item: DownloadItem) => {
      if (!isTauriRuntime()) return;
      await flickDownloadToAshtray(item.path, activeWorkspaceId || undefined);
      if (activeWorkspaceId) {
        await refreshWorkspaceFiles(activeWorkspaceId, activeRelDir);
      } else {
        await refreshDownloads();
      }
    },
    [activeWorkspaceId, activeRelDir, refreshDownloads, refreshWorkspaceFiles]
  );

  const toggleWorkspaceAutoTag = useCallback(
    async (wsId: string, enabled: boolean) => {
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === wsId ? { ...w, autoTagEnabled: enabled } : w))
      );
      if (isTauriRuntime()) {
        await setWorkspaceAutoTag(wsId, enabled).catch(console.error);
      }
    },
    []
  );

  const toggleWorkspaceAutoSort = useCallback(
    async (wsId: string, enabled: boolean) => {
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === wsId ? { ...w, autoSortEnabled: enabled } : w))
      );
      if (isTauriRuntime()) {
        await setWorkspaceAutoSort(wsId, enabled).catch(console.error);
        if (enabled) {
          scheduleAutoSort(wsId, 300);
        }
      }
    },
    [scheduleAutoSort]
  );

  const sortWorkspaceNow = useCallback(
    async (wsId: string): Promise<SortWorkspaceResult> => {
      const res = await sortWorkspaceToLibrary(wsId, false);
      if (res.movedCount > 0) {
        setLibraryRevision((v) => v + 1);
        if (wsId === activeWorkspaceId) {
          await refreshWorkspaceFiles(wsId, activeRelDir);
        } else {
          await refreshLibraryCounts();
        }
      }
      return res;
    },
    [activeWorkspaceId, activeRelDir, refreshWorkspaceFiles, refreshLibraryCounts]
  );

  const sendItemsToLibrary = useCallback(
    async (
      targets: WorkspaceItem[],
      bucket?: LibraryBucket | null,
      copyMode = false
    ) => {
      if (!activeWorkspaceId || targets.length === 0 || !isTauriRuntime()) return;
      const movedIds = new Set<string>();
      let changed = false;
      await runWithBatchGuard(async () => {
        for (const item of targets) {
          try {
            await moveWorkspaceItemToLibrary(
              activeWorkspaceId,
              item.relPath,
              bucket ?? null,
              copyMode
            );
            if (!copyMode) movedIds.add(item.id);
            changed = true;
          } catch (err) {
            console.error("Failed to move/copy item to Library:", err);
            notifyError(
              `Failed to ${copyMode ? "copy" : "move"} "${item.name}" to Library`,
              err,
              {
                category: "files",
                source: "PLG.30 Library",
                workspaceId: activeWorkspaceId,
              }
            );
          }
        }
      });
      if (movedIds.size > 0) {
        setSelectedIdsState((prev) => prev.filter((id) => !movedIds.has(id)));
        if (editingItemId && movedIds.has(editingItemId)) setEditingItemId(null);
      }
      if (changed) {
        setLibraryRevision((v) => v + 1);
        await refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
        void refreshLibraryCounts();
      }
    },
    [
      activeWorkspaceId,
      activeRelDir,
      editingItemId,
      refreshDirectoryAndTree,
      refreshLibraryCounts,
      runWithBatchGuard,
    ]
  );

  const changeWorkspaceOrganizationMode = useCallback(
    async (wsId: string, mode: WorkspaceOrganizationMode) => {
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === wsId ? { ...w, organizationMode: mode } : w))
      );
      if (isTauriRuntime()) {
        try {
          await setWorkspaceOrganizationMode(wsId, mode);
          if (wsId === activeWorkspaceId) {
            setActiveRelDir("");
            setSelectedId(null);
            setEditingItemId(null);
            await refreshWorkspaceFiles(wsId, "");
          }
        } catch (err) {
          console.error("Failed to change workspace organization mode:", err);
          notifyError("Failed to change organization mode", err, {
            category: "files",
            source: "Workspaces",
            workspaceId: wsId,
          });
        }
      }
    },
    [activeWorkspaceId, refreshWorkspaceFiles, setSelectedId]
  );

  const deleteWorkspace = useCallback(
    async (wsId: string) => {
      if (isTauriRuntime()) {
        await removeWorkspace(wsId);
      }
      setWorkspaces((prev) => {
        const next = prev.filter((w) => w.id !== wsId);
        if (activeWorkspaceId === wsId) {
          const fallback = next[0]?.id ?? "";
          setActiveWorkspaceId(fallback);
          setActiveRelDir("");
          setSelectedId(null);
          setEditingItemId(null);
          void savePreference("activeWorkspaceId", fallback);
          if (!fallback) {
            setScreen("onboarding");
          }
        }
        return next;
      });
    },
    [activeWorkspaceId, setScreen]
  );

  return {
    hydrated,
    rootStatus,
    configureRoot,
    addRoot,
    switchRoot,
    createNewWorkspace,
    registerExistingWorkspace,
    libraryCounts,
    libraryRevision,
    refreshLibraryCounts,
    bumpLibrary,
    sendItemsToLibrary,
    osIntake,
    refreshOsIntake,
    updateOsIntakeMode,
    sweepOsIntakeNow,
    workspaces,
    activeWorkspace,
    activeWorkspaceId,
    activeRelDir,
    currentFullPath,
    folderTree,
    items,
    setItems,
    ashtrayItems,
    ashtrayOpen,
    setAshtrayOpen,
    youtubeItems,
    youtubeOpen,
    setYoutubeOpen,
    moodboards,
    activeMoodboardId,
    setActiveMoodboardId,
    activeMoodboard,
    moodboardOpen,
    setMoodboardOpen,
    notes,
    activeNoteId,
    setActiveNoteId,
    notesOpen,
    setNotesOpen,
    aiChats,
    activeAiChatId,
    setActiveAiChatId,
    aiOpen,
    setAiOpen,
    downloadsDir,
    downloadItems,
    downloadsOpen,
    setDownloadsOpen,
    refreshDownloads,
    transferDownload,
    flickDownloadToAsh,
    refreshAiChats,
    createNewAiChat,
    saveAiChat,
    removeAiChat,
    exportAiChatToWorkspace,
    addQuickNote,
    saveNoteItem,
    removeNoteItem,
    exportNoteToWorkspace,
    createNewMoodboard,
    renameActiveMoodboard,
    deleteActiveMoodboard,
    selectedId,
    setSelectedId,
    selectedIds,
    setSelectedIds,
    selectionAnchorId,
    selectedItem,
    fileClipboard,
    unlinkedRecords,
    reconcileActiveWorkspace,
    relinkRecord,
    discardUnlinkedRecords,
    copyItemsToClipboard,
    clearFileClipboard,
    pasteFileClipboard,
    editingItemId,
    setEditingItemId,
    editingItem,
    refreshCurrent,
    refreshDirectoryAndTree,
    runWithBatchGuard,
    selectWorkspace,
    navigateToDir,
    navigateUp,
    updateMedia,
    updateNote,
    addTag,
    removeTag,
    updateMemo,
    flickToAsh,
    flickManyToAsh,
    moveOrCopyItem,
    moveOrCopyItems,
    retrieveAshtray,
    retrieveAshtrayToBoard,
    retrieveAshtrayToWs,
    burnAshtray,
    emptyAshtray,
    addYoutubeItem,
    updateYoutubeItem,
    removeYoutubeItem,
    toggleWorkspaceAutoTag,
    toggleWorkspaceAutoSort,
    sortWorkspaceNow,
    changeWorkspaceOrganizationMode,
    deleteWorkspace,
  };
}
