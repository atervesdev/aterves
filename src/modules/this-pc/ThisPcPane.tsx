import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { selectFileNameStem } from "../../core/formatting";
import { extractArchive, isArchiveFileName } from "../archive/api";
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
  FilePlus2,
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
  PanelRight,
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
import { resolveEditorModule } from "../../core/registry";
import type {
  BackgroundJob,
  ContextAction,
  DragSourceKind,
  DragState,
  FileCategory,
  FileClipboardState,
  LibraryBucket,
  WorkspaceItem,
} from "../../core/types";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { useMarqueeSelect } from "../../core/hooks/useMarqueeSelect";
import { useVirtualGrid } from "../../core/hooks/useVirtualGrid";
import type { DragStartMeta } from "../../core/hooks/useDragAndDrop";
import { useExplorerDisplayPrefs } from "../../core/hooks/useExplorerDisplayPrefs";
import {
  BASE_FILTER_OPTIONS,
  compareExplorerItems,
  ExplorerCommandStrip,
  FloatingSelectionDock,
  getIconGridConfig,
  ImageThumbnailTile,
  isIconGridView,
  VideoThumbnailTile,
} from "../../core/components/ExplorerCommandStrip";
import { ContextMenu } from "../../core/components/ContextMenu";
import {
  FileConflictModal,
  type FileConflictChoice,
} from "../../core/components/FileConflictModal";
import {
  openInBrowser,
  openInTerminal,
  openWithDefault,
  revealInExplorer,
} from "../explorer/api";
import { BatchRenameModal } from "../explorer/BatchRenameModal";
import { NewFileModal } from "../quick-create/NewFileModal";
import {
  batchRenamePcItems,
  createPcFile,
  createPcFolder,
  listPcDirectory,
  listPcOverview,
  pinPcFolder,
  renamePcItem,
  transferPathToPcDir,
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
  revision?: number;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  activeRelDir: string;
  fileClipboard: FileClipboardState | null;
  onCopyItemsToClipboard: (
    items: WorkspaceItem[],
    mode: "copy" | "cut",
    sourceMeta?: { sourceKind: DragSourceKind; sourceBucket?: LibraryBucket }
  ) => void;
  onClearFileClipboard: () => void;
  dragState: DragState | null;
  onStartDrag: (
    item: WorkspaceItem,
    e: React.PointerEvent,
    draggedItems?: WorkspaceItem[],
    meta?: DragStartMeta
  ) => void;
  onMoveToVault?: (items: WorkspaceItem[], copyMode?: boolean) => void;
  onWorkspaceMutated: () => Promise<void>;
  onLibraryMutated: () => void;
  onOpenInAterves: (item: WorkspaceItem) => void;
  onDossierSelectionChange?: (item: WorkspaceItem | null) => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onReportJob?: (job: BackgroundJob) => void;
  isActive?: boolean;
}

