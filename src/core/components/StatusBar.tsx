import { Check, AlertCircle, GitBranch, Lock, LockOpen, Pause, Play, RotateCw, Sparkles, X } from "lucide-react";
import type { BackgroundJob } from "../types";
import type { AutoTagQueueState } from "../hooks/useAutoTagQueue";
import { FocusStatusPill } from "../../modules/focus";
import type { GitStatusDto } from "../../modules/git";
import { VpnStatusPill, type VpnRuntimeStatus } from "../../modules/vpn";

interface AutoTagQueueControls {
  state: AutoTagQueueState;
  onApproveBackfill: () => void;
  onPause: () => void;
  onResume: () => void;
  onRetryFailed: () => void;
}

interface StatusBarProps {
  activeJob: BackgroundJob | null;
  onDismiss: () => void;
  autoTagQueue?: AutoTagQueueControls;
  focusTabActive?: boolean;
  onOpenFocus?: () => void;
  gitStatus?: GitStatusDto | null;
  onOpenGit?: () => void;
  vaultUnlocked?: boolean;
  onOpenVault?: () => void;
  onLockVault?: () => void;
  vpnStatus?: VpnRuntimeStatus | null;
  onOpenVpn?: () => void;
  onDisconnectVpn?: () => void;
  bottomOffset?: boolean;
}

