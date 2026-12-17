import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileCode2,
  FilePlus2,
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
  PanelRight,
  Pencil,
  RefreshCw,
  Scissors,
  Search,
  SlidersHorizontal,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type {
  ContextAction,
  DragSourceKind,
  DragState,
  FileCategory,
  FileClipboardState,
  LibraryBucket,
  LibraryItem,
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
import { ZineEmptyArt } from "../../core/components/ZineArt";
import { Button, Modal } from "../../core/ui";
import {
  openInBrowser,
  openInTerminal,
  openWithDefault,
  revealInExplorer,
  searchWorkspaceFiles,
  type WorkspaceSearchHit,
} from "../explorer/api";
import { BatchRenameModal } from "../explorer/BatchRenameModal";
import { NewFileModal } from "../quick-create/NewFileModal";
import {
  batchRenameLibraryItems,
  createLibraryFile,
  createLibraryFolder,
  flickLibraryToAshtray,
  listLibraryBucket,
  renameLibraryItem,
  transferLibraryToWorkspace,
  transferPathToLibraryDir,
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
  onLibraryMutated: () => void;
  onRemoveCustomLibrary?: () => Promise<void>;
  onWorkspaceMutated: () => Promise<void>;
  onThisPcMutated?: () => void;
  onOpenInAtelier: (item: WorkspaceItem) => void;
  onDossierSelectionChange?: (item: WorkspaceItem | null) => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  osIntake?: OsIntakeSnapshot;
  onSweepOsIntake?: () => Promise<OsIntakeSweepResult>;
  onOpenIntakeSettings?: () => void;
  isActive?: boolean;
}

interface PendingConflictPrompt {
  existingName: string;
  suggestedName: string;
  targetLabel?: string;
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
  fileClipboard,
  onCopyItemsToClipboard,
  onClearFileClipboard,
  dragState,
  onStartDrag,
  onMoveToVault,
  onLibraryMutated,
  onRemoveCustomLibrary,
  onWorkspaceMutated,
  onThisPcMutated,
  onOpenInAtelier,
  onDossierSelectionChange,
  inspectorOpen,
  onToggleInspector,
  osIntake,
  onSweepOsIntake,
  onOpenIntakeSettings,
  isActive = true,
}: LibraryPaneProps) {
  const meta = BUCKET_META[bucket as keyof typeof BUCKET_META] ?? {
    title: bucket,
    jpLabel: "",
    hint: `FILES IN ${bucket.toUpperCase()}`,
  };
  const [relDir, setRelDir] = useState("");
  const [currentDir, setCurrentDir] = useState("");
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [query, setQuery] = useState("");
  const [deepResults, setDeepResults] = useState<WorkspaceSearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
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
  const [copiedPath, setCopiedPath] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [confirmRemoveLibrary, setConfirmRemoveLibrary] = useState(false);
  const [removingLibrary, setRemovingLibrary] = useState(false);
  const [removeLibraryError, setRemoveLibraryError] = useState<string | null>(null);
  const [batchRenameItemsList, setBatchRenameItemsList] = useState<LibraryItem[] | null>(
    null
  );
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [conflictPrompt, setConflictPrompt] = useState<PendingConflictPrompt | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: LibraryItem | null;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const selection = useMultiSelect<string>();
  const noticeTimerRef = useRef<number | null>(null);
  const loadGenerationRef = useRef(0);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const loadBucket = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    setRefreshing(true);
    try {
      const snap = await listLibraryBucket(bucket, relDir);
      if (generation !== loadGenerationRef.current) return;
      setCurrentDir(snap.currentDir);
      setItems(snap.items);
    } catch (err) {
      if (generation !== loadGenerationRef.current) return;
      console.error("Failed to list library bucket:", err);
      if (relDir) {
        setRelDir("");
      }
    } finally {
      if (generation === loadGenerationRef.current) setRefreshing(false);
    }
  }, [bucket, relDir]);

  useEffect(() => {
    void loadBucket();
  }, [loadBucket, revision, refreshNonce]);

  // A filter can reduce a long, scrolled list to only a few rows. Return the
  // pane to the top when the filter or search changes so those rows stay visible.
  useEffect(() => {
    if (containerRef.current) containerRef.current.scrollTop = 0;
  }, [categoryFilter, query, bucket]);

  useEffect(() => {
    const q = query.trim();
    if (!q) { setDeepResults(null); setSearching(false); return; }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchWorkspaceFiles({ workspaceId: activeWorkspaceId, libraryBucket: bucket, rootPath: relDir, query: q, includeContent: true, limit: 60 })
        .then((hits) => { if (!cancelled) setDeepResults(hits); })
        .catch((err) => { console.error("Library search failed:", err); if (!cancelled) setDeepResults([]); })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, activeWorkspaceId, bucket, relDir]);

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
    if (!isActive) return;
    onDossierSelectionChange?.(
      selectedItems.length > 0 ? toPseudoWorkspaceItem(selectedItems[selectedItems.length - 1]) : null
    );
  }, [selectedItems, onDossierSelectionChange, isActive]);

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

  const isItemCut = (item: LibraryItem) =>
    cutPathSet.has(item.path.replace(/\//g, "\\").toLowerCase());
  const isItemDragged = (item: LibraryItem) =>
    draggedPathSet.has(item.path.replace(/\//g, "\\").toLowerCase());
  const isFolderDropTarget = (item: LibraryItem) =>
    item.isDir &&
    dragState?.dropKind === "library-folder" &&
    dragState.dropBucket === bucket &&
    dragState.dropRelDir === item.relPath;

  const vGrid = useVirtualGrid({
    containerRef,
    itemCount: filtered.length,
    viewMode,
    topOffset: viewMode === "details" ? 28 : 0,
    extraRowHeight: viewMode === "details" ? 2 : 0,
  });

  const visibleItems = useMemo(
    () => filtered.slice(vGrid.startIndex, vGrid.endIndex),
    [filtered, vGrid.startIndex, vGrid.endIndex]
  );

  const { marqueeRect, handleContainerPointerDown, handleContainerClick } =
    useMarqueeSelect<string>({
      containerRef,
      selectedKeys: selection.selectedKeys,
      anchorKey: selection.anchorKey,
      onSelectKeys: selection.setSelection,
      enabled: !renamingPath && !conflictPrompt && !newFileModalOpen && !batchRenameItemsList,
      virtualHitTest: vGrid.virtualized
        ? (rect) =>
            vGrid
              .getHitIndicesForViewportRect(rect)
              .map((idx) => filtered[idx]?.relPath)
              .filter((k): k is string => Boolean(k))
        : undefined,
    });

  useEffect(() => {
    const valid = new Set(items.map((it) => it.relPath));
    if (selection.selectedKeys.some((k) => !valid.has(k))) {
      selection.setSelection(selection.selectedKeys.filter((k) => valid.has(k)));
    }
  }, [items, selection]);

  const targetLabel = activeRelDir
    ? `${activeWorkspaceName}/${activeRelDir}`
    : activeWorkspaceName || "Workspace";

  const currentLibraryLabel = relDir
    ? `Library/${meta.title}/${relDir}`
    : `Library/${meta.title}`;

  const askConflict = useCallback(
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

  const handleOpenItem = useCallback(
    (item: LibraryItem) => {
      if (item.isDir) {
        setRelDir(item.relPath);
        selection.clearSelection();
        return;
      }
      onOpenInAtelier(toPseudoWorkspaceItem(item));
    },
    [onOpenInAtelier, selection]
  );

  const handleNavigateUp = useCallback(() => {
    if (!relDir) return;
    const parts = relDir.split("/").filter(Boolean);
    parts.pop();
    setRelDir(parts.join("/"));
    selection.clearSelection();
  }, [relDir, selection]);

  const handleCopyCurrentPath = useCallback(() => {
    if (!currentDir) return;
    void navigator.clipboard?.writeText(currentDir);
    setCopiedPath(true);
    flashNotice("Copied folder path");
    window.setTimeout(() => setCopiedPath(false), 1400);
  }, [currentDir, flashNotice]);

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

  const handleCreateFile = async (filename: string) => {
    try {
      await createLibraryFile(bucket, relDir, filename);
      await loadBucket();
      onLibraryMutated();
      flashNotice(`Created file "${filename}"`);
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

  const handleCopyOrCutSelected = useCallback(
    (targets: LibraryItem[], mode: "copy" | "cut") => {
      if (targets.length === 0) return;
      onCopyItemsToClipboard(targets.map(toPseudoWorkspaceItem), mode, {
        sourceKind: "library",
        sourceBucket: bucket,
      });
      flashNotice(
        `${mode === "cut" ? "Cut" : "Copied"} ${targets.length} item${
          targets.length > 1 ? "s" : ""
        }`
      );
    },
    [bucket, flashNotice, onCopyItemsToClipboard]
  );

  const handlePasteClipboard = useCallback(async () => {
    if (!fileClipboard || fileClipboard.items.length === 0 || busyPaths.size > 0) return;
    const isCopy = fileClipboard.mode === "copy";
    const sourceKind = fileClipboard.sourceKind;
    setBusyPaths(new Set(["__paste__"]));
    let defaultChoice: FileConflictChoice | null = null;
    let pasted = 0;
    let skipped = 0;
    let lastError: string | null = null;

    try {
      const targets = fileClipboard.items;
      for (let i = 0; i < targets.length; i += 1) {
        const src = targets[i];
        const remaining = targets.length - i;
        if (defaultChoice === "skip") {
          skipped += 1;
          continue;
        }
        const strategy: LibraryConflictStrategy =
          defaultChoice === "replace"
            ? "replace"
            : defaultChoice === "rename"
            ? "rename"
            : "ask";

        try {
          let res = await transferPathToLibraryDir(
            src.path,
            bucket,
            relDir,
            isCopy,
            strategy
          );
          if (res.status === "conflict") {
            const decision = await askConflict(
              res.existingName || src.name,
              res.suggestedName || src.name,
              remaining,
              currentLibraryLabel
            );
            if (!decision) break;
            if (decision.applyToAll) defaultChoice = decision.choice;
            if (decision.choice === "skip") {
              skipped += 1;
              continue;
            }
            res = await transferPathToLibraryDir(
              src.path,
              bucket,
              relDir,
              isCopy,
              decision.choice
            );
          }
          if (res.status === "ok") pasted += 1;
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
        }
      }

      if (pasted > 0) {
        if (!isCopy) onClearFileClipboard();
        await loadBucket();
        onLibraryMutated();
        if (sourceKind === "workspace") await onWorkspaceMutated();
        if (sourceKind === "this-pc") onThisPcMutated?.();
        flashNotice(
          `${isCopy ? "Copied" : "Moved"} ${pasted} item${pasted > 1 ? "s" : ""}${
            skipped > 0 ? ` (${skipped} skipped)` : ""
          }`
        );
      } else if (lastError) {
        flashNotice(lastError);
      } else if (skipped > 0) {
        flashNotice(`Skipped ${skipped} existing item${skipped > 1 ? "s" : ""}`);
      }
    } finally {
      setBusyPaths(new Set());
    }
  }, [
    askConflict,
    bucket,
    busyPaths.size,
    currentLibraryLabel,
    fileClipboard,
    flashNotice,
    loadBucket,
    onClearFileClipboard,
    onLibraryMutated,
    onThisPcMutated,
    onWorkspaceMutated,
    relDir,
  ]);

  const transferBatch = useCallback(
    async (targets: LibraryItem[], copyMode: boolean) => {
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
              remaining,
              targetLabel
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
    },
    [
      activeRelDir,
      activeWorkspaceId,
      askConflict,
      bucket,
      flashNotice,
      loadBucket,
      onLibraryMutated,
      onWorkspaceMutated,
      selection,
      targetLabel,
    ]
  );

  const flickBatchToAshtray = useCallback(
    async (targets: LibraryItem[]) => {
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
    },
    [
      activeWorkspaceId,
      bucket,
      flashNotice,
      loadBucket,
      onLibraryMutated,
      onWorkspaceMutated,
      selection,
    ]
  );

  const handleItemPointerDown = (e: React.PointerEvent, item: LibraryItem) => {
    if (e.button !== 0 || renamingPath === item.relPath) return;
    const targets = selection.selectedSet.has(item.relPath)
      ? items.filter((it) => selection.selectedSet.has(it.relPath))
      : [item];
    onStartDrag(
      toPseudoWorkspaceItem(item),
      e,
      targets.map(toPseudoWorkspaceItem),
      { sourceKind: "library", sourceBucket: bucket }
    );
  };

  const handleItemContextMenu = (e: React.MouseEvent, item: LibraryItem) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selection.selectedSet.has(item.relPath)) {
      selection.selectOne(item.relPath);
    }
    setContextMenu({ x: e.clientX, y: e.clientY, item });
  };

  // Complete keyboard shortcuts matching Workspace Explorer
  useEffect(() => {
    if (!isActive || newFileModalOpen || Boolean(batchRenameItemsList) || Boolean(conflictPrompt)) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (inInput) return;

      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();

      // Ctrl+A: Select all
      if (mod && !e.shiftKey && !e.altKey && keyLower === "a") {
        e.preventDefault();
        if (orderedKeys.length > 0) {
          selection.selectAll(orderedKeys);
        }
        return;
      }

      // Ctrl+Shift+C: Copy path(s)
      if (mod && e.shiftKey && !e.altKey && keyLower === "c") {
        e.preventDefault();
        const text =
          selectedItems.length > 0
            ? selectedItems.map((it) => it.path).join("\n")
            : currentDir;
        if (text) {
          void navigator.clipboard?.writeText(text);
          flashNotice(
            selectedItems.length > 1
              ? `Copied ${selectedItems.length} paths`
              : "Copied path"
          );
        }
        return;
      }

      // Ctrl+C: Copy selected
      if (mod && !e.shiftKey && !e.altKey && keyLower === "c") {
        if (selectedItems.length > 0) {
          e.preventDefault();
          handleCopyOrCutSelected(selectedItems, "copy");
        }
        return;
      }

      // Ctrl+X: Cut selected
      if (mod && !e.shiftKey && !e.altKey && keyLower === "x") {
        if (selectedItems.length > 0) {
          e.preventDefault();
          handleCopyOrCutSelected(selectedItems, "cut");
        }
        return;
      }

      // Ctrl+V: Paste from unified clipboard
      if (mod && !e.shiftKey && !e.altKey && keyLower === "v") {
        if (fileClipboard && fileClipboard.items.length > 0) {
          e.preventDefault();
          void handlePasteClipboard();
        }
        return;
      }

      // Ctrl+Shift+R: Batch Rename
      if (mod && e.shiftKey && !e.altKey && keyLower === "r") {
        e.preventDefault();
        const list = selectedItems.length > 0 ? selectedItems : filtered;
        if (list.length > 0) setBatchRenameItemsList(list);
        return;
      }

      // Ctrl+N / Ctrl+Shift+N: New File / New Folder
      if (mod && !e.altKey && keyLower === "n") {
        e.preventDefault();
        if (e.shiftKey) {
          setCreatingFolder(true);
        } else {
          setNewFileModalOpen(true);
        }
        return;
      }

      // Alt+R: Reveal in OS Explorer
      if (e.altKey && !mod && !e.shiftKey && keyLower === "r") {
        e.preventDefault();
        const targetPath =
          selectedItems.length > 0 ? selectedItems[0].path : currentDir;
        if (targetPath) void revealInExplorer(targetPath);
        return;
      }

      // Alt+T: Open in Terminal
      if (e.altKey && !mod && !e.shiftKey && keyLower === "t") {
        e.preventDefault();
        const targetPath =
          selectedItems.length > 0 ? selectedItems[0].path : currentDir;
        if (targetPath) void openInTerminal(targetPath);
        return;
      }

      // Backspace: Up to parent folder
      if (e.key === "Backspace" && !mod && !e.altKey && relDir) {
        e.preventDefault();
        handleNavigateUp();
        return;
      }

      // Arrow navigation (Up/Down + Left/Right in grid views)
      if (
        (e.key === "ArrowDown" ||
          e.key === "ArrowUp" ||
          ((isIconGrid || viewMode === "small") &&
            (e.key === "ArrowLeft" || e.key === "ArrowRight"))) &&
        !mod &&
        !e.altKey &&
        orderedKeys.length > 0
      ) {
        e.preventDefault();
        const delta = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
        selection.navigateByDelta(orderedKeys, delta, e.shiftKey);
        return;
      }

      // Enter: Open selected item
      if (e.key === "Enter" && !mod && !e.altKey && selectedItems.length === 1) {
        e.preventDefault();
        handleOpenItem(selectedItems[0]);
        return;
      }

      // F2: Rename (or Batch Rename when 2+ selected)
      if (e.key === "F2" && selectedItems.length > 0) {
        e.preventDefault();
        if (selectedItems.length > 1) {
          setBatchRenameItemsList(selectedItems);
        } else {
          setRenamingPath(selectedItems[0].relPath);
          setRenameValue(selectedItems[0].name);
        }
        return;
      }

      // Delete: Flick selected to Ashtray
      if (e.key === "Delete" && selectedItems.length > 0) {
        e.preventDefault();
        void flickBatchToAshtray(selectedItems);
        return;
      }

      // Escape: close context menu / cancel inline states / clear selection / cancel cut
      if (e.key === "Escape") {
        if (contextMenu) {
          setContextMenu(null);
        } else if (renamingPath) {
          setRenamingPath(null);
        } else if (creatingFolder) {
          setCreatingFolder(false);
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
    batchRenameItemsList,
    conflictPrompt,
    orderedKeys,
    selection,
    selectedItems,
    filtered,
    currentDir,
    relDir,
    isIconGrid,
    viewMode,
    fileClipboard,
    contextMenu,
    renamingPath,
    creatingFolder,
    flashNotice,
    handleCopyOrCutSelected,
    handlePasteClipboard,
    handleNavigateUp,
    handleOpenItem,
    flickBatchToAshtray,
    onClearFileClipboard,
  ]);

  const contextMenuActions = useMemo<ContextAction[]>(() => {
    if (!contextMenu) return [];
    const ctxItem = contextMenu.item;
    if (!ctxItem) {
      const bg: ContextAction[] = [];
      bg.push(
        { id: "lib:refresh", moduleId: "library", label: "Refresh", group: "core" },
        { id: "lib:copy-path", moduleId: "library", labelKey: "ctxCopyPath", shortcut: "ctrl+shift+c", group: "core" },
      );
      if (fileClipboard && fileClipboard.items.length > 0) {
        bg.push({
          id: "lib:paste",
          moduleId: "library",
          label: `Paste (${fileClipboard.items.length})`,
          shortcut: "ctrl+v",
          group: "core",
        });
      }
      bg.push(
        {
          id: "lib:new-file",
          moduleId: "library",
          labelKey: "ctxNewFile",
          shortcut: "ctrl+n",
          group: "create",
        },
        {
          id: "lib:new-folder",
          moduleId: "library",
          labelKey: "ctxNewFolder",
          shortcut: "ctrl+shift+n",
          group: "create",
        },
        {
          id: "lib:copy-path",
          moduleId: "library",
          labelKey: "ctxCopyPath",
          shortcut: "ctrl+shift+c",
          target: "both",
          group: "metadata",
        },
        {
          id: "lib:reveal-explorer",
          moduleId: "library",
          labelKey: "ctxRevealExplorer",
          shortcut: "alt+r",
          group: "metadata",
        },
        {
          id: "lib:open-terminal",
          moduleId: "library",
          labelKey: "ctxOpenInTerminal",
          shortcut: "alt+t",
          group: "metadata",
        }
      );
      return bg;
    }

    const targets = selection.selectedSet.has(ctxItem.relPath)
      ? selectedItems
      : [ctxItem];
    const isHtml =
      !ctxItem.isDir &&
      (ctxItem.ext.toLowerCase() === "html" || ctxItem.ext.toLowerCase() === "htm");
    const hasFiles = targets.some((it) => !it.isDir);

    const actions: ContextAction[] = [
      {
        id: "lib:open",
        moduleId: "library",
        label: ctxItem.isDir ? "Open Folder" : "Open in Atelier",
        shortcut: "enter",
        group: "core",
      },
    ];
    if (isHtml) {
      actions.push({
        id: "lib:open-browser",
        moduleId: "library",
        labelKey: "ctxOpenInBrowser",
        group: "core",
      });
    }
    if (!ctxItem.isDir) {
      actions.push({
        id: "lib:open-default",
        moduleId: "library",
        labelKey: "ctxOpenDefault",
        group: "core",
      });
    }
    if (activeWorkspaceId) {
      actions.push(
        {
          id: "lib:move-ws",
          moduleId: "library",
          label: `Move → ${activeWorkspaceName}`,
          group: "core",
        },
        {
          id: "lib:copy-ws",
          moduleId: "library",
          label: `Copy → ${activeWorkspaceName}`,
          group: "core",
        }
      );
    }
    actions.push(
      {
        id: "lib:copy",
        moduleId: "library",
        labelKey: "ctxCopy",
        shortcut: "ctrl+c",
        group: "create",
      },
      {
        id: "lib:cut",
        moduleId: "library",
        labelKey: "ctxCut",
        shortcut: "ctrl+x",
        group: "create",
      }
    );
    if (fileClipboard && fileClipboard.items.length > 0) {
      actions.push({
        id: "lib:paste",
        moduleId: "library",
        label: `Paste (${fileClipboard.items.length})`,
        shortcut: "ctrl+v",
        group: "create",
      });
    }
    actions.push(
      {
        id: "lib:rename",
        moduleId: "library",
        labelKey: "ctxRename",
        shortcut: "f2",
        group: "metadata",
      },
      {
        id: "lib:batch-rename",
        moduleId: "library",
        labelKey: "ctxBatchRename",
        shortcut: "ctrl+shift+r",
        group: "metadata",
      },
      {
        id: "lib:copy-path",
        moduleId: "library",
        labelKey: "ctxCopyPath",
        shortcut: "ctrl+shift+c",
        group: "metadata",
      },
      {
        id: "lib:reveal-explorer",
        moduleId: "library",
        labelKey: "ctxRevealExplorer",
        shortcut: "alt+r",
        group: "metadata",
      },
      {
        id: "lib:open-terminal",
        moduleId: "library",
        labelKey: "ctxOpenInTerminal",
        shortcut: "alt+t",
        group: "metadata",
      }
    );
    if (onMoveToVault && hasFiles) {
      actions.push(
        {
          id: "lib:move-vault",
          moduleId: "library",
          label: "Move to Vault (E2EE)",
          group: "media",
        },
        {
          id: "lib:copy-vault",
          moduleId: "library",
          label: "Copy to Vault (E2EE)",
          group: "media",
        }
      );
    }
    actions.push({
      id: "lib:ashtray",
      moduleId: "library",
      labelKey: "ctxFlickToAsh",
      shortcut: "del",
      accent: true,
      group: "danger",
    });
    return actions;
  }, [
    activeWorkspaceId,
    activeWorkspaceName,
    contextMenu,
    fileClipboard,
    onMoveToVault,
    selectedItems,
    selection.selectedSet,
  ]);

  const handleContextAction = (action: ContextAction) => {
    const ctxItem = contextMenu?.item ?? null;
    const targets = ctxItem
      ? selection.selectedSet.has(ctxItem.relPath)
        ? selectedItems
        : [ctxItem]
      : [];

    switch (action.id) {
      case "lib:open":
        if (ctxItem) handleOpenItem(ctxItem);
        break;
      case "lib:open-browser":
        if (ctxItem) void openInBrowser(ctxItem.path);
        break;
      case "lib:open-default":
        if (ctxItem) void openWithDefault(ctxItem.path);
        break;
      case "lib:move-ws":
        void transferBatch(targets, false);
        break;
      case "lib:copy-ws":
        void transferBatch(targets, true);
        break;
      case "lib:copy":
        handleCopyOrCutSelected(targets, "copy");
        break;
      case "lib:cut":
        handleCopyOrCutSelected(targets, "cut");
        break;
      case "lib:paste":
        void handlePasteClipboard();
        break;
      case "lib:new-file":
        setNewFileModalOpen(true);
        break;
      case "lib:new-folder":
        setCreatingFolder(true);
        break;
      case "lib:rename":
        if (targets.length > 1) {
          setBatchRenameItemsList(targets);
        } else if (ctxItem) {
          setRenamingPath(ctxItem.relPath);
          setRenameValue(ctxItem.name);
        }
        break;
      case "lib:batch-rename": {
        const list = targets.length > 0 ? targets : filtered;
        if (list.length > 0) setBatchRenameItemsList(list);
        break;
      }
      case "lib:copy-path": {
        const text =
          targets.length > 0 ? targets.map((it) => it.path).join("\n") : currentDir;
        if (text) {
          void navigator.clipboard?.writeText(text);
          flashNotice(targets.length > 1 ? `Copied ${targets.length} paths` : "Copied path");
        }
        break;
      }
      case "lib:refresh":
        void loadBucket();
        break;
      case "lib:reveal-explorer": {
        const p = ctxItem ? ctxItem.path : currentDir;
        if (p) void revealInExplorer(p);
        break;
      }
      case "lib:open-terminal": {
        const p = ctxItem ? ctxItem.path : currentDir;
        if (p) void openInTerminal(p);
        break;
      }
      case "lib:move-vault":
        onMoveToVault?.(targets.map(toPseudoWorkspaceItem), false);
        break;
      case "lib:copy-vault":
        onMoveToVault?.(targets.map(toPseudoWorkspaceItem), true);
        break;
      case "lib:ashtray":
        void flickBatchToAshtray(targets);
        break;
    }
  };

  const breadcrumbs = relDir ? relDir.split("/").filter(Boolean) : [];
  const isCustomLibrary = !["documents", "pictures", "audio", "videos"].includes(bucket.toLowerCase());

  const removeCustomLibrary = async () => {
    if (!onRemoveCustomLibrary || removingLibrary) return;
    setRemovingLibrary(true);
    setRemoveLibraryError(null);
    try {
      await onRemoveCustomLibrary();
      setConfirmRemoveLibrary(false);
    } catch (error) {
      setRemoveLibraryError(error instanceof Error ? error.message : String(error));
    } finally {
      setRemovingLibrary(false);
    }
  };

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
            {isCustomLibrary && onRemoveCustomLibrary && (
              <button
                type="button"
                onClick={() => { setRemoveLibraryError(null); setConfirmRemoveLibrary(true); }}
                className="h-6 px-2 rounded-[2px] border flex items-center gap-1.5 text-[10.5px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}
                title="Remove this custom Library"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove Library</span>
              </button>
            )}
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

          {fileClipboard && fileClipboard.items.length > 0 && (
            <button
              type="button"
              disabled={busyPaths.size > 0}
              onClick={() => void handlePasteClipboard()}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[10.5px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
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
            onClick={() => setNewFileModalOpen(true)}
            className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title="New file (Ctrl+N)"
          >
            <FilePlus2 className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>

          <button
            type="button"
            onClick={() => setCreatingFolder((v) => !v)}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title="New subfolder (Ctrl+Shift+N)"
          >
            <FolderPlus className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>New Folder</span>
          </button>

          {currentDir && (
            <>
              <button
                type="button"
                onClick={handleCopyCurrentPath}
                className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: copiedPath ? "var(--accent)" : "var(--ink-secondary)",
                }}
                title={`Copy path (Ctrl+Shift+C): ${currentDir}`}
              >
                {copiedPath ? (
                  <Check className="w-3.5 h-3.5 stroke-[1.4]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 stroke-[1.3]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void openInTerminal(currentDir)}
                className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
                title="Open in Terminal (Alt+T)"
              >
                <Terminal className="w-3.5 h-3.5 stroke-[1.3]" />
              </button>
              <button
                type="button"
                onClick={() => void revealInExplorer(currentDir)}
                className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
                title="Open in Windows Explorer (Alt+R)"
              >
                <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
                <span>Explorer</span>
              </button>
            </>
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
        onFilterChange={(value) => {
          setCategoryFilter(value);
          if (value === "all") {
            setQuery("");
            setRefreshNonce((n) => n + 1);
          }
        }}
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
        onRefresh={() => void loadBucket()}
        refreshing={refreshing}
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
        ref={containerRef}
        className={`flex-1 overflow-y-auto select-none relative ${
          filtered.length === 0 ? "flex flex-col px-6 py-4" : "pb-20"
        }`}
        onPointerDown={handleContainerPointerDown}
        onClick={handleContainerClick}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          selection.clearSelection();
          setContextMenu({ x: e.clientX, y: e.clientY, item: null });
        }}
      >
        {query.trim() ? (
          <div className="space-y-1 px-4 py-3">
            {searching && <div className="px-2 py-3 text-xs opacity-60">Searching folders…</div>}
            {(deepResults ?? []).map((hit) => (
              <div key={hit.path} className="flex items-center gap-2 rounded px-2 py-2 hover:bg-[var(--bg-hover)]">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpenInAtelier(toPseudoWorkspaceItem({ name: hit.name, ext: hit.ext, category: hit.category, path: hit.path, relPath: hit.relPath, isDir: hit.category === "folder", sizeBytes: hit.sizeBytes, sizeLabel: hit.sizeLabel, modified: hit.modified, modifiedUnix: 0, bucket }))}>
                  <span className="block truncate text-xs">{hit.name}</span>
                  <span className="block truncate text-[10px] opacity-60">{hit.relPath}{hit.snippet ? ` · ${hit.snippet}` : ""}</span>
                </button>
                <button type="button" className="shrink-0 text-[10px] opacity-70 hover:opacity-100" onClick={() => {
                  const parentRel = hit.relPath.replace(/\\/g, "/").split("/").slice(0, -1).join("/");
                  setRelDir(parentRel);
                  setQuery("");
                  selection.clearSelection();
                }}>Open file location</button>
              </div>
            ))}
            {!searching && deepResults?.length === 0 && <div className="px-2 py-4 text-xs opacity-60">No matches found.</div>}
          </div>
        ) : filtered.length === 0 ? (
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
                  setRefreshNonce((n) => n + 1);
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

            <div
              className="px-2 space-y-[1px]"
              style={{
                paddingTop: 6 + vGrid.topSpacerPx,
                paddingBottom: 6 + vGrid.bottomSpacerPx,
              }}
            >
              {visibleItems.map((item) => {
                const isBusy = busyPaths.has(item.relPath);
                const isSelected = selection.isSelected(item.relPath);
                const isRenaming = renamingPath === item.relPath;
                const isCut = isItemCut(item);
                const isDraggingThis = isItemDragged(item);
                const isFolderDrop = isFolderDropTarget(item);
                return (
                  <div
                    key={item.relPath}
                    data-select-item-id={item.relPath}
                    data-drop-kind={item.isDir ? "library-folder" : undefined}
                    data-drop-bucket={item.isDir ? bucket : undefined}
                    data-drop-rel={item.isDir ? item.relPath : undefined}
                    onPointerDown={(e) => handleItemPointerDown(e, item)}
                    onClick={(e) => {
                      e.stopPropagation();
                      selection.handleItemClick(item.relPath, orderedKeys, e);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleOpenItem(item);
                    }}
                    onContextMenu={(e) => handleItemContextMenu(e, item)}
                    className="group grid grid-cols-[minmax(180px,1fr)_68px_78px_124px_188px] items-center gap-3 px-2 h-[36px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                    style={{
                      backgroundColor: isFolderDrop
                        ? "var(--accent-soft)"
                        : isSelected
                        ? "var(--bg-active)"
                        : "transparent",
                      outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                      opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : isBusy ? 0.55 : 1,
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
          <div
            className="px-3 space-y-[1px]"
            style={{
              paddingTop: 10 + vGrid.topSpacerPx,
              paddingBottom: 10 + vGrid.bottomSpacerPx,
            }}
          >
            {visibleItems.map((item) => {
              const isBusy = busyPaths.has(item.relPath);
              const isSelected = selection.isSelected(item.relPath);
              const isRenaming = renamingPath === item.relPath;
              const isCut = isItemCut(item);
              const isDraggingThis = isItemDragged(item);
              const isFolderDrop = isFolderDropTarget(item);
              return (
                <div
                  key={item.relPath}
                  data-select-item-id={item.relPath}
                  data-drop-kind={item.isDir ? "library-folder" : undefined}
                  data-drop-bucket={item.isDir ? bucket : undefined}
                  data-drop-rel={item.isDir ? item.relPath : undefined}
                  onPointerDown={(e) => handleItemPointerDown(e, item)}
                  onClick={(e) => {
                    e.stopPropagation();
                    selection.handleItemClick(item.relPath, orderedKeys, e);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    handleOpenItem(item);
                  }}
                  onContextMenu={(e) => handleItemContextMenu(e, item)}
                  className="group flex items-center justify-between gap-2.5 px-2.5 h-[28px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : isSelected
                      ? "var(--bg-active)"
                      : "transparent",
                    outline: isFolderDrop ? "1px solid var(--accent)" : "none",
                    opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : isBusy ? 0.55 : 1,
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
          <div
            className="px-3.5 grid gap-1.5"
            style={{
              gridTemplateColumns: vGrid.gridTemplateColumns,
              paddingTop: 14 + vGrid.topSpacerPx,
              paddingBottom: 14 + vGrid.bottomSpacerPx,
            }}
          >
            {visibleItems.map((item) => {
              const isBusy = busyPaths.has(item.relPath);
              const isSelected = selection.isSelected(item.relPath);
              const isRenaming = renamingPath === item.relPath;
              const isCut = isItemCut(item);
              const isDraggingThis = isItemDragged(item);
              const isFolderDrop = isFolderDropTarget(item);
              return (
                <div
                  key={item.relPath}
                  data-select-item-id={item.relPath}
                  data-drop-kind={item.isDir ? "library-folder" : undefined}
                  data-drop-bucket={item.isDir ? bucket : undefined}
                  data-drop-rel={item.isDir ? item.relPath : undefined}
                  onPointerDown={(e) => handleItemPointerDown(e, item)}
                  onClick={(e) => {
                    e.stopPropagation();
                    selection.handleItemClick(item.relPath, orderedKeys, e);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    handleOpenItem(item);
                  }}
                  onContextMenu={(e) => handleItemContextMenu(e, item)}
                  className="flex items-center gap-2 px-2.5 h-[32px] rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    borderColor: isFolderDrop || isSelected ? "var(--accent)" : "transparent",
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : isSelected
                      ? "var(--bg-active)"
                      : "transparent",
                    opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : isBusy ? 0.55 : 1,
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
            className="px-4 grid gap-3"
            style={{
              gridTemplateColumns: vGrid.gridTemplateColumns,
              paddingTop: 16 + vGrid.topSpacerPx,
              paddingBottom: 16 + vGrid.bottomSpacerPx,
            }}
          >
            {visibleItems.map((item) => {
              const isBusy = busyPaths.has(item.relPath);
              const isSelected = selection.isSelected(item.relPath);
              const isRenaming = renamingPath === item.relPath;
              const isCut = isItemCut(item);
              const isDraggingThis = isItemDragged(item);
              const isFolderDrop = isFolderDropTarget(item);
              const isImage = !item.isDir && item.category === "image";
              const isVideo = !item.isDir && item.category === "video";

              return (
                <div
                  key={item.relPath}
                  data-select-item-id={item.relPath}
                  data-drop-kind={item.isDir ? "library-folder" : undefined}
                  data-drop-bucket={item.isDir ? bucket : undefined}
                  data-drop-rel={item.isDir ? item.relPath : undefined}
                  onPointerDown={(e) => handleItemPointerDown(e, item)}
                  onClick={(e) => {
                    e.stopPropagation();
                    selection.handleItemClick(item.relPath, orderedKeys, e);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    handleOpenItem(item);
                  }}
                  onContextMenu={(e) => handleItemContextMenu(e, item)}
                  className="group rounded-[3px] border flex flex-col cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)] overflow-hidden"
                  style={{
                    borderColor: isFolderDrop || isSelected ? "var(--accent)" : "var(--rule)",
                    backgroundColor: isFolderDrop
                      ? "var(--accent-soft)"
                      : isSelected
                      ? "var(--bg-active)"
                      : "var(--bg-elevated)",
                    opacity: isDraggingThis ? 0.42 : isCut ? 0.48 : isBusy ? 0.55 : 1,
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
                      <ImageThumbnailTile item={item} iconCls={gridConfig.iconCls} />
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
      {confirmRemoveLibrary && (
        <Modal title="Remove custom Library" size="md" onClose={() => !removingLibrary && setConfirmRemoveLibrary(false)}>
          <div className="p-4 space-y-3">
            <p className="text-[12px] leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
              Move <strong>{meta.title}</strong> to the Ashtray? The entire Library, including every file and subfolder, will stay together as one entry. Restoring it brings the Library and all its contents back.
            </p>
            {removeLibraryError && <p className="text-xs" style={{ color: "var(--accent)" }}>{removeLibraryError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmRemoveLibrary(false)} disabled={removingLibrary}>{t.newFileCancel}</Button>
              <Button variant="danger" onClick={() => void removeCustomLibrary()} disabled={removingLibrary}>
                <Trash2 className="w-3 h-3" />
                <span>{removingLibrary ? "Moving to Ashtray…" : "Move Library to Ashtray"}</span>
              </Button>
            </div>
          </div>
        </Modal>
      )}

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
              setRenamingPath(selectedItems[0].relPath);
              setRenameValue(selectedItems[0].name);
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
            onClick={() => setBatchRenameItemsList(selectedItems)}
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
          title="Flick to Ashtray (Delete)"
        >
          <Flame className="w-3 h-3 stroke-[1.35]" />
          <span>Ashtray</span>
        </button>
      </FloatingSelectionDock>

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
          item={contextMenu.item ? toPseudoWorkspaceItem(contextMenu.item) : null}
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
      {batchRenameItemsList && (
        <BatchRenameModal
          t={t}
          items={batchRenameItemsList.map(toPseudoWorkspaceItem)}
          parentFolderName={
            relDir ? relDir.split("/").filter(Boolean).pop() || meta.title : meta.title
          }
          onClose={() => setBatchRenameItemsList(null)}
          onConfirm={async (entries) => {
            const res = await batchRenameLibraryItems(
              bucket,
              entries.map((e) => ({ oldRelPath: e.oldRelPath, newName: e.newName }))
            );
            await loadBucket();
            onLibraryMutated();
            if (res.renamedCount > 0) {
              flashNotice(`Renamed ${res.renamedCount} item${res.renamedCount > 1 ? "s" : ""}`);
            }
            return res.errors;
          }}
        />
      )}

      {conflictPrompt && (
        <FileConflictModal
          existingName={conflictPrompt.existingName}
          suggestedName={conflictPrompt.suggestedName}
          targetLabel={conflictPrompt.targetLabel || targetLabel}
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
