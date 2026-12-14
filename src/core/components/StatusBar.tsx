import { GitBranch, Lock, LockOpen } from "lucide-react";
import { FocusStatusPill } from "../../modules/focus";
import type { GitStatusDto } from "../../modules/git";
import { VpnStatusPill, type VpnRuntimeStatus } from "../../modules/vpn";
import { NotificationToasts } from "./NotificationToasts";

interface StatusBarProps {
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

/** Floating status dock: centralized notification toasts, live background jobs, Focus timer, Git, Vault, and VPN pills. */
export function StatusBar({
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
    </div>
  );
}
