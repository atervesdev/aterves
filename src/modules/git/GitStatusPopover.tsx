import { useEffect, useRef, useState } from "react";
import {
  FileX,
  GitBranch,
  GitCommit,
  History,
  Link2,
  RefreshCw,
  Settings,
  Upload,
} from "lucide-react";
import type { GitStatusDto, GitSyncState } from "./api";

interface GitStatusPopoverProps {
  status: GitStatusDto;
  workspaceName: string;
  embedded?: boolean;
  onClose: () => void;
  onCheckRemote: () => Promise<void>;
  onPush: (setUpstream: boolean) => Promise<void>;
  onOpenCommit?: () => void;
  onOpenRemote?: () => void;
  onOpenHistory: () => void;
  onOpenGitIgnore: () => void;
  onOpenGitConfig: () => void;
}

const SYNC_META: Record<GitSyncState, { label: string; color: string }> = {
  synced: { label: "SYNCED", color: "#22a06b" },
  ahead: { label: "AHEAD", color: "var(--accent)" },
  behind: { label: "BEHIND", color: "#d97706" },
  diverged: { label: "DIVERGED", color: "var(--accent)" },
  no_upstream: { label: "NO UPSTREAM", color: "var(--ink-muted)" },
  no_remote: { label: "NO REMOTE", color: "var(--ink-faint)" },
};

function formatLastChecked(unix: number | null): string {
  if (!unix) return "Not checked yet · click Check Remote";
  const secs = Math.max(0, Math.floor(Date.now() / 1000) - unix);
  if (secs < 10) return "Checked just now";
  if (secs < 60) return `Checked ${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `Checked ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `Checked ${hrs}h ago`;
}

