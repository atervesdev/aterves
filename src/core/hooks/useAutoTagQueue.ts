import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime } from "../ipc";
import type { WorkspaceEntry, WorkspaceItem } from "../types";
import type { AiSettingsConfig } from "../../modules/ai/types";
import { autoTagWorkspaceItem } from "../../modules/ai/api";
import {
  listAutoTagCandidates,
  resetFailedAiTags,
  setFileAiTagState,
  type AutoTagCandidate,
} from "../../modules/metadata/api";
import {
  notifyError,
  notifySuccess,
  notifyWarning,
} from "../notifications";

export const AUTO_TAG_BACKFILL_THRESHOLD = 30;
const MAX_ATTEMPTS = 3;

export type AutoTagQueueStatus =
  | "idle"
  | "running"
  | "awaiting_approval"
  | "paused_user"
  | "paused_offline";

export interface AutoTagQueueState {
  status: AutoTagQueueStatus;
  pendingCount: number;
  completedInBatch: number;
  totalInBatch: number;
  currentFile: string | null;
  failedCount: number;
  lastError: string | null;
}

interface UseAutoTagQueueOptions {
  workspace: WorkspaceEntry | undefined;
  aiSettings: AiSettingsConfig;
  aiSupportsVision: boolean;
  aiChatBusy: boolean;
  onItemUpdated: (
    itemId: string,
    patch: Partial<Pick<WorkspaceItem, "tags" | "note" | "aiTagStatus" | "aiTagError" | "aiTagAttempts">>
  ) => void;
}

function isProviderOfflineError(err: string): boolean {
  const lower = err.toLowerCase();
  return (
    lower.includes("connection failed") ||
    lower.includes("ollama request failed") ||
    lower.includes("api request failed") ||
    lower.includes("error sending request") ||
    lower.includes("econnrefused") ||
    lower.includes("timed out") ||
    lower.includes("timeout") ||
    lower.includes("http 502") ||
    lower.includes("http 503") ||
    lower.includes("http 504") ||
    lower.includes("http 401") ||
    lower.includes("http 403")
  );
}

function candidateToWorkspaceItem(c: AutoTagCandidate): WorkspaceItem {
  return {
    id: c.id,
    index: "00",
    name: c.name,
    ext: c.ext,
    category: c.category,
    path: c.path,
    relPath: c.relPath,
    sizeBytes: c.sizeBytes,
    sizeLabel: c.sizeLabel,
    modified: c.modified,
    tags: c.tags,
    note: c.note,
    aiTagStatus: c.aiTagStatus as WorkspaceItem["aiTagStatus"],
    aiTagAttempts: c.aiTagAttempts,
  };
}

