import { useCallback, useEffect, useRef, useState } from "react";
import { GitBranch, Lock, LockOpen, Package, X } from "lucide-react";
import { FocusStatusPill } from "../../modules/focus";
import {
  GitStatusPopover,
  type GitStatusDto,
} from "../../modules/git";
import {
  PackageRunnerPopover,
  type PackageManagerId,
  type PackageProjectStatusDto,
} from "../../modules/package-runner";
import { VpnStatusPill, type VpnRuntimeStatus } from "../../modules/vpn";
import { NotificationToasts } from "./NotificationToasts";

interface StatusBarProps {
  sidebarCollapsed?: boolean;
  focusEnabled?: boolean;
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
  pkgEnabled?: boolean;
  pkgStatus?: PackageProjectStatusDto | null;
  onRunPackageScript?: (script: string, overridePm?: PackageManagerId) => Promise<void>;
  onInstallPackageDeps?: (overridePm?: PackageManagerId) => Promise<void>;
  onRefreshPackageStatus?: () => Promise<void>;
  vaultEnabled?: boolean;
  vaultUnlocked?: boolean;
  onOpenVault?: () => void;
  onLockVault?: () => void;
  vpnEnabled?: boolean;
  vpnStatus?: VpnRuntimeStatus | null;
  onOpenVpn?: () => void;
  onDisconnectVpn?: () => void;
  bottomOffset?: boolean;
}

type BottomPanelId = "git" | "pkg" | null;

const PANEL_HEIGHT_STORAGE_KEY = "atelier:bottom-panel-height";
const DEFAULT_PANEL_HEIGHT = 300;
const MIN_PANEL_HEIGHT = 150;

