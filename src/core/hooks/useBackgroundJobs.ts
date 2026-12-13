import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime } from "../ipc";
import type { BackgroundJob } from "../types";
import type { JobProgressPayload } from "../../modules/media/api";

export function useBackgroundJobs(onJobDone: () => void) {
  const [activeJob, setActiveJob] = useState<BackgroundJob | null>(null);
  const jobClearTimer = useRef<number | null>(null);
  const onJobDoneRef = useRef(onJobDone);
  onJobDoneRef.current = onJobDone;

  const reportJob = useCallback((job: BackgroundJob | null) => {
    if (jobClearTimer.current) {
      window.clearTimeout(jobClearTimer.current);
      jobClearTimer.current = null;
    }
    setActiveJob(job);
    if (job?.status === "done") {
      jobClearTimer.current = window.setTimeout(() => {
        setActiveJob(null);
      }, 3500);
    }
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    void listen<JobProgressPayload>("atelier://job-progress", (event) => {
      const p = event.payload;
      if (jobClearTimer.current) {
        window.clearTimeout(jobClearTimer.current);
        jobClearTimer.current = null;
      }
      setActiveJob({
        id: p.id,
        moduleId: "media-ffmpeg",
        label: p.status,
        targetFile: p.targetFile,
        progress: p.progress,
        status: p.status,
        detail: p.detail ?? undefined,
      });
      if (p.status === "done") {
        onJobDoneRef.current();
        jobClearTimer.current = window.setTimeout(() => {
          setActiveJob(null);
        }, 3500);
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  return { activeJob, reportJob, dismissJob: () => reportJob(null) };
}
