import { useCallback, useEffect, useRef, useState } from "react";
import { isTauriRuntime } from "../../ipc";
import { MOCK_WORKSPACES } from "../../mockData";
import { notifyError, notifySuccess } from "../../notifications";
import type {
  AtervesRootStatus,
  LibraryCounts,
  WorkspaceEntry,
  WorkspaceOrganizationMode,
} from "../../types";
import { loadPreferences, savePreference } from "../../../modules/preferences/api";
import {
  activateAtervesRoot,
  configureAtervesRoot,
  createWorkspace,
  getAtervesRootStatus,
  listWorkspaces,
  registerAtervesRoot,
  removeAtervesRoot,
  removeWorkspace,
  setWorkspaceAutoSort,
  setWorkspaceAutoTag,
  setWorkspaceOrganizationMode,
  updateWorkspaceMemo,
  watchWorkspace,
} from "../../../modules/workspaces/api";
import {
  listLibraryCounts,
  sortWorkspaceToLibrary,
  type SortWorkspaceResult,
} from "../../../modules/library/api";

interface UseRootAndWorkspacesOptions {
  applyLoadedPreferences: (prefs: Record<string, string>) => void;
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
  onMockHydrate: () => void;
  onLibraryCountsLoaded: (counts: LibraryCounts) => void;
  onLibraryMutated: () => void;
  onDirectoryChanged: (wsId: string) => void;
  onResetExplorerSelection: () => void;
  onRefreshWorkspace: (wsId: string, relDir: string) => Promise<void>;
  activeRelDirRef: React.MutableRefObject<string>;
}

export function useRootAndWorkspaces({
  applyLoadedPreferences,
  setScreen,
  onMockHydrate,
  onLibraryCountsLoaded,
  onLibraryMutated,
  onDirectoryChanged,
  onResetExplorerSelection,
  onRefreshWorkspace,
  activeRelDirRef,
}: UseRootAndWorkspacesOptions) {
  const [hydrated, setHydrated] = useState(false);
  const [rootStatus, setRootStatus] = useState<AtervesRootStatus>({
    configured: false,
    rootDir: null,
    configuredHint: null,
    missingOnDisk: false,
    roots: [],
  });
  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>("");

  const memoSaveTimer = useRef<number | null>(null);
  const autoSortTimerRef = useRef<number | null>(null);
  const autoSortBusyRef = useRef<boolean>(false);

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
    onLibraryCountsLoaded(libCounts);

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
  }, [applyLoadedPreferences, onLibraryCountsLoaded, setScreen]);

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      if (!isTauriRuntime()) {
        setRootStatus({
          configured: true,
          rootDir: "D:\\Aterves",
          configuredHint: "D:\\Aterves",
          missingOnDisk: false,
          roots: ["D:\\Aterves"],
        });
        setWorkspaces(MOCK_WORKSPACES);
        setActiveWorkspaceId(MOCK_WORKSPACES[0].id);
        onMockHydrate();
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
  }, [hydrateFromConfiguredRoot, onMockHydrate, setScreen]);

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
              onLibraryMutated();
              onDirectoryChanged(wsId);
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
    [onDirectoryChanged, onLibraryMutated]
  );

  // Start recursive OS watcher only when active workspace changes
  useEffect(() => {
    if (!hydrated || !rootStatus.configured || !activeWorkspaceId || !isTauriRuntime()) return;
    void watchWorkspace(activeWorkspaceId).catch(console.error);
  }, [hydrated, rootStatus.configured, activeWorkspaceId]);

  const configureRoot = useCallback(
    async (rootPath: string): Promise<AtervesRootStatus> => {
      const status = await configureAtervesRoot(rootPath);
      setRootStatus(status);
      onResetExplorerSelection();
      if (isTauriRuntime()) {
        await hydrateFromConfiguredRoot();
      }
      onLibraryMutated();
      return status;
    },
    [hydrateFromConfiguredRoot, onLibraryMutated, onResetExplorerSelection]
  );

  const addRoot = useCallback(async (rootPath: string) => {
    const roots = await registerAtervesRoot(rootPath);
    setRootStatus((current) => ({ ...current, roots }));
  }, []);

  const switchRoot = useCallback(
    async (rootPath: string) => {
      const status = await activateAtervesRoot(rootPath);
      setRootStatus(status);
      onResetExplorerSelection();
      await hydrateFromConfiguredRoot();
      onLibraryMutated();
    },
    [hydrateFromConfiguredRoot, onLibraryMutated, onResetExplorerSelection]
  );

  const removeRoot = useCallback(async (rootPath: string) => {
    const roots = await removeAtervesRoot(rootPath);
    setRootStatus((current) => ({ ...current, roots }));
  }, []);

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
      onResetExplorerSelection();
      if (enterAfterCreate) setScreen("workspace");
      void savePreference("activeWorkspaceId", ws.id);
      return ws;
    },
    [onResetExplorerSelection, setScreen]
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
      onResetExplorerSelection();
      if (enterAfterRegister) setScreen("workspace");
      void savePreference("activeWorkspaceId", ws.id);
    },
    [onResetExplorerSelection, setScreen]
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

  const toggleWorkspaceAutoTag = useCallback(async (wsId: string, enabled: boolean) => {
    setWorkspaces((prev) =>
      prev.map((w) => (w.id === wsId ? { ...w, autoTagEnabled: enabled } : w))
    );
    if (isTauriRuntime()) {
      await setWorkspaceAutoTag(wsId, enabled).catch(console.error);
    }
  }, []);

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
        onLibraryMutated();
        if (wsId === activeWorkspaceId) {
          await onRefreshWorkspace(wsId, activeRelDirRef.current);
        }
      }
      return res;
    },
    [activeRelDirRef, activeWorkspaceId, onLibraryMutated, onRefreshWorkspace]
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
            onResetExplorerSelection();
            await onRefreshWorkspace(wsId, "");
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
    [activeWorkspaceId, onRefreshWorkspace, onResetExplorerSelection]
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
          onResetExplorerSelection();
          void savePreference("activeWorkspaceId", fallback);
          if (!fallback) {
            setScreen("onboarding");
          }
        }
        return next;
      });
    },
    [activeWorkspaceId, onResetExplorerSelection, setScreen]
  );

  return {
    hydrated,
    rootStatus,
    workspaces,
    activeWorkspace,
    activeWorkspaceId,
    setActiveWorkspaceId,
    configureRoot,
    addRoot,
    switchRoot,
    removeRoot,
    createNewWorkspace,
    registerExistingWorkspace,
    updateMemo,
    scheduleAutoSort,
    toggleWorkspaceAutoTag,
    toggleWorkspaceAutoSort,
    sortWorkspaceNow,
    changeWorkspaceOrganizationMode,
    deleteWorkspace,
  };
}
