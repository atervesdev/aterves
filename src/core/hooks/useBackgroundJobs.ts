import { useCallback, useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime, tauriInvoke } from "../ipc";
import type { BackgroundJob } from "../types";
import type { JobProgressPayload } from "../../modules/media/api";
import {
  notify,
  upsertLiveJob,
  type NotificationCategory,
  type NotificationLevel,
} from "../notifications";

interface BackendNotificationPayload {
  id?: string;
  level?: NotificationLevel;
  category?: NotificationCategory;
  source?: string;
  title: string;
  message?: string;
  detail?: string;
  workspaceId?: string;
}

function inferModuleIdFromPayload(p: JobProgressPayload): string {
  const id = (p.id ?? "").toLowerCase();
  const target = (p.targetFile ?? "").toLowerCase();
  if (id.startsWith("file-op-")) return "file-op";
  if (id.startsWith("w2x-")) return "waifu2x";
  if (id.startsWith("yt") || target.includes("yt-dlp")) return "youtube";
  if (id.startsWith("img-edit") || id.startsWith("split")) return "image-editor";
  if (id.startsWith("dl-") || id.startsWith("clip")) return "smart-clipboard";
  return "media-ffmpeg";
}

export function useBackgroundJobs(onJobDone: () => void) {
  const onJobDoneRef = useRef(onJobDone);
  onJobDoneRef.current = onJobDone;

  const reportJob = useCallback((job: BackgroundJob | null) => {
    if (!job) return;
    upsertLiveJob(job);
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    let unlistenJob: (() => void) | undefined;
    let unlistenNotif: (() => void) | undefined;

    void listen<JobProgressPayload>("aterves://job-progress", (event) => {
      const p = event.payload;
      const moduleId = inferModuleIdFromPayload(p);
      const isFileOp = p.id.startsWith("file-op-");
      upsertLiveJob({
        id: p.id,
        moduleId,
        label:
          p.status === "running"
            ? isFileOp
              ? "Transferring"
              : "Processing"
            : p.status,
        targetFile: p.targetFile,
        progress: p.progress,
        status: p.status,
        detail: p.detail ?? undefined,
        cancellable: isFileOp && p.status === "running",
        onCancel: isFileOp
          ? () => {
              void tauriInvoke<boolean>("cancel_file_operation", { jobId: p.id }).catch(
                console.error
              );
            }
          : undefined,
      });
      if (p.status === "done") {
        onJobDoneRef.current();
      }
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unlistenJob = fn;
      }
    });

    void listen<BackendNotificationPayload>("aterves://notification", (event) => {
      const p = event.payload;
      if (!p?.title) return;
      notify({
        id: p.id,
        level: p.level ?? "info",
        category: p.category ?? "system",
        source: p.source,
        title: p.title,
        message: p.message,
        detail: p.detail,
        workspaceId: p.workspaceId,
      });
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unlistenNotif = fn;
      }
    });

    return () => {
      cancelled = true;
      unlistenJob?.();
      unlistenNotif?.();
    };
  }, []);

  return { reportJob };
}