/** Floating status pills for background jobs (FFmpeg / Image), AI auto-tag queue, Focus timer, and Git status. */
export function StatusBar({
  activeJob,
  onDismiss,
  autoTagQueue,
  focusTabActive,
  onOpenFocus,
  gitStatus,
  onOpenGit,
  vaultUnlocked,
  onOpenVault,
  onLockVault,
  vpnStatus,
  onOpenVpn,
  onDisconnectVpn,
  bottomOffset = false,
}: StatusBarProps) {
  const gitDirtyCount =
    (gitStatus?.stagedCount ?? 0) +
    (gitStatus?.modifiedCount ?? 0) +
    (gitStatus?.untrackedCount ?? 0);
  const q = autoTagQueue?.state;
  const showAutoTag = Boolean(
    q && (q.status !== "idle" || q.failedCount > 0)
  );

  return (
    <div
      className={`fixed ${bottomOffset ? "bottom-10" : "bottom-4"} right-5 z-40 flex flex-col items-end gap-2 pointer-events-none [&>*]:pointer-events-auto`}
    >
      {vpnStatus && onOpenVpn && onDisconnectVpn && (
        <VpnStatusPill
          status={vpnStatus}
          onOpenVpn={onOpenVpn}
          onDisconnect={onDisconnectVpn}
        />
      )}
      {vaultUnlocked && onLockVault && (
        <div
          className="px-2.5 py-1 border rounded-[3px] backdrop-blur-xl flex items-center gap-2 font-mono-tech text-[10px]"
          style={{
            backgroundColor: "var(--bg-glass)",
            borderColor: "var(--accent)",
            color: "var(--ink-secondary)",
          }}
        >
          <button
            type="button"
            onClick={onOpenVault}
            className="flex items-center gap-1.5 hover:opacity-80 cursor-pointer"
            title="Open Vault"
          >
            <LockOpen className="w-3 h-3 stroke-[1.5]" style={{ color: "var(--accent)" }} />
            <span style={{ color: "var(--ink-primary)" }}>VAULT UNLOCKED</span>
          </button>
          <button
            type="button"
            onClick={onLockVault}
            className="h-4 px-1.5 rounded-[2px] flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--accent)" }}
            title="Lock Vault (Ctrl+Shift+L)"
          >
            <Lock className="w-2.5 h-2.5 stroke-[1.6]" />
            <span>LOCK</span>
          </button>
        </div>
      )}
      {gitStatus?.isRepo && onOpenGit && (
        <button
          type="button"
          onClick={onOpenGit}
          className="px-2.5 py-1 border rounded-[3px] backdrop-blur-xl flex items-center gap-2 font-mono-tech text-[10px] hover:border-[var(--accent)] transition-colors cursor-pointer"
          style={{
            backgroundColor: "var(--bg-glass)",
            borderColor: gitDirtyCount > 0 ? "var(--rule-strong)" : "var(--rule)",
            color: "var(--ink-secondary)",
          }}
          title="Open Git Integration (MOD.26)"
        >
          <GitBranch className="w-3 h-3 stroke-[1.45]" style={{ color: "var(--accent)" }} />
          <span style={{ color: "var(--ink-primary)" }}>{gitStatus.branch || "HEAD"}</span>
          {gitDirtyCount > 0 && (
            <span style={{ color: "var(--accent)" }}>*{gitDirtyCount}</span>
          )}
          {gitStatus.ahead > 0 && <span>↑{gitStatus.ahead}</span>}
          {gitStatus.behind > 0 && <span>↓{gitStatus.behind}</span>}
        </button>
      )}
      {onOpenFocus && (
        <FocusStatusPill hideWhenActive={focusTabActive} onOpenFocus={onOpenFocus} />
      )}
      {showAutoTag && q && autoTagQueue && (
        <div
          className="px-3 py-1.5 border rounded-[3px] backdrop-blur-xl flex items-center gap-2.5 font-mono-tech text-[10px] max-w-[440px]"
          style={{
            backgroundColor: "var(--bg-glass)",
            borderColor:
              q.status === "paused_offline" || q.failedCount > 0
                ? "var(--accent)"
                : "var(--rule-strong)",
          }}
        >
          <Sparkles
            className={`w-3 h-3 stroke-[1.45] shrink-0 ${q.status === "running" ? "animate-pulse" : ""}`}
            style={{ color: "var(--accent)" }}
          />

          {q.status === "running" && (
            <>
              <span className="truncate max-w-[160px]" style={{ color: "var(--ink-primary)" }}>
                {q.currentFile || "Auto-tagging…"}
              </span>
              <span className="shrink-0" style={{ color: "var(--ink-muted)" }}>
                {q.completedInBatch + 1}/{q.totalInBatch}
              </span>
              <button
                type="button"
                onClick={autoTagQueue.onPause}
                className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: "var(--ink-muted)" }}
                title="Pause background auto-tagging"
              >
                <Pause className="w-2.5 h-2.5 stroke-[1.5]" />
              </button>
            </>
          )}

          {q.status === "awaiting_approval" && (
            <>
              <span style={{ color: "var(--ink-primary)" }}>
                {q.pendingCount} untagged files
              </span>
              <button
                type="button"
                onClick={autoTagQueue.onApproveBackfill}
                className="h-5 px-2 rounded-[2px] cursor-pointer shrink-0"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                START
              </button>
            </>
          )}

          {q.status === "paused_user" && (
            <>
              <span style={{ color: "var(--ink-muted)" }}>
                AUTO-TAG PAUSED · {q.pendingCount} LEFT
              </span>
              <button
                type="button"
                onClick={autoTagQueue.onResume}
                className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: "var(--accent)" }}
              >
                <Play className="w-2.5 h-2.5 stroke-[1.5]" />
                <span>RESUME</span>
              </button>
            </>
          )}

          {q.status === "paused_offline" && (
            <>
              <span
                className="truncate max-w-[200px]"
                style={{ color: "var(--accent)" }}
                title={q.lastError || "AI provider unreachable"}
              >
                AI OFFLINE · {q.pendingCount} WAITING
              </span>
              <button
                type="button"
                onClick={autoTagQueue.onResume}
                className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: "var(--ink-primary)" }}
              >
                <RotateCw className="w-2.5 h-2.5 stroke-[1.5]" />
                <span>RETRY</span>
              </button>
            </>
          )}

          {q.status === "idle" && q.failedCount > 0 && (
            <>
              <span style={{ color: "var(--accent)" }}>
                AUTO-TAG: {q.failedCount} FAILED
              </span>
              <button
                type="button"
                onClick={autoTagQueue.onRetryFailed}
                className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: "var(--ink-primary)" }}
              >
                <RotateCw className="w-2.5 h-2.5 stroke-[1.5]" />
                <span>RETRY</span>
              </button>
            </>
          )}
        </div>
      )}

      {activeJob && (
        <div
          className="px-3.5 py-2 border rounded-[3px] backdrop-blur-xl flex items-center gap-3 font-mono-tech text-[10.5px] max-w-[420px]"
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
      )}
    </div>
  );
}
