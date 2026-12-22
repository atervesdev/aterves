import { useCallback, useEffect, useState } from "react";
import { Archive, GitBranch, GitCommit, RefreshCw, Upload } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { notifyError, notifyInfo, notifySuccess } from "../../core/notifications";
import { Button, SegmentedButton } from "../../core/ui";
import {
  getGitCommitDiff,
  getGitDiff,
  getGitLog,
  getGitStashDiff,
  getGitStatus,
  gitCheckRemote,
  gitPush,
  listGitStashes,
  type GitCommitDto,
  type GitStashDto,
  type GitStatusDto,
} from "./api";

interface GitPaneProps {
  t: Dictionary;
  workspaceId: string;
  workspaceName: string;
  relDir?: string;
  onOpenRelPath: (relPath: string) => void;
  onStatusChange?: (status: GitStatusDto) => void;
}

function DiffCodeView({ diff, emptyText = "NO DIFF CONTENT" }: { diff: string; emptyText?: string }) {
  if (!diff.trim()) {
    return (
      <div className="p-6 text-center font-mono-tech text-[11px]" style={{ color: "var(--ink-faint)" }}>
        {emptyText}
      </div>
    );
  }
  return (
    <div className="font-mono-tech text-[11.5px] leading-[1.6] overflow-auto h-full">
      {diff.split("\n").map((line, i) => {
        const isAdd = line.startsWith("+") && !line.startsWith("+++");
        const isDel = line.startsWith("-") && !line.startsWith("---");
        const isHunk = line.startsWith("@@");
        return (
          <div
            key={i}
            className="px-3 whitespace-pre"
            style={{
              backgroundColor: isAdd
                ? "rgba(34, 160, 107, 0.12)"
                : isDel
                ? "rgba(217, 56, 41, 0.12)"
                : isHunk
                ? "var(--bg-active)"
                : "transparent",
              color: isAdd
                ? "#22a06b"
                : isDel
                ? "var(--accent)"
                : isHunk
                ? "var(--ink-secondary)"
                : "var(--ink-primary)",
            }}
          >
            {line || " "}
          </div>
        );
      })}
    </div>
  );
}