export function useAutoTagQueue({
  workspace,
  aiSettings,
  aiSupportsVision,
  aiChatBusy,
  onItemUpdated,
}: UseAutoTagQueueOptions) {
  const [queueState, setQueueState] = useState<AutoTagQueueState>({
    status: "idle",
    pendingCount: 0,
    completedInBatch: 0,
    totalInBatch: 0,
    currentFile: null,
    failedCount: 0,
    lastError: null,
  });

  const [scanNonce, setScanNonce] = useState(0);
  const pausedByUserRef = useRef(false);
  const pausedOfflineRef = useRef(false);
  const approvedWorkspacesRef = useRef<Set<string>>(new Set());
  const runningRef = useRef(false);
  const chatBusyRef = useRef(aiChatBusy);
  chatBusyRef.current = aiChatBusy;

  const settingsRef = useRef(aiSettings);
  settingsRef.current = aiSettings;

  const visionRef = useRef(aiSupportsVision);
  visionRef.current = aiSupportsVision;

  const onItemUpdatedRef = useRef(onItemUpdated);
  onItemUpdatedRef.current = onItemUpdated;

  const workspaceNameRef = useRef(workspace?.name ?? "");
  workspaceNameRef.current = workspace?.name ?? "";

  const approveBackfillRef = useRef<() => void>(() => {});
  const resumeRef = useRef<() => void>(() => {});
  const retryFailedRef = useRef<() => Promise<void>>(async () => {});

  const workspaceId = workspace?.id ?? "";
  const autoTagEnabled = Boolean(workspace?.autoTagEnabled);

  // Reset transient pause state when switching workspaces
  useEffect(() => {
    pausedOfflineRef.current = false;
    setQueueState({
      status: pausedByUserRef.current ? "paused_user" : "idle",
      pendingCount: 0,
      completedInBatch: 0,
      totalInBatch: 0,
      currentFile: null,
      failedCount: 0,
      lastError: null,
    });
  }, [workspaceId]);

  // Listen to live filesystem watcher events with a 2s settle debounce (disposal-safe)
  useEffect(() => {
    if (!isTauriRuntime() || !workspaceId || !autoTagEnabled) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let timer: number | null = null;

    void listen("atelier://workspace-changed", () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        setScanNonce((n) => n + 1);
      }, 2000);
    }).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlisten = fn;
      }
    });

    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      unlisten?.();
    };
  }, [workspaceId, autoTagEnabled]);

  // Core serial scan & processing effect
  useEffect(() => {
    if (!isTauriRuntime() || !workspaceId || !autoTagEnabled) {
      setQueueState((prev) =>
        prev.status === "idle" && prev.failedCount === 0 && prev.pendingCount === 0
          ? prev
          : {
              status: "idle",
              pendingCount: 0,
              completedInBatch: 0,
              totalInBatch: 0,
              currentFile: null,
              failedCount: 0,
              lastError: null,
            }
      );
      return;
    }

    const model = settingsRef.current.defaultModel.trim();
    if (!model) return;
    if (runningRef.current) return;

    let cancelled = false;

    const runCycle = async () => {
      runningRef.current = true;
      try {
        const snapshot = await listAutoTagCandidates(
          workspaceId,
          settingsRef.current.autoTagIncludeCode,
          visionRef.current
        );
        if (cancelled) return;

        if (snapshot.pending.length === 0) {
          setQueueState({
            status: "idle",
            pendingCount: 0,
            completedInBatch: 0,
            totalInBatch: 0,
            currentFile: null,
            failedCount: snapshot.failedCount,
            lastError: null,
          });
          return;
        }

        if (pausedByUserRef.current) {
          setQueueState({
            status: "paused_user",
            pendingCount: snapshot.pending.length,
            completedInBatch: 0,
            totalInBatch: snapshot.pending.length,
            currentFile: null,
            failedCount: snapshot.failedCount,
            lastError: null,
          });
          return;
        }

        if (pausedOfflineRef.current) {
          setQueueState((prev) => ({
            ...prev,
            status: "paused_offline",
            pendingCount: snapshot.pending.length,
            failedCount: snapshot.failedCount,
          }));
          return;
        }

        // Circuit breaker: require explicit approval before backfilling > 30 files
        if (
          snapshot.pending.length > AUTO_TAG_BACKFILL_THRESHOLD &&
          !approvedWorkspacesRef.current.has(workspaceId)
        ) {
          setQueueState({
            status: "awaiting_approval",
            pendingCount: snapshot.pending.length,
            completedInBatch: 0,
            totalInBatch: snapshot.pending.length,
            currentFile: null,
            failedCount: snapshot.failedCount,
            lastError: null,
          });
          notifyWarning(`${snapshot.pending.length} untagged files waiting`, {
            category: "auto-tag",
            source: "Auto-Tag",
            workspaceId,
            message: workspaceNameRef.current
              ? `Workspace "${workspaceNameRef.current}" has ${snapshot.pending.length} untagged files ready for AI auto-tagging.`
              : `${snapshot.pending.length} untagged files ready for AI auto-tagging.`,
            dedupeKey: `auto-tag:awaiting:${workspaceId}`,
            actions: [
              {
                label: "START AUTO-TAG",
                accent: true,
                run: () => approveBackfillRef.current(),
              },
            ],
          });
          return;
        }

        const total = snapshot.pending.length;
        let completed = 0;
        let taggedInBatch = 0;
        let skippedInBatch = 0;
        let newlyFailedInBatch = 0;
        let failedCount = snapshot.failedCount;

        for (let i = 0; i < snapshot.pending.length; i++) {
          if (cancelled || pausedByUserRef.current || pausedOfflineRef.current) {
            break;
          }

          // Yield politely while interactive AI Chat is streaming
          while (chatBusyRef.current && !cancelled && !pausedByUserRef.current) {
            await new Promise((r) => window.setTimeout(r, 400));
          }
          if (cancelled || pausedByUserRef.current) break;

          const candidate = snapshot.pending[i];
          setQueueState({
            status: "running",
            pendingCount: total - completed,
            completedInBatch: completed,
            totalInBatch: total,
            currentFile: candidate.name,
            failedCount,
            lastError: null,
          });

          await setFileAiTagState(workspaceId, candidate.relPath, "running", "", false);
          onItemUpdatedRef.current(candidate.id, { aiTagStatus: "running", aiTagError: "" });

          const res = await autoTagWorkspaceItem({
            workspaceId,
            item: candidateToWorkspaceItem(candidate),
            aiSettings: settingsRef.current,
          });

          if (cancelled) {
            // App/workspace switched mid-flight; reset to 'none' so it resumes cleanly
            await setFileAiTagState(workspaceId, candidate.relPath, "none", "", false);
            break;
          }

          if (res.ok && res.skipped) {
            await setFileAiTagState(
              workspaceId,
              candidate.relPath,
              "skipped",
              res.reason ?? "Skipped",
              false
            );
            onItemUpdatedRef.current(candidate.id, {
              aiTagStatus: "skipped",
              aiTagError: res.reason ?? "Skipped",
            });
            skippedInBatch++;
            completed++;
          } else if (res.ok) {
            // applyFileMetadataByPath already marked ai_tag_status = 'done' in SQLite
            onItemUpdatedRef.current(candidate.id, {
              tags: res.tags ?? candidate.tags,
              note: res.note !== undefined ? res.note : candidate.note,
              aiTagStatus: "done",
              aiTagError: "",
            });
            taggedInBatch++;
            completed++;
          } else {
            const errMsg = res.error ?? "Unknown error";
            if (isProviderOfflineError(errMsg)) {
              // Provider offline: reset this file to 'none' and pause queue without counting as file failure
              await setFileAiTagState(workspaceId, candidate.relPath, "none", "", false);
              onItemUpdatedRef.current(candidate.id, { aiTagStatus: "none", aiTagError: "" });
              pausedOfflineRef.current = true;
              setQueueState({
                status: "paused_offline",
                pendingCount: total - completed,
                completedInBatch: completed,
                totalInBatch: total,
                currentFile: null,
                failedCount,
                lastError: errMsg,
              });
              notifyError("Auto-tag paused — AI provider offline", errMsg, {
                category: "auto-tag",
                source: "Auto-Tag",
                workspaceId,
                message: `${total - completed} untagged file${total - completed === 1 ? "" : "s"} waiting · ${errMsg.slice(0, 120)}`,
                detail: errMsg,
                dedupeKey: `auto-tag:offline:${workspaceId}`,
                actions: [
                  {
                    label: "RETRY",
                    accent: true,
                    run: () => resumeRef.current(),
                  },
                ],
              });
              break;
            } else {
              const attempts = await setFileAiTagState(
                workspaceId,
                candidate.relPath,
                "none",
                errMsg,
                true
              );
              if (attempts >= MAX_ATTEMPTS) {
                await setFileAiTagState(workspaceId, candidate.relPath, "failed", errMsg, false);
                onItemUpdatedRef.current(candidate.id, {
                  aiTagStatus: "failed",
                  aiTagError: errMsg,
                  aiTagAttempts: attempts,
                });
                failedCount++;
                newlyFailedInBatch++;
                notifyError(`Auto-tag failed: ${candidate.name}`, errMsg, {
                  category: "auto-tag",
                  source: "Auto-Tag",
                  workspaceId,
                  detail: `File: ${candidate.relPath}\nAttempts: ${attempts}/${MAX_ATTEMPTS}\nError: ${errMsg}`,
                  actions: [
                    {
                      label: "RETRY FAILED",
                      run: () => retryFailedRef.current(),
                    },
                  ],
                });
              } else {
                onItemUpdatedRef.current(candidate.id, {
                  aiTagStatus: "none",
                  aiTagError: errMsg,
                  aiTagAttempts: attempts,
                });
              }
              completed++;
            }
          }
        }

        if (!cancelled && !pausedOfflineRef.current) {
          setQueueState({
            status: pausedByUserRef.current ? "paused_user" : "idle",
            pendingCount: pausedByUserRef.current ? Math.max(0, total - completed) : 0,
            completedInBatch: completed,
            totalInBatch: total,
            currentFile: null,
            failedCount,
            lastError: null,
          });
          if (!pausedByUserRef.current && (taggedInBatch > 0 || skippedInBatch > 0)) {
            const parts: string[] = [];
            if (taggedInBatch > 0) parts.push(`${taggedInBatch} tagged`);
            if (skippedInBatch > 0) parts.push(`${skippedInBatch} skipped`);
            if (newlyFailedInBatch > 0) parts.push(`${newlyFailedInBatch} failed`);
            notifySuccess(
              `Auto-tagging finished (${taggedInBatch} file${taggedInBatch === 1 ? "" : "s"})`,
              {
                category: "auto-tag",
                source: "Auto-Tag",
                workspaceId,
                message: workspaceNameRef.current
                  ? `${workspaceNameRef.current} · ${parts.join(" · ")}`
                  : parts.join(" · "),
              }
            );
          }
        }
      } catch (err) {
        console.error("Auto-tag queue error:", err);
        notifyError("Auto-tag queue error", err, {
          category: "auto-tag",
          source: "Auto-Tag",
          workspaceId,
        });
      } finally {
        runningRef.current = false;
      }
    };

    void runCycle();

    return () => {
      cancelled = true;
    };
  }, [
    workspaceId,
    autoTagEnabled,
    aiSettings.defaultModel,
    aiSettings.baseUrl,
    aiSettings.providerMode,
    aiSettings.autoTagIncludeCode,
    aiSupportsVision,
    scanNonce,
  ]);

  const approveBackfill = useCallback(() => {
    if (!workspaceId) return;
    approvedWorkspacesRef.current.add(workspaceId);
    pausedByUserRef.current = false;
    pausedOfflineRef.current = false;
    setScanNonce((n) => n + 1);
  }, [workspaceId]);

  const pause = useCallback(() => {
    pausedByUserRef.current = true;
    setQueueState((prev) => ({
      ...prev,
      status: "paused_user",
      currentFile: null,
    }));
  }, []);

  const resume = useCallback(() => {
    pausedByUserRef.current = false;
    pausedOfflineRef.current = false;
    setScanNonce((n) => n + 1);
  }, []);

  const retryFailed = useCallback(async () => {
    if (!workspaceId) return;
    await resetFailedAiTags(workspaceId);
    pausedByUserRef.current = false;
    pausedOfflineRef.current = false;
    setScanNonce((n) => n + 1);
  }, [workspaceId]);

  approveBackfillRef.current = approveBackfill;
  resumeRef.current = resume;
  retryFailedRef.current = retryFailed;

  return {
    queueState,
    approveBackfill,
    pause,
    resume,
    retryFailed,
  };
}
