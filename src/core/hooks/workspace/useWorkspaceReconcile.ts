import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime } from "../../ipc";
import { notifyInfo, notifySuccess, notifyWarning } from "../../notifications";
import {
  discardUnlinkedFileRecords,
  reconcileWorkspaceFiles,
  relinkFileRecord,
  type UnlinkedFileRecord,
  type WatcherRenameSummaryEvent,
} from "../../../modules/explorer/api";

interface UseWorkspaceReconcileOptions {
  activeWorkspaceId: string;
  autoSortEnabled: boolean;
  activeTargetRef: React.MutableRefObject<{ wsId: string; relDir: string }>;
  batchMutationDepthRef: React.MutableRefObject<number>;
  refreshDirectoryAndTree: (wsId: string, relDir: string) => Promise<void>;
  scheduleAutoSort: (wsId: string, delayMs?: number) => void;
}

export function useWorkspaceReconcile({
  activeWorkspaceId,
  autoSortEnabled,
  activeTargetRef,
  batchMutationDepthRef,
  refreshDirectoryAndTree,
  scheduleAutoSort,
}: UseWorkspaceReconcileOptions) {
  const [unlinkedRecords, setUnlinkedRecords] = useState<UnlinkedFileRecord[]>([]);

  const reconcileBusyRef = useRef<boolean>(false);
  const reconcilePendingWsRef = useRef<string | null>(null);
  const reconcileTimerRef = useRef<number | null>(null);

  const runWorkspaceReconcile = useCallback(
    async (wsId: string, opts?: { notifyIfExistingMissing?: boolean }) => {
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
    [activeTargetRef, refreshDirectoryAndTree]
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
    [activeTargetRef, activeWorkspaceId, refreshDirectoryAndTree, runWorkspaceReconcile]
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

  useEffect(() => {
    if (!isTauriRuntime() || !activeWorkspaceId) return;
    let disposed = false;
    let unlistenChanged: (() => void) | undefined;
    let unlistenReconciled: (() => void) | undefined;

    void listen("aterves://workspace-changed", () => {
      if (batchMutationDepthRef.current > 0) return;
      const { wsId, relDir } = activeTargetRef.current;
      if (wsId) {
        void refreshDirectoryAndTree(wsId, relDir);
        scheduleWorkspaceReconcile(wsId, 550, false);
      }
      if (autoSortEnabled) {
        scheduleAutoSort(activeWorkspaceId, 900);
      }
    }).then((fn) => {
      if (disposed) fn();
      else unlistenChanged = fn;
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
      if (disposed) fn();
      else unlistenReconciled = fn;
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
    activeTargetRef,
    activeWorkspaceId,
    autoSortEnabled,
    batchMutationDepthRef,
    refreshDirectoryAndTree,
    scheduleAutoSort,
    scheduleWorkspaceReconcile,
  ]);

  return {
    unlinkedRecords,
    setUnlinkedRecords,
    scheduleWorkspaceReconcile,
    reconcileActiveWorkspace,
    relinkRecord,
    discardUnlinkedRecords,
  };
}
