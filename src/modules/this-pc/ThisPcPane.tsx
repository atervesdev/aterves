import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Disc,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  Film,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Home,
  Image as ImageIcon,
  Monitor,
  Music,
  Network,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Scissors,
  Search,
  Terminal,
  Trash2,
  Usb,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import { resolveEditorModule } from "../../core/registry";
import type {
  FileCategory,
  LibraryBucket,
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
import { openInTerminal, openWithDefault, revealInExplorer } from "../explorer/api";
import {
  copyOrMovePcItems,
  createPcFolder,
  listPcDirectory,
  listPcOverview,
  pinPcFolder,
  renamePcItem,
  transferPcToLibrary,
  transferPcToWorkspace,
  trashPcItems,
  unpinPcFolder,
  type DriveInfo,
  type PcConflictStrategy,
  type PcDirectorySnapshot,
  type PcEntry,
  type PcOverview,
  type QuickLocation,
} from "./api";

interface ThisPcPaneProps {
  t: Dictionary;
  bilingual: boolean;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  activeRelDir: string;
  onWorkspaceMutated: () => Promise<void>;
  onLibraryMutated: () => void;
  onOpenInAtelier: (item: WorkspaceItem) => void;
  isActive?: boolean;
}

interface PendingConflictPrompt {
  existingName: string;
  suggestedName: string;
  remainingCount: number;
  resolve: (decision: { choice: FileConflictChoice; applyToAll: boolean } | null) => void;
}

interface PcClipboardState {
  mode: "copy" | "cut";
  paths: string[];
}

const LIBRARY_BUCKETS: { id: LibraryBucket; label: string }[] = [
  { id: "documents", label: "Documents" },
  { id: "pictures", label: "Pictures" },
  { id: "audio", label: "Audio" },
  { id: "videos", label: "Videos" },
];

function DriveIcon({ type }: { type: DriveInfo["driveType"] }) {
  const cls = "w-4 h-4 stroke-[1.35] shrink-0";
  const style = { color: "var(--accent)" };
  switch (type) {
    case "removable":
      return <Usb className={cls} style={style} />;
    case "network":
      return <Network className={cls} style={style} />;
    case "optical":
      return <Disc className={cls} style={style} />;
    default:
      return <HardDrive className={cls} style={style} />;
  }
}

function QuickLocationIcon({ kind }: { kind: QuickLocation["kind"] }) {
  const cls = "w-3.5 h-3.5 stroke-[1.35] shrink-0";
  const style = { color: kind === "atelier" ? "var(--accent)" : "var(--ink-secondary)" };
  switch (kind) {
    case "desktop":
      return <Monitor className={cls} style={style} />;
    case "documents":
      return <FileText className={cls} style={style} />;
    case "downloads":
      return <Download className={cls} style={style} />;
    case "pictures":
      return <ImageIcon className={cls} style={style} />;
    case "videos":
      return <Film className={cls} style={style} />;
    case "music":
      return <Music className={cls} style={style} />;
    case "home":
      return <Home className={cls} style={style} />;
    case "atelier":
      return <BookOpen className={cls} style={style} />;
  }
}

function EntryIcon({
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

function toPseudoWorkspaceItem(entry: PcEntry): WorkspaceItem {
  return {
    id: `pc:${entry.path}`,
    index: "PC",
    name: entry.name,
    ext: entry.ext,
    category: entry.category,
    path: entry.path,
    relPath: entry.path,
    sizeBytes: entry.sizeBytes,
    sizeLabel: entry.sizeLabel,
    modified: entry.modified,
    tags: [],
    note: "",
  };
}

function driveTypeTag(type: DriveInfo["driveType"]): string {
  switch (type) {
    case "removable":
      return "USB";
    case "network":
      return "NET";
    case "optical":
      return "OPTICAL";
    case "ram":
      return "RAM";
    default:
      return "LOCAL";
  }
}

export function ThisPcPane({
  t,
  bilingual,
  activeWorkspaceId,
  activeWorkspaceName,
  activeRelDir,
  onWorkspaceMutated,
  onLibraryMutated,
  onOpenInAtelier,
  isActive = true,
}: ThisPcPaneProps) {
  const [overview, setOverview] = useState<PcOverview | null>(null);
  const [currentPath, setCurrentPath] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<PcDirectorySnapshot | null>(null);
  const [history, setHistory] = useState<(string | null)[]>([null]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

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
  } = useExplorerDisplayPrefs("this-pc");
  const [showHidden, setShowHidden] = useState(false);

  const [editingAddress, setEditingAddress] = useState(false);
  const [addressDraft, setAddressDraft] = useState("");

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [libMenuOpen, setLibMenuOpen] = useState(false);

  const [clipboard, setClipboard] = useState<PcClipboardState | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflictPrompt, setConflictPrompt] = useState<PendingConflictPrompt | null>(null);

  const selection = useMultiSelect<string>();
  const noticeTimerRef = useRef<number | null>(null);
  const addressInputRef = useRef<HTMLInputElement>(null);
  const libMenuRef = useRef<HTMLDivElement>(null);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setStatusNotice(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!libMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!libMenuRef.current?.contains(e.target as Node)) {
        setLibMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [libMenuOpen]);

  const loadOverview = useCallback(async () => {
    try {
      const ov = await listPcOverview();
      setOverview(ov);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const loadCurrent = useCallback(
    async (targetPath: string | null, hiddenFlag: boolean) => {
      setLoading(true);
      setErrorMsg(null);
      setConfirmTrash(false);
      setLibMenuOpen(false);
      try {
        if (!targetPath) {
          const ov = await listPcOverview();
          setOverview(ov);
          setSnapshot(null);
        } else {
          const snap = await listPcDirectory(targetPath, hiddenFlag);
          setSnapshot(snap);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadCurrent(currentPath, showHidden);
  }, [currentPath, showHidden, loadCurrent]);

  const navigateTo = useCallback(
    (nextPath: string | null) => {
      const trimmed = nextPath?.trim() || null;
      setCurrentPath(trimmed);
      setQuery("");
      setEditingAddress(false);
      setCreatingFolder(false);
      setRenamingPath(null);
      setConfirmTrash(false);
      selection.clearSelection();
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        if (sliced[sliced.length - 1] === trimmed) return sliced;
        const next = [...sliced, trimmed].slice(-40);
        setHistoryIdx(next.length - 1);
        return next;
      });
    },
    [historyIdx, selection]
  );

  const goBack = useCallback(() => {
    if (historyIdx <= 0) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    setCurrentPath(history[nextIdx]);
    setQuery("");
    setEditingAddress(false);
    selection.clearSelection();
  }, [history, historyIdx, selection]);

  const goForward = useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    setCurrentPath(history[nextIdx]);
    setQuery("");
    setEditingAddress(false);
    selection.clearSelection();
  }, [history, historyIdx, selection]);

  const goUp = useCallback(() => {
    if (!currentPath) return;
    if (snapshot?.parentPath) {
      navigateTo(snapshot.parentPath);
    } else {
      navigateTo(null);
    }
  }, [currentPath, snapshot?.parentPath, navigateTo]);

  const items = snapshot?.items ?? [];
  const filteredItems = useMemo(() => {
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

  const orderedPaths = useMemo(() => filteredItems.map((it) => it.path), [filteredItems]);
  const selectedItems = useMemo(
    () => items.filter((it) => selection.selectedSet.has(it.path)),
    [items, selection.selectedSet]
  );

  // Prune stale selections when directory reloads
  useEffect(() => {
    const valid = new Set(items.map((it) => it.path));
    if (selection.selectedKeys.some((k) => !valid.has(k))) {
      selection.setSelection(selection.selectedKeys.filter((k) => valid.has(k)));
    }
  }, [items, selection]);

  const isCurrentPinned = useMemo(() => {
    if (!currentPath || !overview) return false;
    const norm = currentPath.replace(/[\\/]+$/, "").toLowerCase();
    return overview.pinnedFolders.some(
      (p) => p.path.replace(/[\\/]+$/, "").toLowerCase() === norm
    );
  }, [currentPath, overview]);

  const handleTogglePinCurrent = useCallback(async () => {
    if (!currentPath) return;
    try {
      const nextPins = isCurrentPinned
        ? await unpinPcFolder(currentPath)
        : await pinPcFolder(currentPath);
      setOverview((prev) => (prev ? { ...prev, pinnedFolders: nextPins } : prev));
      flashNotice(isCurrentPinned ? "Unpinned folder" : "Pinned folder to This PC");
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    }
  }, [currentPath, isCurrentPinned, flashNotice]);

  const handleUnpin = useCallback(
    async (path: string) => {
      try {
        const nextPins = await unpinPcFolder(path);
        setOverview((prev) => (prev ? { ...prev, pinnedFolders: nextPins } : prev));
        flashNotice("Removed pinned folder");
      } catch (err) {
        flashNotice(err instanceof Error ? err.message : String(err));
      }
    },
    [flashNotice]
  );

  const openEntry = useCallback(
    (entry: PcEntry) => {
      if (entry.isDir) {
        navigateTo(entry.path);
        return;
      }
      const pseudo = toPseudoWorkspaceItem(entry);
      const editorMod = resolveEditorModule(pseudo);
      if (editorMod) {
        onOpenInAtelier(pseudo);
      } else {
        void openWithDefault(entry.path);
      }
    },
    [navigateTo, onOpenInAtelier]
  );

  const askConflictDecision = useCallback(
    (existingName: string, suggestedName: string, remainingCount: number) =>
      new Promise<{ choice: FileConflictChoice; applyToAll: boolean } | null>((resolve) => {
        setConflictPrompt({ existingName, suggestedName, remainingCount, resolve });
      }),
    []
  );

  const handleTransferToWorkspace = useCallback(
    async (targets: PcEntry[], copyMode: boolean) => {
      if (!activeWorkspaceId || targets.length === 0 || busy) return;
      setBusy(true);
      let appliedStrategy: FileConflictChoice | null = null;
      let okCount = 0;
      let skippedCount = 0;
      let cancelled = false;

      try {
        for (let idx = 0; idx < targets.length; idx += 1) {
          const item = targets[idx];
          if (appliedStrategy === "skip") {
            skippedCount += 1;
            continue;
          }
          const initialStrategy: PcConflictStrategy =
            appliedStrategy === "replace"
              ? "replace"
              : appliedStrategy === "rename"
              ? "rename"
              : "ask";

          let res = await transferPcToWorkspace(
            item.path,
            activeWorkspaceId,
            activeRelDir,
            copyMode,
            initialStrategy
          );

          if (res.status === "conflict") {
            const decision = await askConflictDecision(
              res.existingName || item.name,
              res.suggestedName || item.name,
              targets.length - idx - 1
            );
            if (!decision) {
              cancelled = true;
              break;
            }
            if (decision.applyToAll) {
              appliedStrategy = decision.choice;
            }
            if (decision.choice === "skip") {
              skippedCount += 1;
              continue;
            }
            res = await transferPcToWorkspace(
              item.path,
              activeWorkspaceId,
              activeRelDir,
              copyMode,
              decision.choice
            );
          }

          if (res.status === "ok") {
            okCount += 1;
          }
        }

        if (okCount > 0) {
          await onWorkspaceMutated();
          if (!copyMode) {
            selection.clearSelection();
            await loadCurrent(currentPath, showHidden);
          }
        }

        const verb = copyMode ? "Copied" : "Moved";
        if (okCount > 0) {
          const skipSuffix = skippedCount > 0 ? ` · ${skippedCount} skipped` : "";
          const cancelSuffix = cancelled ? " · stopped" : "";
          flashNotice(
            `${verb} ${okCount} item${okCount > 1 ? "s" : ""} → ${activeWorkspaceName}${skipSuffix}${cancelSuffix}`
          );
        } else if (skippedCount > 0) {
          flashNotice(`Skipped ${skippedCount} conflicting item${skippedCount > 1 ? "s" : ""}`);
        }
      } catch (err) {
        flashNotice(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [
      activeWorkspaceId,
      activeRelDir,
      activeWorkspaceName,
      askConflictDecision,
      busy,
      currentPath,
      flashNotice,
      loadCurrent,
      onWorkspaceMutated,
      selection,
      showHidden,
    ]
  );

  const handleTransferToLibrary = useCallback(
    async (targets: PcEntry[], explicitBucket: LibraryBucket | null, copyMode = false) => {
      if (targets.length === 0 || busy) return;
      setBusy(true);
      setLibMenuOpen(false);
      let okCount = 0;
      const errors: string[] = [];

      try {
        for (const item of targets) {
          try {
            await transferPcToLibrary(item.path, explicitBucket, copyMode);
            okCount += 1;
          } catch (err) {
            errors.push(`${item.name}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }
        if (okCount > 0) {
          onLibraryMutated();
          if (!copyMode) {
            selection.clearSelection();
            await loadCurrent(currentPath, showHidden);
          }
        }
        if (okCount > 0 && errors.length === 0) {
          const targetLabel = explicitBucket ? `Library/${explicitBucket}` : "Shared Library";
          flashNotice(
            `${copyMode ? "Copied" : "Moved"} ${okCount} item${okCount > 1 ? "s" : ""} → ${targetLabel}`
          );
        } else if (okCount > 0) {
          flashNotice(`Moved ${okCount} to Library · ${errors.length} skipped (unsupported format)`);
        } else if (errors.length > 0) {
          flashNotice(errors[0]);
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, currentPath, flashNotice, loadCurrent, onLibraryMutated, selection, showHidden]
  );

  const handleCreateFolder = useCallback(async () => {
    if (!currentPath) return;
    const clean = newFolderName.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await createPcFolder(currentPath, clean);
      setCreatingFolder(false);
      setNewFolderName("");
      await loadCurrent(currentPath, showHidden);
      flashNotice(`Created folder "${clean}"`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [currentPath, newFolderName, loadCurrent, showHidden, flashNotice]);

  const handleCommitRename = useCallback(async () => {
    if (!renamingPath) return;
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingPath(null);
      return;
    }
    setBusy(true);
    try {
      await renamePcItem(renamingPath, clean);
      setRenamingPath(null);
      setRenameDraft("");
      await loadCurrent(currentPath, showHidden);
      flashNotice(`Renamed to "${clean}"`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [renamingPath, renameDraft, currentPath, showHidden, loadCurrent, flashNotice]);

  const handlePasteClipboard = useCallback(async () => {
    if (!currentPath || !clipboard || clipboard.paths.length === 0 || busy) return;
    setBusy(true);
    try {
      const copyMode = clipboard.mode === "copy";
      const res = await copyOrMovePcItems(clipboard.paths, currentPath, copyMode);
      if (!copyMode && res.okCount > 0) {
        setClipboard(null);
      }
      await loadCurrent(currentPath, showHidden);
      if (res.errors.length > 0) {
        flashNotice(
          `${copyMode ? "Copied" : "Moved"} ${res.okCount} · ${res.errors[0]}`
        );
      } else if (res.okCount > 0) {
        flashNotice(`${copyMode ? "Copied" : "Moved"} ${res.okCount} item${res.okCount > 1 ? "s" : ""}`);
      }
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [currentPath, clipboard, busy, loadCurrent, showHidden, flashNotice]);

  const handleTrashSelected = useCallback(async () => {
    if (selectedItems.length === 0 || busy) return;
    setBusy(true);
    setConfirmTrash(false);
    try {
      const res = await trashPcItems(selectedItems.map((it) => it.path));
      selection.clearSelection();
      await loadCurrent(currentPath, showHidden);
      if (res.errors.length > 0) {
        flashNotice(`Sent ${res.okCount} to Recycle Bin · ${res.errors[0]}`);
      } else if (res.okCount > 0) {
        flashNotice(
          `Sent ${res.okCount} item${res.okCount > 1 ? "s" : ""} to Windows Recycle Bin`
        );
      }
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [selectedItems, busy, selection, loadCurrent, currentPath, showHidden, flashNotice]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      // Ctrl+L focuses editable path address bar
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setAddressDraft(currentPath ?? "");
        setEditingAddress(true);
        window.setTimeout(() => addressInputRef.current?.select(), 20);
        return;
      }

      if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        goBack();
        return;
      }
      if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        goForward();
        return;
      }
      if (inInput) return;

      if (e.key === "Backspace" && currentPath) {
        e.preventDefault();
        goUp();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && currentPath) {
        e.preventDefault();
        selection.selectAll(orderedPaths);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && selectedItems.length > 0) {
        e.preventDefault();
        setClipboard({ mode: "copy", paths: selectedItems.map((i) => i.path) });
        flashNotice(`Copied ${selectedItems.length} item${selectedItems.length > 1 ? "s" : ""}`);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x" && selectedItems.length > 0) {
        e.preventDefault();
        setClipboard({ mode: "cut", paths: selectedItems.map((i) => i.path) });
        flashNotice(`Cut ${selectedItems.length} item${selectedItems.length > 1 ? "s" : ""}`);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v" && currentPath && clipboard) {
        e.preventDefault();
        void handlePasteClipboard();
        return;
      }
      if (e.key === "F2" && selectedItems.length === 1) {
        e.preventDefault();
        setRenamingPath(selectedItems[0].path);
        setRenameDraft(selectedItems[0].name);
        return;
      }
      if (e.key === "Enter" && selectedItems.length === 1) {
        e.preventDefault();
        openEntry(selectedItems[0]);
        return;
      }
      if (e.key === "Delete" && selectedItems.length > 0) {
        e.preventDefault();
        setConfirmTrash(true);
        return;
      }
      if (e.key === "Escape") {
        setConfirmTrash(false);
        setRenamingPath(null);
        setCreatingFolder(false);
        setLibMenuOpen(false);
        if (selection.count > 0) selection.clearSelection();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isActive,
    currentPath,
    goBack,
    goForward,
    goUp,
    selection,
    orderedPaths,
    selectedItems,
    clipboard,
    handlePasteClipboard,
    openEntry,
    flashNotice,
  ]);

  const anySortableToLibrary = selectedItems.some((it) => Boolean(it.libraryBucket));

  return (
    <div
      className="relative flex-1 min-h-0 flex flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Header & Navigation Bar */}
      <div
        className="shrink-0 px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2.5"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        {/* Left: Nav buttons + Breadcrumbs / Editable Address Bar */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={goBack}
              disabled={historyIdx <= 0}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Back (Alt+Left)"
            >
              <ArrowLeft className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>
            <button
              type="button"
              onClick={goForward}
              disabled={historyIdx >= history.length - 1}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Forward (Alt+Right)"
            >
              <ArrowRight className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>
            <button
              type="button"
              onClick={goUp}
              disabled={!currentPath}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Up (Backspace)"
            >
              <ArrowUp className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>
          </div>

          {/* Address / Breadcrumb Bar */}
          <div
            className="flex-1 min-w-[200px] h-7 px-2 border rounded-[2px] flex items-center gap-1 overflow-hidden"
            style={{
              borderColor: editingAddress ? "var(--accent)" : "var(--rule)",
              backgroundColor: "var(--bg-canvas)",
            }}
          >
            {editingAddress ? (
              <form
                className="flex-1 flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = addressDraft.trim();
                  setEditingAddress(false);
                  navigateTo(val || null);
                }}
              >
                <input
                  ref={addressInputRef}
                  type="text"
                  value={addressDraft}
                  onChange={(e) => setAddressDraft(e.target.value)}
                  onBlur={() => setEditingAddress(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setEditingAddress(false);
                    }
                  }}
                  placeholder="Type a Windows path (e.g. D:\Projects) or leave blank for This PC..."
                  className="flex-1 bg-transparent outline-none font-mono-tech text-[11px]"
                  style={{ color: "var(--ink-primary)" }}
                  autoFocus
                />
              </form>
            ) : (
              <div
                className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar cursor-text"
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    setAddressDraft(currentPath ?? "");
                    setEditingAddress(true);
                  }
                }}
                title="Click empty space or press Ctrl+L to type a path"
              >
                <button
                  type="button"
                  onClick={() => navigateTo(null)}
                  className="px-1.5 h-5 rounded-[2px] flex items-center gap-1.5 shrink-0 hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    color: !currentPath ? "var(--accent)" : "var(--ink-secondary)",
                  }}
                >
                  <Monitor className="w-3 h-3 stroke-[1.4]" />
                  <span className="text-[11px] font-normal">This PC</span>
                  {bilingual && !currentPath && (
                    <span
                      className="font-jp-display text-[9.5px] font-extralight"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      PC・ドライブ
                    </span>
                  )}
                </button>

                {snapshot?.breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === snapshot.breadcrumbs.length - 1;
                  return (
                    <div key={crumb.path} className="flex items-center gap-0.5 shrink-0">
                      <ChevronRight
                        className="w-3 h-3 stroke-[1.3]"
                        style={{ color: "var(--ink-faint)" }}
                      />
                      <button
                        type="button"
                        onClick={() => navigateTo(crumb.path)}
                        className="px-1.5 h-5 rounded-[2px] text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer truncate max-w-[180px]"
                        style={{
                          color: isLast ? "var(--ink-primary)" : "var(--ink-muted)",
                          fontWeight: isLast ? 500 : 300,
                        }}
                      >
                        {crumb.label}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Filter + View + Folder Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {currentPath && (
            <>
              <div
                className="h-7 px-2 border rounded-[2px] flex items-center gap-1.5 w-[160px]"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-canvas)",
                }}
              >
                <Search className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-faint)" }} />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter..."
                  className="flex-1 min-w-0 bg-transparent outline-none text-[11px]"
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

              <button
                type="button"
                onClick={() => setShowHidden((v) => !v)}
                className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: showHidden ? "var(--accent)" : "var(--rule)",
                  color: showHidden ? "var(--accent)" : "var(--ink-muted)",
                  backgroundColor: showHidden ? "var(--accent-soft)" : "transparent",
                }}
                title={
                  showHidden
                    ? "Hide hidden/system files"
                    : `Show hidden/system files (${snapshot?.hiddenCount ?? 0})`
                }
              >
                {showHidden ? (
                  <Eye className="w-3 h-3 stroke-[1.35]" />
                ) : (
                  <EyeOff className="w-3 h-3 stroke-[1.35]" />
                )}
                <span>{snapshot?.hiddenCount ?? 0}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleTogglePinCurrent()}
                className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: isCurrentPinned ? "var(--accent)" : "var(--rule)",
                  color: isCurrentPinned ? "var(--accent)" : "var(--ink-secondary)",
                  backgroundColor: isCurrentPinned ? "var(--accent-soft)" : "transparent",
                }}
                title={isCurrentPinned ? "Unpin folder" : "Pin folder to This PC"}
              >
                {isCurrentPinned ? (
                  <PinOff className="w-3.5 h-3.5 stroke-[1.35]" />
                ) : (
                  <Pin className="w-3.5 h-3.5 stroke-[1.35]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreatingFolder((v) => !v);
                  setNewFolderName("");
                }}
                className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                title="New folder"
              >
                <FolderPlus className="w-3.5 h-3.5 stroke-[1.35]" />
              </button>

              {clipboard && clipboard.paths.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handlePasteClipboard()}
                  disabled={busy}
                  className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderColor: "var(--accent)",
                    color: "var(--accent)",
                    backgroundColor: "var(--accent-soft)",
                  }}
                  title={`Paste ${clipboard.paths.length} ${clipboard.mode === "cut" ? "cut" : "copied"} item(s)`}
                >
                  <ClipboardPaste className="w-3 h-3 stroke-[1.4]" />
                  <span>PASTE ({clipboard.paths.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void openInTerminal(currentPath)}
                className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                title="Open in Terminal"
              >
                <Terminal className="w-3.5 h-3.5 stroke-[1.35]" />
              </button>

              <button
                type="button"
                onClick={() => void revealInExplorer(currentPath)}
                className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                title="Open in Windows Explorer"
              >
                <FolderOpen className="w-3.5 h-3.5 stroke-[1.35]" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => void loadCurrent(currentPath, showHidden)}
            className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 stroke-[1.35] ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* File Explorer Command Strip: Filter | Sort + Dir | View (when inside a directory) */}
      {currentPath && (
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
          filteredCount={filteredItems.length}
          totalCount={items.length}
          isFiltered={isFiltered}
        />
      )}

      {/* New Folder Inline Row */}
      {creatingFolder && currentPath && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreateFolder();
          }}
          className="shrink-0 px-4 py-2 border-b flex items-center gap-2"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <FolderPlus className="w-3.5 h-3.5 stroke-[1.35]" style={{ color: "var(--accent)" }} />
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="New folder name..."
            className="flex-1 max-w-[300px] h-7 px-2 border rounded-[2px] bg-transparent outline-none text-[11.5px]"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
            autoFocus
          />
          <button
            type="submit"
            disabled={!newFolderName.trim() || busy}
            className="h-7 px-3 rounded-[2px] text-[11px] font-normal disabled:opacity-40 cursor-pointer"
            style={{ backgroundColor: "var(--accent)", color: "var(--bg-canvas)" }}
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setCreatingFolder(false)}
            className="h-7 px-2.5 rounded-[2px] border text-[11px] font-light cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
          >
            Cancel
          </button>
        </form>
      )}

      {/* Status / Error Banner */}
      {(statusNotice || errorMsg) && (
        <div
          className="shrink-0 px-4 py-1.5 border-b font-mono-tech text-[10.5px] flex items-center justify-between gap-2"
          style={{
            borderColor: errorMsg ? "var(--accent)" : "var(--rule)",
            backgroundColor: errorMsg ? "var(--accent-soft)" : "var(--bg-surface)",
            color: errorMsg ? "var(--accent)" : "var(--ink-secondary)",
          }}
        >
          <span className="truncate">{errorMsg || statusNotice}</span>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setStatusNotice(null);
            }}
            className="cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Main Content Body */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto select-none ${
          !currentPath ? "px-5 py-4" : "pb-20"
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget && currentPath) {
            selection.clearSelection();
          }
        }}
      >
        {!currentPath ? (
          /* ---------------- THIS PC OVERVIEW ---------------- */
          <div className="max-w-[980px] mx-auto space-y-6 pb-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="flex items-baseline gap-2.5">
                  <h1
                    className="atelier-title text-[16px]"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    This PC
                  </h1>
                  {bilingual && (
                    <span
                      className="font-jp-display text-[11px] tracking-[0.16em] font-extralight"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      PC・ドライブ
                    </span>
                  )}
                </div>
                <p
                  className="text-[11.5px] font-light mt-0.5"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Browse local drives &amp; system folders without SQLite bloat. Pull files into your active workspace or Shared Library anytime.
                </p>
              </div>
              <span
                className="font-mono-tech text-[10px]"
                style={{ color: "var(--ink-faint)" }}
              >
                CTRL+L FOR PATH
              </span>
            </div>

            {/* Devices & Drives */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span
                  className="font-mono-tech text-[10px] uppercase tracking-[0.16em]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  DEVICES &amp; DRIVES // {overview?.drives.length ?? 0}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(overview?.drives ?? []).map((drive) => (
                  <button
                    key={drive.path}
                    type="button"
                    onClick={() => navigateTo(drive.path)}
                    className="p-3.5 border rounded-[2px] text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer space-y-2.5"
                    style={{
                      borderColor: "var(--rule)",
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <DriveIcon type={drive.driveType} />
                        <span
                          className="text-[12.5px] font-normal truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {drive.label} ({drive.letter})
                        </span>
                      </div>
                      <span
                        className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border shrink-0"
                        style={{
                          borderColor: "var(--rule)",
                          color: "var(--ink-faint)",
                        }}
                      >
                        {driveTypeTag(drive.driveType)}
                      </span>
                    </div>

                    {/* Storage bar */}
                    <div className="space-y-1">
                      <div
                        className="h-1.5 w-full rounded-[1px] overflow-hidden"
                        style={{ backgroundColor: "var(--bg-active)" }}
                      >
                        <div
                          className="h-full transition-all"
                          style={{
                            width: `${Math.min(100, Math.max(2, drive.usedPercent))}%`,
                            backgroundColor:
                              drive.usedPercent > 88
                                ? "var(--accent)"
                                : "var(--ink-secondary)",
                          }}
                        />
                      </div>
                      <div
                        className="flex items-center justify-between font-mono-tech text-[10px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <span>{drive.freeLabel} free</span>
                        <span>{drive.totalLabel}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Quick Access OS Folders */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="font-mono-tech text-[10px] uppercase tracking-[0.16em]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  QUICK ACCESS // SYSTEM FOLDERS
                </span>
                <span
                  className="font-mono-tech text-[9.5px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  DOCUMENTS IS ALWAYS MANUAL-ONLY
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(overview?.quickAccess ?? [])
                  .filter((q) => q.exists)
                  .map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => navigateTo(loc.path)}
                      className="px-3 py-2.5 border rounded-[2px] flex items-center gap-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      style={{
                        borderColor:
                          loc.kind === "atelier" ? "var(--rule-strong)" : "var(--rule)",
                        backgroundColor: "var(--bg-surface)",
                      }}
                    >
                      <QuickLocationIcon kind={loc.kind} />
                      <div className="min-w-0">
                        <div
                          className="text-[12px] font-normal truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {loc.name}
                        </div>
                        <div
                          className="font-mono-tech text-[9.5px] truncate"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {loc.path}
                        </div>
                      </div>
                    </button>
                  ))}
              </div>
            </section>

            {/* Custom Pinned Folders */}
            <section className="space-y-2.5">
              <span
                className="font-mono-tech text-[10px] uppercase tracking-[0.16em] block"
                style={{ color: "var(--ink-faint)" }}
              >
                PINNED FOLDERS // {overview?.pinnedFolders.length ?? 0}
              </span>

              {overview && overview.pinnedFolders.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {overview.pinnedFolders.map((pin) => (
                    <div
                      key={pin.path}
                      className="px-3 py-2 border rounded-[2px] flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors"
                      style={{
                        borderColor: "var(--rule)",
                        backgroundColor: "var(--bg-surface)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => navigateTo(pin.path)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Pin
                          className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                          style={{ color: "var(--accent)" }}
                        />
                        <div className="min-w-0">
                          <div
                            className="text-[12px] font-normal truncate"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {pin.label}
                          </div>
                          <div
                            className="font-mono-tech text-[9.5px] truncate"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            {pin.path}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUnpin(pin.path)}
                        className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                        title="Unpin"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  className="px-4 py-3 border rounded-[2px] text-[11.5px] font-light"
                  style={{
                    borderColor: "var(--rule)",
                    color: "var(--ink-faint)",
                  }}
                >
                  Open any folder and click the Pin icon in the top bar to bookmark frequently visited locations here.
                </div>
              )}
            </section>
          </div>
        ) : loading && items.length === 0 ? (
          <div
            className="h-48 flex items-center justify-center font-mono-tech text-[11px]"
            style={{ color: "var(--ink-faint)" }}
          >
            READING DIRECTORY...
          </div>
        ) : filteredItems.length === 0 ? (
          <div
            className="h-48 flex flex-col items-center justify-center gap-2.5 text-center"
            style={{ color: "var(--ink-faint)" }}
          >
            <Folder className="w-7 h-7 stroke-[1.1]" />
            <div className="font-mono-tech text-[11px]">
              {isFiltered ? "NO MATCHING ITEMS" : "FOLDER IS EMPTY"}
            </div>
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
          /* ---------------- DETAILS VIEW ---------------- */
          <div className="min-w-0">
            {/* Sticky Sortable Header Row */}
            <div
              className="sticky top-0 z-10 grid grid-cols-[minmax(180px,1fr)_72px_92px_132px] items-center gap-3 px-4 h-[28px] border-b font-mono-tech text-[9.5px] tracking-[0.08em]"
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
            </div>

            <div className="px-2 py-1.5 space-y-[1px]">
              {filteredItems.map((entry) => {
                const selected = selection.selectedSet.has(entry.path);
                const isRenaming = renamingPath === entry.path;
                return (
                  <div
                    key={entry.path}
                    onClick={(e) => selection.handleItemClick(entry.path, orderedPaths, e)}
                    onDoubleClick={() => openEntry(entry)}
                    className="grid grid-cols-[minmax(180px,1fr)_72px_92px_132px] gap-3 px-2 h-[34px] rounded-[2px] items-center cursor-pointer select-none hover:bg-[var(--bg-hover)] transition-colors duration-100"
                    style={{
                      backgroundColor: selected ? "var(--bg-active)" : "transparent",
                      opacity: entry.isHidden ? 0.65 : 1,
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <EntryIcon category={entry.category} className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
                      {isRenaming ? (
                        <form
                          className="flex-1 min-w-0"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleCommitRename();
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => void handleCommitRename()}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                e.stopPropagation();
                                setRenamingPath(null);
                              }
                            }}
                            className="w-full h-6 px-1.5 border rounded-[2px] text-[12px] bg-transparent outline-none"
                            style={{
                              borderColor: "var(--accent)",
                              color: "var(--ink-primary)",
                            }}
                            autoFocus
                          />
                        </form>
                      ) : (
                        <span
                          className="text-[12.5px] truncate"
                          style={{
                            color: "var(--ink-primary)",
                            fontWeight: selected || entry.isDir ? 400 : 300,
                          }}
                          title={entry.name}
                        >
                          {entry.name}
                        </span>
                      )}
                    </div>

                    <span
                      className="font-mono-tech text-[10px] uppercase truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {entry.ext}
                    </span>
                    <span
                      className="font-mono-tech text-[10.5px] font-light text-right tabular-nums truncate"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {entry.sizeLabel}
                    </span>
                    <span
                      className="font-mono-tech text-[10px] font-light text-right hidden sm:inline tabular-nums truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {entry.modified}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : viewMode === "list" ? (
          /* ---------------- LIST VIEW (compact dense rows) ---------------- */
          <div className="px-3 py-2.5 space-y-[1px]">
            {filteredItems.map((entry) => {
              const selected = selection.selectedSet.has(entry.path);
              const isRenaming = renamingPath === entry.path;
              return (
                <div
                  key={entry.path}
                  onClick={(e) => selection.handleItemClick(entry.path, orderedPaths, e)}
                  onDoubleClick={() => openEntry(entry)}
                  className="flex items-center gap-2.5 px-2.5 h-[28px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    backgroundColor: selected ? "var(--bg-active)" : "transparent",
                    opacity: entry.isHidden ? 0.65 : 1,
                  }}
                >
                  <EntryIcon category={entry.category} className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
                  {isRenaming ? (
                    <form
                      className="flex-1 min-w-0"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleCommitRename();
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => void handleCommitRename()}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setRenamingPath(null);
                          }
                        }}
                        className="h-5 px-1.5 border rounded-[2px] text-[12px] bg-transparent outline-none w-full max-w-[280px]"
                        style={{
                          borderColor: "var(--accent)",
                          color: "var(--ink-primary)",
                        }}
                        autoFocus
                      />
                    </form>
                  ) : (
                    <span
                      className="text-[12.5px] truncate"
                      style={{
                        color: "var(--ink-primary)",
                        fontWeight: selected || entry.isDir ? 400 : 300,
                      }}
                      title={entry.name}
                    >
                      {entry.name}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ) : viewMode === "small" ? (
          /* ---------------- SMALL ICONS VIEW ---------------- */
          <div
            className="p-3.5 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-1.5"
            onClick={(e) => {
              if (e.target === e.currentTarget) selection.clearSelection();
            }}
          >
            {filteredItems.map((entry) => {
              const selected = selection.selectedSet.has(entry.path);
              const isRenaming = renamingPath === entry.path;
              return (
                <div
                  key={entry.path}
                  onClick={(e) => {
                    e.stopPropagation();
                    selection.handleItemClick(entry.path, orderedPaths, e);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    openEntry(entry);
                  }}
                  className="flex items-center gap-2 px-2.5 h-[32px] rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    borderColor: selected ? "var(--accent)" : "transparent",
                    backgroundColor: selected ? "var(--bg-active)" : "transparent",
                    opacity: entry.isHidden ? 0.65 : 1,
                  }}
                >
                  <EntryIcon category={entry.category} className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
                  {isRenaming ? (
                    <form
                      className="flex-1 min-w-0"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleCommitRename();
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => void handleCommitRename()}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setRenamingPath(null);
                          }
                        }}
                        className="w-full h-5 px-1 border rounded-[2px] text-[11.5px] bg-transparent outline-none"
                        style={{
                          borderColor: "var(--accent)",
                          color: "var(--ink-primary)",
                        }}
                        autoFocus
                      />
                    </form>
                  ) : (
                    <span
                      className="text-[12px] truncate"
                      style={{
                        color: "var(--ink-primary)",
                        fontWeight: selected ? 400 : 300,
                      }}
                      title={entry.name}
                    >
                      {entry.name}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ) : isIconGrid ? (
          /* ---------------- MEDIUM / LARGE / EXTRA LARGE ICONS VIEW ---------------- */
          <div
            className="p-4 grid gap-3"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${gridConfig.minCol}px, 1fr))`,
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) selection.clearSelection();
            }}
          >
            {filteredItems.map((entry) => {
              const selected = selection.selectedSet.has(entry.path);
              const isRenaming = renamingPath === entry.path;
              const isImage = !entry.isDir && entry.category === "image";
              const isVideo = !entry.isDir && entry.category === "video";
              const thumbUrl =
                isImage && isTauriRuntime() ? convertFileSrc(entry.path) : null;

              return (
                <div
                  key={entry.path}
                  onClick={(e) => {
                    e.stopPropagation();
                    selection.handleItemClick(entry.path, orderedPaths, e);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    openEntry(entry);
                  }}
                  className="rounded-[3px] border flex flex-col cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)] overflow-hidden"
                  style={{
                    borderColor: selected ? "var(--accent)" : "var(--rule)",
                    backgroundColor: selected ? "var(--bg-active)" : "var(--bg-elevated)",
                    opacity: entry.isHidden ? 0.65 : 1,
                  }}
                >
                  <div
                    className="relative flex items-center justify-center overflow-hidden"
                    style={{
                      height: gridConfig.previewH,
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={entry.name}
                        loading="lazy"
                        draggable={false}
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    ) : isVideo ? (
                      <VideoThumbnailTile item={entry} iconCls={gridConfig.iconCls} />
                    ) : (
                      <>
                        <span
                          className="absolute top-1.5 left-2 font-mono-tech text-[9px] uppercase"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {entry.ext}
                        </span>
                        <EntryIcon category={entry.category} className={gridConfig.iconCls} />
                      </>
                    )}
                  </div>

                  <div className={viewMode === "medium" ? "px-2 py-1.5" : "px-2.5 py-2"}>
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleCommitRename();
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => void handleCommitRename()}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.stopPropagation();
                              setRenamingPath(null);
                            }
                          }}
                          className="w-full px-1 py-0.5 border rounded-[2px] text-[11px] bg-transparent outline-none"
                          style={{
                            borderColor: "var(--accent)",
                            color: "var(--ink-primary)",
                          }}
                          autoFocus
                        />
                      </form>
                    ) : (
                      <>
                        <div
                          className={
                            viewMode === "medium"
                              ? "text-[11px] font-light truncate text-center"
                              : "text-[12px] font-light truncate"
                          }
                          style={{ color: "var(--ink-primary)" }}
                          title={entry.name}
                        >
                          {entry.name}
                        </div>
                        {viewMode !== "medium" && (
                          <div className="flex items-center justify-between text-[10px] mt-0.5">
                            <span
                              className="font-mono-tech"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              {entry.sizeLabel}
                            </span>
                            <span
                              className="font-mono-tech uppercase truncate max-w-[60px]"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {entry.ext}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Floating Selection Action Dock (zero layout shift, clears bottom footer strip) */}
      {currentPath && (
        <FloatingSelectionDock
          count={selectedItems.length}
          totalCount={filteredItems.length}
          onSelectAll={() => selection.selectAll(orderedPaths)}
          onClear={() => selection.clearSelection()}
          bottomClassName="bottom-10"
        >
          {selectedItems.length === 1 && !selectedItems[0].isDir && (
            <button
              type="button"
              onClick={() => openEntry(selectedItems[0])}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-primary)",
              }}
            >
              <ExternalLink className="w-3 h-3 stroke-[1.35]" />
              <span>Open</span>
            </button>
          )}

          {activeWorkspaceId && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleTransferToWorkspace(selectedItems, false)}
                className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal disabled:opacity-40 cursor-pointer"
                style={{ backgroundColor: "var(--accent)", color: "var(--bg-canvas)" }}
                title={`Move into workspace "${activeWorkspaceName}"`}
              >
                <FolderInput className="w-3 h-3 stroke-[1.4]" />
                <span>Move → {activeWorkspaceName}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleTransferToWorkspace(selectedItems, true)}
                className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-primary)",
                }}
                title={`Copy into workspace "${activeWorkspaceName}"`}
              >
                <Copy className="w-3 h-3 stroke-[1.35]" />
                <span>Copy → WS</span>
              </button>
            </>
          )}

          {/* Move to Library (auto or explicit bucket — opens upward above floating dock) */}
          <div ref={libMenuRef} className="relative">
            <div className="flex items-center">
              {anySortableToLibrary && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTransferToLibrary(selectedItems, null, false)}
                  className="h-7 px-2.5 rounded-l-[2px] border border-r-0 flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--ink-primary)",
                  }}
                  title="Auto-route files into Atelier Library (Documents / Pictures / Audio / Videos)"
                >
                  <BookOpen className="w-3 h-3 stroke-[1.35]" style={{ color: "var(--accent)" }} />
                  <span>Move → Library</span>
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => setLibMenuOpen((v) => !v)}
                className={`h-7 px-2 border flex items-center gap-1 text-[10.5px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer ${
                  anySortableToLibrary ? "rounded-r-[2px]" : "rounded-[2px]"
                }`}
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-secondary)",
                }}
                title="Choose a specific Library bucket"
              >
                {!anySortableToLibrary && (
                  <>
                    <BookOpen className="w-3 h-3 stroke-[1.35]" style={{ color: "var(--accent)" }} />
                    <span>Library</span>
                  </>
                )}
                <span>▴</span>
              </button>
            </div>

            {libMenuOpen && (
              <div
                className="absolute right-0 bottom-[calc(100%+6px)] w-44 border rounded-[2px] py-1 z-40 backdrop-blur-xl shadow-[0_10px_28px_rgba(0,0,0,0.28)]"
                style={{
                  backgroundColor: "var(--bg-glass)",
                  borderColor: "var(--rule-strong)",
                }}
              >
                <div
                  className="px-2.5 py-1 font-mono-tech text-[9.5px] uppercase tracking-[0.12em]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  Move to bucket
                </div>
                {LIBRARY_BUCKETS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => void handleTransferToLibrary(selectedItems, b.id, false)}
                    className="w-full px-2.5 py-1.5 text-left text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    Library / {b.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setClipboard({ mode: "copy", paths: selectedItems.map((i) => i.path) });
              flashNotice(`Copied ${selectedItems.length} item${selectedItems.length > 1 ? "s" : ""}`);
            }}
            className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-secondary)",
            }}
            title="Copy (Ctrl+C)"
          >
            <Copy className="w-3 h-3 stroke-[1.35]" />
          </button>
          <button
            type="button"
            onClick={() => {
              setClipboard({ mode: "cut", paths: selectedItems.map((i) => i.path) });
              flashNotice(`Cut ${selectedItems.length} item${selectedItems.length > 1 ? "s" : ""}`);
            }}
            className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-secondary)",
            }}
            title="Cut (Ctrl+X)"
          >
            <Scissors className="w-3 h-3 stroke-[1.35]" />
          </button>

          {selectedItems.length === 1 && (
            <button
              type="button"
              onClick={() => {
                setRenamingPath(selectedItems[0].path);
                setRenameDraft(selectedItems[0].name);
              }}
              className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-secondary)",
              }}
              title="Rename (F2)"
            >
              <Pencil className="w-3 h-3 stroke-[1.35]" />
            </button>
          )}

          {confirmTrash ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleTrashSelected()}
                className="h-7 px-2.5 rounded-[2px] flex items-center gap-1 text-[10.5px] font-mono-tech cursor-pointer"
                style={{ backgroundColor: "var(--accent)", color: "var(--bg-canvas)" }}
              >
                <Check className="w-3 h-3" />
                <span>RECYCLE BIN ({selectedItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmTrash(false)}
                className="h-7 px-2 rounded-[2px] border text-[10.5px] cursor-pointer"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-muted)",
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmTrash(true)}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-secondary)",
              }}
              title="Send to Windows Recycle Bin (Delete)"
            >
              <Trash2 className="w-3 h-3 stroke-[1.35]" />
              <span>Recycle Bin</span>
            </button>
          )}
        </FloatingSelectionDock>
      )}

      {/* Footer Strip */}
      <div
        className="shrink-0 h-7 px-4 border-t flex items-center justify-between font-mono-tech text-[10px]"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-faint)",
        }}
      >
        <span className="truncate">
          {currentPath
            ? `${filteredItems.length} ITEMS${
                snapshot?.skippedUnreadable
                  ? ` · ${snapshot.skippedUnreadable} PROTECTED SKIPPED`
                  : ""
              }`
            : `${overview?.drives.length ?? 0} DRIVES · NON-INDEXED OS VIEW`}
        </span>
        <span className="shrink-0">
          {clipboard
            ? `CLIPBOARD: ${clipboard.paths.length} (${clipboard.mode.toUpperCase()})`
            : "DELETE → WINDOWS RECYCLE BIN"}
        </span>
      </div>

      {/* Conflict Modal for Workspace Transfers */}
      {conflictPrompt && (
        <FileConflictModal
          existingName={conflictPrompt.existingName}
          suggestedName={conflictPrompt.suggestedName}
          targetLabel={
            activeRelDir
              ? `${activeWorkspaceName}/${activeRelDir}`
              : activeWorkspaceName
          }
          remainingCount={conflictPrompt.remainingCount + 1}
          onResolve={(choice, applyToAll) => {
            const resolver = conflictPrompt.resolve;
            setConflictPrompt(null);
            resolver({ choice, applyToAll });
          }}
          onCancel={() => {
            const resolver = conflictPrompt.resolve;
            setConflictPrompt(null);
            resolver(null);
          }}
        />
      )}
    </div>
  );
}
