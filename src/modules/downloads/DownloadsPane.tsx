import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Film,
  Flame,
  Folder,
  FolderInput,
  FolderOpen,
  Image as ImageIcon,
  Music,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { DownloadItem, FileCategory } from "../../core/types";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import {
  FileConflictModal,
  type FileConflictChoice,
} from "../../core/components/FileConflictModal";
import { ZineEmptyArt } from "../../core/components/ZineArt";
import { openWithDefault, revealInExplorer } from "../explorer/api";
import type {
  DownloadConflictStrategy,
  TransferDownloadResult,
} from "./api";

interface DownloadsPaneProps {
  t: Dictionary;
  bilingual: boolean;
  downloadsDir: string;
  items: DownloadItem[];
  activeWorkspaceName: string;
  activeRelDir: string;
  onRefresh: () => Promise<void>;
  onMoveToWorkspace: (
    item: DownloadItem,
    conflictStrategy?: DownloadConflictStrategy
  ) => Promise<TransferDownloadResult | null>;
  onCopyToWorkspace: (
    item: DownloadItem,
    conflictStrategy?: DownloadConflictStrategy
  ) => Promise<TransferDownloadResult | null>;
  onFlickToAshtray: (item: DownloadItem) => Promise<void>;
  isActive?: boolean;
}

interface PendingConflictPrompt {
  existingName: string;
  suggestedName: string;
  remainingCount: number;
  resolve: (decision: { choice: FileConflictChoice; applyToAll: boolean } | null) => void;
}

const CATEGORY_OPTIONS: { id: "all" | FileCategory; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "image", label: "IMAGE" },
  { id: "video", label: "VIDEO" },
  { id: "audio", label: "AUDIO" },
  { id: "text", label: "DOC" },
  { id: "code", label: "CODE" },
  { id: "folder", label: "FOLDER" },
];

function CategoryIcon({ category }: { category: FileCategory }) {
  const cls = "w-4 h-4 stroke-[1.35] shrink-0";
  switch (category) {
    case "folder":
      return <Folder className={cls} style={{ color: "var(--accent)" }} />;
    case "image":
      return <ImageIcon className={cls} style={{ color: "var(--ink-secondary)" }} />;
    case "video":
      return <Film className={cls} style={{ color: "var(--ink-secondary)" }} />;
    case "audio":
      return <Music className={cls} style={{ color: "var(--ink-secondary)" }} />;
    case "code":
      return <FileCode2 className={cls} style={{ color: "var(--ink-secondary)" }} />;
    default:
      return <FileText className={cls} style={{ color: "var(--ink-secondary)" }} />;
  }
}

