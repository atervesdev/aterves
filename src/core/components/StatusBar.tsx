import { useState } from "react";
import { GitBranch, Lock, LockOpen } from "lucide-react";
import { FocusStatusPill } from "../../modules/focus";
import {
  GitStatusPopover,
  type GitStatusDto,
} from "../../modules/git";
import { VpnStatusPill, type VpnRuntimeStatus } from "../../modules/vpn";
import { NotificationToasts } from "./NotificationToasts";

interface StatusBarProps {
  focusTabActive?: boolean;
  onOpenFocus?: () => void;
  gitEnabled?: boolean;
  gitStatus?: GitStatusDto | null;
  gitWorkspaceName?: string;
  onOpenGit?: () => void;
  onCheckGitRemote?: () => Promise<void>;
  onPushGit?: (setUpstream: boolean) => Promise<void>;
  onOpenGitCommit?: () => void;
  onOpenGitRemote?: () => void;
  onOpenGitIgnore?: () => void;
  onOpenGitConfig?: () => void;
  vaultUnlocked?: boolean;
  onOpenVault?: () => void;
  onLockVault?: () => void;
  vpnStatus?: VpnRuntimeStatus | null;
  onOpenVpn?: () => void;
  onDisconnectVpn?: () => void;
  bottomOffset?: boolean;
}

/** Floating status dock: centralized notification toasts, live background jobs, Focus timer, Git, Vault, and VPN pills. */
export function StatusBar({
  focusTabActive,
  onOpenFocus,
  gitEnabled = false,
  gitStatus,
  gitWorkspaceName = "",
  onOpenGit,
  onCheckGitRemote,
  onPushGit,
  onOpenGitCommit,
  onOpenGitRemote,
  onOpenGitIgnore,
  onOpenGitConfig,
  vaultUnlocked,
  onOpenVault,
  onLockVault,
  vpnStatus,
  onOpenVpn,
  onDisconnectVpn,
  bottomOffset = false,
}: StatusBarProps) {
  const [gitMenuOpen, setGitMenuOpen] = useState(false);

  const gitDirtyCount =
    (gitStatus?.stagedCount ?? 0) +
    (gitStatus?.modifiedCount ?? 0) +
    (gitStatus?.untrackedCount ?? 0);

  const showGitPill = Boolean(gitEnabled && gitStatus?.isRepo && onOpenGit);
  const gitNeedsAttention =
    gitDirtyCount > 0 ||
    (gitStatus?.ahead ?? 0) > 0 ||
    (gitStatus?.behind ?? 0) > 0;

  return (
    <div
      className={`fixed ${bottomOffset ? "bottom-10" : "bottom-4"} right-5 z-40 flex flex-col items-end gap-2 pointer-events-none [&>*]:pointer-events-auto`}
    >
      <NotificationToasts />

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
      {showGitPill && gitStatus && (
        <div className="relative flex flex-col items-end">
          {gitMenuOpen && onCheckGitRemote && onPushGit && onOpenGitIgnore && onOpenGitConfig && (
            <div className="mb-1.5">
              <GitStatusPopover
                status={gitStatus}
                workspaceName={gitWorkspaceName}
                onClose={() => setGitMenuOpen(false)}
                onCheckRemote={onCheckGitRemote}
                onPush={onPushGit}
                onOpenCommit={onOpenGitCommit}
                onOpenRemote={onOpenGitRemote}
                onOpenHistory={() => onOpenGit?.()}
                onOpenGitIgnore={onOpenGitIgnore}
                onOpenGitConfig={onOpenGitConfig}
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (onCheckGitRemote && onPushGit && onOpenGitIgnore && onOpenGitConfig) {
                setGitMenuOpen((v) => !v);
              } else {
                onOpenGit?.();
              }
            }}
            className="px-2.5 py-1 border rounded-[3px] backdrop-blur-xl flex items-center gap-2 font-mono-tech text-[10px] hover:border-[var(--accent)] transition-colors cursor-pointer"
            style={{
              backgroundColor: "var(--bg-glass)",
              borderColor: gitMenuOpen
                ? "var(--accent)"
                : gitNeedsAttention
                ? "var(--rule-strong)"
                : "var(--rule)",
              color: "var(--ink-secondary)",
            }}
            title="Git Menu (PLG.26)"
          >
            <GitBranch className="w-3 h-3 stroke-[1.45]" style={{ color: "var(--accent)" }} />
            {gitStatus.repoRoot && (
              <span style={{ color: "var(--ink-muted)" }}>
                {gitStatus.repoRoot.split("/").pop()}
              </span>
            )}
            <span style={{ color: "var(--ink-primary)" }}>{gitStatus.branch || "HEAD"}</span>
            {gitDirtyCount > 0 && (
              <span style={{ color: "var(--accent)" }}>*{gitDirtyCount}</span>
            )}
            {gitStatus.ahead > 0 && <span>↑{gitStatus.ahead}</span>}
            {gitStatus.behind > 0 && <span>↓{gitStatus.behind}</span>}
            {gitStatus.syncState === "synced" && gitStatus.lastCheckedUnix !== null && (
              <span style={{ color: "#22a06b" }}>✓</span>
            )}
          </button>
        </div>
      )}
      {onOpenFocus && (
        <FocusStatusPill hideWhenActive={focusTabActive} onOpenFocus={onOpenFocus} />
      )}
    </div>
  );
}