function readInitialPanelHeight(): number {
  try {
    const raw = window.localStorage.getItem(PANEL_HEIGHT_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= MIN_PANEL_HEIGHT) {
      return Math.min(parsed, Math.floor(window.innerHeight * 0.7));
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PANEL_HEIGHT;
}

/** VS Code-style docked bottom status bar aligned to the right of the sidebar, with a resizable full-width drawer for Git & Package Runner. */
export function StatusBar({
  sidebarCollapsed = false,
  focusEnabled = false,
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
  pkgEnabled = false,
  pkgStatus,
  onRunPackageScript,
  onInstallPackageDeps,
  onRefreshPackageStatus,
  vaultEnabled = false,
  vaultUnlocked,
  onOpenVault,
  onLockVault,
  vpnEnabled = false,
  vpnStatus,
  onOpenVpn,
  onDisconnectVpn,
  bottomOffset = false,
}: StatusBarProps) {
  const [openPanel, setOpenPanel] = useState<BottomPanelId>(null);
  const [panelHeight, setPanelHeight] = useState<number>(readInitialPanelHeight);
  const [resizing, setResizing] = useState(false);
  const dragStartRef = useRef<{ y: number; height: number } | null>(null);

  const showPkgPill = Boolean(pkgEnabled && pkgStatus?.isProject);
  const gitDirtyCount =
    (gitStatus?.stagedCount ?? 0) +
    (gitStatus?.modifiedCount ?? 0) +
    (gitStatus?.untrackedCount ?? 0);

  const showGitPill = Boolean(gitEnabled && gitStatus?.isRepo && onOpenGit);
  const gitNeedsAttention =
    gitDirtyCount > 0 ||
    (gitStatus?.ahead ?? 0) > 0 ||
    (gitStatus?.behind ?? 0) > 0;

  const canShowGitPanel = Boolean(
    openPanel === "git" &&
      showGitPill &&
      gitStatus &&
      onCheckGitRemote &&
      onPushGit &&
      onOpenGitIgnore &&
      onOpenGitConfig
  );
  const canShowPkgPanel = Boolean(
    openPanel === "pkg" &&
      showPkgPill &&
      pkgStatus &&
      onRunPackageScript &&
      onInstallPackageDeps &&
      onRefreshPackageStatus
  );
  const panelVisible = canShowGitPanel || canShowPkgPanel;
  const occupiedHeightPx = panelVisible ? panelHeight + 24 : 24;

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--status-bar-height",
      `${occupiedHeightPx}px`
    );
    return () => {
      document.documentElement.style.setProperty("--status-bar-height", "0px");
    };
  }, [occupiedHeightPx]);

  useEffect(() => {
    if (!panelVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpenPanel(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [panelVisible]);

  const handleResizeStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      dragStartRef.current = { y: e.clientY, height: panelHeight };
      setResizing(true);

      const onMove = (ev: PointerEvent) => {
        if (!dragStartRef.current) return;
        const delta = dragStartRef.current.y - ev.clientY;
        const maxH = Math.max(MIN_PANEL_HEIGHT, Math.floor(window.innerHeight * 0.65));
        const next = Math.min(maxH, Math.max(MIN_PANEL_HEIGHT, dragStartRef.current.height + delta));
        setPanelHeight(next);
      };

      const onUp = () => {
        setResizing(false);
        dragStartRef.current = null;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setPanelHeight((finalH) => {
          try {
            window.localStorage.setItem(PANEL_HEIGHT_STORAGE_KEY, String(finalH));
          } catch {
            // ignore storage errors
          }
          return finalH;
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [panelHeight]
  );

  const handleResetHeight = useCallback(() => {
    setPanelHeight(DEFAULT_PANEL_HEIGHT);
    try {
      window.localStorage.setItem(PANEL_HEIGHT_STORAGE_KEY, String(DEFAULT_PANEL_HEIGHT));
    } catch {
      // ignore storage errors
    }
  }, []);

  const toastBottomPx = panelVisible ? panelHeight + 36 : bottomOffset ? 56 : 36;

  return (
    <>
      {/* Floating notification toasts above the bottom bar / drawer */}
      <div
        className={`fixed right-5 z-40 flex flex-col items-end gap-2 pointer-events-none [&>*]:pointer-events-auto ${
          resizing ? "" : "transition-[bottom] duration-200"
        }`}
        style={{ bottom: toastBottomPx }}
      >
        <NotificationToasts />
      </div>

      {/* Docked bottom bar + resizable drawer aligned to the right of the sidebar */}
      <footer
        className="fixed bottom-0 right-0 z-40 border-t flex flex-col select-none backdrop-blur-xl font-mono-tech text-[10px] transition-[left] duration-200 ease-out"
        style={{
          left: sidebarCollapsed ? 46 : 196,
          backgroundColor: "var(--bg-glass)",
          borderColor: resizing ? "var(--accent)" : "var(--rule)",
          color: "var(--ink-secondary)",
        }}
      >
        {/* Expandable resizable panel drawer */}
        {panelVisible && (
          <div
            className="relative border-b flex flex-col"
            style={{
              height: panelHeight,
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            {/* Drag handle on top edge */}
            <div
              onPointerDown={handleResizeStart}
              onDoubleClick={handleResetHeight}
              title="Drag to resize panel · Double-click to reset"
              className="absolute -top-[3px] left-0 right-0 h-[6px] cursor-ns-resize z-50 group flex items-center justify-center"
            >
              <div
                className="w-full h-[2px] transition-colors"
                style={{
                  backgroundColor: resizing ? "var(--accent)" : "transparent",
                }}
              />
            </div>

            {/* VS Code-style panel header with tabs */}
            <div
              className="h-[34px] px-4 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center gap-5 h-full">
                {showGitPill && onCheckGitRemote && onPushGit && onOpenGitIgnore && onOpenGitConfig && (
                  <button
                    type="button"
                    onClick={() => setOpenPanel("git")}
                    className="h-full flex items-center gap-1.5 text-[10px] uppercase tracking-[0.07em] border-b-[1.5px] cursor-pointer transition-colors"
                    style={{
                      borderColor: openPanel === "git" ? "var(--accent)" : "transparent",
                      color: openPanel === "git" ? "var(--ink-primary)" : "var(--ink-muted)",
                    }}
                  >
                    <span>Git</span>
                    {gitDirtyCount > 0 && (
                      <span
                        className="px-1.5 py-[1px] rounded-full text-[9px]"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        {gitDirtyCount}
                      </span>
                    )}
                  </button>
                )}
                {showPkgPill && onRunPackageScript && onInstallPackageDeps && onRefreshPackageStatus && (
                  <button
                    type="button"
                    onClick={() => setOpenPanel("pkg")}
                    className="h-full flex items-center gap-1.5 text-[10px] uppercase tracking-[0.07em] border-b-[1.5px] cursor-pointer transition-colors"
                    style={{
                      borderColor: openPanel === "pkg" ? "var(--accent)" : "transparent",
                      color: openPanel === "pkg" ? "var(--ink-primary)" : "var(--ink-muted)",
                    }}
                  >
                    <span>Package Runner</span>
                    {pkgStatus?.scripts && pkgStatus.scripts.length > 0 && (
                      <span
                        className="px-1.5 py-[1px] rounded-full text-[9px]"
                        style={{
                          backgroundColor: "var(--bg-active)",
                          color: "var(--ink-muted)",
                        }}
                      >
                        {pkgStatus.scripts.length}
                      </span>
                    )}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setOpenPanel(null)}
                  className="p-1 rounded-[3px] hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                  title="Close panel (Esc)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Panel body */}
            <div className="flex-1 min-h-0 overflow-hidden w-full flex">
              {canShowGitPanel && gitStatus && onCheckGitRemote && onPushGit && onOpenGitIgnore && onOpenGitConfig && (
                <GitStatusPopover
                  embedded
                  status={gitStatus}
                  workspaceName={gitWorkspaceName}
                  onClose={() => setOpenPanel(null)}
                  onCheckRemote={onCheckGitRemote}
                  onPush={onPushGit}
                  onOpenCommit={onOpenGitCommit}
                  onOpenRemote={onOpenGitRemote}
                  onOpenHistory={() => onOpenGit?.()}
                  onOpenGitIgnore={onOpenGitIgnore}
                  onOpenGitConfig={onOpenGitConfig}
                />
              )}
              {canShowPkgPanel && pkgStatus && onRunPackageScript && onInstallPackageDeps && onRefreshPackageStatus && (
                <PackageRunnerPopover
                  embedded
                  status={pkgStatus}
                  onClose={() => setOpenPanel(null)}
                  onRunScript={onRunPackageScript}
                  onInstall={onInstallPackageDeps}
                  onRefresh={onRefreshPackageStatus}
                />
              )}
            </div>
          </div>
        )}

        {/* Always-visible 24px status strip */}
        <div className="h-[24px] px-2 flex items-center justify-between gap-2 shrink-0">
          {/* Left group: Repo / Project context (Git, Package Runner) */}
          <div className="flex items-center gap-0.5 min-w-0 h-full">
            {showGitPill && gitStatus && (
              <button
                type="button"
                onClick={() => {
                  if (onCheckGitRemote && onPushGit && onOpenGitIgnore && onOpenGitConfig) {
                    setOpenPanel((cur) => (cur === "git" ? null : "git"));
                  } else {
                    onOpenGit?.();
                  }
                }}
                className="h-full px-2 flex items-center gap-1.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  backgroundColor: openPanel === "git" ? "var(--bg-active)" : undefined,
                  color: gitNeedsAttention ? "var(--ink-primary)" : "var(--ink-secondary)",
                }}
                title="Toggle Git panel (PLG.26)"
              >
                <GitBranch className="w-3 h-3 stroke-[1.5]" style={{ color: "var(--accent)" }} />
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
            )}

            {showPkgPill && pkgStatus && (
              <button
                type="button"
                onClick={() => setOpenPanel((cur) => (cur === "pkg" ? null : "pkg"))}
                className="h-full px-2 flex items-center gap-1.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  backgroundColor: openPanel === "pkg" ? "var(--bg-active)" : undefined,
                  color: pkgStatus.missingNodeModules ? "#d97706" : "var(--ink-secondary)",
                }}
                title="Toggle Package Runner panel (PLG.36)"
              >
                <Package
                  className="w-3 h-3 stroke-[1.5]"
                  style={{ color: pkgStatus.missingNodeModules ? "#d97706" : "var(--accent)" }}
                />
                <span style={{ color: "var(--ink-muted)" }}>{pkgStatus.projectName}</span>
                <span className="uppercase" style={{ color: "var(--ink-primary)" }}>
                  {pkgStatus.packageManager || "npm"}
                </span>
                {pkgStatus.missingNodeModules && (
                  <span
                    className="px-1 rounded-[2px] text-[9px]"
                    style={{
                      backgroundColor: "rgba(217, 119, 6, 0.14)",
                      color: "#d97706",
                    }}
                  >
                    NO MODULES
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Right group: App / Session status (VPN, Vault, Focus) */}
          <div className="flex items-center gap-1.5 shrink-0 h-full">
            {vpnEnabled && vpnStatus && onOpenVpn && onDisconnectVpn && (
              <div className="flex items-center h-full scale-[0.9] origin-right">
                <VpnStatusPill
                  status={vpnStatus}
                  onOpenVpn={onOpenVpn}
                  onDisconnect={onDisconnectVpn}
                />
              </div>
            )}

            {vaultEnabled && vaultUnlocked && onLockVault && (
              <div className="flex items-center gap-1.5 h-full px-1.5">
                <button
                  type="button"
                  onClick={onOpenVault}
                  className="flex items-center gap-1 hover:opacity-80 cursor-pointer"
                  title="Open Vault"
                >
                  <LockOpen className="w-3 h-3 stroke-[1.5]" style={{ color: "var(--accent)" }} />
                  <span style={{ color: "var(--ink-primary)" }}>VAULT</span>
                </button>
                <button
                  type="button"
                  onClick={onLockVault}
                  className="h-4 px-1 rounded-[2px] flex items-center gap-0.5 hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--accent)" }}
                  title="Lock Vault (Ctrl+Shift+L)"
                >
                  <Lock className="w-2.5 h-2.5 stroke-[1.6]" />
                  <span>LOCK</span>
                </button>
              </div>
            )}

            {focusEnabled && onOpenFocus && (
              <div className="flex items-center h-full scale-[0.9] origin-right">
                <FocusStatusPill hideWhenActive={focusTabActive} onOpenFocus={onOpenFocus} />
              </div>
            )}
          </div>
        </div>
      </footer>
    </>
  );
}
