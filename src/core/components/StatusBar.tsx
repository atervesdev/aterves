import { Check, AlertCircle, X } from "lucide-react";
import type { BackgroundJob } from "../types";

interface StatusBarProps {
  activeJob: BackgroundJob | null;
  onDismiss: () => void;
}

/** Only appears while a background job (FFmpeg / Image) is running or just finished. */
export function StatusBar({ activeJob, onDismiss }: StatusBarProps) {
  if (!activeJob) return null;

  return (
    <div
      className="fixed bottom-4 right-5 z-40 px-3.5 py-2 border rounded-[3px] backdrop-blur-xl flex items-center gap-3 font-mono-tech text-[10.5px] max-w-[420px]"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor:
          activeJob.status === "error" ? "var(--accent)" : "var(--rule-strong)",
      }}
    >
      {activeJob.status === "done" ? (
        <Check
          className="w-3.5 h-3.5 stroke-[1.6] shrink-0"
          style={{ color: "var(--accent)" }}
        />
      ) : activeJob.status === "error" ? (
        <AlertCircle
          className="w-3.5 h-3.5 stroke-[1.6] shrink-0"
          style={{ color: "var(--accent)" }}
        />
      ) : (
        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: "var(--accent)" }}
        />
      )}

      <span className="truncate" style={{ color: "var(--ink-primary)" }}>
        {activeJob.targetFile}
      </span>

      {activeJob.status === "running" && (
        <>
          <div
            className="w-20 h-[2px] overflow-hidden shrink-0"
            style={{ backgroundColor: "var(--rule-strong)" }}
          >
            <div
              className="h-full transition-all duration-150"
              style={{
                width: `${activeJob.progress}%`,
                backgroundColor: "var(--accent)",
              }}
            />
          </div>
          <span className="shrink-0" style={{ color: "var(--ink-muted)" }}>
            {activeJob.progress}%
          </span>
        </>
      )}

      {activeJob.status === "done" && activeJob.detail && (
        <span className="shrink-0" style={{ color: "var(--ink-muted)" }}>
          {activeJob.detail}
        </span>
      )}

      {activeJob.status === "error" && (
        <>
          <span
            className="truncate max-w-[180px]"
            style={{ color: "var(--accent)" }}
            title={activeJob.detail}
          >
            {activeJob.detail || "error"}
          </span>
          <button
            onClick={onDismiss}
            className="hover:opacity-80 cursor-pointer shrink-0"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="w-3 h-3" />
          </button>
        </>
      )}
    </div>
  );
}
