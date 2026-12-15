import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Film,
  Flame,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Inbox,
  Music,
  Pencil,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type {
  FileCategory,
  LibraryBucket,
  LibraryItem,
  WorkspaceItem,
} from "../../core/types";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { useExplorerDisplayPrefs } from "../../core/hooks/useExplorerDisplayPrefs";
import {
  BASE_FILTER_OPTIONS,
  compareExplorerItems,
  ExplorerCommandStrip,
  FloatingSelectionDock,
  getIconGridConfig,
  isIconGridView,
  VideoThumbnailTile,
} from "../../core/components/ExplorerCommandStrip";
import {
  FileConflictModal,
  type FileConflictChoice,
} from "../../core/components/FileConflictModal";
import { ZineEmptyArt } from "../../core/components/ZineArt";
import { openWithDefault, revealInExplorer } from "../explorer/api";
import {
  createLibraryFolder,
  flickLibraryToAshtray,
  listLibraryBucket,
  renameLibraryItem,
  transferLibraryToWorkspace,
  type LibraryConflictStrategy,
  type OsIntakeSnapshot,
  type OsIntakeSweepResult,
} from "./api";

interface LibraryPaneProps {
  t: Dictionary;
  bilingual: boolean;
  bucket: LibraryBucket;
  revision: number;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  activeRelDir: string;
  onLibraryMutated: () => void;
  onWorkspaceMutated: () => Promise<void>;
  onOpenInAtelier: (item: WorkspaceItem) => void;
  osIntake?: OsIntakeSnapshot;
  onSweepOsIntake?: () => Promise<OsIntakeSweepResult>;
  onOpenIntakeSettings?: () => void;
  isActive?: boolean;
}

interface PendingConflictPrompt {
  existingName: string;
  suggestedName: string;
  remainingCount: number;
  resolve: (decision: { choice: FileConflictChoice; applyToAll: boolean } | null) => void;
}

const BUCKET_META: Record<
  LibraryBucket,
  {
    title: string;
    jpLabel: string;
    hint: string;
  }
> = {
  documents: {
    title: "Documents",
    jpLabel: "文書",
    hint: "PDF, MARKDOWN, TEXT, CSV & OFFICE DOCUMENTS LIVE HERE",
  },
  pictures: {
    title: "Pictures",
    jpLabel: "画像",
    hint: "PNG, JPG, WEBP, GIF & SVG IMAGES LIVE HERE",
  },
  audio: {
    title: "Audio",
    jpLabel: "音声",
    hint: "MP3, WAV, FLAC, OGG & M4A AUDIO FILES LIVE HERE",
  },
  videos: {
    title: "Videos",
    jpLabel: "映像",
    hint: "MP4, MKV, MOV & WEBM VIDEO FILES LIVE HERE",
  },
};

function BucketIcon({ bucket }: { bucket: LibraryBucket }) {
  const cls = "w-4 h-4 stroke-[1.4] shrink-0";
  const style = { color: "var(--accent)" };
  switch (bucket) {
    case "pictures":
      return <ImageIcon className={cls} style={style} />;
    case "audio":
      return <Music className={cls} style={style} />;
    case "videos":
      return <Film className={cls} style={style} />;
    default:
      return <FileText className={cls} style={style} />;
  }
}

function CategoryIcon({
  category,
  className = "w-4 h-4 stroke-[1.35] shrink-0",
}: {
  category: FileCategory;
  className?: string;
}) {
  switch (category) {
    case "folder":
      return <Folder className={className} style={{ color: "var(--accent)" }} />;
    case "image":
      return <ImageIcon className={className} style={{ color: "var(--ink-secondary)" }} />;
    case "video":
      return <Film className={className} style={{ color: "var(--ink-secondary)" }} />;
    case "audio":
      return <Music className={className} style={{ color: "var(--ink-secondary)" }} />;
    case "code":
      return <FileCode2 className={className} style={{ color: "var(--ink-secondary)" }} />;
    default:
      return <FileText className={className} style={{ color: "var(--ink-secondary)" }} />;
  }
}