export function GitPane({
  workspaceId,
  workspaceName,
  relDir,
  onOpenRelPath,
  onStatusChange,
}: GitPaneProps) {
  const [tab, setTab] = useState<"log" | "changes" | "stashes">("log");
  const [status, setStatus] = useState<GitStatusDto | null>(null);
  const [commits, setCommits] = useState<GitCommitDto[]>([]);
  const [selectedCommit, setSelectedCommit] = useState<string>("");
  const [commitDiff, setCommitDiff] = useState<string>("");
  const [stashes, setStashes] = useState<GitStashDto[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [stagedView, setStagedView] = useState(false);
  const [diffText, setDiffText] = useState("");
  const [selectedStash, setSelectedStash] = useState("");
  const [stashDiff, setStashDiff] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingRemote, setCheckingRemote] = useState(false);
  const [pushing, setPushing] = useState(false);

  const loadAll = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    try {
      const st = await getGitStatus(workspaceId, relDir);
      setStatus(st);
      onStatusChange?.(st);
      if (st.isRepo) {
        const [lg, sh] = await Promise.all([
          getGitLog(workspaceId, 60, relDir),
          listGitStashes(workspaceId, relDir),
        ]);
        setCommits(lg);
        setStashes(sh);
        if (lg.length > 0 && !selectedCommit) {
          setSelectedCommit(lg[0].hash);
        }
        if (st.files.length > 0 && !selectedFile) {
          setSelectedFile(st.files[0].relPath);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [workspaceId, relDir, onStatusChange]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!status?.isRepo || tab !== "log" || !selectedCommit) return;
    void getGitCommitDiff(workspaceId, selectedCommit, relDir)
      .then(setCommitDiff)
      .catch(() => setCommitDiff(""));
  }, [workspaceId, relDir, status?.isRepo, tab, selectedCommit]);

  useEffect(() => {
    if (!status?.isRepo || tab !== "changes") return;
    void getGitDiff(workspaceId, selectedFile || undefined, stagedView, relDir)
      .then(setDiffText)
      .catch(() => setDiffText(""));
  }, [workspaceId, relDir, status?.isRepo, tab, selectedFile, stagedView]);

  useEffect(() => {
    if (!status?.isRepo || tab !== "stashes" || !selectedStash) return;
    void getGitStashDiff(workspaceId, selectedStash, relDir)
      .then(setStashDiff)
      .catch(() => setStashDiff(""));
  }, [workspaceId, relDir, status?.isRepo, tab, selectedStash]);

  const handleCheckRemote = async () => {
    if (!workspaceId || checkingRemote || pushing) return;
    setCheckingRemote(true);
    try {
      const st = await gitCheckRemote(workspaceId, relDir);
      setStatus(st);
      onStatusChange?.(st);
      const msg =
        st.syncState === "synced"
          ? "Up to date with remote"
          : st.syncState === "ahead"
          ? `Ahead by ${st.ahead} commit${st.ahead === 1 ? "" : "s"}`
          : st.syncState === "behind"
          ? `Behind by ${st.behind} commit${st.behind === 1 ? "" : "s"}`
          : st.syncState === "diverged"
          ? `Diverged (↑${st.ahead} ↓${st.behind})`
          : st.syncState === "no_upstream"
          ? "No upstream branch set"
          : "No remote configured";
      notifyInfo(`Remote checked · ${st.branch || "HEAD"}`, {
        category: "system",
        source: "Git",
        workspaceId,
        message: msg,
      });
    } catch (err) {
      notifyError("Remote check failed", err, {
        category: "system",
        source: "Git",
        workspaceId,
      });
    } finally {
      setCheckingRemote(false);
    }
  };

  const handlePush = async () => {
    if (!workspaceId || !status?.hasRemote || pushing || checkingRemote) return;
    const needsUpstream = !status.upstream;
    setPushing(true);
    try {
      const res = await gitPush(workspaceId, needsUpstream, relDir);
      setStatus(res.status);
      onStatusChange?.(res.status);
      notifySuccess("Pushed to remote", {
        category: "system",
        source: "Git",
        workspaceId,
        message: res.output,
      });
    } catch (err) {
      notifyError("Git push failed", err, {
        category: "system",
        source: "Git",
        workspaceId,
      });
    } finally {
      setPushing(false);
    }
  };

  const dirtyTotal =
    (status?.stagedCount ?? 0) + (status?.modifiedCount ?? 0) + (status?.untrackedCount ?? 0);
  const needsUpstream = Boolean(status?.hasRemote && !status.upstream);
  const canPush = Boolean(status?.hasRemote && ((status?.ahead ?? 0) > 0 || needsUpstream));

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Header */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <GitBranch className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[12.5px] font-light truncate" style={{ color: "var(--ink-primary)" }}>
            Git · {status?.branch || workspaceName}
          </span>
          {status?.isRepo && (
            <span
              className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border shrink-0"
              style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            >
              {dirtyTotal} changed
              {status.ahead > 0 ? ` · ↑${status.ahead}` : ""}
              {status.behind > 0 ? ` · ↓${status.behind}` : ""}
            </span>
          )}
          <span className="font-mono-tech text-[9.5px] shrink-0" style={{ color: "var(--ink-faint)" }}>
            PLG.26 // 版管理
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {status?.isRepo && (
            <>
              <div className="flex items-center gap-1">
                <SegmentedButton active={tab === "log"} onClick={() => setTab("log")}>
                  <GitCommit className="w-3 h-3 mr-1 inline" />
                  History ({commits.length})
                </SegmentedButton>
                <SegmentedButton active={tab === "changes"} onClick={() => setTab("changes")}>
                  Changes ({status.files.length})
                </SegmentedButton>
                <SegmentedButton active={tab === "stashes"} onClick={() => setTab("stashes")}>
                  <Archive className="w-3 h-3 mr-1 inline" />
                  Stashes ({stashes.length})
                </SegmentedButton>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={checkingRemote || pushing || !status.hasRemote}
                onClick={() => void handleCheckRemote()}
                title="Run git fetch --prune"
              >
                <RefreshCw className={`w-3 h-3 mr-1 ${checkingRemote ? "animate-spin" : ""}`} />
                <span>{checkingRemote ? "Checking..." : "Check Remote"}</span>
              </Button>
              <Button
                variant={canPush ? "primary" : "outline"}
                size="sm"
                disabled={pushing || checkingRemote || !canPush}
                onClick={() => void handlePush()}
                title={needsUpstream ? "Push and set upstream branch" : "Push commits to remote"}
              >
                <Upload className={`w-3 h-3 mr-1 ${pushing ? "animate-pulse" : ""}`} />
                <span>{pushing ? "Pushing..." : needsUpstream ? "Push -u" : "Push"}</span>
              </Button>
            </>
          )}
          <Button variant="outline" size="sm" disabled={loading} onClick={() => void loadAll()}>
            <RefreshCw className={`w-3 h-3 mr-1 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {!status?.isRepo ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
          <GitBranch className="w-8 h-8 stroke-[1.1]" style={{ color: "var(--ink-faint)" }} />
          <div className="text-[13px] font-light" style={{ color: "var(--ink-primary)" }}>
            {status?.gitAvailable === false
              ? "Git binary not found in PATH"
              : "This workspace is not a Git repository"}
          </div>
        </div>
      ) : tab === "log" ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div
            className="w-[340px] shrink-0 border-r overflow-y-auto divide-y"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            {commits.map((c) => {
              const active = selectedCommit === c.hash;
              return (
                <button
                  key={c.hash}
                  type="button"
                  onClick={() => setSelectedCommit(c.hash)}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: active ? "var(--bg-active)" : "transparent",
                  }}
                >
                  <div className="flex items-center justify-between gap-2 font-mono-tech text-[10px]">
                    <span style={{ color: "var(--accent)" }}>{c.shortHash}</span>
                    <span style={{ color: "var(--ink-faint)" }}>{c.date}</span>
                  </div>
                  <div
                    className="text-[12px] font-light truncate mt-0.5"
                    style={{ color: active ? "var(--ink-primary)" : "var(--ink-secondary)" }}
                  >
                    {c.message}
                  </div>
                  <div
                    className="font-mono-tech text-[9.5px] truncate mt-0.5"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {c.author}
                  </div>
                </button>
              );
            })}
            {commits.length === 0 && (
              <div className="py-10 text-center font-mono-tech text-[10.5px]" style={{ color: "var(--ink-faint)" }}>
                NO COMMITS YET
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
            <DiffCodeView
              diff={commitDiff}
              emptyText={commits.length === 0 ? "NO COMMITS" : "SELECT A COMMIT TO INSPECT DIFF"}
            />
          </div>
        </div>
      ) : tab === "changes" ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div
            className="w-[290px] shrink-0 border-r flex flex-col min-h-0"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            <div className="p-2.5 border-b flex items-center justify-between gap-1" style={{ borderColor: "var(--rule)" }}>
              <SegmentedButton active={!stagedView} onClick={() => setStagedView(false)}>
                Working Tree
              </SegmentedButton>
              <SegmentedButton active={stagedView} onClick={() => setStagedView(true)}>
                Staged ({status.stagedCount})
              </SegmentedButton>
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              <button
                type="button"
                onClick={() => setSelectedFile("")}
                className="w-full px-2.5 py-1.5 rounded-[2px] text-left font-mono-tech text-[10.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  backgroundColor: selectedFile === "" ? "var(--bg-active)" : "transparent",
                  color: selectedFile === "" ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                ALL CHANGED FILES ({status.files.length})
              </button>
              {status.files.map((f) => {
                const active = selectedFile === f.relPath;
                return (
                  <div
                    key={f.relPath}
                    onClick={() => setSelectedFile(f.relPath)}
                    onDoubleClick={() => onOpenRelPath(f.relPath)}
                    className="px-2.5 py-1.5 rounded-[2px] flex items-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      backgroundColor: active ? "var(--bg-active)" : "transparent",
                    }}
                    title="Click to inspect diff · Double-click to open file"
                  >
                    <span
                      className="font-mono-tech text-[9.5px] w-4 text-center shrink-0"
                      style={{
                        color:
                          f.badge === "?"
                            ? "var(--ink-muted)"
                            : f.badge === "D"
                            ? "var(--accent)"
                            : "#22a06b",
                      }}
                    >
                      {f.badge}
                    </span>
                    <span
                      className="font-mono-tech text-[11px] truncate flex-1"
                      style={{ color: active ? "var(--ink-primary)" : "var(--ink-secondary)" }}
                    >
                      {f.relPath}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
            <DiffCodeView diff={diffText} />
          </div>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div
            className="w-[300px] shrink-0 border-r overflow-y-auto p-2 space-y-1"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            {stashes.map((s) => (
              <button
                key={s.stashRef}
                type="button"
                onClick={() => setSelectedStash(s.stashRef)}
                className="w-full p-2.5 rounded-[2px] text-left border hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: selectedStash === s.stashRef ? "var(--accent)" : "var(--rule)",
                  backgroundColor: selectedStash === s.stashRef ? "var(--bg-active)" : "transparent",
                }}
              >
                <div className="flex items-center justify-between font-mono-tech text-[10px]">
                  <span style={{ color: "var(--accent)" }}>{s.stashRef}</span>
                  <span style={{ color: "var(--ink-faint)" }}>{s.date}</span>
                </div>
                <div className="text-[11.5px] font-light truncate mt-1" style={{ color: "var(--ink-primary)" }}>
                  {s.message}
                </div>
              </button>
            ))}
            {stashes.length === 0 && (
              <div className="py-8 text-center font-mono-tech text-[10.5px]" style={{ color: "var(--ink-faint)" }}>
                NO STASHES
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
            <DiffCodeView diff={stashDiff} />
          </div>
        </div>
      )}
    </div>
  );
}
