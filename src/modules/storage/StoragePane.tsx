import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Copy,
  Flame,
  FolderOpen,
  HardDrive,
  RefreshCw,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { Button, SegmentedButton } from "../../core/ui";
import { flickToAshtray } from "../ashtray/api";
import {
  analyzeWorkspaceStorage,
  findWorkspaceDuplicates,
  type DuplicateGroup,
  type StorageAnalysis,
} from "./api";

interface StoragePaneProps {
  t: Dictionary;
  workspaceId: string;
  workspaceName: string;
  onOpenRelPath: (relPath: string) => void;
  onNavigateDir: (relDir: string) => void;
  onRefreshWorkspace: () => Promise<void>;
}

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function StoragePane({
  workspaceId,
  workspaceName,
  onOpenRelPath,
  onNavigateDir,
  onRefreshWorkspace,
}: StoragePaneProps) {
  const [tab, setTab] = useState<"breakdown" | "duplicates">("breakdown");
  const [includeIgnored, setIncludeIgnored] = useState(false);
  const [analysis, setAnalysis] = useState<StorageAnalysis | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateGroup[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyHash, setBusyHash] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const runAnalysis = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await analyzeWorkspaceStorage(workspaceId, includeIgnored);
      setAnalysis(res);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, includeIgnored]);

  const runDuplicates = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await findWorkspaceDuplicates(workspaceId, 1024, includeIgnored);
      setDuplicates(res);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, includeIgnored]);

  useEffect(() => {
    if (tab === "breakdown") {
      void runAnalysis();
    } else if (duplicates === null) {
      void runDuplicates();
    }
  }, [tab, runAnalysis, runDuplicates]);

  const totalWasted = useMemo(
    () => (duplicates ?? []).reduce((acc, g) => acc + g.wastedBytes, 0),
    [duplicates]
  );

  const handleTrashDuplicates = async (group: DuplicateGroup) => {
    if (group.files.length < 2 || busyHash) return;
    setBusyHash(group.hash);
    try {
      // Keep the first (shortest path), send the remaining copies to Ashtray
      const toRemove = group.files.slice(1);
      for (const f of toRemove) {
        await flickToAshtray(workspaceId, f.relPath);
      }
      setStatusMsg(`Sent ${toRemove.length} duplicate(s) to Ashtray (kept ${group.files[0].relPath})`);
      await Promise.all([runDuplicates(), onRefreshWorkspace()]);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyHash(null);
    }
  };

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
          <HardDrive className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[12.5px] font-light truncate" style={{ color: "var(--ink-primary)" }}>
            Storage &amp; Duplicates · {workspaceName}
          </span>
          <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
            MOD.25 // 容量解析
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <SegmentedButton active={tab === "breakdown"} onClick={() => setTab("breakdown")}>
              Disk Breakdown
            </SegmentedButton>
            <SegmentedButton active={tab === "duplicates"} onClick={() => setTab("duplicates")}>
              <Copy className="w-3 h-3 mr-1 inline" />
              Duplicates
            </SegmentedButton>
          </div>
          <Button
            variant={includeIgnored ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setIncludeIgnored((v) => !v);
              setDuplicates(null);
            }}
          >
            Include Ignored
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void (tab === "breakdown" ? runAnalysis() : runDuplicates())}
          >
            <RefreshCw className={`w-3 h-3 mr-1 ${loading ? "animate-spin" : ""}`} />
            <span>Rescan</span>
          </Button>
        </div>
      </div>

      {statusMsg && (
        <div
          className="px-4 py-2 border-b font-mono-tech text-[11px]"
          style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--rule)", color: "var(--accent)" }}
        >
          {statusMsg}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {loading && (
          <div className="py-12 text-center font-mono-tech text-[11px]" style={{ color: "var(--ink-muted)" }}>
            SCANNING WORKSPACE…
          </div>
        )}

        {!loading && tab === "breakdown" && analysis && (
          <>
            {/* Summary Strip */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: "TOTAL SIZE", value: fmtBytes(analysis.totalBytes) },
                { label: "FILES", value: analysis.totalFiles.toLocaleString() },
                { label: "FOLDERS", value: analysis.totalFolders.toLocaleString() },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-3.5 border rounded-[2px]"
                  style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
                >
                  <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                    {stat.label}
                  </div>
                  <div className="font-mono-tech text-[20px] font-light mt-1" style={{ color: "var(--ink-primary)" }}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Proportional Folder Treemap / Bar Strip */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div
                className="border rounded-[2px] p-4 space-y-3"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
              >
                <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
                  FOLDER BREAKDOWN
                </div>
                <div className="space-y-2.5">
                  {analysis.folders.slice(0, 14).map((f) => (
                    <button
                      key={f.name}
                      type="button"
                      onClick={() => onNavigateDir(f.relPath)}
                      className="w-full text-left group cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-[11.5px] mb-1">
                        <span className="flex items-center gap-1.5 truncate" style={{ color: "var(--ink-primary)" }}>
                          <FolderOpen className="w-3 h-3 shrink-0" style={{ color: "var(--accent)" }} />
                          <span className="truncate group-hover:underline">{f.name}</span>
                        </span>
                        <span className="font-mono-tech text-[10.5px] shrink-0" style={{ color: "var(--ink-muted)" }}>
                          {fmtBytes(f.bytes)} · {f.sharePct}% ({f.fileCount})
                        </span>
                      </div>
                      <div className="h-[4px] w-full rounded-[1px] overflow-hidden" style={{ backgroundColor: "var(--bg-active)" }}>
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.max(2, f.sharePct)}%`,
                            backgroundColor: "var(--accent)",
                          }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div
                className="border rounded-[2px] p-4 space-y-3"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
              >
                <div className="font-mono-tech text-[10px] uppercase tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
                  BY CATEGORY
                </div>
                <div className="space-y-2.5">
                  {analysis.categories.map((c) => (
                    <div key={c.category}>
                      <div className="flex items-center justify-between text-[11.5px] mb-1">
                        <span className="font-mono-tech uppercase text-[10.5px]" style={{ color: "var(--ink-primary)" }}>
                          {c.category}
                        </span>
                        <span className="font-mono-tech text-[10.5px]" style={{ color: "var(--ink-muted)" }}>
                          {fmtBytes(c.bytes)} · {c.sharePct}% ({c.fileCount} files)
                        </span>
                      </div>
                      <div className="h-[4px] w-full rounded-[1px] overflow-hidden" style={{ backgroundColor: "var(--bg-active)" }}>
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.max(2, c.sharePct)}%`,
                            backgroundColor: "var(--ink-secondary)",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Largest Files */}
            <div
              className="border rounded-[2px] overflow-hidden"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div
                className="px-4 py-2.5 border-b font-mono-tech text-[10px] uppercase tracking-[0.16em]"
                style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
              >
                LARGEST FILES ({analysis.largestFiles.length})
              </div>
              <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
                {analysis.largestFiles.slice(0, 25).map((f) => (
                  <button
                    key={f.relPath}
                    type="button"
                    onClick={() => onOpenRelPath(f.relPath)}
                    className="w-full px-4 py-2 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ borderColor: "var(--rule)" }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-light truncate" style={{ color: "var(--ink-primary)" }}>
                        {f.name}
                      </div>
                      <div className="font-mono-tech text-[10px] truncate" style={{ color: "var(--ink-faint)" }}>
                        {f.relPath}
                      </div>
                    </div>
                    <span className="font-mono-tech text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>
                      {f.ext || "FILE"}
                    </span>
                    <span className="font-mono-tech text-[11px] w-24 text-right" style={{ color: "var(--ink-primary)" }}>
                      {fmtBytes(f.bytes)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {!loading && tab === "duplicates" && (
          <div className="space-y-4">
            <div
              className="p-3.5 border rounded-[2px] flex items-center justify-between"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div>
                <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                  EXACT SHA-256 DUPLICATE GROUPS
                </div>
                <div className="font-mono-tech text-[16px] font-light mt-0.5" style={{ color: "var(--ink-primary)" }}>
                  {(duplicates ?? []).length} group(s) · {fmtBytes(totalWasted)} reclaimable
                </div>
              </div>
            </div>

            {(duplicates ?? []).map((group) => (
              <div
                key={group.hash}
                className="border rounded-[2px] overflow-hidden"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
              >
                <div
                  className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
                  style={{ borderColor: "var(--rule)" }}
                >
                  <div className="font-mono-tech text-[10.5px] flex items-center gap-2">
                    <span style={{ color: "var(--accent)" }}>
                      {group.files.length}× {fmtBytes(group.sizeBytes)}
                    </span>
                    <span style={{ color: "var(--ink-muted)" }}>
                      ({fmtBytes(group.wastedBytes)} wasted)
                    </span>
                    <span style={{ color: "var(--ink-faint)" }}>
                      sha256:{group.hash.slice(0, 12)}
                    </span>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={busyHash === group.hash}
                    onClick={() => void handleTrashDuplicates(group)}
                  >
                    <Flame className="w-3 h-3 mr-1" />
                    <span>Send {group.files.length - 1} Extra to Ashtray</span>
                  </Button>
                </div>
                <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
                  {group.files.map((f, idx) => (
                    <div
                      key={f.relPath}
                      className="px-4 py-2 flex items-center justify-between gap-3"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenRelPath(f.relPath)}
                        className="font-mono-tech text-[11px] truncate text-left hover:underline cursor-pointer"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {f.relPath}
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px]"
                          style={{
                            backgroundColor: idx === 0 ? "var(--bg-active)" : "var(--accent-soft)",
                            color: idx === 0 ? "var(--ink-muted)" : "var(--accent)",
                          }}
                        >
                          {idx === 0 ? "KEEP" : "DUPLICATE"}
                        </span>
                        <span className="font-mono-tech text-[10px]" style={{ color: "var(--ink-faint)" }}>
                          {f.modified}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {duplicates && duplicates.length === 0 && (
              <div className="py-12 text-center font-mono-tech text-[11.5px]" style={{ color: "var(--ink-muted)" }}>
                NO DUPLICATE FILES FOUND
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