export function GitStatusPopover({
  status,
  workspaceName,
  embedded = false,
  onClose,
  onCheckRemote,
  onPush,
  onOpenCommit,
  onOpenRemote,
  onOpenHistory,
  onOpenGitIgnore,
  onOpenGitConfig,
}: GitStatusPopoverProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [checking, setChecking] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (embedded) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [embedded, onClose]);

  const sync = SYNC_META[status.syncState] ?? SYNC_META.no_remote;
  const dirtyCount = status.stagedCount + status.modifiedCount + status.untrackedCount;
  const needsUpstream = status.hasRemote && !status.upstream;
  const canPush = status.hasRemote && (status.ahead > 0 || needsUpstream);

  const handleCheck = async () => {
    if (checking || pushing) return;
    setChecking(true);
    setError(null);
    try {
      await onCheckRemote();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking(false);
    }
  };

  const handlePush = async () => {
    if (pushing || checking || !canPush) return;
    setPushing(true);
    setError(null);
    try {
      await onPush(needsUpstream);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPushing(false);
    }
  };

  if (embedded) {
    return (
      <div ref={ref} className="w-full h-full select-none flex min-h-0">
        {/* Left column: Status summary, primary actions & quick links */}
        <div
          className="w-[290px] shrink-0 border-r flex flex-col justify-between p-4 gap-3 overflow-y-auto"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <GitBranch
                    className="w-3.5 h-3.5 stroke-[1.5] shrink-0"
                    style={{ color: "var(--accent)" }}
                  />
                  <span
                    className="font-mono-tech text-[11.5px] font-medium truncate"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {status.branch || "HEAD"}
                  </span>
                </div>
                <span
                  className="font-mono-tech text-[9px] px-1.5 py-[1px] rounded-[2px] border shrink-0"
                  style={{ borderColor: "var(--rule)", color: sync.color }}
                >
                  {sync.label}
                  {status.ahead > 0 ? ` ↑${status.ahead}` : ""}
                  {status.behind > 0 ? ` ↓${status.behind}` : ""}
                </span>
              </div>
              <div
                className="font-mono-tech text-[9.5px] truncate"
                style={{ color: "var(--ink-faint)" }}
              >
                {status.upstream || workspaceName}
              </div>
              {status.remoteUrl && (
                <div
                  className="font-mono-tech text-[9px] truncate flex items-center gap-1"
                  style={{ color: "var(--ink-muted)" }}
                  title={status.remoteUrl}
                >
                  <Link2 className="w-2.5 h-2.5 shrink-0" style={{ color: "var(--ink-faint)" }} />
                  <span className="truncate">{status.remoteUrl}</span>
                </div>
              )}
              <div
                className="font-mono-tech text-[9px]"
                style={{ color: "var(--ink-faint)" }}
              >
                {formatLastChecked(status.lastCheckedUnix)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {!status.hasRemote && onOpenRemote ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRemote();
                  }}
                  className="col-span-2 h-7 px-2.5 rounded-[2px] border flex items-center justify-center gap-1.5 font-mono-tech text-[10px] hover:opacity-90 cursor-pointer"
                  style={{
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  <Link2 className="w-3 h-3 stroke-[1.45]" />
                  <span>Configure Remote…</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={checking || pushing || !status.hasRemote}
                    onClick={() => void handleCheck()}
                    className="h-7 px-2 rounded-[2px] border flex items-center justify-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
                    style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
                  >
                    <RefreshCw className={`w-3 h-3 ${checking ? "animate-spin" : ""}`} />
                    <span>{checking ? "Checking…" : "Check"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={pushing || checking || !canPush}
                    onClick={() => void handlePush()}
                    className="h-7 px-2 rounded-[2px] border flex items-center justify-center gap-1.5 font-mono-tech text-[10px] hover:opacity-90 disabled:opacity-40 cursor-pointer"
                    style={{
                      borderColor: canPush ? "var(--accent)" : "var(--rule)",
                      backgroundColor: canPush ? "var(--accent-soft)" : "transparent",
                      color: canPush ? "var(--accent)" : "var(--ink-muted)",
                    }}
                  >
                    <Upload className={`w-3 h-3 ${pushing ? "animate-pulse" : ""}`} />
                    <span>{pushing ? "Pushing…" : needsUpstream ? "Push -u" : "Push"}</span>
                  </button>
                </>
              )}
              {dirtyCount > 0 && onOpenCommit && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCommit();
                  }}
                  className="col-span-2 h-7 px-2.5 rounded-[2px] border flex items-center justify-center gap-1.5 font-mono-tech text-[10px] hover:opacity-90 cursor-pointer"
                  style={{
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <GitCommit className="w-3 h-3 stroke-[1.6]" />
                  <span>Commit ({dirtyCount} uncommitted)…</span>
                </button>
              )}
            </div>

            {error && (
              <div
                className="px-2.5 py-1.5 rounded-[2px] border font-mono-tech text-[9.5px] break-words"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--accent)",
                  backgroundColor: "var(--accent-soft)",
                }}
              >
                {error}
              </div>
            )}
          </div>

          <div
            className="pt-2 border-t flex flex-col gap-0.5"
            style={{ borderColor: "var(--rule)" }}
          >
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenHistory();
              }}
              className="w-full px-2 py-1.5 rounded-[2px] flex items-center gap-2 text-left font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-primary)" }}
            >
              <History className="w-3 h-3 stroke-[1.4]" style={{ color: "var(--ink-muted)" }} />
              <span>Commit History…</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGitIgnore();
              }}
              className="w-full px-2 py-1.5 rounded-[2px] flex items-center gap-2 text-left font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-primary)" }}
            >
              <FileX className="w-3 h-3 stroke-[1.4]" style={{ color: "var(--ink-muted)" }} />
              <span>.gitignore Templates…</span>
            </button>
            {onOpenRemote && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRemote();
                }}
                className="w-full px-2 py-1.5 rounded-[2px] flex items-center gap-2 text-left font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                <Link2 className="w-3 h-3 stroke-[1.4]" style={{ color: "var(--ink-muted)" }} />
                <span>{status.hasRemote ? "Edit Remote URL…" : "Configure Remote…"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGitConfig();
              }}
              className="w-full px-2 py-1.5 rounded-[2px] flex items-center gap-2 text-left font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              <Settings className="w-3 h-3 stroke-[1.4]" style={{ color: "var(--ink-muted)" }} />
              <span>Global Git Config…</span>
            </button>
          </div>
        </div>

        {/* Right column: Working tree changes */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          <div
            className="px-4 py-2 border-b flex items-center justify-between shrink-0"
            style={{ borderColor: "var(--rule)" }}
          >
            <span
              className="font-mono-tech text-[10px] uppercase tracking-[0.06em]"
              style={{ color: "var(--ink-muted)" }}
            >
              Changes ({dirtyCount})
            </span>
            <div className="flex items-center gap-3 font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
              <span>Staged: {status.stagedCount}</span>
              <span>Modified: {status.modifiedCount}</span>
              <span>Untracked: {status.untrackedCount}</span>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto">
            {status.files.length === 0 ? (
              <div
                className="h-full flex items-center justify-center font-mono-tech text-[10.5px]"
                style={{ color: "var(--ink-faint)" }}
              >
                Working tree clean
              </div>
            ) : (
              <div>
                {status.files.map((f) => (
                  <div
                    key={f.relPath}
                    className="px-4 py-1.5 border-b flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: "var(--rule)" }}
                  >
                    <span
                      className="font-mono-tech text-[10.5px] truncate"
                      style={{ color: "var(--ink-primary)" }}
                      title={f.relPath}
                    >
                      {f.relPath}
                    </span>
                    <span
                      className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] shrink-0"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      {f.badge}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      role="menu"
      className="w-[272px] border rounded-[4px] backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.28)] overflow-hidden select-none"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor: "var(--rule-strong)",
      }}
    >
      {/* Header */}
      <div
        className="px-3 py-2.5 border-b space-y-1"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <GitBranch
              className="w-3.5 h-3.5 stroke-[1.5] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="font-mono-tech text-[11px] font-medium truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {status.branch || "HEAD"}
            </span>
          </div>
          <span
            className="font-mono-tech text-[9px] px-1.5 py-[1px] rounded-[2px] border shrink-0"
            style={{
              borderColor: "var(--rule)",
              color: sync.color,
            }}
          >
            {sync.label}
            {status.ahead > 0 ? ` ↑${status.ahead}` : ""}
            {status.behind > 0 ? ` ↓${status.behind}` : ""}
          </span>
        </div>

        <div
          className="font-mono-tech text-[9.5px] truncate flex items-center justify-between gap-2"
          style={{ color: "var(--ink-faint)" }}
        >
          <span className="truncate">
            {status.upstream || workspaceName}
          </span>
          {dirtyCount > 0 && (
            <span style={{ color: "var(--accent)" }}>
              {dirtyCount} dirty
            </span>
          )}
        </div>

        <div
          className="font-mono-tech text-[9px]"
          style={{ color: "var(--ink-faint)" }}
        >
          {formatLastChecked(status.lastCheckedUnix)}
        </div>
      </div>

      {/* Primary Remote Actions */}
      <div
        className="p-1.5 grid grid-cols-2 gap-1.5 border-b"
        style={{ borderColor: "var(--rule)" }}
      >
        {!status.hasRemote && onOpenRemote ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenRemote();
            }}
            className="col-span-2 h-7 px-2 rounded-[2px] border flex items-center justify-center gap-1.5 font-mono-tech text-[10px] hover:opacity-90 cursor-pointer transition-colors"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            <Link2 className="w-3 h-3 stroke-[1.45]" />
            <span>Configure Remote (origin)…</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={checking || pushing || !status.hasRemote}
              onClick={() => void handleCheck()}
              className="h-7 px-2 rounded-[2px] border flex items-center justify-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer transition-colors"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
              title={
                status.hasRemote
                  ? "Run git fetch --prune to check ahead/behind status"
                  : "No remote configured"
              }
            >
              <RefreshCw className={`w-3 h-3 stroke-[1.45] ${checking ? "animate-spin" : ""}`} />
              <span>{checking ? "Checking..." : "Check Remote"}</span>
            </button>

            <button
              type="button"
              disabled={pushing || checking || !canPush}
              onClick={() => void handlePush()}
              className="h-7 px-2 rounded-[2px] border flex items-center justify-center gap-1.5 font-mono-tech text-[10px] hover:opacity-90 disabled:opacity-40 cursor-pointer transition-colors"
              style={{
                borderColor: canPush ? "var(--accent)" : "var(--rule)",
                backgroundColor: canPush ? "var(--accent-soft)" : "transparent",
                color: canPush ? "var(--accent)" : "var(--ink-muted)",
              }}
              title={
                !status.hasRemote
                  ? "No remote configured"
                  : needsUpstream
                  ? "Push and set upstream (git push -u origin HEAD)"
                  : status.ahead > 0
                  ? `Push ${status.ahead} commit(s) to remote`
                  : "Nothing to push"
              }
            >
              <Upload className={`w-3 h-3 stroke-[1.45] ${pushing ? "animate-pulse" : ""}`} />
              <span>
                {pushing ? "Pushing..." : needsUpstream ? "Push -u" : "Push"}
              </span>
            </button>
          </>
        )}
      </div>

      {dirtyCount > 0 && onOpenCommit && (
        <div className="px-1.5 pt-1.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCommit();
            }}
            className="w-full h-7 px-2.5 rounded-[2px] border flex items-center justify-center gap-1.5 font-mono-tech text-[10px] hover:opacity-90 cursor-pointer transition-colors"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <GitCommit className="w-3 h-3 stroke-[1.6]" />
            <span>Commit ({dirtyCount} uncommitted)…</span>
          </button>
        </div>
      )}

      {error && (
        <div
          className="px-3 py-2 border-b font-mono-tech text-[9.5px] leading-snug break-words"
          style={{
            borderColor: "var(--rule)",
            color: "var(--accent)",
            backgroundColor: "var(--accent-soft)",
          }}
        >
          {error}
        </div>
      )}

      {/* Menu Links */}
      <div className="py-1">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onOpenHistory();
          }}
          className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-primary)" }}
        >
          <History className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--ink-muted)" }} />
          <span>Commit History…</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onOpenGitIgnore();
          }}
          className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-primary)" }}
        >
          <FileX className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--ink-muted)" }} />
          <span>.gitignore Templates…</span>
        </button>

        <div className="my-1 mx-2 border-t" style={{ borderColor: "var(--rule)" }} />

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onOpenGitConfig();
          }}
          className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
        >
          <Settings className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--ink-muted)" }} />
          <span>Global Git Config…</span>
        </button>
      </div>
    </div>
  );
}
