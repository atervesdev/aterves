import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime } from "../../ipc";
import { notifyError, notifySuccess } from "../../notifications";
import type { LibraryBucket, LibraryCounts, WorkspaceItem } from "../../types";
import { watchLibrary } from "../../../modules/workspaces/api";
import {
  getOsIntakeStatus,
  listLibraryCounts,
  moveWorkspaceItemToLibrary,
  runOsIntakeSweep,
  setOsIntakeMode,
  syncOsIntakeWatcher,
  type OsIntakeMode,
  type OsIntakeSnapshot,
  type OsIntakeSweepResult,
} from "../../../modules/library/api";

interface UseLibraryStateOptions {
  hydrated: boolean;
  rootConfigured: boolean;
  rootDir: string | null;
  activeWorkspaceId: string;
  activeRelDir: string;
  runWithBatchGuard: <T>(fn: () => Promise<T>) => Promise<T>;
  refreshDirectoryAndTree: (wsId: string, relDir: string) => Promise<void>;
  pruneSelectedIds: (removedIds: Set<string>) => void;
  onRefreshDownloads: () => void;
}

export function useLibraryState({
  hydrated,
  rootConfigured,
  rootDir,
  activeWorkspaceId,
  activeRelDir,
  runWithBatchGuard,
  refreshDirectoryAndTree,
  pruneSelectedIds,
  onRefreshDownloads,
}: UseLibraryStateOptions) {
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

  const osIntakeTimerRef = useRef<number | null>(null);
  const osIntakeBusyRef = useRef<boolean>(false);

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

  useEffect(() => {
    if (!hydrated || !rootConfigured || !isTauriRuntime()) return;
    void watchLibrary().catch(console.error);
  }, [hydrated, rootConfigured, rootDir]);

  useEffect(() => {
    if (!isTauriRuntime() || !rootConfigured) return;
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
  }, [rootConfigured, refreshLibraryCounts]);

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
              onRefreshDownloads();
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
    [onRefreshDownloads, refreshLibraryCounts, refreshOsIntake]
  );

  useEffect(() => {
    if (!hydrated || !rootConfigured || !isTauriRuntime()) return;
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
  }, [hydrated, rootConfigured, rootDir, scheduleOsIntakeAutoSweep]);

  useEffect(() => {
    if (!hydrated || !rootConfigured || !isTauriRuntime()) return;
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
  }, [hydrated, rootConfigured, scheduleOsIntakeAutoSweep]);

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
        onRefreshDownloads();
      }
      await refreshOsIntake();
      return res;
    },
    [onRefreshDownloads, refreshLibraryCounts, refreshOsIntake]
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
        pruneSelectedIds(movedIds);
      }
      if (changed) {
        setLibraryRevision((v) => v + 1);
        await refreshDirectoryAndTree(activeWorkspaceId, activeRelDir);
        void refreshLibraryCounts();
      }
    },
    [
      activeRelDir,
      activeWorkspaceId,
      pruneSelectedIds,
      refreshDirectoryAndTree,
      refreshLibraryCounts,
      runWithBatchGuard,
    ]
  );

  return {
    libraryCounts,
    setLibraryCounts,
    libraryRevision,
    refreshLibraryCounts,
    bumpLibrary,
    sendItemsToLibrary,
    osIntake,
    refreshOsIntake,
    updateOsIntakeMode,
    sweepOsIntakeNow,
  };
}