interface PendingConflictPrompt {
  existingName: string;
  suggestedName: string;
  targetLabel?: string;
  remainingCount: number;
  resolve: (decision: { choice: FileConflictChoice; applyToAll: boolean } | null) => void;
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
  const style = { color: kind === "aterves" ? "var(--accent)" : "var(--ink-secondary)" };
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
    case "aterves":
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
  revision = 0,
  activeWorkspaceId,
  activeWorkspaceName,
  activeRelDir,
  fileClipboard,
  onCopyItemsToClipboard,
  onClearFileClipboard,
  dragState,
  onStartDrag,
  onMoveToVault,
  onWorkspaceMutated,
  onLibraryMutated,
  onOpenInAterves,
  onDossierSelectionChange,
  inspectorOpen,
  onToggleInspector,
  onReportJob,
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
  const [copiedPath, setCopiedPath] = useState(false);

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
  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [batchRenameEntries, setBatchRenameEntries] = useState<PcEntry[] | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const lastRenameSelectedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!renamingPath) lastRenameSelectedRef.current = null;
  }, [renamingPath]);
  const attachRenameRef = useCallback(
    (entry: PcEntry) => (el: HTMLInputElement | null) => {
      if (el && lastRenameSelectedRef.current !== entry.path) {
        lastRenameSelectedRef.current = entry.path;
        selectFileNameStem(el, entry.name, entry.isDir);
      }
    },
    []
  );
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [libMenuOpen, setLibMenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entry: PcEntry | null;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [conflictPrompt, setConflictPrompt] = useState<PendingConflictPrompt | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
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
  }, [currentPath, showHidden, revision, loadCurrent]);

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
  const onDossierSelectionChangeRef = useRef(onDossierSelectionChange);
  onDossierSelectionChangeRef.current = onDossierSelectionChange;
  useEffect(() => {
    if (!isActive) return;
    onDossierSelectionChangeRef.current?.(
      selectedItems.length > 0 ? toPseudoWorkspaceItem(selectedItems[selectedItems.length - 1]) : null
    );
  }, [selectedItems, isActive]);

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
        onOpenInAterves(pseudo);
      } else {
        void openWithDefault(entry.path);
      }
    },
    [navigateTo, onOpenInAterves]
  );

  const askConflictDecision = useCallback(
    (
      existingName: string,
      suggestedName: string,
      remainingCount: number,
      destLabel?: string
    ) =>
      new Promise<{ choice: FileConflictChoice; applyToAll: boolean } | null>((resolve) => {
        setConflictPrompt({
          existingName,
          suggestedName,
          targetLabel: destLabel,
          remainingCount,
          resolve,
        });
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

  const cutPathSet = useMemo(() => {
    if (fileClipboard?.mode !== "cut") return new Set<string>();
    return new Set(
      fileClipboard.items.map((it) => it.path.replace(/\//g, "\\").toLowerCase())
    );
  }, [fileClipboard]);

  const draggedPathSet = useMemo(
    () =>
      new Set(
        (dragState?.items ?? []).map((it) => it.path.replace(/\//g, "\\").toLowerCase())
      ),
    [dragState]
  );

  const isEntryCut = (entry: PcEntry) =>
    cutPathSet.has(entry.path.replace(/\//g, "\\").toLowerCase());
  const isEntryDragged = (entry: PcEntry) =>
    draggedPathSet.has(entry.path.replace(/\//g, "\\").toLowerCase());
  const isFolderDropTarget = (entry: PcEntry) =>
    entry.isDir &&
    dragState?.dropKind === "pc-folder" &&
    dragState.dropRelDir?.replace(/\//g, "\\").toLowerCase() ===
      entry.path.replace(/\//g, "\\").toLowerCase();

  const vGrid = useVirtualGrid({
    containerRef,
    itemCount: currentPath ? filteredItems.length : 0,
    viewMode,
    topOffset: viewMode === "details" ? 28 : 0,
  });

  const visibleItems = useMemo(
    () => filteredItems.slice(vGrid.startIndex, vGrid.endIndex),
    [filteredItems, vGrid.startIndex, vGrid.endIndex]
  );

  const { marqueeRect, handleContainerPointerDown, handleContainerClick } =
    useMarqueeSelect<string>({
      containerRef,
      selectedKeys: selection.selectedKeys,
      anchorKey: selection.anchorKey,
      onSelectKeys: selection.setSelection,
      virtualHitTest: vGrid.virtualized
        ? (rect) =>
            vGrid
              .getHitIndicesForViewportRect(rect)
              .map((idx) => filteredItems[idx]?.path)
              .filter((k): k is string => Boolean(k))
        : undefined,
      enabled:
        Boolean(currentPath) &&
        !renamingPath &&
        !conflictPrompt &&
        !newFileModalOpen &&
        !batchRenameEntries,
    });

  const handleCopyCurrentPath = useCallback(() => {
    if (!currentPath) return;
    void navigator.clipboard?.writeText(currentPath);
    setCopiedPath(true);
    flashNotice("Copied folder path");
    window.setTimeout(() => setCopiedPath(false), 1400);
  }, [currentPath, flashNotice]);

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

  const handleCreateFile = useCallback(
    async (filename: string) => {
      if (!currentPath) return;
      setBusy(true);
      try {
        await createPcFile(currentPath, filename);
        await loadCurrent(currentPath, showHidden);
        flashNotice(`Created file "${filename}"`);
      } catch (err) {
        flashNotice(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [currentPath, loadCurrent, showHidden, flashNotice]
  );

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

  const handleCopyOrCutSelected = useCallback(
    (targets: PcEntry[], mode: "copy" | "cut") => {
      if (targets.length === 0) return;
      onCopyItemsToClipboard(targets.map(toPseudoWorkspaceItem), mode, {
        sourceKind: "this-pc",
      });
      flashNotice(
        `${mode === "cut" ? "Cut" : "Copied"} ${targets.length} item${
          targets.length > 1 ? "s" : ""
        }`
      );
    },
    [flashNotice, onCopyItemsToClipboard]
  );

  const handlePasteClipboard = useCallback(async () => {
    if (!currentPath || !fileClipboard || fileClipboard.items.length === 0 || busy) return;
    setBusy(true);
    const copyMode = fileClipboard.mode === "copy";
    const sourceKind = fileClipboard.sourceKind;
    let appliedStrategy: FileConflictChoice | null = null;
    let okCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    try {
      const targets = fileClipboard.items;
      for (let idx = 0; idx < targets.length; idx += 1) {
        const src = targets[idx];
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

        try {
          let res = await transferPathToPcDir(
            src.path,
            currentPath,
            copyMode,
            initialStrategy
          );
          if (res.status === "conflict") {
            const decision = await askConflictDecision(
              res.existingName || src.name,
              res.suggestedName || src.name,
              targets.length - idx - 1,
              currentPath
            );
            if (!decision) break;
            if (decision.applyToAll) appliedStrategy = decision.choice;
            if (decision.choice === "skip") {
              skippedCount += 1;
              continue;
            }
            res = await transferPathToPcDir(
              src.path,
              currentPath,
              copyMode,
              decision.choice
            );
          }
          if (res.status === "ok") okCount += 1;
        } catch (err) {
          errors.push(`${src.name}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      if (okCount > 0) {
        if (!copyMode) onClearFileClipboard();
        await loadCurrent(currentPath, showHidden);
        if (sourceKind === "workspace") await onWorkspaceMutated();
        if (sourceKind === "library") onLibraryMutated();
      }
      if (errors.length > 0) {
        flashNotice(
          `${copyMode ? "Copied" : "Moved"} ${okCount} · ${errors[0]}`
        );
      } else if (okCount > 0) {
        const skipSuffix = skippedCount > 0 ? ` · ${skippedCount} skipped` : "";
        flashNotice(
          `${copyMode ? "Copied" : "Moved"} ${okCount} item${okCount > 1 ? "s" : ""}${skipSuffix}`
        );
      } else if (skippedCount > 0) {
        flashNotice(`Skipped ${skippedCount} conflicting item${skippedCount > 1 ? "s" : ""}`);
      }
    } finally {
      setBusy(false);
    }
  }, [
    askConflictDecision,
    busy,
    currentPath,
    fileClipboard,
    flashNotice,
    loadCurrent,
    onClearFileClipboard,
    onLibraryMutated,
    onWorkspaceMutated,
    showHidden,
  ]);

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

  const handleEntryPointerDown = (e: React.PointerEvent, entry: PcEntry) => {
    if (e.button !== 0 || renamingPath === entry.path) return;
    const targets = selection.selectedSet.has(entry.path)
      ? items.filter((it) => selection.selectedSet.has(it.path))
      : [entry];
    onStartDrag(
      toPseudoWorkspaceItem(entry),
      e,
      targets.map(toPseudoWorkspaceItem),
      { sourceKind: "this-pc" }
    );
  };

  const handleEntryContextMenu = (e: React.MouseEvent, entry: PcEntry) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selection.selectedSet.has(entry.path)) {
      selection.selectOne(entry.path);
    }
    setContextMenu({ x: e.clientX, y: e.clientY, entry });
  };

  // Keyboard shortcuts
  useEffect(() => {
    if (!isActive || newFileModalOpen || Boolean(batchRenameEntries) || Boolean(conflictPrompt)) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();

      // Ctrl+L focuses editable path address bar
      if (mod && !e.shiftKey && !e.altKey && keyLower === "l") {
        e.preventDefault();
        setAddressDraft(currentPath ?? "");
        setEditingAddress(true);
        window.setTimeout(() => addressInputRef.current?.select(), 20);
        return;
      }

      if (e.altKey && !mod && !e.shiftKey && e.key === "ArrowLeft") {
        e.preventDefault();
        goBack();
        return;
      }
      if (e.altKey && !mod && !e.shiftKey && e.key === "ArrowRight") {
        e.preventDefault();
        goForward();
        return;
      }
      if (inInput) return;

      if (e.key === "Backspace" && !mod && !e.altKey && currentPath) {
        e.preventDefault();
        goUp();
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && keyLower === "a" && currentPath) {
        e.preventDefault();
        if (orderedPaths.length > 0) {
          selection.selectAll(orderedPaths);
        }
        return;
      }
      if (mod && e.shiftKey && !e.altKey && keyLower === "c" && currentPath) {
        e.preventDefault();
        const text =
          selectedItems.length > 0
            ? selectedItems.map((it) => it.path).join("\n")
            : currentPath;
        void navigator.clipboard?.writeText(text);
        flashNotice(
          selectedItems.length > 1
            ? `Copied ${selectedItems.length} paths`
            : "Copied path"
        );
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && keyLower === "c" && selectedItems.length > 0) {
        e.preventDefault();
        handleCopyOrCutSelected(selectedItems, "copy");
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && keyLower === "x" && selectedItems.length > 0) {
        e.preventDefault();
        handleCopyOrCutSelected(selectedItems, "cut");
        return;
      }
      if (
        mod &&
        !e.shiftKey &&
        !e.altKey &&
        keyLower === "v" &&
        currentPath &&
        fileClipboard &&
        fileClipboard.items.length > 0
      ) {
        e.preventDefault();
        void handlePasteClipboard();
        return;
      }
      if (mod && e.shiftKey && !e.altKey && keyLower === "r" && currentPath) {
        e.preventDefault();
        const list = selectedItems.length > 0 ? selectedItems : filteredItems;
        if (list.length > 0) setBatchRenameEntries(list);
        return;
      }
      if (mod && !e.altKey && keyLower === "n" && currentPath) {
        e.preventDefault();
        if (e.shiftKey) {
          setCreatingFolder(true);
          setNewFolderName("");
        } else {
          setNewFileModalOpen(true);
        }
        return;
      }
      if (e.altKey && !mod && !e.shiftKey && keyLower === "r" && currentPath) {
        e.preventDefault();
        const p = selectedItems.length > 0 ? selectedItems[0].path : currentPath;
        void revealInExplorer(p);
        return;
      }
      if (e.altKey && !mod && !e.shiftKey && keyLower === "t" && currentPath) {
        e.preventDefault();
        const p = selectedItems.length > 0 ? selectedItems[0].path : currentPath;
        void openInTerminal(p);
        return;
      }
      if (
        currentPath &&
        (e.key === "ArrowDown" ||
          e.key === "ArrowUp" ||
          ((isIconGrid || viewMode === "small") &&
            (e.key === "ArrowLeft" || e.key === "ArrowRight"))) &&
        !mod &&
        !e.altKey &&
        orderedPaths.length > 0
      ) {
        e.preventDefault();
        const delta = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
        selection.navigateByDelta(orderedPaths, delta, e.shiftKey);
        return;
      }
      if (e.key === "F2" && selectedItems.length > 0) {
        e.preventDefault();
        if (selectedItems.length > 1) {
          setBatchRenameEntries(selectedItems);
        } else {
          setRenamingPath(selectedItems[0].path);
          setRenameDraft(selectedItems[0].name);
        }
        return;
      }
      if (e.key === "Enter" && !mod && !e.altKey && selectedItems.length === 1) {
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
        if (contextMenu) {
          setContextMenu(null);
        } else if (confirmTrash) {
          setConfirmTrash(false);
        } else if (renamingPath) {
          setRenamingPath(null);
        } else if (creatingFolder) {
          setCreatingFolder(false);
        } else if (libMenuOpen) {
          setLibMenuOpen(false);
        } else if (selection.count > 0) {
          selection.clearSelection();
        } else if (fileClipboard?.mode === "cut") {
          onClearFileClipboard();
          flashNotice("Cancelled cut");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isActive,
    newFileModalOpen,
    batchRenameEntries,
    conflictPrompt,
    currentPath,
    goBack,
    goForward,
    goUp,
    selection,
    orderedPaths,
    selectedItems,
    filteredItems,
    isIconGrid,
    viewMode,
    fileClipboard,
    contextMenu,
    confirmTrash,
    renamingPath,
    creatingFolder,
    libMenuOpen,
    handleCopyOrCutSelected,
    handlePasteClipboard,
    openEntry,
    onClearFileClipboard,
    flashNotice,
  ]);

  const contextMenuActions = useMemo<ContextAction[]>(() => {
    if (!contextMenu || !currentPath) return [];
    const ctxEntry = contextMenu.entry;
    if (!ctxEntry) {
      const bg: ContextAction[] = [];
      bg.push(
        { id: "pc:refresh", moduleId: "this-pc", label: "Refresh", group: "core" },
        { id: "pc:copy-path", moduleId: "this-pc", labelKey: "ctxCopyPath", shortcut: "ctrl+shift+c", group: "core" },
      );
      if (fileClipboard && fileClipboard.items.length > 0) {
        bg.push({
          id: "pc:paste",
          moduleId: "this-pc",
          label: `Paste (${fileClipboard.items.length})`,
          shortcut: "ctrl+v",
          group: "core",
        });
      }
      bg.push(
        {
          id: "pc:new-file",
          moduleId: "this-pc",
          labelKey: "ctxNewFile",
          shortcut: "ctrl+n",
          group: "create",
        },
        {
          id: "pc:new-folder",
          moduleId: "this-pc",
          labelKey: "ctxNewFolder",
          shortcut: "ctrl+shift+n",
          group: "create",
        },
        {
          id: "pc:reveal-explorer",
          moduleId: "this-pc",
          labelKey: "ctxRevealExplorer",
          shortcut: "alt+r",
          secondary: true,
          group: "metadata",
        },
        {
          id: "pc:open-terminal",
          moduleId: "this-pc",
          labelKey: "ctxOpenInTerminal",
          shortcut: "alt+t",
          secondary: true,
          group: "metadata",
        }
      );
      return bg;
    }

    const targets = selection.selectedSet.has(ctxEntry.path)
      ? selectedItems
      : [ctxEntry];
    const isHtml =
      !ctxEntry.isDir &&
      (ctxEntry.ext.toLowerCase() === "html" || ctxEntry.ext.toLowerCase() === "htm");
    const hasFiles = targets.some((it) => !it.isDir);
    const anyAutoLib = targets.some((it) => Boolean(it.libraryBucket));

    const actions: ContextAction[] = [
      {
        id: "pc:open",
        moduleId: "this-pc",
        label: ctxEntry.isDir ? "Open Folder" : "Open",
        shortcut: "enter",
        group: "core",
      },
    ];
    if (isHtml) {
      actions.push({
        id: "pc:open-browser",
        moduleId: "this-pc",
        labelKey: "ctxOpenInBrowser",
        group: "core",
      });
    }
    if (!ctxEntry.isDir) {
      actions.push({
        id: "pc:open-default",
        moduleId: "this-pc",
        labelKey: "ctxOpenDefault",
        group: "core",
      });
      if (isArchiveFileName(ctxEntry.name, ctxEntry.ext)) {
        actions.push(
          {
            id: "pc:extract-subfolder",
            moduleId: "this-pc",
            label: "Extract Archive",
            group: "core",
          },
          {
            id: "pc:extract-here",
            moduleId: "this-pc",
            label: "Extract Here",
            group: "core",
          },
          {
            id: "pc:extract-to",
            moduleId: "this-pc",
            label: "Extract to...",
            secondary: true,
            group: "core",
          }
        );
      }
    }
    if (activeWorkspaceId) {
      actions.push(
        {
          id: "pc:move-ws",
          moduleId: "this-pc",
          label: `Move → ${activeWorkspaceName}`,
          group: "core",
        },
        {
          id: "pc:copy-ws",
          moduleId: "this-pc",
          label: `Copy → ${activeWorkspaceName}`,
          group: "core",
        }
      );
    }
    actions.push({
      id: "pc:library-sub",
      moduleId: "this-pc",
      label: "Move → Library",
      group: "core",
      children: [
        ...(anyAutoLib
          ? [
              {
                id: "pc:move-lib-auto",
                moduleId: "this-pc",
                label: "Auto-route by type",
                group: "core" as const,
              },
            ]
          : []),
        ...LIBRARY_BUCKETS.map((b) => ({
          id: `pc:move-lib-${b.id}`,
          moduleId: "this-pc",
          label: `Library / ${b.label}`,
          group: "core" as const,
        })),
      ],
    });
    actions.push(
      {
        id: "pc:copy",
        moduleId: "this-pc",
        labelKey: "ctxCopy",
        shortcut: "ctrl+c",
        group: "create",
      },
      {
        id: "pc:cut",
        moduleId: "this-pc",
        labelKey: "ctxCut",
        shortcut: "ctrl+x",
        group: "create",
      }
    );
    if (fileClipboard && fileClipboard.items.length > 0) {
      actions.push({
        id: "pc:paste",
        moduleId: "this-pc",
        label: `Paste (${fileClipboard.items.length})`,
        shortcut: "ctrl+v",
        group: "create",
      });
    }
    if (targets.length === 1) {
      actions.push({
        id: "pc:rename",
        moduleId: "this-pc",
        labelKey: "ctxRename",
        shortcut: "f2",
        group: "core",
      });
    } else if (targets.length > 1) {
      actions.push({
        id: "pc:batch-rename",
        moduleId: "this-pc",
        labelKey: "ctxBatchRename",
        shortcut: "ctrl+shift+r",
        group: "core",
      });
    }
    actions.push(
      {
        id: "pc:copy-path",
        moduleId: "this-pc",
        labelKey: "ctxCopyPath",
        shortcut: "ctrl+shift+c",
        secondary: true,
        group: "metadata",
      },
      {
        id: "pc:reveal-explorer",
        moduleId: "this-pc",
        labelKey: "ctxRevealExplorer",
        shortcut: "alt+r",
        secondary: true,
        group: "metadata",
      },
      {
        id: "pc:open-terminal",
        moduleId: "this-pc",
        labelKey: "ctxOpenInTerminal",
        shortcut: "alt+t",
        secondary: true,
        group: "metadata",
      }
    );
    if (onMoveToVault && hasFiles) {
      actions.push(
        {
          id: "pc:move-vault",
          moduleId: "this-pc",
          label: "Move to Vault (E2EE)",
          secondary: true,
          group: "transfer",
        },
        {
          id: "pc:copy-vault",
          moduleId: "this-pc",
          label: "Copy to Vault (E2EE)",
          secondary: true,
          group: "transfer",
        }
      );
    }
    actions.push({
      id: "pc:trash",
      moduleId: "this-pc",
      label: "Send to Recycle Bin",
      shortcut: "del",
      accent: true,
      group: "danger",
    });
    return actions;
  }, [
    activeWorkspaceId,
    activeWorkspaceName,
    contextMenu,
    currentPath,
    fileClipboard,
    onMoveToVault,
    selectedItems,
    selection.selectedSet,
  ]);

  const handleContextAction = (action: ContextAction) => {
    const ctxEntry = contextMenu?.entry ?? null;
    const targets = ctxEntry
      ? selection.selectedSet.has(ctxEntry.path)
        ? selectedItems
        : [ctxEntry]
      : [];

    if (action.id === "pc:move-lib-auto") {
      void handleTransferToLibrary(targets, null, false);
      return;
    }
    if (action.id.startsWith("pc:move-lib-")) {
      const bucket = action.id.replace("pc:move-lib-", "") as LibraryBucket;
      void handleTransferToLibrary(targets, bucket, false);
      return;
    }

    switch (action.id) {
      case "pc:refresh":
        void loadCurrent(currentPath, showHidden);
        break;
      case "pc:open":
        if (ctxEntry) openEntry(ctxEntry);
        break;
      case "pc:open-browser":
        if (ctxEntry) void openInBrowser(ctxEntry.path);
        break;
      case "pc:open-default":
        if (ctxEntry) void openWithDefault(ctxEntry.path);
        break;
      case "pc:extract-subfolder":
      case "pc:extract-here":
      case "pc:extract-to":
        if (ctxEntry && isArchiveFileName(ctxEntry.name, ctxEntry.ext)) {
          void (async () => {
            let destDir: string | undefined;
            let createSubfolder = action.id === "pc:extract-subfolder";
            if (action.id === "pc:extract-to") {
              const picked = await openDialog({
                directory: true,
                multiple: false,
                title: `Extract ${ctxEntry.name} to...`,
              });
              if (typeof picked !== "string" || !picked) return;
              destDir = picked;
              createSubfolder = false;
            }
            const jobId = `unzip-${Date.now()}`;
            onReportJob?.({
              id: jobId,
              moduleId: "archive",
              label: "Extract Archive",
              targetFile: ctxEntry.name,
              progress: 45,
              status: "running",
            });
            try {
              const res = await extractArchive(ctxEntry.path, destDir, undefined, createSubfolder);
              await loadCurrent(currentPath, showHidden);
              onReportJob?.({
                id: jobId,
                moduleId: "archive",
                label: "Extracted",
                targetFile: ctxEntry.name,
                progress: 100,
                status: "done",
                detail: `${res.extractedCount} files`,
              });
              flashNotice(`Extracted ${res.extractedCount} file${res.extractedCount === 1 ? "" : "s"}`);
            } catch (err) {
              const detail = err instanceof Error ? err.message : String(err);
              onReportJob?.({
                id: jobId,
                moduleId: "archive",
                label: "Extraction failed",
                targetFile: ctxEntry.name,
                progress: 0,
                status: "error",
                detail,
              });
              flashNotice(detail);
            }
          })();
        }
        break;
      case "pc:move-ws":
        void handleTransferToWorkspace(targets, false);
        break;
      case "pc:copy-ws":
        void handleTransferToWorkspace(targets, true);
        break;
      case "pc:copy":
        handleCopyOrCutSelected(targets, "copy");
        break;
      case "pc:cut":
        handleCopyOrCutSelected(targets, "cut");
        break;
      case "pc:paste":
        void handlePasteClipboard();
        break;
      case "pc:new-file":
        setNewFileModalOpen(true);
        break;
      case "pc:new-folder":
        setCreatingFolder(true);
        setNewFolderName("");
        break;
      case "pc:rename":
        if (targets.length > 1) {
          setBatchRenameEntries(targets);
        } else if (ctxEntry) {
          setRenamingPath(ctxEntry.path);
          setRenameDraft(ctxEntry.name);
        }
        break;
      case "pc:batch-rename": {
        const list = targets.length > 0 ? targets : filteredItems;
        if (list.length > 0) setBatchRenameEntries(list);
        break;
      }
      case "pc:copy-path": {
        const text =
          targets.length > 0
            ? targets.map((it) => it.path).join("\n")
            : currentPath ?? "";
        if (text) {
          void navigator.clipboard?.writeText(text);
          flashNotice(targets.length > 1 ? `Copied ${targets.length} paths` : "Copied path");
        }
        break;
      }
      case "pc:reveal-explorer": {
        const p = ctxEntry ? ctxEntry.path : currentPath;
        if (p) void revealInExplorer(p);
        break;
      }
      case "pc:open-terminal": {
        const p = ctxEntry ? ctxEntry.path : currentPath;
        if (p) void openInTerminal(p);
        break;
      }
      case "pc:move-vault":
        onMoveToVault?.(targets.map(toPseudoWorkspaceItem), false);
        break;
      case "pc:copy-vault":
        onMoveToVault?.(targets.map(toPseudoWorkspaceItem), true);
        break;
      case "pc:trash":
        if (targets.length > 0) {
          if (!selection.selectedSet.has(targets[0].path)) {
            selection.setSelection(targets.map((it) => it.path));
          }
          setConfirmTrash(true);
        }
        break;
    }
  };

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
          <button
            type="button"
            onClick={onToggleInspector}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              backgroundColor: inspectorOpen ? "var(--bg-active)" : "transparent",
              color: inspectorOpen ? "var(--ink-primary)" : "var(--ink-muted)",
            }}
            title={t.inspectorTitle}
            aria-label={t.inspectorTitle}
          >
            <PanelRight className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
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
                onClick={handleCopyCurrentPath}
                className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule)",
                  color: copiedPath ? "var(--accent)" : "var(--ink-secondary)",
                }}
                title={`Copy path (Ctrl+Shift+C): ${currentPath}`}
              >
                {copiedPath ? (
                  <Check className="w-3.5 h-3.5 stroke-[1.4]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 stroke-[1.35]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setNewFileModalOpen(true)}
                className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                title="New file (Ctrl+N)"
              >
                <FilePlus2 className="w-3.5 h-3.5 stroke-[1.35]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreatingFolder((v) => !v);
                  setNewFolderName("");
                }}
                className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                title="New folder (Ctrl+Shift+N)"
              >
                <FolderPlus className="w-3.5 h-3.5 stroke-[1.35]" />
              </button>

              {fileClipboard && fileClipboard.items.length > 0 && (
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
                  title={`Paste ${fileClipboard.items.length} ${fileClipboard.mode === "cut" ? "cut" : "copied"} item(s) (Ctrl+V)`}
                >
                  <ClipboardPaste className="w-3 h-3 stroke-[1.4]" />
                  <span>PASTE ({fileClipboard.items.length})</span>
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
        ref={containerRef}
        className={`flex-1 min-h-0 overflow-y-auto select-none relative ${
          !currentPath ? "px-5 py-4" : "pb-20"
        }`}
        onPointerDown={handleContainerPointerDown}
        onClick={() => {
          if (currentPath) {
            handleContainerClick();
          }
        }}
        onContextMenu={(e) => {
          if (!currentPath) return;
          e.preventDefault();
          e.stopPropagation();
          selection.clearSelection();
          setContextMenu({ x: e.clientX, y: e.clientY, entry: null });
        }}
      >
        {!currentPath ? (
          /* ---------------- THIS PC OVERVIEW ---------------- */
          <div className="max-w-[980px] mx-auto space-y-6 pb-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="flex items-baseline gap-2.5">
                  <h1
                    className="aterves-title text-[16px]"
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
                          loc.kind === "aterves" ? "var(--rule-strong)" : "var(--rule)",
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

            <div
              className="px-2 space-y-[1px]"
              style={{
                paddingTop: 6 + vGrid.topSpacerPx,
                paddingBottom: 6 + vGrid.bottomSpacerPx,
              }}
            >
              {visibleItems.map((entry) => {
                const selected = selection.selectedSet.has(entry.path);
                const isRenaming = renamingPath === entry.path;
                const isCut = isEntryCut(entry);
                const isDraggingThis = isEntryDragged(entry);
                const isFolderDrop = isFolderDropTarget(entry);
                return (
                  <div
                    key={entry.path}
                    data-select-item-id={entry.path}
                    data-drop-kind={entry.isDir ? "pc-folder" : undefined}
                    data-drop-rel={entry.isDir ? entry.path : undefined}
                    onPointerDown={(e) => handleEntryPointerDown(e, entry)}
                    onClick={(e) => {
                      e.stopPropagation();
                      selection.handleItemClick(entry.path, orderedPaths, e);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      openEntry(entry);
                    }}
                    onContextMenu={(e) => handleEntryContextMenu(e, entry)}
                    className="grid grid-cols-[minmax(180px,1fr)_72px_92px_132px] gap-3 px-2 h-[34px] rounded-[2px] items-center cursor-pointer select-none hover:bg-[var(--bg-hover)] transition-colors duration-100"
                    style={{
                      backgroundColor: isFolderDrop
                        ? "var(--accent-soft)"
                        : selected
                        ? "var(--bg-active)"
                        : "transparent",
                      outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                      opacity: isDraggingThis
                        ? 0.42
                        : isCut
                        ? 0.48
                        : entry.isHidden
                        ? 0.65
                        : 1,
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
                            ref={attachRenameRef(entry)}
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
          <div
            className="px-3 space-y-[1px]"
            style={{
              paddingTop: 10 + vGrid.topSpacerPx,
              paddingBottom: 10 + vGrid.bottomSpacerPx,
            }}
          >
            {visibleItems.map((entry) => {
              const selected = selection.selectedSet.has(entry.path);
              const isRenaming = renamingPath === entry.path;
              const isCut = isEntryCut(entry);
              const isDraggingThis = isEntryDragged(entry);
              const isFolderDrop = isFolderDropTarget(entry);
              return (
                <div
                  key={entry.path}
                  data-select-item-id={entry.path}
                  data-drop-kind={entry.isDir ? "pc-folder" : undefined}
                  data-drop-rel={entry.isDir ? entry.path : undefined}
                  onPointerDown={(e) => handleEntryPointerDown(e, entry)}
                  onClick={(e) => {
                    e.stopPropagation();
                    selection.handleItemClick(entry.path, orderedPaths, e);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    openEntry(entry);
                  }}
                  onContextMenu={(e) => handleEntryContextMenu(e, entry)}
                  className="flex items-center gap-2.5 px-2.5 h-[28px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : selected
                      ? "var(--bg-active)"
                      : "transparent",
                    outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                    opacity: isDraggingThis
                      ? 0.42
                      : isCut
                      ? 0.48
                      : entry.isHidden
                      ? 0.65
                      : 1,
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
                        ref={attachRenameRef(entry)}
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
            className="px-3.5 grid gap-1.5"
            style={{
              gridTemplateColumns:
                vGrid.gridTemplateColumns ?? "repeat(auto-fill, minmax(170px, 1fr))",
              paddingTop: 14 + vGrid.topSpacerPx,
              paddingBottom: 14 + vGrid.bottomSpacerPx,
            }}
          >
            {visibleItems.map((entry) => {
              const selected = selection.selectedSet.has(entry.path);
              const isRenaming = renamingPath === entry.path;
              const isCut = isEntryCut(entry);
              const isDraggingThis = isEntryDragged(entry);
              const isFolderDrop = isFolderDropTarget(entry);
              return (
                <div
                  key={entry.path}
                  data-select-item-id={entry.path}
                  data-drop-kind={entry.isDir ? "pc-folder" : undefined}
                  data-drop-rel={entry.isDir ? entry.path : undefined}
                  onPointerDown={(e) => handleEntryPointerDown(e, entry)}
                  onClick={(e) => {
                    e.stopPropagation();
                    selection.handleItemClick(entry.path, orderedPaths, e);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    openEntry(entry);
                  }}
                  onContextMenu={(e) => handleEntryContextMenu(e, entry)}
                  className="flex items-center gap-2 px-2.5 h-[32px] rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    borderColor: isFolderDrop || selected ? "var(--accent)" : "transparent",
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : selected
                      ? "var(--bg-active)"
                      : "transparent",
                    opacity: isDraggingThis
                      ? 0.42
                      : isCut
                      ? 0.48
                      : entry.isHidden
                      ? 0.65
                      : 1,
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
                        ref={attachRenameRef(entry)}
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
            className="px-4 grid gap-3"
            style={{
              gridTemplateColumns:
                vGrid.gridTemplateColumns ?? `repeat(auto-fill, minmax(${gridConfig.minCol}px, 1fr))`,
              paddingTop: 16 + vGrid.topSpacerPx,
              paddingBottom: 16 + vGrid.bottomSpacerPx,
            }}
          >
            {visibleItems.map((entry) => {
              const selected = selection.selectedSet.has(entry.path);
              const isRenaming = renamingPath === entry.path;
              const isCut = isEntryCut(entry);
              const isDraggingThis = isEntryDragged(entry);
              const isFolderDrop = isFolderDropTarget(entry);
              const isImage = !entry.isDir && entry.category === "image";
              const isVideo = !entry.isDir && entry.category === "video";

              return (
                <div
                  key={entry.path}
                  data-select-item-id={entry.path}
                  data-drop-kind={entry.isDir ? "pc-folder" : undefined}
                  data-drop-rel={entry.isDir ? entry.path : undefined}
                  onPointerDown={(e) => handleEntryPointerDown(e, entry)}
                  onClick={(e) => {
                    e.stopPropagation();
                    selection.handleItemClick(entry.path, orderedPaths, e);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    openEntry(entry);
                  }}
                  onContextMenu={(e) => handleEntryContextMenu(e, entry)}
                  className="rounded-[3px] border flex flex-col cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)] overflow-hidden"
                  style={{
                    borderColor: isFolderDrop || selected ? "var(--accent)" : "var(--rule)",
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : selected
                      ? "var(--bg-active)"
                      : "var(--bg-elevated)",
                    opacity: isDraggingThis
                      ? 0.42
                      : isCut
                      ? 0.48
                      : entry.isHidden
                      ? 0.65
                      : 1,
                  }}
                >
                  <div
                    className="relative flex items-center justify-center overflow-hidden"
                    style={{
                      height: gridConfig.previewH,
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    {isImage ? (
                      <ImageThumbnailTile item={entry} iconCls={gridConfig.iconCls} />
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
                          ref={attachRenameRef(entry)}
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
                  title="Auto-route files into Aterves Library (Documents / Pictures / Audio / Videos)"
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
            onClick={() => handleCopyOrCutSelected(selectedItems, "copy")}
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
            onClick={() => handleCopyOrCutSelected(selectedItems, "cut")}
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

          {selectedItems.length === 1 ? (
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
          ) : (
            <button
              type="button"
              onClick={() => setBatchRenameEntries(selectedItems)}
              className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-secondary)",
              }}
              title="Batch Rename (Ctrl+Shift+R)"
            >
              <Pencil className="w-3 h-3 stroke-[1.35]" />
              <span>Batch Rename</span>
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
          {fileClipboard && fileClipboard.items.length > 0
            ? `CLIPBOARD: ${fileClipboard.items.length} (${fileClipboard.mode.toUpperCase()})`
            : "DELETE → WINDOWS RECYCLE BIN"}
        </span>
      </div>

      {/* Marquee Selection Box */}
      {marqueeRect && (
        <div
          className="fixed pointer-events-none z-40 rounded-[2px]"
          style={{
            left: marqueeRect.left,
            top: marqueeRect.top,
            width: marqueeRect.width,
            height: marqueeRect.height,
            backgroundColor: "var(--accent-soft)",
            border: "1px solid var(--accent)",
          }}
        />
      )}

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <ContextMenu
          t={t}
          x={contextMenu.x}
          y={contextMenu.y}
          item={contextMenu.entry ? toPseudoWorkspaceItem(contextMenu.entry) : null}
          actions={contextMenuActions}
          onClose={() => setContextMenu(null)}
          onAction={(action) => handleContextAction(action)}
        />
      )}

      {/* New File Modal */}
      {newFileModalOpen && (
        <NewFileModal
          t={t}
          onClose={() => setNewFileModalOpen(false)}
          onCreate={(filename) => void handleCreateFile(filename)}
        />
      )}

      {/* Batch Rename Modal */}
      {batchRenameEntries && (
        <BatchRenameModal
          t={t}
          items={batchRenameEntries.map(toPseudoWorkspaceItem)}
          parentFolderName={
            snapshot?.breadcrumbs[snapshot.breadcrumbs.length - 1]?.label || "This PC"
          }
          onClose={() => setBatchRenameEntries(null)}
          onConfirm={async (entries) => {
            const res = await batchRenamePcItems(
              entries.map((e) => ({ oldPath: e.oldRelPath, newName: e.newName }))
            );
            await loadCurrent(currentPath, showHidden);
            if (res.renamedCount > 0) {
              flashNotice(`Renamed ${res.renamedCount} item${res.renamedCount > 1 ? "s" : ""}`);
            }
            return res.errors;
          }}
        />
      )}

      {/* Conflict Modal for Workspace & Paste Transfers */}
      {conflictPrompt && (
        <FileConflictModal
          existingName={conflictPrompt.existingName}
          suggestedName={conflictPrompt.suggestedName}
          targetLabel={
            conflictPrompt.targetLabel ||
            (activeRelDir
              ? `${activeWorkspaceName}/${activeRelDir}`
              : activeWorkspaceName)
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
