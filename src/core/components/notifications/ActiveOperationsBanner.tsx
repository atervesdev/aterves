import { Loader2, Pause, Play, RotateCw, Sparkles } from "lucide-react";
import type { LiveJobEntry } from "../../notifications";
import type { AutoTagQueueControls } from "./notificationHelpers";

interface ActiveOperationsBannerProps {
  liveJobs: LiveJobEntry[];
  autoTagQueue?: AutoTagQueueControls;
}

export function ActiveOperationsBanner({
  liveJobs,
  autoTagQueue,
}: ActiveOperationsBannerProps) {
  const q = autoTagQueue?.state;
  const showActiveAutoTag = Boolean(
    q && (q.status !== "idle" || q.failedCount > 0)
  );
  const hasActiveOps = liveJobs.length > 0 || showActiveAutoTag;

  if (!hasActiveOps) return null;

  return (
    <div
      className="px-3.5 py-2.5 border-b space-y-2 shrink-0"
      style={{
        borderColor: "var(--rule-strong)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="font-mono-tech text-[9px] tracking-[0.16em] uppercase"
        style={{ color: "var(--ink-muted)" }}
      >
        ACTIVE OPERATIONS
      </div>

      {showActiveAutoTag && q && autoTagQueue && (
        <div
          className="p-2 border rounded-[2px] flex items-center justify-between gap-2 font-mono-tech text-[10px]"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor:
              q.status === "paused_offline" || q.failedCount > 0
                ? "var(--accent)"
                : "var(--rule)",
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles
              className={`w-3.5 h-3.5 stroke-[1.45] shrink-0 ${
                q.status === "running" ? "animate-pulse" : ""
              }`}
              style={{ color: "var(--accent)" }}
            />
            <div className="min-w-0">
              {q.status === "running" && (
                <div
                  className="truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  Auto-tagging {q.currentFile || "…"} ({q.completedInBatch + 1}/
                  {q.totalInBatch})
                </div>
              )}
              {q.status === "awaiting_approval" && (
                <div style={{ color: "var(--ink-primary)" }}>
                  {q.pendingCount} untagged files waiting approval
                </div>
              )}
              {q.status === "paused_user" && (
                <div style={{ color: "var(--ink-secondary)" }}>
                  Auto-tag paused · {q.pendingCount} remaining
                </div>
              )}
              {q.status === "paused_offline" && (
                <div
                  className="truncate"
                  style={{ color: "var(--accent)" }}
                  title={q.lastError || undefined}
                >
                  AI provider offline · {q.pendingCount} waiting
                </div>
              )}
              {q.status === "idle" && q.failedCount > 0 && (
                <div style={{ color: "var(--accent)" }}>
                  Auto-tag: {q.failedCount} failed file
                  {q.failedCount > 1 ? "s" : ""}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {q.status === "running" && (
              <button
                type="button"
                onClick={autoTagQueue.onPause}
                className="h-5 px-2 rounded-[2px] border hover:bg-[var(--bg-hover)] flex items-center gap-1 cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                <Pause className="w-2.5 h-2.5" />
                <span>PAUSE</span>
              </button>
            )}
            {q.status === "awaiting_approval" && (
              <button
                type="button"
                onClick={autoTagQueue.onApproveBackfill}
                className="h-5 px-2 rounded-[2px] cursor-pointer"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                START
              </button>
            )}
            {(q.status === "paused_user" || q.status === "paused_offline") && (
              <button
                type="button"
                onClick={autoTagQueue.onResume}
                className="h-5 px-2 rounded-[2px] border hover:bg-[var(--bg-hover)] flex items-center gap-1 cursor-pointer"
                style={{
                  borderColor: "var(--accent)",
                  color: "var(--accent)",
                }}
              >
                {q.status === "paused_offline" ? (
                  <RotateCw className="w-2.5 h-2.5" />
                ) : (
                  <Play className="w-2.5 h-2.5" />
                )}
                <span>{q.status === "paused_offline" ? "RETRY" : "RESUME"}</span>
              </button>
            )}
            {q.status === "idle" && q.failedCount > 0 && (
              <button
                type="button"
                onClick={autoTagQueue.onRetryFailed}
                className="h-5 px-2 rounded-[2px] border hover:bg-[var(--bg-hover)] flex items-center gap-1 cursor-pointer"
                style={{
                  borderColor: "var(--accent)",
                  color: "var(--accent)",
                }}
              >
                <RotateCw className="w-2.5 h-2.5" />
                <span>RETRY</span>
              </button>
            )}
          </div>
        </div>
      )}

      {liveJobs.map((job) => (
        <div
          key={job.id}
          className="p-2 border rounded-[2px] space-y-1.5 font-mono-tech text-[10px]"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--rule)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Loader2
                className="w-3 h-3 animate-spin shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <span style={{ color: "var(--ink-muted)" }}>{job.source}</span>
              <span
                className="truncate"
                style={{ color: "var(--ink-primary)" }}
              >
                {job.targetFile}
              </span>
            </div>
            <span style={{ color: "var(--ink-muted)" }}>{job.progress}%</span>
          </div>
          <div
            className="w-full h-[2px] overflow-hidden"
            style={{ backgroundColor: "var(--rule-strong)" }}
          >
            <div
              className="h-full transition-all duration-150"
              style={{
                width: `${job.progress}%`,
                backgroundColor: "var(--accent)",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