function toPseudoWorkspaceItem(item: LibraryItem): WorkspaceItem {
  return {
    id: `lib:${item.bucket}:${item.relPath}`,
    index: "LIB",
    name: item.name,
    ext: item.ext,
    category: item.category,
    path: item.path,
    relPath: item.relPath,
    sizeBytes: item.sizeBytes,
    sizeLabel: item.sizeLabel,
    modified: item.modified,
    tags: [],
    note: "",
  };
}

export function LibraryPane({
  t,
  bilingual,
  bucket,
  revision,
  activeWorkspaceId,
  activeWorkspaceName,
  activeRelDir,
  onLibraryMutated,
  onWorkspaceMutated,
  onOpenInAtelier,
  osIntake,
  onSweepOsIntake,
  onOpenIntakeSettings,
  isActive = true,
}: LibraryPaneProps) {
  const meta = BUCKET_META[bucket];
  const [relDir, setRelDir] = useState("");
  const [currentDir, setCurrentDir] = useState("");
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [query, setQuery] = useState("");
  const {
    categoryFilter,
    setCategoryFilter,
    sortBy,
    setSortBy,
    sortDir,
    toggleSortDir,
    toggleColumnSort,
    viewMode,
    setViewMode,
  } = useExplorerDisplayPrefs(`library-${bucket}`);
  const [refreshing, setRefreshing] = useState(false);
  const [busyPaths, setBusyPaths] = useState<Set<string>>(new Set());
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [conflictPrompt, setConflictPrompt] = useState<PendingConflictPrompt | null>(null);

  const selection = useMultiSelect<string>();
  const noticeTimerRef = useRef<number | null>(null);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const loadBucket = useCallback(async () => {
    setRefreshing(true);
    try {
      const snap = await listLibraryBucket(bucket, relDir);
      setCurrentDir(snap.currentDir);
      setItems(snap.items);
    } catch (err) {
      console.error("Failed to list library bucket:", err);
      if (relDir) {
        setRelDir("");
      }
    } finally {
      setRefreshing(false);
    }
  }, [bucket, relDir]);

  useEffect(() => {
    void loadBucket();
  }, [loadBucket, revision]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = items.filter((it) => {
      if (categoryFilter !== "all" && categoryFilter !== "tagged") {
        if (it.category !== categoryFilter) return false;
      }
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) || it.ext.toLowerCase().includes(q)
      );
    });
    return [...matched].sort((a, b) => compareExplorerItems(a, b, sortBy, sortDir));
  }, [items, query, categoryFilter, sortBy, sortDir]);

  const isIconGrid = isIconGridView(viewMode);
  const gridConfig = getIconGridConfig(viewMode);
  const isFiltered = categoryFilter !== "all" || query.trim() !== "";

  const orderedKeys = useMemo(() => filtered.map((it) => it.relPath), [filtered]);
  const selectedItems = useMemo(
    () => items.filter((it) => selection.selectedSet.has(it.relPath)),
    [items, selection.selectedSet]
  );

  useEffect(() => {
    const valid = new Set(items.map((it) => it.relPath));
    if (selection.selectedKeys.some((k) => !valid.has(k))) {
      selection.setSelection(selection.selectedKeys.filter((k) => valid.has(k)));
    }
  }, [items, selection]);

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
        if (orderedKeys.length > 0) {
          e.preventDefault();
          selection.selectAll(orderedKeys);
        }
      } else if (e.key === "Escape") {
        if (renamingPath) {
          setRenamingPath(null);
        } else if (creatingFolder) {
          setCreatingFolder(false);
        } else if (selection.count > 0 && !conflictPrompt) {
          selection.clearSelection();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, orderedKeys, selection, conflictPrompt, renamingPath, creatingFolder]);

  const targetLabel = activeRelDir
    ? `${activeWorkspaceName}/${activeRelDir}`
    : activeWorkspaceName || "Workspace";

  const askConflict = (
    existingName: string,
    suggestedName: string,
    remainingCount: number
  ) =>
    new Promise<{ choice: FileConflictChoice; applyToAll: boolean } | null>((resolve) => {
      setConflictPrompt({ existingName, suggestedName, remainingCount, resolve });
    });

  const handleOpenItem = (item: LibraryItem) => {
    if (item.isDir) {
      setRelDir(item.relPath);
      selection.clearSelection();
      return;
    }
    onOpenInAtelier(toPseudoWorkspaceItem(item));
  };

  const handleNavigateUp = () => {
    if (!relDir) return;
    const parts = relDir.split("/").filter(Boolean);
    parts.pop();
    setRelDir(parts.join("/"));
    selection.clearSelection();
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    try {
      await createLibraryFolder(bucket, relDir, clean);
      setNewFolderName("");
      setCreatingFolder(false);
      await loadBucket();
      onLibraryMutated();
      flashNotice(`Created folder "${clean}"`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCommitRename = async (item: LibraryItem) => {
    const next = renameValue.trim();
    setRenamingPath(null);
    if (!next || next === item.name) return;
    try {
      await renameLibraryItem(bucket, item.relPath, next);
      await loadBucket();
      onLibraryMutated();
      flashNotice(`Renamed → "${next}"`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const transferBatch = async (targets: LibraryItem[], copyMode: boolean) => {
    if (targets.length === 0 || !activeWorkspaceId) return;
    setBusyPaths(new Set(targets.map((t) => t.relPath)));
    let defaultChoice: FileConflictChoice | null = null;
    let transferred = 0;
    let skipped = 0;
    let lastLabel = "";

    try {
      for (let i = 0; i < targets.length; i++) {
        const item = targets[i];
        const remaining = targets.length - i;
        const strategy: LibraryConflictStrategy =
          defaultChoice === "replace"
            ? "replace"
            : defaultChoice === "rename"
            ? "rename"
            : "ask";

        const res = await transferLibraryToWorkspace(
          bucket,
          item.relPath,
          activeWorkspaceId,
          activeRelDir,
          copyMode,
          strategy
        );

        if (res.status === "conflict") {
          if (defaultChoice === "skip") {
            skipped++;
            continue;
          }
          const decision = await askConflict(
            res.existingName || item.name,
            res.suggestedName || item.name,
            remaining
          );
          if (!decision) break;
          if (decision.applyToAll) defaultChoice = decision.choice;
          if (decision.choice === "skip") {
            skipped++;
            continue;
          }
          const retry = await transferLibraryToWorkspace(
            bucket,
            item.relPath,
            activeWorkspaceId,
            activeRelDir,
            copyMode,
            decision.choice
          );
          if (retry.status === "ok") {
            transferred++;
            lastLabel = retry.relPath?.split("/").pop() || item.name;
          }
        } else if (res.status === "ok") {
          transferred++;
          lastLabel = res.relPath?.split("/").pop() || item.name;
        }
      }

      if (transferred > 0) {
        const verb = copyMode ? "Copied" : "Moved";
        flashNotice(
          transferred === 1 && targets.length === 1
            ? `${verb} "${lastLabel}" → ${targetLabel}`
            : `${verb} ${transferred} items → ${targetLabel}${
                skipped > 0 ? ` (${skipped} skipped)` : ""
              }`
        );
        if (!copyMode) selection.clearSelection();
        await loadBucket();
        onLibraryMutated();
        await onWorkspaceMutated();
      } else if (skipped > 0) {
        flashNotice(`Skipped ${skipped} existing item${skipped > 1 ? "s" : ""}`);
      }
    } finally {
      setBusyPaths(new Set());
    }
  };

  const flickBatchToAshtray = async (targets: LibraryItem[]) => {
    if (targets.length === 0) return;
    setBusyPaths(new Set(targets.map((t) => t.relPath)));
    try {
      for (const item of targets) {
        await flickLibraryToAshtray(bucket, item.relPath, activeWorkspaceId || null);
      }
      selection.clearSelection();
      await loadBucket();
      onLibraryMutated();
      await onWorkspaceMutated();
      flashNotice(
        targets.length === 1
          ? `Flicked "${targets[0].name}" to Ashtray`
          : `Flicked ${targets.length} items to Ashtray`
      );
    } finally {
      setBusyPaths(new Set());
    }
  };

  const breadcrumbs = relDir ? relDir.split("/").filter(Boolean) : [];

  return (
    <main
      className="relative flex-1 min-w-0 flex flex-col overflow-hidden"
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
            {relDir && (
              <button
                type="button"
                onClick={handleNavigateUp}
                className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
                title="Up one folder"
              >
                <ArrowLeft className="w-3 h-3 stroke-[1.4]" />
              </button>
            )}
            <BucketIcon bucket={bucket} />
            <h1
              className="text-[15px] font-normal tracking-tight truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {meta.title}
            </h1>
            {bilingual && (
              <span
                className="font-jp text-[11px] font-light"
                style={{ color: "var(--ink-faint)" }}
              >
                {meta.jpLabel}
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
            className="font-mono-tech text-[10.5px] truncate mt-1 flex items-center gap-1.5"
            style={{ color: "var(--ink-faint)" }}
          >
            <button
              type="button"
              onClick={() => setRelDir("")}
              className="hover:underline cursor-pointer"
            >
              Library/{meta.title}
            </button>
            {breadcrumbs.map((seg, idx) => {
              const target = breadcrumbs.slice(0, idx + 1).join("/");
              return (
                <span key={target} className="flex items-center gap-1.5">
                  <span>/</span>
                  <button
                    type="button"
                    onClick={() => setRelDir(target)}
                    className="hover:underline cursor-pointer"
                  >
                    {seg}
                  </button>
                </span>
              );
            })}
            <span className="mx-1">·</span>
            <span className="truncate">target: {targetLabel}</span>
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

          {onSweepOsIntake && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await onSweepOsIntake();
                  if (res.movedCount > 0) {
                    await loadBucket();
                    flashNotice(
                      `Pulled ${res.movedCount} file${res.movedCount > 1 ? "s" : ""} from OS Intake`
                    );
                  } else {
                    flashNotice("No pending OS Intake files");
                  }
                } catch (err) {
                  flashNotice(err instanceof Error ? err.message : String(err));
                }
              }}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor:
                  (osIntake?.totalPendingEnabled ?? 0) > 0
                    ? "var(--accent)"
                    : "var(--rule-strong)",
                color:
                  (osIntake?.totalPendingEnabled ?? 0) > 0
                    ? "var(--accent)"
                    : "var(--ink-secondary)",
                backgroundColor:
                  (osIntake?.totalPendingEnabled ?? 0) > 0
                    ? "var(--accent-soft)"
                    : "transparent",
              }}
              title="Sweep enabled OS folders (Downloads / Screenshots / etc.) into Atelier Library"
            >
              <Inbox className="w-3.5 h-3.5 stroke-[1.3]" />
              <span>
                OS Intake
                {(osIntake?.totalPendingEnabled ?? 0) > 0
                  ? ` (${osIntake!.totalPendingEnabled})`
                  : ""}
              </span>
            </button>
          )}

          {onOpenIntakeSettings && (
            <button
              type="button"
              onClick={onOpenIntakeSettings}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
              title="Configure System Drive → Library Intake rules"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 stroke-[1.3]" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setCreatingFolder((v) => !v)}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title="New subfolder"
          >
            <FolderPlus className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>New Folder</span>
          </button>

          {currentDir && (
            <button
              type="button"
              onClick={() => void revealInExplorer(currentDir)}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
              title="Open in Windows Explorer"
            >
              <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
              <span>Explorer</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadBucket()}
            disabled={refreshing}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title="Refresh"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 stroke-[1.3] ${refreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* File Explorer Command Strip: Filter | Search | Sort + Dir | View */}
      <ExplorerCommandStrip
        filterValue={categoryFilter}
        onFilterChange={setCategoryFilter}
        filterOptions={BASE_FILTER_OPTIONS}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        sortDir={sortDir}
        onToggleSortDir={toggleSortDir}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        filteredCount={filtered.length}
        totalCount={items.length}
        isFiltered={isFiltered}
        centerSlot={
          <div
            className="h-[26px] px-2.5 rounded-[2px] border flex items-center gap-1.5 w-full max-w-[300px]"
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
              placeholder={`Search ${meta.title.toLowerCase()}...`}
              className="flex-1 min-w-0 bg-transparent text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
              style={{ color: "var(--ink-primary)" }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="cursor-pointer shrink-0"
                style={{ color: "var(--ink-faint)" }}
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        }
      />

      {/* Optional New Folder Inline Row */}
      {creatingFolder && (
        <form
          onSubmit={(e) => void handleCreateFolder(e)}
          className="px-6 py-2 border-b flex items-center gap-2 shrink-0"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <FolderPlus
            className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
            style={{ color: "var(--accent)" }}
          />
          <input
            type="text"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="New folder name..."
            className="h-7 px-2 rounded-[2px] border text-[11.5px] outline-none flex-1 max-w-[280px]"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-primary)",
            }}
          />
          <button
            type="submit"
            className="h-7 px-2.5 rounded-[2px] text-[11px] cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingFolder(false);
              setNewFolderName("");
            }}
            className="h-7 px-2 rounded-[2px] text-[11px] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            Cancel
          </button>
        </form>
      )}

      {/* Body */}
      <div
        className={`flex-1 overflow-y-auto select-none ${
          filtered.length === 0 ? "flex flex-col px-6 py-4" : "pb-20"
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
                  ? `${meta.title} is empty.`
                  : "No items match the current filter."
              }
              hint={
                items.length === 0
                  ? `${meta.hint} — DRAG FILES HERE OR ENABLE AUTO-SORT ON A WORKSPACE`
                  : "CLEAR SEARCH OR FILTER TO VIEW ALL ITEMS"
              }
              bilingual={bilingual}
            />
            {items.length > 0 && isFiltered && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setCategoryFilter("all");
                }}
                className="h-7 px-3 rounded-[2px] border text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                Reset filters
              </button>
            )}
          </div>
        ) : viewMode === "details" ? (
          /* DETAILS VIEW */
          <div className="min-w-0">
            <div
              className="sticky top-0 z-10 grid grid-cols-[minmax(180px,1fr)_68px_78px_124px_188px] items-center gap-3 px-4 h-[28px] border-b font-mono-tech text-[9.5px] tracking-[0.08em]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--rule)",
                color: "var(--ink-faint)",
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleColumnSort("name");
                }}
                className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
              >
                {t.colName} {sortBy === "name" ? (sortDir === "asc" ? "↑" : "↓") : ""}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleColumnSort("type");
                }}
                className="text-left hover:text-[var(--ink-primary)] cursor-pointer truncate"
              >
                {t.colKind} {sortBy === "type" ? (sortDir === "asc" ? "↑" : "↓") : ""}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleColumnSort("size");
                }}
                className="text-right hover:text-[var(--ink-primary)] cursor-pointer truncate"
              >
                {t.colSize} {sortBy === "size" ? (sortDir === "asc" ? "↑" : "↓") : ""}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleColumnSort("modified");
                }}
                className="text-right hidden sm:inline hover:text-[var(--ink-primary)] cursor-pointer truncate"
              >
                {t.colModified}{" "}
                {sortBy === "modified" ? (sortDir === "asc" ? "↑" : "↓") : ""}
              </button>
              <span className="text-right pr-1">ACTIONS</span>
            </div>

            <div className="px-2 py-1.5 space-y-[1px]">
              {filtered.map((item) => {
                const isBusy = busyPaths.has(item.relPath);
                const isSelected = selection.isSelected(item.relPath);
                const isRenaming = renamingPath === item.relPath;
                return (
                  <div
                    key={item.relPath}
                    onClick={(e) => selection.handleItemClick(item.relPath, orderedKeys, e)}
                    onDoubleClick={() => handleOpenItem(item)}
                    className="group grid grid-cols-[minmax(180px,1fr)_68px_78px_124px_188px] items-center gap-3 px-2 h-[36px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? "var(--bg-active)" : "transparent",
                      opacity: isBusy ? 0.55 : 1,
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CategoryIcon category={item.category} className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
                      {isRenaming ? (
                        <input
                          type="text"
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={() => void handleCommitRename(item)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleCommitRename(item);
                            if (e.key === "Escape") setRenamingPath(null);
                          }}
                          className="h-6 px-1.5 rounded-[2px] border text-[12px] outline-none w-full max-w-[260px]"
                          style={{
                            borderColor: "var(--accent)",
                            backgroundColor: "var(--bg-canvas)",
                            color: "var(--ink-primary)",
                          }}
                        />
                      ) : (
                        <span
                          className="text-[12.5px] truncate"
                          style={{
                            color: "var(--ink-primary)",
                            fontWeight: isSelected ? 400 : 300,
                          }}
                          title={item.name}
                        >
                          {item.name}
                        </span>
                      )}
                    </div>

                    <span
                      className="font-mono-tech text-[10px] uppercase truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {item.ext}
                    </span>

                    <span
                      className="font-mono-tech text-[10.5px] font-light text-right truncate"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {item.sizeLabel}
                    </span>

                    <span
                      className="font-mono-tech text-[10px] font-light text-right hidden sm:inline truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {item.modified}
                    </span>

                    {/* Quick Actions */}
                    <div
                      className="flex items-center justify-end gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {activeWorkspaceId && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void transferBatch([item], false)}
                            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 text-[10px] font-light hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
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
                            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                            style={{ color: "var(--ink-muted)" }}
                            title={`Copy into ${targetLabel}`}
                          >
                            <Copy className="w-3 h-3 stroke-[1.3]" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRenamingPath(item.relPath);
                          setRenameValue(item.name);
                        }}
                        className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                        style={{ color: "var(--ink-muted)" }}
                        title="Rename"
                      >
                        <Pencil className="w-3 h-3 stroke-[1.3]" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void openWithDefault(item.path)}
                        className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                        style={{ color: "var(--ink-muted)" }}
                        title="Open with default app"
                      >
                        <ExternalLink className="w-3 h-3 stroke-[1.3]" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void revealInExplorer(item.path)}
                        className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                        style={{ color: "var(--ink-muted)" }}
                        title="Reveal in Windows Explorer"
                      >
                        <FolderOpen className="w-3 h-3 stroke-[1.3]" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void flickBatchToAshtray([item])}
                        className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                        style={{ color: "var(--ink-muted)" }}
                        title="Flick to Ashtray"
                      >
                        <Flame className="w-3 h-3 stroke-[1.3]" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : viewMode === "list" ? (
          /* LIST VIEW (compact dense rows, icon + name) */
          <div className="px-3 py-2.5 space-y-[1px]">
            {filtered.map((item) => {
              const isBusy = busyPaths.has(item.relPath);
              const isSelected = selection.isSelected(item.relPath);
              const isRenaming = renamingPath === item.relPath;
              return (
                <div
                  key={item.relPath}
                  onClick={(e) => selection.handleItemClick(item.relPath, orderedKeys, e)}
                  onDoubleClick={() => handleOpenItem(item)}
                  className="group flex items-center justify-between gap-2.5 px-2.5 h-[28px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    backgroundColor: isSelected ? "var(--bg-active)" : "transparent",
                    opacity: isBusy ? 0.55 : 1,
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <CategoryIcon category={item.category} className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
                    {isRenaming ? (
                      <input
                        type="text"
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onBlur={() => void handleCommitRename(item)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleCommitRename(item);
                          if (e.key === "Escape") setRenamingPath(null);
                        }}
                        className="h-5 px-1.5 rounded-[2px] border text-[12px] outline-none w-full max-w-[260px]"
                        style={{
                          borderColor: "var(--accent)",
                          backgroundColor: "var(--bg-canvas)",
                          color: "var(--ink-primary)",
                        }}
                      />
                    ) : (
                      <span
                        className="text-[12.5px] truncate"
                        style={{
                          color: "var(--ink-primary)",
                          fontWeight: isSelected ? 400 : 300,
                        }}
                        title={item.name}
                      >
                        {item.name}
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {activeWorkspaceId && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void transferBatch([item], false)}
                        className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                        style={{ color: "var(--ink-muted)" }}
                        title={`Move into ${targetLabel}`}
                      >
                        <FolderInput className="w-3 h-3 stroke-[1.35]" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRenamingPath(item.relPath);
                        setRenameValue(item.name);
                      }}
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                      style={{ color: "var(--ink-muted)" }}
                      title="Rename"
                    >
                      <Pencil className="w-3 h-3 stroke-[1.3]" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void flickBatchToAshtray([item])}
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer disabled:opacity-50"
                      style={{ color: "var(--ink-muted)" }}
                      title="Flick to Ashtray"
                    >
                      <Flame className="w-3 h-3 stroke-[1.3]" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : viewMode === "small" ? (
          /* SMALL ICONS VIEW */
          <div className="p-3.5 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-1.5">
            {filtered.map((item) => {
              const isBusy = busyPaths.has(item.relPath);
              const isSelected = selection.isSelected(item.relPath);
              const isRenaming = renamingPath === item.relPath;
              return (
                <div
                  key={item.relPath}
                  onClick={(e) => selection.handleItemClick(item.relPath, orderedKeys, e)}
                  onDoubleClick={() => handleOpenItem(item)}
                  className="flex items-center gap-2 px-2.5 h-[32px] rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    borderColor: isSelected ? "var(--accent)" : "transparent",
                    backgroundColor: isSelected ? "var(--bg-active)" : "transparent",
                    opacity: isBusy ? 0.55 : 1,
                  }}
                >
                  <CategoryIcon category={item.category} className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
                  {isRenaming ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={() => void handleCommitRename(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleCommitRename(item);
                        if (e.key === "Escape") setRenamingPath(null);
                      }}
                      className="h-5 px-1 rounded-[2px] border text-[11.5px] outline-none w-full min-w-0"
                      style={{
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--bg-canvas)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  ) : (
                    <span
                      className="text-[12px] truncate"
                      style={{
                        color: "var(--ink-primary)",
                        fontWeight: isSelected ? 400 : 300,
                      }}
                      title={item.name}
                    >
                      {item.name}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ) : isIconGrid ? (
          /* MEDIUM / LARGE / EXTRA LARGE ICONS VIEW */
          <div
            className="p-4 grid gap-3"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${gridConfig.minCol}px, 1fr))`,
            }}
          >
            {filtered.map((item) => {
              const isBusy = busyPaths.has(item.relPath);
              const isSelected = selection.isSelected(item.relPath);
              const isRenaming = renamingPath === item.relPath;
              const isImage = !item.isDir && item.category === "image";
              const isVideo = !item.isDir && item.category === "video";
              const imgSrc =
                isImage && isTauriRuntime() ? convertFileSrc(item.path) : null;

              return (
                <div
                  key={item.relPath}
                  onClick={(e) => selection.handleItemClick(item.relPath, orderedKeys, e)}
                  onDoubleClick={() => handleOpenItem(item)}
                  className="group rounded-[3px] border flex flex-col cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)] overflow-hidden"
                  style={{
                    borderColor: isSelected ? "var(--accent)" : "var(--rule)",
                    backgroundColor: isSelected ? "var(--bg-active)" : "var(--bg-elevated)",
                    opacity: isBusy ? 0.55 : 1,
                  }}
                >
                  <div
                    className="relative flex items-center justify-center overflow-hidden"
                    style={{
                      height: gridConfig.previewH,
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    {imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={item.name}
                        loading="lazy"
                        draggable={false}
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    ) : isVideo ? (
                      <VideoThumbnailTile item={item} iconCls={gridConfig.iconCls} />
                    ) : (
                      <>
                        <span
                          className="absolute top-1.5 left-2 font-mono-tech text-[9px] uppercase"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {item.ext}
                        </span>
                        <CategoryIcon category={item.category} className={gridConfig.iconCls} />
                      </>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        selection.toggleKey(item.relPath);
                      }}
                      className={`absolute top-1.5 right-1.5 w-4 h-4 rounded-[2px] border flex items-center justify-center transition-opacity cursor-pointer ${
                        isSelected
                          ? "opacity-100"
                          : "opacity-0 group-hover:opacity-90"
                      }`}
                      style={{
                        borderColor: isSelected ? "var(--accent)" : "rgba(255,255,255,0.65)",
                        backgroundColor: isSelected ? "var(--accent)" : "rgba(0,0,0,0.45)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 stroke-[2]" />}
                    </button>
                  </div>

                  <div className={viewMode === "medium" ? "px-2 py-1.5" : "px-2.5 py-2"}>
                    {isRenaming ? (
                      <input
                        type="text"
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onBlur={() => void handleCommitRename(item)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleCommitRename(item);
                          if (e.key === "Escape") setRenamingPath(null);
                        }}
                        className="h-5 px-1 rounded-[2px] border text-[11px] outline-none w-full"
                        style={{
                          borderColor: "var(--accent)",
                          backgroundColor: "var(--bg-canvas)",
                          color: "var(--ink-primary)",
                        }}
                      />
                    ) : (
                      <div
                        className={
                          viewMode === "medium"
                            ? "text-[11px] font-light truncate text-center"
                            : "text-[12px] font-light truncate"
                        }
                        style={{ color: "var(--ink-primary)" }}
                        title={item.name}
                      >
                        {item.name}
                      </div>
                    )}

                    {viewMode !== "medium" && (
                      <div
                        className="font-mono-tech text-[10px] mt-0.5 flex items-center justify-between gap-2"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <span>{item.sizeLabel}</span>
                        <div
                          className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => void revealInExplorer(item.path)}
                            className="p-0.5 hover:text-[var(--ink-primary)] cursor-pointer"
                            title="Reveal in Explorer"
                          >
                            <FolderOpen className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void flickBatchToAshtray([item])}
                            className="p-0.5 hover:text-[var(--accent)] cursor-pointer"
                            title="Flick to Ashtray"
                          >
                            <Flame className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Floating Multi-select Batch Action Dock (zero layout shift) */}
      <FloatingSelectionDock
        count={selectedItems.length}
        totalCount={filtered.length}
        onSelectAll={() => selection.selectAll(orderedKeys)}
        onClear={selection.clearSelection}
      >
        {activeWorkspaceId && (
          <>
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
              <span>Move to Workspace</span>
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
              <span>Copy</span>
            </button>
          </>
        )}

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
          <span>Ashtray</span>
        </button>
      </FloatingSelectionDock>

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
