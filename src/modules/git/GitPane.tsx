import { useCallback, useEffect, useState } from "react";
import { Archive, GitBranch, GitCommit, RefreshCw } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { Button, SegmentedButton } from "../../core/ui";
import {
  getGitDiff,
  getGitLog,
  getGitStashDiff,
  getGitStatus,
  listGitStashes,
  type GitCommitDto,
  type GitStashDto,
  type GitStatusDto,
} from "./api";

interface GitPaneProps {
  t: Dictionary;
  workspaceId: string;
  workspaceName: string;
  onOpenRelPath: (relPath: string) => void;
}

function DiffCodeView({ diff }: { diff: string }) {
  if (!diff.trim()) {
    return (
      <div className="p-6 text-center font-mono-tech text-[11px]" style={{ color: "var(--ink-faint)" }}>
        NO DIFF CONTENT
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

export function GitPane({ workspaceId, workspaceName, onOpenRelPath }: GitPaneProps) {
  const [tab, setTab] = useState<"changes" | "log" | "stashes">("changes");
  const [status, setStatus] = useState<GitStatusDto | null>(null);
  const [commits, setCommits] = useState<GitCommitDto[]>([]);
  const [stashes, setStashes] = useState<GitStashDto[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [stagedView, setStagedView] = useState(false);
  const [diffText, setDiffText] = useState("");
  const [selectedStash, setSelectedStash] = useState("");
  const [stashDiff, setStashDiff] = useState("");
  const [loading, setLoading] = useState(false);

  const loadAll = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    try {
      const st = await getGitStatus(workspaceId);
      setStatus(st);
      if (st.isRepo) {
        const [lg, sh] = await Promise.all([
          getGitLog(workspaceId, 40),
          listGitStashes(workspaceId),
        ]);
        setCommits(lg);
        setStashes(sh);
        if (st.files.length > 0 && !selectedFile) {
          setSelectedFile(st.files[0].relPath);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!status?.isRepo || tab !== "changes") return;
    void getGitDiff(workspaceId, selectedFile || undefined, stagedView)
      .then(setDiffText)
      .catch(() => setDiffText(""));
  }, [workspaceId, status?.isRepo, tab, selectedFile, stagedView]);

  useEffect(() => {
    if (!status?.isRepo || tab !== "stashes" || !selectedStash) return;
    void getGitStashDiff(workspaceId, selectedStash)
      .then(setStashDiff)
      .catch(() => setStashDiff(""));
  }, [workspaceId, status?.isRepo, tab, selectedStash]);

  const dirtyTotal =
    (status?.stagedCount ?? 0) + (status?.modifiedCount ?? 0) + (status?.untrackedCount ?? 0);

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
              className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border"
              style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            >
              {dirtyTotal} changed
              {status.ahead > 0 ? ` · ↑${status.ahead}` : ""}
              {status.behind > 0 ? ` · ↓${status.behind}` : ""}
            </span>
          )}
          <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
            PLG.26 // 版管理
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <SegmentedButton active={tab === "changes"} onClick={() => setTab("changes")}>
              Changes ({status?.files.length ?? 0})
            </SegmentedButton>
            <SegmentedButton active={tab === "log"} onClick={() => setTab("log")}>
              <GitCommit className="w-3 h-3 mr-1 inline" />
              History
            </SegmentedButton>
            <SegmentedButton active={tab === "stashes"} onClick={() => setTab("stashes")}>
              <Archive className="w-3 h-3 mr-1 inline" />
              Stashes ({stashes.length})
            </SegmentedButton>
          </div>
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
      ) : tab === "log" ? (
        <div className="flex-1 overflow-y-auto p-4">
          <div className="max-w-4xl mx-auto border rounded-[2px] divide-y" style={{ borderColor: "var(--rule)" }}>
            {commits.map((c) => (
              <div
                key={c.hash}
                className="px-4 py-2.5 flex items-center gap-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <span className="font-mono-tech text-[10.5px] shrink-0" style={{ color: "var(--accent)" }}>
                  {c.shortHash}
                </span>
                <span className="text-[12.5px] font-light flex-1 truncate" style={{ color: "var(--ink-primary)" }}>
                  {c.message}
                </span>
                <span className="font-mono-tech text-[10px] shrink-0" style={{ color: "var(--ink-muted)" }}>
                  {c.author}
                </span>
                <span className="font-mono-tech text-[10px] shrink-0" style={{ color: "var(--ink-faint)" }}>
                  {c.date}
                </span>
              </div>
            ))}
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