export function DownloadsPane({
  bilingual,
  downloadsDir,
  items,
  activeWorkspaceName,
  activeRelDir,
  onRefresh,
  onMoveToWorkspace,
  onCopyToWorkspace,
  onFlickToAshtray,
  isActive = true,
}: DownloadsPaneProps) {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | FileCategory>("all");
  const [busyPaths, setBusyPaths] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [conflictPrompt, setConflictPrompt] = useState<PendingConflictPrompt | null>(null);

  const selection = useMultiSelect<string>();
  const noticeTimerRef = useRef<number | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (categoryFilter !== "all" && it.category !== categoryFilter) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.ext.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, query, categoryFilter]);

  const orderedPaths = useMemo(() => filtered.map((it) => it.path), [filtered]);
  const selectedItems = useMemo(
    () => items.filter((it) => selection.selectedSet.has(it.path)),
    [items, selection.selectedSet]
  );

  // Prune selection when items disappear
  useEffect(() => {
    const valid = new Set(items.map((it) => it.path));
    if (selection.selectedKeys.some((k) => !valid.has(k))) {
      selection.setSelection(selection.selectedKeys.filter((k) => valid.has(k)));
    }
  }, [items, selection]);

  // Keyboard shortcuts: Ctrl+A / Escape
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (inInput) return;

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "a") {
        if (orderedPaths.length > 0) {
          e.preventDefault();
          selection.selectAll(orderedPaths);
        }
      } else if (e.key === "Escape" && selection.count > 0 && !conflictPrompt) {
        selection.clearSelection();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, orderedPaths, selection, conflictPrompt]);

  const targetLabel = activeRelDir
    ? `${activeWorkspaceName}/${activeRelDir}`
    : activeWorkspaceName;

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const askConflict = (
    existingName: string,
    suggestedName: string,
    remainingCount: number
  ) =>
    new Promise<{ choice: FileConflictChoice; applyToAll: boolean } | null>((resolve) => {
      setConflictPrompt({
        existingName,
        suggestedName,
        remainingCount,
        resolve,
      });
    });

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const transferBatch = async (targets: DownloadItem[], copyMode: boolean) => {
    if (targets.length === 0) return;

    const batchPaths = new Set(targets.map((t) => t.path));
    setBusyPaths(batchPaths);

    let defaultConflictChoice: FileConflictChoice | null = null;
    let transferred = 0;
    let skipped = 0;
    let lastLabel = "";

    try {
      for (let i = 0; i < targets.length; i++) {
        const item = targets[i];
        const remaining = targets.length - i;

        let strategy: DownloadConflictStrategy =
          defaultConflictChoice === "replace"
            ? "replace"
            : defaultConflictChoice === "rename"
            ? "rename"
            : "ask";

        const res = copyMode
          ? await onCopyToWorkspace(item, strategy)
          : await onMoveToWorkspace(item, strategy);

        if (res?.status === "conflict") {
          if (defaultConflictChoice === "skip") {
            skipped++;
            continue;
          }

          const decision = await askConflict(
            res.existingName || item.name,
            res.suggestedName || item.name,
            remaining
          );

          if (!decision) {
            // Cancelled batch
            break;
          }

          if (decision.applyToAll) {
            defaultConflictChoice = decision.choice;
          }

          if (decision.choice === "skip") {
            skipped++;
            continue;
          }

          const retryRes = copyMode
            ? await onCopyToWorkspace(item, decision.choice)
            : await onMoveToWorkspace(item, decision.choice);
          if (retryRes?.status === "ok") {
            transferred++;
            lastLabel = retryRes.relPath?.split("/").pop() || item.name;
          }
        } else if (res?.status === "ok") {
          transferred++;
          lastLabel = res.relPath?.split("/").pop() || item.name;
        }
      }

      if (transferred > 0) {
        const verb = copyMode ? "Copied" : "Moved";
        if (transferred === 1 && targets.length === 1) {
          flashNotice(`${verb} "${lastLabel}" → ${targetLabel}`);
        } else {
          const skipSuffix = skipped > 0 ? ` (${skipped} skipped)` : "";
          flashNotice(`${verb} ${transferred} items → ${targetLabel}${skipSuffix}`);
        }
        if (!copyMode) {
          selection.clearSelection();
        }
      } else if (skipped > 0) {
        flashNotice(`Skipped ${skipped} existing item${skipped > 1 ? "s" : ""}`);
      }
    } finally {
      setBusyPaths(new Set());
    }
  };

  const flickBatchToAshtray = async (targets: DownloadItem[]) => {
    if (targets.length === 0) return;
    setBusyPaths(new Set(targets.map((t) => t.path)));
    try {
      for (const item of targets) {
        await onFlickToAshtray(item);
      }
      selection.clearSelection();
      flashNotice(
        targets.length === 1
          ? `Flicked "${targets[0].name}" to Ashtray`
          : `Flicked ${targets.length} items to Ashtray`
      );
    } finally {
      setBusyPaths(new Set());
    }
  };

  return (
    <main
      className="flex-1 min-w-0 flex flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Header */}
      <header
        className="px-6 py-4 border-b flex items-center justify-between gap-4 shrink-0"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <Download
              className="w-4 h-4 stroke-[1.4] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <h1
              className="text-[15px] font-normal tracking-tight truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              Downloads
            </h1>
            {bilingual && (
              <span
                className="font-jp text-[11px] font-light"
                style={{ color: "var(--ink-faint)" }}
              >
                受信箱
              </span>
            )}
            <span
              className="font-mono-tech text-[10px] px-1.5 py-[1px] rounded-[2px]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-muted)",
              }}
            >
              {items.length}
            </span>
          </div>
          <div
            className="font-mono-tech text-[10.5px] truncate mt-1"
            style={{ color: "var(--ink-faint)" }}
          >
            {downloadsDir || "OS Downloads"} · target: {targetLabel}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {statusNotice && (
            <span
              className="font-mono-tech text-[10px] px-2 py-1 rounded-[2px]"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {statusNotice}
            </span>
          )}

          {downloadsDir && (
            <button
              type="button"
              onClick={() => void revealInExplorer(downloadsDir)}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
              title="Open OS Downloads in Windows Explorer"
            >
              <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
              <span>Explorer</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title="Refresh Downloads"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 stroke-[1.3] ${refreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* Filter & Search Bar */}
      <div
        className="px-6 py-2.5 border-b flex items-center justify-between gap-3 flex-wrap shrink-0"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-canvas)",
        }}
      >
        <div className="flex items-center gap-1 flex-wrap">
          {CATEGORY_OPTIONS.map((opt) => {
            const active = categoryFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategoryFilter(opt.id)}
                className="h-6 px-2 rounded-[2px] font-mono-tech text-[9.5px] tracking-[0.06em] cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--ink-primary)" : "var(--ink-faint)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          className="h-7 px-2 rounded-[2px] border flex items-center gap-1.5 w-60 max-w-full"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <Search
            className="w-3 h-3 stroke-[1.4] shrink-0"
            style={{ color: "var(--ink-faint)" }}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter downloads..."
            className="flex-1 min-w-0 bg-transparent text-[11.5px] font-light outline-none"
            style={{ color: "var(--ink-primary)" }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Multi-select Batch Action Bar */}
      {selectedItems.length > 0 && (
        <div
          className="px-6 py-2 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--accent-soft)",
          }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="font-mono-tech text-[10.5px] font-medium"
              style={{ color: "var(--accent)" }}
            >
              {selectedItems.length} SELECTED
            </span>
            {selectedItems.length < filtered.length && (
              <button
                type="button"
                onClick={() => selection.selectAll(orderedPaths)}
                className="font-mono-tech text-[10px] underline cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                Select all ({filtered.length})
              </button>
            )}
            <button
              type="button"
              onClick={selection.clearSelection}
              className="font-mono-tech text-[10px] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              Clear
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busyPaths.size > 0}
              onClick={() => void transferBatch(selectedItems, false)}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-normal cursor-pointer disabled:opacity-50"
              style={{
                borderColor: "var(--accent)",
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              <FolderInput className="w-3 h-3 stroke-[1.4]" />
              <span>Move ({selectedItems.length})</span>
            </button>

            <button
              type="button"
              disabled={busyPaths.size > 0}
              onClick={() => void transferBatch(selectedItems, true)}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-primary)",
              }}
            >
              <Copy className="w-3 h-3 stroke-[1.35]" />
              <span>Copy ({selectedItems.length})</span>
            </button>

            <button
              type="button"
              disabled={busyPaths.size > 0}
              onClick={() => void flickBatchToAshtray(selectedItems)}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-secondary)",
              }}
            >
              <Flame className="w-3 h-3 stroke-[1.35]" />
              <span>Ashtray ({selectedItems.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Downloads List */}
      <div
        className={`flex-1 overflow-y-auto px-6 py-4 select-none ${
          filtered.length === 0 ? "flex flex-col" : ""
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) selection.clearSelection();
        }}
      >
        {filtered.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center px-8 gap-5 text-center select-none">
            <ZineEmptyArt
              variant="downloads"
              title={
                items.length === 0
                  ? "Your OS Downloads folder is empty."
                  : "No downloads match the current filter."
              }
              hint={
                items.length === 0
                  ? "NEW FILES SAVED TO YOUR OS DOWNLOADS FOLDER APPEAR HERE"
                  : "CLEAR SEARCH OR SWITCH CATEGORY FILTER TO VIEW ALL ITEMS"
              }
              bilingual={bilingual}
            />
            {items.length === 0 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRefresh()}
                  disabled={refreshing}
                  className="atelier-btn atelier-btn-accent h-8 px-4 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 stroke-[1.5] ${refreshing ? "animate-spin" : ""}`}
                  />
                  <span>Refresh</span>
                </button>
                {downloadsDir && (
                  <button
                    type="button"
                    onClick={() => void revealInExplorer(downloadsDir)}
                    className="h-8 px-3.5 rounded-[2px] border flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <FolderOpen className="w-3.5 h-3.5 stroke-[1.35]" />
                    <span>Open Folder</span>
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setCategoryFilter("all");
                }}
                className="h-8 px-4 rounded-[2px] border flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                <X className="w-3.5 h-3.5 stroke-[1.4]" />
                <span>Clear Filters</span>
              </button>
            )}
          </div>
        ) : (
          <div
            className="border rounded-[2px] divide-y"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            {filtered.map((item) => {
              const isBusy = busyPaths.has(item.path);
              const isSelected = selection.isSelected(item.path);
              return (
                <div
                  key={item.path}
                  onClick={(e) => selection.handleItemClick(item.path, orderedPaths, e)}
                  onDoubleClick={() => void openWithDefault(item.path)}
                  className="group px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: isSelected ? "var(--bg-active)" : undefined,
                    opacity: isBusy ? 0.55 : 1,
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        selection.toggleKey(item.path);
                      }}
                      className={`w-4 h-4 rounded-[2px] border flex items-center justify-center shrink-0 transition-opacity cursor-pointer ${
                        isSelected
                          ? "opacity-100"
                          : "opacity-35 group-hover:opacity-90"
                      }`}
                      style={{
                        borderColor: isSelected ? "var(--accent)" : "var(--rule-strong)",
                        backgroundColor: isSelected ? "var(--accent)" : "transparent",
                        color: "var(--accent-ink)",
                      }}
                      aria-label={`Select ${item.name}`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 stroke-[2]" />}
                    </button>

                    <CategoryIcon category={item.category} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="text-[12.5px] font-normal truncate"
                          style={{ color: "var(--ink-primary)" }}
                          title={item.name}
                        >
                          {item.name}
                        </span>
                        <span
                          className="font-mono-tech text-[9px] px-1.5 py-[1px] rounded-[2px] shrink-0"
                          style={{
                            backgroundColor: "var(--bg-elevated)",
                            color: "var(--ink-faint)",
                          }}
                        >
                          {item.ext}
                        </span>
                      </div>
                      <div
                        className="font-mono-tech text-[10px] mt-0.5 flex items-center gap-2"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        <span>{item.sizeLabel}</span>
                        <span>·</span>
                        <span>{item.modified}</span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void transferBatch([item], false)}
                      className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                      style={{
                        borderColor: "var(--rule-strong)",
                        color: "var(--ink-primary)",
                      }}
                      title={`Move into ${targetLabel}`}
                    >
                      <FolderInput className="w-3 h-3 stroke-[1.35]" />
                      <span>Move</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void transferBatch([item], true)}
                      className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                      style={{ color: "var(--ink-muted)" }}
                      title={`Copy into ${targetLabel}`}
                    >
                      <Copy className="w-3.5 h-3.5 stroke-[1.3]" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void openWithDefault(item.path)}
                      className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                      style={{ color: "var(--ink-muted)" }}
                      title="Open with default app"
                    >
                      <ExternalLink className="w-3.5 h-3.5 stroke-[1.3]" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void revealInExplorer(item.path)}
                      className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                      style={{ color: "var(--ink-muted)" }}
                      title="Reveal in Windows Explorer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void flickBatchToAshtray([item])}
                      className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                      style={{ color: "var(--ink-muted)" }}
                      title="Flick to Ashtray"
                    >
                      <Flame className="w-3.5 h-3.5 stroke-[1.3]" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {conflictPrompt && (
        <FileConflictModal
          existingName={conflictPrompt.existingName}
          suggestedName={conflictPrompt.suggestedName}
          targetLabel={targetLabel}
          remainingCount={conflictPrompt.remainingCount}
          onResolve={(choice, applyToAll) => {
            const { resolve } = conflictPrompt;
            setConflictPrompt(null);
            resolve({ choice, applyToAll });
          }}
          onCancel={() => {
            const { resolve } = conflictPrompt;
            setConflictPrompt(null);
            resolve(null);
          }}
        />
      )}
    </main>
  );
}
