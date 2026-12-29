import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Flame, FolderInput, FolderOpen, RefreshCw, X } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { DownloadItem, FileCategory } from "../../core/types";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { useMarqueeSelect } from "../../core/hooks/useMarqueeSelect";
import {
  FileConflictModal,
  type FileConflictChoice,
} from "../../core/components/FileConflictModal";
import { ZineEmptyArt } from "../../core/components/ZineArt";
import {
  BatchDockButton,
  FileBrowserBatchDock,
  resolveConflictStrategy,
  useFileBrowserShortcuts,
} from "../../core/file-browser";
import { revealInExplorer } from "../explorer/api";
import type { DownloadConflictStrategy, TransferDownloadResult } from "./api";
import { DownloadsRow } from "./DownloadsRow";
import { DownloadsToolbar } from "./DownloadsToolbar";

interface DownloadsPaneProps {
  t: Dictionary;
  bilingual: boolean;
  downloadsDir: string;
  items: DownloadItem[];
  activeWorkspaceName: string;
  onOpenDestination: (relPath: string) => void;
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

export function DownloadsPane({
  bilingual,
  downloadsDir,
  items,
  activeWorkspaceName,
  onOpenDestination,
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

  const containerRef = useRef<HTMLDivElement>(null);
  const selection = useMultiSelect<string>();
  const noticeTimerRef = useRef<number | null>(null);

  const marquee = useMarqueeSelect<string>({
    containerRef,
    selectedKeys: selection.selectedKeys,
    anchorKey: selection.anchorKey,
    onSelectKeys: selection.setSelection,
    enabled: !conflictPrompt,
  });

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

  useFileBrowserShortcuts({
    enabled: isActive && !conflictPrompt,
    orderedKeys: orderedPaths,
    selectedCount: selection.count,
    onSelectAll: selection.selectAll,
    onClearSelection: selection.clearSelection,
  });

  const targetLabel = activeWorkspaceName;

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
      setConflictPrompt({ existingName, suggestedName, remainingCount, resolve });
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

    setBusyPaths(new Set(targets.map((t) => t.path)));

    let defaultConflictChoice: FileConflictChoice | null = null;
    let transferred = 0;
    let skipped = 0;
    let lastLabel = "";
    let lastRelPath: string | null = null;

    try {
      for (let i = 0; i < targets.length; i++) {
        const item = targets[i];
        const remaining = targets.length - i;
        const strategy: DownloadConflictStrategy = resolveConflictStrategy(defaultConflictChoice);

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
          if (!decision) break;
          if (decision.applyToAll) defaultConflictChoice = decision.choice;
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
            lastRelPath = retryRes.relPath ?? null;
          }
        } else if (res?.status === "ok") {
          transferred++;
          lastLabel = res.relPath?.split("/").pop() || item.name;
          lastRelPath = res.relPath ?? null;
        }
      }

      if (transferred > 0) {
        const verb = copyMode ? "Copied" : "Moved";
        if (transferred === 1 && targets.length === 1) {
          if (lastRelPath) onOpenDestination(lastRelPath);
          flashNotice(`${verb} "${lastLabel}" → ${lastRelPath || targetLabel}`);
        } else {
          const skipSuffix = skipped > 0 ? ` (${skipped} skipped)` : "";
          flashNotice(`${verb} ${transferred} items → ${targetLabel}${skipSuffix}`);
        }
        if (!copyMode) selection.clearSelection();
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
      className="relative flex-1 min-w-0 flex flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <DownloadsToolbar
        bilingual={bilingual}
        downloadsDir={downloadsDir}
        targetLabel={targetLabel}
        itemCount={items.length}
        statusNotice={statusNotice}
        refreshing={refreshing}
        categoryFilter={categoryFilter}
        query={query}
        onCategoryFilterChange={setCategoryFilter}
        onQueryChange={setQuery}
        onRefresh={() => void handleRefresh()}
      />

      {/* Downloads List */}
      <div
        ref={containerRef}
        className={`flex-1 overflow-y-auto px-6 py-4 select-none relative ${
          filtered.length === 0 ? "flex flex-col" : "pb-20"
        }`}
        onPointerDown={marquee.handleContainerPointerDown}
        onClick={marquee.handleContainerClick}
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
                  className="aterves-btn aterves-btn-accent h-8 px-4 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer disabled:opacity-50"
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
            {filtered.map((item) => (
              <DownloadsRow
                key={item.path}
                item={item}
                isBusy={busyPaths.has(item.path)}
                isSelected={selection.isSelected(item.path)}
                targetLabel={targetLabel}
                onClick={(e) => {
                  e.stopPropagation();
                  selection.handleItemClick(item.path, orderedPaths, e);
                }}
                onToggleSelect={() => selection.toggleKey(item.path)}
                onMove={() => void transferBatch([item], false)}
                onCopy={() => void transferBatch([item], true)}
                onFlickToAshtray={() => void flickBatchToAshtray([item])}
              />
            ))}
          </div>
        )}
      </div>

      {/* Floating Multi-select Batch Action Dock */}
      <FileBrowserBatchDock
        count={selectedItems.length}
        totalCount={filtered.length}
        onSelectAll={() => selection.selectAll(orderedPaths)}
        onClear={selection.clearSelection}
      >
        <BatchDockButton
          variant="primary"
          disabled={busyPaths.size > 0}
          onClick={() => void transferBatch(selectedItems, false)}
          icon={<FolderInput className="w-3 h-3 stroke-[1.4]" />}
          label="Move"
        />
        <BatchDockButton
          variant="default"
          disabled={busyPaths.size > 0}
          onClick={() => void transferBatch(selectedItems, true)}
          icon={<Copy className="w-3 h-3 stroke-[1.35]" />}
          label="Copy"
        />
        <BatchDockButton
          variant="secondary"
          disabled={busyPaths.size > 0}
          onClick={() => void flickBatchToAshtray(selectedItems)}
          icon={<Flame className="w-3 h-3 stroke-[1.35]" />}
          label="Ashtray"
        />
      </FileBrowserBatchDock>

      {marquee.marqueeRect && (
        <div
          className="fixed pointer-events-none z-40 rounded-[2px]"
          style={{
            left: marquee.marqueeRect.left,
            top: marquee.marqueeRect.top,
            width: marquee.marqueeRect.width,
            height: marquee.marqueeRect.height,
            backgroundColor: "var(--accent-soft)",
            border: "1px solid var(--accent)",
          }}
        />
      )}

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
